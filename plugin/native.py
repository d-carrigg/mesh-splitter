# Copyright (c) 2026 Darin Carrigg. MIT License: see LICENSE. Official releases: https://github.com/d-carrigg/mesh-splitter
"""The toolkit OrcaSlicer itself runs on, called from inside its process with ctypes.

OrcaSlicer 2.5's plugin API has no file dialog and no call to open a file. The plugin runs inside OrcaSlicer, so it
uses what OrcaSlicer's own window already loaded: GTK and GIO on Linux (wxGTK), Cocoa on macOS (wxOSX). Nothing is
started as a separate program, so nothing needs OrcaSlicer's permission to run a command. Windows uses its system
DLLs directly (savedialog.py, handoff.py).
"""
import ctypes
import ctypes.util
import sys

vp, cp = ctypes.c_void_p, ctypes.c_char_p


# ---------------------------------------------------------------- Linux: GTK 3 and GIO, already in the process

_gtk = []


def gtk():
    """OrcaSlicer's own GTK 3 (and the GLib/GIO under it), or None outside a GTK app. Never loads a second copy:
    calling GTK that the app hasn't started would crash."""
    if not sys.platform.startswith("linux"):
        return None
    if not _gtk:
        lib = ctypes.CDLL(None)
        # GTK is in the process and started: it has a display once the app called gtk_init
        if not (hasattr(lib, "gtk_file_chooser_native_new") and hasattr(lib, "g_dbus_connection_send_message")
                and fn(lib, "gdk_display_get_default", vp)()):
            lib = None
        _gtk.append(lib)
    return _gtk[0]


def fn(lib, name, restype, *argtypes):
    f = getattr(lib, name)
    f.restype, f.argtypes = restype, list(argtypes)
    return f


def gtk_parent(lib):
    """The OrcaSlicer window the user is working in (the active one, else the first visible), for the dialog to
    sit on. None if there is none."""
    class GList(ctypes.Structure):
        pass
    GList._fields_ = [("data", vp), ("next", ctypes.POINTER(GList)), ("prev", ctypes.POINTER(GList))]
    tops = fn(lib, "gtk_window_list_toplevels", ctypes.POINTER(GList))()
    active = fn(lib, "gtk_window_is_active", ctypes.c_int, vp)
    visible = fn(lib, "gtk_widget_get_visible", ctypes.c_int, vp)
    found, node = [], tops
    while node:
        w = node.contents.data
        if w and visible(w):
            found.append((not active(w), len(found), w))
        node = node.contents.next
    fn(lib, "g_list_free", None, ctypes.POINTER(GList))(tops)
    return min(found)[2] if found else None


class GError(ctypes.Structure):
    _fields_ = [("domain", ctypes.c_uint32), ("code", ctypes.c_int), ("message", cp)]


def gerror_text(lib, err):
    """The message of a GError the call filled in (and frees it)."""
    if not err:
        return "unknown error"
    text = err.contents.message.decode("utf-8", "replace")
    fn(lib, "g_error_free", None, ctypes.POINTER(GError))(err)
    return text


# ---------------------------------------------------------------- macOS: Cocoa through the Objective-C runtime

_objc = []


def objc():
    """libobjc with AppKit loaded (already in OrcaSlicer's process), or None off macOS."""
    if sys.platform != "darwin":
        return None
    if not _objc:
        lib = ctypes.CDLL(ctypes.util.find_library("objc"))
        ctypes.CDLL("/System/Library/Frameworks/AppKit.framework/AppKit")
        fn(lib, "objc_getClass", vp, cp)
        fn(lib, "sel_registerName", vp, cp)
        _objc.append(lib)
    return _objc[0]


def cls(name):
    return objc().objc_getClass(name.encode())


def msg(obj, selector, *args, restype=vp, argtypes=()):
    """[obj selector:args...]. objc_msgSend is cast to the exact signature each time, as arm64 requires."""
    lib = objc()
    send = ctypes.CFUNCTYPE(restype, vp, vp, *argtypes)(ctypes.cast(lib.objc_msgSend, vp).value)
    return send(obj, lib.sel_registerName(selector.encode()), *args)


def nsstring(text):
    return msg(cls("NSString"), "stringWithUTF8String:", text.encode("utf-8"), argtypes=(cp,))


def nsarray(*items):
    arr = msg(cls("NSMutableArray"), "array")
    for it in items:
        msg(arr, "addObject:", it, restype=None, argtypes=(vp,))
    return arr


def pystring(ns):
    s = msg(ns, "UTF8String", restype=cp) if ns else None
    return s.decode("utf-8") if s else None
