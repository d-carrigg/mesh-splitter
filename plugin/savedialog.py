# Copyright (c) 2026 Darin Carrigg. MIT License: see LICENSE. Official releases: https://github.com/d-carrigg/mesh-splitter
"""The system's own Save dialog, for the page's file exports.

OrcaSlicer 2.5's plugin API has no file dialog (orca.host.ui has message, windows and notifications only), so the
plugin shows the system one itself, from inside OrcaSlicer's process, on top of OrcaSlicer's window:

  Windows  Save As (comdlg32 GetSaveFileNameW, Explorer style)
  Linux    GtkFileChooserNative from OrcaSlicer's own GTK: GTK's dialog, or the desktop's through its portal
           (Flatpak, or when the desktop asks for it)
  macOS    NSSavePanel from OrcaSlicer's own Cocoa

It only returns the path the user picked: the plugin then writes the file with open(), which OrcaSlicer checks as
usual: it asks the user to allow that file the first time. Where none of these is available the plugin says so
instead of saving anywhere. The dialog starts in Downloads where there is one; nothing is written there unless the
user picks it.
"""
import os
import sys


import native  # noqa: E402

TITLE = "Save from Mesh Splitter"


def supported():
    return os.name == "nt" or sys.platform == "darwin" or native.gtk() is not None


def downloads_folder():
    """The user's Downloads folder (as Windows knows it there: it may have been moved, e.g. to another drive), else
    None. Only where the Save dialog starts: the plugin never writes there unless the user picks it."""
    if os.name != "nt":
        d = os.path.join(os.path.expanduser("~"), "Downloads")
        return d if os.path.isdir(d) else None
    try:
        import ctypes
        from ctypes import wintypes

        class GUID(ctypes.Structure):
            _fields_ = [("Data1", wintypes.DWORD), ("Data2", wintypes.WORD), ("Data3", wintypes.WORD),
                        ("Data4", ctypes.c_ubyte * 8)]
        # FOLDERID_Downloads {374DE290-123F-4565-9164-39C4925E467B}
        fid = GUID(0x374DE290, 0x123F, 0x4565, (ctypes.c_ubyte * 8)(0x91, 0x64, 0x39, 0xC4, 0x92, 0x5E, 0x46, 0x7B))
        out = ctypes.c_wchar_p()
        shell32, ole32 = ctypes.windll.shell32, ctypes.windll.ole32
        shell32.SHGetKnownFolderPath.argtypes = [ctypes.POINTER(GUID), wintypes.DWORD, wintypes.HANDLE,
                                                 ctypes.POINTER(ctypes.c_wchar_p)]
        if shell32.SHGetKnownFolderPath(ctypes.byref(fid), 0, None, ctypes.byref(out)) != 0:
            return None
        try:
            return out.value or None
        finally:
            ole32.CoTaskMemFree(out)
    except Exception:
        return None


FILTERS = {".stl": "STL file", ".3mf": "3MF file", ".zip": "ZIP archive", ".json": "Mesh Splitter session"}


def filter_string(name):
    """'STL file (*.stl)\\0*.stl\\0All files (*.*)\\0*.*\\0' for the file's extension."""
    ext = os.path.splitext(name)[1].lower()
    first = f"{FILTERS.get(ext, ext[1:].upper() + ' file')} (*{ext})\0*{ext}\0" if ext else ""
    return first + "All files (*.*)\0*.*\0"


def ask(name, folder, owner=None):
    """Show Save As for `name` in `folder`. Returns the chosen path, or None if the user cancelled. Raises when the
    dialog can't be shown."""
    if os.name == "nt":
        return _ask_windows(name, folder, owner)
    if sys.platform == "darwin":
        return _ask_mac(name, folder)
    lib = native.gtk()
    if lib is None:
        raise RuntimeError("this system has no Save dialog OrcaSlicer plugins can use")
    return _ask_gtk(lib, name, folder)


def _ask_windows(name, folder, owner):
    import ctypes
    from ctypes import wintypes

    class OPENFILENAMEW(ctypes.Structure):
        _fields_ = [("lStructSize", wintypes.DWORD), ("hwndOwner", wintypes.HWND), ("hInstance", wintypes.HINSTANCE),
                    ("lpstrFilter", wintypes.LPCWSTR), ("lpstrCustomFilter", wintypes.LPWSTR),
                    ("nMaxCustFilter", wintypes.DWORD), ("nFilterIndex", wintypes.DWORD),
                    ("lpstrFile", wintypes.LPWSTR), ("nMaxFile", wintypes.DWORD), ("lpstrFileTitle", wintypes.LPWSTR),
                    ("nMaxFileTitle", wintypes.DWORD), ("lpstrInitialDir", wintypes.LPCWSTR),
                    ("lpstrTitle", wintypes.LPCWSTR), ("Flags", wintypes.DWORD), ("nFileOffset", wintypes.WORD),
                    ("nFileExtension", wintypes.WORD), ("lpstrDefExt", wintypes.LPCWSTR), ("lCustData", wintypes.LPARAM),
                    ("lpfnHook", ctypes.c_void_p), ("lpTemplateName", wintypes.LPCWSTR), ("pvReserved", ctypes.c_void_p),
                    ("dwReserved", wintypes.DWORD), ("FlagsEx", wintypes.DWORD)]

    path_buf = ctypes.create_unicode_buffer(name, 1024)
    ftext = filter_string(name) + "\0"  # a list of null-terminated strings, ended by an empty one
    filt = (ctypes.c_wchar * len(ftext))(*ftext)
    ext = os.path.splitext(name)[1].lstrip(".")
    ofn = OPENFILENAMEW()
    ofn.lStructSize = ctypes.sizeof(OPENFILENAMEW)
    ofn.hwndOwner = owner
    ofn.lpstrFilter = ctypes.cast(filt, wintypes.LPCWSTR)
    ofn.nFilterIndex = 1
    ofn.lpstrFile = ctypes.cast(path_buf, wintypes.LPWSTR)
    ofn.nMaxFile = 1024
    ofn.lpstrInitialDir = folder if folder and os.path.isdir(folder) else None
    ofn.lpstrTitle = TITLE
    ofn.lpstrDefExt = ext or None
    # OFN_OVERWRITEPROMPT | OFN_HIDEREADONLY | OFN_NOCHANGEDIR | OFN_PATHMUSTEXIST | OFN_EXPLORER
    ofn.Flags = 0x2 | 0x4 | 0x8 | 0x800 | 0x80000
    comdlg32 = ctypes.windll.comdlg32
    comdlg32.GetSaveFileNameW.argtypes = [ctypes.POINTER(OPENFILENAMEW)]
    if comdlg32.GetSaveFileNameW(ctypes.byref(ofn)):
        return path_buf.value
    err = comdlg32.CommDlgExtendedError()
    if err:  # not a cancel: say so instead of acting as if the user closed it
        raise RuntimeError(f"Windows could not show the Save dialog (error {err:#x})")
    return None



def _ask_gtk(lib, name, folder):
    import ctypes
    fn, gtk_parent, vp, cp = native.fn, native.gtk_parent, native.vp, native.cp
    ext = os.path.splitext(name)[1].lower()
    # GTK_FILE_CHOOSER_ACTION_SAVE = 1; GTK_RESPONSE_ACCEPT = -3
    dialog = fn(lib, "gtk_file_chooser_native_new", vp, cp, vp, ctypes.c_int, cp, cp)(
        TITLE.encode(), gtk_parent(lib), 1, b"_Save", b"_Cancel")
    if not dialog:
        raise RuntimeError("GTK could not create the Save dialog")
    try:
        fn(lib, "gtk_file_chooser_set_do_overwrite_confirmation", None, vp, ctypes.c_int)(dialog, 1)
        fn(lib, "gtk_file_chooser_set_current_name", None, vp, cp)(dialog, name.encode("utf-8"))
        if folder and os.path.isdir(folder):
            fn(lib, "gtk_file_chooser_set_current_folder", ctypes.c_int, vp, cp)(dialog, os.fsencode(folder))
        new_filter = fn(lib, "gtk_file_filter_new", vp)
        set_name = fn(lib, "gtk_file_filter_set_name", None, vp, cp)
        add_pattern = fn(lib, "gtk_file_filter_add_pattern", None, vp, cp)
        add_filter = fn(lib, "gtk_file_chooser_add_filter", None, vp, vp)  # the chooser takes the filter
        for label, patterns in ([(f"{FILTERS.get(ext, ext[1:].upper() + ' file')} (*{ext})", [ext, ext.upper()])]
                                if ext else []) + [("All files", [""])]:
            f = new_filter()
            set_name(f, label.encode("utf-8"))
            for p in patterns:
                add_pattern(f, f"*{p}".encode())
            add_filter(dialog, f)
        fn(lib, "gtk_native_dialog_set_modal", None, vp, ctypes.c_int)(dialog, 1)
        if fn(lib, "gtk_native_dialog_run", ctypes.c_int, vp)(dialog) != -3:
            return None
        raw = fn(lib, "gtk_file_chooser_get_filename", vp, vp)(dialog)
        if not raw:  # e.g. a location that isn't a local file
            raise RuntimeError("the Save dialog didn't give a local file")
        try:
            return os.fsdecode(ctypes.string_at(raw))
        finally:
            fn(lib, "g_free", None, vp)(raw)
    finally:
        fn(lib, "g_object_unref", None, vp)(dialog)


def _ask_mac(name, folder):
    import ctypes
    cls, msg, nsarray, nsstring, pystring, vp = native.cls, native.msg, native.nsarray, native.nsstring, native.pystring, native.vp
    panel = msg(cls("NSSavePanel"), "savePanel")
    if not panel:
        raise RuntimeError("macOS could not create the Save panel")
    msg(panel, "setTitle:", nsstring(TITLE), restype=None, argtypes=(vp,))
    msg(panel, "setNameFieldStringValue:", nsstring(name), restype=None, argtypes=(vp,))
    msg(panel, "setCanCreateDirectories:", True, restype=None, argtypes=(ctypes.c_bool,))
    ext = os.path.splitext(name)[1].lstrip(".")
    if ext:  # keeps the extension when the user retypes the name; other extensions are still allowed
        msg(panel, "setAllowedFileTypes:", nsarray(nsstring(ext)), restype=None, argtypes=(vp,))
        msg(panel, "setAllowsOtherFileTypes:", True, restype=None, argtypes=(ctypes.c_bool,))
    if folder and os.path.isdir(folder):
        url = msg(cls("NSURL"), "fileURLWithPath:isDirectory:", nsstring(folder), True, argtypes=(vp, ctypes.c_bool))
        msg(panel, "setDirectoryURL:", url, restype=None, argtypes=(vp,))
    if msg(panel, "runModal", restype=ctypes.c_long) != 1:  # NSModalResponseOK
        return None
    return pystring(msg(msg(panel, "URL"), "path"))


if __name__ == "__main__" and len(sys.argv) > 1:  # manual check on Windows: python savedialog.py name.stl
    print(ask(sys.argv[1], downloads_folder()))
