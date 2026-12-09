"""The robot's CAD parts, for examples/robot/robot_parts.3mf (make_robot_parts.mjs runs this and writes the 3MF).

Each part is the robot's own CAD bodies from make_models.py, cut where they meet: hips with the torso, neck, eyes and
mouth with the head, shoulder balls with the arms, fingers with the right hand. Writes JSON to argv[1]: a list of
{name, color, pos} with pos the base64 float32 triangle corners of each part. With --caps <3mf>, closes the cuts of
the exported 3MF on the CAD surface instead (see cad_caps).
"""
import base64
import json
import sys

import manifold3d as m3

sys.path.insert(0, sys.path[0])
from make_models import box, cyl, sphere, wrench  # noqa: E402


def U(*xs):
    return m3.Manifold.batch_boolean(list(xs), m3.OpType.Add)


torso = U(box(34, 22, 40, (0, 0, 62)), box(30, 20, 6, (0, 0, 39)))
headbox = box(26, 22, 22, (0, 0, 101))
head = U(cyl(5, 10, (0, 0, 86)), headbox, cyl(4, 4, (-6, -11.5, 103), (90, 0, 0)), cyl(4, 4, (6, -11.5, 103), (90, 0, 0)),
         box(12, 4, 3, (0, -11.5, 95))) - torso
antenna = U(cyl(3, 8, (0, 0, 116)), sphere(3.5, (0, 0, 121))) - headbox
lhand, rhand = box(10, 10, 10, (-31, 0, 39)), box(10, 10, 10, (45, 0, 106))
# The arms end at the hand's surface: robot.stl has no edges for any other wrist cut
larm = U(sphere(7, (-21, 0, 76)), cyl(5, 34, (-26, 0, 58), (0, -14, 0))) - torso - lhand
rarm = U(sphere(7, (21, 0, 76)), cyl(5, 34, (34, 0, 92), (0, 40, 0))) - torso - rhand
rhand = U(rhand, *[box(3, 6, 8, (42 + 3 * k, 0, 114)) for k in range(3)])
feet = {s: box(16, 26, 6, (s * 9, -3, 3)) for s in (-1, 1)}
legs = {s: cyl(6, 34, (s * 9, 0, 21)) - torso - feet[s] for s in (-1, 1)}
parts = [("Head", "#e6194b", head), ("Antenna", "#3cb44b", antenna), ("Torso", "#4363d8", torso),
         ("Left arm", "#f58231", larm), ("Left hand", "#911eb4", lhand), ("Wrench", "#42d4f4", wrench() - lhand),
         ("Right arm", "#f032e6", rarm), ("Right hand", "#bfef45", rhand), ("Left leg", "#fabed4", legs[-1]),
         ("Right leg", "#469990", legs[1]), ("Left foot", "#dcbeff", feet[-1]), ("Right foot", "#9a6324", feet[1])]


def soup(man):
    mesh = man.to_mesh()
    return mesh.vert_properties[:, :3][mesh.tri_verts]


def cad_caps(path):
    """Close each part of the exported 3MF on its CAD body, in place.

    Export 3MF closes a part with a flat fan over each cut. The wrist cuts follow the hand box over two of its faces,
    so a flat fan misses the CAD surface (up to 2 mm on the right wrist). Here every triangle off its CAD part is
    dropped and each hole is closed again one CAD plane at a time; the two parts at a cut get the same triangles.
    """
    import re
    import zipfile
    import numpy as np
    import trimesh

    with zipfile.ZipFile(path) as z:
        files = {n: z.read(n) for n in z.namelist()}
    xml = files["3D/3dmodel.model"].decode()
    cad = {name: trimesh.Trimesh(man.to_mesh().vert_properties[:, :3], man.to_mesh().tri_verts) for name, _, man in parts}
    shared = {}

    def key(P):
        return frozenset(tuple(np.round(p, 4)) for p in P)

    def fix(m):
        name = m.group(1)
        V = np.array([[float(x) for x in t] for t in re.findall(r'<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/>', m.group(2))])
        T = np.array([[int(x) for x in t] for t in re.findall(r'<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/>', m.group(2))])
        body = cad[name]
        _, d, _ = trimesh.proximity.closest_point(body, V[T].mean(1))
        if d.max() < 1e-3:
            return m.group(0)
        T = T[d < 1e-3]
        nxt = {}
        for a, b, c in T:
            for u, v in ((a, b), (b, c), (c, a)):
                nxt[v, u] = True
        edges = {u: v for (u, v) in nxt if (v, u) not in nxt}
        kept = trimesh.Trimesh(V, T, process=False)
        _, far, _ = trimesh.proximity.closest_point(kept, body.triangles_center)
        planes = [(n, n @ o) for f, n, o in zip(body.facets, body.facets_normal, body.facets_origin) if far[f].min() > 1e-3]
        new = []
        while edges:
            u = next(iter(edges)); loop = [u]
            while (u := edges.pop(u)) != loop[0]:
                loop.append(u)
            P = V[loop]
            if key(P) in shared:
                tri = shared[key(P)]
                at = {tuple(np.round(V[i], 4)): i for i in loop}
                new += [[at[c], at[b], at[a]] for a, b, c in tri]
                continue
            on = [[i for i, p in enumerate(P) if abs(n @ p - o) < 1e-4] for n, o in planes]
            on = [s for s in on if len(s) >= 3]
            tri = []
            for s in on:
                k = len(loop); s = set(s)
                start = next(i for i in s if (i - 1) % k not in s)
                arc = [start]
                while (arc[-1] + 1) % k in s:
                    arc.append((arc[-1] + 1) % k)
                if len(arc) != len(s):
                    raise SystemExit(f"{name}: a cut runs over a CAD plane more than once")
                tri += [[loop[arc[0]], loop[arc[j]], loop[arc[j + 1]]] for j in range(1, len(arc) - 1)]
            shared[key(P)] = [[tuple(np.round(V[i], 4)) for i in t] for t in tri]
            new += tri
        T = np.vstack([T, np.array(new, int).reshape(-1, 3)])
        used, T = np.unique(T, return_inverse=True)
        V, T = V[used], T.reshape(-1, 3)
        out = trimesh.Trimesh(V, T, process=False)
        if not out.is_watertight or abs(out.volume - body.volume) > 1e-3 * body.volume:
            raise SystemExit(f"{name}: closed on its CAD planes, it is not its CAD body ({out.volume:.1f} vs {body.volume:.1f} mm3)")
        vs = "".join(f'<vertex x="{x:g}" y="{y:g}" z="{z:g}"/>\n' for x, y, z in V)
        ts = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>\n' for a, b, c in T)
        return m.group(0)[:m.start(2) - m.start(0)] + f"<vertices>\n{vs}    </vertices>\n    <triangles>\n{ts}    </triangles>\n   " + m.group(0)[m.end(2) - m.start(0):]

    xml = re.sub(r'<object id="\d+" type="model" name="([^"]+)">\s*<mesh>\s*(<vertices>.*?</triangles>\s*)', fix, xml, flags=re.S)
    files["3D/3dmodel.model"] = xml.encode()
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for n, b in files.items():
            z.writestr(n, b)


if sys.argv[1] == "--caps":
    cad_caps(sys.argv[2])
    sys.exit()
out = []
for name, color, man in parts:
    out.append({"name": name, "color": color, "pos": base64.b64encode(soup(man).reshape(-1).astype("<f4").tobytes()).decode()})
with open(sys.argv[1], "w") as f:
    json.dump(out, f)
