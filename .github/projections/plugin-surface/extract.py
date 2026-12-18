"""Extractor for "plugin-surface": what the OrcaSlicer plugin can reach, and from where.

Read from plugin/plugin.py with Python's own parser (nothing is imported or run):
  - the capabilities it registers (the Mesh Splitter tab, the script that opens the window)
  - the messages the page can send it (the branches of Bridge.handle)
  - the orca.* calls each of those ends in, following the plugin's own functions
  - the ways out that aren't OrcaSlicer's API (handoff.py, savedialog.py, the AI provider request)
  - the permissions it asks OrcaSlicer for, at load or on a click
  - what those ways out call outside Python: plugin/handoff.py, plugin/savedialog.py and their helper plugin/native.py
    reach into OrcaSlicer's own process with ctypes (Windows DLLs, GTK and GLib, the Objective-C runtime), and any
    of the four files that imports a module that runs programs or opens connections is shown too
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
NATIVE = "native"  # the ctypes helpers handoff.py and savedialog.py share
RISKY = {  # modules that run programs or open connections: none of the plugin's own files should need them
    "subprocess": "runs programs", "os.system": "runs programs", "os.popen": "runs programs", "os.startfile": "runs programs",
    "socket": "opens connections", "urllib": "opens connections", "http": "opens connections", "requests": "opens connections",
    "webbrowser": "opens the browser",
}


def native_calls(tree):
    """{library: names} for the calls this module makes outside Python with ctypes: ctypes.windll.<dll>.<function>,
    fn(lib, "gtk_..."/"g_...") into GTK and GLib, msg(obj, "selector") and cls("Class") in the Objective-C runtime,
    and the libraries ctypes.CDLL loads."""
    dlls, out = {}, {}

    def put(lib, name):
        out.setdefault(lib, set()).add(name)

    def text(node):
        return node.value if isinstance(node, ast.Constant) and isinstance(node.value, str) else None

    for n in ast.walk(tree):
        if isinstance(n, ast.Assign):
            pairs = zip(n.targets[0].elts, n.value.elts) if isinstance(n.targets[0], ast.Tuple) and isinstance(n.value, ast.Tuple) \
                else [(n.targets[0], n.value)]
            for t, v in pairs:
                c = chain(v) if isinstance(v, ast.Attribute) else None
                if isinstance(t, ast.Name) and c and c.startswith("ctypes.windll."):
                    dlls[t.id] = c.split(".")[2]
    for n in ast.walk(tree):
        if not isinstance(n, ast.Call):
            continue
        c = chain(n.func) or ""
        head, _, rest = c.partition(".")
        last = c.rpartition(".")[2]
        if head in dlls and rest:
            put(f"{dlls[head]}.dll (Windows)", rest.split(".")[0])
        elif c.startswith("ctypes.windll.") and c.count(".") >= 3:
            put(f"{c.split('.')[2]}.dll (Windows)", c.split(".")[3])
        elif last == "fn" and len(n.args) > 1 and text(n.args[1]):
            name = text(n.args[1])
            put("Objective-C runtime (macOS)" if name.startswith(("objc_", "sel_")) else
                "GTK (Linux)" if name.startswith(("gtk_", "gdk_")) else "GLib and GIO (Linux)", name)
        elif last == "msg" and len(n.args) > 1 and text(n.args[1]):
            put("Objective-C runtime (macOS)", text(n.args[1]))
        elif last == "cls" and n.args and text(n.args[0]):
            put("Objective-C runtime (macOS)", text(n.args[0]))
        elif c == "ctypes.CDLL":
            put("Libraries loaded with ctypes.CDLL", ast.unparse(n.args[0]) if n.args else "")
    return out


def risky(tree):
    """{what it does: [the modules or calls]} for the ways to run programs or connect this module uses."""
    found = {}
    for n in ast.walk(tree):
        names = [a.name for a in n.names] if isinstance(n, ast.Import) else [n.module or ""] if isinstance(n, ast.ImportFrom) else \
            [chain(n.func) or ""] if isinstance(n, ast.Call) else []
        for name in names:
            key = next((k for k in RISKY if name == k or name.startswith(k + ".")), None)
            if key:
                found.setdefault(RISKY[key], set()).add(key)
    return found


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


def parse(path):
    with open(os.path.join(request.root, path), encoding="utf-8") as f:
        return ast.parse(f.read())


def main():
    if not request.subject_exists(PLUGIN):
        return result(entities={})
    tree = parse(PLUGIN)
    functions = {n.name: n for n in tree.body if isinstance(n, ast.FunctionDef)}
    classes = {n.name: n for n in tree.body if isinstance(n, ast.ClassDef)}
    methods = {c: {m.name: m for m in k.body if isinstance(m, ast.FunctionDef)} for c, k in classes.items()}
    provider = {a.asname or a.name: a.name for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module == "llm_providers"
                for a in n.names}
    entities, relationships = {}, {}

    def entity(eid, kind, label, source=PLUGIN, **data):
        entities[eid] = {"kind": kind, "label": label, "data": data, "evidence": [{"kind": "file", "source": source}]}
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

    # Below the ways out: what handoff.py and savedialog.py (and native.py, which both use) call outside Python
    modules = [m for m in ("handoff", "savedialog") if f"outside:{m}" in entities and request.subject_exists(f"plugin/{m}.py")]
    trees = {m: parse(f"plugin/{m}.py") for m in modules}
    if any(any(isinstance(n, ast.Import) and any(a.name == NATIVE for a in n.names) for n in ast.walk(t)) for t in trees.values()) \
            and request.subject_exists(f"plugin/{NATIVE}.py"):
        trees[NATIVE] = parse(f"plugin/{NATIVE}.py")
        entity(f"outside:{NATIVE}", "outside-orca", "OrcaSlicer's own toolkit, from inside its process", f"plugin/{NATIVE}.py", module=f"{NATIVE}.py")
        for m in modules:
            if any(isinstance(n, ast.Import) and any(a.name == NATIVE for a in n.names) for n in ast.walk(trees[m])):
                link("uses", f"outside:{m}", f"outside:{NATIVE}")
    for m, t in trees.items():
        source = f"plugin/{m}.py"
        for lib, names in native_calls(t).items():
            link("calls", f"outside:{m}", entity(f"native:{m}:{lib}", "native", lib, source, module=f"{m}.py", calls=", ".join(sorted(names))))
    for path, t in [(PLUGIN, tree), *((f"plugin/{m}.py", t) for m, t in trees.items())]:
        for what, names in risky(t).items():
            node = entity(f"risky:{what}", "process-or-network", what, path, modules=", ".join(sorted(names)))
            link("uses", "plugin" if path == PLUGIN else f"outside:{path[7:-3]}", node)
    result(entities=entities, relationships=relationships)


main()
