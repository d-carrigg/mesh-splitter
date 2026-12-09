"""The robot's CAD parts, for examples/robot/robot_parts.3mf (make_robot_parts.mjs runs this and writes the 3MF).

Each part is the robot's own CAD bodies from make_models.py, cut where they meet: hips with the torso, neck, eyes and
mouth with the head, shoulder balls with the arms, fingers with the right hand. Writes JSON to argv[1]: a list of
{name, color, pos} with pos the base64 float32 triangle corners of each part.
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
out = []
for name, color, man in parts:
    mesh = man.to_mesh()
    soup = mesh.vert_properties[:, :3][mesh.tri_verts].reshape(-1).astype("<f4")
    out.append({"name": name, "color": color, "pos": base64.b64encode(soup.tobytes()).decode()})
with open(sys.argv[1], "w") as f:
    json.dump(out, f)
