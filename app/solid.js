// Closed solids cut by planes. A piece made by plane cuts is its part's whole solid (before any cut) clipped by the
// half-spaces of its cuts. Its cut faces are where the solid meets each plane, so a piece with cut faces all round
// (the middle of a 3 x 3 grid) or a ring cut both ways closes up, and the pieces add up to the whole.
// A half-space is { n: [x, y, z] (unit), d, s: 1 | -1 }: the points p with s * (n·p - d) >= 0.
import { weld, soupIndex } from "./mesh.js";

const EPS = 1e-4; // mm: a point this close to a plane is on it

// Clips closed triangle soup v (flat xyz) to half-space h and closes it over the plane. Returns a closed soup, or
// null when nothing is left or the cut faces can't be made (the solid wasn't closed where the plane meets it).
// opt.tubes: connectors in the cut face, [{ I, E, c }]: I its ring on the plane, E the ring at its far end (into the
// piece for a hole, out of it for a peg), c the middle of that end ([x, y, z] each). opt.face: an array that gets the
// cut face's outlines and holes, each [[x, y, z], ...].
export function clipSoup(v, h, opt = {}) {
  const w = weld(v, soupIndex(v)), P = Array.from(w.pos), T = w.tri, nV0 = P.length / 3;
  const { n, d, s } = h, sd = new Float64Array(nV0);
  for (let i = 0; i < nV0; i++) { const x = s * (n[0] * P[3*i] + n[1] * P[3*i+1] + n[2] * P[3*i+2] - d); sd[i] = Math.abs(x) < EPS ? 0 : x; }
  let any = false, all = true;
  for (let i = 0; i < nV0; i++) { if (sd[i] > 0) any = true; if (sd[i] < 0) all = false; }
  if (!any) return null;
  if (all) return Float32Array.from(v);
  const at = new Map(), sdx = Array.from(sd);
  const cutAt = (a, b) => {
    const k = a < b ? a * nV0 + b : b * nV0 + a; let m = at.get(k);
    if (m === undefined) {
      const t = sd[a] / (sd[a] - sd[b]); m = P.length / 3;
      P.push(P[3*a] + t * (P[3*b] - P[3*a]), P[3*a+1] + t * (P[3*b+1] - P[3*a+1]), P[3*a+2] + t * (P[3*b+2] - P[3*a+2]));
      sdx.push(0); at.set(k, m);
    }
    return m;
  };
  const tri = [], flat = [];
  for (let f = 0; f < T.length; f += 3) {
    let a = T[f], b = T[f+1], c = T[f+2];
    if (a === b || b === c || a === c) continue;
    let g = [Math.sign(sd[a]), Math.sign(sd[b]), Math.sign(sd[c])];
    if (!g[0] && !g[1] && !g[2]) { flat.push(a, b, c); continue; }
    if (g[0] >= 0 && g[1] >= 0 && g[2] >= 0) { tri.push(a, b, c); continue; }
    if (g[0] <= 0 && g[1] <= 0 && g[2] <= 0) continue;
    if (g.includes(0)) { // one corner on the plane, the others either side
      while (g[0] !== 0) { [a, b, c] = [b, c, a]; g = [g[1], g[2], g[0]]; }
      const m = cutAt(b, c);
      if (g[1] > 0) tri.push(a, b, m); else tri.push(a, m, c);
      continue;
    }
    while (g[0] !== g[1]) { [a, b, c] = [b, c, a]; g = [g[1], g[2], g[0]]; } // c alone on its side
    const p = cutAt(b, c), q = cutAt(c, a);
    if (g[2] > 0) tri.push(p, c, q); else tri.push(a, b, p, a, p, q);
  }
  // a face lying in the plane stays when it faces out of the piece (away from the kept side)
  for (let i = 0; i < flat.length; i += 3) {
    const [a, b, c] = [flat[i], flat[i+1], flat[i+2]];
    const ux = P[3*b] - P[3*a], uy = P[3*b+1] - P[3*a+1], uz = P[3*b+2] - P[3*a+2], vx = P[3*c] - P[3*a], vy = P[3*c+1] - P[3*a+1], vz = P[3*c+2] - P[3*a+2];
    if (s * (n[0] * (uy * vz - uz * vy) + n[1] * (uz * vx - ux * vz) + n[2] * (ux * vy - uy * vx)) < 0) tri.push(a, b, c);
  }
  // cut points a hair apart (a float32 corner and a fresh point beside it) become one, or the cut face can't be filled
  const one = new Map(), cell = new Map(), key = (x, y, z) => `${x},${y},${z}`;
  for (let i = 0; i < P.length / 3; i++) {
    if (sdx[i] !== 0) continue;
    const g = [0, 1, 2].map((c) => Math.floor(P[3*i+c] / EPS)); let r = i;
    for (let dx = -1; dx <= 1 && r === i; dx++) for (let dy = -1; dy <= 1 && r === i; dy++) for (let dz = -1; dz <= 1 && r === i; dz++)
      for (const j of cell.get(key(g[0] + dx, g[1] + dy, g[2] + dz)) || []) if (Math.hypot(P[3*i] - P[3*j], P[3*i+1] - P[3*j+1], P[3*i+2] - P[3*j+2]) < EPS) { r = j; break; }
    if (r !== i) one.set(i, r); else { const k = key(...g); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(i); }
  }
  if (one.size) {
    const kept = [];
    for (let f = 0; f < tri.length; f += 3) { const [a, b, c] = [0, 1, 2].map((e) => one.get(tri[f+e]) ?? tri[f+e]); if (a !== b && b !== c && a !== c) kept.push(a, b, c); }
    tri.length = 0; tri.push(...kept);
  }
  // the edges left open lie on the plane, and flat faces facing -s·n close them
  const cnt = new Map();
  for (let i = 0; i < tri.length; i += 3) for (let e = 0; e < 3; e++) { const k = `${tri[i+e]},${tri[i+(e+1)%3]}`; cnt.set(k, (cnt.get(k) || 0) + 1); }
  const open = [];
  for (const [k, c] of cnt) { const [a, b] = k.split(",").map(Number), r = cnt.get(`${b},${a}`) || 0; for (let j = r; j < c; j++) open.push([b, a]); }
  if (open.some(([a, b]) => Math.abs(sdx[a]) > 0 || Math.abs(sdx[b]) > 0)) return null;
  const N = s < 0 ? n : n.map((x) => -x), [u, w2] = basis(N), tubes = [], extra = [];
  for (const { I, E, c } of opt.tubes || []) {
    let A = 0; for (let k = 0; k < I.length; k++) { const p = I[k], q = I[(k+1) % I.length]; A += dot(u, p) * dot(w2, q) - dot(u, q) * dot(w2, p); }
    const [Ii, Ei] = A > 0 ? [I, E] : [[...I].reverse(), [...E].reverse()], at = (pts) => pts.map((p) => { P.push(...p); return P.length / 3 - 1; });
    const ii = at(Ii), ee = at(Ei), cc = at([c])[0];
    extra.push([...ii].reverse()); tubes.push([ii, ee, cc]);
  }
  const cap = capPlane(P, open, N, extra, opt.face);
  if (!cap) return null;
  for (const [I, E, c] of tubes) for (let k = 0; k < I.length; k++) {
    const k1 = (k + 1) % I.length;
    cap.push([I[k], I[k1], E[k1]], [I[k], E[k1], E[k]], [c, E[k], E[k1]]);
  }
  const res = new Float32Array(tri.length * 3 + cap.length * 9); let o = 0;
  for (const i of tri) { res[o++] = P[3*i]; res[o++] = P[3*i+1]; res[o++] = P[3*i+2]; }
  for (const [a, b, c] of cap) for (const i of [a, b, c]) { res[o++] = P[3*i]; res[o++] = P[3*i+1]; res[o++] = P[3*i+2]; }
  // a cut point a hair from a corner welds onto it, so drop the triangles that leaves with no area (their edges pair up)
  const r = weld(res, soupIndex(res)), keep = [];
  for (let f = 0; f < r.tri.length; f += 3) { const [a, b, c] = [r.tri[f], r.tri[f+1], r.tri[f+2]]; if (a !== b && b !== c && a !== c) keep.push(f); }
  if (keep.length === r.tri.length / 3) return res;
  const fin = new Float32Array(keep.length * 9);
  keep.forEach((f, t) => { for (let c = 0; c < 3; c++) fin.set(res.subarray(9 * (f / 3) + 3 * c, 9 * (f / 3) + 3 * c + 3), 9 * t + 3 * c); });
  return fin;
}

const dot = (a, p) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2];
function basis(N) { // u, v with u x v = N
  const h = Math.abs(N[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let u = [h[1] * N[2] - h[2] * N[1], h[2] * N[0] - h[0] * N[2], h[0] * N[1] - h[1] * N[0]]; const ul = Math.hypot(...u); u = u.map((x) => x / ul);
  return [u, [N[1] * u[2] - N[2] * u[1], N[2] * u[0] - N[0] * u[2], N[0] * u[1] - N[1] * u[0]]];
}

// Flat faces filling the closed edge loops edges ([a, b] into P, all in one plane), facing N: outlines and the holes
// in them (a ring cut across). extra: more holes, as loops of indexes into P (clockwise seen from N). face: an array
// that gets each loop's points. Index triples into P, or null when the edges don't make closed loops.
export function capPlane(P, edges, N, extra = [], face = null) {
  if (!edges.length) return [];
  const next = new Map();
  for (const [a, b] of edges) { if (!next.has(a)) next.set(a, []); next.get(a).push(b); }
  const loops = [];
  for (const [start] of next) {
    while (next.get(start)?.length) {
      const lp = [start], pos = new Map([[start, 0]]); let a = start, guard = 0;
      for (;;) {
        const l = next.get(a); if (!l?.length) return null;
        a = l.pop(); if (a === start) break;
        // a corner the cut face touches twice (a frame cut through its inside corner): split off the loop it closed
        if (pos.has(a)) { const j = pos.get(a), sub = lp.splice(j + 1); for (const x of sub) pos.delete(x); sub.unshift(a); if (sub.length >= 3) loops.push(sub); }
        else { pos.set(a, lp.length); lp.push(a); }
        if (guard++ > edges.length) return null;
      }
      if (lp.length >= 3) loops.push(lp);
    }
  }
  const [u, v] = basis(N);
  if (face) for (const lp of loops) face.push(lp.map((i) => [P[3*i], P[3*i+1], P[3*i+2]]));
  loops.push(...extra);
  const X = (i) => u[0] * P[3*i] + u[1] * P[3*i+1] + u[2] * P[3*i+2], Y = (i) => v[0] * P[3*i] + v[1] * P[3*i+1] + v[2] * P[3*i+2];
  const area = (lp) => { let a = 0; for (let k = 0; k < lp.length; k++) { const p = lp[k], q = lp[(k+1) % lp.length]; a += X(p) * Y(q) - X(q) * Y(p); } return a / 2; };
  const inside = (x, y, lp) => { let c = false; for (let k = 0, j = lp.length - 1; k < lp.length; j = k++) { const yi = Y(lp[k]), yj = Y(lp[j]); if ((yi > y) !== (yj > y) && x < ((X(lp[j]) - X(lp[k])) * (y - yi)) / (yj - yi) + X(lp[k])) c = !c; } return c; };
  const outer = [], holes = [];
  const out = [];
  for (const lp of loops) {
    const a = area(lp);
    // a loop with next to no area (where a thin wall just touches the plane): flat triangles keep its edges paired
    if (Math.abs(a) < 1e-6) { for (let k = 1; k + 1 < lp.length; k++) out.push([lp[0], lp[k], lp[k+1]]); continue; }
    (a > 0 ? outer : holes).push({ lp, a: Math.abs(a) });
  }
  outer.sort((p, q) => p.a - q.a);
  const groups = outer.map((o) => ({ lp: o.lp, holes: [] }));
  for (const hl of holes) {
    const p = hl.lp[0], g = groups.find((o) => inside(X(p), Y(p), o.lp));
    if (!g) return null;
    g.holes.push(hl.lp);
  }
  for (const g of groups) {
    const poly = bridge(g.lp, g.holes, X, Y); if (!poly) return null;
    if (!earClip(poly, X, Y, out)) return null;
  }
  return out;
}

// One outline with its holes joined in by a cut from each hole's rightmost point to a point of the outline it can see.
function bridge(outer, holes, X, Y) {
  let poly = outer.slice();
  const hs = holes.map((h) => { let m = 0; for (let k = 1; k < h.length; k++) if (X(h[k]) > X(h[m])) m = k; return { h, m }; }).sort((a, b) => X(b.h[b.m]) - X(a.h[a.m]));
  const cross = (a, b, c, d) => { // segments a-b and c-d cross (not at shared ends)
    const o = (p, q, r) => (X(q) - X(p)) * (Y(r) - Y(p)) - (Y(q) - Y(p)) * (X(r) - X(p));
    if (a === c || a === d || b === c || b === d) return false;
    return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  };
  const allEdges = () => { const e = []; for (const L of [poly, ...hs.map((x) => x.h)]) for (let k = 0; k < L.length; k++) e.push([L[k], L[(k+1) % L.length]]); return e; };
  for (const { h, m } of hs) {
    const p = h[m], E = allEdges();
    const cand = poly.map((q, k) => ({ q, k, d: Math.hypot(X(q) - X(p), Y(q) - Y(p)) })).sort((a, b) => a.d - b.d);
    // a cut that grazes another point (one in line with it, as holes in a row are) would pinch the outline there
    const pts = [...poly, ...hs.flatMap((x) => x.h)];
    const grazes = (q) => { const dx = X(q) - X(p), dy = Y(q) - Y(p), l2 = dx * dx + dy * dy || 1;
      return pts.some((r) => { if (r === p || r === q || (X(r) === X(q) && Y(r) === Y(q))) return false; const t = ((X(r) - X(p)) * dx + (Y(r) - Y(p)) * dy) / l2; if (t <= 0 || t >= 1) return false; const ex = X(p) + t * dx - X(r), ey = Y(p) + t * dy - Y(r); return ex * ex + ey * ey < 1e-10 * l2; }); };
    const pick = cand.find(({ q }) => !E.some(([a, b]) => cross(p, q, a, b)) && !grazes(q));
    if (!pick) return null;
    const ring = [...h.slice(m), ...h.slice(0, m), p];
    poly = [...poly.slice(0, pick.k + 1), ...ring, ...poly.slice(pick.k)];
  }
  return poly;
}

// Ear clipping of polygon idx (CCW in X, Y; a bridged one repeats points). Pushes index triples; false when stuck.
function earClip(idx, X, Y, out) {
  idx = idx.slice();
  const cr = (a, b, c) => (X(b) - X(a)) * (Y(c) - Y(a)) - (Y(b) - Y(a)) * (X(c) - X(a));
  let size = 0; for (const i of idx) size = Math.max(size, Math.abs(X(i) - X(idx[0])), Math.abs(Y(i) - Y(idx[0])));
  const eps = 1e-12 * size * size;
  const same = (p, q) => p === q || (X(p) === X(q) && Y(p) === Y(q));
  const inTri = (a, b, c, p) => !same(p, a) && !same(p, b) && !same(p, c) && cr(a, b, p) >= -eps && cr(b, c, p) >= -eps && cr(c, a, p) >= -eps;
  while (idx.length > 3) {
    let cut = false;
    for (let q = 0; q < idx.length; q++) {
      const a = idx[(q + idx.length - 1) % idx.length], b = idx[q], c = idx[(q + 1) % idx.length];
      if (cr(a, b, c) <= eps || idx.some((p) => inTri(a, b, c, p))) continue;
      out.push([a, b, c]); idx.splice(q, 1); cut = true; break;
    }
    // with no ear left but points in line, a flat triangle over one keeps the faces joined edge to edge
    if (!cut) for (let q = 0; q < idx.length; q++) {
      const a = idx[(q + idx.length - 1) % idx.length], b = idx[q], c = idx[(q + 1) % idx.length];
      if (Math.abs(cr(a, b, c)) > eps) continue;
      if (!same(a, c)) out.push([a, b, c]);
      idx.splice(q, 1); cut = true; break;
    }
    if (!cut) return false;
  }
  if (idx.length === 3) { if (cr(idx[0], idx[1], idx[2]) < -eps) return false; out.push([idx[0], idx[1], idx[2]]); }
  return true;
}
