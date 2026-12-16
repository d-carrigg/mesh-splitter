// Printing on plates: plane cuts, Split to fit (cut the parts too big for the bed), laying pieces flat and packing
// them onto plates. No DOM or three.js, so the app and the command line give the same result.
//
// A plane is { n: [x, y, z] (unit), d } for the points p with n·p = d. Its "+" side is n·p > d.
// A bed is { w, d, h, exclude: [[x0, y0, x1, y1]] } in mm (an X1: 256 x 256 x 250, its purge corner left out).
import { buildGraph } from "./graph.js";
import { newPart } from "./parts.js";
import { closedPart, soupVolume, solidPiece } from "./export.js";
import { weld, soupIndex } from "./mesh.js";

export const X1_BED = { w: 256, d: 256, h: 250, exclude: [[0, 0, 18, 28]] };
export const EDGE = 5; // mm kept clear at the bed's edges (brim, skirt)
export const GAP = 6; // mm between pieces on a plate
// The prime tower's area in a project with k filaments. OrcaSlicer 2.5.2 puts a square tower in the bed's back left
// corner, 25 mm from the back, on every plate once the project has two filaments. Its side grows with the filaments:
// 20 mm at 2 and 69 mm at 12. Sizing it for the whole project's filaments, not one plate's, keeps every plate clear when
// OrcaSlicer slices them all at once: a size per plate made the excavator's first plate conflict with its tower.
const towerOf = (bed, k) => { const side = 30 + 3.5 * Math.max(2, k); return [10, bed.d - side - 25, 20 + side, bed.d]; };
// The bed with the prime tower's corner kept out, for a project with k filaments: Split to fit cuts pieces to fit
// beside it. The bed itself when k is 1, or when the tower leaves no room (a 64 mm bed): then packPlates says so.
export function towerBed(bed, k) {
  if (k < 2) return bed;
  const b = { ...bed, exclude: [...(bed.exclude || []), towerOf(bed, k)] };
  return fitsIn({ w: 20, d: 20, h: 1 }, b) ? b : bed;
}
const EPS = 1e-4; // mm: a vertex this close to a cut plane is on it, or more far out, where float32 steps are bigger
export const eps = (P) => { let m = 0; for (let k = 0; k < P.length; k++) m = Math.max(m, Math.abs(P[k])); return Math.max(EPS, m * 4.8e-7); };

const dot = (n, P, v) => n[0] * P[3*v] + n[1] * P[3*v+1] + n[2] * P[3*v+2];

// ---------------------------------------------------------------- plane cut
// Cuts part i of split S along plane pl: every triangle the plane crosses is split along it (in every part, so the
// mesh stays closed with no T-junctions), and the part's faces on the + side go to a new part. The surface is
// unchanged: only vertices on the plane are added. Returns the new part's index, -1 when nothing of part i lies
// on one of the sides, or -2 when a piece's side can't be made. S.pos, S.tri, S.G, S.labels and the parts' seed
// faces are replaced.
export function planeCut(S, i, pl, opts = {}) {
  const { n, d } = pl, P = S.pos, T = S.tri, nV = S.nV, nF = S.nF;
  const sd = new Float64Array(nV), E = eps(P);
  for (let v = 0; v < nV; v++) { const s = dot(n, P, v) - d; sd[v] = Math.abs(s) < E ? 0 : s; }
  let plus = 0, minus = 0;
  if (S.parts[i]?.solid) { // a piece's solid, not its faces: a piece inside the model has none on one side or either
    const hs = S.parts[i].solid.hs, has = (s) => { const v = solidPiece(S, i, opts.cache, { hs: [...hs, { n, d, s }] }); return v && soupVolume(v) > 1e-3 ? 1 : 0; };
    plus = has(1); minus = has(-1);
    // the plane runs through the piece but a side can't be made (its solid folds over where a curved seam is capped)
    if (!plus || !minus) { const p = partPoints(S, i, null); let lo = false, hi = false; for (let k = 0; k < p.length; k += 3) { const x = n[0] * p[k] + n[1] * p[k+1] + n[2] * p[k+2] - d; if (x < -E) lo = true; else if (x > E) hi = true; } if (lo && hi) return -2; }
  } else for (let f = 0; f < nF; f++) if (S.labels[f] === i) for (let c = 0; c < 3; c++) { const s = sd[T[3*f+c]]; if (s > 0) plus = 1; else if (s < 0) minus = 1; }
  if (!plus || !minus) return -1;
  const pos = Array.from(P), tri = [], lab = [], par = [], side = [], at = new Map();
  const cutAt = (a, b) => { // the vertex where edge a-b meets the plane
    const k = a < b ? a * nV + b : b * nV + a; let v = at.get(k);
    if (v === undefined) {
      const t = sd[a] / (sd[a] - sd[b]); v = pos.length / 3;
      pos.push(P[3*a] + t * (P[3*b] - P[3*a]), P[3*a+1] + t * (P[3*b+1] - P[3*a+1]), P[3*a+2] + t * (P[3*b+2] - P[3*a+2]));
      at.set(k, v);
    }
    return v;
  };
  const sgn = (v) => (sd[v] > 0 ? 1 : sd[v] < 0 ? -1 : 0);
  const put = (a, b, c, f, s) => { tri.push(a, b, c); lab.push(S.labels[f]); par.push(f); side.push(s); };
  for (let f = 0; f < nF; f++) {
    let a = T[3*f], b = T[3*f+1], c = T[3*f+2];
    const sa = sgn(a), sb = sgn(b), sc = sgn(c);
    if (!((sa > 0 || sb > 0 || sc > 0) && (sa < 0 || sb < 0 || sc < 0))) { put(a, b, c, f, sa + sb + sc > 0 ? 1 : -1); continue; }
    let s = [sa, sb, sc];
    if (s.includes(0)) { // one corner on the plane, the other two either side: two triangles
      while (s[0] !== 0) { [a, b, c] = [b, c, a]; s = [s[1], s[2], s[0]]; }
      const m = cutAt(b, c);
      put(a, b, m, f, s[1]); put(a, m, c, f, s[2]);
      continue;
    }
    // c is the corner alone on its side
    while (s[0] !== s[1]) { [a, b, c] = [b, c, a]; s = [s[1], s[2], s[0]]; }
    const p = cutAt(b, c), q = cutAt(c, a);
    put(p, c, q, f, s[2]); put(a, b, p, f, s[0]); put(a, p, q, f, s[0]);
  }
  const k = S.parts.length;
  const src = S.parts[i];
  // both pieces are the part's whole solid cut by their planes (solidPiece): the family it came from and its sides
  const fam = src.solid?.fam ?? 1 + Math.max(0, ...S.parts.map((p) => p.solid?.fam || 0)), hs = src.solid?.hs || [];
  src.solid = { fam, hs: [...hs, { n: [...n], d, s: -1 }] };
  S.parts.push(newPart(S, { name: opts.name || `${src.name} 2`, filament: src.filament, solid: { fam, hs: [...hs, { n: [...n], d, s: 1 }] }, ...(src.xf ? { xf: JSON.parse(JSON.stringify(src.xf)) } : {}) }));
  for (let t = 0; t < lab.length; t++) if (lab[t] === i && side[t] > 0) lab[t] = k;
  const first = new Int32Array(nF).fill(-1);
  par.forEach((f, t) => { if (first[f] < 0) first[f] = t; });
  for (const p of S.parts) p.seeds = (p.seeds || []).map((f) => first[f]).filter((f) => f >= 0);
  src.seeds = src.seeds.filter((f) => lab[f] === i);
  S.labels = Int32Array.from(lab);
  S.pos = new Float32Array(pos); S.tri = Uint32Array.from(tri); S.nV = S.pos.length / 3; S.nF = S.tri.length / 3;
  S.G = buildGraph(S.pos, S.tri);
  return k;
}

// planeCut, kept only when it makes solid pieces: part i's two pieces close up and, with the parts that touch it, add
// up to the same volume as before. A cut whose cut faces can't be made right (across a seam that isn't quite flat, a
// ring or a frame cut both ways, a piece with cut faces all round) is undone, and -2 returned. Else as planeCut.
export const MIN_CUT = 1; // mm: the thinnest piece the Cut tool makes (5 layers)
export function checkedCut(S, i, pl, opts = {}) {
  { // a piece thinner than MIN_CUT is a sliver, not something to print: -3
    const p = partPoints(S, i, null); let a = Infinity, b = -Infinity;
    for (let k = 0; k < p.length; k += 3) { const x = pl.n[0] * p[k] + pl.n[1] * p[k+1] + pl.n[2] * p[k+2] - pl.d; a = Math.min(a, x); b = Math.max(b, x); }
    if (p.length && a < 0 && b > 0 && Math.min(-a, b) < MIN_CUT) return -3;
  }
  const near = new Set(), nV = S.nV, lab = new Map();
  for (let f = 0; f < S.nF; f++) for (let c = 0; c < 3; c++) lab.set(S.tri[3*f+c] * nV + S.tri[3*f+(c+1)%3], S.labels[f]);
  for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) for (let c = 0; c < 3; c++) { const o = lab.get(S.tri[3*f+(c+1)%3] * nV + S.tri[3*f+c]); if (o > 0 && o !== i) near.add(o); }
  // each piece's solid, worked out once for the mesh before the cut and once after (memo is reset by the cut)
  let memo = new Map(), cache = new Map();
  const solid = (j) => { if (!memo.has(j)) memo.set(j, closedPart(S, j, cache)); return memo.get(j); };
  const vol = (ids) => ids.reduce((t, j) => { const v = solid(j); return t + (v ? soupVolume(v) : 0); }, 0);
  const save = { pos: S.pos, tri: S.tri, labels: S.labels, G: S.G, nV: S.nV, nF: S.nF, parts: JSON.parse(JSON.stringify(S.parts)) };
  const v0 = vol([i, ...near]);
  const whole = (j) => {
    const v = solid(j); if (!v || soupVolume(v) <= 0) return false;
    const w = weld(v, soupIndex(v)), e = new Map();
    for (let f = 0; f < w.tri.length; f += 3) for (let c = 0; c < 3; c++) { const a = w.tri[f+c], b = w.tri[f+(c+1)%3]; if (a !== b) { const key = a * 1e7 + b; e.set(key, (e.get(key) || 0) + 1); } }
    for (const [key, n] of e) { const a = Math.floor(key / 1e7), b = key - a * 1e7; if ((e.get(b * 1e7 + a) || 0) !== n || n > 1) return false; }
    return true;
  };
  // the plane splits the triangles it crosses in every part, so the pieces that were closed must stay closed
  const crossed = new Set(near), e = eps(S.pos);
  for (let f = 0; f < S.nF; f++) {
    let lo = false, hi = false;
    for (let c = 0; c < 3; c++) { const x = dot(pl.n, S.pos, S.tri[3*f+c]) - pl.d; if (x < -e) lo = true; else if (x > e) hi = true; }
    if (lo && hi && S.labels[f] !== i) crossed.add(S.labels[f]);
  }
  const keep = [...crossed].filter((j) => j > 0 && S.parts[j]?.solid && whole(j));
  let k;
  try {
    k = planeCut(S, i, pl, { ...opts, cache }); if (k < 0) return k;
    memo = new Map(); cache = new Map();
    const v1 = vol([i, k, ...near]);
    if (Math.abs(v1 - v0) <= Math.max(1, 1e-4 * Math.abs(v0)) && [i, k, ...keep].every(whole)) return k;
  } catch (err) { Object.assign(S, save); throw err; } // never leave the model half cut
  Object.assign(S, save);
  return -2;
}

// Gives part ids[0] the solid of parts ids joined into one, before their faces are relabeled. Two pieces of one solid
// join into the region inside each cut of one that the other also lies inside, when that region holds exactly the two
// of them and no other piece. Returns false when the parts can't make one closed piece that way: pieces that only touch
// at an edge or make an L, pieces of two cut parts, or a part that isn't a piece and reaches past the pieces' cuts.
// Parts that aren't pieces always join each other.
export function mergeSolids(S, ids) {
  const pc = ids.filter((j) => S.parts[j]?.solid), plain = ids.filter((j) => !S.parts[j]?.solid), sol = pc.map((j) => S.parts[j].solid);
  if (!pc.length) return true;
  if (!sol.every((q) => q.fam === sol[0].fam)) return false;
  const fam = sol[0].fam, others = S.parts.map((_, j) => j).filter((j) => j > 0 && !ids.includes(j) && S.parts[j]?.solid?.fam === fam);
  const cache = new Map(), vol = (hs) => { const v = solidPiece(S, pc[0], cache, { hs }); return v ? soupVolume(v) : 0; };
  const same = (g, h) => g.s === h.s && Math.abs(g.d - h.d) < 1e-6 && g.n.every((x, c) => Math.abs(x - h.n[c]) < 1e-9);
  const none = (hs, of) => vol(hs) <= Math.max(0.5, 1e-5 * of); // no material where hs all hold
  const within = (A, h) => none([...A.hs, { ...h, s: -h.s }], A.v); // A lies on h's kept side
  let L = sol.map((q) => ({ hs: q.hs, v: vol(q.hs) }));
  const fits = (hs, want) => Math.abs(vol(hs) - want) <= Math.max(1, 1e-5 * want) && !others.some((j) => { const o = S.parts[j].solid.hs; return !none([...o, ...hs], vol(o)); });
  if (L.length > 2) { // all at once (a 3 x 3 grid merged in an order whose pairs make no rectangle)
    const hs = []; for (const A of L) for (const h of A.hs) if (!hs.some((g) => same(g, h)) && L.every((B) => B === A || within(B, h))) hs.push(h);
    if (fits(hs, L.reduce((t, A) => t + A.v, 0))) L = [{ hs, v: 0 }];
  }
  for (let joined = true; joined && L.length > 1;) {
    joined = false;
    for (let a = 0; a < L.length && !joined; a++) for (let b = a + 1; b < L.length && !joined; b++) {
      const A = L[a], B = L[b], hs = [...A.hs.filter((h) => within(B, h))];
      for (const h of B.hs) if (within(A, h) && !hs.some((g) => same(g, h))) hs.push(h);
      if (!fits(hs, A.v + B.v)) continue;
      L = [...L.filter((_, j) => j !== a && j !== b), { hs, v: A.v + B.v }]; joined = true;
    }
  }
  if (L.length > 1) return false;
  // a part that isn't a piece (one painted beside it) joins when it lies inside the piece's cuts: its faces then go
  // into the cut part's solid, in this piece only
  const E = 10 * eps(S.pos);
  for (const j of plain) {
    const v = closedPart(S, j); if (!v) return false;
    for (let k = 0; k < v.length; k += 3) for (const { n, d, s: g } of L[0].hs) if (g * (n[0] * v[k] + n[1] * v[k+1] + n[2] * v[k+2] - d) < -E) return false;
  }
  if (L[0].hs.length) S.parts[ids[0]].solid = { fam, hs: L[0].hs }; else delete S.parts[ids[0]].solid; // the whole part again
  return true;
}

// Whether plane pl runs into one of part i's seams (where it meets another part) that isn't flat (an earlier plane cut
// is). Split to fit cuts clear of those first. A seam wholly on one side is no matter.
export function crossesSeam(S, i, pl, seams = seamVerts(S, i)) {
  const { n, d } = pl;
  for (const sm of seams) {
    let plus = false, minus = false;
    for (const v of sm.verts) { const s = dot(n, S.pos, v) - d; if (s > 0.05) plus = true; else if (s < -0.05) minus = true; if (plus && minus) break; }
    if (plus && minus && !sm.flat) return true;
  }
  return false;
}
// Part i's seams: each connected run of edges where it meets one other part, as { nb, verts, flat (all its vertices
// on one plane) }.
export function seamVerts(S, i) {
  const nV = S.nV, lab = new Map(), T = S.tri, up = new Map(), byNb = new Map();
  for (let f = 0; f < S.nF; f++) for (let c = 0; c < 3; c++) lab.set(T[3*f+c] * nV + T[3*f+(c+1)%3], S.labels[f]);
  const find = (x) => { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; };
  const add = (x) => { if (!up.has(x)) up.set(x, x); };
  for (let f = 0; f < S.nF; f++) {
    if (S.labels[f] !== i) continue;
    for (let c = 0; c < 3; c++) {
      const a = T[3*f+c], b = T[3*f+(c+1)%3], o = lab.get(b * nV + a);
      if (o === undefined || o === i) continue;
      // one union-find per neighbor: key the vertices by it, so runs with different parts stay apart
      const ka = o * nV + a, kb = o * nV + b; add(ka); add(kb); up.set(find(ka), find(kb));
      if (!byNb.has(o)) byNb.set(o, new Set()); byNb.get(o).add(ka).add(kb);
    }
  }
  const out = [];
  for (const [nb, keys] of byNb) {
    const runs = new Map();
    for (const k of keys) { const r = find(k); if (!runs.has(r)) runs.set(r, []); runs.get(r).push(k - nb * nV); }
    for (const verts of runs.values()) out.push({ nb, verts, flat: flatRun(S.pos, verts) });
  }
  return out;
}
// Whether points (vertex indices into P) lie on one plane, within 0.02 mm.
function flatRun(P, vs) {
  if (vs.length < 3) return true;
  const p = (v) => [P[3*v], P[3*v+1], P[3*v+2]], A = p(vs[0]);
  let B = A, bd = 0; for (const v of vs) { const q = p(v), d = Math.hypot(...sub(q, A)); if (d > bd) { bd = d; B = q; } }
  const u = norm(sub(B, A)); let C = null, cd = 0;
  for (const v of vs) { const q = p(v), w = sub(q, A), t = dot3(w, u), d = Math.hypot(...w.map((x, k) => x - t * u[k])); if (d > cd) { cd = d; C = q; } }
  if (cd < 0.05) return true; // all on one line
  const n = norm(cross(sub(B, A), sub(C, A)));
  return vs.every((v) => Math.abs(dot3(n, sub(p(v), A))) < 0.02);
}

// Where plane pl crosses the faces of part i (labels): its outlines as closed loops of points, the way the + side's
// cut face runs, with each loop's area (signed, + for an outline, - for a hole) and length.
export function section(S, i, pl) {
  if (S.parts?.[i]?.solid) return solidSection(S, i, pl);
  const { n, d } = pl, P = S.pos, T = S.tri, nV = S.nV, segs = new Map(), pts = new Map();
  const E = eps(P), sd = (v) => { const s = dot(n, P, v) - d; return Math.abs(s) < E ? 0 : s; };
  const key = (a, b) => (sd(a) === 0 ? `v${a}` : sd(b) === 0 ? `v${b}` : `e${Math.min(a, b) * nV + Math.max(a, b)}`);
  const pt = (k, a, b) => {
    if (!pts.has(k)) { const sa = sd(a), sb = sd(b), t = sa === sb ? 0 : sa / (sa - sb); pts.set(k, [0, 1, 2].map((c) => P[3*a+c] + t * (P[3*b+c] - P[3*a+c]))); }
    return k;
  };
  for (let f = 0; f < S.nF; f++) {
    if (S.labels[f] !== i) continue;
    const v = [T[3*f], T[3*f+1], T[3*f+2]], s = v.map(sd);
    if (s.every((x) => x === 0) || s.every((x) => x > 0) || s.every((x) => x < 0)) continue;
    const hit = [];
    for (let e = 0; e < 3; e++) {
      const a = v[e], b = v[(e + 1) % 3], sa = s[e], sb = s[(e + 1) % 3];
      if (sa === 0) hit.push(pt(`v${a}`, a, a));
      else if (sa * sb < 0) hit.push(pt(key(a, b), a, b));
    }
    const hs = [...new Set(hit)]; if (hs.length !== 2) continue;
    // run the segment so the face's part below the plane is on its inner side, the way that part's boundary runs
    const p0 = pts.get(hs[0]), p1 = pts.get(hs[1]), q = (k) => [P[3*k], P[3*k+1], P[3*k+2]];
    const A = q(v[0]), fn = cross(sub(q(v[1]), A), sub(q(v[2]), A)), dd = sub(p1, p0);
    const [from, to] = dot3(cross(fn, dd), n) < 0 ? [hs[0], hs[1]] : [hs[1], hs[0]];
    // a face whose edge lies in the plane counts once: from the side below
    if (s.includes(0) && !s.some((x) => x < 0)) continue;
    segs.set(from, to);
  }
  // whole loops, and runs that end at a seam (the part's open side, where an earlier cut's face is): each run is closed
  // straight across to the nearest run's start, along the line where this plane meets that flat cut face
  const rings = [], used = new Set(), ends = new Set(segs.values()), runs = [];
  for (const s of segs.keys()) {
    if (ends.has(s)) continue;
    const L = []; let k = s, g = 0;
    while (k !== undefined && !used.has(k) && g++ < 1e7) { used.add(k); L.push(pts.get(k)); k = segs.get(k); }
    runs.push(L);
  }
  for (const s of segs.keys()) {
    if (used.has(s)) continue;
    const L = []; let k = s, g = 0;
    while (k !== undefined && !used.has(k) && g++ < 1e7) { used.add(k); L.push(pts.get(k)); k = segs.get(k); }
    if (k === s) rings.push(L);
  }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (runs.length) {
    const L = runs.shift();
    for (let g = 0; runs.length && g < 1000; g++) {
      const e = L[L.length - 1]; let bi = -1, bd = d2(e, L[0]);
      runs.forEach((r, j) => { const d = d2(e, r[0]); if (d < bd) { bd = d; bi = j; } });
      if (bi < 0) break;
      for (const x of runs.splice(bi, 1)[0]) L.push(x);
    }
    rings.push(L);
  }
  const loops = [];
  for (const L of rings) {
    if (L.length < 3) continue;
    const [x, y] = basis(n);
    let A = 0, len = 0;
    for (let j = 0; j < L.length; j++) {
      const p = L[j], q = L[(j + 1) % L.length];
      A += (dot3(p, x) * dot3(q, y) - dot3(q, x) * dot3(p, y)) / 2;
      len += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    }
    loops.push({ pts: L, area: -A, len });
  }
  return loops;
}
// A piece's solid, welded, remembered while the mesh and its cuts stay the same: { pos, tri } or null.
const solidMemo = new WeakMap();
function pieceSolid(S, i) {
  let h = 0; for (let f = 0; f < S.nF; f++) h = (h * 31 + S.labels[f]) | 0;
  let m = solidMemo.get(S.pos); const key = `${S.nF}|${h}|${JSON.stringify(S.parts.map((p) => p.solid || 0))}`;
  if (!m || m.key !== key) { m = { key, cache: new Map(), v: new Map() }; solidMemo.set(S.pos, m); }
  if (!m.v.has(i)) { const v = closedPart(S, i, m.cache); m.v.set(i, v && weld(v, soupIndex(v))); }
  return m.v.get(i);
}
const solidPoints = (S, i) => Array.from(pieceSolid(S, i)?.pos || []);
// A piece's section: where the plane crosses its solid (cut faces and all), as section finds it on its faces.
function solidSection(S, i, pl) {
  const w = pieceSolid(S, i); if (!w) return [];
  return section({ pos: w.pos, tri: w.tri, nV: w.pos.length / 3, nF: w.tri.length / 3, labels: new Int32Array(w.tri.length / 3).fill(1), parts: [] }, 1, pl);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function basis(n) { // x, y with x × y = n
  const h = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const x = norm(cross(h, n)); return [x, cross(n, x)];
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

// ---------------------------------------------------------------- fitting the bed
// Rotations tried when laying a piece down: as it is, and turned 90° onto each side.
const R0 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const TURNS = [R0, [1, 0, 0, 0, 0, -1, 0, 1, 0], [1, 0, 0, 0, 0, 1, 0, -1, 0], [0, 0, 1, 0, 1, 0, -1, 0, 0], [0, 0, -1, 0, 1, 0, 1, 0, 0], [1, 0, 0, 0, -1, 0, 0, 0, -1]];
const rot = (R, x, y, z) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z];
export const mulR = (A, B) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => A[3*r] * B[c] + A[3*r+1] * B[3+c] + A[3*r+2] * B[6+c]));
const rotZ = (t) => { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
// A rotation that turns direction n to straight down (-Z).
export function downR(n) {
  const [a, b, c] = norm(n), t = [0, 0, -1], v = cross([a, b, c], t), s = Math.hypot(...v), co = dot3([a, b, c], t);
  if (s < 1e-9) return co > 0 ? R0.slice() : [1, 0, 0, 0, -1, 0, 0, 0, -1];
  const [x, y, z] = v.map((q) => q / s), C = 1 - co;
  return [co + x*x*C, x*y*C - z*s, x*z*C + y*s, y*x*C + z*s, co + y*y*C, y*z*C - x*s, z*x*C - y*s, z*y*C + x*s, co + z*z*C];
}
// Convex hull of 2D points [[x, y], ...] (monotone chain), counterclockwise.
export function hull2(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let k = p.length - 1; k >= 0; k--) { const q = p[k]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
// The footprint of points v (flat xyz) turned by R: the Z rotation (none, or an edge of the hull) that gives the
// smallest bounding box, and that box. { R (with the Z turn), w, d, h, lo: [x, y, z] of the turned points }. With
// ok(box), the smallest box that ok accepts, if any: the smallest box of the curler is 256.2 mm long, but unturned it
// is 256 mm deep and fits the X1.
export function footprint(v, R = R0, ok = null) {
  let zlo = Infinity, zhi = -Infinity; const xy = [];
  for (let k = 0; k < v.length; k += 3) { const p = rot(R, v[k], v[k+1], v[k+2]); xy.push([p[0], p[1]]); zlo = Math.min(zlo, p[2]); zhi = Math.max(zhi, p[2]); }
  const H = hull2(xy), h = zhi - zlo; let best = null, any = null;
  const angles = [0]; for (let k = 0; k < H.length; k++) { const a = H[k], b = H[(k + 1) % H.length]; angles.push(-Math.atan2(b[1] - a[1], b[0] - a[0])); }
  for (const t of angles) {
    const c = Math.cos(t), s = Math.sin(t); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of H) { const X = c * x - s * y, Y = s * x + c * y; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    let w = x1 - x0, d = y1 - y0, tt = t;
    if (d > w) { [w, d] = [d, w]; tt += Math.PI / 2; } // longer side along X
    if (!any || w * d < any.w * any.d - 1e-6) any = { t: tt, w, d };
    if (ok && !ok({ w, d, h })) continue;
    if (!best || w * d < best.w * best.d - 1e-6) best = { t: tt, w, d };
  }
  best ??= any;
  const Rz = mulR(rotZ(best.t), R);
  let lo = [Infinity, Infinity, Infinity];
  for (let k = 0; k < v.length; k += 3) { const p = rot(Rz, v[k], v[k+1], v[k+2]); for (let c = 0; c < 3; c++) lo[c] = Math.min(lo[c], p[c]); }
  return { R: Rz, w: best.w, d: best.d, h, lo };
}
// The margin kept at the bed's edges: EDGE when packing, none (bed.edge 0) to tell whether a part fits at all, as in
// OrcaSlicer, which prints an object that fills the bed (the 256 mm deep curler on an X1).
const edgeOf = (bed) => bed.edge ?? EDGE;
const room = (bed) => [bed.w - 2 * edgeOf(bed), bed.d - 2 * edgeOf(bed), bed.h];
// Whether footprint f fits an empty plate the way packPlates places it: inside the edges and clear of the excluded
// areas (the X1's purge corner), so a piece that "fits" always gets a plate.
const fitsIn = (f, bed) => {
  if (f.h > bed.h) return false;
  const E = edgeOf(bed), ex = bed.exclude || [], spots = [[E, E], ...ex.flatMap(([, , c, e]) => [[c + GAP, E], [E, e + GAP]])];
  return [[f.w, f.d], [f.d, f.w]].some(([w, d]) => spots.some(([x, y]) => x + w <= bed.w - E + 1e-6 && y + d <= bed.d - E + 1e-6 &&
    ex.every(([a, b, c, e]) => !(x < c + GAP && x + w > a - GAP && y < e + GAP && y + d > b - GAP))));
};

// Flat faces of a closed triangle soup v that it can lie on: groups of coplanar triangles whose plane has the whole
// piece on one side. [{ n (outward), area }], largest first.
export function flatFaces(v) {
  const groups = new Map();
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < v.length; k += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], v[k+c]); hi[c] = Math.max(hi[c], v[k+c]); }
  const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1, tol = Math.max(0.02, size * 1e-4);
  let total = 0;
  for (let k = 0; k < v.length; k += 9) {
    const u = [v[k+3] - v[k], v[k+4] - v[k+1], v[k+5] - v[k+2]], w = [v[k+6] - v[k], v[k+7] - v[k+1], v[k+8] - v[k+2]];
    const c = cross(u, w), A = Math.hypot(...c) / 2; if (A < 1e-9) continue;
    total += A;
    const n = c.map((x) => x / (2 * A)), off = dot3(n, [v[k], v[k+1], v[k+2]]);
    const key = `${Math.round(n[0] * 200)}|${Math.round(n[1] * 200)}|${Math.round(n[2] * 200)}|${Math.round(off / tol)}`;
    const g = groups.get(key) || { n: [0, 0, 0], area: 0, off: 0 };
    for (let j = 0; j < 3; j++) g.n[j] += n[j] * A; g.area += A; g.off += off * A; groups.set(key, g);
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.area < Math.max(25, total * 0.01)) continue; // under 5 x 5 mm, or 1% of the surface: not something to stand on
    const n = norm(g.n), off = g.off / g.area;
    let ok = true;
    for (let k = 0; k < v.length && ok; k += 3) if (n[0] * v[k] + n[1] * v[k+1] + n[2] * v[k+2] > off + tol * 5) ok = false;
    if (ok) out.push({ n, area: g.area });
  }
  return out.sort((a, b) => b.area - a.area);
}

// How piece v (closed soup, world coordinates) goes on the bed: the way that fits and needs the least support (the
// area facing down steeper than 45° off the bed), on a flat face (largest first), as it is, or turned onto a side. A
// slab lies on its big face; a ring's quarter lies as the ring did, not up on its small cut end.
// { R, w, d, h, lo, face (the face it lies on, or null) }, or null when it fits no way.
export function layFlat(v, bed = X1_BED) {
  // On a flat face when one fits. Otherwise on a side of its hull or a quarter turn whose first layer covers enough
  // to print: OrcaSlicer won't slice a piece that rests on an edge or a point.
  const flat = layBest(v, bed, flatFaces(v).map((f) => ({ R: downR(f.n), face: f })));
  if (flat) return flat;
  const sides = [...sideDirs(v).map((n) => ({ R: downR(n), face: null })), ...TURNS.map((R) => ({ R, face: null }))];
  return layBest(v, bed, sides, FIRST_LAYER) || layWidest(v, bed, sides);
}
// The directions the most surface of v faces, in 10° bins, largest first: the sides a round piece can rest on.
function sideDirs(v, most = 32) {
  const bins = new Map();
  for (let k = 0; k < v.length; k += 9) {
    const n = cross([v[k+3] - v[k], v[k+4] - v[k+1], v[k+5] - v[k+2]], [v[k+6] - v[k], v[k+7] - v[k+1], v[k+8] - v[k+2]]);
    const A = Math.hypot(...n); if (A < 1e-9) continue;
    const key = n.map((x) => Math.round((x / A) * 6)).join("|"), b = bins.get(key) || [0, 0, 0];
    for (let j = 0; j < 3; j++) b[j] += n[j]; bins.set(key, b);
  }
  return [...bins.values()].sort((a, b) => Math.hypot(...b) - Math.hypot(...a)).slice(0, most).map(norm);
}
const FIRST_LAYER = 10; // mm²: the least a piece's first layer (half a 0.2 mm layer up) must cover to print
// No way covers FIRST_LAYER: the one whose first layer covers the most (weak: it may not print).
function layWidest(v, bed, ways) {
  let best = null, most = -Infinity;
  for (const w of ways) {
    const fp = footprint(v, w.R, (f) => fitsIn(f, bed)); if (!fitsIn(fp, bed)) continue;
    const a = firstLayer(v, w.R); if (a > most) { most = a; best = { ...fp, face: w.face, weak: true }; }
  }
  return best;
}
function layBest(v, bed, ways, minFirst = 0) {
  let best = null;
  for (const w of ways) {
    const fp = footprint(v, w.R, (f) => fitsIn(f, bed)); if (!fitsIn(fp, bed)) continue;
    if (minFirst && firstLayer(v, w.R) < minFirst) continue;
    // a piece standing tall on a small base can tip: count that like support over its base
    const tall = Math.max(0, fp.h / Math.min(fp.w, fp.d) - 2) * fp.w * fp.d;
    if (best && tall >= best.score * 0.9 - 1) continue;
    const score = support(v, w.R) + tall;
    if (!best || score < best.score * 0.9 - 1) best = { ...fp, face: w.face, score };
    if (best.score === 0) break; // nothing to support, flat on its biggest face
  }
  if (!best) return null;
  delete best.score; return best;
}
// Area (mm²) of closed v turned by R, cut 0.1 mm above its lowest point: the sum over the cut's edges, each one run
// counterclockwise (seen from above) around the outside, from its triangle's outward normal.
function firstLayer(v, R, h = 0.1) {
  const p = []; let zlo = Infinity;
  for (let k = 0; k < v.length; k += 3) { const q = rot(R, v[k], v[k+1], v[k+2]); p.push(q); zlo = Math.min(zlo, q[2]); }
  const z = zlo + h; let a = 0;
  for (let t = 0; t < p.length; t += 3) {
    const tri = [p[t], p[t+1], p[t+2]], hit = [];
    for (let e = 0; e < 3; e++) {
      const A = tri[e], B = tri[(e + 1) % 3];
      if ((A[2] < z) !== (B[2] < z)) { const s = (z - A[2]) / (B[2] - A[2]); hit.push([A[0] + s * (B[0] - A[0]), A[1] + s * (B[1] - A[1])]); }
    }
    if (hit.length !== 2) continue;
    const n = cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]));
    let [P, Q] = hit; if ((Q[0] - P[0]) * -n[1] + (Q[1] - P[1]) * n[0] < 0) [P, Q] = [Q, P];
    a += (P[0] * Q[1] - Q[0] * P[1]) / 2;
  }
  return a;
}
// Area (mm²) of v turned by R that faces down more steeply than 45° and isn't on the bed, in patches too wide to
// bridge (a connector's hole, 10 mm across or less, bridges and needs none).
const BRIDGE = 12; // mm
function support(v, R) {
  const p = []; let zlo = Infinity;
  for (let k = 0; k < v.length; k += 3) { const q = rot(R, v[k], v[k+1], v[k+2]); p.push(q); zlo = Math.min(zlo, q[2]); }
  const down = [], up = new Map(), key = (q) => `${Math.round(q[0] * 1e3)},${Math.round(q[1] * 1e3)},${Math.round(q[2] * 1e3)}`;
  const find = (x) => { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; };
  for (let t = 0; t < p.length; t += 3) {
    const [a, b, c] = [p[t], p[t+1], p[t+2]], n = cross(sub(b, a), sub(c, a)), A = Math.hypot(...n) / 2;
    if (A < 1e-9 || n[2] / (2 * A) >= -0.7071 || Math.max(a[2], b[2], c[2]) <= zlo + 0.2) continue;
    const ks = [a, b, c].map(key); for (const k of ks) if (!up.has(k)) up.set(k, k);
    up.set(find(ks[1]), find(ks[0])); up.set(find(ks[2]), find(ks[0]));
    down.push({ k: ks[0], A, pts: [a, b, c] });
  }
  const box = new Map();
  for (const d of down) { const r = find(d.k), g = box.get(r) || { A: 0, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }; g.A += d.A; for (const q of d.pts) { g.x0 = Math.min(g.x0, q[0]); g.x1 = Math.max(g.x1, q[0]); g.y0 = Math.min(g.y0, q[1]); g.y1 = Math.max(g.y1, q[1]); } box.set(r, g); }
  let a = 0; for (const g of box.values()) if (Math.min(g.x1 - g.x0, g.y1 - g.y0) > BRIDGE) a += g.A;
  return a;
}

// ---------------------------------------------------------------- Split to fit
// Points (flat xyz) of part i, after its transform M (a function (x, y, z) -> [x, y, z], or null).
function partPoints(S, i, M) {
  if (S.parts?.[i]?.solid) { // a piece's solid has its cut faces, which its own faces may not reach
    const v = solidPoints(S, i), out = [];
    for (let k = 0; k < v.length; k += 3) out.push(...(M ? M(v[k], v[k+1], v[k+2]) : [v[k], v[k+1], v[k+2]]));
    return out;
  }
  const seen = new Uint8Array(S.nV), out = [];
  for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) for (let c = 0; c < 3; c++) {
    const v = S.tri[3*f+c]; if (seen[v]) continue; seen[v] = 1;
    const p = M ? M(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]) : [S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]];
    out.push(p[0], p[1], p[2]);
  }
  return out;
}
// Whether part i fits the bed some way (lying on a flat face, as it is, or on a side). Its points only: a cut part's
// flat cut face is found from its section outline.
export function partFits(S, i, bed = X1_BED, M = null) {
  const v = partPoints(S, i, M); if (!v.length) return true;
  bed = { ...bed, edge: 0 };
  // a pose it would tip over in (a slab standing on a thin edge) doesn't count: such a part is cut to lie flat
  for (const R of TURNS) { const f = footprint(v, R, (g) => fitsIn(g, bed)); if (fitsIn(f, bed) && f.h <= 8 * Math.min(f.w, f.d)) return true; }
  return false;
}
// Whether piece i fits the bed only standing on a point or an edge, though a bigger bed would let it lie on a face
// (its cut face is too wide for this bed): OrcaSlicer won't slice it, so Split to fit cuts it again.
const ANY_BED = { w: 1e5, d: 1e5, h: 1e5 };
function tippy(S, i, bed, M) {
  let v = closedPart(S, i); if (!v?.length) return false;
  if (M) { v = Float32Array.from(v); for (let k = 0; k < v.length; k += 3) v.set(M(v[k], v[k+1], v[k+2]), k); }
  return !!layFlat(v, bed)?.weak && !layFlat(v, ANY_BED)?.weak;
}
// The smallest distance from the inside of an outline to its edge, roughly: 2 x area / length (exact for a circle).
const inRadius = (l) => (2 * Math.abs(l.area)) / l.len;
export const MIN_PIECE = 15; // mm: no piece thinner than this along a cut (no wafers)
export const PIN_ROOM = 3.65; // mm: a section narrower than this (radius) can't take a 3 mm pin with 2 mm of wall

// Cuts every part that fits the bed no way into pieces that do, along its longest axis, at the narrowest section in
// reach (the shortest outline: a neck, a waist) that still has room for a pin. Parts that fit stay whole: their
// seams are the model's own. Each cut part's pieces are named "<name> 1", "<name> 2", ... along the axis.
// opts.matrix(i): part i's transform as a function, or null. Returns { cuts: [{ part, piece, plane }], left: [parts
// that still don't fit] }.
export function splitToFit(S, bed = X1_BED, opts = {}) {
  bed = { ...bed, edge: 0 }; // cut only what fits the bed no way; packPlates lays a piece that fills the bed at its edges
  const cuts = [], left = [], M = opts.matrix || (() => null);
  const reach = Math.max(bed.w, bed.d, bed.h) - 2 * edgeOf(bed);
  const todo = [];
  for (let i = 1; i < S.parts.length; i++) if (!partFits(S, i, bed, M(i))) todo.push({ i, base: S.parts[i].name, pieces: [i] });
  for (const job of todo) {
    // cut until every piece fits: a piece still too big (in another direction too) is cut again
    const queue = [job.i]; let guard = 0; // a piece popped that fits costs a turn too
    while (queue.length && guard++ < 1000) {
      const cur = queue.shift();
      if (partFits(S, cur, bed, M(cur)) && !tippy(S, cur, bed, M(cur))) continue;
      let c = null, k = -1;
      for (const more of [false, true]) {
        for (const cand of bestCuts(S, cur, bed, reach, M(cur), more)) { k = checkedCut(S, cur, cand.plane); if (k >= 0) { c = cand; break; } }
        if (k >= 0) break;
      }
      if (k < 0) { left.push(cur); continue; }
      cuts.push({ part: cur, piece: k, plane: c.plane });
      job.pieces.push(k); queue.push(cur, k);
    }
    // name the pieces along the cut axis
    if (job.pieces.length > 1) {
      const ax = cuts.find((c) => job.pieces.includes(c.piece))?.plane.n || [0, 0, 1];
      const at = (j) => { const p = partPoints(S, j, null); let s = 0; for (let k = 0; k < p.length; k += 3) s += dot3(ax, [p[k], p[k+1], p[k+2]]); return s / (p.length / 3 || 1); };
      job.pieces.sort((a, b) => at(a) - at(b)).forEach((j, k) => { S.parts[j].name = `${job.base} ${k + 1}`; });
    }
  }
  return { cuts, left: [...new Set(left)].filter((j) => !partFits(S, j, bed, M(j))) };
}
// Planes that cut the first piece off part i: across its longest axis, where the piece below fits the bed and
// enough length is left for the rest, at the shortest outline with room for a pin, best first.
function bestCuts(S, i, bed, reach, M, more = false) {
  const v = partPoints(S, i, null); if (!v.length) return [];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < v.length; k += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], v[k+c]); hi[c] = Math.max(hi[c], v[k+c]); }
  const axes = [0, 1, 2].sort((a, b) => (hi[b] - lo[b]) - (hi[a] - lo[a])), sv = seamVerts(S, i), [W, D] = room(bed);
  const under = (ax, t) => { const p = []; for (let k = 0; k < v.length; k += 3) if (v[k+ax] <= t) p.push(...(M ? M(v[k], v[k+1], v[k+2]) : [v[k], v[k+1], v[k+2]])); return p; };
  const plans = axes.map((ax) => {
    const L = hi[ax] - lo[ax]; if (L < 2 * MIN_PIECE) return [];
    const pieces = Math.max(2, Math.ceil(L / reach)), n = [0, 0, 0]; n[ax] = 1;
    // the first cut leaves at most (pieces - 1) x reach for the rest, and no piece thinner than MIN_PIECE. more: the
    // planes past that, which leave one piece more, for when none of those can be cut
    const t0 = Math.max(lo[ax] + MIN_PIECE, hi[ax] - (pieces - 1) * reach), t1 = Math.min(hi[ax] - MIN_PIECE, lo[ax] + reach);
    if (t1 < t0) return [];
    const w0 = Math.max(lo[ax] + MIN_PIECE, hi[ax] - pieces * reach), cand = [], ts = [];
    if (!more) for (let t = t0, step = Math.max(1, (t1 - t0) / 80); t <= t1 + 1e-9; t += step) ts.push(t);
    else for (let t = t0 - 5, step = Math.max(5, (t0 - w0) / 40); t >= w0 - 1e-9; t -= step) ts.push(t);
    for (const t of ts) {
      const loops = section(S, i, { n, d: t });
      if (!loops.length) { cand.push({ t, len: 0, cross: false }); continue; } // between shells: a cut with no face at all
      const big = loops.reduce((m, l) => (Math.abs(l.area) > Math.abs(m.area) ? l : m)), outs = loops.filter((l) => Math.sign(l.area) === Math.sign(big.area));
      if (outs.some((l) => inRadius(l) < PIN_ROOM)) continue;
      cand.push({ t, len: loops.reduce((s, l) => s + l.len, 0), cross: crossesSeam(S, i, { n, d: t }, sv) });
    }
    // shortest outline first (a neck, a waist); among about equal ones (a box, a slab), the one nearest equal pieces
    const even = lo[ax] + L / pieces, score = (c) => c.len * (1 + (0.3 * Math.abs(c.t - even)) / L);
    // planes clear of the part's curved seams first, since a cut across one splits that seam and loses its connector
    // spread along the part, since planes close together fail together (where a piece's solid can't be cut)
    const kept = [];
    for (const c of cand.sort((a, b) => a.cross - b.cross || score(a) - score(b))) if (kept.length < 12 && kept.every((o) => Math.abs(o.t - c.t) > L / 25)) kept.push(c);
    return kept.map((c) => ({ ...c, ax, n }));
  });
  // best: the piece below fits the bed; else (too big in two directions) it fits across this direction, which is one
  // that's too long, and is cut again across another. A few of each, in order, for checkedCut to try.
  const out = [], plane = (c) => ({ plane: { n: c.n, d: c.t }, axis: c.ax });
  for (const cs of plans) for (const c of cs) if (out.length < 6 && TURNS.some((R) => fitsIn(footprint(under(c.ax, c.t), R, (f) => fitsIn(f, bed)), bed))) out.push(plane(c));
  for (const cs of plans) for (const c of cs) {
    if (out.length >= 12 || hi[c.ax] - lo[c.ax] <= Math.min(W, D)) continue;
    const p = under(c.ax, c.t); let a = Infinity, b = -Infinity; for (let k = c.ax; k < p.length; k += 3) { a = Math.min(a, p[k]); b = Math.max(b, p[k]); }
    if (b - a <= Math.min(W, D)) out.push(plane(c));
  }
  return out;
}

// ---------------------------------------------------------------- plates
// Packs pieces onto plates. pieces: [{ v (closed soup, world), filament }]. Each lies on its largest flat face (layFlat)
// and goes on the first plate with room, biggest first (shelves along X, then rows along Y), GAP apart and EDGE from the
// bed's edges, clear of its excluded areas, and of the prime tower when the pieces use more than one filament.
// Returns { plates: [[{ k (piece index), v (the piece, or one of its separate solids), R, t: [x, y, z] (bed coordinates
// of the turned piece's min corner shift) }]], left: [pieces that fit no way], crowded, tower }. Its printed points are
// R·p + t for each point p of v.
export function packPlates(pieces, bed = X1_BED) {
  // a piece of separate solids (two parts merged into one, a cut through a U) lays each one on the bed by itself:
  // laid as one, the solid above floats, and OrcaSlicer won't slice it
  // each lies the way that fits beside the prime tower when there is one, else the way that fits the bed (and then
  // it's crowded)
  const nf = new Set(pieces.map((p) => p.filament)).size;
  const keepOut = [...(bed.exclude || []), ...(nf > 1 ? [towerOf(bed, nf)] : [])], tb = { ...bed, exclude: keepOut };
  const lay = pieces.flatMap((p, k) => solids(p.v).map((v) => {
    let f = layFlat(v, tb), e = EDGE;
    if (!f && (f = layFlat(v, { ...tb, edge: 0 }))) e = 0; // fills the bed: no margin, as OrcaSlicer allows
    return { k, v, f: f || (nf > 1 ? layFlat(v, { ...bed, edge: 0 }) : null), e, fil: p.filament };
  }));
  const left = [...new Set(lay.filter((x) => !x.f).map((x) => x.k))];
  const todo = lay.filter((x) => x.f).sort((a, b) => b.f.w * b.f.d - a.f.w * a.f.d);
  const plates = [], crowded = [];
  const hits = (x0, y0, w, d, [a, b, c, e]) => x0 < c + GAP && x0 + w > a - GAP && y0 < e + GAP && y0 + d > b - GAP;
  const free = (pl, x0, y0, w, d, E = EDGE) => {
    if (x0 < E || y0 < E || x0 + w > bed.w - E + 1e-6 || y0 + d > bed.d - E + 1e-6) return false;
    for (const B of keepOut) if (hits(x0, y0, w, d, B)) return false;
    for (const o of pl) if (x0 < o.x + o.w + GAP && x0 + w + GAP > o.x && y0 < o.y + o.d + GAP && y0 + d + GAP > o.y) return false;
    return true;
  };
  const spots = (pl) => { // candidate corners: every pairing of the edges' and placed pieces' x and y, lowest first
    const xs = new Set([EDGE, 0]), ys = new Set([EDGE, 0]);
    for (const [, , c, e] of keepOut) { xs.add(c + GAP); ys.add(e + GAP); }
    for (const o of pl) { xs.add(o.x); xs.add(o.x + o.w + GAP); ys.add(o.y); ys.add(o.y + o.d + GAP); }
    const s = []; for (const y of ys) for (const x of xs) s.push([x, y]);
    return s.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  };
  for (const it of todo) {
    let put = false;
    for (const pl of plates) {
      for (const [x, y] of spots(pl)) {
        for (const [w, d, turn] of [[it.f.w, it.f.d, false], [it.f.d, it.f.w, true]]) {
          if (!free(pl, x, y, w, d, it.e)) continue;
          pl.push({ ...it, x, y, w, d, turn }); put = true; break;
        }
        if (put) break;
      }
      if (put) break;
    }
    if (!put) {
      const pl = [];
      const s = spots(pl).find(([x, y]) => free(pl, x, y, it.f.w, it.f.d, it.e)) || spots(pl).find(([x, y]) => free(pl, x, y, it.f.d, it.f.w, it.e));
      if (!s) { if (!left.includes(it.k)) left.push(it.k); if (nf > 1 && !crowded.includes(it.k)) crowded.push(it.k); continue; }
      const turn = !free(pl, s[0], s[1], it.f.w, it.f.d, it.e);
      pl.push({ ...it, x: s[0], y: s[1], w: turn ? it.f.d : it.f.w, d: turn ? it.f.w : it.f.d, turn });
      plates.push(pl);
    }
  }
  return {
    plates: plates.map((pl) => pl.map((o) => {
      const R = o.turn ? mulR([0, -1, 0, 1, 0, 0, 0, 0, 1], o.f.R) : o.f.R;
      let lo = [Infinity, Infinity, Infinity]; const v = o.v;
      for (let k = 0; k < v.length; k += 3) { const p = rot(R, v[k], v[k+1], v[k+2]); for (let c = 0; c < 3; c++) lo[c] = Math.min(lo[c], p[c]); }
      return { k: o.k, v, R, t: [o.x - lo[0], o.y - lo[1], -lo[2]], face: o.f.face };
    })),
    left,
    crowded, // of left: pieces that fit the bed, but not beside the prime tower that `tower` filaments need
    tower: nf > 1 ? nf : 0,
  };
}
// The separate solids of closed soup v, as soups: its shells, grouped where their boxes overlap, so a pin, a pocket or
// a part that only touches another stays with it. A group under MIN_SOLID goes with the largest one, as it was. v
// itself when that leaves one group.
const MIN_SOLID = 1; // mm³: crumbs a cut can leave, too small to print by themselves
function solids(v) {
  const n = v.length / 9, w = weld(v, soupIndex(v)), up = Int32Array.from({ length: w.pos.length / 3 }, (_, i) => i);
  const find = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
  for (let f = 0; f < n; f++) { const a = find(w.tri[3*f]); up[find(w.tri[3*f+1])] = a; up[find(w.tri[3*f+2])] = find(a); }
  const shell = new Map(), of = new Int32Array(n);
  for (let f = 0; f < n; f++) {
    const r = find(w.tri[3*f]); let s = shell.get(r);
    if (!s) { s = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], id: shell.size }; shell.set(r, s); }
    of[f] = s.id;
    for (let k = 9 * f; k < 9 * f + 9; k += 3) for (let c = 0; c < 3; c++) { s.lo[c] = Math.min(s.lo[c], v[k+c]); s.hi[c] = Math.max(s.hi[c], v[k+c]); }
  }
  if (shell.size < 2) return [v];
  // shells whose boxes overlap (0.5 mm apart or less) are one solid
  const S = [...shell.values()], g = S.map((_, i) => i), gf = (x) => { while (g[x] !== x) x = g[x] = g[g[x]]; return x; };
  const near = (a, b) => [0, 1, 2].every((c) => a.lo[c] <= b.hi[c] + 0.5 && b.lo[c] <= a.hi[c] + 0.5);
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) if (gf(i) !== gf(j) && near(S[i], S[j])) g[gf(j)] = gf(i);
  const groups = new Map();
  for (let f = 0; f < n; f++) { const r = gf(of[f]); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(f); }
  if (groups.size < 2) return [v];
  const soup = (fs) => { const o = new Float32Array(fs.length * 9); fs.forEach((f, t) => o.set(v.subarray(9 * f, 9 * f + 9), 9 * t)); return o; };
  const out = [...groups.values()].map((fs) => ({ fs, vol: Math.abs(soupVolume(soup(fs))) })).sort((a, b) => b.vol - a.vol);
  const keep = out.filter((o, i) => i === 0 || o.vol >= MIN_SOLID);
  for (const o of out) if (!keep.includes(o)) keep[0].fs.push(...o.fs);
  return keep.length < 2 ? [v] : keep.map((o) => soup(o.fs));
}
// Piece v placed: R·p + t for each point.
export function placeSoup(v, R, t) {
  const out = new Float32Array(v.length);
  for (let k = 0; k < v.length; k += 3) { const p = rot(R, v[k], v[k+1], v[k+2]); out[k] = p[0] + t[0]; out[k+1] = p[1] + t[1]; out[k+2] = p[2] + t[2]; }
  return out;
}
