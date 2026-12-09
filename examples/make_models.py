"""Build the example meshes in this folder from code, so they carry the repo's MIT license.

    uv run --with manifold3d --with trimesh --with scikit-image --with scipy python examples/make_models.py

Writes examples/<name>/<name>.stl for each model:
- robot: hard-surface, boxes and cylinders (sharp creases at every joint)
- rocket: a rocket with fins and portholes on a separate stand (two shells, thin fins)
- snowman, excavator, lamp: assemblies of CAD parts (a snowman holding a broom, a toy excavator, a desk lamp),
  one closed solid each. They also write <name>.cad.json: which CAD part every face of the STL came from, the
  ground truth a split of the model should reproduce.
"""
import json
import pathlib
import numpy as np
import manifold3d as m3
import trimesh
from skimage import measure

HERE = pathlib.Path(__file__).parent
SEG = 48


def box(sx, sy, sz, at=(0, 0, 0)):
    return m3.Manifold.cube([sx, sy, sz], True).translate(at)


def cyl(r, h, at=(0, 0, 0), rot=(0, 0, 0), r2=None):
    c = m3.Manifold.cylinder(h, r, r if r2 is None else r2, SEG, True)
    return c.rotate(rot).translate(at)


def sphere(r, at=(0, 0, 0)):
    return m3.Manifold.sphere(r, SEG).translate(at)


def save(man, name, edge=None):
    if edge:  # split long edges: CAD-style meshes have long thin triangles, see the README
        man = man.refine_to_length(edge)
    mesh = man.to_mesh()
    tm = trimesh.Trimesh(mesh.vert_properties[:, :3], mesh.tri_verts, process=True)
    out = HERE / name / f"{name}.stl"
    out.parent.mkdir(exist_ok=True)
    tm.export(out)
    print(f"{out.relative_to(HERE.parent)}: {len(tm.faces)} faces, {len(tm.split(only_watertight=False))} shell(s), "
          f"watertight={tm.is_watertight}, size={np.round(tm.extents, 1)} mm")


def wrench():
    """Open-end wrench gripped in the left fist: handle out to the side, open jaw at the far end, flat to the front."""
    handle = box(24, 4, 5, (-44, 0, 39))  # from inside the fist (x = -32) out to the head
    jaw = box(10, 8, 6, (0, 0, 0)).rotate([0, -30, 0]).translate([-64, 0, 42])  # opening, tilted up and out
    head = cyl(7.5, 4, (-60, 0, 39), (90, 0, 0)) - jaw
    return handle + head


def robot():
    """Waving robot: box body, cylinder joints. Right arm raised, left arm holds a wrench."""
    parts = [
        box(34, 22, 40, (0, 0, 62)),                      # torso
        box(30, 20, 6, (0, 0, 39)),                       # hips
        cyl(5, 10, (0, 0, 86)),                           # neck
        box(26, 22, 22, (0, 0, 101)),                     # head
        cyl(3, 8, (0, 0, 116)), sphere(3.5, (0, 0, 121)),  # antenna
        cyl(4, 4, (-6, -11.5, 103), (90, 0, 0)), cyl(4, 4, (6, -11.5, 103), (90, 0, 0)),  # eyes
        box(12, 4, 3, (0, -11.5, 95)),                    # mouth
    ]
    for s in (-1, 1):  # legs + feet
        parts += [cyl(6, 34, (s * 9, 0, 21)), box(16, 26, 6, (s * 9, -3, 3))]
    # left arm (x<0): hangs down, holding a wrench out to the side
    parts += [sphere(7, (-21, 0, 76)), cyl(5, 34, (-26, 0, 58), (0, -14, 0)), box(10, 10, 10, (-31, 0, 39)), wrench()]
    # right arm (x>0): raised and waving
    parts += [sphere(7, (21, 0, 76)), cyl(5, 34, (34, 0, 92), (0, 40, 0)), box(10, 10, 10, (45, 0, 106))]
    for k in range(3):
        parts.append(box(3, 6, 8, (42 + 3 * k, 0, 114)))  # fingers
    return m3.Manifold.batch_boolean(parts, m3.OpType.Add)


def rocket():
    """Rocket with three fins, a nose cone and portholes, standing on a separate launch stand (two shells)."""
    body = cyl(12, 60, (0, 0, 50))
    nose = m3.Manifold.cylinder(26, 12, 0.6, SEG).translate([0, 0, 80])
    tip = sphere(1.2, (0, 0, 106))
    nozzle = cyl(7, 8, (0, 0, 16), r2=9)
    parts = [body, nose, tip, nozzle]
    for k in range(3):
        fin = m3.Manifold.extrude(m3.CrossSection([[[0, 0], [16, -6], [16, 6], [0, 26]]]), 2.4).translate([0, 0, -1.2])
        fin = fin.rotate([90, 0, 0]).translate([10, 0, 24]).rotate([0, 0, 120 * k])
        parts.append(fin)
    shell = m3.Manifold.batch_boolean(parts, m3.OpType.Add)
    for z in (52, 68):  # recessed portholes with a raised rim
        shell = shell - cyl(4, 6, (0, -12, z), (90, 0, 0))
        shell = shell + (cyl(5.5, 1.5, (0, -12, z), (90, 0, 0)) - cyl(4, 3, (0, -12, z), (90, 0, 0)))
    stand = cyl(30, 4, (0, 0, -6)) + cyl(9, 3, (0, 0, -2.5)) - cyl(7, 3, (0, 0, -1.0))
    return shell + stand.translate([0, 0, 2.0])  # stand top at z=12-ish below the nozzle, separate shell


def save_cad(parts, name, edge=None, out=None):
    """Union the CAD parts into one STL (faces in manifold's order) plus <name>.cad.json: the part of every face and
    the real joints (JOINTS[name]: where each part turns, about which axis, and which parts turn with it)."""
    floor = m3.Manifold.cube([1000, 1000, 500]).translate([-500, -500, 0])  # each part flat on the plate, cut at z = 0
    names, ids, bodies = list(parts), {}, []
    for k, n in enumerate(names):
        subs = parts[n] if isinstance(parts[n], list) else [(parts[n], None)]
        for man, _ in subs:
            o = (man ^ floor).as_original(); ids[o.original_id()] = k; bodies.append(o)
    whole = m3.Manifold.batch_boolean(bodies, m3.OpType.Add)
    if edge:
        whole = whole.refine_to_length(edge)
    mesh = whole.to_mesh()
    label = np.full(len(mesh.tri_verts), -1)
    for i in range(len(mesh.run_original_id)):
        label[mesh.run_index[i] // 3:mesh.run_index[i + 1] // 3] = ids[mesh.run_original_id[i]]
    assert (label >= 0).all() and len(whole.decompose()) == 1
    tm = trimesh.Trimesh(mesh.vert_properties[:, :3], mesh.tri_verts, process=False)
    if out:  # a posed copy, for print checks: no ground truth file
        tm.export(out); return
    out = HERE / name / f"{name}.stl"
    out.parent.mkdir(exist_ok=True)
    tm.export(out)
    runs, f = [], 0  # run-length labels: [part, count], ...
    while f < len(label):
        g = f
        while g < len(label) and label[g] == label[f]: g += 1
        runs.append([int(label[f]), g - f]); f = g
    (HERE / name / f"{name}.cad.json").write_text(json.dumps({"parts": names, "joints": JOINTS[name], "pose": POSES[name], "faces": runs}, separators=(",", ":")) + "\n")
    print(f"{out.relative_to(HERE.parent)}: {len(tm.faces)} faces, {len(names)} CAD parts, watertight={tm.is_watertight}, "
          f"size={np.round(tm.extents, 1)} mm")


# Where each part really turns: pivot (mm), axis, and the parts that turn with it. A split of the model should rotate
# the same way. Listed parents first. POSES: a pose for each model that uses every joint (the docs and print checks).
JOINTS = {
    "snowman": {"Head": {"pivot": [0, 0, 70], "axis": [0, 0, 1], "with": ["Hat"]},
                "Hat": {"pivot": [0, -2, 94], "axis": [1, 0, 0], "with": []},
                "Left arm": {"pivot": [-15, 0, 61], "axis": [0, 1, 0], "with": []},
                "Right arm": {"pivot": [15, 0, 61], "axis": [0, 1, 0], "with": ["Broom"]},
                "Broom": {"pivot": [38, -9, 58.5], "axis": [1, 0, 0], "with": []}},
    "excavator": {"House": {"pivot": [0, 0, 20.5], "axis": [0, 0, 1], "with": ["Boom", "Stick", "Bucket"]},
                  "Boom": {"pivot": [6, -27, 31], "axis": [1, 0, 0], "with": ["Stick", "Bucket"], "hinge": True},
                  "Stick": {"pivot": [6, -88, 63], "axis": [1, 0, 0], "with": ["Bucket"], "hinge": True},
                  "Bucket": {"pivot": [6, -98, 28], "axis": [1, 0, 0], "with": [], "hinge": True}},
    "lamp": {"Lower arm": {"pivot": [0, 0, 20], "axis": [0, 1, 0], "with": ["Upper arm", "Shade", "Bulb"], "hinge": True},
             "Upper arm": {"pivot": [22, 0, 74], "axis": [0, 1, 0], "with": ["Shade", "Bulb"], "hinge": True},
             "Shade": {"pivot": [64, 0, 86], "axis": [0, 1, 0], "with": ["Bulb"], "hinge": True}},
}
POSES = {"snowman": {"Head": -28, "Hat": 10, "Left arm": 32, "Right arm": -22, "Broom": -25},
         "excavator": {"House": 30, "Boom": -14, "Stick": 28, "Bucket": 55},
         "lamp": {"Lower arm": -14, "Upper arm": -30, "Shade": 38}}


def pose(parts, joints, angles):
    """Turn parts on their joints (degrees, right hand about the axis), parents first; children follow."""
    M = {n: np.eye(4) for n in parts}
    for n, deg in angles.items():
        j = joints[n]
        p = M[n] @ np.array(j["pivot"] + [1.0]); a = M[n][:3, :3] @ np.array(j["axis"], float)
        a /= np.linalg.norm(a); t = np.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
        R = np.eye(4); R[:3, :3] = np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K
        T = np.eye(4); T[:3, 3] = p[:3]; Ti = np.eye(4); Ti[:3, 3] = -p[:3]
        for m in [n] + j["with"]:
            M[m] = T @ R @ Ti @ M[m]
    def move(v, m): return [(x.transform(m[:3]), c) for x, c in v] if isinstance(v, list) else v.transform(m[:3])
    return {n: move(v, M[n]) for n, v in parts.items()}


# ---- CAD parts for the snowman, excavator and lamp. Every function returns {part name: solid}; a solid can also be a
# list of (solid, color) pieces, so the docs can paint details such as the coal eyes. Sizes are in mm, Z up, -Y front.
SEG2 = 64
def S(r, at=(0,0,0), seg=SEG2): return m3.Manifold.sphere(r, seg).translate(list(at))
def E(rx, ry, rz, at): return m3.Manifold.sphere(1, SEG2).scale([rx, ry, rz]).translate(list(at))
def L(a, ra, b, rb, seg=32): return m3.Manifold.batch_hull([S(ra, a, seg), S(rb, b, seg)])
def chain(pts, rs, seg=32): return U(*[L(pts[i], rs[i], pts[i+1], rs[i+1], seg) for i in range(len(pts)-1)])
def U(*ms): return m3.Manifold.batch_boolean([m for m in ms if m is not None], m3.OpType.Add)
def H(*ms): return m3.Manifold.batch_hull(list(ms))
def cylz(r, h, at=(0,0,0), r2=None, seg=SEG2): return m3.Manifold.cylinder(h, r, r if r2 is None else r2, seg).translate(list(at))
def cyl_axis(r, w, at, axis="x", r2=None, seg=SEG2):
    c = m3.Manifold.cylinder(w, r, r if r2 is None else r2, seg, True)
    c = {"x": c.rotate([0,90,0]), "y": c.rotate([90,0,0]), "z": c}[axis]
    return c.translate(list(at))
def box(sx, sy, sz, at=(0,0,0)): return m3.Manifold.cube([sx, sy, sz], True).translate(list(at))
def rbox(sx, sy, sz, r, at=(0,0,0), axis="z"):
    """box with rounded vertical (axis) edges"""
    hx, hy, hz = sx/2 - r, sy/2 - r, sz/2 - r
    if axis == "z": cs = [cyl_axis(r, sz, (x, y, 0), "z") for x in (-hx, hx) for y in (-hy, hy)]
    elif axis == "x": cs = [cyl_axis(r, sx, (0, y, z), "x") for y in (-hy, hy) for z in (-hz, hz)]
    else: cs = [cyl_axis(r, sy, (x, 0, z), "y") for x in (-hx, hx) for z in (-hz, hz)]
    return H(*cs).translate(list(at))
def sbox(sx, sy, sz, r, at=(0,0,0)):
    """box with all edges rounded"""
    hx, hy, hz = sx/2 - r, sy/2 - r, sz/2 - r
    return H(*[S(r, (x, y, z), 24) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]).translate(list(at))
def profile_x(poly, w, at=(0,0,0)):
    """2D polygon in (y, z) extruded symmetrically along X by width w"""
    m = m3.Manifold.extrude(m3.CrossSection([poly]), w).translate([0, 0, -w/2])
    m = m.transform(np.array([[0,0,1,0],[1,0,0,0],[0,1,0,0]], float))
    return m.translate(list(at))
def revolve(poly, seg=SEG2):
    """2D polygon in (r, z) revolved around Z"""
    return m3.Manifold.revolve(m3.CrossSection([poly]), seg)
def torus(R, r, at=(0,0,0), seg=SEG2): return m3.Manifold.revolve(m3.CrossSection.circle(r, 32).translate([R, 0]), seg).translate(list(at))
def rot(m, p, r): return m.translate([-p[0],-p[1],-p[2]]).rotate(list(r)).translate(list(p))
def rotp(q, p, r):
    """rotate point q like rot() does"""
    m = S(0.01, q); m = rot(m, p, r); b = m.bounding_box(); return tuple((np.array(b[:3]) + np.array(b[3:])) / 2)

def _poly(p):
    p = np.array(p, float); a = 0.5*np.sum(p[:,0]*np.roll(p[:,1],-1) - np.roll(p[:,0],-1)*p[:,1])
    return p[::-1] if a < 0 else p
def profile_x(poly, w, at=(0,0,0)):
    m = m3.Manifold.extrude(m3.CrossSection([_poly(poly)]), w).translate([0, 0, -w/2])
    m = m.transform(np.array([[0,0,1,0],[1,0,0,0],[0,1,0,0]], float))
    return m.translate(list(at))
def revolve(poly, seg=SEG2): return m3.Manifold.revolve(m3.CrossSection([_poly(poly)]), seg)

def on_ell(c, r, theta, phi, out=0.0):
    """point on an ellipsoid (c, radii r) at azimuth theta (0 = front, -y) and elevation phi"""
    t, p = np.radians(theta), np.radians(phi)
    d = np.array([np.sin(t)*np.cos(p), -np.cos(t)*np.cos(p), np.sin(p)])
    return tuple(np.array(c) + d*(np.array(r) + out))
def coal(at, r=2.2): return E(r, r*0.75, r*1.05, at)
SNOW, COAL, CARROT, HAT, RED, GREEN, WOOD, STRAW = "#f3f5f8", "#26282c", "#f07a1a", "#1f2124", "#c8322f", "#2f7a3a", "#8a5a33", "#d9b26a"


def snowman():
    B = {}
    B["Base"] = [(U(E(25, 25, 23, (0, 0, 21)), revolve([(0, 0), (26, 0), (25, 1), (21, 3), (15, 5.5), (0, 5.5)])), SNOW)]
    bc, br = (0, 0, 55), (18, 18, 17)
    B["Body"] = [(E(*br, bc), SNOW), (U(*[coal(on_ell(bc, br, 0, ph, -0.6), 2.3) for ph in (28, 8, -12)]), COAL)]
    hc, hr = (0, 0, 81.5), 12.5
    nose = m3.Manifold.cylinder(15, 2.9, 0.45, SEG2).rotate([90, 0, 0]).rotate([-6, 0, 0]).translate([0, -10.5, 80.5])
    nose -= U(*[torus(r, 0.38).rotate([90, 0, 0]).translate([0, y, 80.5 - (y + 10.5)*0.1]) for y, r in ((-14, 2.3), (-17.5, 1.7), (-21, 1.1))])
    eyes = [coal(on_ell(hc, (hr,)*3, s*28, 20, -0.4), 1.9) for s in (-1, 1)]
    smile = [coal(on_ell(hc, (hr,)*3, a, -22 + 0.004*a*a*3, -0.3), 1.15) for a in (-30, -15, 0, 15, 30)]
    brows = [L(on_ell(hc, (hr,)*3, s*20, 33), 0.8, on_ell(hc, (hr,)*3, s*38, 30), 0.8, 16) for s in (-1, 1)]
    head = [(S(hr, hc), SNOW), (nose, CARROT), (U(*eyes, *smile), COAL)]
    hb = 93.0
    hat = U(revolve([(0, 0), (14, 0), (16.2, 1.3), (16.2, 2.2), (14.6, 1.6), (9.8, 1.3), (9.4, 14.5), (10.2, 16.5), (0, 16.5)]),
            )
    holly = U(E(3.8, 1.0, 1.7, (0, 0, 0)).rotate([0, 25, 0]).translate([-3, 0, 0]), E(3.8, 1.0, 1.7, (0, 0, 0)).rotate([0, -25, 0]).translate([3, 0, 0]),
              )
    berries = U(S(1.35, (0, -0.8, 0.6)), S(1.35, (-1.6, -0.6, -0.6)), S(1.35, (1.6, -0.6, -0.6)))
    place = lambda m: m.translate([0, -10.2, 3.4]).rotate([0, 0, 35]).translate([0, 0, hb])
    band = revolve([(9.5, 1.3), (10.1, 1.3), (10.0, 5.0), (9.4, 5.0)]).translate([0, 0, hb])
    hat = [(hat.translate([0, 0, hb]), HAT), (band, RED), (place(holly), GREEN), (place(berries), RED)]
    scarf = U(torus(10.8, 3.5, (0, 0, 70.8)), cylz(9, 5, (0, 0, 68.3)), S(4.2, (5.5, -9.8, 69.5)),
              sbox(6.5, 2.4, 16, 1.1, (0, 0, 0)).rotate([8, -10, 0]).translate([8.2, -14.2, 60.5]),
              sbox(6.5, 2.4, 13, 1.1, (0, 0, 0)).rotate([10, 14, 0]).translate([3.8, -15.2, 62]))
    scarf -= U(*[box(8, 4, 0.9, (0, 0, 0)).rotate([8, -10, 0]).translate([8.2 + 0.0, -15.3, z]) for z in (57, 61, 65)])
    scarf = U(scarf, *[L((8.2 + dx, -14.6, 52.4), 0.9, (8.2 + dx*1.2, -15.2, 49.5), 0.85, 12) for dx in (-2.4, -0.8, 0.8, 2.4)])
    larm = U(chain([(-15, 0, 61), (-26, -1, 67), (-38, -3, 77)], [2.6, 2.0, 1.5], 20),
             L((-29, -1.5, 69), 1.4, (-31, -4, 61), 1.1, 16), L((-38, -3, 77), 1.3, (-40, -2, 84), 1.1, 16),
             L((-38, -3, 77), 1.3, (-44.5, -4, 78), 1.1, 16), L((-34, -2.4, 74), 1.2, (-36, -5, 80), 1.0, 16))
    hx, hy, hz = 38.0, -9.0, 58.5
    rarm = U(chain([(15, 0, 61), (27, -4, 59), (hx - 2.5, hy + 1, hz)], [2.6, 2.2, 2.0], 20),
             *[L((hx - 2.5, hy + 1, hz), 1.3, (hx + 1.6*np.cos(a), hy + 1.6*np.sin(a), hz + dz), 1.0, 16) for a, dz in ((-1.2, 1.5), (-0.6, -1.5), (0.5, 0.5))])
    handle = U(L((hx, hy, 18), 2.2, (hx, hy, 103), 1.9, 24), S(2.5, (hx, hy, 104)))
    straw = [L((hx + 2.4*np.cos(a), hy + 2.4*np.sin(a), 21), 1.0, (hx + 9.5*np.cos(a + 0.12), hy + 9.5*np.sin(a + 0.12), 0.6), 1.15, 12)
             for a in np.linspace(0, 2*np.pi, 22, endpoint=False)]
    core = revolve([(0, 0.5), (7.5, 0.5), (3.3, 22), (0, 22)]).translate([hx, hy, 0])
    broom = [(handle, WOOD), (U(core, *straw), STRAW), (U(torus(3.4, 0.9, (hx, hy, 20)), torus(4.4, 0.9, (hx, hy, 16.5))), RED)]
    B.update({"Head": head, "Hat": hat, "Scarf": scarf, "Left arm": larm, "Right arm": rarm, "Broom": broom})
    return B

def excavator():
    B = {}
    # --- undercarriage
    parts = []
    for xc in (-19, 19):
        o = 1 if xc > 0 else -1
        parts.append(H(cyl_axis(9.5, 11, (xc, -32, 9.5)), cyl_axis(9.5, 11, (xc, 32, 9.5))))
        parts += [box(11.6, 2.2, 1.3, (xc, y, 19.3)) for y in range(-30, 31, 5)]           # grousers
        for y in (-32, 32):
            parts += [cyl_axis(7, 1.4, (xc + o*5.9, y, 9.5)), cyl_axis(3, 2.6, (xc + o*6.2, y, 9.5))]
            parts += [cyl_axis(1.2, 3.2, (xc + o*6.3, y + dy, 9.5 + dz)) for dy, dz in ((4.5,0),(-4.5,0),(0,4.5),(0,-4.5))]
        parts += [cyl_axis(3.4, 1.4, (xc + o*5.9, y, 5.8)) for y in (-17, -6, 6, 17)]      # road wheels
        parts.append(rbox(1.4, 46, 5, 1.2, (xc + o*5.9, 0, 13.5), "x"))                   # frame rail
    parts += [rbox(28, 44, 7, 3, (0, 0, 13.5)), cylz(17, 3.2, (0, 0, 17)), cylz(15.5, 0.8, (0, 0, 20.2))]
    B["Tracks"] = U(*parts)
    # --- house (turns on the turntable)
    deck = rbox(44, 54, 12, 5, (0, 2, 27))
    cw = sbox(44, 16, 19, 5, (0, 24, 29.5))
    hood = sbox(21, 20, 7, 2, (10, 10, 34.5)) - U(*[box(15, 1.2, 2, (10, y, 38)) for y in range(3, 18, 3)])
    exhaust = U(cylz(1.6, 10, (17, 3, 36)), cylz(2.1, 1.5, (17, 3, 45.5)))
    cab = rbox(18, 20, 22, 2.5, (-12, -15, 44))
    cab -= U(box(14, 2, 11, (-12, -25, 47)), box(2, 15, 11, (-21, -15, 47.5)), box(2, 15, 11, (-3, -15, 47.5)), box(14, 2, 8, (-12, -5, 49)))
    roof = U(sbox(20, 23, 2.2, 0.9, (-12, -15.5, 55.6)), sbox(4, 2.5, 2, 0.8, (-17, -26, 54.8)), sbox(4, 2.5, 2, 0.8, (-7, -26, 54.8)))
    rails = U(*[cylz(1.0, 6, (x, 22, 38)) for x in (-16, -2)], cyl_axis(1.0, 15.6, (-9, 22, 44)))
    step = sbox(6, 4, 1.4, 0.5, (-18, -27, 23))
    lugs = U(*[H(cyl_axis(5.5, 2.4, (x, -27, 31)), box(2.4, 8, 12, (x, -21, 27.5))) for x in (0.4, 11.6)])
    glass = U(box(13.4, 0.6, 10.4, (-12, -24.2, 47)), box(0.6, 14.4, 10.4, (-20.2, -15, 47.5)), box(0.6, 14.4, 10.4, (-3.8, -15, 47.5)))
    B["House"] = [(U(deck, cw, hood, exhaust, cab, roof, rails, step, lugs), "#f5a800"), (glass, "#2c3e50")]
    # --- boom
    P0, K, T = (6, -27, 31), (6, -56, 72), (6, -88, 63)
    def beam(a, ra, b, rb, w): return H(cyl_axis(ra, w, a), cyl_axis(rb, w, b))
    boom = U(beam(P0, 5, K, 7, 8.4), beam(K, 7, T, 5.5, 8.4))
    inset = lambda x: U(H(cyl_axis(2.6, 1.2, (x, -33, 40)), cyl_axis(4.4, 1.2, (x, -55, 71))), H(cyl_axis(4.4, 1.2, (x, -58, 71)), cyl_axis(2.6, 1.2, (x, -80, 65))))
    boom -= U(inset(6 - 4.6), inset(6 + 4.6))
    boom -= cyl_axis(7.5, 6.6, T)                                                           # fork for the stick
    boom = U(boom, cyl_axis(2.2, 14, P0), cyl_axis(3.4, 1.0, (6 - 7.2, P0[1], P0[2])), cyl_axis(3.4, 1.0, (6 + 7.2, P0[1], P0[2])),
             chain([(6, -31, 37.5), (6, -55, 79.8), (6, -80, 70.5)], [1.0, 1.0, 1.0]))        # hydraulic line on top
    B["Boom"] = boom
    # --- stick
    Tt, Bp = (6, -81, 74), (6, -98, 28)  # the bucket rests on the plate
    stick = U(beam(Tt, 4.2, T, 5, 6), beam(T, 5, Bp, 3.8, 6))
    stick -= U(*[H(cyl_axis(1.6, 1.0, (x, -89.5, 54)), cyl_axis(1.4, 1.0, (x, -95.5, 37))) for x in (6 - 3.1, 6 + 3.1)])
    stick = U(stick, cyl_axis(2, 11.2, T), cyl_axis(3, 0.8, (6 - 5.6, T[1], T[2])), cyl_axis(3, 0.8, (6 + 5.6, T[1], T[2])))
    B["Stick"] = stick
    # --- bucket (opening faces the machine)
    by, bz = Bp[1], Bp[2]
    outer = [(1, -4), (-6, -4.5), (-11.5, -9), (-13.5, -16), (-11.5, -23), (-5, -27.5), (4, -28), (12, -25.5), (13, -24)]
    inner = [(16, -22), (11, -24.2), (4, -26), (-4, -25.3), (-9.6, -21.2), (-11.2, -15.5), (-9.5, -10.5), (-4, -7), (16, -6.5)]
    sh = lambda poly: [(by + y, bz + z) for y, z in poly]
    bkt = profile_x(sh(outer), 17, (6, 0, 0)) - profile_x(sh(inner), 14, (6, 0, 0))
    ears = U(*[H(cyl_axis(4.5, 1.6, (x, by, bz)), box(1.6, 12, 1, (x, by - 3, bz - 5))) for x in (6 - 4.2, 6 + 4.2)])
    teeth = U(*[L((x, by + 12, bz - 25.2), 1.5, (x, by + 16.5, bz - 26.5), 0.7, 16) for x in (0, 4, 8, 12)])
    ribs = U(*[profile_x(sh([(-6.4, -5), (-12.6, -9.5), (-14.5, -16), (-12.4, -23.5), (-11, -23), (-12.6, -16), (-11, -10), (-5.6, -5.6)]), 1.4, (x, 0, 0)) for x in (2, 10)])
    B["Bucket"] = U(bkt, ears, teeth, ribs, cyl_axis(1.8, 11.4, Bp))
    return B

def lamp():
    B = {}
    P0, P1, P2 = (0, 0, 20), (22, 0, 74), (64, 0, 86)
    base = revolve([(0, 0), (30, 0), (30, 2.4), (29, 4.2), (25, 5.6), (11, 6.2), (9, 8), (0, 8)])
    base -= torus(26.5, 0.6, (0, 0, 5.2))
    base = U(base, cylz(8, 6, (0, 0, 7.5)), cylz(9.5, 1.2, (0, 0, 7.5)),
             *[H(cyl_axis(5, 2.4, (0, y, 20), "y"), box(10, 2.4, 1, (0, y, 13.5))) for y in (-6, 6)],
             sbox(8, 5.5, 3, 1.2, (17, -13, 6.4)), sbox(3.2, 4, 2, 0.8, (18, -13, 8.2)).rotate([0, 0, 0]),
             chain([(-26, 9, 1.8), (-34, 12, 1.8), (-44, 8, 1.8), (-50, 0, 1.8)], [2.2, 2.2, 2.2, 2.2]), cylz(3.2, 4.4, (-26, 9, 0)))  # cord lies flat on the plate
    B["Base"] = base
    def spring(a, b, off, turns=9, R=2.3, w=0.9, bar=(0, 0, 0)):
        a, b, off, bar = np.array(a, float), np.array(b, float), np.array(off, float), np.array(bar, float)
        off = off + bar
        d = b - a; L_ = np.linalg.norm(d); d /= L_
        u = np.cross(d, [0, 1, 0]); u /= np.linalg.norm(u); v = np.cross(d, u)
        pts = [a + d*L_*t + off + R*(np.cos(2*np.pi*turns*t)*u + np.sin(2*np.pi*turns*t)*v) for t in np.linspace(0, 1, turns*12 + 1)]
        coil = chain([tuple(p) for p in pts], [w]*len(pts), 12)
        hooks = U(L(tuple(a + off), w, tuple(a + bar), w*1.4, 12), L(tuple(b + off), w, tuple(b + bar), w*1.4, 12))
        return U(coil, hooks)
    def arm(a, b, y, r):
        bars = [L((a[0], s*y, a[2]), r, (b[0], s*y, b[2]), r, 24) for s in (-1, 1)]
        braces = [cyl_axis(1.1, 2*y, tuple(np.array(a) + (np.array(b) - np.array(a))*t), "y") for t in (0.33, 0.66)]
        return U(*bars, *braces)
    def lerp(a, b, t): return tuple(np.array(a) + (np.array(b) - np.array(a))*t)
    dl = np.array(P1) - np.array(P0); nl = np.array([dl[2], 0, -dl[0]]) / np.linalg.norm(dl)
    lower = U(arm(P0, P1, 4.2, 1.8), cyl_axis(4.2, 9.2, P0, "y"), cyl_axis(1.6, 17, P0, "y"), cyl_axis(3.6, 2.6, (0, 9.6, 20), "y"),
              cyl_axis(4, 10, P1, "y"), spring(lerp(P0, P1, 0.12), lerp(P0, P1, 0.58), tuple(nl*4.6), bar=(0, 4.2, 0)))
    du = np.array(P2) - np.array(P1); nu = np.array([-du[2], 0, du[0]]) / np.linalg.norm(du)
    upper = U(arm(P1, P2, 6.2, 1.7), *[cyl_axis(4.6, 2, (P1[0], s*6.2, P1[2]), "y") for s in (-1, 1)], cyl_axis(1.6, 16, P1, "y"),
              cyl_axis(3.6, 2.6, (P1[0], 8.6, P1[2]), "y"), *[cyl_axis(4, 2, (P2[0], s*6.2, P2[2]), "y") for s in (-1, 1)],
              spring(lerp(P1, P2, 0.1), lerp(P1, P2, 0.55), tuple(nu*4.6), 8, bar=(0, 6.2, 0)))
    # shade, built pointing down with its top at the origin, then aimed
    outer = [(0, 0), (6, 0), (6.6, -3), (9.4, -8), (14.2, -15), (20, -23.5), (24, -29.5), (25.8, -32.4), (25.8, -34), (24.4, -34),
             (22.0, -31.6), (18.0, -23.6), (12.2, -15), (7.6, -8.6), (4.8, -4.4), (0, -4.4)]  # walls about 2 mm
    shade = U(revolve(outer), torus(25.1, 1.2, (0, 0, -33.4)), cylz(4.6, 3, (0, 0, -0.5)), cylz(2.2, 2.4, (0, 0, 2.2)), S(2.6, (0, 0, 5)))
    shade -= U(*[box(1.4, 5, 1.6, (0, 0, 0)).rotate([0, 0, 0]).translate([7.6, 0, -7]).rotate([0, -35, 0]).rotate([0, 0, a]) for a in range(0, 360, 30)])
    socket = U(cylz(4.6, 8.8, (0, 0, -12.5)), *[torus(4.6, 0.5, (0, 0, z)) for z in (-11, -9, -7)])
    glass = U(revolve([(0, -12), (4.4, -12), (6.5, -15), (0, -15)]), S(8.2, (0, 0, -21.5)))
    aim = lambda m: m.rotate([0, -48, 0]).translate([P2[0] + 7, 0, P2[2] - 2])
    hub = U(cyl_axis(3.8, 10.0, P2, "y"), cyl_axis(1.4, 15, P2, "y"), cyl_axis(3.2, 2.4, (P2[0], 8.4, P2[2]), "y"),
            L(P2, 2.6, (P2[0] + 7, 0, P2[2] - 2), 2.6))
    shade = U(aim(shade), hub); bulb = [(aim(socket), "#b08d57"), (aim(glass), "#fff3c8")]
    B.update({"Lower arm": lower, "Upper arm": upper, "Shade": shade, "Bulb": bulb})
    return B


if __name__ == "__main__":
    save(robot(), "robot", edge=2.5)
    save(rocket(), "rocket", edge=2.5)
    save_cad(snowman(), "snowman")
    save_cad(excavator(), "excavator")
    save_cad(lamp(), "lamp")
