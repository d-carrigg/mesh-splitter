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

for (const [name, floor] of Object.entries(FLOOR)) test(`${name}: the split from its seed points gives back its CAD parts`, () => {
  const got = overlap(name, (S) => {
    const d = core.decodeSession(readFileSync(new URL(`../examples/${name}/${name}.split.json`, import.meta.url), "utf8"), S.mesh0[1].length / 3, S.coarse);
    if (d.mesh) core.setMesh(S, d.mesh.pos, d.mesh.tri);
    S.labels = d.labels; S.parts = d.parts;
  });
  const cad = JSON.parse(readFileSync(new URL(`../examples/${name}/${name}.cad.json`, import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(floor), cad.parts, "a floor for every CAD part");
  const low = Object.entries(floor).filter(([n, f]) => !(got[n] >= f)).map(([n, f]) => `${n} ${got[n].toFixed(1)}% (floor ${f}%)`);
  assert.deepEqual(low, [], `parts below their floor: ${low.join(", ")}`);
});
