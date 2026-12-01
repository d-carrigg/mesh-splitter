// Split to fit, plane cuts and plate packing (app/plates.js) on the example rocket, scaled past the bed.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as core from "../app/core.js";
import { planeCut, section, splitToFit, partFits, packPlates, placeSoup, layFlat, X1_BED, EDGE } from "../app/plates.js";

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
  assert.equal(plates.flat().length, pieces.length);
  for (const pl of plates) for (const o of pl) {
    const v = placeSoup(pieces[o.k].v, o.R, o.t);
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < v.length; k += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], v[k+c]); hi[c] = Math.max(hi[c], v[k+c]); }
    assert.ok(lo[0] >= EDGE - 1e-3 && lo[1] >= EDGE - 1e-3 && Math.abs(lo[2]) < 1e-3, `piece ${o.k} at ${lo}`);
    assert.ok(hi[0] <= X1_BED.w - EDGE + 1e-3 && hi[1] <= X1_BED.d - EDGE + 1e-3 && hi[2] <= X1_BED.h + 1e-3, `piece ${o.k} to ${hi}`);
  }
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

test("a cut that runs into a seam is refused, one clear of it isn't", () => {
  const S = load(1), b = S.G.bbox, mid = (b[2] + b[5]) / 2;
  planeCut(S, 1, { n: [0, 0, 1], d: mid });
  assert.ok(core.crossesSeam(S, 1, { n: [1, 0, 0], d: 0 })); // along the rocket: through the ring where the halves meet
  assert.ok(!core.crossesSeam(S, 1, { n: [0, 0, 1], d: mid - 10 })); // across it, below the ring
});

test("project settings repeat the one filament for every slot the pieces use", () => {
  const s = core.withFilaments({ filament_type: ["PLA"], nozzle_temperature: ["220"], layer_height: "0.2" }, ["filament_type", "nozzle_temperature"], 3, { 2: "#00FF00" });
  assert.deepEqual(s.filament_type, ["PLA", "PLA", "PLA"]);
  assert.deepEqual(s.filament_colour, ["#F2F2F2", "#00FF00", "#F2F2F2"]);
  assert.equal(s.layer_height, "0.2");
});
