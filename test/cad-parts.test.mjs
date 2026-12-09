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
  snowman: { Base: 99, Body: 88, Head: 92, Hat: 95, Scarf: 75, "Left arm": 93, "Right arm": 65, Broom: 96 },
  excavator: { Tracks: 90, House: 83, Boom: 80, Stick: 68, Bucket: 94 },
  lamp: { Base: 92, "Lower arm": 73, "Upper arm": 75, Shade: 95, Bulb: 95 },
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
    for (let f = 0; f < S.nF; f++) S.labels[f] = cadAt([0, 1, 2].map((c) => (S.pos[3*S.tri[3*f]+c] + S.pos[3*S.tri[3*f+1]+c] + S.pos[3*S.tri[3*f+2]+c]) / 3)) + 1;
    S.parts = [{ name: "Unassigned", seeds: [] }, ...cad.parts.map((n) => ({ name: n, seeds: [] }))];
  }
  loaded.set(k, S);
  return S;
}

// The CAD part at a point: the part of the nearest face center of the STL (a hash grid of 1.5 mm cells), -1 if none.
function cadParts(name, pos0) {
  const cad = cadOf(name), lab0 = new Int32Array(pos0.length / 9); { let f = 0; for (const [p, n] of cad.faces) lab0.fill(p, f, (f += n)); }
  const cell = 1.5, grid = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const c0 = (i) => [0, 1, 2].map((k) => (pos0[9*i+k] + pos0[9*i+3+k] + pos0[9*i+6+k]) / 3);
  for (let i = 0; i < lab0.length; i++) { const k = key(...c0(i)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  const cadAt = (c) => {
    let best = -1, bd = Infinity;
    for (let r = 1; r <= 4 && best < 0; r++)
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++)
        for (const i of grid.get(key(c[0] + dx*cell, c[1] + dy*cell, c[2] + dz*cell)) || []) {
          const d = c0(i), e = (d[0]-c[0])**2 + (d[1]-c[1])**2 + (d[2]-c[2])**2; if (e < bd) { bd = e; best = i; }
        }
    return best < 0 ? -1 : lab0[best];
  };
  return cadAt;
}

// Overlap of each CAD part with the split part of the same name, in % (area of intersection over area of union).
function overlap(name) {
  const S = load(name, "split"), cad = cadOf(name), cadAt = cadParts(name, core.parseSTL(readFileSync(ex(name, `${name}.stl`))));
  const A = S.parts.map(() => new Float64Array(cad.parts.length)); // area: split part x CAD part
  for (let f = 0; f < S.nF; f++) {
    const p = [0, 1, 2].map((c) => { const v = S.tri[3*f+c]; return [S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]]; });
    const u = [0, 1, 2].map((k) => p[1][k] - p[0][k]), w = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
    const area = Math.hypot(u[1]*w[2] - u[2]*w[1], u[2]*w[0] - u[0]*w[2], u[0]*w[1] - u[1]*w[0]) / 2;
    const g = cadAt([0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3));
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
// Limits are where the app is today; 0 is the goal, so lower one when the app gets better, and never raise one to make a
// change pass. NOT_PIN lists the hinges the seed split cuts straight across, so no pin is left to find.
const LIMIT = { // part: [cad mm, cad deg, split mm, split deg]
  snowman: { Head: [0.5, 1, 0.5, 1], Hat: [2.5, 1, 2.5, 1], "Left arm": [3, 3, 2, 1], "Right arm": [4, 4, 2.5, 2],
    Broom: [2, 3, 1, 23] }, // split Broom: its ring turns about the forearm, 23° off the CAD axis
  excavator: { House: [3, 1, 0.5, 1], Boom: [1, 2, 0.5, 1], Stick: [3, 1, 0.5, 1], Bucket: [1.5, 1.5, 0.5, 1] },
  lamp: { "Lower arm": [2.5, 3, 2.5, 6], "Upper arm": [3, 1, 2.5, 2], Shade: [1.5, 1, 5, 1] },
};
const NOT_PIN = { excavator: ["Boom"], lamp: ["Lower arm", "Shade"] };
const idxOf = (S, n) => S.parts.findIndex((q, i) => i > 0 && q.name === n);
for (const [name, lim] of Object.entries(LIMIT)) for (const [h, how] of ["cad", "split"].entries())
  test(`${name}: every part turns like its CAD part (${how === "cad" ? "exact CAD parts" : "split from seeds"})`, () => {
    const cad = cadOf(name), S = load(name, how);
    assert.deepEqual(Object.keys(lim), Object.keys(cad.joints), "a limit for every CAD joint");
    const bad = [];
    for (const [part, jt] of Object.entries(cad.joints)) {
      const i = idxOf(S, part), j = core.partJoint(S, i), [mm, deg] = lim[part].slice(2 * h);
      const v = j.J.map((x, k) => x - jt.pivot[k]), t = v.reduce((s, x, k) => s + x * jt.axis[k], 0);
      const off = Math.hypot(...v.map((x, k) => x - t * jt.axis[k]));
      if (!(off <= mm)) bad.push(`${part} pivot ${off.toFixed(1)} mm off the CAD axis (limit ${mm} mm)`);
      const ring = Math.min(...j.axes.map((a) => Math.acos(Math.min(1, Math.abs(a.reduce((s, x, k) => s + x * jt.axis[k], 0)))))) * 180 / Math.PI;
      if (!(ring <= deg)) bad.push(`${part} ring ${ring.toFixed(1)}° off the CAD axis (limit ${deg}°)`);
      const pin = !!jt.hinge && !(how === "split" && NOT_PIN[name]?.includes(part));
      if (j.pin !== pin) bad.push(`${part} shows ${j.pin ? 1 : 3} rings, CAD ${pin ? "hinge pin: 1" : "free joint: 3"}`);
      const got = [...core.limbOf(S, i, j.neighbor).keys()].map((k) => S.parts[k].name).sort(), want = [...jt.with].sort();
      if (got.join() !== want.join()) bad.push(`${part} carries [${got}], CAD carries [${want}]`);
    }
    assert.deepEqual(bad, [], bad.join("; "));
  });

// The CAD pose (examples/make_models.py POSES, in cad.json) made the app's way (each joint turned on its nearest ring
// about the app's pivot, carrying core.limbOf) must put every point within mm of the CAD pose. Same rule for limits.
const POSE_MM = { snowman: { cad: { all: 3, Broom: 3.5 }, split: { all: 1, Broom: 11 } }, excavator: { cad: { all: 3 }, split: { all: 0.5 } },
  lamp: { cad: { all: 3.5 }, split: { all: 3.5 } } };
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
for (const [name, lims] of Object.entries(POSE_MM)) for (const how of ["cad", "split"])
  test(`${name}: posed on its joint rings like the CAD pose (${how === "cad" ? "exact CAD parts" : "split from seeds"})`, () => {
    const cad = cadOf(name), S = load(name, how), lim = lims[how];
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
      const l = lim[n] ?? lim.all;
      if (!(e <= l)) bad.push(`${n} ${e.toFixed(1)} mm from the CAD pose (limit ${l} mm)`);
    }
    assert.deepEqual(bad, [], bad.join("; "));
  });
