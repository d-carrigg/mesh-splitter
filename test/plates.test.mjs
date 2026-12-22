// Split to fit, plane cuts and plate packing (app/plates.js) on the example rocket, scaled past the bed.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DOMParser } from "@xmldom/xmldom";
import { unzipSync } from "fflate";
import * as core from "../app/core.js";
import { planeCut, section, splitToFit, partFits, packPlates, placeSoup, layFlat, X1_BED } from "../app/plates.js";

function load(scale, zScale = scale) {
  const soup = core.parseSTL(fs.readFileSync(new URL("../examples/rocket/rocket.stl", import.meta.url)));
  for (let k = 0; k < soup.length; k++) soup[k] *= k % 3 === 2 ? zScale : scale;
  const S = core.newSplit("rocket", { pos: soup, tri: core.soupIndex(soup), source: { type: "stl" } });
  S.labels.fill(1); S.parts.push(core.newPart(S, { name: "Rocket" }));
  return S;
}
// every directed edge has its twin: the mesh is still closed after cutting
function closed(S) {
  const e = new Set();
  for (let f = 0; f < S.nF; f++) for (let c = 0; c < 3; c++) e.add(`${S.tri[3*f+c]},${S.tri[3*f+(c+1)%3]}`);
  for (const k of e) { const [a, b] = k.split(","); if (!e.has(`${b},${a}`)) return false; }
  return true;
}

test("a plane cut makes a new part on the + side and keeps the mesh closed", () => {
  const S = load(1), b = S.G.bbox, mid = (b[2] + b[5]) / 2;
  const k = planeCut(S, 1, { n: [0, 0, 1], d: mid });
  assert.equal(k, 2);
  assert.ok(closed(S));
  for (let f = 0; f < S.nF; f++) {
    const z = (S.pos[3*S.tri[3*f]+2] + S.pos[3*S.tri[3*f+1]+2] + S.pos[3*S.tri[3*f+2]+2]) / 3;
    assert.equal(S.labels[f], z > mid ? 2 : 1);
  }
  // the two closed halves make up the whole: flat caps, wound the right way
  const S0 = load(1), whole = core.soupVolume(core.closedPart(S0, 1));
  const v1 = core.soupVolume(core.closedPart(S, 1)), v2 = core.soupVolume(core.closedPart(S, 2));
  assert.ok(v1 > 0 && v2 > 0 && Math.abs(v1 + v2 - whole) < whole * 1e-4, `${v1} + ${v2} vs ${whole}`);
  const loops = section(S, 1, { n: [0, 0, 1], d: mid });
  assert.ok(loops.length >= 1 && loops.every((l) => l.len > 0));
});

test("Split to fit cuts a model too big for the bed into pieces that each fit", () => {
  const S = load(1), b = S.G.bbox, h = b[5] - b[2];
  const S2 = load(2.5, 600 / h); // 150 mm wide, 600 mm tall: needs three pieces
  assert.equal(partFits(S2, 1), false);
  const r = splitToFit(S2);
  assert.deepEqual(r.left, []);
  assert.ok(r.cuts.length >= 2, `cuts: ${r.cuts.length}`);
  for (let i = 1; i < S2.parts.length; i++) assert.ok(partFits(S2, i), S2.parts[i].name);
  assert.ok(closed(S2));
  assert.deepEqual(S2.parts.slice(1).map((p) => p.name), S2.parts.slice(1).map((_, k) => S2.parts[1 + k].name));
  assert.ok(S2.parts.slice(1).every((p) => /^Rocket \d$/.test(p.name)));
  // the pieces pack onto plates, every one inside the bed and clear of its excluded corner
  const pieces = S2.parts.slice(1).map((p, k) => ({ v: core.closedPart(S2, k + 1), filament: p.filament }));
  const { plates, left } = packPlates(pieces);
  assert.deepEqual(left, []);
  assert.deepEqual([...new Set(plates.flat().map((o) => o.k))].sort(), pieces.map((_, k) => k));
  for (const pl of plates) for (const o of pl) {
    const v = placeSoup(o.v, o.R, o.t);
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < v.length; k += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], v[k+c]); hi[c] = Math.max(hi[c], v[k+c]); }
    assert.ok(lo[0] >= -1e-3 && lo[1] >= -1e-3 && Math.abs(lo[2]) < 1e-3, `piece ${o.k} at ${lo}`);
    assert.ok(hi[0] <= X1_BED.w + 1e-3 && hi[1] <= X1_BED.d + 1e-3 && hi[2] <= X1_BED.h + 1e-3, `piece ${o.k} to ${hi}`);
  }
});

test("Split to fit uses the printed dimensions of a scaled part", () => {
  const pos = new Float32Array([0, 0, 0, 20, 0, 0, 20, 20, 0, 0, 20, 0, 0, 0, 20, 20, 0, 20, 20, 20, 20, 0, 20, 20]);
  const tri = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  const S = core.newSplit("Cube", { pos, tri, source: { type: "stl" } });
  S.labels.fill(1);
  S.parts.push(core.newPart(S, { name: "Cube" }));
  const matrix = (x, y, z) => [30 - y, 20 * x, z];
  assert.equal(partFits(S, 1, X1_BED, matrix), false);
  const { cuts, left } = splitToFit(S, X1_BED, { matrix: () => matrix });
  assert.equal(cuts.length, 1);
  assert.deepEqual(left, []);
  assert.ok(partFits(S, 1, X1_BED, matrix));
  assert.ok(partFits(S, 2, X1_BED, matrix));
});

test("manual and automatic cuts leave a replaced part's source geometry intact", () => {
  const S = load(4), b = S.G.bbox;
  const plane = { n: [0, 0, 1], d: (b[2] + b[5]) / 2 };
  const original = S.tri.slice(), labels = S.labels.slice();
  S.parts[1].rep = { id: "replacement" };
  assert.equal(partFits(S, 1), false);
  assert.equal(core.checkedCut(S, 1, plane), -4);
  assert.deepEqual(splitToFit(S).cuts, []);
  assert.equal(S.parts.length, 2);
  assert.deepEqual(S.parts[1].rep, { id: "replacement" });
  assert.deepEqual(S.tri, original);
  assert.deepEqual(S.labels, labels);
});

test("a cut piece lies on its cut face", () => {
  const S = load(1), b = S.G.bbox, mid = (b[2] + b[5]) / 2;
  planeCut(S, 1, { n: [0, 0, 1], d: mid });
  const top = layFlat(core.closedPart(S, 2));
  assert.ok(top.face, "lies on a flat face");
  assert.ok(top.face.n[2] < -0.99, `the cut face (down) ${top.face.n}`);
});

test("a flat cap is right on a concave outline", () => {
  // an L, counterclockwise seen from +Z: the fan from its middle would fold over the inside corner
  const L = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]], R = Float64Array.from(L.flatMap(([x, y]) => [x, y, 5]));
  const F = core.flatCap(R);
  assert.equal(F.length, L.length - 2);
  let area = 0;
  for (const [a, b, c] of F) {
    const cr = (L[b][0] - L[a][0]) * (L[c][1] - L[a][1]) - (L[b][1] - L[a][1]) * (L[c][0] - L[a][0]);
    assert.ok(cr < 0, "every triangle faces back, like the fan cap"); area -= cr / 2;
  }
  assert.ok(Math.abs(area - 500) < 1e-9, `area ${area}`);
});

test("a cut that runs into a curved seam is refused; one across a flat cut, or between two seams, isn't", () => {
  const S = load(1), b = S.G.bbox, mid = (b[2] + b[5]) / 2;
  // a wavy seam around the middle: the nose half is part 2
  S.parts.push(core.newPart(S, { name: "Nose" }));
  for (let f = 0; f < S.nF; f++) { const v = S.tri[3*f]; if (S.pos[3*v+2] > mid + 3 * Math.sin(S.pos[3*v] / 4)) S.labels[f] = 2; }
  assert.ok(core.crossesSeam(S, 1, { n: [1, 0, 0], d: 0 })); // along the rocket: through the wavy ring
  assert.ok(!core.crossesSeam(S, 1, { n: [0, 0, 1], d: mid - 10 })); // across it, below the ring
  // a flat cut lower down: the part between it and the wavy seam can be cut between them
  planeCut(S, 1, { n: [0, 0, 1], d: mid - 30 });
  assert.ok(!core.crossesSeam(S, 1, { n: [0, 0, 1], d: mid - 40 }));
  assert.ok(!core.crossesSeam(S, 3, { n: [0, 0, 1], d: mid - 15 }));
  // and the lower part can be cut along its length, through that flat cut: its cut faces meet at a corner
  const S0 = load(1); planeCut(S0, 1, { n: [0, 0, 1], d: mid });
  assert.ok(!core.crossesSeam(S0, 1, { n: [1, 0, 0], d: 0 }));
});

test("a part too big in two directions is cut both ways, into closed pieces that add up to the whole", () => {
  // a 300 x 300 x 20 mm slab: quarters
  const W = 300, H = 20, v = [[0, 0, 0], [W, 0, 0], [W, W, 0], [0, W, 0], [0, 0, H], [W, 0, H], [W, W, H], [0, W, H]];
  const T = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const soup = Float32Array.from(T.flatMap((t) => t.flatMap((k) => v[k])));
  const S = core.newSplit("slab", { pos: soup, tri: core.soupIndex(soup), source: { type: "stl" } });
  S.labels.fill(1); S.parts.push(core.newPart(S, { name: "Slab" }));
  const r = splitToFit(S);
  assert.deepEqual(r.left, []);
  assert.equal(S.parts.length - 1, 4);
  let sum = 0;
  for (let i = 1; i < S.parts.length; i++) {
    assert.ok(partFits(S, i));
    const p = core.closedPart(S, i), w = core.weld(p, core.soupIndex(p)), e = new Set();
    for (let f = 0; f < w.tri.length; f += 3) for (let c = 0; c < 3; c++) e.add(`${w.tri[f+c]},${w.tri[f+(c+1)%3]}`);
    for (const k of e) { const [a, b] = k.split(","); assert.ok(e.has(`${b},${a}`), `${S.parts[i].name} is closed`); }
    const vol = core.soupVolume(p); assert.ok(Math.abs(vol - W * W * H / 4) < 1, `${S.parts[i].name}: ${vol}`); sum += vol;
  }
  assert.ok(Math.abs(sum - W * W * H) < 1);
});

test("a plate that gets a second filament keeps its pieces clear of the prime tower", () => {
  const box = (w, d, h) => { const v = []; for (const [x, y, z] of [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0], [0, 0, h], [w, 0, h], [w, d, h], [0, d, h]]) v.push(x, y, z);
    const T = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
    return Float32Array.from(T.flatMap((t) => t.flatMap((k) => [v[3*k], v[3*k+1], v[3*k+2]]))); };
  // a long piece runs into the tower's corner on filament 1; a small one on filament 2 would fit beside it
  const pieces = [{ v: box(230, 200, 10), filament: 1 }, { v: box(20, 20, 5), filament: 2 }];
  const P = packPlates(pieces);
  const [a, b, c, e] = [15, 211.4, 41.2, 256]; // OrcaSlicer 2.5.2's tower for 2 filaments, brim included
  for (const pl of P.plates) {
    if (new Set(pl.map((o) => pieces[o.k].filament)).size < 2) continue;
    for (const o of pl) {
      const q = placeSoup(o.v, o.R, o.t); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let k = 0; k < q.length; k += 3) { x0 = Math.min(x0, q[k]); x1 = Math.max(x1, q[k]); y0 = Math.min(y0, q[k+1]); y1 = Math.max(y1, q[k+1]); }
      assert.ok(x1 <= a || x0 >= c || y1 <= b || y0 >= e, `piece ${o.k} is in the prime tower's area`);
    }
  }
});

test("project settings repeat the one filament for every slot the pieces use", () => {
  const s = core.withFilaments({ filament_type: ["PLA"], nozzle_temperature: ["220"], layer_height: "0.2" }, ["filament_type", "nozzle_temperature"], 3, { 2: "#00FF00" });
  assert.deepEqual(s.filament_type, ["PLA", "PLA", "PLA"]);
  assert.deepEqual(s.filament_colour, ["#F2F2F2", "#00FF00", "#F2F2F2"]);
  assert.equal(s.layer_height, "0.2");
});

test("a ring cut both ways and a 3 x 3 grid come apart into closed pieces that add up to the whole", () => {
  const solidOK = (S) => { // every piece closed, and together the same volume as the whole
    let t = 0;
    for (let i = 1; i < S.parts.length; i++) {
      const v = core.closedPart(S, i), w = core.weld(v, core.soupIndex(v)), e = new Map();
      for (let f = 0; f < w.tri.length; f += 3) for (let c = 0; c < 3; c++) { const k = `${w.tri[f+c]},${w.tri[f+(c+1)%3]}`; e.set(k, (e.get(k) || 0) + 1); }
      for (const [k, n] of e) { const [a, b] = k.split(","); assert.equal(e.get(`${b},${a}`) || 0, n, `${S.parts[i].name} is closed`); }
      t += core.soupVolume(v);
    }
    return t;
  };
  const part = (soup, name) => { const S = core.newSplit(name, { pos: soup, tri: core.soupIndex(soup), source: { type: "stl" } }); S.labels.fill(1); S.parts.push(core.newPart(S, { name })); return S; };
  // a ring cut in half across its hole, then cut twice more
  const R = 120, r = 25, nu = 48, nv = 16, out = [];
  const P = (i, j) => { const u = 2 * Math.PI * i / nu, v = 2 * Math.PI * j / nv; return [(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)]; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) out.push(...P(i, j), ...P(i + 1, j), ...P(i + 1, j + 1), ...P(i, j), ...P(i + 1, j + 1), ...P(i, j + 1));
  const ring = part(Float32Array.from(out), "Ring"), v0 = solidOK(ring);
  for (const [i, pl] of [[1, { n: [0, 0, 1], d: 0.5 }], [1, { n: [1, 0, 0], d: 7 }], [2, { n: [1, 0, 0], d: -5 }], [1, { n: [0, 1, 0], d: 4 }]]) assert.ok(core.checkedCut(ring, i, pl) > 0);
  assert.equal(ring.parts.length - 1, 5);
  assert.ok(Math.abs(solidOK(ring) - v0) < v0 * 1e-4);
  // a 300 x 300 x 20 mm slab cut in thirds both ways, so the middle piece has cut faces on all four sides
  const p = [[0, 0, 0], [300, 0, 0], [300, 300, 0], [0, 300, 0], [0, 0, 20], [300, 0, 20], [300, 300, 20], [0, 300, 20]];
  const F = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const slab = part(Float32Array.from(F.flatMap((t) => t.flatMap((k) => p[k]))), "Slab");
  assert.ok(core.checkedCut(slab, 1, { n: [1, 0, 0], d: 100 }) > 0);
  assert.ok(core.checkedCut(slab, 2, { n: [1, 0, 0], d: 200 }) > 0);
  for (const i of [1, 2, 3]) { assert.ok(core.checkedCut(slab, i, { n: [0, 1, 0], d: 100 }) > 0); }
  for (const i of [4, 5, 6]) assert.ok(core.checkedCut(slab, i, { n: [0, 1, 0], d: 200 }) > 0);
  assert.equal(slab.parts.length - 1, 9);
  assert.ok(Math.abs(solidOK(slab) - 300 * 300 * 20) < 1);
  // two pieces side by side merge into one closed piece; two that only meet at a corner don't
  assert.equal(core.mergeSolids(slab, [1, 9]), false);
  const right = slab.parts.findIndex((q, j) => j > 0 && j !== 2 && q.solid.hs.length === slab.parts[2].solid.hs.length && core.mergeSolids(slab, [2, j]));
  for (let f = 0; f < slab.nF; f++) if (slab.labels[f] === right) slab.labels[f] = 2;
  delete slab.parts[right].solid; core.dropEmptyParts(slab);
  assert.equal(slab.parts.length - 1, 8);
  assert.ok(Math.abs(solidOK(slab) - 300 * 300 * 20) < 1);
  // a block too big all three ways: Split to fit makes 27 pieces, the middle one inside with no faces of its own
  const cube = part(Float32Array.from(F.flatMap((t) => t.flatMap((k) => p[k].map((x) => x * 2))).map((x, k) => (k % 3 === 2 ? x * 15 : x))), "Block");
  assert.equal(core.splitToFit(cube).left.length, 0);
  assert.equal(cube.parts.length - 1, 27);
  assert.equal(core.partCounts(cube).filter((n, j) => j > 0 && n === 0).length, 1);
  assert.ok(Math.abs(solidOK(cube) - 600 * 600 * 600) < 10);
});

test("a cut face whose holes touch each other or the outline at a corner fills exactly", async () => {
  const { capPlane } = await import("../app/solid.js");
  // random sets of grid cells: their outlines touch diagonally, where cells meet at one corner
  let s = 1; const R = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), n = 8;
  for (let t = 0; t < 200; t++) {
    const on = Array.from({ length: n }, () => Array.from({ length: n }, () => R() < 0.55));
    const has = (x, y) => x >= 0 && y >= 0 && x < n && y < n && on[x][y], id = (x, y) => y * (n + 1) + x, P = [], E = [];
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) P.push(x * 1.7 + 0.13, y * 1.3 - 0.4, 2);
    let cells = 0;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) if (on[x][y]) { cells++;
      if (!has(x, y - 1)) E.push([id(x, y), id(x + 1, y)]); if (!has(x + 1, y)) E.push([id(x + 1, y), id(x + 1, y + 1)]);
      if (!has(x, y + 1)) E.push([id(x + 1, y + 1), id(x, y + 1)]); if (!has(x - 1, y)) E.push([id(x, y + 1), id(x, y)]); }
    const out = capPlane(P, E, [0, 0, 1]);
    assert.ok(out, `trial ${t} filled`);
    let A = 0; const c = new Map(), add = (a, b) => c.set(`${a},${b}`, (c.get(`${a},${b}`) || 0) + 1);
    for (const [a, b, d] of out) { A += ((P[3*b] - P[3*a]) * (P[3*d+1] - P[3*a+1]) - (P[3*b+1] - P[3*a+1]) * (P[3*d] - P[3*a])) / 2; add(a, b); add(b, d); add(d, a); }
    for (const [a, b] of E) add(b, a);
    assert.ok(Math.abs(A - cells * 1.7 * 1.3) < 1e-6, `trial ${t} area`);
    for (const [k, m] of c) { const [a, b] = k.split(","); assert.equal(c.get(`${b},${a}`) || 0, m, `trial ${t} edge ${k} paired`); }
  }
});

test("a big mesh cuts without crashing, and Split to fit gets past planes that can't be cut", () => {
  const snow = core.parseSTL(fs.readFileSync(new URL("../examples/snowman/snowman.stl", import.meta.url)));
  const T = core.newSplit("snowman", { pos: snow, tri: core.soupIndex(snow), source: { type: "stl" } });
  T.labels.fill(1); T.parts.push(core.newPart(T, { name: "Snowman" }));
  assert.ok(T.nF > 40000);
  assert.ok(core.checkedCut(T, 1, { n: [0, 0, 1], d: (T.G.bbox[2] + T.G.bbox[5]) / 2 }) > 1);
  // a 600 mm rocket painted in two halves with a wavy seam along its length: many planes across a piece fold over
  const soup = core.parseSTL(fs.readFileSync(new URL("../examples/rocket/rocket.stl", import.meta.url)));
  let z0 = Infinity, z1 = -Infinity; for (let k = 2; k < soup.length; k += 3) { z0 = Math.min(z0, soup[k]); z1 = Math.max(z1, soup[k]); }
  for (let k = 0; k < soup.length; k++) soup[k] *= k % 3 === 2 ? 600 / (z1 - z0) : 2.5;
  const R = core.newSplit("rocket", { pos: soup, tri: core.soupIndex(soup), source: { type: "stl" } });
  R.labels.fill(1); R.parts.push(core.newPart(R, { name: "Left" }), core.newPart(R, { name: "Right" }));
  for (let f = 0; f < R.nF; f++) { const c = [0, 1, 2].map((ax) => [0, 1, 2].reduce((s, e) => s + R.pos[3*R.tri[3*f+e]+ax], 0) / 3); if (c[0] > 10 * Math.sin(c[2] / 15)) R.labels[f] = 2; }
  const before = [1, 2].reduce((t, j) => t + core.soupVolume(core.closedPart(R, j)), 0);
  const r = splitToFit(R);
  assert.deepEqual(r.left, []);
  let after = 0; for (let j = 1; j < R.parts.length; j++) after += core.soupVolume(core.closedPart(R, j));
  assert.ok(Math.abs(after - before) < 1e-6 * before);
});

test("the robot's plates on a 100 mm bed each keep clear of the prime tower OrcaSlicer prints there", () => {
  // Where OrcaSlicer 2.5.2 and the 2.6 nightly print the tower on a 100 mm bed (G-code, sliced with --arrange 0), by
  // the filaments on that plate. A plate of one filament prints none.
  const TOWER = { 2: [17, 63.6, 37.5, 84.2], 3: [17, 61, 45.5, 89.1], 4: [13.8, 40.5, 52, 75.3], 5: [17, 35.5, 57, 75.6],
    6: [17, 30, 62, 76.1], 7: [17, 25.5, 66.1, 76.1], 8: [16, 22, 72.4, 77], 9: [17, 33, 73.9, 88.1], 10: [17, 28.3, 77, 90.1],
    11: [16.2, 26.5, 80, 87.6], 12: [17, 23, 83, 90.1] };
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "plates-")), file = path.join(out, "robot.3mf");
  execFileSync(process.execPath, ["cli/split.mjs", "examples/robot/robot.stl", "--session", "examples/robot/robot.split.json",
    "--fit-plate", "100", "--plates", file, "-q"], { cwd: new URL("..", import.meta.url) });
  const raw = core.parse3MF(fs.readFileSync(file), (t) => new DOMParser().parseFromString(t, "application/xml"));
  const cfg = unzipSync(fs.readFileSync(file))["Metadata/model_settings.config"], text = new TextDecoder().decode(cfg);
  const fil = Object.fromEntries([...text.matchAll(/<object id="(\d+)">\s*<metadata key="name"[^>]*>\s*<metadata key="extruder" value="(\d+)"/g)].map((m) => [m[1], +m[2]]));
  const plates = [...text.matchAll(/<plate>([\s\S]*?)<\/plate>/g)].map((m) => [...m[1].matchAll(/object_id" value="(\d+)"/g)].map((x) => x[1]));
  assert.equal(raw.source.meshes.length, 12);
  const bed = { ...X1_BED, w: 100, d: 100, exclude: [] };
  plates.forEach((ids, k) => {
    const [ox, oy] = core.plateOrigin(k, plates.length, bed), n = new Set(ids.map((id) => fil[id])).size;
    if (n < 2) return;
    assert.ok(TOWER[n], `plate ${k + 1} has ${n} filaments`);
    const [a, b, c, e] = TOWER[n];
    for (const m of raw.source.meshes.filter((m) => ids.includes(m.objectId))) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let t = 3 * m.triStart; t < 3 * (m.triStart + m.triCount); t++) {
        const v = raw.tri[t]; x0 = Math.min(x0, raw.pos[3*v] - ox); x1 = Math.max(x1, raw.pos[3*v] - ox);
        y0 = Math.min(y0, raw.pos[3*v+1] - oy); y1 = Math.max(y1, raw.pos[3*v+1] - oy);
      }
      assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 100 && y1 <= 100, `${m.name} is off plate ${k + 1}`);
      assert.ok(x1 <= a || x0 >= c || y1 <= b || y0 >= e, `${m.name} is in plate ${k + 1}'s prime tower`);
    }
  });
});
