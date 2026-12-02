"""Build the MakerWorld / Printables upload kit for the snowman, excavator and desk lamp.

    uv run --with manifold3d --with trimesh --with scikit-image --with scipy python examples/publish/make_kit.py

Writes examples/publish/<name>/:
- <name>_colors.3mf: the whole model as one object, one part per filament (for OrcaSlicer / Bambu Studio + AMS)
- stl/<name>_<filament>.stl: the same color bodies as STLs, in place (load them together as one multi-part object)
- parts/<Part>.stl: the model's CAD parts, the split Mesh Splitter reproduces
- <name>.glb, <name>_parts.glb: colored model and its parts, for the cover renders (covers/)
The geometry comes from examples/make_models.py, so the kit always matches the example models.
"""
import io
import json
import pathlib
import sys
import zipfile

import manifold3d as m3
import numpy as np
import trimesh

HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
import make_models as mm  # noqa: E402

# Bambu PLA Basic colors (name, hex). Each model needs at most 5, so it prints with one AMS plus at most one swap.
F = {"White": "#FFFFFF", "Black": "#000000", "Orange": "#FF6A13", "Red": "#C12E1F", "Cocoa Brown": "#6F5034",
     "Sunflower Yellow": "#FEC600", "Gray": "#8E9089", "Silver": "#A6A9AA"}

# Each body's design color -> filament. Parts given as one body use PART[part].
MODELS = {
    "snowman": {
        "part": {"Scarf": "Red", "Left arm": "Cocoa Brown", "Right arm": "Cocoa Brown"},
        "color": {mm.SNOW: "White", mm.COAL: "Black", mm.HAT: "Black", mm.CARROT: "Orange", mm.RED: "Red",
                  mm.GREEN: "Black", mm.WOOD: "Cocoa Brown", mm.STRAW: "Orange"},
    },
    "excavator": {
        "part": {"Tracks": "Black", "Boom": "Sunflower Yellow", "Stick": "Sunflower Yellow", "Bucket": "Gray"},
        "color": {"#f5a800": "Sunflower Yellow", "#2c3e50": "Black"},
    },
    "lamp": {
        "part": {"Base": "Black", "Lower arm": "Silver", "Upper arm": "Silver", "Shade": "Red"},
        "color": {"#b08d57": "Silver", "#fff3c8": "White"},
    },
}
FLOOR = m3.Manifold.cube([1000, 1000, 500]).translate([-500, -500, 0])


def bodies(name):
    """[(part, filament, manifold)], details after the part's main body (so details win where they overlap)."""
    spec, out = MODELS[name], []
    for part, subs in getattr(mm, name)().items():
        subs = subs if isinstance(subs, list) else [(subs, None)]
        for k, (man, col) in enumerate(subs):
            fil = spec["color"][col] if col else spec["part"][part]
            out.append((part, fil, man ^ FLOOR, k > 0))
    return out


def tm(man):
    mesh = man.to_mesh()
    assert man.status() == m3.Error.NoError and not man.is_empty()
    return trimesh.Trimesh(mesh.vert_properties[:, :3], mesh.tri_verts, process=False)  # closed: manifold output


def color_volumes(bs):
    """One closed solid per filament, no overlaps: details first, each body minus everything already taken."""
    order = [b for b in bs if b[3]] + [b for b in bs if not b[3]]
    taken, vol = m3.Manifold(), {}
    for part, fil, man, _ in order:
        piece = man - taken
        taken = taken + man
        if not piece.is_empty():
            vol[fil] = vol[fil] + piece if fil in vol else piece
    return vol


def write_3mf(path, name, vols):
    """3MF with one object and one part per filament, like Mesh Splitter's parts 3MF, plus each part's filament."""
    fils = list(vols)
    objs, comps, cfg = [], [], []
    for i, fil in enumerate(fils, 1):
        t = vols[fil]
        v = "\n".join(f'<vertex x="{x:.5f}" y="{y:.5f}" z="{z:.5f}"/>' for x, y, z in t.vertices)
        f = "\n".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in t.faces)
        objs.append(f'  <object id="{i}" type="model" name="{fil}">\n   <mesh>\n    <vertices>\n{v}\n    </vertices>\n'
                    f'    <triangles>\n{f}\n    </triangles>\n   </mesh>\n  </object>')
        comps.append(f'<component objectid="{i}"/>')
        cfg.append(f'    <part id="{i}" subtype="normal_part">\n      <metadata key="name" value="{fil}"/>\n'
                   f'      <metadata key="extruder" value="{i}"/>\n    </part>')
    oid = len(fils) + 1
    lo, hi = np.min([vols[f].bounds[0] for f in fils], 0), np.max([vols[f].bounds[1] for f in fils], 0)
    tx, ty = 128 - (lo[0] + hi[0]) / 2, 128 - (lo[1] + hi[1]) / 2  # center on a 256 mm plate
    model = ('<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" '
             'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n'
             f' <metadata name="Title">{name}</metadata>\n <metadata name="License">CC BY 4.0</metadata>\n <resources>\n' + "\n".join(objs) +
             f'\n  <object id="{oid}" type="model" name="{name}">\n   <components>' + "".join(comps) +
             f'</components>\n  </object>\n </resources>\n <build>\n  <item objectid="{oid}" '
             f'transform="1 0 0 0 1 0 0 0 1 {tx:.3f} {ty:.3f} 0"/>\n </build>\n</model>\n')
    config = (f'<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <object id="{oid}">\n'
              f'    <metadata key="name" value="{name}"/>\n    <metadata key="extruder" value="1"/>\n' +
              "\n".join(cfg) + '\n  </object>\n</config>\n')
    types = ('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
             '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
             '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n')
    rels = ('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Target="/3D/3dmodel.model" Id="rel0" '
            'Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n')
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", types)
        z.writestr("_rels/.rels", rels)
        z.writestr("3D/3dmodel.model", model)
        z.writestr("Metadata/model_settings.config", config)
    return fils


def build(name):
    out = HERE / name
    (out / "stl").mkdir(parents=True, exist_ok=True)
    (out / "parts").mkdir(exist_ok=True)
    bs = bodies(name)
    vols = {f: tm(m) for f, m in color_volumes(bs).items()}
    fils = write_3mf(out / f"{name}_colors.3mf", name, vols)
    scene = trimesh.Scene()
    for f in fils:
        slug = f.lower().replace(" ", "_")
        vols[f].export(out / "stl" / f"{name}_{slug}.stl")
        scene.add_geometry(vols[f], node_name=f"{f}__{F[f][1:]}", geom_name=f"{f}__{F[f][1:]}")
    scene.export(out / f"{name}.glb")
    parts = {}
    for part, _, man, _ in bs:
        parts[part] = parts[part] + man if part in parts else man
    pscene = trimesh.Scene()
    for part, man in parts.items():
        t = tm(man)
        t.export(out / "parts" / f"{part.lower().replace(' ', '_')}.stl")
        pscene.add_geometry(t, node_name=f"{part.replace(' ', '_')}__888888", geom_name=part)
    pscene.export(out / f"{name}_parts.glb")
    size = np.max([v.bounds[1] for v in vols.values()], 0) - np.min([v.bounds[0] for v in vols.values()], 0)
    info = {"filaments": [{"slot": i, "name": f, "color": F[f]} for i, f in enumerate(fils, 1)],
            "size_mm": [round(float(s), 1) for s in size], "parts": list(parts)}
    (out / "kit.json").write_text(json.dumps(info, indent=2) + "\n")
    print(name, "filaments:", ", ".join(fils), "size:", info["size_mm"], "parts:", len(parts))


if __name__ == "__main__":
    for n in sys.argv[1:] or MODELS:
        build(n)
