// A part's joint: the cut it turns about when it moves like a real part (Rotate around joint, Heal, Fill, Anchor).
//
// Which cut: the one toward the heavy side of the model. Every cut of part pi leads to a neighbor; take part pi out
// and each neighbor sits in a side of the model (the parts still connected to it). The cut whose side holds the most
// material (closed volume) is the joint, the way you hold the heavy body and turn the light limb: a snowman's arm
// turns at the shoulder (body side), not at the hand on the broom (broom side). Cuts to parts listed in skip (what
// this part holds or reaches for) are never the joint. Parts in group (pi and what moves with it) count as one part.
// Ties (a side reached through two cuts) go to the bigger neighbor.
//
// Where and which way: from all the cuts to that neighbor, each weighed by its area. The pivot is their center. A
// hinge (a pin through lugs, or a fork on either side of a knuckle) meets the neighbor in cuts that face opposite
// ways along one line: it turns only about that line. Any other joint twists about the cuts' mean direction and
// swings about two axes square to it. A grip (a hand around a broom handle) looks like a hinge whose line runs along
// the part's long side: it is a free joint that twists about the handle.
import { meshOf, soupVolume, loopKey } from "./export.js";

const HINGE_ALONG = 0.25; // a hinge's cuts face along its line: a quarter of their area faces it within 25°
const ALONG = 0.9; // a cut faces along a line within 25°
const HINGE_BOTH = 0.2; // and both ways: at least 20% of that each way
const FORK = 0.5; // a fork's shorter cut is at least half as long as the longer, and each faces within 60° of the line
const ROUND = 0.05; // a cut is round when its points' distance from their center varies by under 5% of the radius
const ROUND_AREA = 0.05; // a round cut counts toward a pin when it holds 5% of the joint's cut area
const GRIP = 2; // a grip's line runs along a part at least twice as long as it is wide
const HUB = 0.5; // a part (a rocket body) whose heavy side weighs under half of it is the trunk: it carries nothing

export function partJoint(S, pi, skip = new Set(), group = new Set([pi])) {
  const pm = meshOf(S, (l) => group.has(l));
  if (!pm || !pm.loopList.length) return null;
  const P = S.pos, nV = S.nV, nP = S.parts.length;
  const owner = edgeOwner(S);
  const nbOf = (lp) => { const m = new Map(); for (const [a, b] of lp) { const n = owner.get(b * nV + a); if (n !== undefined && !group.has(n)) m.set(n, (m.get(n) || 0) + 1); } return [...m].sort((x, y) => y[1] - x[1])[0]?.[0] ?? -1; };
  const cuts = pm.loopList.map((lp) => {
    const n = lp.length, c = [0, 0, 0];
    for (const [a] of lp) for (let k = 0; k < 3; k++) c[k] += P[3*a+k] / n;
    const A = [0, 0, 0]; // area vector: half the sum of cap triangle normals (b, a, c), outward of the part through the cut
    for (const [a, b] of lp) {
      const u = [0, 1, 2].map((k) => P[3*a+k] - P[3*b+k]), w = [0, 1, 2].map((k) => c[k] - P[3*b+k]);
      A[0] += (u[1]*w[2] - u[2]*w[1]) / 2; A[1] += (u[2]*w[0] - u[0]*w[2]) / 2; A[2] += (u[0]*w[1] - u[1]*w[0]) / 2;
    }
    let len = 0; for (const [a, b] of lp) len += Math.hypot(P[3*a]-P[3*b], P[3*a+1]-P[3*b+1], P[3*a+2]-P[3*b+2]);
    return { lp, nb: nbOf(lp), c, A, area: Math.hypot(...A), len };
  });
  let ok = cuts.filter((c) => c.nb > 0 && !skip.has(c.nb)), hub = false;
  if (new Set(ok.map((c) => c.nb)).size > 1) {
    const adj = partGraph(owner, nV, nP);
    const vol = new Float64Array(nP);
    for (let j = 1; j < nP; j++) if (!group.has(j)) { const m = meshOf(S, (l) => l === j); vol[j] = m ? Math.abs(soupVolume(m.verts)) : 0; }
    const side = new Map(); // neighbor -> volume of the model on its side of the group
    for (const nb of new Set(ok.map((c) => c.nb))) {
      const seen = new Set([...group, nb]), q = [nb]; let v = 0;
      while (q.length) { const x = q.pop(); v += vol[x]; for (const y of adj[x]) if (!seen.has(y)) { seen.add(y); q.push(y); } }
      side.set(nb, v);
    }
    const top = Math.max(...side.values());
    ok = ok.filter((c) => side.get(c.nb) >= top * (1 - 1e-9));
    const big = Math.max(...ok.map((c) => vol[c.nb]));
    ok = ok.filter((c) => vol[c.nb] === big);
    hub = top < HUB * Math.abs(soupVolume(pm.verts));
  }
  const nb = (ok.length ? ok : cuts).reduce((a, c) => (c.area > a.area ? c : a)).nb;
  const at = cuts.filter((c) => c.nb === nb), area = at.reduce((s, c) => s + c.area, 0) || 1;
  const best = at.reduce((a, c) => (c.len > a.len ? c : a));
  const unit = (v) => { const l = Math.hypot(...v); return l > 1e-12 ? v.map((x) => x / l) : null; };
  const dot = (u, v) => u[0]*v[0] + u[1]*v[1] + u[2]*v[2];
  let J = [0, 1, 2].map((k) => at.reduce((s, c) => s + c.c[k] * (c.area || 1e-9), 0) / at.reduce((s, c) => s + (c.area || 1e-9), 0));
  // The line the cuts face along: the main axis of their area vectors (power iteration on sum of A A^T / |A|).
  let a = unit(at.reduce((s, c) => (c.area > s.area ? c : s)).A) || [0, 0, 1];
  for (let it = 0; it < 30; it++) {
    const m = [0, 0, 0];
    for (const c of at) if (c.area > 0) { const d = dot(c.A, a) / c.area; for (let k = 0; k < 3; k++) m[k] += c.A[k] * d; }
    a = unit(m) || a;
  }
  for (let it = 0; it < 5; it++) { // then fit the line to the cuts that face along it (within 25°), leaving out ragged ones
    const m = [0, 0, 0];
    for (const c of at) if (c.area > 0 && Math.abs(dot(c.A, a)) >= ALONG * c.area) { const d = dot(c.A, a) / c.area; for (let k = 0; k < 3; k++) m[k] += c.A[k] * d; }
    a = unit(m) || a;
  }
  let fwd = 0, back = 0;
  for (const c of at) { const d = dot(c.A, a); if (Math.abs(d) >= ALONG * c.area) { if (d > 0) fwd += d; else back -= d; } }
  let pin = at.length > 1 && fwd + back >= HINGE_ALONG * area && Math.min(fwd, back) >= HINGE_BOTH * (fwd + back);
  // A pin through a fork also shows as round cuts, or as the two biggest cuts facing opposite ways on either side
  // of the knuckle, when the cuts' areas are ragged: the line runs through their centers.
  const round = at.filter((c) => c.area >= ROUND_AREA * area && isRound(P, c)), two = at.slice().sort((x, y) => y.len - x.len).slice(0, 2);
  let line = round.length > 1 ? round : null;
  if (!line && !pin && two.length === 2 && two[1].len >= FORK * two[0].len) {
    const ax = unit(two[1].c.map((x, k) => x - two[0].c[k])), cos = (c) => (ax && c.area ? dot(c.A, ax) / c.area : 0);
    if (Math.abs(cos(two[0])) >= FORK && Math.abs(cos(two[1])) >= FORK && cos(two[0]) * cos(two[1]) < 0) line = two;
  }
  if (line) { pin = true; a = unit(line[line.length - 1].c.map((x, k) => x - line[0].c[k])) || a; for (let k = 0; k < 3; k++) J[k] = line.reduce((s, c) => s + c.c[k], 0) / line.length; }
  if (pin) { // a grip, not a hinge, when the line runs along the part's long side
    let lo = Infinity, hi = -Infinity, w = 0; const v = pm.verts;
    for (let o = 0; o < pm.nFaceVerts; o += 3) {
      const d = [v[o] - J[0], v[o+1] - J[1], v[o+2] - J[2]], t = dot(d, a);
      lo = Math.min(lo, t); hi = Math.max(hi, t); w = Math.max(w, Math.hypot(d[0] - t*a[0], d[1] - t*a[1], d[2] - t*a[2]));
    }
    if (hi - lo >= GRIP * w) pin = false;
  }
  const big = at.reduce((x, c) => (c.area > x.area ? c : x)); // a free joint twists about its biggest cut
  let n = pin ? a : unit(big.A);
  if (!n) { // flat or degenerate cut: from the part's center out through the cut
    const m = [0, 0, 0], v = pm.verts, nv = pm.nFaceVerts / 3;
    for (let o = 0; o < pm.nFaceVerts; o += 3) for (let k = 0; k < 3; k++) m[k] += v[o+k] / nv;
    n = unit(J.map((x, k) => x - m[k])) || [0, 0, 1];
  }
  return { J, n, axes: jointAxes(n, pin), len: best.len, loop: best.lp, key: loopKey(best.lp), neighbor: nb, pin, hub };
}

// The axes a part turns about on its joint, as unit vectors: [n] on a hinge pin; on a free joint (a shoulder, a neck)
// also the two swings: the model axis most square to n (models are built square to X, Y and Z, so a shoulder raises
// the arm about Y and a hat tips forward about X), and the axis square to both. The gizmo's rings sit on these.
function jointAxes(n, pin) {
  if (pin) return [n];
  let h = null, hl = -1;
  for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    const d = e[0]*n[0] + e[1]*n[1] + e[2]*n[2], p = e.map((x, k) => x - d * n[k]), l = Math.hypot(...p);
    if (l > hl + 1e-9) { h = p.map((x) => x / l); hl = l; }
  }
  const t = [h[1]*n[2] - h[2]*n[1], h[2]*n[0] - h[0]*n[2], h[0]*n[1] - h[1]*n[0]]; // h x n
  return [n, h, t];
}
function isRound(P, c) {
  const r = c.lp.map(([a]) => Math.hypot(P[3*a]-c.c[0], P[3*a+1]-c.c[1], P[3*a+2]-c.c[2])), rm = r.reduce((s, x) => s + x, 0) / r.length;
  return rm > 0 && Math.sqrt(r.reduce((s, x) => s + (x - rm) ** 2, 0) / r.length) < ROUND * rm;
}
function edgeOwner(S) { // directed edge a->b -> label of the face that has it
  const owner = new Map(), nV = S.nV;
  for (let f = 0; f < S.nF; f++) for (let e = 0; e < 3; e++) owner.set(S.tri[3*f+e] * nV + S.tri[3*f+(e+1)%3], S.labels[f]);
  return owner;
}
function partGraph(owner, nV, nP) { // parts that share a cut edge
  const adj = Array.from({ length: nP }, () => new Set());
  for (const [k, l] of owner) { const a = Math.floor(k / nV), b = k - a * nV, o = owner.get(b * nV + a); if (o !== undefined && o !== l && l > 0 && o > 0) adj[l].add(o); }
  return adj;
}

// What turns with part pi about its joint to neighbor nb, the way a real limb carries what hangs off it: every part
// that is cut off from the body side (nb and what connects to it without passing through pi or its group) once they
// are taken out.
// Returns a map part -> the part it hangs from, on the way back to pi (a hand hangs from the forearm, not the elbow).
export function limbOf(S, pi, nb, group = new Set([pi])) {
  const nP = S.parts.length, adj = partGraph(edgeOwner(S), S.nV, nP);
  if (!(nb > 0 && nb < nP)) return new Map();
  const body = new Set([...group, nb]), q = [nb];
  while (q.length) { const x = q.pop(); for (const y of adj[x]) if (!body.has(y)) { body.add(y); q.push(y); } }
  const up = new Map(), seen = new Set(group), fr = [...group];
  while (fr.length) { const x = fr.shift(); for (const y of [...adj[x]].sort((a, b) => a - b)) if (!seen.has(y) && !body.has(y)) { seen.add(y); up.set(y, x); fr.push(y); } }
  return up;
}
