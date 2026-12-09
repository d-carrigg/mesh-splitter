// A part's joint: the cut it turns about when it moves like a real part (Rotate around joint, Heal, Fill, Anchor).
//
// Which cut: the one toward the heavy side of the model. Every cut of part pi leads to a neighbor; take part pi out
// and each neighbor sits in a side of the model (the parts still connected to it). The cut whose side holds the most
// material (closed volume) is the joint, the way you hold the heavy body and turn the light limb: a snowman's arm
// turns at the shoulder (body side), not at the hand on the broom (broom side). Cuts to parts listed in skip (what
// this part holds or reaches for) are never the joint. Parts in group (pi and what moves with it) count as one part.
// Ties (a side reached through two cuts) go to the bigger neighbor. A trunk (heavier than any side, like a robot's
// torso) turns on the side it stands on (the legs, reaching lower than it); a trunk that stands on nothing (a rocket's
// body) is the root: hub is set, center is its middle, and it carries every part it holds.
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
const MIDDLE = 0.35; // a hand holds a handle away from its ends: at least 35% of its length from each
const WRAP = Math.PI / 3; // and wraps it: its cuts span at least 60° around the handle
const THIN = 0.35; // round a handle: its cuts lie close to the long axis, within 35% of the part's width
const HUB = 0.5; // a part whose heaviest side weighs under half of it is a trunk (a robot's torso, a rocket's body)
const GROUND = 0.5; // a trunk stands on the side that reaches at least 0.5 mm lower than it (the robot's legs)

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
    if (top < HUB * Math.abs(soupVolume(pm.verts))) { // the trunk: it turns on the side it stands on, if any
      const low = new Map(), zmin = (m) => { let z = Infinity; for (let o = 2; o < m.nFaceVerts; o += 3) z = Math.min(z, m.verts[o]); return z; };
      for (const nb of side.keys()) {
        const seen = new Set([...group, nb]), q = [nb]; let z = Infinity;
        while (q.length) { const x = q.pop(); const m = meshOf(S, (l) => l === x); if (m) z = Math.min(z, zmin(m)); for (const y of adj[x]) if (!seen.has(y)) { seen.add(y); q.push(y); } }
        low.set(nb, z);
      }
      const z0 = Math.min(...low.values());
      if (z0 < zmin(pm) - GROUND) { ok = ok.filter((c) => low.get(c.nb) <= z0 + GROUND); hub = false; } else hub = true;
    }
    if (!hub) {
      const t = Math.max(...ok.map((c) => side.get(c.nb)));
      ok = ok.filter((c) => side.get(c.nb) >= t * (1 - 1e-9));
      const big = Math.max(...ok.map((c) => vol[c.nb]));
      ok = ok.filter((c) => vol[c.nb] === big);
    }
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
  if (!line && !pin) { // or as two caps facing out along the line through their centers (pin heads on either side of a lug)
    const big = at.filter((c) => c.area >= ROUND_AREA * area);
    let bestPair = 0;
    for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) {
      const ax = unit(big[j].c.map((x, k) => x - big[i].c[k])); if (!ax) continue;
      const ci = dot(big[i].A, ax) / big[i].area, cj = dot(big[j].A, ax) / big[j].area, m = Math.min(big[i].area, big[j].area);
      if (Math.abs(ci) >= ALONG && Math.abs(cj) >= ALONG && ci * cj < 0 && m > bestPair) { bestPair = m; line = [big[i], big[j]]; }
    }
  }
  if (!line && !pin && two.length === 2 && two[1].len >= FORK * two[0].len) {
    const ax = unit(two[1].c.map((x, k) => x - two[0].c[k])), cos = (c) => (ax && c.area ? dot(c.A, ax) / c.area : 0);
    if (Math.abs(cos(two[0])) >= FORK && Math.abs(cos(two[1])) >= FORK && cos(two[0]) * cos(two[1]) < 0) line = two;
  }
  if (line) { pin = true; a = unit(line[line.length - 1].c.map((x, k) => x - line[0].c[k])) || a; for (let k = 0; k < 3; k++) J[k] = line.reduce((s, c) => s + c.c[k], 0) / line.length; }
  let grip = false;
  if (pin) { // a grip, not a hinge, when the line runs along the part's long side
    let lo = Infinity, hi = -Infinity, w = 0; const v = pm.verts;
    for (let o = 0; o < pm.nFaceVerts; o += 3) {
      const d = [v[o] - J[0], v[o+1] - J[1], v[o+2] - J[2]], t = dot(d, a);
      lo = Math.min(lo, t); hi = Math.max(hi, t); w = Math.max(w, Math.hypot(d[0] - t*a[0], d[1] - t*a[1], d[2] - t*a[2]));
    }
    if (hi - lo >= GRIP * w) { pin = false; grip = true; }
  }
  if (!grip) { // a hand around a handle: the cuts wrap the middle of a long part, so it twists about the part's long axis
    const u = mainAxis(pm), m = centroid(pm);
    if (u) {
      const v = pm.verts; let lo = Infinity, hi = -Infinity, w = 0;
      for (let o = 0; o < pm.nFaceVerts; o += 3) {
        const d = [v[o] - m[0], v[o+1] - m[1], v[o+2] - m[2]], t = dot(d, u);
        lo = Math.min(lo, t); hi = Math.max(hi, t); w = Math.max(w, Math.hypot(d[0] - t*u[0], d[1] - t*u[1], d[2] - t*u[2]));
      }
      const tJ = dot(J.map((x, k) => x - m[k]), u), ang = []; let r = 0;
      for (const c of at) for (const [i] of c.lp) {
        const d = [P[3*i] - m[0], P[3*i+1] - m[1], P[3*i+2] - m[2]], t = dot(d, u), q = d.map((x, k) => x - t * u[k]);
        const e1 = unit(u[0] < 0.9 && u[0] > -0.9 ? [0, -u[2], u[1]] : [-u[1], u[0], 0]), e2 = [u[1]*e1[2] - u[2]*e1[1], u[2]*e1[0] - u[0]*e1[2], u[0]*e1[1] - u[1]*e1[0]];
        ang.push(Math.atan2(dot(q, e2), dot(q, e1))); r = Math.max(r, Math.hypot(...q));
      }
      ang.sort((x, y) => x - y);
      let gap = ang.length ? 2 * Math.PI - (ang[ang.length - 1] - ang[0]) : 2 * Math.PI;
      for (let i = 1; i < ang.length; i++) gap = Math.max(gap, ang[i] - ang[i - 1]);
      if (hi - lo >= GRIP * w && Math.min(tJ - lo, hi - tJ) >= MIDDLE * (hi - lo) && 2 * Math.PI - gap >= WRAP && r <= THIN * w) { pin = false; grip = true; a = u; }
    }
  }
  const big = at.reduce((x, c) => (c.area > x.area ? c : x)); // a free joint twists about its biggest cut
  let n = pin || grip ? a : unit(big.A);
  if (!n) { // flat or degenerate cut: from the part's center out through the cut
    const m = [0, 0, 0], v = pm.verts, nv = pm.nFaceVerts / 3;
    for (let o = 0; o < pm.nFaceVerts; o += 3) for (let k = 0; k < 3; k++) m[k] += v[o+k] / nv;
    n = unit(J.map((x, k) => x - m[k])) || [0, 0, 1];
  }
  return { J, n, axes: jointAxes(n, pin), len: best.len, loop: best.lp, key: loopKey(best.lp), neighbor: nb, pin, hub, center: hub ? centroid(pm) : null };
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
function centroid(pm) {
  const m = [0, 0, 0], v = pm.verts, nv = pm.nFaceVerts / 3;
  for (let o = 0; o < pm.nFaceVerts; o += 3) for (let k = 0; k < 3; k++) m[k] += v[o+k] / nv;
  return m;
}
function mainAxis(pm) { // the part's long axis: main axis of its vertices' spread
  const m = centroid(pm), v = pm.verts, C = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let o = 0; o < pm.nFaceVerts; o += 3) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3*i+j] += (v[o+i] - m[i]) * (v[o+j] - m[j]);
  let a = [0.57735, 0.57735, 0.57735];
  for (let it = 0; it < 50; it++) {
    const b = [0, 1, 2].map((i) => C[3*i] * a[0] + C[3*i+1] * a[1] + C[3*i+2] * a[2]), l = Math.hypot(...b);
    if (l < 1e-12) return null; a = b.map((x) => x / l);
  }
  return a;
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
  const body = new Set(group), q = nb > 0 && nb < nP ? [nb] : []; // no nb: a trunk carries every part it holds
  for (const x of q) body.add(x);
  while (q.length) { const x = q.pop(); for (const y of adj[x]) if (!body.has(y)) { body.add(y); q.push(y); } }
  const up = new Map(), seen = new Set(group), fr = [...group];
  while (fr.length) { const x = fr.shift(); for (const y of [...adj[x]].sort((a, b) => a - b)) if (!seen.has(y) && !body.has(y)) { seen.add(y); up.set(y, x); fr.push(y); } }
  return up;
}
