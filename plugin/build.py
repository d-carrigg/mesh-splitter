"""Build the OrcaSlicer plugin: bundle app/ (index.html, styles.css, main.js) into one self-contained page and package it in a wheel.

    cd plugin && npm ci && python build.py              ->  dist/mesh_splitter_copy_any.whl  (unofficial copy)
    cd plugin && npm ci && python build.py --name meshsplitter   ->  dist/mesh_splitter_any.whl  (official name)

Builds are named as an unofficial copy unless --name meshsplitter is given or MESH_SPLITTER_NAME=meshsplitter is set
(the official repo sets it as an Actions variable). So a fork or clone that builds and publishes gets its own plugin
name and key and its page does not say "Official build"; only the official repo's CI keeps "Mesh Splitter" and
mesh_splitter_any, so existing installs keep updating.

The wheel holds the package mesh_splitter_any/ (__init__.py = plugin.py with llm_providers inlined, handoff.py,
project3mf.py and savedialog.py for Send to Orca and file exports, page.html = the bundled page, tab-icon.svg = the
tab's icon, examples/*.msx = the home screen's example models, compacted from examples/, and examples/*.png their pictures) and its .dist-info. Code and the page are plain text, so a
reviewer can read them as shipped. OrcaSlicer
installs .whl plugins (Plugins > Install local plugin) and imports the package named in top_level.txt.
The file name has no version so the local plugin key, and with it the plugin's saved settings, stay the same
across updates.

OrcaSlicer loads plugin pages with wxWebView::SetPage (WebView2 NavigateToString on Windows, ~2 MB cap),
from a file:// base and with no network promise, so the CDN importmap is replaced by an esbuild bundle of
app/main.js (three, three-mesh-bvh, fflate from node_modules, versions pinned in package.json to match the
importmap), and app/styles.css is inlined, since the page can't load files next to it.
"""
import argparse
import array
import base64
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP = HERE.parent / "app"
SEGMENT = APP / "index.html"
MAX_PAGE = 1_800_000  # bytes; stay clear of WebView2's 2 MB NavigateToString limit

IMPORTMAP_RE = re.compile(r'<script type="importmap">.*?</script>\s*', re.S)
MODULE_RE = re.compile(r'<script type="module" src="\./main\.js"></script>')
STYLE_RE = re.compile(r'<link rel="stylesheet" href="\./styles\.css">')


def check_versions(html):
    """The importmap pins CDN versions; package.json must pin the same ones."""
    pkg = json.loads((HERE / "package.json").read_text())["devDependencies"]
    for name in ("three", "three-mesh-bvh", "three-bvh-csg", "fflate"):
        m = re.search(rf"/npm/{re.escape(name)}@([\d.]+)/", html)
        if m and m.group(1) != pkg[name]:
            sys.exit(f"{name}: app/index.html uses {m.group(1)}, package.json pins {pkg[name]}")


def bundle():
    # main.js imports ./core.js etc. next to it; bare imports (three, fflate, ...) resolve from plugin/node_modules
    esbuild = HERE / "node_modules" / ".bin" / ("esbuild.cmd" if sys.platform == "win32" else "esbuild")
    out = subprocess.run(
        [str(esbuild), str(APP / "main.js"), "--bundle", "--minify", "--format=esm", "--target=es2020",
         "--legal-comments=none", "--log-level=warning"],
        cwd=HERE, check=True, capture_output=True, text=True, encoding="utf-8",
        env={**os.environ, "NODE_PATH": str(HERE / "node_modules")})
    if out.stderr.strip():
        print(out.stderr, file=sys.stderr)
    return out.stdout


def build_page():
    html = SEGMENT.read_text(encoding="utf-8")
    check_versions(html)
    m, st = MODULE_RE.search(html), STYLE_RE.search(html)
    if not m or not st or not IMPORTMAP_RE.search(html):
        sys.exit("app/index.html: importmap, main.js script or styles.css link not found")
    js = bundle().replace("</script", "<\\/script")
    css = (APP / "styles.css").read_text(encoding="utf-8")
    page = html[:m.start()] + '<script type="module">' + js + "</script>" + html[m.end():]
    page = STYLE_RE.sub(lambda _: "<style>\n" + css + "</style>", page)
    page = IMPORTMAP_RE.sub("", page)
    if re.search(r"cdn\.jsdelivr\.net", page):  # build check, not URL sanitizing
        sys.exit("bundled page still references the CDN")
    return page


LLM_IMPORT_RE = re.compile(r"^from llm_providers import (.+?)  # noqa: E402  __LLM_PROVIDERS__$", re.M)


def inline_llm(src):
    """Replace plugin.py's `from llm_providers import ...` with that module's code (one file to install)."""
    m = LLM_IMPORT_RE.search(src)
    if not m:
        sys.exit("plugin.py: llm_providers import marker not found")
    mod = (HERE.parent / "server" / "llm_providers.py").read_text(encoding="utf-8")
    doc = re.match(r'^"""(.*?)"""\n', mod, re.S)
    mod = mod[doc.end():]  # the module docstring becomes comments: it says when the code connects and to where
    notes = "\n".join(("# " + line).rstrip() for line in doc.group(1).strip().splitlines())
    aliases = "\n".join(f"{a.strip()} = {n.strip()}" for n, a in
                         (x.split(" as ") for x in m.group(1).split(",")) if n.strip() != a.strip())
    block = f"# ---- inlined from server/llm_providers.py (AI part naming) ----\n{notes}\n{mod.strip()}\n{aliases}\n# ---- end llm_providers ----"
    return src[:m.start()] + block + src[m.end():]


def project_version():
    """The single source of the version: [project].version in the repo's pyproject.toml."""
    m = re.search(r'^version\s*=\s*"([^"]+)"', (HERE.parent / "pyproject.toml").read_text(encoding="utf-8"), re.M)
    if not m:
        sys.exit("pyproject.toml: no [project] version")
    return m.group(1)


NAME_ENV, OFFICIAL_ID = "MESH_SPLITTER_NAME", "meshsplitter"
OFFICIAL_NAME, OFFICIAL_PACKAGE = "Mesh Splitter", "mesh_splitter_any"
COPY_NAME, COPY_PACKAGE = "Mesh Splitter (unofficial copy)", "mesh_splitter_copy_any"  # OrcaCloud wants the _any suffix
OFFICIAL_LINE_RE = re.compile(r'<p id="official"[^>]*>.*?</p>', re.S)
COPY_LINE = ('<p id="official" class="sub"><span data-i18n="unofficialCopy">Unofficial copy. The official Mesh Splitter is by</span> '
             '<a href="https://github.com/d-carrigg/mesh-splitter#official-releases" target="_blank" rel="noopener">@dcarrigg</a>.</p>')
IMPORTED = ["handoff", "project3mf", "savedialog"]  # what plugin.py imports
SUBMODULES = IMPORTED + ["native"]  # plugin/<name>.py, shipped next to __init__.py (native: for the other two)
SUBMODULE_RE = re.compile(rf"^import ({'|'.join(SUBMODULES)})  # noqa: E402$", re.M)
HEADER_RE = re.compile(r"\A# /// script\n(.*?)^# ///\n", re.S | re.M)


def header_field(header, key):
    m = re.search(rf'^# {key} = "(.*)"$', header, re.M)
    if not m:
        sys.exit(f"plugin.py: no {key} in the script header")
    return m.group(1)


def as_copy(src, page):
    """Rename the plugin to the unofficial copy name and replace the page's "Official build" line."""
    name_line = f'# name = "{OFFICIAL_NAME}"'
    if src.count(name_line) != 1:
        sys.exit(f"plugin.py: expected one `{name_line}` in the script header")
    if len(OFFICIAL_LINE_RE.findall(page)) != 1:
        sys.exit('app/index.html: expected one <p id="official"> line')
    return src.replace(name_line, f'# name = "{COPY_NAME}"'), OFFICIAL_LINE_RE.sub(COPY_LINE, page)


BLOB_RE = re.compile(r"[A-Za-z0-9+/=]{200,}")
PY_MAX = 200_000
# The home screen's examples: every examples/<name>/<name>_parts.3mf (examples/app_examples.mjs, plugin.py example_names)
# but those in NOT_IN_PLUGIN (plugin.py NOT_IN_PLUGIN: the rocket doesn't slice whole)
NOT_IN_PLUGIN = {"rocket"}
EXAMPLES = sorted(d.name for d in (HERE.parent / "examples").iterdir()
                  if d.name not in NOT_IN_PLUGIN and (d / f"{d.name}_parts.3mf").is_file())
EXAMPLE_MAGIC = b"MSX1"  # app/mesh.js parseExample
EXAMPLE_SCALE = 100_000  # 3MF coordinates have 5 decimals: stored as exact integers of 0.00001 mm


def compact_example(data):
    """A multi-part 3MF as a compact file for the plugin's home screen, about 40% smaller than the 3MF and lossless:
    "MSX1", a uint32 length, a JSON header {scale, parts: [{name, filament, v, t}]}, then zlib of int32s: each
    part's x, y and z as differences from the previous vertex, then each part's triangle corners as differences
    from the previous corner. Parts are in the order app/mesh.js parse3MF reads them."""
    z = zipfile.ZipFile(io.BytesIO(data))
    ns = "{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}"
    model = ET.fromstring(z.read("3D/3dmodel.model"))
    objs = {o.get("id"): o for o in model.iter(ns + "object")}
    cfg = {}
    if "Metadata/model_settings.config" in z.namelist():
        for part in ET.fromstring(z.read("Metadata/model_settings.config")).iter("part"):
            md = {m.get("key"): m.get("value") for m in part.iter("metadata")}
            cfg[part.get("id")] = {"name": md.get("name"), "filament": int(md.get("extruder") or 0)}
    parts, pos, tri = [], [], []

    def add(oid):
        o = objs[oid]
        mesh = o.find(ns + "mesh")
        if mesh is not None:
            v = [[round(float(e.get(k)) * EXAMPLE_SCALE) for k in "xyz"] for e in mesh.iter(ns + "vertex")]
            t = [int(e.get(k)) for e in mesh.iter(ns + "triangle") for k in ("v1", "v2", "v3")]
            for k in range(3):
                prev = 0
                for p in v:
                    pos.append(p[k] - prev); prev = p[k]
            prev = 0
            for c in t:
                tri.append(c - prev); prev = c
            c = cfg.get(oid, {})
            parts.append({"name": c.get("name") or o.get("name") or "", "filament": c.get("filament", 0), "v": len(v), "t": len(t) // 3})
        comps = o.find(ns + "components")
        for c in (comps if comps is not None else []):
            if c.get("transform") or c.get("{http://schemas.microsoft.com/3dmanufacturing/production/2015/06}path"):
                sys.exit("compact_example: components with transforms or paths are not supported")
            add(c.get("objectid"))

    for it in model.iter(ns + "item"):
        if it.get("transform"):
            sys.exit("compact_example: build items with transforms are not supported")
        add(it.get("objectid"))
    body = array.array("i", pos + tri)
    if sys.byteorder != "little":
        body.byteswap()
    head = json.dumps({"scale": EXAMPLE_SCALE, "parts": parts}, ensure_ascii=False).encode("utf-8")
    return EXAMPLE_MAGIC + len(head).to_bytes(4, "little") + head + zlib.compress(body.tobytes(), 9)


def review_risks(files):
    """OrcaCloud's automated review decodes encoded payloads and can't read a huge .py: either rates the plugin
    Medium (#5, #75). Ship code and the page as plain files instead (#77)."""
    for name, text in files.items():
        if BLOB_RE.search(text):
            sys.exit(f"{name}: has a {len(BLOB_RE.search(text).group()):,}-character encoded run. OrcaCloud's review "
                     "decodes it and rates the plugin Medium: ship it as a plain file in the wheel (write_wheel).")
        if name.endswith(".py") and len(text) > PY_MAX:
            sys.exit(f"{name}: {len(text):,} characters, over {PY_MAX:,}. OrcaCloud's review can't read a .py that "
                     "large and rates the plugin Medium: move the bulk into its own plain file in the wheel.")


def write_wheel(out, src, page, version, package):
    """A pure-Python wheel: OrcaSlicer reads Name/Version/Summary/Author/Requires-Dist from METADATA."""
    m = HEADER_RE.match(src)
    if not m:
        sys.exit("plugin.py: script header not found")
    header, code = m.group(1), src[m.end():]
    deps = json.loads(re.search(r"^# dependencies = (\[.*\])$", header, re.M).group(1))
    # Name is the package name. OrcaSlicer 2.6 installs the wheel with uv, which refuses a Name with a space or a
    # .dist-info folder named differently from Name. An OrcaCloud listing may read the package to import from Name or
    # from the .dist-info folder, so all three agree. OrcaSlicer shows Name for a local install and the listing's name
    # for an OrcaCloud install.
    info = f"{package}-{version}.dist-info/"
    if sorted(SUBMODULE_RE.findall(code)) != IMPORTED:
        sys.exit(f"plugin.py: expected `import <name>  # noqa: E402` for each of {IMPORTED}")
    code = SUBMODULE_RE.sub(r"from . import \1  # noqa: E402", code)  # in the package they're siblings
    files = {
        f"{package}/__init__.py": code,
        **{f"{package}/{m}.py": SUBMODULE_RE.sub(r"from . import \1  # noqa: E402", (HERE / f"{m}.py").read_text(encoding="utf-8"))
           for m in SUBMODULES},
        f"{package}/page.html": page,
        f"{package}/tab-icon.svg": (HERE / "tab-icon.svg").read_text(encoding="utf-8"),
        info + "METADATA": "Metadata-Version: 2.1\n"
                           f"Name: {package}\nVersion: {version}\n"
                           f"Summary: {header_field(header, 'description')}\nAuthor: {header_field(header, 'author')}\n"
                           "License: MIT\nLicense-File: LICENSE\nRequires-Python: >=3.12\n" + "".join(f"Requires-Dist: {d}\n" for d in deps),
        info + "WHEEL": "Wheel-Version: 1.0\nGenerator: mesh-splitter plugin/build.py\nRoot-Is-Purelib: true\n"
                        "Tag: py3-none-any\n",
        info + "top_level.txt": package + "\n",
        info + "LICENSE": (HERE.parent / "LICENSE").read_text(encoding="utf-8"),
    }
    review_risks(files)
    # The home screen's example models, compacted from the 3MF files in examples/ (plugin.py example_bytes)
    files.update({f"{package}/examples/{n}.msx": compact_example((HERE.parent / "examples" / n / f"{n}_parts.3mf").read_bytes()) for n in EXAMPLES})
    files.update({f"{package}/examples/{n}.png": (HERE.parent / "examples" / n / f"{n}_thumb.png").read_bytes()
                  for n in EXAMPLES if (HERE.parent / "examples" / n / f"{n}_thumb.png").is_file()})
    record = ""
    for name, text in files.items():
        data = text if isinstance(text, bytes) else text.encode("utf-8")
        digest = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).rstrip(b"=").decode("ascii")
        record += f"{name},sha256={digest},{len(data)}\n"
    files[info + "RECORD"] = record + f"{info}RECORD,,\n"
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in files.items():
            z.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), text if isinstance(text, bytes) else text.encode("utf-8"), zipfile.ZIP_DEFLATED)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--version", default=project_version(), help="defaults to [project].version in pyproject.toml")
    ap.add_argument("--name", default=os.environ.get(NAME_ENV, ""),
                    help=f"{OFFICIAL_ID} for the official name and key (default: ${NAME_ENV}); anything else builds an unofficial copy")
    ap.add_argument("--out", help="defaults to dist/<package>.whl")
    ap.add_argument("--page-out", help="also write the bundled page here (for testing in a browser)")
    a = ap.parse_args()
    a.official = a.name == OFFICIAL_ID
    package = OFFICIAL_PACKAGE if a.official else COPY_PACKAGE
    page = build_page()
    size = len(page.encode("utf-8"))
    if size > MAX_PAGE:
        sys.exit(f"bundled page is {size:,} bytes; OrcaSlicer's webview limit is about 2 MB")
    src = inline_llm((HERE / "plugin.py").read_text(encoding="utf-8"))
    if src.count("__VERSION__") != 1:
        sys.exit("plugin.py: expected one __VERSION__")
    src = src.replace("__VERSION__", a.version)
    if not a.official:
        src, page = as_copy(src, page)
    out = Path(a.out or HERE / "dist" / f"{package}.whl")
    write_wheel(out, src, page, a.version, package)
    kind = "official" if a.official else "unofficial copy"
    if a.page_out:
        page_out = Path(a.page_out)
        page_out.parent.mkdir(parents=True, exist_ok=True)
        page_out.write_text(page, encoding="utf-8")
    print(f"{out}  (page {size:,} bytes, plugin {out.stat().st_size:,} bytes, v{a.version}, {kind})")


if __name__ == "__main__":
    main()
