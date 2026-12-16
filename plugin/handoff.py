# Copyright (c) 2026 Darin Carrigg. MIT License: see LICENSE. Official releases: https://github.com/d-carrigg/mesh-splitter
"""Hand a file to the running OrcaSlicer, the way a second launch of OrcaSlicer does.

OrcaSlicer 2.5's plugin API has no call to add a file to the plate. But when OrcaSlicer is started a second time
with a file, the new process passes its command line to the one already running and quits, and the running one
loads the file as if it were dropped on the plate (OtherInstanceMessageHandler in OrcaSlicer's InstanceCheck.cpp).
The plugin runs inside that running OrcaSlicer, so it sends the same message itself:

  Windows  WM_COPYDATA (dwData 1, UTF-16 text) to OrcaSlicer's main window (class wxWindowNR with the
           Instance_Hash_Minor property) in this process
  Linux    the AnotherInstance method on the session bus, com.orcaslicer.OrcaSlicer.InstanceCheck.Object<hash>,
           sent with OrcaSlicer's own GIO (native.py)
  macOS    the distributed notification OtherOrcaSlicerInstanceMessage<hash> with the text as userInfo "data",
           posted with OrcaSlicer's own Cocoa (native.py). (An open-documents Apple Event would open a 3MF in a
           new OrcaSlicer window instead.)

<hash> names this OrcaSlicer: its lock file is <data folder>/cache/<hash>.lock on Linux and macOS.
Nothing runs as a separate program, so the plugin needs no permission to run commands.

The text is the command line in OrcaSlicer's escaped form: "orca-slicer";"<path>". A 3MF that comes in this way
gets OrcaSlicer's usual question when the plate isn't empty: Open as project, or Import geometry only.
"""
import ctypes
import os
import re
import sys

import native  # noqa: E402


def payload(paths):
    """Command line as OrcaSlicer's escape_strings_cstyle writes it; the first item stands for the executable."""
    def esc(s):
        return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'
    return ";".join(esc(a) for a in ["orca-slicer", *paths])


def supported():
    return os.name == "nt" or sys.platform == "darwin" or native.gtk() is not None


def send(paths, storage):
    """Ask this OrcaSlicer to load `paths`. `storage` is the plugin's storage folder (macOS finds OrcaSlicer's lock
    files from it). Raises RuntimeError when this OrcaSlicer can't be reached."""
    paths = [os.path.abspath(p) for p in paths]
    if os.name == "nt":
        return _send_windows(paths)
    if sys.platform == "darwin":
        return _send_mac(paths, storage)
    lib = native.gtk()
    if lib is not None:
        return _send_dbus(lib, paths, storage)
    raise RuntimeError("Sending to the plate is not available on this system")


def main_window():
    """OrcaSlicer's main window in this process (Windows): class wxWindowNR with the Instance_Hash_Minor property,
    or None (always None off Windows)."""
    if os.name != "nt":
        return None
    from ctypes import wintypes
    user32, kernel32 = ctypes.windll.user32, ctypes.windll.kernel32
    me = kernel32.GetCurrentProcessId()
    found = []
    enum_proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.GetPropW.restype = wintypes.HANDLE
    user32.GetPropW.argtypes = [wintypes.HWND, wintypes.LPCWSTR]

    def visit(hwnd, _):
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value != me:
            return True
        cls = ctypes.create_unicode_buffer(64)
        user32.GetClassNameW(hwnd, cls, 64)
        if cls.value == "wxWindowNR" and user32.GetPropW(hwnd, "Instance_Hash_Minor"):
            found.append(hwnd)
            return False
        return True
    user32.EnumWindows(enum_proc(visit), 0)
    return found[0] if found else None


def _send_windows(paths):
    from ctypes import wintypes
    user32 = ctypes.windll.user32
    hwnd = main_window()
    if not hwnd:
        raise RuntimeError("OrcaSlicer's main window was not found")

    class COPYDATASTRUCT(ctypes.Structure):
        _fields_ = [("dwData", ctypes.c_size_t), ("cbData", wintypes.DWORD), ("lpData", ctypes.c_void_p)]
    buf = ctypes.create_unicode_buffer(payload(paths))
    data = COPYDATASTRUCT(1, ctypes.sizeof(buf), ctypes.cast(buf, ctypes.c_void_p))
    user32.SendMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, ctypes.c_void_p]
    # PostMessage can't carry WM_COPYDATA; SendMessage from the UI thread to its own window runs the handler
    # right away, and OrcaSlicer only queues the load there (wxPostEvent), so this returns at once.
    user32.SendMessageW(hwnd, 0x004A, 0, ctypes.byref(data))


def data_folder(storage):
    """OrcaSlicer's data folder from the plugin's storage folder: <data>/orca_plugins/plugin_data/<plugin> for a
    local plugin, <data>/orca_plugins/plugin_data/subscribed/<user>/<plugin> for one from OrcaCloud
    (PluginManager.cpp)."""
    d = os.path.abspath(storage)
    while os.path.basename(d) != "orca_plugins":
        parent = os.path.dirname(d)
        if parent == d:
            raise RuntimeError(f"OrcaSlicer's data folder was not found above {storage}")
        d = parent
    return os.path.dirname(d)


def lock_hashes(storage):
    """<hash> of each OrcaSlicer lock file in this OrcaSlicer's data folder, newest first. OrcaSlicer's own folder:
    no permission needed."""
    cache = os.path.join(data_folder(storage), "cache")
    try:
        names = [n for n in os.listdir(cache) if re.fullmatch(r"\d+\.lock", n)]
    except OSError:
        return []
    names.sort(key=lambda n: os.path.getmtime(os.path.join(cache, n)), reverse=True)
    return [n[:-5] for n in names]


def pick_instance(names, owner_pid, me, mine):
    """The <hash> of this OrcaSlicer among `names` [(<hash>, bus name)] on the session bus, or None. The one whose
    owner is this process (`owner_pid(name)` == `me`): another OrcaSlicer started from the same program has the same
    <hash>, and whichever started first owns the name. In a Flatpak sandbox the bus reports the host's PID of the
    D-Bus proxy, never ours: then the one name with a lock file in this OrcaSlicer's data folder (`mine`), or the
    only OrcaSlicer on the bus."""
    ids = [h for h, name in names if owner_pid(name) == me]
    if ids:
        return ids[0]
    ours = {h for h, _ in names if h in mine}
    if len(ours) == 1:
        return ours.pop()
    return names[0][0] if len({h for h, _ in names}) == 1 else None


def _send_dbus(lib, paths, storage=None):
    GError, cp, fn, gerror_text, vp = native.GError, native.cp, native.fn, native.gerror_text, native.vp
    err = ctypes.POINTER(GError)()
    bus = fn(lib, "g_bus_get_sync", vp, ctypes.c_int, vp, ctypes.c_void_p)(2, None, ctypes.byref(err))  # SESSION
    if not bus:
        raise RuntimeError(f"OrcaSlicer was not found on the session bus ({gerror_text(lib, err)})")
    unref = fn(lib, "g_object_unref", None, vp)
    try:
        # Only this process's OrcaSlicer: another OrcaSlicer started from the same program has the same <hash>, and
        # whichever started first owns the name
        mine = set(lock_hashes(storage)) if storage else set()
        h = pick_instance(_bus_names(lib, bus), lambda name: _owner_pid(lib, bus, name), os.getpid(), mine)
        if h is None:
            raise RuntimeError("this OrcaSlicer isn't on the session bus. Another OrcaSlicer started from the same "
                               "program may be open. Close it, or send from that one")
        iface = "com.orcaslicer.OrcaSlicer.InstanceCheck.Object" + h
        message = fn(lib, "g_dbus_message_new_method_call", vp, cp, cp, cp, cp)(
            iface.encode(), ("/com/orcaslicer/OrcaSlicer/InstanceCheck/Object" + h).encode(), iface.encode(),
            b"AnotherInstance")
        try:
            text = fn(lib, "g_variant_new_string", vp, cp)(payload(paths).encode("utf-8"))
            body = fn(lib, "g_variant_new_tuple", vp, ctypes.POINTER(vp), ctypes.c_size_t)((vp * 1)(text), 1)
            fn(lib, "g_dbus_message_set_body", None, vp, vp)(message, body)
            fn(lib, "g_dbus_message_set_flags", None, vp, ctypes.c_int)(message, 1)  # NO_REPLY_EXPECTED
            ok = fn(lib, "g_dbus_connection_send_message", ctypes.c_int, vp, vp, ctypes.c_int, vp, ctypes.c_void_p)(
                bus, message, 0, None, ctypes.byref(err))
            if not ok:
                raise RuntimeError(f"OrcaSlicer did not take the file: {gerror_text(lib, err)}")
            fn(lib, "g_dbus_connection_flush_sync", ctypes.c_int, vp, vp, ctypes.c_void_p)(bus, None, None)
        finally:
            unref(message)
    finally:
        unref(bus)  # g_bus_get_sync's reference; the shared connection stays open


def _bus_names(lib, bus):
    """(<hash>, bus name) of every OrcaSlicer on the session bus (org.freedesktop.DBus.ListNames)."""
    GError, cp, fn, gerror_text, vp = native.GError, native.cp, native.fn, native.gerror_text, native.vp
    err = ctypes.POINTER(GError)()
    reply = fn(lib, "g_dbus_connection_call_sync", vp, vp, cp, cp, cp, cp, vp, vp, ctypes.c_int, ctypes.c_int, vp,
               ctypes.c_void_p)(bus, b"org.freedesktop.DBus", b"/org/freedesktop/DBus", b"org.freedesktop.DBus",
                                b"ListNames", None, None, 0, 5000, None, ctypes.byref(err))
    if not reply:
        raise RuntimeError(f"OrcaSlicer was not found on the session bus ({gerror_text(lib, err)})")
    child = fn(lib, "g_variant_get_child_value", vp, vp, ctypes.c_size_t)
    count = fn(lib, "g_variant_n_children", ctypes.c_size_t, vp)
    get_str = fn(lib, "g_variant_get_string", cp, vp, vp)
    unref = fn(lib, "g_variant_unref", None, vp)
    names = child(reply, 0)
    found = []
    for i in range(count(names)):
        v = child(names, i)
        m = re.fullmatch(r"com\.orcaslicer\.OrcaSlicer\.InstanceCheck\.Object(\d+)", get_str(v, None).decode())
        if m:
            found.append((m.group(1), m.group(0)))
        unref(v)
    unref(names)
    unref(reply)
    return found


def _bus_call(lib, bus, method, arg):
    """org.freedesktop.DBus.<method>(arg) on the bus itself; its one result (a GVariant the caller frees)."""
    GError, cp, fn, gerror_text, vp = native.GError, native.cp, native.fn, native.gerror_text, native.vp
    err = ctypes.POINTER(GError)()
    args = fn(lib, "g_variant_new_tuple", vp, ctypes.POINTER(vp), ctypes.c_size_t)(
        (vp * 1)(fn(lib, "g_variant_new_string", vp, cp)(arg.encode())), 1)
    reply = fn(lib, "g_dbus_connection_call_sync", vp, vp, cp, cp, cp, cp, vp, vp, ctypes.c_int, ctypes.c_int, vp,
               ctypes.c_void_p)(bus, b"org.freedesktop.DBus", b"/org/freedesktop/DBus", b"org.freedesktop.DBus",
                                method.encode(), args, None, 0, 5000, None, ctypes.byref(err))
    if not reply:
        raise RuntimeError(gerror_text(lib, err))
    out = fn(lib, "g_variant_get_child_value", vp, vp, ctypes.c_size_t)(reply, 0)
    fn(lib, "g_variant_unref", None, vp)(reply)
    return out


def _owner_pid(lib, bus, name):
    """The process that owns a bus name, or None when the bus can't say."""
    try:
        v = _bus_call(lib, bus, "GetConnectionUnixProcessID", name)
    except RuntimeError:
        return None
    pid = native.fn(lib, "g_variant_get_uint32", ctypes.c_uint32, native.vp)(v)
    native.fn(lib, "g_variant_unref", None, native.vp)(v)
    return pid


def _send_mac(paths, storage):
    """Post the message OrcaSlicer listens for (InstanceCheckMac.mm). Every lock file in our data folder names an
    OrcaSlicer that may be running; one that isn't just has no listener."""
    cls, msg, nsstring, vp = native.cls, native.msg, native.nsstring, native.vp
    hashes = lock_hashes(storage)
    if not hashes:
        raise RuntimeError("OrcaSlicer's lock file was not found")
    info = msg(cls("NSDictionary"), "dictionaryWithObject:forKey:", nsstring(payload(paths)), nsstring("data"),
               argtypes=(vp, vp))
    center = msg(cls("NSDistributedNotificationCenter"), "defaultCenter")
    for h in hashes:
        msg(center, "postNotificationName:object:userInfo:deliverImmediately:", nsstring(
            "OtherOrcaSlicerInstanceMessage" + h), None, info, True, restype=None, argtypes=(vp, vp, vp, ctypes.c_bool))
