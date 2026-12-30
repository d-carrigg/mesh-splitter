# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy"]
#
# [tool.orcaslicer.plugin]
# name = "Mesh Splitter"
# description = "Split one solid mesh into color-coded parts (auto split, seeds, brush), move or replace parts, and send it back as a multi-part 3MF with a filament per part."
# author = "d-carrigg"
# version = "__VERSION__"
# ///
# Copyright (c) 2026 Darin Carrigg. MIT License: see LICENSE. Official releases: https://github.com/d-carrigg/mesh-splitter
"""Mesh Splitter for OrcaSlicer 2.5 (stock build).

Built by plugin/build.py into dist/mesh_splitter_any.whl, with the bundled app/index.html as page.html next to
this file. Install the wheel from Plugins > Install local plugin, then tick Activate.

  page --orca.postMessage({cmd: 'objects'})--------------> plugin: list plate objects
  page --orca.postMessage({cmd: 'mesh', index})----------> plugin: world-space mesh, base64 chunks
  page --orca.postMessage({cmd: 'examples'})-------------> plugin: the names of the examples shipped with the plugin
  page --orca.postMessage({cmd: 'example', name})--------> plugin: one of them (examples/<name>.msx), base64 chunks
  page --orca.postMessage({cmd: 'save', id, name, ...})--> plugin: ask where to save it (Windows' Save As dialog;
                                                           the system's own on macOS and Linux) and write it,
                                                           or with a `mode` hand the split to OrcaSlicer
                                                           (send_to_orca below)
  page --orca.postMessage({cmd: 'llm_*', ...})-----------> plugin: AI part naming settings / one request, only when
                                                           the user clicks (llm_providers below)

Internet access: only AI part naming connects, and only when the user clicks Connect or Name parts. It sends the
part images and stats to the provider the user picked (OpenRouter, OpenAI, Anthropic, or a base URL they enter,
such as LM Studio on their own computer). OrcaSlicer asks the user's permission for that host before the first
request (ask_network_permission), and once AI naming is set up the plugin declares that one host with
orca.request_permissions at load (register_capabilities below). Nothing else in the plugin uses the network.

OrcaSlicer 2.5's plugin API reads the model but cannot add or replace objects. So Send to Orca edits a copy of the
open project (project3mf.py): it adds the split next to the original, or in its place, or fills its plate with
copies. It then hands that copy to the running OrcaSlicer the way a second launch of OrcaSlicer would (handoff.py),
and OrcaSlicer opens it as the project. That copy is kept in the plugin's own folder, which OrcaSlicer lets the
plugin write without asking. Where neither is available Send to Orca says so and saves nothing.

Files: the plugin asks for no folder at load. It writes its own folder, and a file the user picked in the system's
Save dialog (savedialog.py), which OrcaSlicer asks to allow the first time.
"""
import base64
import html
import json
import os
import re
import sys
import threading
import time

import orca

try:
    import numpy as np
except Exception:  # numpy is declared above; uv installs it when the plugin loads
    np = None

import handoff  # noqa: E402
import project3mf  # noqa: E402
import savedialog  # noqa: E402
from llm_providers import abort as llm_abort, call as llm_call, check as llm_check, resolve as llm_resolve, status as llm_status, update as llm_update  # noqa: E402  __LLM_PROVIDERS__

CHUNK = 512 * 1024


def host_language():
    try:
        return orca.host.app_language()
    except AttributeError:
        info = getattr(getattr(orca, "host", None), "app_info", None)
        return info().get("language") if info else None


def native_text(english, german):
    language = host_language() or ""
    return german if re.split("[-_]", language.lower(), maxsplit=1)[0] == "de" else english


def page_html():
    """Load the shared app page bundled by plugin/build.py."""
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "page.html"), encoding="utf-8") as f:
        page = f.read()
    language = host_language()
    if not isinstance(language, str) or not language:
        return page
    return page.replace('<html lang="en"', f'<html lang="en" data-host-language="{html.escape(language)}"', 1)


_storage = []  # the plugin's own data folder, found once from a plugin callback


def storage_dir():
    if not _storage:
        try:  # only callable inside an audited plugin callback (not from a create_window handler)
            _storage.append(orca.host.plugin.storage())
        except Exception:
            return os.path.join(os.path.expanduser("~"), ".mesh-splitter")
    return _storage[0]


def ai_settings_path():
    return os.path.join(storage_dir(), "ai_naming.json")


def load_ai_settings():
    try:
        with open(ai_settings_path(), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def save_ai_settings(store):
    path = ai_settings_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(store, f, indent=2)


def ai_naming_host():
    """'https://openrouter.ai' for the AI naming provider the user saved, or None if AI naming isn't set up."""
    store = load_ai_settings()
    if not store.get("provider"):
        return None
    try:
        return network_origin(llm_resolve(store)["base_url"])
    except ValueError:
        return None


def network_origin(url):
    """'https://Api.Example.com:8443/v1/x' -> 'https://api.example.com', the host-wide form OrcaSlicer saves."""
    m = re.match(r"^(https?)://([^/?#]+)", str(url), re.I)
    if not m:
        raise ValueError(f"not an http(s) URL: {url}")
    host = m.group(2).rsplit("@", 1)[-1].lower()
    host = host if host.startswith("[") and host.endswith("]") else re.sub(r"(\]|^[^:\[]*):\d*$", r"\1", host)
    return f"{m.group(1).lower()}://{host}"


def ask_network_permission(url):
    """Ask OrcaSlicer's permission for the provider's host now, on the UI thread, before the worker thread sends
    the request (a prompt raised off the UI thread is denied the first time). OrcaSlicer saves a Yes for the
    whole host, so this asks once per provider. Raises if the user says No."""
    sys.audit("urllib.Request", network_origin(url), None, {}, "POST")


def permission_text(e):
    """OrcaSlicer's PermissionError says 'audit permission required': say what to do instead."""
    if isinstance(e, PermissionError) or "permission" in str(e).lower():
        return ("OrcaSlicer did not allow Mesh Splitter to connect to the provider. Try again and click Yes "
                "when OrcaSlicer asks.")
    return f"Mesh Splitter: {e}"


def last_save_dir():
    """The folder the user last saved an export to (remembered in the plugin's storage), or None."""
    try:
        with open(os.path.join(storage_dir(), "last_save_dir.txt"), encoding="utf-8") as f:
            d = f.read().strip()
        return d if os.path.isdir(d) else None
    except OSError:
        return None


def remember_save_dir(folder):
    try:
        os.makedirs(storage_dir(), exist_ok=True)
        with open(os.path.join(storage_dir(), "last_save_dir.txt"), "w", encoding="utf-8") as f:
            f.write(folder)
    except OSError:
        pass


def write_picked(path, data):
    """Write a file the user picked in the Save dialog. OrcaSlicer asks the user to allow it the first time."""
    try:
        with open(path, "wb") as f:
            f.write(data)
    except PermissionError as e:
        if e.errno is not None:  # the system's own refusal; OrcaSlicer's audit raises one without an errno
            raise RuntimeError(f"Can't write {path}: {e.strerror}. Pick another folder.") from e
        raise RuntimeError(f"OrcaSlicer did not allow Mesh Splitter to write {path}. Save again and click Yes when "
                           "OrcaSlicer asks.") from e


# Plate edits that make the page's object list stale (orca.LifecycleEvent names).
PLATE_EVENTS = {"ObjectAdded", "ObjectDeleted", "ObjectChanged", "ObjectRenamed", "ObjectTransformed",
                "NewProject", "ProjectOpened", "ProjectClosed", "PlateSelected"}


def event_name(event):
    return getattr(event, "name", None) or str(event).split(".")[-1]


def filament_colors():
    """OrcaSlicer's current filament colors by slot ('#RRGGBB'), or [] if unavailable."""
    try:
        raw = orca.host.preset_bundle().full_config_value("filament_colour")
    except Exception:
        return []
    if isinstance(raw, (list, tuple)):
        vals = raw
    else:
        vals = str(raw or "").replace(",", ";").split(";")
    return [v.strip().strip('"') for v in vals if re.fullmatch(r'"?#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?"?', v.strip())]


def notify(text):
    try:
        ui = orca.host.ui
        ui.push_notification(ui.NotificationLevel.RegularNotificationLevel, text)
    except Exception:
        pass


def safe_name(name):
    name = os.path.basename(str(name or "mesh"))
    name = re.sub(r"[^\w.\- ]+", "_", name).strip(" .")
    return name or "mesh"


def list_objects(model):
    out = []
    for i, obj in enumerate(model.objects()):
        vols = obj.volumes()
        parts = [v for v in vols if v.is_model_part()]
        faces = sum(v.facets_count() for v in parts)
        painted = getattr(obj, "is_mm_painted", None)
        out.append({"index": i, "id": int(obj.id()), "name": obj.name or f"Object {i + 1}", "parts": len(parts),
                    "faces": int(faces), "ignored": len(vols) - len(parts),
                    # how the object prints now: the page starts in the matching "Print as" mode
                    "painted": bool(painted()) if painted else False,
                    "filaments": sorted({int(v.extruder_id()) for v in parts if hasattr(v, "extruder_id")})})
    return out


def object_mesh(obj, groups=None):
    """Model parts of instance 0 in world coordinates: (float32 N*3 positions, uint32 M*3 indices). groups, when
    given, gets one {"name", "filament", "count"} per part, in face order, so the page can keep the object's parts."""
    inst = obj.instance(0)
    P, T, base = [], [], 0
    for vol in obj.volumes():
        if not vol.is_model_part():
            continue
        mesh = vol.mesh()
        V = np.asarray(mesh.vertices(), dtype=np.float64)
        F = np.asarray(mesh.triangles(), dtype=np.int64)
        if not len(V) or not len(F):
            continue
        M = np.asarray(inst.matrix(), dtype=np.float64) @ np.asarray(vol.matrix(), dtype=np.float64)
        W = (np.c_[V, np.ones(len(V))] @ M.T)[:, :3]
        if np.linalg.det(M[:3, :3]) < 0:  # mirrored: keep outward normals
            F = F[:, [0, 2, 1]]
        P.append(W.astype(np.float32))
        T.append((F + base).astype(np.uint32))
        if groups is not None:
            nm = getattr(vol, "name", "")
            groups.append({"name": str((nm() if callable(nm) else nm) or ""), "count": int(len(F)),
                           "filament": int(vol.extruder_id()) if hasattr(vol, "extruder_id") else 0})
        base += len(V)
    if not P:
        raise ValueError(f"'{obj.name}' has no model parts with geometry")
    return np.concatenate(P), np.concatenate(T)


def find_object(model, msg):
    """The object the page asked for: by id (stable across plate edits), else by list position."""
    objs = model.objects()
    oid = msg.get("id")
    if oid is not None:
        for o in objs:
            if int(o.id()) == int(oid):
                return o
        raise ValueError("That object is no longer on the plate; pick it again")
    i = int(msg.get("index", -1))
    if not 0 <= i < len(objs):
        raise ValueError("That object is no longer on the plate; pick it again")
    return objs[i]


EXAMPLE_DEFAULT = "robot"  # examples/app_examples.mjs DEFAULT
# Examples the plugin doesn't offer (build.py NOT_IN_PLUGIN): the rocket floats above its stand, so sent to Orca
# whole it doesn't slice ("empty layers ... can't be printed").
NOT_IN_PLUGIN = {"rocket"}


def example_names():
    """The home screen's examples: examples/<name>.msx in the plugin package (build.py compact_example), or every
    examples/<name>/<name>_parts.3mf in the repo when plugin.py runs from a checkout."""
    here = os.path.dirname(os.path.abspath(__file__))
    pkg, repo = os.path.join(here, "examples"), os.path.join(here, os.pardir, "examples")
    if os.path.isdir(pkg):
        return sorted(f[:-4] for f in os.listdir(pkg) if f.endswith(".msx"))
    if os.path.isdir(repo):
        return sorted(n for n in os.listdir(repo)
                      if n not in NOT_IN_PLUGIN and os.path.isfile(os.path.join(repo, n, f"{n}_parts.3mf")))
    return []


def example_bytes(name):
    """One example's file. The page reads both kinds."""
    if name not in example_names():
        raise ValueError(f"No example named {name!r}")
    here = os.path.dirname(os.path.abspath(__file__))
    for path in (os.path.join(here, "examples", f"{name}.msx"),
                 os.path.join(here, os.pardir, "examples", name, f"{name}_parts.3mf")):
        if os.path.isfile(path):
            with open(path, "rb") as f:
                return f.read()
    raise FileNotFoundError(f"The {name} example is missing from the plugin")


def example_thumbs():
    """Each example's chip picture (examples/make_thumbs.mjs) as a data URL: examples/<name>.png in the plugin
    package, or examples/<name>/<name>_thumb.png in the repo."""
    here, out = os.path.dirname(os.path.abspath(__file__)), {}
    for name in example_names():
        for path in (os.path.join(here, "examples", f"{name}.png"),
                     os.path.join(here, os.pardir, "examples", name, f"{name}_thumb.png")):
            if os.path.isfile(path):
                with open(path, "rb") as f:
                    out[name] = "data:image/png;base64," + base64.b64encode(f.read()).decode()
                break
    return out


def file_messages(data, req):
    data = base64.b64encode(data).decode("ascii")
    n = max(1, -(-len(data) // CHUNK))
    for i in range(n):
        yield {"cmd": "file", "req": req, "part": i, "of": n, "data": data[i * CHUNK:(i + 1) * CHUNK]}


def mesh_messages(name, pos, tri, req=None, groups=None):
    data = base64.b64encode(pos.astype("<f4").tobytes() + tri.astype("<u4").tobytes()).decode("ascii")
    n = max(1, -(-len(data) // CHUNK))
    for i in range(n):
        yield {"cmd": "mesh", "req": req, "name": name, "nV": int(len(pos)), "nF": int(len(tri)),
               "groups": groups or [], "part": i, "of": n, "data": data[i * CHUNK:(i + 1) * CHUNK]}


def unique_path(folder, name):
    """folder/name, or 'name (2).ext' etc. so an earlier export (maybe already imported in Orca) is kept."""
    path = os.path.join(folder, name)
    stem, ext = os.path.splitext(name)
    n = 2
    while os.path.exists(path):
        path = os.path.join(folder, f"{stem} ({n}){ext}")
        n += 1
    return path


def object_index(model, src):
    """Where the object the split came from is in the plate's object list now (it may have moved since). OrcaSlicer
    gives every object a new id when it opens a project, as it does after each Send to Orca, so when the id is gone
    the object is found by name: at the index the page last knew, else the only object with that name.
    (None, None) when it isn't on the plate any more."""
    objs = model.objects()
    for i, o in enumerate(objs):
        if src.get("id") is not None and int(o.id()) == int(src["id"]):
            return i, o.name
    name, i = src.get("name"), src.get("index")
    if name:
        if isinstance(i, int) and 0 <= i < len(objs) and objs[i].name == name:
            return i, name
        hits = [j for j, o in enumerate(objs) if o.name == name]
        if len(hits) == 1:
            return hits[0], name
    return None, None  # deleted in OrcaSlicer (or renamed): the split goes where it is (project3mf in_place)


def send_to_orca(data, msg):
    """Send to Orca: hand the page's multi-part 3MF (`data`) to OrcaSlicer. Runs on the UI thread (a page message),
    which the plater calls need. Returns the 'saved' reply: the files written and a note for the user.

      add             the split as a new object next to the original (plate 1's middle if it isn't from the plate)
      replace_object  the split takes the original's place
      replace_plate   the original's plate is cleared and the split takes the original's place
      fill_plate      the original's plate is cleared and filled with copies of the split
      plates          the pieces of a split too big for the bed, each on the plate the page laid it out on: the original
                      is removed, its plate (and any other empty plate) is filled first, then new plates are added

    msg["single"]: `data` is the edited model as one part, which goes on the original object's filament (the default;
    otherwise each part keeps its filament slot). The plugin edits a copy of the project (project3mf.py) and hands it
    to OrcaSlicer, which asks how to open it:
    'Open as project' loads it. Unsaved changes are already in that copy, so 'No' is fine when it offers to save.
    """
    if not handoff.supported():
        raise RuntimeError("Send to Orca isn't available here. Mesh Splitter can't call OrcaSlicer's window toolkit on "
                           "this system.")
    mode, src = msg["mode"], msg.get("source") or {}
    name = re.sub(r"_parts$", "", os.path.splitext(safe_name(msg.get("name")))[0]) or "Split"
    index, src_name = object_index(orca.host.model(), src) if src else (None, None)
    plater = orca.host.plater()
    stem = os.path.splitext(os.path.basename(plater.project_path() or ""))[0] or "Untitled"
    stem = re.sub(r"( - Mesh Splitter)+( \(\d+\))?$", "", stem) or "Untitled"  # sent before: don't grow the name
    # The copy goes in the plugin's own folder, where OrcaSlicer lets the plugin read and delete without asking.
    tmp = unique_path(storage_dir(), ".mesh-splitter-project.3mf")
    try:
        plater.export_3mf_copy(tmp)
        with open(tmp, "rb") as f:
            project = f.read()
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    colors = {int(k): v for k, v in (msg.get("colors") or {}).items() if str(k).isdigit()}
    edited, info = project3mf.apply(project, data, mode, index, name=name, object_name=src_name, colors=colors,
                                    single=bool(msg.get("single")), in_place=bool(src) and index is None)
    # Kept in the plugin's own folder (no permission needed). Always a new file: after Open as project, an earlier
    # send is OrcaSlicer's project file, and Ctrl+S saves the user's work into it
    path = unique_path(storage_dir(), f"{safe_name(stem)} - Mesh Splitter.3mf")
    with open(path, "xb") as f:
        f.write(edited)
    # Where the model will be once OrcaSlicer opens the project (new ids then): the page's next send finds it there
    info["source"] = info.pop("source_at", None)
    try:
        handoff.send([path], storage_dir())
    except Exception as e:  # nothing was sent: remove only the file this send just made
        os.remove(path)
        raise RuntimeError(f"Couldn't reach OrcaSlicer, so nothing was sent. Reason: {e}.") from e
    note = ("Sent to OrcaSlicer. When it asks, pick Open as project. It already has your unsaved changes, so No is "
            "fine when it offers to save. To keep the project in a folder of yours, use File > Save Project As.")
    notify("Mesh Splitter: " + note)
    return {"path": path, "files": [path], "note": note, "ask": "Open as project", **info}


class Bridge:
    """Message handling shared by the page tab and the window. `send` posts one JSON value to the page."""

    def __init__(self, send):
        self.send = send
        self.saves = {}
        self.llm_jobs = {}  # naming request id -> body chunks received so far
        self.llm_running = {}  # naming request id -> {"cancel": Event, "resp": [open response]}

    def handle(self, msg):
        if not isinstance(msg, dict):
            return
        cmd = msg.get("cmd")
        try:
            if cmd == "objects":
                self.send({"cmd": "objects", "auto": bool(msg.get("auto")), "objects": list_objects(orca.host.model()),
                           "filament_colors": filament_colors()})
            elif cmd == "mesh":
                if np is None:
                    raise RuntimeError("numpy is not installed; reload the plugin so OrcaSlicer can install it")
                obj = find_object(orca.host.model(), msg)
                groups = []
                pos, tri = object_mesh(obj, groups)
                for m in mesh_messages(obj.name or "Object", pos, tri, msg.get("req"), groups if len(groups) > 1 else None):
                    self.send(m)
            elif cmd == "examples":
                self.send({"cmd": "examples", "default": EXAMPLE_DEFAULT, "examples": example_names(),
                           "thumbs": example_thumbs()})
            elif cmd == "example":
                for m in file_messages(example_bytes(msg.get("name")), msg.get("req")):
                    self.send(m)
            elif cmd == "save":
                self.save_chunk(msg)
            elif cmd == "llm_status":
                self.send({"cmd": "llm_status", **llm_status(load_ai_settings())})
            elif cmd == "llm_settings":
                store = llm_update(load_ai_settings(), msg.get("settings"))
                save_ai_settings(store)
                self.send({"cmd": "llm_status", "saved": True, **llm_status(store)})
            elif cmd == "llm_test":
                cfg = llm_resolve(load_ai_settings())
                ask_network_permission(cfg["base_url"] + "/models")
                self.run_async(lambda: {"cmd": "llm_test", **llm_check(cfg)},
                               lambda e: {"cmd": "llm_test", "ok": False, "models": [], "error": str(e)})
            elif cmd == "llm_name":
                self.name_chunk(msg)
            elif cmd == "llm_cancel":
                self.cancel_naming(msg.get("id"))
        except Exception as e:  # report to the page instead of failing silently
            if cmd in ("llm_status", "llm_settings", "llm_test"):
                self.send({"cmd": "llm_test" if cmd == "llm_test" else "llm_status", "ok": False,
                           "error": permission_text(e), "models": []})
            elif cmd == "llm_name":
                self.llm_jobs.pop(msg.get("id"), None)
                self.llm_running.pop(msg.get("id"), None)
                self.send({"cmd": "llm_result", "id": msg.get("id"), "ok": False, "error": permission_text(e)})
            elif cmd == "example":
                self.send({"cmd": "file", "req": msg.get("req"), "error": str(e)})
            elif cmd == "save":
                self.saves.pop(msg.get("id"), None)
                self.send({"cmd": "save_error", "id": msg.get("id"), "message": str(e)})
            else:
                self.send({"cmd": "error", "message": f"Mesh Splitter: {e}"})

    def run_async(self, work, on_error, done=None):
        """Run a slow network call off the UI thread; the host marshals post_message back to it."""
        def go():
            try:
                out = work()
            except BaseException as e:  # e.g. OrcaSlicer denied the request; never leave the page waiting
                out = on_error(e)
            (done or self.send)(out)
        threading.Thread(target=go, daemon=True).start()

    def name_chunk(self, msg):
        """AI part naming: the page sends the request body (views + stats) in chunks; send it once complete."""
        jid, part, of = msg["id"], int(msg["part"]), int(msg["of"])
        buf = self.llm_jobs.setdefault(jid, [None] * of)
        buf[part] = msg["data"]
        if any(x is None for x in buf):
            return
        del self.llm_jobs[jid]
        body = json.loads("".join(buf))
        cfg = llm_resolve(load_ai_settings())
        job = self.llm_running[jid] = {"cancel": threading.Event(), "resp": []}
        self.send({"cmd": "llm_progress", "id": jid, "stage": "permission"})
        if cfg["base_url"]:
            ask_network_permission(cfg["base_url"] + ("/messages" if cfg["api"] == "anthropic" else "/chat/completions"))
        last = [0.0, ""]

        def progress(stage, info):  # every stage change, then a few times a second
            now = time.monotonic()
            if not job["cancel"].is_set() and (stage != last[1] or now - last[0] > 0.4):
                last[0], last[1] = now, stage
                self.send({"cmd": "llm_progress", "id": jid, "stage": stage, **info})

        def work():
            code, out = llm_call(cfg, body, progress=progress, cancel=job["cancel"].is_set,
                                 on_response=job["resp"].append)
            return {"cmd": "llm_result", "id": jid, **out}

        def finish(out):  # a cancelled request already answered the page
            if self.llm_running.pop(jid, None) is not None:
                self.send(out)
        self.run_async(work, lambda e: {"cmd": "llm_result", "id": jid, "ok": False, "error": f"Mesh Splitter: {e}"},
                       finish)

    def cancel_naming(self, jid):
        """Cancel: answer the page now, then stop the request (shut the socket so a blocked read returns)."""
        self.llm_jobs.pop(jid, None)
        job = self.llm_running.pop(jid, None)
        if job:
            job["cancel"].set()
            for r in job["resp"]:
                llm_abort(r)
        self.send({"cmd": "llm_result", "id": jid, "ok": False, "cancelled": True, "error": "Cancelled"})

    def save_chunk(self, msg):
        sid, part, of = msg["id"], int(msg["part"]), int(msg["of"])
        buf = self.saves.setdefault(sid, [None] * of)
        buf[part] = msg["data"]
        if any(x is None for x in buf):
            return
        del self.saves[sid]
        data = base64.b64decode("".join(buf))
        if msg.get("mode"):
            self.send({"cmd": "saved", "id": sid, **send_to_orca(data, msg)})
            return
        name = safe_name(msg.get("name"))
        if not savedialog.supported():  # never a file the user didn't pick
            raise RuntimeError("Saving a file needs the system's Save dialog, and Mesh Splitter can't show it in this "
                               "OrcaSlicer." + (" Use Send to Orca instead." if handoff.supported() else ""))
        try:
            path = savedialog.ask(name, last_save_dir() or savedialog.downloads_folder(), handoff.main_window())
        except Exception as e:
            raise RuntimeError(f"The Save dialog didn't open ({e}). Nothing was saved.") from e
        if not path:
            self.send({"cmd": "saved", "id": sid, "cancelled": True})
            return
        write_picked(path, data)
        remember_save_dir(os.path.dirname(path))
        self.send({"cmd": "saved", "id": sid, "path": path, "folder": os.path.dirname(path)})
        if path.lower().endswith(".3mf"):
            name, folder = os.path.basename(path), os.path.dirname(path)
            notify(native_text(
                f"Mesh Splitter saved {name} to {folder}. Press Ctrl+I to import it.",
                f"Mesh Splitter hat {name} in {folder} gespeichert. Mit Strg+I importieren.",
            ))


class MeshSplitterPage(orca.pages.PagesPluginCapabilityBase):
    def __init__(self):
        super().__init__()
        self.bridge = Bridge(self.post_message)

    def get_name(self):
        return "Mesh Splitter"

    def get_ui(self):
        return page_html()

    def get_icon(self):
        # OrcaSlicer takes the absolute path of an .svg and draws it 20 px high
        return os.path.join(os.path.dirname(os.path.abspath(__file__)), "tab-icon.svg")

    def on_message(self, data):
        storage_dir()  # remember the plugin's data folder while a plugin callback is running
        self.bridge.handle(data)

    def on_lifecycle_event(self, event, ctx):
        # May run on any thread: only post (the host marshals it to the UI thread); the page re-requests.
        name = event_name(event)
        if name in PLATE_EVENTS:
            self.post_message({"cmd": "plate_changed", "event": name, "id": str(getattr(ctx, "id", "") or ""),
                               "index": int(getattr(ctx, "index", -1))})


class OpenMeshSplitter(orca.script.ScriptPluginCapabilityBase):
    """Run from the Plugins dialog: opens the splitter in its own window (the tab does the same)."""

    window = None

    def get_name(self):
        return "Open Mesh Splitter window"

    def execute(self):
        storage_dir()  # OrcaSlicer answers storage() only inside a plugin callback, and the window's messages aren't one
        w = OpenMeshSplitter.window
        if w is not None and w.is_open():
            return orca.ExecutionResult.skipped(native_text(
                "Mesh Splitter window is already open", "Das Mesh-Splitter-Fenster ist bereits geöffnet"
            ))
        holder = {}
        bridge = Bridge(lambda m: holder["w"].post(m))
        holder["w"] = OpenMeshSplitter.window = orca.host.ui.create_window(
            html=page_html(), title="Mesh Splitter", width=1400, height=900, on_message=bridge.handle)
        return orca.ExecutionResult.success(native_text("Mesh Splitter opened", "Mesh Splitter geöffnet"))


@orca.plugin
class MeshSplitterPlugin(orca.base):
    def register_capabilities(self):
        # Nothing is declared until the user sets up AI part naming. The plugin writes only its own folder, and the
        # files the user picks in the Save dialog (OrcaSlicer asks to allow each one). Send to Orca and the Save
        # dialog call OrcaSlicer's own toolkit in this process (native.py), so no program is run.
        # Once AI part naming is set up: connect to that one provider's host, and start background threads (the
        # request runs off the UI thread). The first Connect or Name parts click asks OrcaSlicer's permission for
        # the host (ask_network_permission).
        storage_dir()
        ai_host = ai_naming_host()
        if ai_host:
            orca.request_permissions(network=[ai_host], threading=True)
        orca.register_capability(MeshSplitterPage)
        orca.register_capability(OpenMeshSplitter)
