// Writing files: painted 3MF, multi-part 3MF, closed parts (cut caps and pockets), binary STL.
import { zipSync, strFromU8, strToU8 } from "fflate";
import { weld, soupIndex } from "./mesh.js";
import { components } from "./graph.js";
import { clipSoup } from "./solid.js";

// ---------------------------------------------------------------- writing files
export const safeName = (s) => s.replace(/[^\w.-]+/g, "_").replace(/^_+|_+$/g, "") || "part";
const xmlEsc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const num = (x) => String(Math.round(x * 1e5) / 1e5);
const CONTENT_TYPES = (extra = "") => strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>${extra}</Types>`);
const RELS = () => strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`);

// Bambu/Orca per-triangle paint string (TriangleSelector::serialize + FacetsAnnotation::get_triangle_as_string):
// bits: 2 bits split count (0), then state: n<3 -> 2 bits; n>=3 -> '11' + 4-bit groups of (n-3);
// nibbles are emitted most-significant-first. Filament k is state k: 1 -> "4", 2 -> "8", 3 -> "0C", 4 -> "1C".
export function paintCode(n) {
  if (n <= 0) return "";
  const bits = [0, 0];
  if (n >= 3) { bits.push(1, 1); n -= 3; while (n >= 15) { bits.push(1, 1, 1, 1); n -= 15; } for (let i = 0; i < 4; i++) bits.push((n >> i) & 1); }
  else bits.push(n & 1, (n >> 1) & 1);
  let s = "";
  for (let o = 0; o < bits.length; o += 4) {
    const v = bits[o] | (bits[o+1] << 1) | (bits[o+2] << 2) | (bits[o+3] << 3);
    s = v.toString(16).toUpperCase() + s;
  }
  return s;
}

// Painted 3MF: one mesh, each triangle painted with its filament slot. src = { pos, tri, nV, nF }, fil(face) -> slot.
// With source = the 3MF the mesh came from (same faces, same order), its files are kept and only paint is written.
export function painted3MF(name, src, fil, source = null) {
  if (source?.type === "3mf") {
    const files = { ...source.files }, texts = {}, done = new Set();
    for (const m of source.meshes) {
      const key = m.file + "#" + m.objectId; if (done.has(key)) continue; done.add(key);
      let t = texts[m.file] ?? strFromU8(files[m.file]);
      const re = new RegExp(`<object\\b[^>]*\\bid="${m.objectId}"`, "g");
      const mm = re.exec(t); if (!mm) continue;
      const start = mm.index, end = t.indexOf("</object>", start);
      let i = 0;
      const body = t.slice(start, end).replace(/<triangle\b([^>]*?)\s*\/>/g, (_, attrs) => {
        const f = m.triStart + i++;
        attrs = attrs.replace(/\s+paint_color="[^"]*"/, "");
        return `<triangle${attrs} paint_color="${paintCode(fil(f))}"/>`;
      });
      t = t.slice(0, start) + body + t.slice(end);
      texts[m.file] = t;
    }
    for (const [p, t] of Object.entries(texts)) files[p] = strToU8(t);
    return zipSync(files, { level: 6 });
  }
  const v = [], tr = [];
  for (let i = 0; i < src.nV; i++) v.push(`<vertex x="${src.pos[3*i]}" y="${src.pos[3*i+1]}" z="${src.pos[3*i+2]}"/>`);
  for (let f = 0; f < src.nF; f++) tr.push(`<triangle v1="${src.tri[3*f]}" v2="${src.tri[3*f+1]}" v3="${src.tri[3*f+2]}" paint_color="${paintCode(fil(f))}"/>`);
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <metadata name="Application">MeshSplitter</metadata>
 <resources>
  <object id="1" type="model" name="${safeName(name)}">
   <mesh>
    <vertices>
${v.join("\n")}
    </vertices>
    <triangles>
${tr.join("\n")}
    </triangles>
   </mesh>
  </object>
 </resources>
 <build>
  <item objectid="1"/>
 </build>
</model>`;
  return zipSync({ "[Content_Types].xml": CONTENT_TYPES(), "_rels/.rels": RELS(), "3D/3dmodel.model": strToU8(model) }, { level: 6 });
}

// The cap over loop lp ([[a, b], ...] vertex index pairs into P): flat (flatCap) when it lies in a plane, else a fan
// from its middle. Pushes triangles (flat xyz) into out.
// labOf (optional): (a, b) -> the part across edge a -> b, for a loop over several flat cuts (flatCaps).
export function capLoop(P, lp, out, labOf = null) {
  const R = new Float64Array(3 * lp.length);
  lp.forEach(([a], k) => { R[3*k] = P[3*a]; R[3*k+1] = P[3*a+1]; R[3*k+2] = P[3*a+2]; });
  // Both parts on a seam cap the same loop, in opposite directions. Clip it in one order, from its lowest point, so
  // the two caps are the same triangles facing apart, and a reload (newSplit) can pair them up and remove them.
  const n = lp.length, lt = (i, j) => { for (let x = 0; x < 3; x++) if (R[3*i+x] !== R[3*j+x]) return R[3*i+x] < R[3*j+x]; return false; };
  let s = 0; for (let k = 1; k < n; k++) if (lt(k, s)) s = k;
  const rev = lt((s + n - 1) % n, (s + 1) % n), ord = Array.from({ length: n }, (_, k) => (rev ? s - k + n : s + k) % n);
  const Q = new Float64Array(3 * n); ord.forEach((k, i) => { Q[3*i] = R[3*k]; Q[3*i+1] = R[3*k+1]; Q[3*i+2] = R[3*k+2]; });
  const F = flatCap(Q), at = (k) => [Q[3*k], Q[3*k+1], Q[3*k+2]];
  if (F) { for (const [a, b, c] of F) out.push(...at(a), ...(rev ? at(c) : at(b)), ...(rev ? at(b) : at(c))); return; }
  const C = labOf && flatCaps(R, lp.map(([a, b]) => labOf(a, b)));
  if (C) { for (const x of C) out.push(x); return; }
  let cx = 0, cy = 0, cz = 0;
  for (const [v] of lp) { cx += P[3*v]; cy += P[3*v+1]; cz += P[3*v+2]; }
  cx /= lp.length; cy /= lp.length; cz /= lp.length;
  for (const [a, b] of lp) out.push(P[3*b], P[3*b+1], P[3*b+2], P[3*a], P[3*a+1], P[3*a+2], cx, cy, cz);
}
// The cap over a loop that runs across several flat cuts meeting at a corner (a piece cut in two directions): one flat
// face per cut plane, the faces meeting along the line where their planes cross. R: the loop's points (flat xyz),
// labs[k]: the part across edge k -> k + 1. Each run of edges along one part must lie in a plane. Triangles as flat
// xyz, wound like flatCap; null when the loop isn't made that way.
export function flatCaps(R, labs) {
  const n = R.length / 3; if (n < 4) return null;
  const P = (k) => [R[3*k], R[3*k+1], R[3*k+2]], d3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sb = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let s0 = -1; for (let k = 0; k < n; k++) if (labs[k] !== labs[(k + n - 1) % n]) { s0 = k; break; }
  if (s0 < 0) return null;
  let size = 0; for (let k = 1; k < n; k++) size = Math.max(size, Math.hypot(...sb(P(k), P(0))));
  const tol = Math.max(0.01, size * 2e-5), planes = [];
  const runPlane = (pts) => { // the plane through pts; null for a straight run, false when they aren't on a plane
    const A = pts[0]; let B = A, bd = 0; for (const q of pts) { const d = Math.hypot(...sb(q, A)); if (d > bd) { bd = d; B = q; } }
    let C = null, cd = 0; const u = sb(B, A), ul = Math.hypot(...u) || 1;
    for (const q of pts) { const d = Math.hypot(...cr(sb(q, A), u)) / ul; if (d > cd) { cd = d; C = q; } }
    if (cd < tol * 5) return null;
    let nn = cr(sb(B, A), sb(C, A)); const l = Math.hypot(...nn); nn = nn.map((x) => x / l);
    return pts.every((q) => Math.abs(d3(nn, sb(q, A))) < tol) ? { n: nn, d: d3(nn, A) } : false;
  };
  let k = s0;
  do {
    const run = [P(k)]; let j = k;
    while (labs[(j + 1) % n] === labs[k] && (j + 1) % n !== s0) { j = (j + 1) % n; run.push(P(j)); }
    run.push(P((j + 1) % n));
    const pl = runPlane(run); if (pl === false) return null;
    if (pl && !planes.some((q) => { const c = d3(q.n, pl.n); return Math.abs(c) > 0.9999 && Math.abs(q.d - Math.sign(c) * pl.d) < tol; })) planes.push(pl);
    k = (j + 1) % n;
  } while (k !== s0);
  if (planes.length < 2) return null;
  const on = Array.from({ length: n }, (_, k) => planes.map((q, i) => (Math.abs(d3(q.n, P(k)) - q.d) < tol ? i : -1)).filter((i) => i >= 0));
  if (on.some((o) => !o.length)) return null;
  const corner = (a, b, c) => { // where three planes meet
    const [A, B, C] = [planes[a], planes[b], planes[c]], bc = cr(B.n, C.n), det = d3(A.n, bc); if (Math.abs(det) < 1e-9) return null;
    const ca = cr(C.n, A.n), ab = cr(A.n, B.n);
    return [0, 1, 2].map((x) => (A.d * bc[x] + B.d * ca[x] + C.d * ab[x]) / det);
  };
  const out = [];
  for (let p = 0; p < planes.length; p++) {
    let st = -1; for (let m = 0; m < n; m++) if (on[m].includes(p) && !on[(m + n - 1) % n].includes(p)) { st = m; break; }
    if (st < 0) return null;
    const poly = [];
    for (let s = 0; s < n;) {
      const m = (st + s) % n;
      if (on[m].includes(p)) { poly.push(...P(m)); s++; continue; }
      // off this plane: from the last point on it to the next, along the line it shares with the planes left by and
      // come back on, through their corner when those differ
      const prev = (m + n - 1) % n, a = on[m].find((x) => x !== p && on[prev].includes(x)) ?? on[m][0];
      let e = s; while (e < n && !on[(st + e) % n].includes(p)) e++;
      const last = (st + e - 1) % n, back = (st + e) % n, b = on[last].find((x) => x !== p && on[back].includes(x)) ?? on[last][0];
      if (a !== b) { const c = corner(p, a, b); if (c) poly.push(...c); }
      s = e;
    }
    const F = flatCap(poly); if (!F) return null;
    for (const t of F) for (const i of t) out.push(poly[3*i], poly[3*i+1], poly[3*i+2]);
  }
  return out;
}
// A flat cap over a boundary loop that lies in a plane (a plane cut, a flat-bottomed part): ear clipping, so it is
// right for any outline shape, where the fan from the middle folds over a concave one (an L, a crescent). R: the
// loop's points in order (flat xyz). Index triples into R, wound like the fan cap (facing back along the loop's
// Newell normal); null when the loop isn't flat or doesn't clip cleanly (the caller falls back to the fan).
export function flatCap(R) {
  const n = R.length / 3; if (n < 3) return null;
  let nx = 0, ny = 0, nz = 0, lo = Infinity, hi = -Infinity;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n, [x, y, z] = [R[3*k], R[3*k+1], R[3*k+2]], [X, Y, Z] = [R[3*j], R[3*j+1], R[3*j+2]];
    nx += (y - Y) * (z + Z); ny += (z - Z) * (x + X); nz += (x - X) * (y + Y);
  }
  const l = Math.hypot(nx, ny, nz); if (!(l > 0)) return null;
  nx /= l; ny /= l; nz /= l;
  let size = 0;
  for (let k = 0; k < n; k++) { const d = nx * R[3*k] + ny * R[3*k+1] + nz * R[3*k+2]; lo = Math.min(lo, d); hi = Math.max(hi, d); size = Math.max(size, Math.hypot(R[3*k] - R[0], R[3*k+1] - R[1], R[3*k+2] - R[2])); }
  if (hi - lo > Math.max(1e-3, size * 1e-4)) return null;
  const h = Math.abs(nz) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let ux = h[1] * nz - h[2] * ny, uy = h[2] * nx - h[0] * nz, uz = h[0] * ny - h[1] * nx; const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
  const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
  const X = new Float64Array(n), Y = new Float64Array(n);
  for (let k = 0; k < n; k++) { X[k] = ux * R[3*k] + uy * R[3*k+1] + uz * R[3*k+2]; Y[k] = vx * R[3*k] + vy * R[3*k+1] + vz * R[3*k+2]; }
  const cr = (a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]);
  const eps = 1e-12 * size * size;
  const inside = (a, b, c, p) => cr(a, b, p) > eps && cr(b, c, p) > eps && cr(c, a, p) > eps;
  const idx = Array.from({ length: n }, (_, k) => k), out = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < 4 * n * n) {
    let cut = false;
    for (let q = 0; q < idx.length; q++) {
      const a = idx[(q + idx.length - 1) % idx.length], b = idx[q], c = idx[(q + 1) % idx.length];
      const c0 = cr(a, b, c);
      if (c0 <= eps) { if (Math.abs(c0) <= eps && idx.length > 3) { idx.splice(q, 1); out.push([a, c, b]); cut = true; break; } continue; }
      let ear = true;
      for (const p of idx) if (p !== a && p !== b && p !== c && inside(a, b, c, p)) { ear = false; break; }
      if (!ear) continue;
      out.push([a, c, b]); idx.splice(q, 1); cut = true; break;
    }
    if (!cut) return null;
  }
  if (idx.length === 3) { const [a, b, c] = idx; if (cr(a, b, c) < -eps) return null; out.push([a, c, b]); }
  return out;
}

// One closed mesh per part: the part's faces plus a fan cap over each open boundary loop.
export function meshOf(S, inSet) {
  const tri = [], triLab = [];
  for (let f = 0; f < S.nF; f++) if (inSet(S.labels[f])) { tri.push(S.tri[3*f], S.tri[3*f+1], S.tri[3*f+2]); triLab.push(S.labels[f]); }
  if (!tri.length) return null;
  const dir = new Set();
  for (let i = 0; i < tri.length; i += 3) for (let e = 0; e < 3; e++) dir.add(tri[i+e] + "," + tri[i+(e+1)%3]);
  const nextOf = new Map(); // boundary directed edges a->b whose twin b->a is absent
  for (let i = 0; i < tri.length; i += 3) for (let e = 0; e < 3; e++) {
    const a = tri[i+e], b = tri[i+(e+1)%3];
    if (!dir.has(b + "," + a)) { if (!nextOf.has(a)) nextOf.set(a, []); nextOf.get(a).push(b); }
  }
  const verts = []; for (const v of tri) verts.push(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]);
  const caps = [], loopList = [];
  let loops = 0, tw = null;
  const labOf = (a, b) => { // the part across edge a -> b (a loop over several flat cuts needs it)
    if (!tw) { tw = new Map(); for (let f = 0; f < S.nF; f++) for (let e = 0; e < 3; e++) tw.set(S.tri[3*f+e] * S.nV + S.tri[3*f+(e+1)%3], S.labels[f]); }
    return tw.get(b * S.nV + a) ?? -1;
  };
  for (const [start] of nextOf) {
    while (nextOf.get(start)?.length) {
      const loop = []; let a = start, guard = 0;
      do {
        const lst = nextOf.get(a); if (!lst || !lst.length) break;
        const b = lst.pop(); loop.push([a, b]); a = b;
      } while (a !== start && guard++ < 1e7);
      // a loop through one corner twice (two patches touching at a point) is capped as the simple loops it's made of
      const stack = [], at = new Map();
      for (const e of loop) {
        if (at.has(e[0])) { const sub = stack.splice(at.get(e[0])); for (const [u] of sub) at.delete(u); if (sub.length >= 3) { loops++; loopList.push(sub); capLoop(S.pos, sub, caps, labOf); } }
        at.set(e[0], stack.length); stack.push(e);
      }
      if (stack.length < 3) continue;
      loops++; loopList.push(stack);
      capLoop(S.pos, stack, caps, labOf);
    }
  }
  return { verts: verts.concat(caps), loops, loopList, triLab, nFaceVerts: verts.length };
}

// Seams: where two parts touch. A seam is one connected run of cut edges between one pair of parts a < b (both > 0),
// as [[u, v], ...] with u->v an edge of one of a's faces, so it runs the way a's boundary loop does. closed: the pair's
// border is a whole loop; otherwise it ends where a third part (or the mesh's edge) meets the cut. Two parts can
// touch in several seams (a stick through a fist).
export function seamArcs(S) {
  const nV = S.nV, lab = new Map();
  for (let f = 0; f < S.nF; f++) for (let e = 0; e < 3; e++) lab.set(S.tri[3*f+e] * nV + S.tri[3*f+(e+1)%3], S.labels[f]);
  const pairs = new Map(); // "a|b" -> Map(u -> [v, ...])
  for (const [k, la] of lab) {
    const u = Math.floor(k / nV), v = k - u * nV, lb = lab.get(v * nV + u);
    if (!(la > 0) || lb === undefined || !(lb > la)) continue;
    const pk = `${la}|${lb}`; if (!pairs.has(pk)) pairs.set(pk, new Map());
    const m = pairs.get(pk); if (!m.has(u)) m.set(u, []); m.get(u).push(v);
  }
  const out = [];
  for (const [pk, next] of pairs) {
    const [a, b] = pk.split("|").map(Number), into = new Set();
    for (const vs of next.values()) for (const v of vs) into.add(v);
    const walk = (s) => {
      const edges = []; let u = s;
      while (next.get(u)?.length) { const v = next.get(u).pop(); edges.push([u, v]); u = v; if (u === s) break; }
      return edges;
    };
    for (const s of [...next.keys()].filter((u) => !into.has(u))) while (next.get(s)?.length) out.push({ a, b, edges: walk(s), closed: false });
    for (const s of next.keys()) while (next.get(s)?.length) { const e = walk(s); out.push({ a, b, edges: e, closed: e[e.length - 1][1] === s }); }
  }
  return out;
}

// A part that is a recess (a porthole, an eye socket) closes, with a flat cap, into a negative-volume solid: the air
// in the recess. Instead it gets a skin of material behind its surface: its faces pushed POCKET_T mm (at most 30% of
// the rim's radius) into the model, joined to the rim by a wall. The neighbor's cap over that rim is the same skin,
// reversed, so the two still make up the original solid. Returns null unless part i has one boundary loop and caps
// to a negative volume, else { key: loopKey of the rim, tris: triangle soup closing part i, original coordinates }.
const POCKET_T = 1.0;
export const loopKey = (lp) => { let m = Infinity; for (const [a] of lp) m = Math.min(m, a); return `${m}|${lp.length}`; };
export function soupVolume(v) { // about the first point, so a model far from the origin doesn't lose precision
  if (!v?.length) return 0;
  const [ox, oy, oz] = [v[0], v[1], v[2]]; let s = 0;
  for (let i = 0; i < v.length; i += 9) {
    const ax = v[i] - ox, ay = v[i+1] - oy, az = v[i+2] - oz, bx = v[i+3] - ox, by = v[i+4] - oy, bz = v[i+5] - oz, cx = v[i+6] - ox, cy = v[i+7] - oy, cz = v[i+8] - oz;
    s += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return s / 6;
}
export function pocketShell(S, i, m = meshOf(S, (l) => l === i)) {
  if (!m || m.loops !== 1 || soupVolume(m.verts) >= 0) return null;
  const lp = m.loopList[0], P = S.pos, G = S.G, vn = new Map();
  for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) for (let c = 0; c < 3; c++) {
    const v = S.tri[3*f+c], n = vn.get(v) || [0, 0, 0];
    for (let k = 0; k < 3; k++) n[k] += G.nrm[3*f+k] * G.area[f];
    vn.set(v, n);
  }
  const C = [0, 0, 0]; for (const [a] of lp) for (let k = 0; k < 3; k++) C[k] += P[3*a+k] / lp.length;
  let r = 0; for (const [a] of lp) r += Math.hypot(P[3*a]-C[0], P[3*a+1]-C[1], P[3*a+2]-C[2]) / lp.length;
  const t = Math.min(POCKET_T, 0.3 * r), off = new Map();
  for (const [v, n] of vn) { const l = Math.hypot(...n) || 1; off.set(v, [0, 1, 2].map((k) => P[3*v+k] - t * n[k] / l)); }
  const p = (v) => [P[3*v], P[3*v+1], P[3*v+2]], o = (v) => off.get(v), out = [];
  for (const [a, b] of lp) out.push(...p(b), ...p(a), ...o(a), ...p(b), ...o(a), ...o(b)); // wall from the rim down
  for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) out.push(...o(S.tri[3*f]), ...o(S.tri[3*f+2]), ...o(S.tri[3*f+1])); // the skin's back
  return { key: loopKey(lp), tris: Float32Array.from(out), t };
}
export const reverseSoup = (v) => { const r = Float32Array.from(v); for (let i = 0; i < r.length; i += 9) for (let k = 0; k < 3; k++) { const x = r[i+3+k]; r[i+3+k] = r[i+6+k]; r[i+6+k] = x; } return r; };

// Closed triangle soup of part i in its original place: its faces, a fan cap over each cut, and the recess skin
// (pocketShell) on a rim it shares with a recess part. pockets: optional Map part -> pocketShell result (a cache).
export function closedPart(S, i, pockets = new Map()) {
  const v = solidPiece(S, i, pockets); if (!v) return closedSet(S, (l) => l === i, i, pockets);
  const isl = strayShell(S, i, pockets); if (!isl) return v;
  const out = new Float32Array(v.length + isl.length); out.set(v); out.set(isl, v.length); return out;
}
// A piece made by plane cuts (part.solid = { fam, hs }): its family's whole solid (the parts that share fam, closed
// as one) clipped by its half-spaces hs. A piece can lie wholly inside the model (the middle of a block cut in 27)
// and have no faces of its own. null when the part isn't a piece. cache: reused across calls (the family solids).
// opt.base: the family's solid to clip (the app's, with its connectors); opt.tubes: Map hs index -> connectors in
// that cut face (clipSoup's tubes); opt.face: k, to return the outlines of cut face k (clipSoup's face) instead of the
// solid; opt.hs: other half-spaces in place of the piece's own (for the face two pieces share, or a test cut).
export function solidPiece(S, i, cache = new Map(), opt = {}) {
  const sp = S.parts[i]?.solid; if (!isSolidPiece(S, i)) return null;
  const key = `solid:${sp.fam}`;
  let v = opt.base;
  if (!v) {
    if (!cache.has(key)) { const T = solidView(S); cache.set(key, closedSet(T, (l) => T.parts[l]?.solid?.fam === sp.fam && l > 0, -1, cache)); }
    v = cache.get(key);
  }
  const hs = opt.hs || sp.hs, face = opt.face !== undefined ? [] : null, order = hs.map((_, k) => k);
  if (face) order.push(...order.splice(opt.face, 1)); // the face's own plane last, so it's the whole face
  for (const k of order) { if (!v) return null; v = clipSoup(v, hs[k], { tubes: opt.tubes?.get(k), face: k === opt.face ? face : null }); }
  return face || v;
}
export const isSolidPiece = (S, i) => i > 0 && !!S.parts[i]?.solid?.hs?.length;
// S as the pieces' solids see it. A piece's face that lies outside its own cuts (painted onto a neighbor) gets a label
// past the parts, parts.length + its piece, so the family's solid leaves that patch out, capped over like any painted
// part, and the patch is a shell of the piece it was painted to (strayShell).
export function solidView(S) {
  const nP = S.parts.length, tol = 1e-3; let L = null;
  for (let f = 0; f < S.nF; f++) {
    const l = S.labels[f], q = S.parts[l]?.solid; if (l <= 0 || !q?.hs) continue;
    let out = false;
    for (let c = 0; c < 3 && !out; c++) { const v = S.tri[3*f+c]; for (const { n, d, s } of q.hs) if (s * (n[0] * S.pos[3*v] + n[1] * S.pos[3*v+1] + n[2] * S.pos[3*v+2] - d) < -tol) { out = true; break; } }
    if (out) { if (!L) L = Int32Array.from(S.labels); L[f] = nP + l; }
  }
  return L ? { ...S, labels: L } : S;
}
// The faces painted onto piece i from a neighbor piece, closed over (as closedSet closes a painted patch), or null.
export function strayShell(S, i, cache = new Map()) {
  const T = solidView(S), x = S.parts.length + i; if (T === S || !T.labels.includes(x)) return null;
  return closedSet(T, (l) => l === x, -1, cache);
}
export function closedSet(S, inSet, i = -1, pockets = new Map()) {
  const m = meshOf(S, inSet); if (!m) return null;
  const pk = (l) => { if (l <= 0) return null; if (!pockets.has(l)) pockets.set(l, pocketShell(S, l)); return pockets.get(l); };
  const tw = new Map(), nV = S.nV;
  for (let f = 0; f < S.nF; f++) for (let e = 0; e < 3; e++) tw.set(S.tri[3*f+e] * nV + S.tri[3*f+(e+1)%3], S.labels[f]);
  const parts = [Float32Array.from(m.verts.slice(0, m.nFaceVerts))];
  for (const lp of m.loopList) {
    const key = loopKey(lp), own = i > 0 ? pk(i) : null;
    if (own && own.key === key) { parts.push(own.tris); continue; }
    const nbs = new Map(); for (const [a, b] of lp) { const n = tw.get(b * nV + a); if (n !== undefined) nbs.set(n, (nbs.get(n) || 0) + 1); }
    const nb = [...nbs].sort((x, y) => y[1] - x[1])[0]?.[0], np = nb !== undefined ? pk(nb) : null;
    if (np && np.key === key) { parts.push(reverseSoup(np.tris)); continue; }
    const fan = []; capLoop(S.pos, lp, fan, (a, b) => tw.get(b * nV + a) ?? -1);
    parts.push(Float32Array.from(fan));
  }
  const out = new Float32Array(parts.reduce((n, a) => n + a.length, 0)); let o = 0;
  for (const a of parts) { out.set(a, o); o += a.length; }
  return out;
}

export function stlBinary(v) {
  const n = v.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const p = v.slice(9*t, 9*t+9);
    const ux = p[3]-p[0], uy = p[4]-p[1], uz = p[5]-p[2], wx = p[6]-p[0], wy = p[7]-p[1], wz = p[8]-p[2];
    let nx = uy*wz - uz*wy, ny = uz*wx - ux*wz, nz = ux*wy - uy*wx; const l = Math.hypot(nx, ny, nz) || 1;
    dv.setFloat32(o, nx/l, true); dv.setFloat32(o+4, ny/l, true); dv.setFloat32(o+8, nz/l, true); o += 12;
    for (let k = 0; k < 9; k++) { dv.setFloat32(o, p[k], true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

// One object whose parts are the split parts, each with its filament slot. parts: [{ name, filament, soup }]
// (closed triangle soups). Plain 3MF components + Metadata/model_settings.config: OrcaSlicer/Bambu Studio load
// every component as a part (volume) of the object and read each part's name and extruder from the config.
// Returns { out: zip bytes, parts: the parts written }.
export function parts3MF(name, soups) {
  const parts = soups.map((p) => {
    const w = weld(p.soup, soupIndex(p.soup));
    return { name: p.name, filament: p.filament, pos: w.pos, tri: w.tri };
  });
  if (!parts.length) throw new Error("No parts to export.");
  const objs = [], comps = [], cfg = [], kept = [], parent = parts.length + 1;
  parts.forEach((p, k) => {
    const id = k + 1, v = [], t = [];
    for (let i = 0; i < p.pos.length; i += 3) v.push(`<vertex x="${num(p.pos[i])}" y="${num(p.pos[i+1])}" z="${num(p.pos[i+2])}"/>`);
    for (let i = 0; i < p.tri.length; i += 3) if (p.tri[i] !== p.tri[i+1] && p.tri[i+1] !== p.tri[i+2] && p.tri[i] !== p.tri[i+2])
      t.push(`<triangle v1="${p.tri[i]}" v2="${p.tri[i+1]}" v3="${p.tri[i+2]}"/>`);
    if (!t.length) return; // OrcaSlicer rejects the whole file if any part has no triangles
    objs.push(`  <object id="${id}" type="model" name="${xmlEsc(p.name)}">\n   <mesh>\n    <vertices>\n${v.join("\n")}\n    </vertices>\n    <triangles>\n${t.join("\n")}\n    </triangles>\n   </mesh>\n  </object>`);
    kept.push(p);
    comps.push(`    <component objectid="${id}"/>`);
    cfg.push(`    <part id="${id}" subtype="normal_part">\n      <metadata key="name" value="${xmlEsc(p.name)}"/>\n      <metadata key="extruder" value="${p.filament}"/>\n    </part>`);
  });
  if (!kept.length) throw new Error("No parts with printable triangles to export.");
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <metadata name="Application">MeshSplitter</metadata>
 <resources>
${objs.join("\n")}
  <object id="${parent}" type="model" name="${xmlEsc(name)}">
   <components>
${comps.join("\n")}
   </components>
  </object>
 </resources>
 <build>
  <item objectid="${parent}"/>
 </build>
</model>`;
  const config = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <object id="${parent}">
    <metadata key="name" value="${xmlEsc(name)}"/>
    <metadata key="extruder" value="${kept[0].filament}"/>
${cfg.join("\n")}
  </object>
</config>`;
  const out = zipSync({
    "[Content_Types].xml": CONTENT_TYPES('<Default Extension="config" ContentType="text/xml"/>'),
    "_rels/.rels": RELS(),
    "3D/3dmodel.model": strToU8(model),
    "Metadata/model_settings.config": strToU8(config),
  }, { level: 6 });
  return { out, parts: kept };
}

// Pieces laid out on plates, as an OrcaSlicer / Bambu Studio project: each piece its own object (one part, on its
// filament) at its place on its plate, the plates listed in Metadata/model_settings.config the way those slicers write
// them, and the printer settings in Metadata/project_settings.config, so opening the file (File > Open, or Open as
// project) keeps every plate and position. pieces: [{ name, filament, soup (closed, in its plate's bed coordinates),
// plate (0-based) }]. opts.bed: { w, d } (mm); opts.settings: the project settings (JSON object) to write.
// Returns { out: zip bytes, plates: number of plates }.
export const PLATE_GAP = 1 / 5; // OrcaSlicer's LOGICAL_PART_PLATE_GAP: plates sit 1.2 bed widths apart
export function plateOrigin(k, n, bed) { // PartPlateList::compute_shape_position
  const root = Math.sqrt(Math.max(1, n)), cols = Math.round(root) + (root > Math.round(root) ? 1 : 0);
  return [(k % cols) * bed.w * (1 + PLATE_GAP), -Math.floor(k / cols) * bed.d * (1 + PLATE_GAP)];
}
// Project settings (settings: a full OrcaSlicer config with one filament, keys: its per-filament settings) for
// filament slots 1..top, each filament in colors[slot] when given.
export function withFilaments(settings, keys, top, colors = {}) {
  const s = { ...settings };
  for (const k of keys) if (Array.isArray(s[k])) s[k] = Array(top).fill(s[k][0]);
  s.filament_colour = Array.from({ length: top }, (_, j) => colors[j + 1] || "#F2F2F2");
  return s;
}
export function plates3MF(name, pieces, opts = {}) {
  const bed = opts.bed || { w: 256, d: 256 }, n = Math.max(1, ...pieces.map((p) => p.plate + 1));
  const objs = [], items = [], cfg = [], byPlate = Array.from({ length: n }, () => []);
  let id = 1;
  for (const p of pieces) {
    const w = weld(p.soup, soupIndex(p.soup)), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < w.pos.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], w.pos[i+c]); hi[c] = Math.max(hi[c], w.pos[i+c]); }
    const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]], v = [], t = [];
    for (let i = 0; i < w.pos.length; i += 3) v.push(`<vertex x="${num(w.pos[i] - c[0])}" y="${num(w.pos[i+1] - c[1])}" z="${num(w.pos[i+2] - c[2])}"/>`);
    for (let i = 0; i < w.tri.length; i += 3) if (w.tri[i] !== w.tri[i+1] && w.tri[i+1] !== w.tri[i+2] && w.tri[i] !== w.tri[i+2])
      t.push(`<triangle v1="${w.tri[i]}" v2="${w.tri[i+1]}" v3="${w.tri[i+2]}"/>`);
    if (!t.length) continue;
    const mesh = id, obj = id + 1; id += 2;
    const [ox, oy] = opts.local ? [0, 0] : plateOrigin(p.plate, n, bed); // local: each piece where it is on its own plate
    objs.push(`  <object id="${mesh}" type="model">\n   <mesh>\n    <vertices>\n${v.join("\n")}\n    </vertices>\n    <triangles>\n${t.join("\n")}\n    </triangles>\n   </mesh>\n  </object>`);
    objs.push(`  <object id="${obj}" type="model" name="${xmlEsc(p.name)}">\n   <components>\n    <component objectid="${mesh}"/>\n   </components>\n  </object>`);
    items.push(`  <item objectid="${obj}" transform="1 0 0 0 1 0 0 0 1 ${num(c[0] + ox)} ${num(c[1] + oy)} ${num(c[2])}" printable="1"/>`);
    cfg.push(`  <object id="${obj}">\n    <metadata key="name" value="${xmlEsc(p.name)}"/>\n    <metadata key="extruder" value="${p.filament}"/>\n    <part id="${mesh}" subtype="normal_part">\n      <metadata key="name" value="${xmlEsc(p.name)}"/>\n      <metadata key="extruder" value="${p.filament}"/>\n    </part>\n  </object>`);
    byPlate[p.plate].push(obj);
  }
  if (!items.length) throw new Error("No pieces with printable triangles to export.");
  const plates = byPlate.map((ids, k) => `  <plate>\n    <metadata key="plater_id" value="${k + 1}"/>\n    <metadata key="plater_name" value=""/>\n    <metadata key="locked" value="false"/>\n` +
    ids.map((o) => `    <model_instance>\n      <metadata key="object_id" value="${o}"/>\n      <metadata key="instance_id" value="0"/>\n      <metadata key="identify_id" value="${o}"/>\n    </model_instance>\n`).join("") + "  </plate>");
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <metadata name="Application">MeshSplitter</metadata>
 <metadata name="Title">${xmlEsc(name)}</metadata>
 <resources>
${objs.join("\n")}
 </resources>
 <build>
${items.join("\n")}
 </build>
</model>`;
  const config = `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${cfg.join("\n")}\n${plates.join("\n")}\n</config>`;
  const files = {
    "[Content_Types].xml": CONTENT_TYPES('<Default Extension="config" ContentType="text/xml"/>'),
    "_rels/.rels": RELS(),
    "3D/3dmodel.model": strToU8(model),
    "Metadata/model_settings.config": strToU8(config),
  };
  if (opts.settings) files["Metadata/project_settings.config"] = strToU8(JSON.stringify(opts.settings, null, 4));
  return { out: zipSync(files, { level: 6 }), plates: n };
}
