// CAD ground truth. The snowman, excavator and lamp are built from CAD parts (examples/make_models.py), and
// <name>.cad.json says which part every face of <name>.stl came from. Splitting a model from its seed points must
// give back those parts: for each part, the overlap (by surface area) between the split part and the CAD part of the
// same name must stay at or above FLOOR. The floors are where the splitter is today; 100% is the goal, so raise a
// floor when the splitter gets better, and never lower one to make a change pass.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as core from "../app/core.js";

const FLOOR = {
  snowman: { Base: 99, Body: 88, Head: 92, Hat: 95, Scarf: 75, "Left arm": 93, "Right arm": 65, Broom: 96 },
  excavator: { Tracks: 90, House: 83, Boom: 80, Stick: 68, Bucket: 94 },
  lamp: { Base: 92, "Lower arm": 73, "Upper arm": 75, Shade: 95, Bulb: 95 },
};

// Overlap of each CAD part with the split part of the same name, in % (area of intersection over area of union).
function overlap(name, labelsOf) {
  const ex = (f) => new URL(`../examples/${name}/${f}`, import.meta.url);
  const pos0 = core.parseSTL(readFileSync(ex(`${name}.stl`)));
  const cad = JSON.parse(readFileSync(ex(`${name}.cad.json`), "utf8"));
  const lab0 = new Int32Array(pos0.length / 9); { let f = 0; for (const [p, n] of cad.faces) lab0.fill(p, f, (f += n)); }
  const S = core.newSplit(name, { pos: pos0, tri: core.soupIndex(pos0), source: { type: "stl" } });
  labelsOf(S);
  // CAD part at a point: the part of the nearest face center of the STL (a hash grid of 1.5 mm cells)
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

const fromSeeds = (name) => (S) => {
  const d = core.decodeSession(readFileSync(new URL(`../examples/${name}/${name}.split.json`, import.meta.url), "utf8"), S.mesh0[1].length / 3, S.coarse);
  if (d.mesh) core.setMesh(S, d.mesh.pos, d.mesh.tri);
  S.labels = d.labels; S.parts = d.parts;
};

for (const [name, floor] of Object.entries(FLOOR)) test(`${name}: the split from its seed points gives back its CAD parts`, () => {
  const got = overlap(name, fromSeeds(name));
  const cad = JSON.parse(readFileSync(new URL(`../examples/${name}/${name}.cad.json`, import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(floor), cad.parts, "a floor for every CAD part");
  const low = Object.entries(floor).filter(([n, f]) => !(got[n] >= f)).map(([n, f]) => `${n} ${got[n].toFixed(1)}% (floor ${f}%)`);
  assert.deepEqual(low, [], `parts below their floor: ${low.join(", ")}`);
});

// Rotate around joint must turn each part about its real CAD joint: <name>.cad.json gives every joint's pivot and axis.
// The part's joint pivot (core.partJoint, what the app's gizmo turns about) must lie within MAX_MM of that hinge axis
// (any point on the axis turns the part the same way). The limits are where the splitter is today; 0 is the goal, so
// lower a limit when the splitter gets better, and never raise one to make a change pass.
const MAX_MM = {
  snowman: { Head: 0.5, Hat: 2.5, "Left arm": 2, "Right arm": 2.5, Broom: 1 },
  excavator: { House: 0.5, Boom: 0.5, Stick: 0.5, Bucket: 0.5 },
  lamp: { "Lower arm": 1.5, "Upper arm": 2.5, Shade: 5 },
};
for (const [name, max] of Object.entries(MAX_MM)) test(`${name}: every part turns about its CAD joint`, () => {
  const ex = (f) => new URL(`../examples/${name}/${f}`, import.meta.url);
  const cad = JSON.parse(readFileSync(ex(`${name}.cad.json`), "utf8"));
  assert.deepEqual(Object.keys(max), Object.keys(cad.joints), "a limit for every CAD joint");
  const pos0 = core.parseSTL(readFileSync(ex(`${name}.stl`)));
  const S = core.newSplit(name, { pos: pos0, tri: core.soupIndex(pos0), source: { type: "stl" } });
  fromSeeds(name)(S);
  const off = Object.entries(cad.joints).map(([part, { pivot, axis }]) => {
    const j = core.partJoint(S, S.parts.findIndex((q, i) => i > 0 && q.name === part));
    if (!j) return [part, Infinity];
    const v = j.J.map((x, k) => x - pivot[k]), t = v.reduce((s, x, k) => s + x * axis[k], 0);
    return [part, Math.hypot(...v.map((x, k) => x - t * axis[k])), j.J];
  });
  const bad = off.filter(([part, d]) => !(d <= max[part])).map(([part, d, J]) =>
    `${part} ${d.toFixed(1)} mm off (limit ${max[part]} mm), pivot at ${J ? J.map((x) => x.toFixed(1)).join(", ") : "none"}`);
  assert.deepEqual(bad, [], `joints off their CAD axis: ${bad.join("; ")}`);
});

// Turning a part on its joint carries what hangs off it (the app makes those parts Move with it): core.limbOf must
// give exactly the parts the CAD joint carries (the "with" list in <name>.cad.json), as a real arm carries its hand.
for (const name of Object.keys(MAX_MM)) test(`${name}: turning a part on its joint carries the same parts as in CAD`, () => {
  const ex = (f) => new URL(`../examples/${name}/${f}`, import.meta.url);
  const cad = JSON.parse(readFileSync(ex(`${name}.cad.json`), "utf8"));
  const pos0 = core.parseSTL(readFileSync(ex(`${name}.stl`)));
  const S = core.newSplit(name, { pos: pos0, tri: core.soupIndex(pos0), source: { type: "stl" } });
  fromSeeds(name)(S);
  const bad = Object.entries(cad.joints).flatMap(([part, j]) => {
    const i = S.parts.findIndex((q, k) => k > 0 && q.name === part), pj = core.partJoint(S, i);
    const got = [...core.limbOf(S, i, pj.neighbor).keys()].map((k) => S.parts[k].name).sort(), want = [...j.with].sort();
    return got.join() === want.join() ? [] : [`${part} carries [${got}], CAD carries [${want}]`];
  });
  assert.deepEqual(bad, [], bad.join("; "));
});
