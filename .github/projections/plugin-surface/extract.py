"""Extractor for "plugin-surface": what the OrcaSlicer plugin can reach, and from where.

Read from plugin/plugin.py with Python's own parser (nothing is imported or run):
  - the capabilities it registers (the Mesh Splitter tab, the script that opens the window)
  - the messages the page can send it (the branches of Bridge.handle)
  - the orca.* calls each of those ends in, following the plugin's own functions
  - the ways out that aren't OrcaSlicer's API (handoff.py, savedialog.py, the AI provider request)
  - the permissions it asks OrcaSlicer for, at load or on a click
"""

import ast
import os

from projections import request, result

PLUGIN = "plugin/plugin.py"
OUTSIDE = {  # modules whose calls leave the plugin without going through orca.*
    "handoff": "Hand a file to the running OrcaSlicer",
    "savedialog": "The system's Save dialog",
    "llm_providers": "Request to the AI provider",
}
NETWORK = {"call", "check"}  # the llm_providers functions that connect


def chain(node):
    """'orca.host.model' for orca.host.model() or any attribute of it; None when it doesn't start at a name."""
    names = []
    while True:
        if isinstance(node, ast.Call):
            node = node.func
        elif isinstance(node, ast.Attribute):
            names.append(node.attr)
            node = node.value
        elif isinstance(node, ast.Name):
            return ".".join([node.id, *reversed(names)])
        else:
            return None


def scan(nodes):
    """(orca calls, other calls) made directly in these statements, with `plater = orca.host.plater()` followed."""
    alias, orca, other, inner = {}, set(), set(), set()
    walk = [n for stmt in nodes for n in ast.walk(stmt)]
    for n in walk:
        if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name):
            c = chain(n.value) if isinstance(n.value, (ast.Attribute, ast.Call)) else None
            if c and c.startswith("orca."):
                alias[n.targets[0].id] = c
    for n in walk:
        if not isinstance(n, (ast.Attribute, ast.Call)) or id(n) in inner:
            continue
        sub = n.func if isinstance(n, ast.Call) else n.value
        while isinstance(sub, (ast.Attribute, ast.Call)):  # only the longest chain counts
            inner.add(id(sub))
            sub = sub.func if isinstance(sub, ast.Call) else sub.value
        c = chain(n)
        if not c:
            continue
        head, _, rest = c.partition(".")
        if head in alias and rest:
            c = f"{alias[head]}.{rest}"
        if c.startswith("orca."):
            orca.add(c)
        elif isinstance(n, ast.Call):
            other.add(c)
    for n in walk:  # functions passed along rather than called (on_message=bridge.handle, lambdas' bodies are walked)
        if isinstance(n, ast.Name):
            other.add(n.id)
    return {c for c in orca if not any(o.startswith(c + ".") for o in orca) and not c.startswith("orca.ExecutionResult") and ".NotificationLevel" not in c}, other


def main():
    if not request.subject_exists(PLUGIN):
        return result(entities={})
    with open(os.path.join(request.root, PLUGIN), encoding="utf-8") as f:
        tree = ast.parse(f.read())
    functions = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
    classes = {n.name: n for n in tree.body if isinstance(n, ast.ClassDef)}
    methods = {c: {m.name: m for m in k.body if isinstance(m, ast.FunctionDef)} for c, k in classes.items()}
    provider = {a.asname or a.name: a.name for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module == "llm_providers"
                for a in n.names}
    entities, relationships = {}, {}

    def entity(eid, kind, label, **data):
        entities[eid] = {"kind": kind, "label": label, "data": data, "evidence": [{"kind": "file", "source": PLUGIN}]}
        return eid

    def link(kind, a, b):
        relationships[f"{kind}:{a}->{b}"] = {"kind": kind, "from": a, "to": b}

    def reach(nodes, cls):
        """Everything these statements end up calling: (orca calls, outside modules, asks for the network)."""
        orca, outside, asks, seen, todo = set(), set(), False, set(), [nodes]
        while todo:
            o, other = scan(todo.pop())
            orca |= o
            for c in other:
                head, _, rest = c.partition(".")
                f = functions.get(c) or (methods.get(cls, {}).get(rest) if head == "self" else None)
                if f is not None and f.name not in seen:
                    seen.add(f.name)
                    todo.append(f.body)
                elif head in OUTSIDE and rest:
                    outside.add(head)
                elif provider.get(c) in NETWORK:
                    outside.add("llm_providers")
                elif c == "sys.audit":
                    asks = True
        return orca, outside, asks

    def edges(source, nodes, cls):
        orca, outside, asks = reach(nodes, cls)
        for c in orca:
            link("calls", source, entity(f"api:{c}", "orca-api", c))
        for m in outside:
            link("calls", source, entity(f"outside:{m}", "outside-orca", OUTSIDE[m], module=f"{m}.py"))
        if asks:
            link("asks", source, entity("permission:network:on-click", "permission", "network, when you click",
                                        value="the AI provider's host"))

    # The messages: each `cmd == "name"` branch of Bridge.handle (the error branches after it only report)
    owner = next((c for c, ms in methods.items() if "handle" in ms), None)
    if owner is None:
        raise SystemExit(f"{PLUGIN}: no class with a handle() method: update extract.py")
    entity("bridge", "bridge", "Messages from the page")
    body = methods[owner]["handle"].body
    branches = [s for n in body for s in (n.body if isinstance(n, ast.Try) else [n])]
    while branches:
        n = branches.pop()
        if not isinstance(n, ast.If):
            continue
        branches += n.orelse
        t = n.test
        if isinstance(t, ast.Compare) and isinstance(t.left, ast.Name) and t.left.id == "cmd" and isinstance(t.comparators[0], ast.Constant):
            cmd = t.comparators[0].value
            edges(entity(f"message:{cmd}", "message", cmd), n.body, owner)
            link("receives", "bridge", f"message:{cmd}")

    # What the plugin registers and asks for at load
    def permissions(nodes, when):
        for n in nodes:
            if isinstance(n, ast.If):
                permissions(n.body, ast.unparse(n.test))
                permissions(n.orelse, f"not {ast.unparse(n.test)}")
                continue
            for c in ast.walk(n):
                if isinstance(c, ast.Call) and chain(c) == "orca.request_permissions":
                    for k in c.keywords:
                        if k.arg:
                            data = {"value": ast.unparse(k.value), **({"when": when} if when else {})}
                            link("asks", "plugin", entity(f"permission:{k.arg}", "permission", k.arg, **data))

    entity("plugin", "plugin", "Mesh Splitter, when OrcaSlicer loads it")
    register = next((ms["register_capabilities"] for ms in methods.values() if "register_capabilities" in ms), None)
    if register is None:
        raise SystemExit(f"{PLUGIN}: no register_capabilities(): update extract.py")
    permissions(register.body, None)
    for c in ast.walk(register):
        if isinstance(c, ast.Call) and chain(c) == "orca.register_capability" and isinstance(c.args[0], ast.Name):
            name = c.args[0].id
            base = chain(classes[name].bases[0]) if name in classes and classes[name].bases else None
            title = next((s.value.value for s in ast.walk(methods.get(name, {}).get("get_name", ast.Pass()))
                          if isinstance(s, ast.Return) and isinstance(s.value, ast.Constant)), name)
            cap = entity(f"capability:{name}", "capability", title, type=base)
            link("registers", "plugin", cap)
            edges(cap, [m for k, m in methods.get(name, {}).items()], name)
            link("opens", cap, "bridge")
    result(entities=entities, relationships=relationships)


main()
