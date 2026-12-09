// CAD ground truth. The snowman, excavator and lamp are built from CAD parts (examples/make_models.py), and
// <name>.cad.json says which part every face of <name>.stl came from. Splitting a model from its seed points must
// give back those parts: for each part, the overlap (by surface area) between the split part and the CAD part of the
// same name must stay at or above FLOOR. The floors are where the splitter is today; 100% is the goal, so raise a
// floor when the splitter gets better, and never lower one to make a change pass.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import * as core from "../app/core.js";

const FLOOR = {
  snowman: { Base: 99, Body: 97, Head: 99, Hat: 99, Scarf: 96, "Left arm": 98, "Right arm": 92, Broom: 99 },
  excavator: { Tracks: 99, House: 99, Boom: 98, Stick: 98, Bucket: 99 },
  lamp: { Base: 97, "Lower arm": 93, "Upper arm": 95, Shade: 98, Bulb: 99 },
};

const ex = (name, f) => new URL(`../examples/${name}/${f}`, import.meta.url);
const cadOf = (name) => JSON.parse(readFileSync(ex(name, `${name}.cad.json`), "utf8"));
const loaded = new Map();
// The model loaded the app's way, labeled two ways. "cad": every face is the part it was built as in CAD (the exact
// parts, for the joint finder on its own). "split": the parts the splitter gives from the model's seed points, by
// running the command line (cli/split.mjs) on them, as a user would.
function load(name, how) {
  const k = `${name}|${how}`;
  if (loaded.has(k)) return loaded.get(k);
  const stl = ex(name, `${name}.stl`), pos0 = core.parseSTL(readFileSync(stl));
  const S = core.newSplit(name, { pos: pos0, tri: core.soupIndex(pos0), source: { type: "stl" } });
  if (how === "split") {
    const dir = mkdtempSync(path.join(tmpdir(), "cad-parts-")), out = path.join(dir, "s.split.json");
    try {
      const r = spawnSync(process.execPath, [new URL("../cli/split.mjs", import.meta.url).pathname, "split", stl.pathname,
        "--seeds", ex(name, `${name}.seeds.json`).pathname, "--save-session", out], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const d = core.decodeSession(readFileSync(out, "utf8"), S.mesh0[1].length / 3, S.coarse);
      if (d.mesh) core.setMesh(S, d.mesh.pos, d.mesh.tri);
      S.labels = d.labels; S.parts = d.parts;
    } finally { rmSync(dir, { recursive: true, force: true }); }
  } else {
    const cad = cadOf(name), cadAt = cadParts(name, pos0);
    S.labels = new Int32Array(S.nF);
    for (let f = 0; f < S.nF; f++) S.labels[f] = cadAt(...faceAt(S, f)) + 1;
    S.parts = [{ name: "Unassigned", seeds: [] }, ...cad.parts.map((n) => ({ name: n, seeds: [] }))];
  }
  loaded.set(k, S);
  return S;
}

// The CAD part of a face: that of the nearest STL face (by distance to the triangle, hash grid of 1.5 mm cells) that
// faces the same way, so the two sides of a 0.2 mm slot at a hinge go to their own parts. -1 if none.
function cadParts(name, pos0) {
  const cad = cadOf(name), n = pos0.length / 9, lab0 = new Int32Array(n); { let f = 0; for (const [p, k] of cad.faces) lab0.fill(p, f, (f += k)); }
  const cell = 1.5, grid = new Map(), key = (x, y, z) => `${x},${y},${z}`, cl = (v) => Math.floor(v / cell), nrm = new Float64Array(3 * n);
  const V = (i, j) => [pos0[9*i+3*j], pos0[9*i+3*j+1], pos0[9*i+3*j+2]], sub = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [0, 1, 2].map((j) => V(i, j)), u = sub(b, a), w = sub(c, a);
    const x = [u[1]*w[2] - u[2]*w[1], u[2]*w[0] - u[0]*w[2], u[0]*w[1] - u[1]*w[0]], l = Math.hypot(...x) || 1;
    for (let k = 0; k < 3; k++) nrm[3*i+k] = x[k] / l;
    const lo = [0, 1, 2].map((k) => cl(Math.min(a[k], b[k], c[k]))), hi = [0, 1, 2].map((k) => cl(Math.max(a[k], b[k], c[k])));
    for (let gx = lo[0]; gx <= hi[0]; gx++) for (let gy = lo[1]; gy <= hi[1]; gy++) for (let gz = lo[2]; gz <= hi[2]; gz++) {
      const kk = key(gx, gy, gz); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(i);
    }
  }
  const dist2 = (P, i) => { // point to triangle (Ericson, Real-Time Collision Detection 5.1.5)
    const [a, b, c] = [0, 1, 2].map((j) => V(i, j)), ab = sub(b, a), ac = sub(c, a), ap = sub(P, a);
    const at = (s, t) => { const d = sub(P, [a[0] + ab[0]*s + ac[0]*t, a[1] + ab[1]*s + ac[1]*t, a[2] + ab[2]*s + ac[2]*t]); return dot(d, d); };
    const d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return at(0, 0);
    const bp = sub(P, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return at(1, 0);
    const vc = d1*d4 - d3*d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
    const cp = sub(P, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return at(0, 1);
    const vb = d5*d2 - d1*d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6));
    const va = d3*d6 - d5*d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const t = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return at(1 - t, t); }
    const den = 1 / (va + vb + vc); return at(vb * den, vc * den);
  };
  return (P, N) => {
    let best = -1, bd = Infinity;
    for (let r = 0; r <= 2 && best < 0; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++)
      for (const i of grid.get(key(cl(P[0]) + dx, cl(P[1]) + dy, cl(P[2]) + dz)) || []) {
        const e = dist2(P, i) + (dot(N, [nrm[3*i], nrm[3*i+1], nrm[3*i+2]]) < 0.3 ? 1 : 0); if (e < bd) { bd = e; best = i; }
      }
    return best < 0 ? -1 : lab0[best];
  };
}
const faceAt = (S, f) => [[0, 1, 2].map((k) => (S.pos[3*S.tri[3*f]+k] + S.pos[3*S.tri[3*f+1]+k] + S.pos[3*S.tri[3*f+2]+k]) / 3), [S.G.nrm[3*f], S.G.nrm[3*f+1], S.G.nrm[3*f+2]]];

// Overlap of each CAD part with the split part of the same name, in % (area of intersection over area of union).
function overlap(name) {
  const S = load(name, "split"), cad = cadOf(name), cadAt = cadParts(name, core.parseSTL(readFileSync(ex(name, `${name}.stl`))));
  const A = S.parts.map(() => new Float64Array(cad.parts.length)); // area: split part x CAD part
  for (let f = 0; f < S.nF; f++) {
    const p = [0, 1, 2].map((c) => { const v = S.tri[3*f+c]; return [S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]]; });
    const u = [0, 1, 2].map((k) => p[1][k] - p[0][k]), w = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
    const area = Math.hypot(u[1]*w[2] - u[2]*w[1], u[2]*w[0] - u[0]*w[2], u[0]*w[1] - u[1]*w[0]) / 2;
    const g = cadAt(...faceAt(S, f));
    if (g >= 0) A[S.labels[f]][g] += area;
  }
  return Object.fromEntries(cad.parts.map((n, k) => {
    const i = S.parts.findIndex((q, j) => j > 0 && q.name === n);
    if (i < 0) return [n, 0];
    const both = A[i][k], cadArea = A.reduce((s, r) => s + r[k], 0), splitArea = A[i].reduce((s, x) => s + x, 0);
    return [n, 100 * both / (cadArea + splitArea - both)];
  }));
}

for (const [name, floor] of Object.entries(FLOOR)) test(`${name}: the split from its seed points gives back its CAD parts`, () => {
  const got = overlap(name), cad = cadOf(name);
  assert.deepEqual(Object.keys(floor), cad.parts, "a floor for every CAD part");
  const low = Object.entries(floor).filter(([n, f]) => !(got[n] >= f)).map(([n, f]) => `${n} ${got[n].toFixed(1)}% (floor ${f}%)`);
  assert.deepEqual(low, [], `parts below their floor: ${low.join(", ")}`);
});

// Rotate around joint must turn each part like its CAD part, on the exact CAD parts and on the split from seeds.
// <name>.cad.json gives every joint's pivot, hinge axis, whether it is a hinge pin, and the parts it carries.
// - pivot: the part's joint pivot (core.partJoint, what the gizmo turns about) lies within mm of the hinge axis (any
//   point on the axis turns the part the same way).
// - ring: one of the gizmo rings (core.partJoint axes) lies within deg of the hinge axis.
// - pin: a hinge pin shows one ring (it only turns about the pin), any other joint three.
// - carry: turning it carries exactly the CAD parts past the joint (core.limbOf, the app makes them Move with it).
// The limits hold for every joint of every model. They are where the app is today; 0 is the goal, so lower one when the
// app gets better, and never raise one to make a change pass.
const MAX_MM = 2.5, MAX_DEG = 4;
const idxOf = (S, n) => S.parts.findIndex((q, i) => i > 0 && q.name === n);
for (const name of Object.keys(FLOOR)) for (const how of ["cad", "split"])
  test(`${name}: every part turns like its CAD part (${how === "cad" ? "exact CAD parts" : "split from seeds"})`, () => {
    const cad = cadOf(name), S = load(name, how);
    const bad = [];
    for (const [part, jt] of Object.entries(cad.joints)) {
      const i = idxOf(S, part), j = core.partJoint(S, i), mm = MAX_MM, deg = MAX_DEG;
      const v = j.J.map((x, k) => x - jt.pivot[k]), t = v.reduce((s, x, k) => s + x * jt.axis[k], 0);
      const off = Math.hypot(...v.map((x, k) => x - t * jt.axis[k]));
      if (!(off <= mm)) bad.push(`${part} pivot ${off.toFixed(1)} mm off the CAD axis (limit ${mm} mm)`);
      const ring = Math.min(...j.axes.map((a) => Math.acos(Math.min(1, Math.abs(a.reduce((s, x, k) => s + x * jt.axis[k], 0)))))) * 180 / Math.PI;
      if (!(ring <= deg)) bad.push(`${part} ring ${ring.toFixed(1)}° off the CAD axis (limit ${deg}°)`);
      const pin = !!jt.hinge;
      if (j.pin !== pin) bad.push(`${part} shows ${j.pin ? 1 : 3} rings, CAD ${pin ? "hinge pin: 1" : "free joint: 3"}`);
      const got = [...core.limbOf(S, i, j.neighbor).keys()].map((k) => S.parts[k].name).sort(), want = [...jt.with].sort();
      if (got.join() !== want.join()) bad.push(`${part} carries [${got}], CAD carries [${want}]`);
    }
    assert.deepEqual(bad, [], bad.join("; "));
  });

// The CAD pose (examples/make_models.py POSES, in cad.json) made the app's way (each joint turned on its nearest ring
// about the app's pivot, carrying core.limbOf) must put every point within mm of the CAD pose. Same rule for limits.
const POSE_MM = 2.5;
const rot = (axis, deg, p) => { // 4x4 row-major: turn deg about the unit axis through p
  const [x, y, z] = axis, t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), C = 1 - c;
  const R = [[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]];
  return R.map((r, i) => [...r, p[i] - r[0]*p[0] - r[1]*p[1] - r[2]*p[2]]).concat([[0, 0, 0, 1]]);
};
const mul = (A, B) => A.map((r) => [0, 1, 2, 3].map((j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const apply = (M, p) => [0, 1, 2].map((i) => M[i][0]*p[0] + M[i][1]*p[1] + M[i][2]*p[2] + M[i][3]);
const dir = (M, a) => [0, 1, 2].map((i) => M[i][0]*a[0] + M[i][1]*a[1] + M[i][2]*a[2]);
const unitv = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const I4 = () => [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
for (const name of Object.keys(FLOOR)) for (const how of ["cad", "split"])
  test(`${name}: posed on its joint rings like the CAD pose (${how === "cad" ? "exact CAD parts" : "split from seeds"})`, () => {
    const cad = cadOf(name), S = load(name, how);
    assert.ok(cad.pose && Object.keys(cad.pose).length, "cad.json has the pose");
    const ring = {};
    for (const [part, { axis }] of Object.entries(cad.joints)) {
      const j = core.partJoint(S, idxOf(S, part)), dots = j.axes.map((a) => a[0]*axis[0] + a[1]*axis[1] + a[2]*axis[2]);
      const k = dots.reduce((b, d, i) => (Math.abs(d) > Math.abs(dots[b]) ? i : b), 0);
      ring[part] = { J: j.J, a: j.axes[k], sign: Math.sign(dots[k]) || 1, limb: [...core.limbOf(S, idxOf(S, part), j.neighbor).keys()].map((i) => S.parts[i].name) };
    }
    // Pose both ways, parents first, as make_models.pose does: CAD on the CAD joints, the app on its rings.
    const names = S.parts.slice(1).map((q) => q.name), Mc = {}, Ma = {};
    for (const n of names) { Mc[n] = I4(); Ma[n] = I4(); }
    for (const [part, deg] of Object.entries(cad.pose)) {
      const j = cad.joints[part], r = ring[part];
      const Rc = rot(unitv(dir(Mc[part], j.axis)), deg, apply(Mc[part], j.pivot));
      for (const m of [part, ...j.with]) Mc[m] = mul(Rc, Mc[m]);
      const Ra = rot(unitv(dir(Ma[part], r.a)).map((x) => x * r.sign), deg, apply(Ma[part], r.J));
      for (const m of [part, ...r.limb]) Ma[m] = mul(Ra, Ma[m]);
    }
    const bad = [];
    for (const n of names) {
      const i = idxOf(S, n); let e = 0;
      for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) for (let c = 0; c < 3; c++) {
        const v = S.tri[3*f+c], p = [S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]], a = apply(Ma[n], p), b = apply(Mc[n], p);
        e = Math.max(e, Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]));
      }
      if (!(e <= POSE_MM)) bad.push(`${n} ${e.toFixed(1)} mm from the CAD pose (limit ${POSE_MM} mm)`);
    }
    assert.deepEqual(bad, [], bad.join("; "));
  });

// A trunk (a part heavier than everything on any side of it) turns on the side it stands on: the robot's torso bends
// at the hips and carries its head and arms. A trunk that stands on nothing (the rocket's body, held up by its own
// nozzle) is the root: it turns about its middle and carries every part it holds, all three fins alike.
test("a trunk turns on what it stands on, or about its middle carrying everything", () => {
  const split = (name) => {
    const pos0 = core.parseSTL(readFileSync(ex(name, `${name}.stl`)));
    const S = core.newSplit(name, { pos: pos0, tri: core.soupIndex(pos0), source: { type: "stl" } });
    const d = core.decodeSession(readFileSync(ex(name, `${name}.split.json`), "utf8"), S.mesh0[1].length / 3, S.coarse);
    if (d.mesh) core.setMesh(S, d.mesh.pos, d.mesh.tri);
    S.labels = d.labels; S.parts = d.parts;
    return S;
  };
  const names = (S, m) => [...m.keys()].map((k) => S.parts[k].name).sort();
  const robot = split("robot"), torso = idxOf(robot, "Torso"), tj = core.partJoint(robot, torso);
  assert.equal(tj.hub, false, "the torso has a joint");
  assert.match(robot.parts[tj.neighbor].name, /leg/, "the torso turns at a hip");
  assert.deepEqual(names(robot, core.limbOf(robot, torso, tj.neighbor)), ["Antenna", "Head", "Left arm", "Left hand", "Right arm", "Right hand", "Wrench"]);
  const rocket = split("rocket"), body = idxOf(rocket, "Body"), bj = core.partJoint(rocket, body);
  assert.equal(bj.hub, true, "the rocket body is the root");
  assert.deepEqual(names(rocket, core.limbOf(rocket, body, 0)), ["Fin 1", "Fin 2", "Fin 3", "Porthole"]);
});
