// A part's joint: the cut it turns about when it moves like a real part (Rotate around joint, Heal, Fill, Anchor).
//
// Which cut: the one toward the heavy side of the model. Every cut of part pi leads to a neighbor; take part pi out
// and each neighbor sits in a side of the model (the parts still connected to it). The cut whose side holds the most
// material (closed volume) is the joint, the way you hold the heavy body and turn the light limb: a snowman's arm
// turns at the shoulder (body side), not at the hand on the broom (broom side). Cuts to parts listed in skip (what
// this part carries, holds or reaches for) are never the joint. Ties (a side reached through two cuts) go to the
// bigger neighbor, then the longer cut.
//
// Where: the centroid of the joint cut. A hinge pin shows up as round cuts (a pin through a fork leaves a circle on
// each side): when the part meets that neighbor in round cuts, the pivot is the middle of their centers and the
// axis runs through them, as in CAD.
import { meshOf, soupVolume, loopKey } from "./export.js";

const FORK = 0.5; // a fork's smaller cut is at least half as long as the bigger, and each faces out within 60° of the line
const ROUND = 0.05; // a cut is round when its points' distance from their center varies by under 5% of the radius

export function partJoint(S, pi, skip = new Set()) {
  const pm = meshOf(S, (l) => l === pi);
  if (!pm || !pm.loopList.length) return null;
  const P = S.pos, nV = S.nV, nP = S.parts.length;
  const owner = edgeOwner(S);
  const nbOf = (lp) => { const m = new Map(); for (const [a, b] of lp) { const n = owner.get(b * nV + a); if (n !== undefined) m.set(n, (m.get(n) || 0) + 1); } return [...m].sort((x, y) => y[1] - x[1])[0]?.[0] ?? -1; };
  const cuts = pm.loopList.map((lp) => {
    let len = 0; for (const [a, b] of lp) len += Math.hypot(P[3*a]-P[3*b], P[3*a+1]-P[3*b+1], P[3*a+2]-P[3*b+2]);
    return { lp, nb: nbOf(lp), len };
  });
  let ok = cuts.filter((c) => c.nb > 0 && c.nb !== pi && !skip.has(c.nb));
  if (ok.length > 1 && new Set(ok.map((c) => c.nb)).size > 1) {
    const adj = partGraph(owner, nV, nP);
    const vol = new Float64Array(nP);
    for (let j = 1; j < nP; j++) { const m = meshOf(S, (l) => l === j); vol[j] = m ? Math.abs(soupVolume(m.verts)) : 0; }
    const side = new Map(); // neighbor -> volume of the model on its side of part pi
    for (const nb of new Set(ok.map((c) => c.nb))) {
      const seen = new Set([pi, nb]), q = [nb]; let v = 0;
      while (q.length) { const x = q.pop(); v += vol[x]; for (const y of adj[x]) if (!seen.has(y)) { seen.add(y); q.push(y); } }
      side.set(nb, v);
    }
    const top = Math.max(...side.values());
    ok = ok.filter((c) => side.get(c.nb) >= top * (1 - 1e-9));
    const big = Math.max(...ok.map((c) => vol[c.nb]));
    ok = ok.filter((c) => vol[c.nb] === big);
  }
  const best = (ok.length ? ok : cuts).reduce((a, c) => (c.len > a.len ? c : a));
  const at = cuts.filter((c) => c.nb === best.nb && c.nb > 0);
  const stats = (lp) => {
    const n = lp.length, c = [0, 0, 0];
    for (const [a] of lp) for (let k = 0; k < 3; k++) c[k] += P[3*a+k] / n;
    const r = lp.map(([a]) => Math.hypot(P[3*a]-c[0], P[3*a+1]-c[1], P[3*a+2]-c[2])), rm = r.reduce((s, x) => s + x, 0) / n;
    const sd = Math.sqrt(r.reduce((s, x) => s + (x - rm) ** 2, 0) / n);
    const nrm = [0, 0, 0]; // sum of cap triangle normals (b, a, c): outward of the part through the cut
    for (const [a, b] of lp) {
      const u = [0, 1, 2].map((k) => P[3*a+k] - P[3*b+k]), w = [0, 1, 2].map((k) => c[k] - P[3*b+k]);
      nrm[0] += u[1]*w[2] - u[2]*w[1]; nrm[1] += u[2]*w[0] - u[0]*w[2]; nrm[2] += u[0]*w[1] - u[1]*w[0];
    }
    return { c, round: rm > 0 && sd < ROUND * rm, nrm };
  };
  const unit = (v) => { const l = Math.hypot(...v); return l > 1e-12 ? v.map((x) => x / l) : null; };
  const bs = stats(best.lp);
  let J = bs.c, n = unit(bs.nrm);
  let pins = at.map((c) => stats(c.lp)).filter((s) => s.round);
  if (pins.length < 2) { // a fork: two cuts of about the same size, facing opposite ways on either side of the
    // neighbor, turn only about the line through their centers, like a pin, even when the split leaves them ragged
    const two = at.slice().sort((x, y) => y.len - x.len).slice(0, 2);
    if (two.length === 2 && two[1].len >= FORK * two[0].len) {
      const [a, b] = two.map((c) => stats(c.lp)), ax = unit(b.c.map((x, k) => x - a.c[k])), cos = (s) => { const u = unit(s.nrm); return u && ax ? u[0]*ax[0] + u[1]*ax[1] + u[2]*ax[2] : 0; };
      if (Math.abs(cos(a)) >= FORK && Math.abs(cos(b)) >= FORK && cos(a) * cos(b) < 0) pins = [a, b];
    }
  }
  if (pins.length) { // hinge pin: pivot in the middle of the round cuts, axis through their centers
    J = [0, 1, 2].map((k) => pins.reduce((s, p) => s + p.c[k], 0) / pins.length);
    const ax = pins.length > 1 ? unit(pins[pins.length - 1].c.map((x, k) => x - pins[0].c[k])) : unit(pins[0].nrm);
    if (ax) n = ax;
  }
  if (!n) { // flat or degenerate cut: from the part's center out through the cut
    const m = [0, 0, 0], v = pm.verts, nv = pm.nFaceVerts / 3;
    for (let o = 0; o < pm.nFaceVerts; o += 3) for (let k = 0; k < 3; k++) m[k] += v[o+k] / nv;
    n = unit(J.map((x, k) => x - m[k])) || [0, 0, 1];
  }
  return { J, n, axes: jointAxes(n, pins.length > 1), len: best.len, loop: best.lp, key: loopKey(best.lp), neighbor: best.nb, pin: pins.length > 1 };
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
// that is cut off from the body side (nb and what connects to it without passing through pi) once pi is taken out.
// Returns a map part -> the part it hangs from, on the way back to pi (a hand hangs from the forearm, not the elbow).
export function limbOf(S, pi, nb) {
  const nP = S.parts.length, adj = partGraph(edgeOwner(S), S.nV, nP);
  if (!(nb > 0 && nb < nP)) return new Map();
  const body = new Set([pi, nb]), q = [nb];
  while (q.length) { const x = q.pop(); for (const y of adj[x]) if (!body.has(y)) { body.add(y); q.push(y); } }
  const up = new Map(), seen = new Set([pi]), fr = [pi];
  while (fr.length) { const x = fr.shift(); for (const y of [...adj[x]].sort((a, b) => a - b)) if (!seen.has(y) && !body.has(y)) { seen.add(y); up.set(y, x); fr.push(y); } }
  return up;
}
