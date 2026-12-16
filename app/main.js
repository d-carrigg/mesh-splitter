import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import { Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";
import { zipSync } from "fflate";
import * as core from "./core.js";
import { html, trusted, setHTML } from "./html.js";
import { createHome } from "./home.js";
import { PALETTE, UNASSIGNED_COLOR, weld, soupIndex, paintCode, stlBinary, safeName as safe } from "./core.js";

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const $ = (id) => document.getElementById(id);
const ICONS = {
  cut: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
  connector: '<path d="M8.5 15.4 2 18l10 4 10-4-6.5-2.6"/><path d="M8.5 4.5v12.5a3.5 1.6 0 0 0 7 0V4.5"/><ellipse cx="12" cy="4.5" rx="3.5" ry="1.6"/>',
  pin: '<path d="M9 14V4h6v10"/><path d="M4 14h16v6H4z"/>',
  orbit: '<path d="M16.5 7.5C15.6 4.2 14 2 12 2 9.2 2 7 6.5 7 12s2.2 10 5 10c.3 0 .7-.1 1-.2"/><path d="m15.2 13.7 3.8 1.9-1.9 3.8"/><path d="M19 15.6c-1.8.9-4.3 1.4-7 1.4-5.5 0-10-2.2-10-5s4.5-5 10-5c4.8 0 8.9 1.7 9.8 4"/>',
  seed: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  fill: '<path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z"/><path d="m5 2 5 5"/><path d="M2 13h15"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z"/>',
  brush: '<path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/>',
  pick: '<path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"/>',
  open: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 15-6.7l3 2.7"/>',
  frame: '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  merge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M9.9 4.24A9 9 0 0 1 12 4c6.5 0 10 8 10 8a18 18 0 0 1-2.16 3.19"/><path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/><path d="m2 2 20 20"/>',
  solo: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  segment: '<path d="M16 3h5v5"/><path d="M8 3H3v5"/><path d="M12 22v-8.3a4 4 0 0 0-1.17-2.87L3 3"/><path d="m15 9 6-6"/>',
  smooth: '<path d="M2 12c2-5 4-5 6 0s4 5 6 0 4-5 6 0"/>',
  shells: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
  auto: '<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3"/><path d="M5 6v4M19 14v4M10 2v2M7 8H3M21 16h-4M11 3H9"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1a1.6 1.6 0 0 1 1.7-1.7h2c3 0 5.5-2.5 5.5-5.5C22 6 17.5 2 12 2z"/>',
  package: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>',
  reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  replace: '<path d="M21 3v5h-5"/><path d="M3 21v-5h5"/><path d="M20.5 8A9 9 0 0 0 4.6 6.6"/><path d="M3.5 16a9 9 0 0 0 15.9 1.4"/>',
  sparkle: '<path d="M9.94 14.06 4 20M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1"/><circle cx="12" cy="12" r="2.5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7z"/>',
  text: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  scale: '<path d="M21 3h-6M21 3v6M21 3l-7 7"/><path d="M3 21h6M3 21v-6M3 21l7-7"/>',
  reach: '<path d="M4 20 12 12"/><path d="M12 12l6-6"/><path d="M14 5h5v5"/><circle cx="4" cy="20" r="1.5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  unlink: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/><path d="M3 3l18 18"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  joint: '<path d="M12 2v20" stroke-dasharray="2 2"/><path d="M17 11.5c2.5.6 4 1.5 4 2.5 0 2.2-4 4-9 4s-9-1.8-9-4c0-1.5 1.8-2.8 4.5-3.5"/><path d="m14 9 3 2.5-3 2.5"/>',
  move: '<path d="M12 2v20M2 12h20"/><path d="m9 5 3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/>',
  load: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
};
const icon = (n) => trusted(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`);

// ---------------------------------------------------------------- state
const S = {
  name: "", source: null,          // {type:'stl'} | {type:'3mf', files, meshes:[{file,objectId,triStart,triCount}]}
  pos: null, tri: null, nF: 0, nV: 0,
  G: null,                         // face graph
  labels: null,                    // Int32Array part index per face
  parts: [],                       // {name,color,filament,seeds:[face],visible}
  active: 0, tool: "seed", hist: { past: [], future: [] },
};

// ---------------------------------------------------------------- three setup
const view = $("view");
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(window.devicePixelRatio);
view.prepend(renderer.domElement); // first: "#view canvas" is the editor's (the home screen has its own)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x5C5C63);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 10000);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;
scene.add(new THREE.HemisphereLight(0xffffff, 0x404050, 1.6));
const key = new THREE.DirectionalLight(0xffffff, 1.6); camera.add(key); key.position.set(1, 2, 3);
scene.add(camera);
const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.0, side: THREE.DoubleSide });
let mesh = null, seedGroup = new THREE.Group(), brushRing = null;
scene.add(seedGroup);

function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h); camera.aspect = w / h;
  if (camera.view?.enabled) camera.setViewOffset(w, h, camera.view.offsetX, 0, w, h);
  camera.updateProjectionMatrix(); render();
}
function render() { renderer.render(scene, camera); }
controls.addEventListener("change", render);
window.addEventListener("resize", resize);

// ---------------------------------------------------------------- loading
function busy(on) { $("busy").style.display = on ? "flex" : "none"; }
function later(fn) { busy(true); setTimeout(() => { try { fn(); } catch (e) { console.error(e); alert(e.message); } finally { busy(false); } }, 30); }

async function loadArrayBuffer(name, buf) {
  const ext = name.toLowerCase().split(".").pop();
  let raw;
  if (ext === "stl") { const pos = core.parseSTL(buf); raw = { pos, tri: soupIndex(pos), source: { type: "stl" } }; }
  else if (ext === "3mf") raw = parse3MF(buf);
  else throw new Error("Unsupported file type: " + ext);
  loadRaw(name, raw);
}
// raw = { pos, tri, source }: also the entry point for meshes handed over by the OrcaSlicer plugin
function loadRaw(name, raw) {
  Object.assign(S, core.newSplit(name, raw), { hist: { past: [], future: [] }, conns: [] });
  buildMesh();
  updatePlate();
  frame();
  refreshUI();
  const bb = S.G.bbox;
  $("fileName").textContent = name; $("fileBtn").title = `${name}: open another model, recent files, sessions`;
  $("fileInfo").textContent = `${S.nF.toLocaleString()} faces · ${S.G.shells} shell${S.G.shells > 1 ? "s" : ""} · ` +
    `${(bb[3]-bb[0]).toFixed(0)}×${(bb[4]-bb[1]).toFixed(0)}×${(bb[5]-bb[2]).toFixed(0)} mm`;
  setHome(null);
  $("brushR").max = (S.G.diag * 0.15).toFixed(1);
  if (+$("brushR").value > +$("brushR").max) $("brushR").value = (S.G.diag * 0.02).toFixed(1);
  syncSliders();
  lastActive = -1;
  setPrintAs(initialPrintAs(), false);
  S.loadedSplit = null;
  if (S.parts.length > 2) { // already split (an OrcaSlicer object with several parts, a multi-part 3MF): keep its parts,
    // unless they are still the ones the last session on this file started from: then that session's edits come back
    dropEmptyParts();
    S.loadedSplit = String(fullHash());
    if (!restoreAutosave(S.loadedSplit)) {
      refreshUI(); updateColors();
      status(`Loaded ${S.parts.length - 1} parts${S.capsRemoved ? ", joined at their cuts" : ""}`);
    }
  } else if (!restoreAutosave() && S.nF >= 200) { autoSplit(0, true); S.hist = { past: [], future: [] }; refreshUI(); }
  const fixes = [S.refined && `split long edges (+${S.refined.toLocaleString()} faces) so creases show`, S.flipped && `turned ${S.flipped} inside-out shell${S.flipped > 1 ? "s" : ""} right side out`].filter(Boolean);
  if (fixes.length) status(`${$("status").textContent} · On open: ${fixes.join("; ")}`);
}

// The splitting algorithm lives in core.js (shared with the command line); these wrap it with the UI's
// settings, undo and display.
const parse3MF = (buf) => core.parse3MF(buf, (t) => new DOMParser().parseFromString(t, "application/xml"));
const creaseStep = () => +$("lambda").value;
const smoothIters = () => +$("smooth").value;
const grow = (sources, mask, step) => core.grow(S.G, sources, mask, step, smoothIters());
const meshChanged = (tri0) => { if (S.tri !== tri0) buildMesh(); }; // boundary smoothing replaced the mesh

// opts.snap: undo snapshot to push instead of the current state; opts.only: re-grow just these parts
// (and Unassigned) from their seeds, leaving every other part as it is.
function segmentFromSeeds(opts = {}) {
  const snap = opts.snap || snapshot(), tri0 = S.tri;
  let r;
  try { r = core.segmentFromSeeds(S, { only: opts.only, step: creaseStep(), smooth: smoothIters() }); } catch (e) { alert(e.message); return; }
  pushUndo(snap); meshChanged(tri0);
  afterEdit(`Segmented ${r.faces.toLocaleString()} faces into ${r.parts} part(s)`);
}

function autoSplit(k, scopeAll = false) {
  const scope = !scopeAll && $("autoScope").checked ? S.active : -1;
  const snap = snapshot(), tri0 = S.tri;
  let n;
  try { n = core.autoSplit(S, k, { scope, step: creaseStep(), smooth: smoothIters() }); } catch (e) { alert(e.message); return; }
  pushUndo(snap); meshChanged(tri0);
  afterEdit(`Auto split into ${n} part${n === 1 ? "" : "s"}`);
}

function splitShells() {
  const snap = snapshot();
  try { core.splitShells(S); } catch (e) { alert(e.message); return; }
  pushUndo(snap);
  afterEdit(`Split into ${S.parts.length - 1} shell part(s)`);
}

// Moving faces between parts a and b would change a cut piece's solid: one is a piece and the other isn't a piece of
// the same cut part. Pieces' faces only color them, so paint pieces onto each other, or paint before cutting.
const leavesSolid = (a, b) => { const p = S.parts[a]?.solid, q = S.parts[b]?.solid; return (!!p || !!q) && p?.fam !== q?.fam; };
const PAINT_PIECE = "A cut piece keeps its shape: paint it only onto another piece of the same part. To color part of a piece, paint before Split to fit or Cut (Undo the cut first).";
let paintBlocked = false;

// Flood within the clicked face's part, stopping at concave creases sharper than the angle.
function fillFrom(f0) {
  const G = S.G, from = S.labels[f0], T = +$("fillAng").value;
  let to = S.active;
  if (to === from ? !!S.parts[from]?.solid : leavesSolid(from, to)) { status(PAINT_PIECE); return; }
  pushUndo();
  if (to === from) { S.parts.push(newPart()); to = S.parts.length - 1; S.active = to; }
  const seen = new Uint8Array(S.nF), stack = [f0]; seen[f0] = 1; let n = 0;
  while (stack.length) {
    const f = stack.pop(); S.labels[f] = to; n++;
    for (let k = G.adjS[f]; k < G.adjS[f + 1]; k++) {
      const g = G.adjN[k], e = G.adjE[k];
      if (seen[g] || S.labels[g] !== from) continue;
      if (G.concave[e] && G.theta[e] > T) continue;
      seen[g] = 1; stack.push(g);
    }
  }
  dropEmptyParts();
  afterEdit(`Filled ${n.toLocaleString()} faces into ${S.parts[S.active].name}` + (paintedAcross() ? ". Painting across a cut colors the faces but doesn't move the cut." : ""));
}

// Brush: faces connected to the hit face whose centroid is within r of the hit point.
function brushAt(f0, p, to) {
  const G = S.G, r2 = (+$("brushR").value) ** 2, stack = [f0], seen = new Set([f0]);
  let changed = false;
  while (stack.length) {
    const f = stack.pop();
    if (S.labels[f] !== to) { if (leavesSolid(S.labels[f], to)) paintBlocked = true; else { S.labels[f] = to; changed = true; } }
    for (let k = G.adjS[f]; k < G.adjS[f + 1]; k++) {
      const g = G.adjN[k]; if (seen.has(g)) continue; seen.add(g);
      const dx = G.cen[3*g]-p.x, dy = G.cen[3*g+1]-p.y, dz = G.cen[3*g+2]-p.z;
      if (dx*dx + dy*dy + dz*dz <= r2) stack.push(g);
    }
  }
  return changed;
}

// ---------------------------------------------------------------- parts
const newPart = (o = {}) => core.newPart(S, o);
const dropEmptyParts = () => core.dropEmptyParts(S);
const partCounts = () => core.partCounts(S);
// Whether part i is in the model: it has faces, a replacement, or is a piece (one inside the model has no faces).
const partThere = (i, cnt = partCounts()) => cnt[i] > 0 || hasRep(S.parts[i]) || !!S.parts[i]?.solid;

function snapshot() { return { printAs: S.printAs, labels: S.labels.slice(), parts: JSON.parse(JSON.stringify(S.parts)), conns: JSON.parse(JSON.stringify(S.conns || [])), keys: S.parts.map(rowKey), active: S.active, mesh: [S.pos, S.tri, S.G] }; }
function pushUndo(snap = snapshot()) {
  S.hist.past.push(snap); S.hist.future = [];
  if (S.hist.past.length > 40) S.hist.past.shift();
}
function travel(from, to, msg) {
  const u = from.pop(); if (!u) return;
  to.push(snapshot());
  S.labels = u.labels; S.parts = u.parts; S.conns = u.conns || []; S.active = u.active;
  u.keys?.forEach((k, i) => rowKeys.set(u.parts[i], k)); // undo/redo keeps each part's row, so only real changes animate
  if (u.mesh && u.mesh[1] !== S.tri) setMesh(...u.mesh); // undo/redo across a cut or a boundary smoothing
  if (u.printAs && u.printAs !== S.printAs) setPrintAs(u.printAs); // Split to fit and Cut switch to Parts (after the mesh, which the labels are for)
  afterEdit(msg);
}
const undo = () => { closeFlow(); travel(S.hist.past, S.hist.future, "Undone"); };
const redo = () => { closeFlow(); travel(S.hist.future, S.hist.past, "Redone"); };

function afterEdit(msg) { updateColors(); applyXf(); updateVisibility(); syncReps(); drawSeeds(); refreshUI(); autosave(); if (msg) status(msg); }

// Unassigned faces (one connected patch from f0, or all) go to the parts touching them, grown from the border.
function fillUnassigned(f0 = -1) {
  const G = S.G, mask = new Uint8Array(S.nF);
  if (f0 >= 0) { const st = [f0]; mask[f0] = 1; while (st.length) { const f = st.pop(); for (let k = G.adjS[f]; k < G.adjS[f + 1]; k++) { const g = G.adjN[k]; if (!mask[g] && S.labels[g] === 0) { mask[g] = 1; st.push(g); } } } }
  else for (let f = 0; f < S.nF; f++) if (S.labels[f] === 0) mask[f] = 1;
  const src = [];
  for (let f = 0; f < S.nF; f++) if (mask[f]) for (let k = G.adjS[f]; k < G.adjS[f + 1]; k++) { const l = S.labels[G.adjN[k]]; if (l > 0) src.push([f, l]); }
  if (!src.length) { status("Nothing touching it to fill from"); return; }
  pushUndo();
  const lab = grow(src, mask, creaseStep()).lab;
  let n = 0; for (let f = 0; f < S.nF; f++) if (mask[f] && lab[f] > 0) { S.labels[f] = lab[f]; n++; }
  afterEdit(`Filled ${n.toLocaleString()} unassigned faces into the parts around them`);
}

// Deleting a part hands its faces to the touching parts (grown from the shared border, so a part touching
// two others splits along its creases). Touching only Unassigned, or a separate shell: nearest part.
function deletePart(i) {
  if (i <= 0) return;
  if (S.parts[i].solid) { // a piece goes into a piece it joins with (one that shares a whole cut face)
    const snap = snapshot(), fam = S.parts[i].solid.fam;
    const into = S.parts.findIndex((p, j) => j > 0 && j !== i && p.solid?.fam === fam && core.mergeSolids(S, [j, i]));
    if (into < 0) return status(`${S.parts[i].name} joins no other piece in one closed part, so it stays. Merge it into a piece it shares a whole cut face with.`);
    pushUndo(snap);
    const g = S.parts[i].uid, u = g ? uidOf(into) : null, to = (x) => (x === g ? u : x); // its connectors go with it
    if (g) S.conns = (S.conns || []).map((c) => ({ ...c, a: to(c.a), b: to(c.b), peg: c.peg && to(c.peg) })).filter((c) => c.a !== c.b);
    for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) S.labels[f] = into;
    for (let f = 0; f < S.nF; f++) { const l = S.labels[f]; if (l > i) S.labels[f] = l - 1; }
    const [p] = S.parts.splice(i, 1); S.active = into > i ? into - 1 : into;
    return afterEdit(`Deleted ${p.name}, merged into ${S.parts[S.active].name}`);
  }
  pushUndo();
  const G = S.G, mask = new Uint8Array(S.nF), src = [], srcU = [];
  let n = 0, cx = 0, cy = 0, cz = 0;
  for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) { mask[f] = 1; n++; cx += G.cen[3*f]; cy += G.cen[3*f+1]; cz += G.cen[3*f+2]; }
  for (let f = 0; f < S.nF; f++) if (mask[f]) for (let k = G.adjS[f]; k < G.adjS[f + 1]; k++) {
    const g = G.adjN[k], l = S.labels[g]; if (l === i) continue;
    (l > 0 ? src : srcU).push([f, l]);
  }
  let to = src.length ? src : srcU;
  if (!src.length && n) { // no touching part: nearest face of another part
    cx /= n; cy /= n; cz /= n; let best = -1, bd = Infinity;
    for (let f = 0; f < S.nF; f++) { const l = S.labels[f]; if (l <= 0 || l === i) continue;
      const d = (G.cen[3*f]-cx)**2 + (G.cen[3*f+1]-cy)**2 + (G.cen[3*f+2]-cz)**2; if (d < bd) { bd = d; best = l; } }
    if (best > 0) to = [[[...mask.keys()].find((f) => mask[f]), best]];
  }
  if (n && to.length) {
    const lab = grow(to, mask, creaseStep()).lab;
    for (let f = 0; f < S.nF; f++) if (mask[f]) S.labels[f] = lab[f] >= 0 ? lab[f] : 0;
  } else for (let f = 0; f < S.nF; f++) if (mask[f]) S.labels[f] = 0;
  const got = new Map(); for (let f = 0; f < S.nF; f++) if (mask[f]) got.set(S.labels[f], (got.get(S.labels[f]) || 0) + 1);
  const into = [...got].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  for (let f = 0; f < S.nF; f++) { const l = S.labels[f]; if (l > i) S.labels[f] = l - 1; }
  const [p] = S.parts.splice(i, 1);
  S.active = into > i ? into - 1 : into;
  afterEdit(into > 0 ? `Deleted ${p.name}, merged into ${S.parts[S.active].name}` : `Deleted ${p.name}`);
}
// ---------------------------------------------------------------- delete geometry / close holes
// Delete geometry takes a part's faces out of the model itself (the merge-delete above keeps them). Where it touched
// other parts it leaves holes in them; with `close` on (the default) each hole gets a patch that follows the surface
// around it (patchRings, as Fill uses), made of real faces of the part around the hole. closeHoles does the same for
// holes already in the mesh, so a hole left open can be closed later.
function clearMeshCaches() { twinCache = { key: null, map: null }; loopCache.clear(); patchCache.clear(); pocketCache.clear(); healCache.clear(); seamCache = { key: "", list: [] }; insideCache.clear(); linkCache.clear(); }
// Holes: boundary loops of the whole mesh (edges with one face), as [{ lp, own }] with own the part with most of its edges.
function meshHoles() {
  const m = meshOf(() => true); if (!m) return [];
  const tw = twinLabels(fullHash()), nV = S.nV;
  return m.loopList.map((lp) => {
    const c = new Map(); for (const [a, b] of lp) { const l = tw.get(a * nV + b); c.set(l, (c.get(l) || 0) + 1); }
    return { lp, own: [...c].sort((x, y) => y[1] - x[1])[0][0] };
  });
}
// Close holes with new faces of the part around each. which(hole) picks the holes. Returns the number closed.
function closeHoleFaces(which = () => true) {
  const holes = meshHoles().filter(which); if (!holes.length) return 0;
  const hash = fullHash(), P = Array.from(S.pos), T = Array.from(S.tri), L = Array.from(S.labels);
  for (const { lp, own } of holes) {
    const at = new Map(), keyOf = (x, y, z) => `${x},${y},${z}`;
    for (const [a] of lp) at.set(keyOf(S.pos[3*a], S.pos[3*a+1], S.pos[3*a+2]), a);
    const ring0 = new Float32Array(3 * lp.length); lp.forEach(([a], j) => { ring0[3*j] = S.pos[3*a]; ring0[3*j+1] = S.pos[3*a+1]; ring0[3*j+2] = S.pos[3*a+2]; });
    const R = patchRings(lp, own > 0 ? own : -1, hash), out = [];
    ringTris([ring0, ...R.rings], R.c, false, out);
    const F = Float32Array.from(out), vid = (o) => { // loop points keep their vertex, so the patch is joined to the part
      const k = keyOf(F[o], F[o+1], F[o+2]); let v = at.get(k);
      if (v === undefined) { v = P.length / 3; P.push(F[o], F[o+1], F[o+2]); at.set(k, v); }
      return v;
    };
    for (let o = 0; o < F.length; o += 9) {
      const a = vid(o), b = vid(o + 3), c = vid(o + 6); if (a === b || b === c || a === c) continue;
      T.push(a, b, c); L.push(Math.max(0, own));
    }
  }
  setMesh(Float32Array.from(P), Uint32Array.from(T)); S.labels = Int32Array.from(L); clearMeshCaches();
  return holes.length;
}
function closeHoles(i = -1) { // i > 0: only the holes in part i
  const before = snapshot(), n = closeHoleFaces((h) => i <= 0 || h.own === i);
  if (!n) { status(i > 0 ? `${S.parts[i].name} has no holes` : "No holes in the model"); return; }
  pushUndo(before);
  afterEdit(`Closed ${n} hole${n > 1 ? "s" : ""}${i > 0 ? ` in ${S.parts[i].name}` : ""}`);
}
const holesIn = (i) => (S.G ? meshHoles().filter((h) => i < 0 || h.own === i).length : 0);
function deleteGeometry(js, close = true) {
  js = [...new Set(js)].filter((j) => j > 0 && S.parts[j]);
  if (!js.length) return;
  const gone = new Set(js), keep = []; for (let f = 0; f < S.nF; f++) if (!gone.has(S.labels[f])) keep.push(f);
  if (!keep.length) { status("Can't delete every part: nothing would be left"); return; }
  const before = snapshot(), names = js.map((j) => S.parts[j].name);
  // the deleted faces' vertices: a hole through one of them is a hole the delete opened
  const rim = new Set(); for (let f = 0; f < S.nF; f++) if (gone.has(S.labels[f])) for (let c = 0; c < 3; c++) rim.add(S.tri[3*f+c]);
  // compact the kept faces and their vertices; part indexes shift down past the deleted ones
  const vmap = new Int32Array(S.nV).fill(-1), P = [], T = [], newF = new Int32Array(S.nF).fill(-1), shift = new Int32Array(S.parts.length);
  for (let l = 0, d = 0; l < S.parts.length; l++) { if (gone.has(l)) { d++; shift[l] = -1; } else shift[l] = l - d; }
  const rimNew = new Set();
  keep.forEach((f, k) => {
    newF[f] = k;
    for (let c = 0; c < 3; c++) {
      const v = S.tri[3*f+c];
      if (vmap[v] < 0) { vmap[v] = P.length / 3; P.push(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]); if (rim.has(v)) rimNew.add(vmap[v]); }
      T.push(vmap[v]);
    }
  });
  const labels = Int32Array.from(keep, (f) => shift[S.labels[f]]);
  const uids = new Set(js.map((j) => S.parts[j].uid).filter(Boolean));
  S.parts = S.parts.filter((_, l) => !gone.has(l));
  for (const p of S.parts) { // seeds are face indexes; links to a deleted part go
    p.seeds = p.seeds.map((f) => newF[f]).filter((f) => f >= 0);
    if (p.follow && uids.has(p.follow.to)) delete p.follow;
    if (p.reach && uids.has(p.reach.to)) { delete p.reach; if (p.xf) { delete p.xf.m; delete p.xf.rig; } }
    if (p.hold && (uids.has(p.hold.a) || uids.has(p.hold.b))) { delete p.hold; if (p.xf) { delete p.xf.m; delete p.xf.rig; } }
  }
  mergeSel.clear(); S.active = 0;
  setMesh(Float32Array.from(P), Uint32Array.from(T)); S.labels = labels; clearMeshCaches();
  const n = close ? closeHoleFaces((h) => h.lp.some(([a]) => rimNew.has(a))) : 0;
  pushUndo(before);
  const what = names.length > 1 ? `${names.length} parts` : names[0];
  afterEdit(close ? `Deleted ${what} from the model${n ? `; closed ${n} hole${n > 1 ? "s" : ""} it left` : ""}` : `Deleted ${what} from the model; holes left open (right-click > Close holes)`);
}
// Crease snapping and boundary anti-aliasing: see core.js.
const snapCreases = (mask = null) => core.snapCreases(S, mask, smoothIters());
function smoothCut(mask = null) { const tri0 = S.tri, n = core.smoothCut(S, mask); meshChanged(tri0); return n; }
function setMesh(pos, tri, G = null) { core.setMesh(S, pos, tri, G); buildMesh(); }
function smoothBoundaries() {
  const before = snapshot(), n = snapCreases() + smoothCut();
  if (!n) { status("No boundaries to smooth"); return; }
  pushUndo(before);
  afterEdit(`Smoothed boundaries: split ${n.toLocaleString()} faces`);
}

// ---------------------------------------------------------------- mesh display
// Shading: a vertex's normal is averaged over its faces, except where that average is more than ~37° off the face's own
// normal (a box edge): there the face's normal is used, so flat faces next to sharp edges stay flat.
const SMOOTH_COS = 0.8;
function buildMesh() {
  if (mesh) { scene.remove(mesh); mesh.geometry.disposeBoundsTree?.(); mesh.geometry.dispose(); }
  if (fillMesh) { scene.remove(fillMesh); fillMesh.geometry.dispose(); fillMesh = null; } // its parts may be gone (another model)
  const { pos, tri, nF, G } = S;
  // smooth vertex normals for shading
  const vn = new Float32Array(pos.length);
  for (let f = 0; f < nF; f++) for (let c = 0; c < 3; c++) { const v = tri[3*f+c]; for (let k = 0; k < 3; k++) vn[3*v+k] += G.nrm[3*f+k] * G.area[f]; }
  const P = new Float32Array(nF * 9), N = new Float32Array(nF * 9);
  for (let f = 0; f < nF; f++) for (let c = 0; c < 3; c++) {
    const v = tri[3*f+c];
    let nx = vn[3*v], ny = vn[3*v+1], nz = vn[3*v+2];
    // fall back to the face normal across sharp edges
    if (nx*G.nrm[3*f] + ny*G.nrm[3*f+1] + nz*G.nrm[3*f+2] < SMOOTH_COS * Math.hypot(nx, ny, nz)) { nx = G.nrm[3*f]; ny = G.nrm[3*f+1]; nz = G.nrm[3*f+2]; }
    const l = Math.hypot(nx, ny, nz) || 1;
    for (let k = 0; k < 3; k++) P[9*f+3*c+k] = pos[3*v+k];
    N[9*f+3*c] = nx/l; N[9*f+3*c+1] = ny/l; N[9*f+3*c+2] = nz/l;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(nF * 9), 3));
  mesh = new THREE.Mesh(geo, material);
  mesh.userData.P0 = P.slice(); mesh.userData.N0 = N.slice();
  scene.add(mesh);
  xfKey = "";
  updateColors(); applyXf(); updateVisibility();
}

// ---------------------------------------------------------------- per-part transforms
// part.xf = { s:[sx,sy,sz], r:[rx,ry,rz] deg (XYZ euler), t:[tx,ty,tz] mm, c:[pivot] }. Display and Part STLs only:
// the painted 3MF is one mesh, so it keeps the original geometry.
// x.st = { k: factor, p: pivot, a: unit axis (original coords) } stretches the part along its length from its joint
// before the rest of the transform (see Stretch below).
const isIdXf = (x) => !x || (!x.m && !(x.st && x.st.k !== 1) && x.s.every((v) => v === 1) && x.r.every((v) => v === 0) && x.t.every((v) => v === 0));
function xfMatrix(p) {
  const x = p?.xf; if (isIdXf(x)) return null;
  const B = baseMatrix(x);
  return x.st && x.st.k !== 1 ? B.multiply(stretchMatrix(x.st)) : B;
}
function baseMatrix(x) { // the transform without the stretch: Reach's matrix, or scale/rotate/move about the pivot
  if (x.m) return new THREE.Matrix4().fromArray(x.m); // set by Reach (rotation + stretch along the arm)
  const c = new THREE.Vector3(...x.c);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...x.r.map((d) => d * Math.PI / 180), "XYZ"));
  return new THREE.Matrix4().compose(c.clone().add(new THREE.Vector3(...x.t)), q, new THREE.Vector3(...x.s))
    .multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
}
function partBox(i) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) for (let c = 0; c < 3; c++) {
    const v = S.tri[3*f+c]; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], S.pos[3*v+k]); b[k+3] = Math.max(b[k+3], S.pos[3*v+k]); }
  }
  return isFinite(b[0]) ? b : solidBox(i, null) || b;
}
// Box of piece i's solid (for a piece with no faces), after matrix M, or null.
function solidBox(i, M) {
  const v = S.parts[i]?.solid && solidSoup(i, false); if (!v) return null;
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], t = new V3();
  for (let o = 0; o < v.length; o += 3) { t.fromArray(v, o); if (M) t.applyMatrix4(M); for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], t.getComponent(k)); b[k+3] = Math.max(b[k+3], t.getComponent(k)); } }
  return b;
}
function ensureXf(i) {
  const p = S.parts[i];
  if (!p.xf) { const b = partBox(i); p.xf = { s: [1, 1, 1], r: [0, 0, 0], t: [0, 0, 0], c: [0, 1, 2].map((k) => isFinite(b[k]) ? (b[k] + b[k+3]) / 2 : 0) }; }
  return p.xf;
}
let xfKey = "";
function applyXf() {
  if (!mesh) return;
  const Ms = S.parts.map(xfMatrix), any = Ms.some(Boolean);
  const key = any ? JSON.stringify(S.parts.map((p) => [p.xf || 0, p.heal || 0, p.anchor || 0, p.fill || 0, p.trim || 0, p.visible !== false])) + "|" + fullHash() : "";
  if (key === xfKey) return;
  xfKey = key;
  const geo = mesh.geometry, P = geo.getAttribute("position").array, N = geo.getAttribute("normal").array, { P0, N0 } = mesh.userData;
  const Ns = Ms.map((m) => m && new THREE.Matrix3().getNormalMatrix(m));
  const v = new THREE.Vector3(), Hs = S.parts.map((_, i) => (Ms[i] ? healField(i) : null));
  for (let f = 0; f < S.nF; f++) {
    const m = Ms[S.labels[f]], nm = Ns[S.labels[f]], h = Hs[S.labels[f]], o = 9 * f;
    for (let k = 0; k < 9; k += 3) {
      if (!m) { for (let j = 0; j < 3; j++) { P[o+k+j] = P0[o+k+j]; N[o+k+j] = N0[o+k+j]; } continue; }
      v.set(P0[o+k], P0[o+k+1], P0[o+k+2]).applyMatrix4(m);
      if (h) { const vi = S.tri[3*f + k/3], w = h.w[vi]; if (w > 0) v.addScaledVector(h.d[h.near[vi]], w); }
      P[o+k] = v.x; P[o+k+1] = v.y; P[o+k+2] = v.z;
      v.set(N0[o+k], N0[o+k+1], N0[o+k+2]).applyMatrix3(nm).normalize(); N[o+k] = v.x; N[o+k+1] = v.y; N[o+k+2] = v.z;
    }
  }
  geo.getAttribute("position").needsUpdate = true; geo.getAttribute("normal").needsUpdate = true;
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  geo.disposeBoundsTree?.(); geo.computeBoundsTree();
  clearTrimMeshes(); // stale until the trim is redone; the part shows untrimmed meanwhile
  updateFillMesh();
  updateConnGhosts();
  scheduleHits();
  scheduleTrim();
}

// ---------------------------------------------------------------- collisions
// After a transform, parts that weren't touching in the original model but now pass through each other (a broom
// stick through the stone's handle) are listed on the part card, in the status bar and in Check. Parts that share a
// cut are skipped: they always touch at the cut (heal joint handles those).
let hits = [], hitTimer = 0, nbCache = { key: null, set: null };
function neighborPairs() {
  const key = `${S.nF}|${fullHash()}|${JSON.stringify(S.parts.map((p) => p.solid || 0))}`;
  if (nbCache.key === key) return nbCache.set;
  const at = Array.from({ length: S.nV }, () => null), set = new Set(), pair = (a, b) => set.add(Math.min(a, b) + "|" + Math.max(a, b));
  for (let f = 0; f < S.nF; f++) for (let c = 0; c < 3; c++) {
    const v = S.tri[3*f+c], l = S.labels[f];
    if (!at[v]) at[v] = [l]; else if (!at[v].includes(l)) { for (const o of at[v]) pair(o, l); at[v].push(l); }
  }
  // pieces of one cut part meet on their cut faces, which share no vertices (a piece inside the model has no faces)
  S.parts.forEach((p, a) => S.parts.forEach((q, b) => {
    if (b > a && p.solid && q.solid?.fam === p.solid.fam && p.solid.hs.some((h) => q.solid.hs.some((g) => samePlane(h, g)))) pair(a, b);
  }));
  nbCache = { key, set }; return set;
}
// opts.only: check only pairs with a part in this set; opts.gap: also count parts closer than gap mm;
// opts.cache: geometries of parts not in opts.live (or only), which don't change between calls (kept, not disposed).
function findHits(opts = {}) {
  if (!S.G) return [];
  const ch = changedParts(); if (!ch.size) return [];
  const nb = neighborPairs(), G = new Map(), cnt = partCounts(), gap = opts.gap || 0, only = opts.only;
  const geoOf = (i) => {
    if (opts.cache?.has(i) && !(opts.live || only)?.has(i)) return opts.cache.get(i);
    if (!G.has(i)) {
      const v = partSoup(i); let g = null;
      if (v?.length) { g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(v, 3)); g.computeBoundingBox(); g.computeBoundsTree(); }
      if (opts.cache && !(opts.live || only)?.has(i)) { opts.cache.set(i, g); return g; }
      G.set(i, g);
    }
    return G.get(i);
  };
  const ids = S.parts.map((p, i) => i).filter((i) => i > 0 && S.parts[i].visible !== false && partThere(i, cnt));
  const out = [], I = new THREE.Matrix4();
  for (const a of ids) for (const b of ids) {
    if (b <= a || (!ch.has(a) && !ch.has(b)) || nb.has(a + "|" + b) || (only && !only.has(a) && !only.has(b))) continue;
    const ga = geoOf(a), gb = geoOf(b);
    if (!ga || !gb || !ga.boundingBox.clone().expandByScalar(gap).intersectsBox(gb.boundingBox)) continue;
    if (ga.boundsTree.intersectsGeometry(gb, I) || (gap > 0 && ga.boundsTree.closestPointToGeometry(gb, I, {}, {}, 0, gap))) out.push([a, b]);
  }
  for (const g of G.values()) g?.disposeBoundsTree();
  return out;
}
const hitText = (h) => `${S.parts[h[0]].name} goes through ${S.parts[h[1]].name}`;
function scheduleHits() {
  clearTimeout(hitTimer);
  hitTimer = setTimeout(() => {
    try { const k = autoKey(); if (k && k !== lastAutoKey) { solveAutoStretch(); lastAutoKey = autoKey(); applyXf(); syncReps(); drawSeeds(); refreshUI(); autosave(); return; } } catch (e) { console.warn("auto stretch failed", e); }
    try { hits = findHits(); } catch (e) { console.warn("collision check failed", e); hits = []; }
    renderHitRow(S.active);
    if (hits.length) status(`${$("status").textContent.replace(/ · ⚠.*$/, "")} · ⚠ ${hits.map(hitText).join("; ")}`);
  }, 250);
}
function renderHitRow(i) {
  const row = $("hitRow"), mine = hits.filter((h) => h.includes(i));
  row.textContent = mine.length ? `⚠ Goes through ${mine.map((h) => S.parts[h[0] === i ? h[1] : h[0]].name).join(", ")}` : "";
}

// ---------------------------------------------------------------- heal joint
// part.heal = { r: blend mm }. After the part is moved/rotated, each vertex of its joint loop (the cut it turns at) is pulled
// to the neighbor's rim (the same loop at its original place) at the same angle about the joint axis; the pull fades
// to zero over r mm from the cut (cosine falloff), so the part stretches or squeezes to stay flush.
const healCache = new Map();
function healBase(i) { // geometry-only part: loop, rim angles, nearest loop vertex + distance for each part vertex
  const jk = bodyJoint(i)?.loopKey, key = `${i}|${S.nF}|${fullHash()}|${jk}`;
  if (healCache.has(key)) return healCache.get(key);
  if (healCache.size > 8) healCache.clear();
  const pm = meshOf((l) => l === i); let best = null, bl = -1;
  const P = (v) => new THREE.Vector3(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]);
  const loops = pm?.loopList || [], atJ = loops.filter((lp) => core.loopKey(lp) === jk);
  for (const lp of atJ.length ? atJ : loops) { let len = 0; for (const [a, b] of lp) len += P(a).distanceTo(P(b)); if (len > bl) { bl = len; best = lp; } }
  if (!best) { healCache.set(key, null); return null; }
  const L = best.map(([a]) => a), pts = L.map(P), J = new THREE.Vector3();
  pts.forEach((p) => J.add(p)); J.divideScalar(pts.length);
  const n = new THREE.Vector3();
  for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[(k+1) % pts.length]; n.add(new THREE.Vector3().subVectors(a, b).cross(new THREE.Vector3().subVectors(J, b))); }
  n.normalize();
  const u = new THREE.Vector3(1, 0, 0); if (Math.abs(u.dot(n)) > 0.9) u.set(0, 1, 0);
  u.addScaledVector(n, -u.dot(n)).normalize(); const v = new THREE.Vector3().crossVectors(n, u);
  const ang = (p) => { const d = p.clone().sub(J); return Math.atan2(d.dot(v), d.dot(u)); };
  const rim = pts.map((p) => ({ a: ang(p), p })).sort((x, y) => x.a - y.a);
  const p2 = pts.map((p) => { const d = p.clone().sub(J); return [d.dot(u), d.dot(v)]; }); // loop in the joint plane
  // nearest loop vertex for every vertex of the part (brute force over a subsampled loop, then refined)
  const verts = new Set(); for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) for (let c = 0; c < 3; c++) verts.add(S.tri[3*f+c]);
  const near = new Int32Array(S.nV), dist = new Float32Array(S.nV).fill(Infinity);
  const step = Math.max(1, Math.floor(L.length / 200));
  for (const vi of verts) {
    const x = S.pos[3*vi], y = S.pos[3*vi+1], z = S.pos[3*vi+2], d2 = (k) => (x-pts[k].x)**2 + (y-pts[k].y)**2 + (z-pts[k].z)**2;
    let bk = 0, bd = Infinity;
    for (let k = 0; k < pts.length; k += step) { const d = d2(k); if (d < bd) { bd = d; bk = k; } }
    for (let j = -step; j <= step; j++) { const k = (bk + j + pts.length) % pts.length, d = d2(k); if (d < bd) { bd = d; bk = k; } }
    near[vi] = bk; dist[vi] = Math.sqrt(bd);
  }
  const out = { L, pts, p2, J, n, u, v, rim, near, dist, verts, len: bl };
  healCache.set(key, out); return out;
}
// Point on the fixed rim where the ray from the joint center at angle a crosses it (the crossing nearest `m` when the
// loop is not star-shaped). Falls back to angle-sorted interpolation if no segment is hit.
function rimHit(B, a, m) {
  const cx = Math.cos(a), cy = Math.sin(a), P = B.p2, n = P.length;
  let best = null, bd = Infinity;
  for (let k = 0; k < n; k++) {
    const [x0, y0] = P[k], [x1, y1] = P[(k+1) % n], ex = x1 - x0, ey = y1 - y0;
    const den = cx * ey - cy * ex; if (Math.abs(den) < 1e-12) continue;
    const t = (x0 * ey - y0 * ex) / den, s = (x0 * cy - y0 * cx) / den; // ray param t, segment param s
    if (t <= 0 || s < 0 || s > 1) continue;
    const q = B.pts[k].clone().lerp(B.pts[(k+1) % n], s), d = q.distanceToSquared(m);
    if (d < bd) { bd = d; best = q; }
  }
  return best || rimAt(B, a);
}
function rimAt(B, a) { // point on the fixed rim at angle a (linear between the two rim vertices around it)
  const R = B.rim, m = R.length; let lo = 0, hi = m;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (R[mid].a < a) lo = mid + 1; else hi = mid; }
  const r1 = R[lo % m], r0 = R[(lo - 1 + m) % m];
  let a0 = r0.a, a1 = r1.a; if (lo === 0) a0 -= 2 * Math.PI; if (lo === m) a1 += 2 * Math.PI;
  const t = a1 - a0 > 1e-9 ? (a - a0) / (a1 - a0) : 0;
  return r0.p.clone().lerp(r1.p, Math.min(1, Math.max(0, t)));
}
const healDefault = (i) => { const B = healBase(i); return B ? +Math.max(1, Math.min(15, B.len / (2 * Math.PI) * 0.2)).toFixed(1) : 5; };
// Per-vertex pull for part i under its current transform: { near, w (weight per vertex), d (pull per loop vertex) }.
function healField(i) {
  const p = S.parts[i]; if (!p?.heal || hasRep(p)) return null;
  const M = xfMatrix(p); if (!M) return null;
  const B = healBase(i); if (!B) return null;
  const r = Math.max(0.1, +p.heal.r || healDefault(i));
  const d = B.pts.map((q) => {
    const m = q.clone().applyMatrix4(M), e = m.clone().sub(B.J);
    return rimHit(B, Math.atan2(e.dot(B.v), e.dot(B.u)), m).sub(m);
  });
  const w = new Float32Array(S.nV);
  for (const vi of B.verts) { const s = B.dist[vi]; if (s < r) w[vi] = 0.5 * (1 + Math.cos(Math.PI * s / r)); }
  return { near: B.near, w, d };
}

// ---------------------------------------------------------------- move with
// part.follow = { to: leader uid, rel: Matrix4 array } keeps a part rigidly attached to another part: its matrix is
// leader matrix x rel. Moving/rotating the leader carries its followers (and theirs); moving a follower itself
// updates rel. Part uids are lazy and survive part deletes/merges that shift indices.
let uidSeq = 1;
const uidOf = (i) => (S.parts[i].uid ||= `u${Date.now().toString(36)}${uidSeq++}`);
const partMat = (i) => xfMatrix(S.parts[i]) || new THREE.Matrix4();
const baseMat = (i) => (isIdXf(S.parts[i].xf) ? new THREE.Matrix4() : baseMatrix(S.parts[i].xf));
// What part j rides on when it moves with / is carried by part l: l's transform without its stretch, shifted by how
// far the stretch moves j's center (a hand carried by a stretched arm moves out with the arm's end, unstretched).
function carryMat(l, j) {
  const x = S.parts[l]?.xf, st = x?.st, M = x?.rig ? new THREE.Matrix4().fromArray(x.rig) : baseMat(l); // rig: Reach/Hold matrix without its own stretch
  if (!st || st.k === 1) return M;
  const c = new THREE.Vector3(...ensureXf(j).c), d = c.clone().applyMatrix4(stretchMatrix(st)).sub(c);
  return M.multiply(new THREE.Matrix4().makeTranslation(d.x, d.y, d.z));
}
function leaderOf(i) { const f = S.parts[i]?.follow; return f ? S.parts.findIndex((q, j) => j > 0 && q.uid === f.to) : -1; }
// i and every part that moves with it, directly or through another follower
function groupOf(i) {
  const g = new Set([i]);
  for (let grew = true; grew;) { grew = false; for (const j of [...g]) for (const f of followersOf(j)) if (!g.has(f)) { g.add(f); grew = true; } }
  return g;
}
function followersOf(i) { const u = S.parts[i]?.uid; return u ? S.parts.map((q, j) => (j > 0 && q.follow?.to === u ? j : -1)).filter((j) => j > 0) : []; }
function setXfMatrix(j, M) {
  const x = ensureXf(j), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  delete x.m; delete x.rig;
  M.decompose(pos, q, sc);
  const e = new THREE.Euler().setFromQuaternion(q, "XYZ"), c = new THREE.Vector3(...x.c), w = c.clone().applyMatrix4(M);
  x.s = sc.toArray().map((v) => +v.toFixed(5)); x.r = [e.x, e.y, e.z].map((v) => +(v * 180 / Math.PI).toFixed(3));
  x.t = [0, 1, 2].map((k) => +(w.getComponent(k) - c.getComponent(k)).toFixed(4));
}
// Call after part i's own transform changed: refresh its offset to its leader, then carry its followers.
function xfEdited(i) {
  if (S.parts[i].xf?.m) { delete S.parts[i].xf.m; delete S.parts[i].xf.rig; }
  const l = leaderOf(i);
  if (l > 0) S.parts[i].follow.rel = carryMat(l, i).invert().multiply(baseMat(i)).toArray();
  carry(i, new Set([i]));
  updateReach();
}
function carry(i, seen) {
  for (const j of followersOf(i)) {
    if (seen.has(j)) continue; seen.add(j);
    setXfMatrix(j, carryMat(i, j).multiply(new THREE.Matrix4().fromArray(S.parts[j].follow.rel)));
    carry(j, seen);
  }
}
function setFollow(js, l) { // js follow part l (null: stop following)
  js = js.filter((j) => j > 0 && j !== l);
  if (l > 0) { // no loops: l must not (indirectly) follow any of js
    for (let k = l, n = 0; k > 0 && n < 100; k = leaderOf(k), n++) if (js.includes(k)) { status(`${S.parts[k].name} already carries ${S.parts[l].name}`); return; }
  }
  if (!js.length) return;
  pushUndo();
  for (const j of js) {
    if (l > 0) S.parts[j].follow = { to: uidOf(l), rel: carryMat(l, j).invert().multiply(baseMat(j)).toArray() };
    else delete S.parts[j].follow;
  }
  const names = js.map((j) => S.parts[j].name).join(", ");
  afterEdit(l > 0 ? `${names} now move${js.length > 1 ? "" : "s"} with ${S.parts[l].name}` : `${names} move${js.length > 1 ? "" : "s"} on ${js.length > 1 ? "their" : "its"} own again`);
}
// part.reach = { to: target uid, p: pivot, e: end (original coords) }: the part turns about its pivot (its joint with
// the rest, e.g. a shoulder) and stretches so its end (where it touches the target, e.g. the hand on the broom) stays
// on the target wherever the target moved. Stored as a full matrix in xf.m.
function reachPoints(j, k) {
  const vs = (i) => { const s = new Set(); for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) for (let c = 0; c < 3; c++) s.add(S.tri[3*f+c]); return s; };
  const A = vs(j), T = vs(k), cen = (arr) => { const c = new THREE.Vector3(); for (const v of arr) c.add(new THREE.Vector3(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2])); return c.divideScalar(arr.length || 1); };
  let shared = [...A].filter((v) => T.has(v));
  if (!shared.length) { // not touching: the band of j closest to k
    const tv = [...T], d = new Map(); let mn = Infinity;
    for (const v of A) { let b = Infinity; for (const u of tv) b = Math.min(b, (S.pos[3*v]-S.pos[3*u])**2 + (S.pos[3*v+1]-S.pos[3*u+1])**2 + (S.pos[3*v+2]-S.pos[3*u+2])**2); d.set(v, Math.sqrt(b)); mn = Math.min(mn, Math.sqrt(b)); }
    shared = [...A].filter((v) => d.get(v) <= mn + 2);
  }
  const e = cen(shared);
  // pivot: the boundary with the neighbor (other than k and parts moving with k) that shares the most vertices
  const skip = new Set([k, j, 0]); for (let l = leaderOf(k), n = 0; l > 0 && n < 100; l = leaderOf(l), n++) skip.add(l);
  const cnt = new Map();
  for (let f = 0; f < S.nF; f++) { const l = S.labels[f]; if (skip.has(l)) continue; for (let c = 0; c < 3; c++) { const v = S.tri[3*f+c]; if (A.has(v)) { if (!cnt.has(l)) cnt.set(l, new Set()); cnt.get(l).add(v); } } }
  const best = [...cnt].sort((a, b) => b[1].size - a[1].size)[0];
  let p;
  if (best) p = cen([...best[1]]);
  else { let far = null, fd = -1; for (const v of A) { const q = new THREE.Vector3(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]), dd = q.distanceTo(e); if (dd > fd) { fd = dd; far = q; } } p = far; }
  return { p: p.toArray(), e: e.toArray() };
}
function reachOf(i) { const r = S.parts[i]?.reach; return r ? S.parts.findIndex((q, j) => j > 0 && q.uid === r.to) : -1; }
// part.hold = { a, b: holder uids, ga, gb: grip points (original coords) }: the part (a broom stick) is placed so its
// two grips sit on the two holders (hands) wherever they moved: the grip-to-grip line is turned onto the new one
// (shortest turn), stretched along it to the new grip distance and centered between the new grips. Parts that move
// with it are carried rigidly (without the stretch).
function holdersOf(j) { const h = S.parts[j]?.hold; if (!h) return null; const f = (u) => S.parts.findIndex((q, k) => k > 0 && q.uid === u); const a = f(h.a), b = f(h.b); return a > 0 && b > 0 ? [a, b] : null; }
function updateHolds() {
  S.parts.forEach((q, j) => {
    const hb = holdersOf(j); if (!hb) return;
    const A0 = new THREE.Vector3(...q.hold.ga), B0 = new THREE.Vector3(...q.hold.gb);
    const A1 = A0.clone().applyMatrix4(partMat(hb[0])), B1 = B0.clone().applyMatrix4(partMat(hb[1]));
    const d0 = B0.clone().sub(A0), d1 = B1.clone().sub(A1); if (d0.lengthSq() < 1e-9 || d1.lengthSq() < 1e-9) return;
    const kS = q.hold.stretch === false ? 1 : d1.length() / d0.length(); // stretch so both grips land on the hands
    const R = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(d0.normalize(), d1.normalize()));
    const m0 = A0.clone().add(B0).multiplyScalar(0.5), m1 = A1.clone().add(B1).multiplyScalar(0.5), a = d0;
    const S3 = new THREE.Matrix4().set(
      1 + (kS-1)*a.x*a.x, (kS-1)*a.x*a.y, (kS-1)*a.x*a.z, 0,
      (kS-1)*a.y*a.x, 1 + (kS-1)*a.y*a.y, (kS-1)*a.y*a.z, 0,
      (kS-1)*a.z*a.x, (kS-1)*a.z*a.y, 1 + (kS-1)*a.z*a.z, 0, 0, 0, 0, 1);
    const M = new THREE.Matrix4().makeTranslation(m1.x, m1.y, m1.z).multiply(R).multiply(S3).multiply(new THREE.Matrix4().makeTranslation(-m0.x, -m0.y, -m0.z));
    setXfMatrix(j, M); const xh = ensureXf(j); xh.m = M.toArray();
    xh.rig = new THREE.Matrix4().makeTranslation(m1.x, m1.y, m1.z).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-m0.x, -m0.y, -m0.z)).toArray();
    carry(j, new Set([j]));
  });
}
function setHold(j, a, b) { // part j held by parts a and b (a <= 0: release)
  if (j <= 0) return;
  pushUndo();
  const q = S.parts[j];
  if (a > 0) { q.hold = { a: uidOf(a), b: uidOf(b), ga: reachPoints(a, j).e, gb: reachPoints(b, j).e }; delete q.follow; delete q.reach; updateReach(); }
  else { delete q.hold; if (q.xf) { delete q.xf.m; delete q.xf.rig; } }
  afterEdit(a > 0 ? `${q.name} is held by ${S.parts[a].name} and ${S.parts[b].name}` : `${q.name} is no longer held`);
}
function updateReach() {
  updateHolds();
  S.parts.forEach((q, j) => {
    const k = reachOf(j); if (k <= 0) return;
    const P = new THREE.Vector3(...q.reach.p), E0 = new THREE.Vector3(...q.reach.e), E1 = E0.clone().applyMatrix4(partMat(k));
    const d0 = E0.clone().sub(P), d1 = E1.clone().sub(P), L0 = d0.length(), L1 = d1.length();
    if (L0 < 1e-6 || L1 < 1e-6) return;
    const a = d0.clone().divideScalar(L0), kS = q.reach.stretch === false ? 1 : L1 / L0;
    const S3 = new THREE.Matrix4().set( // stretch by kS along a
      1 + (kS-1)*a.x*a.x, (kS-1)*a.x*a.y, (kS-1)*a.x*a.z, 0,
      (kS-1)*a.y*a.x, 1 + (kS-1)*a.y*a.y, (kS-1)*a.y*a.z, 0,
      (kS-1)*a.z*a.x, (kS-1)*a.z*a.y, 1 + (kS-1)*a.z*a.z, 0, 0, 0, 0, 1);
    const R = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(a, d1.clone().divideScalar(L1)));
    const M = new THREE.Matrix4().makeTranslation(P.x, P.y, P.z).multiply(R).multiply(S3).multiply(new THREE.Matrix4().makeTranslation(-P.x, -P.y, -P.z));
    setXfMatrix(j, M); const xr = ensureXf(j); xr.m = M.toArray();
    xr.rig = new THREE.Matrix4().makeTranslation(P.x, P.y, P.z).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-P.x, -P.y, -P.z)).toArray();
  });
}
function setReach(j, k) { // part j reaches for part k (k <= 0: stop)
  if (j <= 0 || j === k) return;
  pushUndo();
  const q = S.parts[j];
  if (k > 0) { q.reach = { to: uidOf(k), ...reachPoints(j, k) }; delete q.follow; updateReach(); }
  else { delete q.reach; if (q.xf) { delete q.xf.m; delete q.xf.rig; } }
  afterEdit(k > 0 ? `${q.name} now reaches for ${S.parts[k].name}: it turns at its joint and stretches to stay on it` : `${q.name} stopped reaching`);
}
// ---------------------------------------------------------------- stretch
// part.xf.st = { k, p, a }: the part is lengthened (k > 1) or shortened along its own length, from its joint with the
// rest (e.g. an arm from the shoulder), before its other transform. The joint stays put, so heal keeps it seated;
// what it holds, or carries, moves out with its end, and Hold / Reach re-solve on the new grip points.
function stretchMatrix(st) {
  const k = st.k, a = new THREE.Vector3(...st.a), P = new THREE.Vector3(...st.p);
  return new THREE.Matrix4().makeTranslation(P.x, P.y, P.z).multiply(new THREE.Matrix4().set(
    1 + (k-1)*a.x*a.x, (k-1)*a.x*a.y, (k-1)*a.x*a.z, 0,
    (k-1)*a.y*a.x, 1 + (k-1)*a.y*a.y, (k-1)*a.y*a.z, 0,
    (k-1)*a.z*a.x, (k-1)*a.z*a.y, 1 + (k-1)*a.z*a.z, 0, 0, 0, 0, 1)).multiply(new THREE.Matrix4().makeTranslation(-P.x, -P.y, -P.z));
}
// Pivot: the boundary shared with the neighbor it is attached to (the most shared vertices), skipping parts that
// hang off it (what it carries, holds or reaches for). Axis: from the pivot to its far end (the farthest 10%).
function stretchFrame(i) {
  const u = S.parts[i].uid, skip = new Set([0, i, ...followersOf(i)]);
  if (u) S.parts.forEach((q, j) => { if (j > 0 && (q.hold?.a === u || q.hold?.b === u)) skip.add(j); });
  if (reachOf(i) > 0) skip.add(reachOf(i));
  const A = new Set(); for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) for (let c = 0; c < 3; c++) A.add(S.tri[3*f+c]);
  if (!A.size) return null;
  const V = (v) => new THREE.Vector3(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]);
  const cnt = new Map();
  for (let f = 0; f < S.nF; f++) { const l = S.labels[f]; if (skip.has(l)) continue; for (let c = 0; c < 3; c++) { const v = S.tri[3*f+c]; if (A.has(v)) { if (!cnt.has(l)) cnt.set(l, new Set()); cnt.get(l).add(v); } } }
  const best = [...cnt].sort((x, y) => y[1].size - x[1].size)[0];
  const P = new THREE.Vector3();
  if (best) { for (const v of best[1]) P.add(V(v)); P.divideScalar(best[1].size); }
  else { const b = partBox(i); P.set((b[0]+b[3])/2, (b[1]+b[4])/2, b[2]); } // separate shell: from its bottom
  const ds = [...A].map((v) => [P.distanceTo(V(v)), v]).sort((x, y) => y[0] - x[0]);
  const far = new THREE.Vector3(), nFar = Math.max(1, Math.ceil(ds.length * 0.1));
  for (let k = 0; k < nFar; k++) far.add(V(ds[k][1]));
  const a = far.divideScalar(nFar).sub(P); if (a.lengthSq() < 1e-9) return null;
  return { p: P.toArray().map((v) => +v.toFixed(4)), a: a.normalize().toArray().map((v) => +v.toFixed(6)) };
}
// Stretch parts js to pct % of their length (100 = off). One undo step.
function setStretch(js, pct) {
  js = js.filter((j) => j > 0 && S.parts[j] && !hasRep(S.parts[j]));
  const k = Math.max(0.2, Math.min(5, (+pct || 100) / 100));
  if (!js.length) return;
  pushUndo();
  const done = [];
  for (const j of js) {
    const x = ensureXf(j);
    if (k === 1) { delete x.st; done.push(j); continue; }
    const fr = x.st ? { p: x.st.p, a: x.st.a } : stretchFrame(j);
    if (!fr) continue;
    x.st = { k: +k.toFixed(4), ...fr }; done.push(j);
  }
  for (const j of done) xfEdited(j);
  const names = done.map((j) => S.parts[j].name).join(", ");
  afterEdit(done.length ? (k === 1 ? `Stretch off on ${names}` : `${names} stretched to ${Math.round(k * 1000) / 10}% from ${done.length > 1 ? "their joints" : "its joint"}`) : "Nothing to stretch");
}
// Auto stretch: st.auto parts get the smallest stretch (same for all of them, e.g. both arms) that keeps every part
// they move (what they hold or carry) at least st.gap mm from parts it didn't touch before. Re-solved whenever
// another transform, link or the model changes.
const autoParts = () => S.parts.map((q, i) => (i > 0 && q.xf?.st?.auto ? i : -1)).filter((i) => i > 0);
let lastAutoKey = null;
function autoKey() { // everything the solve depends on, minus what it sets
  const A = autoParts(); if (!A.length || !S.G) return "";
  const D = autoMoved(A);
  return JSON.stringify(S.parts.map((q, i) => {
    if (A.includes(i)) { const { k, ...st } = q.xf.st; return [{ ...q.xf, m: 0, rig: 0, st }, q.follow, q.hold, q.reach, q.heal]; }
    return [D.has(i) ? 0 : q.xf || 0, q.follow, q.hold, q.reach, q.heal, q.visible];
  })) + "|" + fullHash();
}
function autoMoved(A) { // auto parts plus everything that moves because they do
  const set = new Set(A);
  for (let grow = true, n = 0; grow && n < 50; n++) {
    grow = false;
    S.parts.forEach((q, j) => {
      if (j <= 0 || set.has(j)) return;
      const hb = holdersOf(j), l = leaderOf(j), r = reachOf(j);
      if ((l > 0 && set.has(l)) || (hb && hb.some((h) => set.has(h))) || (r > 0 && set.has(r))) { set.add(j); grow = true; }
    });
  }
  return set;
}
function solveAutoStretch() {
  const A = autoParts(); if (!A.length) return;
  // checked: what the auto parts move (the broom they hold, a hand they carry); the auto parts themselves only if they move nothing
  const moved = autoMoved(A), carried = new Set([...moved].filter((i) => !A.includes(i))), only = carried.size ? carried : moved;
  const gap = Math.max(...A.map((i) => +S.parts[i].xf.st.gap || 0)), cache = new Map();
  const test = (k) => { for (const i of A) { S.parts[i].xf.st.k = k; xfEdited(i); } return findHits({ only, gap, cache, live: moved }).length; };
  let k = 1;
  if (test(1)) {
    let lo = 1, hi = 0;
    for (let t = 1.1; t <= 3.0001; t += 0.1) { if (!test(+t.toFixed(2))) { hi = +t.toFixed(2); break; } lo = +t.toFixed(2); }
    if (hi) { for (let it = 0; it < 6; it++) { const m = (lo + hi) / 2; if (test(m)) lo = m; else hi = m; } k = +hi.toFixed(3); }
    else k = 1; // nothing up to 300% clears it: a stretch that still collides only distorts the part, so stay at 100%
  }
  const left = test(k);
  for (const g of cache.values()) g?.disposeBoundsTree();
  const names = A.map((i) => S.parts[i].name).join(", ");
  status(left ? `Auto stretch: no stretch up to 300% keeps ${names} ${gap} mm clear, so ${A.length > 1 ? "they stay" : "it stays"} at 100%`
    : k === 1 ? `Auto stretch: ${names} ${A.length > 1 ? "need" : "needs"} no stretch (${gap} mm gap)` : `Auto stretch: ${names} at ${+(k * 100).toFixed(1)}% to clear by ${gap} mm`);
}
function setAutoStretch(js, on, gap) {
  js = js.filter((j) => j > 0 && S.parts[j] && !hasRep(S.parts[j]));
  if (!js.length) return;
  pushUndo();
  for (const j of js) {
    const x = ensureXf(j);
    if (on) {
      const fr = x.st ? { p: x.st.p, a: x.st.a } : stretchFrame(j); if (!fr) continue;
      x.st = { k: x.st?.k ?? 1, ...fr, auto: true, gap: gap ?? x.st?.gap ?? 1 };
    } else if (x.st) { delete x.st.auto; delete x.st.gap; if (x.st.k === 1) delete x.st; }
    xfEdited(j);
  }
  lastAutoKey = null;
  afterEdit(on ? "Auto stretch on: finding the smallest stretch that clears…" : "Auto stretch off");
  scheduleHits(); // applyXf skips it when no part has a transform yet, and the solve runs from it
}
function renderFollowRow(i) {
  const row = $("followRow"); row.replaceChildren();
  if (!S.G || i <= 0 || !S.parts[i]) return;
  const chip = (j, label) => {
    const c = document.createElement("span"); c.className = "chip"; setHTML(c, html`<span class="sw" style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${S.parts[j].color}"></span>${label}`);
    const x = document.createElement("button"); x.textContent = "×"; x.title = "Stop moving together";
    x.onclick = () => setFollow([j === leaderOf(i) ? i : j], null); c.appendChild(x); return c;
  };
  const l = leaderOf(i), fs = followersOf(i), rk = reachOf(i), hb = holdersOf(i);
  if (hb) { row.append("Held by "); for (const k of hb) { const c = chip(k, S.parts[k].name); c.querySelector("button").onclick = () => setHold(i, 0); row.appendChild(c); } }
  if (rk > 0) { const c = chip(rk, S.parts[rk].name); c.querySelector("button").onclick = () => setReach(i, 0); row.append("Reaches for "); row.appendChild(c); }
  if (l > 0) { row.append("Moves with "); row.appendChild(chip(l, S.parts[l].name)); }
  if (fs.length) { if (l > 0) row.append(" · "); row.append("Carries "); for (const j of fs) row.appendChild(chip(j, S.parts[j].name)); }
}
// Heal a triangle soup given in the part's original coordinates (already transformed into `out`).
function healSoup(i, orig, out) {
  const h = healField(i); if (!h) return out;
  const B = healBase(i), r = Math.max(0.1, +S.parts[i].heal.r || healDefault(i));
  for (let o = 0; o < orig.length; o += 3) {
    const x = orig[o], y = orig[o+1], z = orig[o+2];
    let bk = 0, bd = Infinity; for (let k = 0; k < B.pts.length; k++) { const q = B.pts[k], dd = (x-q.x)**2 + (y-q.y)**2 + (z-q.z)**2; if (dd < bd) { bd = dd; bk = k; } }
    const s = Math.sqrt(bd); if (s >= r) continue;
    const w = 0.5 * (1 + Math.cos(Math.PI * s / r)), dv = h.d[bk];
    out[o] += w * dv.x; out[o+1] += w * dv.y; out[o+2] += w * dv.z;
  }
  return out;
}

// ---------------------------------------------------------------- fill / anchor
// When a part moves away from a neighbor, the cut between them opens and each side shows a hole. Open (the default)
// shows the gap. Fill (part.fill) closes each side with a patch that follows the surrounding surface, so the body stays
// smooth where a hand used to rest. Anchor (part.anchor) keeps the part joined instead: new material sweeps from the
// neighbor's rim to the part's moved cut, along the same turn, so an arm turned at the shoulder stays attached to the body.
let twinCache = { key: null, map: null }, loopCache = new Map();
function twinLabels(hash) { // directed edge a->b (key a*nV+b) -> label of the face that has it
  const key = `${S.nF}|${hash}`;
  if (twinCache.key === key) return twinCache.map;
  const map = new Map(), nV = S.nV;
  for (let f = 0; f < S.nF; f++) for (let e = 0; e < 3; e++) map.set(S.tri[3*f+e] * nV + S.tri[3*f+(e+1)%3], S.labels[f]);
  twinCache = { key, map }; return map;
}
// One pass of world positions: each part's matrix and heal field, computed once.
function fillCtx() {
  const M = new Map(), H = new Map(), hash = fullHash();
  const mat = (l) => { if (!M.has(l)) M.set(l, l > 0 && S.parts[l] ? xfMatrix(S.parts[l]) : null); return M.get(l); };
  const heal = (l) => { if (!H.has(l)) H.set(l, mat(l) ? healField(l) : null); return H.get(l); };
  const ctx = {};
  const wpos = (l, v, out = new THREE.Vector3()) => {
    if (l === ctx.fixL && ctx.fix.has(v)) { const o = ctx.fix.get(v); return out.set(ctx.fixV[o], ctx.fixV[o+1], ctx.fixV[o+2]); }
    out.set(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]); const m = mat(l); if (!m) return out;
    out.applyMatrix4(m); const h = heal(l); if (h && h.w[v] > 0) out.addScaledVector(h.d[h.near[v]], h.w[v]);
    return out;
  };
  return Object.assign(ctx, { mat, heal, wpos, hash, tol: 1e-4 * (S.G?.diag || 100) });
}
const anchored = (l) => l > 0 && !!S.parts[l]?.anchor && !hasRep(S.parts[l]);
// Fill and Anchor act only at a part's joint (the cut it turns about, toward the body). Its other cuts (e.g. a hand's
// grip around a broom) stay Open.
const atJoint = (l, lp) => bodyJoint(l)?.loopKey === core.loopKey(lp);
const anchoredAt = (l, lp) => anchored(l) && atJoint(l, lp), filledAt = (l, lp) => filled(l) && atJoint(l, lp);
const filled = (l) => l > 0 && !!S.parts[l]?.fill && !hasRep(S.parts[l]);
function partLoops(l, ctx) { // boundary loops of part l (geometry only, cached)
  const key = `${l}|${S.nF}|${ctx.hash}`;
  if (!loopCache.has(key)) { if (loopCache.size > 40) loopCache.clear(); loopCache.set(key, partMesh(l)?.loopList || []); }
  return loopCache.get(key);
}
// What closes each boundary loop of a mesh: "fan" (no gap: a flat cap that the neighbor's cap meets), "patch" (Fill),
// "bridge" (this side is anchored), "under" (the neighbor is anchored and bridges over it) or "pocket" (a recess part and
// its neighbor, both in place: the recess skin from core.pocketShell instead of a flat cap).
function loopPlans(loops, ctx) {
  const tw = twinLabels(ctx.hash), nV = S.nV, out = [], a3 = new THREE.Vector3(), b3 = new THREE.Vector3();
  const major = (m) => { let best = -1, bn = 0; for (const [k, n] of m) if (n > bn) { bn = n; best = k; } return best; };
  for (const lp of loops) {
    const oc = new Map(), nc = new Map();
    for (const [a, b] of lp) {
      const o = tw.get(a * nV + b), n = tw.get(b * nV + a);
      oc.set(o, (oc.get(o) || 0) + 1); if (n !== undefined) nc.set(n, (nc.get(n) || 0) + 1);
    }
    const own = major(oc), nb = nc.size ? major(nc) : -1;
    let kind = "fan";
    if (nb >= 0 && S.parts[nb]) {
      let gap = hasRep(S.parts[nb]);
      if (!gap) { let g = 0; for (const [a] of lp) if (ctx.wpos(own, a, a3).distanceTo(ctx.wpos(nb, a, b3)) > ctx.tol) g++; gap = g > lp.length / 2; }
      if (gap) {
        const rep = hasRep(S.parts[nb]);
        const ao = !rep && anchoredAt(own, lp), an = !rep && anchoredAt(nb, lp);
        if (ao && (!an || own < nb)) kind = "bridge";
        else if (an) kind = "under";
        else if (rep || filledAt(own, lp) || filledAt(nb, lp)) kind = "patch"; // a replaced neighbor always gets Fill
        // else Open (the default): each side keeps a flat cap and the gap stays visible
      }
    }
    if (kind === "fan" && !ctx.mat(own) && !(nb > 0 && ctx.mat(nb))) { // a recess and its neighbor, both in place: the skin
      const key = core.loopKey(lp), po = pocketOf(own, ctx.hash), pn = nb > 0 ? pocketOf(nb, ctx.hash) : null;
      if (po?.key === key) { out.push({ lp, own, nb, kind: "pocket", tris: po.tris }); continue; }
      if (pn?.key === key) { out.push({ lp, own, nb, kind: "pocket", tris: core.reverseSoup(pn.tris) }); continue; }
    }
    out.push({ lp, own, nb, kind });
  }
  return out;
}
const pocketCache = new Map();
function pocketOf(l, hash) { // core.pocketShell for part l, cached
  if (!(l > 0) || !S.parts[l]) return null;
  const key = `${l}|${S.nF}|${hash}`;
  if (!pocketCache.has(key)) { if (pocketCache.size > 60) pocketCache.clear(); pocketCache.set(key, core.pocketShell(S, l, partMesh(l))); }
  return pocketCache.get(key);
}
// Smooth patch over a loop, in original coordinates: rings shrinking from the loop to its center, lifted onto a
// quadratic fitted to the surface of part fitL around the hole (the body's curve continues across it). fitL < 0: a
// plane fitted to the loop (the flat cut face of the smaller part).
const patchCache = new Map();
function patchRings(lp, fitL, hash) {
  const key = `${fitL}|${lp[0][0]}|${lp[0][1]}|${lp.length}|${S.nF}|${hash}`;
  if (patchCache.has(key)) return patchCache.get(key);
  if (patchCache.size > 60) patchCache.clear();
  const L = lp.map((e) => e[0]), n = L.length, V = (v) => new THREE.Vector3(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]);
  const pts = L.map(V), C = new THREE.Vector3(); pts.forEach((p) => C.add(p)); C.divideScalar(n);
  let rbar = 0, per = 0; for (let k = 0; k < n; k++) { rbar += pts[k].distanceTo(C); per += pts[k].distanceTo(pts[(k+1) % n]); }
  rbar /= n; const edge = per / n, R = 1.8 * rbar + 2 * edge;
  // surface normal around the hole: the fit part's faces at the loop (Newell normal of the loop as a fallback)
  const inLoop = new Set(L), G = S.G, nrm = new THREE.Vector3(), cand = [];
  for (let f = 0; f < S.nF; f++) {
    if (S.labels[f] !== fitL) continue;
    const a = S.tri[3*f], b = S.tri[3*f+1], c = S.tri[3*f+2];
    if (inLoop.has(a) || inLoop.has(b) || inLoop.has(c)) nrm.x += G.nrm[3*f] * G.area[f], nrm.y += G.nrm[3*f+1] * G.area[f], nrm.z += G.nrm[3*f+2] * G.area[f];
    const dx = S.pos[3*a] - C.x, dy = S.pos[3*a+1] - C.y, dz = S.pos[3*a+2] - C.z;
    if (dx*dx + dy*dy + dz*dz < R*R) cand.push(f);
  }
  if (nrm.lengthSq() < 1e-12) for (let k = 0; k < n; k++) { const a = pts[k], b = pts[(k+1) % n]; nrm.add(new THREE.Vector3().subVectors(a, C).cross(new THREE.Vector3().subVectors(b, C))); }
  nrm.normalize(); if (nrm.lengthSq() < 0.5) nrm.set(0, 0, 1);
  const u = new THREE.Vector3(1, 0, 0); if (Math.abs(u.dot(nrm)) > 0.9) u.set(0, 1, 0);
  u.addScaledVector(nrm, -u.dot(nrm)).normalize(); const w = new THREE.Vector3().crossVectors(nrm, u);
  const loc = (p) => { const d = p.clone().sub(C); return [d.dot(u), d.dot(w), d.dot(nrm)]; };
  // least squares h = c0 + c1 x + c2 y (+ c3 x² + c4 xy + c5 y²) over the fit part's vertices facing the same way
  const D = fitL > 0 ? 6 : 3, A = Array.from({ length: D }, () => new Float64Array(D + 1)); let ns = 0, hmin = Infinity, hmax = -Infinity;
  const addPt = (p) => {
    const [x, y, h] = loc(p), r = [1, x, y, x*x, x*y, y*y];
    for (let i = 0; i < D; i++) { for (let j = 0; j < D; j++) A[i][j] += r[i] * r[j]; A[i][D] += r[i] * h; }
    ns++; hmin = Math.min(hmin, h); hmax = Math.max(hmax, h);
  };
  if (fitL > 0) {
    const seen = new Set();
    for (const f of cand) {
      if (G.nrm[3*f] * nrm.x + G.nrm[3*f+1] * nrm.y + G.nrm[3*f+2] * nrm.z < 0.2) continue;
      for (let c = 0; c < 3; c++) { const v = S.tri[3*f+c]; if (!seen.has(v)) { seen.add(v); addPt(V(v)); } }
    }
  } else pts.forEach(addPt);
  let co = null;
  if (ns >= 2 * D) { // Gaussian elimination with a little ridge so a flat sample set stays solvable
    for (let i = 0; i < D; i++) A[i][i] += 1e-6 * (A[0][0] || 1) * (i > 2 ? rbar ** 4 : i ? rbar ** 2 : 1);
    try {
      for (let i = 0; i < D; i++) {
        let p = i; for (let r = i + 1; r < D; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
        [A[i], A[p]] = [A[p], A[i]]; if (Math.abs(A[i][i]) < 1e-14) throw 0;
        for (let r = 0; r < D; r++) if (r !== i) { const k = A[r][i] / A[i][i]; for (let c = i; c <= D; c++) A[r][c] -= k * A[i][c]; }
      }
      co = A.map((row, i) => row[D] / row[i]); while (co.length < 6) co.push(0);
    } catch { co = null; }
  }
  const lo = Math.min(hmin, 0) - rbar * 0.5, hi = Math.max(hmax, 0) + rbar * 0.5;
  const fit = (x, y) => co ? Math.max(lo, Math.min(hi, co[0] + co[1]*x + co[2]*y + co[3]*x*x + co[4]*x*y + co[5]*y*y)) : 0;
  const P2 = pts.map(loc), K = Math.max(2, Math.min(6, Math.round(rbar / Math.max(3 * edge, 1e-6))));
  // the loop as (x, y, height off the fit): a cut follows mesh edges, so it zigzags; copied inward unsmoothed, the
  // zigzag shows as fine radial ridges (a "pie"). Each inner ring takes a copy smoothed over more of the loop.
  const L3 = new Float64Array(3 * n); P2.forEach(([x, y, h], k) => { L3[3*k] = x; L3[3*k+1] = y; L3[3*k+2] = h - fit(x, y); });
  const rings = [], s = [], idx = [];
  // a first ring close to the loop keeps the row that takes up the loop's zigzag narrow
  for (const t of [1 - 0.3 / K, ...Array.from({ length: K - 1 }, (_, k) => 1 - (k + 1) / K)]) { // inner rings get fewer points, keeping their edges about as long as the loop's
    const m = Math.max(6, Math.round(n * t)), ring = new Float32Array(3 * m), ix = new Int32Array(m);
    const Ls = loopSmooth(L3, Math.round((1 - t) * rbar / Math.max(edge, 1e-6)));
    for (let j = 0; j < m; j++) {
      const q = ix[j] = Math.round(j * n / m) % n, x = t * Ls[3*q], y = t * Ls[3*q+1], h = fit(x, y) + t * Ls[3*q+2];
      ring[3*j] = C.x + x*u.x + y*w.x + h*nrm.x; ring[3*j+1] = C.y + x*u.y + y*w.y + h*nrm.y; ring[3*j+2] = C.z + x*u.z + y*w.z + h*nrm.z;
    }
    rings.push(ring); s.push(t); idx.push(ix);
  }
  const hc = fit(0, 0), c = [C.x + hc*nrm.x, C.y + hc*nrm.y, C.z + hc*nrm.z];
  const out = { rings, t: s, idx, c }; patchCache.set(key, out); return out;
}
// Moving average around a closed loop (flat xyz array): a box of half-width h, twice. h < 1: a copy.
function loopSmooth(P, h) {
  const n = P.length / 3; let A = Float64Array.from(P);
  h = Math.min(h, Math.floor((n - 1) / 2)); if (!(h >= 1)) return A;
  for (let pass = 0; pass < 2; pass++) {
    const B = new Float64Array(A.length), w = 2 * h + 1;
    for (let c = 0; c < 3; c++) {
      let sum = 0; for (let k = -h; k <= h; k++) sum += A[3 * ((k + n) % n) + c];
      for (let j = 0; j < n; j++) { B[3*j+c] = sum / w; sum += A[3 * ((j + h + 1) % n) + c] - A[3 * ((j - h + n) % n) + c]; }
    }
    A = B;
  }
  return A;
}
// Triangles between rings (ring 0 = the loop as the part sees it, a->b along its boundary; each inner ring starts at
// the same place and may have fewer points) and a center point, wound so they close the part's boundary.
// flip: the part is mirrored.
function ringTris(rings, c, flip, out) {
  const tri = (A, i, B, j, Cc, k) => {
    const p = [A, i, B, j, Cc, k];
    if (flip) { [p[2], p[3], p[4], p[5]] = [p[4], p[5], p[2], p[3]]; }
    for (let q = 0; q < 6; q += 2) { const R = p[q], x = p[q+1]; if (x < 0) out.push(R[0], R[1], R[2]); else out.push(R[3*x], R[3*x+1], R[3*x+2]); }
  };
  for (let r = 0; r + 1 < rings.length; r++) { // zip the two rings by their position along the loop
    const O = rings[r], I = rings[r+1], no = O.length / 3, ni = I.length / 3;
    for (let i = 0, j = 0; i < no || j < ni;) {
      if (j >= ni || (i < no && (i + 1) / no <= (j + 1) / ni)) { tri(O, (i + 1) % no, O, i, I, j % ni); i++; }
      else { tri(O, i % no, I, j, I, (j + 1) % ni); j++; }
    }
  }
  const I = rings[rings.length - 1], n = I.length / 3;
  for (let a = 0; a < n; a++) { const b = (a + 1) % n; tri(I, b, I, a, c, -1); }
}
// World-space triangles closing one planned loop of part `own`.
function planTris(pl, ctx, out = []) {
  const { lp, own, nb, kind } = pl, n = lp.length, M = ctx.mat(own), flip = !!M && M.determinant() < 0, t3 = new THREE.Vector3();
  const ring0 = new Float32Array(3 * n);
  lp.forEach(([a], j) => ctx.wpos(own, a, t3).toArray(ring0, 3 * j));
  const cen = (R) => { const c = [0, 0, 0]; for (let j = 0; j < n; j++) for (let k = 0; k < 3; k++) c[k] += R[3*j+k] / n; return c; };
  if (kind === "pocket") { for (const x of pl.tris) out.push(x); return out; }
  if (kind === "fan" && (own === ctx.fixL || ctx.anyOwn) && ctx.conn?.size) { // connectors in this cut
    const cs = ctx.conn.get(core.loopKey(lp));
    if (cs && connLoopTris(lp, ring0, cs, flip, out, ctx.hash)) return out;
  }
  if (kind === "fan" || kind === "under") { // a flat cut (a plane cut) gets a flat cap that's right on any outline
    const F = core.flatCap(ring0);
    if (F) { for (const t of F) { const [a, b, c] = flip ? [t[0], t[2], t[1]] : t; for (const k of [a, b, c]) out.push(ring0[3*k], ring0[3*k+1], ring0[3*k+2]); } return out; }
    const tw = twinLabels(ctx.hash), C = core.flatCaps(ring0, lp.map(([a, b]) => tw.get(b * S.nV + a) ?? -1)); // cut in two directions
    if (C) { for (let o = 0; o < C.length; o += 9) { const t = flip ? [0, 2, 1] : [0, 1, 2]; for (const k of t) out.push(C[o+3*k], C[o+3*k+1], C[o+3*k+2]); } return out; }
    ringTris([ring0], cen(ring0), flip, out); return out;
  }
  if (kind === "patch") {
    const cntF = (l) => (l > 0 ? partCountsCached(ctx)[l] : 0);
    // the bigger side continues its surface; the smaller gets a flat face. So does the bigger side while the neighbor is
    // still seated on the cut (e.g. turned on its joint): a curved patch would bulge up through the neighbor's base.
    const fitL = cntF(own) >= cntF(nb) && !seatedOn(lp, own, nb, ctx) ? own : -1;
    const P = patchRings(lp, fitL, ctx.hash), rings = [ring0];
    // interior points ride with the part; the loop's own offset (heal) fades out toward the center
    const off = lp.map(([a]) => { const o = new THREE.Vector3(S.pos[3*a], S.pos[3*a+1], S.pos[3*a+2]); if (M) o.applyMatrix4(M); return ctx.wpos(own, a, new THREE.Vector3()).sub(o); });
    P.rings.forEach((R, k) => {
      const W = new Float32Array(R.length), t = P.t[k], ix = P.idx[k];
      for (let j = 0; j < ix.length; j++) { t3.fromArray(R, 3*j); if (M) t3.applyMatrix4(M); t3.addScaledVector(off[ix[j]], t); t3.toArray(W, 3*j); }
      rings.push(W);
    });
    const c = new THREE.Vector3(...P.c); if (M) c.applyMatrix4(M);
    // a curved patch stays under the neighbor's moved cut while the neighbor is still over the hole (lifted a little),
    // so it never pokes up through the neighbor
    const cap = fitL === own ? cutPlaneOver(lp, own, nb, ctx) : null;
    if (cap) {
      const under = (v) => { const d = v.clone().sub(cap.C).dot(cap.N); if (d > 0) v.addScaledVector(cap.N, -d); return v; };
      for (let k = 1; k < rings.length; k++) { const W = rings[k]; for (let j = 0; j < W.length; j += 3) under(t3.fromArray(W, j)).toArray(W, j); }
      under(c);
    }
    ringTris(rings, c.toArray(), flip, out); return out;
  }
  // bridge: sweep the cut from the neighbor's rim (t = 0) to this part's moved cut (t = 1) along the relative turn
  const Mn = ctx.mat(nb), Rel = (M ? M.clone() : new THREE.Matrix4()).multiply(Mn ? Mn.clone().invert() : new THREE.Matrix4());
  const p0 = lp.map(([a]) => ctx.wpos(nb, a)), p1 = lp.map(([a]) => ctx.wpos(own, a));
  const C0 = new THREE.Vector3(); p0.forEach((p) => C0.add(p)); C0.divideScalar(n);
  const C1 = C0.clone().applyMatrix4(Rel), q = new THREE.Quaternion(); Rel.decompose(new THREE.Vector3(), q, new THREE.Vector3());
  const Lm = new THREE.Matrix3().setFromMatrix4(Rel), Km = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q)).transpose().multiply(Lm);
  const res = p1.map((p, j) => p.clone().sub(p0[j].clone().applyMatrix4(Rel))); // heal / stretch beyond the rigid turn
  let per = 0, md = 0; for (let j = 0; j < n; j++) { per += p0[j].distanceTo(p0[(j+1) % n]); md = Math.max(md, p0[j].distanceTo(p1[j])); }
  const ang = 2 * Math.acos(Math.min(1, Math.abs(q.w))), steps = Math.max(1, Math.min(24, Math.max(Math.ceil(ang / 0.14), Math.ceil(md / Math.max(3 * per / n, 1e-6)))));
  // The two ends are the cut loops as they are (they meet the parts' edges); the rings between sweep a smoothed copy, as
  // a cut zigzags along mesh edges and the zigzag swept along would show as ridges.
  const flat = (A) => { const F = new Float64Array(3 * n); A.forEach((v, j) => v.toArray(F, 3*j)); return F; };
  const D0 = flat(p0.map((p) => p.clone().sub(C0))), Rs = flat(res), hs = Math.max(1, Math.round(n / 60));
  const Ds = loopSmooth(D0, hs), Rss = loopSmooth(Rs, hs);
  const rings = [ring0], I = new THREE.Quaternion(), qt = new THREE.Quaternion(), d = new THREE.Vector3(), kd = new THREE.Vector3(), r3 = new THREE.Vector3();
  for (let k = 1; k <= steps; k++) {
    const t = 1 - k / steps, R = new Float32Array(3 * n), end = k === steps, Dk = end ? D0 : Ds, Rk = end ? Rs : Rss; qt.slerpQuaternions(I, q, t);
    for (let j = 0; j < n; j++) {
      d.fromArray(Dk, 3*j); kd.copy(d).applyMatrix3(Km);
      t3.copy(d).lerp(kd, t).applyQuaternion(qt).add(C0.clone().lerp(C1, t)).addScaledVector(r3.fromArray(Rk, 3*j), t).toArray(R, 3*j);
    }
    rings.push(R);
  }
  // cap over the neighbor's hole: rings shrinking to the center, each smoothed more (one fan from the zigzag loop to the
  // center would show as a pie)
  pl.nbFrom = out.length + (rings.length - 1) * 2 * n * 9; // the cap is the neighbor's surface: shown in its color
  const ed = per / n, rb = D0.reduce((m, _, i) => (i % 3 ? m : m + Math.hypot(D0[i], D0[i+1], D0[i+2]) / n), 0);
  const Kc = Math.max(2, Math.min(6, Math.round(rb / Math.max(3 * ed, 1e-6))));
  for (const t of [1 - 0.3 / Kc, ...Array.from({ length: Kc - 1 }, (_, k) => 1 - (k + 1) / Kc)]) {
    const Ls = loopSmooth(D0, Math.round((1 - t) * rb / Math.max(ed, 1e-6))), R = new Float32Array(3 * n);
    for (let j = 0; j < n; j++) { R[3*j] = C0.x + t * Ls[3*j]; R[3*j+1] = C0.y + t * Ls[3*j+1]; R[3*j+2] = C0.z + t * Ls[3*j+2]; }
    rings.push(R);
  }
  ringTris(rings, C0.toArray(), flip, out); return out;
}
function partCountsCached(ctx) { return (ctx.cnt ||= partCounts()); }
// Is part nb's moved cut still in the plane of part own's side of loop lp (turned in place on its joint, not lifted
// or tilted off it)? Compared with the loop's own out-of-plane spread, so a cut on a curved surface still counts.
function seatedOn(lp, own, nb, ctx) {
  if (!(nb > 0)) return false;
  const n = lp.length, P = lp.map(([a]) => ctx.wpos(own, a)), Q = lp.map(([a]) => ctx.wpos(nb, a)), C = new THREE.Vector3(), N = new THREE.Vector3();
  P.forEach((p) => C.add(p)); C.divideScalar(n);
  let r = 0;
  for (let k = 0; k < n; k++) { const a = P[k].clone().sub(C), b = P[(k+1) % n].clone().sub(C); N.add(a.cross(b)); r += P[k].distanceTo(C); }
  if (N.lengthSq() < 1e-18) return false;
  N.normalize(); r /= n;
  const spread = (pts) => pts.reduce((m, p) => Math.max(m, Math.abs(p.clone().sub(C).dot(N))), 0);
  return spread(Q) <= spread(P) + 0.03 * r;
}
// The plane of part nb's moved cut ({C, N}, N pointing away from part own) while that cut still sits over own's side
// of loop lp: its center within a loop radius of the hole's. Else null (nb moved clear of the hole).
function cutPlaneOver(lp, own, nb, ctx) {
  if (!(nb > 0)) return null;
  const n = lp.length, P = lp.map(([a]) => ctx.wpos(own, a)), Q = lp.map(([a]) => ctx.wpos(nb, a));
  const Cp = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), Np = new THREE.Vector3();
  P.forEach((p) => Cp.add(p)); Cp.divideScalar(n); Q.forEach((q) => C.add(q)); C.divideScalar(n);
  let r = 0;
  for (let k = 0; k < n; k++) {
    Np.add(P[k].clone().sub(Cp).cross(P[(k+1) % n].clone().sub(Cp))); N.add(Q[k].clone().sub(C).cross(Q[(k+1) % n].clone().sub(C)));
    r += P[k].distanceTo(Cp);
  }
  r /= n;
  if (N.lengthSq() < 1e-18 || Np.lengthSq() < 1e-18 || C.distanceTo(Cp) > r) return null;
  N.normalize(); Np.normalize();
  const b = partBox(nb), mid = new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), Mn = ctx.mat(nb);
  if (Mn) mid.applyMatrix4(Mn);
  if (mid.sub(C).dot(N) < 0) N.negate(); // toward the neighbor's body
  return { C, N };
}
// Closing triangles for every loop of part i (or of the unchanged rest, in mergedSoup), world space.
// nbTris (optional) collects [first triangle, end, neighbor] of each Anchor cap that lies on a neighbor's surface.
function capTris(plans, ctx, nbTris) {
  const out = [];
  for (const pl of plans) {
    delete pl.nbFrom; planTris(pl, ctx, out);
    if (nbTris && pl.nbFrom !== undefined && pl.nb > 0 && out.length > pl.nbFrom) nbTris.push([pl.nbFrom / 9, out.length / 9, pl.nb]);
  }
  return Float32Array.from(out);
}

// Display: the patches and sleeves of open gaps, drawn as their own mesh in the parts' colors.
let fillMesh = null;
function updateFillMesh() {
  if (fillMesh) { scene.remove(fillMesh); fillMesh.geometry.dispose(); fillMesh = null; }
  if (!mesh || !S.G) return;
  const ch = changedParts(); if (!ch.size) return;
  const ctx = fillCtx(), nb = neighborPairs(), involved = new Set();
  for (const k of nb) { const [a, b] = k.split("|").map(Number); if (ch.has(a) || ch.has(b)) { involved.add(a); involved.add(b); } }
  const pos = [], own = [];
  for (const l of involved) {
    const p = S.parts[l]; if (!p || p.visible === false || hasRep(p) || trimMeshes.has(l)) continue; // a trimmed part's caps are in its trim mesh
    for (const pl of loopPlans(partLoops(l, ctx), ctx)) {
      if (pl.kind !== "patch" && pl.kind !== "bridge") continue;
      const n0 = pos.length; delete pl.nbFrom; planTris(pl, ctx, pos);
      for (let k = n0; k < pos.length; k += 9) own.push(pl.nbFrom !== undefined && k >= pl.nbFrom && pl.nb > 0 ? pl.nb : l);
    }
  }
  if (!pos.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(pos), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pos.length), 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(smoothNormals(geo.getAttribute("position").array), 3));
  fillMesh = new THREE.Mesh(geo, material); fillMesh.userData.own = own; fillMesh.raycast = () => {};
  scene.add(fillMesh); colorFillMesh();
}
function colorFillMesh(plain = false) {
  if (!fillMesh) return;
  const col = fillMesh.geometry.getAttribute("color").array, own = fillMesh.userData.own, cs = new Map();
  own.forEach((l, t) => { if (!cs.has(l)) cs.set(l, shownColor(l, plain).convertSRGBToLinear()); const c = cs.get(l); for (let k = 0; k < 9; k += 3) { col[9*t+k] = c.r; col[9*t+k+1] = c.g; col[9*t+k+2] = c.b; } });
  fillMesh.geometry.getAttribute("color").needsUpdate = true;
}
const posKey = (P, o) => `${Math.round(P[o]*1e3)},${Math.round(P[o+1]*1e3)},${Math.round(P[o+2]*1e3)}`;
function smoothNormals(P) { // vertex normals averaged over triangles that share a position
  const N = new Float32Array(P.length), acc = new Map(), key = (o) => posKey(P, o);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let o = 0; o < P.length; o += 9) {
    a.fromArray(P, o); b.fromArray(P, o+3); c.fromArray(P, o+6);
    const f = b.clone().sub(a).cross(c.clone().sub(a));
    for (let k = 0; k < 9; k += 3) { const kk = key(o+k); const v = acc.get(kk); if (v) v.add(f); else acc.set(kk, f.clone()); }
  }
  for (let o = 0; o < P.length; o += 3) { const v = acc.get(key(o)).clone().normalize(); N[o] = v.x; N[o+1] = v.y; N[o+2] = v.z; }
  return N;
}
// What happens at the cut of parts js when they move: "open" (the default: the gap shows), "fill" or "anchor".
function setGap(js, mode) {
  js = js.filter((j) => j > 0 && S.parts[j] && !hasRep(S.parts[j]));
  if (!js.length) return;
  pushUndo();
  for (const j of js) { delete S.parts[j].anchor; delete S.parts[j].fill; if (mode === "anchor") S.parts[j].anchor = true; else if (mode === "fill") S.parts[j].fill = true; }
  const names = js.map((j) => S.parts[j].name).join(", "), s = js.length > 1 ? "" : "s";
  afterEdit(mode === "anchor" ? `Anchor: ${names} stay${s} joined to the body; the gap fills with new material`
    : mode === "fill" ? `Fill: the holes ${names} leave${s} are patched` : `Open: the gaps ${names} leave${s} show as cut`);
}
const setAnchor = (js, on) => setGap(js, on ? "anchor" : "fill"); // Anchor, or Fill

// ---------------------------------------------------------------- trim
// part.trim: a moved part loses whatever ends up inside other parts, e.g. a foot slid in under the body is cut off
// where it would poke into the body. The other parts keep their shape (a Fill patch on the neighbor counts as its
// surface). Works on the closed solids (partSoup), so the display, Part STLs, the 3MFs and the Merged STL all match.
const trimMeshes = new Map(); // part index -> trimmed display mesh (the part's faces in the main mesh are hidden)
const trimCache = new Map();
let trimTimer = 0;
const trimOn = (i) => i > 0 && !!S.parts[i]?.trim && !hasRep(S.parts[i]) && !isIdXf(S.parts[i].xf) && S.parts[i].visible !== false;
function worldBox(v) {
  const b = new THREE.Box3(); for (let o = 0; o < v.length; o += 3) b.expandByPoint(new THREE.Vector3(v[o], v[o+1], v[o+2])); return b;
}
// The part's closed solid minus every other visible part whose box meets it: { pos, nrm } (world, triangle soup).
function trimResult(i) {
  const key = `${xfKey}|${i}`;
  if (trimCache.has(key)) return trimCache.get(key);
  if (trimCache.size > 16) trimCache.clear();
  let out = null;
  const A = partSoup(i, true);
  if (A?.length) {
    const box = worldBox(A), cnt = partCounts(), ev = new Evaluator();
    ev.attributes = ["position", "normal"]; ev.useGroups = false;
    const brush = (v) => {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(v, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(smoothNormals(v), 3));
      const b = new Brush(g); b.updateMatrixWorld(); return b;
    };
    let R = brush(A), cut = 0;
    S.parts.forEach((q, j) => {
      if (j === i || j === 0 || q.visible === false || !partThere(j, cnt)) return;
      const B = partSoup(j, true); if (!B?.length || !worldBox(B).intersectsBox(box)) return;
      try { R = ev.evaluate(R, brush(B), SUBTRACTION); cut++; } catch (e) { console.warn(`trim ${q.name}:`, e); }
    });
    const g = R.geometry.index ? R.geometry.toNonIndexed() : R.geometry;
    const disp = Float32Array.from(g.getAttribute("position").array);
    out = { disp, nrm: Float32Array.from(g.getAttribute("normal").array), cut, get pos() { return (this._pos ||= cut ? closeTJunctions(disp, 1e-4).v : A); } };
  }
  trimCache.set(key, out); return out;
}
// The CSG result has T-junctions (a vertex of one triangle inside another's edge) along the cut. For export: weld
// it, then split those triangles at the vertices on their open edges, so the part is a closed solid again.
function snapWeld(v, tol) { // move vertices within tol of an earlier one onto it; drop triangles that collapse
  const g = new Map(), out = [], c = (x) => Math.floor(x / tol), rep = new Float32Array(3);
  const find = (x, y, z) => {
    const i = c(x), j = c(y), k = c(z);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) for (const p of g.get(`${i+a},${j+b},${k+d}`) || [])
      if ((p[0]-x)**2 + (p[1]-y)**2 + (p[2]-z)**2 <= tol*tol) return p;
    const p = [x, y, z], key = `${i},${j},${k}`; if (!g.has(key)) g.set(key, []); g.get(key).push(p); return p;
  };
  for (let o = 0; o < v.length; o += 9) {
    const P = [find(v[o], v[o+1], v[o+2]), find(v[o+3], v[o+4], v[o+5]), find(v[o+6], v[o+7], v[o+8])];
    if (P[0] === P[1] || P[1] === P[2] || P[0] === P[2]) continue;
    out.push(...P[0], ...P[1], ...P[2]);
  }
  return Float32Array.from(out);
}
function closeTJunctions(v, tol) {
  v = snapWeld(v, tol);
  for (let pass = 0; pass < 4; pass++) {
    const key = (o) => `${v[o]},${v[o+1]},${v[o+2]}`; // welded: equal points are exactly equal
    const E = new Map(), K = [];
    for (let o = 0; o < v.length; o += 9) { const k = [key(o), key(o+3), key(o+6)]; K.push(k); for (let e = 0; e < 3; e++) { const ab = k[e] + "|" + k[(e+1)%3]; E.set(ab, (E.get(ab) || 0) + 1); } }
    const open = []; const bv = new Map();
    K.forEach((k, t) => { for (let e = 0; e < 3; e++) if (!E.has(k[(e+1)%3] + "|" + k[e])) { open.push([t, e]); for (const c of [e, (e+1)%3]) bv.set(k[c], 9*t + 3*c); } });
    if (!open.length) return { v, open: 0 };
    // grid of boundary vertices
    const cell = 50 * tol, g = new Map(), gk = (x, y, z) => `${Math.floor(x/cell)},${Math.floor(y/cell)},${Math.floor(z/cell)}`;
    for (const [k, o] of bv) { const c = gk(v[o], v[o+1], v[o+2]); if (!g.has(c)) g.set(c, []); g.get(c).push(o); }
    const split = new Map(); // tri -> [[e, [t params, offsets]]]
    let found = 0;
    for (const [t, e] of open) {
      const a = 9*t + 3*e, b = 9*t + 3*((e+1)%3);
      const ax = v[a], ay = v[a+1], az = v[a+2], dx = v[b]-ax, dy = v[b+1]-ay, dz = v[b+2]-az, L2 = dx*dx+dy*dy+dz*dz;
      if (L2 < tol*tol) continue;
      const pts = [];
      const lo = [Math.min(ax, v[b]), Math.min(ay, v[b+1]), Math.min(az, v[b+2])].map((x) => Math.floor((x - 2*tol)/cell));
      const hi = [Math.max(ax, v[b]), Math.max(ay, v[b+1]), Math.max(az, v[b+2])].map((x) => Math.floor((x + 2*tol)/cell));
      if ((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1) > 4096) { // long edge: scan all
        for (const o of bv.values()) test(o);
      } else for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) for (const o of g.get(`${i},${j},${k}`) || []) test(o);
      function test(o) {
        const px = v[o]-ax, py = v[o+1]-ay, pz = v[o+2]-az, s = (px*dx+py*dy+pz*dz) / L2;
        if (s <= 1e-6 || s >= 1 - 1e-6) return;
        const ex = px - s*dx, ey = py - s*dy, ez = pz - s*dz;
        if (ex*ex+ey*ey+ez*ez > 4*tol*tol) return;
        const kk = key(o); if (kk === key(a) || kk === key(b)) return;
        pts.push([s, o]);
      }
      if (!pts.length) continue;
      pts.sort((x, y) => x[0] - y[0]); found++;
      if (!split.has(t)) split.set(t, [[], [], []]);
      split.get(t)[e] = pts.filter((p, i) => !i || key(p[1]) !== key(pts[i-1][1])).map((p) => p[1]);
    }
    if (!found) return { v, open: open.length };
    const out = [];
    for (let t = 0, o = 0; o < v.length; o += 9, t++) {
      const sp = split.get(t);
      if (!sp) { for (let k = 0; k < 9; k++) out.push(v[o+k]); continue; }
      const poly = []; for (let e = 0; e < 3; e++) { poly.push([v[o+3*e], v[o+3*e+1], v[o+3*e+2]]); for (const p of sp[e]) poly.push([v[p], v[p+1], v[p+2]]); }
      const c = [0, 1, 2].map((k) => (v[o+k] + v[o+3+k] + v[o+6+k]) / 3);
      for (let i = 0; i < poly.length; i++) out.push(...c, ...poly[i], ...poly[(i+1) % poly.length]);
    }
    v = Float32Array.from(out);
  }
  return { v, open: -1 };
}

function clearTrimMeshes() {
  if (!trimMeshes.size) return;
  for (const m of trimMeshes.values()) { scene.remove(m); m.geometry.dispose(); }
  trimMeshes.clear(); updateVisibility();
}
function scheduleTrim() {
  clearTimeout(trimTimer);
  if (!S.parts.some((_, i) => trimOn(i))) return;
  trimTimer = setTimeout(updateTrim, gizmo?.dragging ? 250 : 0);
}
function updateTrim() {
  clearTrimMeshes();
  if (!mesh || !S.G) return;
  S.parts.forEach((p, i) => {
    if (!trimOn(i)) return;
    const t = trimResult(i); if (!t?.disp.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(t.disp, 3)); g.setAttribute("normal", new THREE.BufferAttribute(t.nrm, 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(t.disp.length), 3));
    g.computeBoundsTree();
    const m = new THREE.Mesh(g, material); // the main mesh's material and vertex colors, so the part keeps its exact color
    m.userData.part = i; trimMeshes.set(i, m); scene.add(m);
  });
  updateVisibility(); updateFillMesh(); updateColors();
}
function setTrim(js, on) {
  js = js.filter((j) => j > 0 && S.parts[j] && !hasRep(S.parts[j]));
  if (!js.length) return;
  pushUndo();
  for (const j of js) { if (on) S.parts[j].trim = true; else delete S.parts[j].trim; }
  const names = js.map((j) => S.parts[j].name).join(", ");
  afterEdit(on ? `Trim: ${names} ${js.length > 1 ? "are" : "is"} cut where ${js.length > 1 ? "they overlap" : "it overlaps"} other parts (after a move)` : `Trim off on ${names}`);
}
// ---------------------------------------------------------------- connectors
// S.conns = [{ a, b, p, peg, shape, style, d, depth, clr }]: a connector joins parts a and b (uids) across one
// seam (core.seamArcs), like the Cut tool's connectors in OrcaSlicer. p (original coordinates) picks the seam: of the
// seams between a and b, the one nearest p, so it follows the cut when the split changes, and two parts that touch
// twice (a stick through a fist) can have one at each. With no seam left between them it does nothing until there is.
// peg: the uid of the part the peg sticks out of (a plug: the matching hole is in the other part), or null for a
// dowel (a hole in both and a separate peg that prints on its own). Sizes in mm: d is the width across flats (a
// circle's diameter), depth how far the peg goes into the other part, clr the clearance added to the hole on every
// side (and at its bottom).
// They go only into the files whose parts print apart: Part STLs and the multi-part 3MF (and Send to Orca as Parts).
// The geometry is built into the cut's cap (connLoopTris), not by CSG, so the parts stay closed and manifold.
const CONN_SIDES = { circle: 48, square: 4, hex: 6, triangle: 3 };
const CONN_TAPER = 0.6; // frustum: the tip is this fraction of the base
// mm of material the fit check wants around a hole: about two wall lines each for the hole and for the part's outer
// surface (0.42-0.45 mm lines on a 0.4 mm nozzle). Any thinner and the two merge into one weak skin.
const CONN_WALL = 2;
const CONN_MAX = 10; // largest pin Add gives a seam, mm
let connOn = false; // true while building files whose parts print apart
const V3 = THREE.Vector3;

function newell(P) {
  const n = new V3();
  for (let k = 0; k < P.length; k++) { const p = P[k], q = P[(k+1) % P.length]; n.x += (p.y - q.y) * (p.z + q.z); n.y += (p.z - q.z) * (p.x + q.x); n.z += (p.x - q.x) * (p.y + q.y); }
  return n;
}
function planeBasis(n) { // x, y with x × y = n
  const h = Math.abs(n.z) < 0.9 ? new V3(0, 0, 1) : new V3(1, 0, 0), x = new V3().crossVectors(h, n).normalize();
  return [x, new V3().crossVectors(n, x)];
}
function inPoly(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function segDist([ax, ay], [bx, by], x, y) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  return Math.hypot(ax + t * dx - x, ay + t * dy - y);
}
const polyDist = (P, x, y) => { let m = Infinity; for (let i = 0; i < P.length; i++) m = Math.min(m, segDist(P[i], P[(i+1) % P.length], x, y)); return m; };
// The point inside polygon P (2D) farthest from its edges (pole of inaccessibility), and that distance: a grid
// search, refined around the best cell.
function poleOf(P) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  let best = { x: 0, y: 0, d: -1 }, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2;
  for (let it = 0, N = 32; it < 4; it++, N = 10) {
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = cx - hx + 2 * hx * i / N, y = cy - hy + 2 * hy * j / N, d = inPoly(P, x, y) ? polyDist(P, x, y) : -1;
      if (d > best.d) best = { x, y, d };
    }
    if (best.d < 0) return best;
    cx = best.x; cy = best.y; hx *= 4 / N; hy *= 4 / N;
  }
  return best;
}
// Triangles over a cut: loop P (points, the way the part's boundary runs) with holes (point rings), laid out flat on
// a plane: the loop's own (N: the cap's outward normal) or, if that folds, one of alts. Index triples into
// [...P, ...holes.flat()], wound to face along N; null when no plane gives a clean layout. Clean: every loop and hole
// edge in one triangle and every other edge in two (so the part stays closed), all triangles the same way round and
// together exactly the loop's area less the holes' (so none overlap: the cap never crosses itself), and no edge
// between two loop points the part's surface already joins (joined(i, j)): that would fold a cap triangle onto a
// surface one. A loop that doubles back on itself (a ragged cut) lays out flat on no plane; with one hole it's zipped
// to the hole instead (zipCap).
function capFaces(P, holes, N, alts, joined) {
  const all = [...P, ...holes.flat()], ends = [0, P.length, ...holes.map((h) => h.length)].map((_, i, a) => a.slice(0, i + 1).reduce((t, v) => t + v, 0)).slice(1);
  for (const a of [N, ...alts]) {
    const n = a.dot(N) < 0 ? a.clone().negate() : a; if (n.dot(N) < 0.3) continue;
    const [x0, y0] = planeBasis(n), x = x0.clone().multiplyScalar(Math.cos(0.3)).addScaledVector(y0, Math.sin(0.3)), y = new V3().crossVectors(n, x);
    const XY = all.map((p) => { const d = p.clone().sub(P[0]); return new THREE.Vector2(d.dot(x), d.dot(y)); }); // turned off the axes: earcut drops points exactly in line
    const ring = (i0, i1) => { let A = 0; for (let i = i0; i < i1; i++) { const p = XY[i], q = XY[i + 1 < i1 ? i + 1 : i0]; A += p.x * q.y - q.x * p.y; } return A / 2; };
    const outer = ring(0, P.length); if (!(outer < 0)) continue; // the boundary runs clockwise seen along N
    let want = -outer; for (let h = 1; h < ends.length; h++) want -= Math.abs(ring(ends[h - 1], ends[h]));
    const faces = THREE.ShapeUtils.triangulateShape(XY.slice(0, P.length), holes.map((_, h) => XY.slice(ends[h], ends[h + 1])));
    let sum = 0; const ar = faces.map(([i, j, k]) => { const v = (XY[j].x - XY[i].x) * (XY[k].y - XY[i].y) - (XY[j].y - XY[i].y) * (XY[k].x - XY[i].x); sum += v; return v; });
    const flip = sum < 0, tol = 1e-9 * Math.abs(outer) + 1e-12;
    if (ar.some((v) => (flip ? -v : v) < -tol) || Math.abs(Math.abs(sum) / 2 - want) > 1e-6 * Math.abs(outer) + 1e-9) continue;
    const F = faces.map(([i, j, k]) => (flip ? [i, k, j] : [i, j, k])), n0 = P.length;
    const chord = (i, j) => i < n0 && j < n0 && (j - i + n0) % n0 !== 1 && (i - j + n0) % n0 !== 1 && joined(i, j);
    if (closedCap(F, ends) && !F.some(([i, j, k]) => chord(i, j) || chord(j, k) || chord(k, i))) return F;
  }
  const Z = holes.length === 1 && alts.length ? zipCap(P, holes[0], N, alts[0]) : null;
  return Z && closedCap(Z, ends) ? Z : null;
}
// Faces F (index triples) close loop [0, ends[0]) and holes [ends[h-1], ends[h]): each directed edge once, a loop
// edge only against the loop, a hole edge once either way, any other edge in both directions.
function closedCap(F, ends) {
  const E = new Set(), rim = new Set();
  for (const f of F) for (let e = 0; e < 3; e++) { const k = `${f[e]}|${f[(e + 1) % 3]}`; if (E.has(k)) return false; E.add(k); }
  for (let h = 0, i0 = 0; h < ends.length; i0 = ends[h++]) for (let i = i0; i < ends[h]; i++) {
    const j = i + 1 < ends[h] ? i + 1 : i0, fwd = E.has(`${i}|${j}`), rev = E.has(`${j}|${i}`);
    if (h ? fwd === rev : fwd || !rev) return false;
    rim.add(`${i}|${j}`); rim.add(`${j}|${i}`);
  }
  for (const k of E) if (!rim.has(k)) { const [i, j] = k.split("|"); if (!E.has(`${j}|${i}`)) return false; }
  return true;
}
// The loop zipped to the hole by angle around the hole's center, seen along the hole's axis z: closed by
// construction, like the plain fan cap, and folding where the loop doubles back, as the fan does. It wants the loop to
// go round the hole once, and folds (area facing back) under 5% of the cap or no more than the fan's; else null.
function zipCap(P, H, N, z) {
  const n = z.dot(N) < 0 ? z.clone().negate() : z; if (n.dot(N) < 0.3) return null;
  const [x, y] = planeBasis(n), C = H.reduce((c, p) => c.add(p), new V3()).divideScalar(H.length);
  const T = 2 * Math.PI, wrap = (t) => (((t % T) + 1.5 * T) % T) - T / 2;
  const ang = (p) => { const d = p.clone().sub(C); return Math.atan2(d.dot(y), d.dot(x)); };
  const unwrap = (a) => { for (let i = 1; i < a.length; i++) a[i] = a[i - 1] + wrap(a[i] - a[i - 1]); return a; };
  const nP = P.length, A = [...P.keys()].reverse(), a = unwrap(A.map((i) => ang(P[i]))); // counterclockwise: the loop runs clockwise
  if (Math.abs(a[nP - 1] + wrap(a[0] - a[nP - 1]) - a[0] - T) > 0.1) return null;
  let B = [...H.keys()], b = unwrap(B.map((j) => ang(H[j])));
  if (b[B.length - 1] < b[0]) B.reverse();
  const j0 = B.reduce((m, _, j) => (Math.abs(wrap(ang(H[B[j]]) - a[0])) < Math.abs(wrap(ang(H[B[m]]) - a[0])) ? j : m), 0);
  B = [...B.slice(j0), ...B.slice(0, j0)]; b = unwrap(B.map((j) => ang(H[j])));
  const shift = Math.round((a[0] - b[0]) / T) * T, nH = B.length;
  const aAt = (i) => (i < nP ? a[i] : a[0] + T), bAt = (j) => (j < nH ? b[j] + shift : b[0] + shift + T);
  const F = [];
  let top = -Infinity;
  for (let i = 0, j = 0; i < nP || j < nH;) {
    top = Math.max(top, aAt(i + 1));
    if (j >= nH || (i < nP && top <= bAt(j + 1))) { F.push([A[i], A[(i + 1) % nP], nP + B[j % nH]]); i++; }
    else { F.push([A[i % nP], nP + B[(j + 1) % nH], nP + B[j]]); j++; }
  }
  const all = [...P, ...H, P.reduce((q, p) => q.add(p), new V3()).divideScalar(nP)], folds = (T) => {
    let pos = 0, neg = 0;
    for (const [i, j, k] of T) { const v = new V3().crossVectors(all[j].clone().sub(all[i]), all[k].clone().sub(all[i])).dot(n); if (v > 0) pos += v; else neg -= v; }
    return neg / pos;
  };
  return folds(F) < Math.max(0.05, folds(P.map((_, i) => [all.length - 1, (i + 1) % nP, i]))) ? F : null;
}

// Seams of the current split: core.seamArcs, with at / of numbering the seams one pair of parts shares. Each seam
// caches what's worked out from it (the cut it's on, its pin, connector fits) until the split or the mesh changes.
let seamCache = { key: "", list: [] };
function seams() {
  const key = S.G ? `${S.nF}|${S.nV}|${fullHash()}|${S.parts.map((p) => JSON.stringify(p.solid || 0)).join(",")}` : "";
  if (seamCache.key !== key) {
    // curved seams from where the parts' faces meet; a plane cut's seams are the faces its pieces' solids share, one
    // per outline, so a piece inside the model (no faces of its own) has its seams too
    const list = S.G ? core.seamArcs(S).filter((s) => famOf(s.a) === null || famOf(s.a) !== famOf(s.b)) : [], n = new Map();
    if (S.G) list.push(...pieceSeams());
    for (const s of list) { const k = `${s.a}|${s.b}`; n.set(k, (n.get(k) || 0) + 1); s.at = n.get(k); s.fits = new Map(); }
    for (const s of list) s.of = n.get(`${s.a}|${s.b}`);
    seamCache = { key, list };
  }
  return seamCache.list;
}
// Whether some piece's faces lie past one of its cuts (painted there from a neighbor piece).
function paintedAcross() {
  for (let f = 0; f < S.nF; f++) {
    const q = S.parts[S.labels[f]]?.solid; if (!q) continue;
    for (let c = 0; c < 3; c++) { const v = S.tri[3*f+c]; for (const { n, d, s } of q.hs) if (s * (n[0] * S.pos[3*v] + n[1] * S.pos[3*v+1] + n[2] * S.pos[3*v+2] - d) < -1e-3) return true; }
  }
  return false;
}
// Seams between pieces of one solid: { a, b, plane: { ka, kb, j }, closed, edges: [], pts (outline, mesh coordinates) }
// for each outline j of the face pieces a and b share on the plane of a's cut ka (b's cut kb).
function pieceSeams() {
  const out = [], fams = new Map();
  S.parts.forEach((p, i) => { if (famOf(i) !== null) { if (!fams.has(p.solid.fam)) fams.set(p.solid.fam, []); fams.get(p.solid.fam).push(i); } });
  for (const mem of fams.values()) for (const a of mem) for (const b of mem) {
    if (b <= a) continue;
    const A = S.parts[a].solid.hs, B = S.parts[b].solid.hs;
    for (let ka = 0; ka < A.length; ka++) {
      const kb = B.findIndex((g) => samePlane(A[ka], g)); if (kb < 0) continue;
      for (const { lp, j } of planeFaces(a, ka, b, kb).list) out.push({ a, b, plane: { ka, kb, j }, closed: true, edges: [], pts: lp.map((q) => new V3(...q)) });
    }
  }
  return out;
}
const samePlane = (h, g) => h.s === -g.s && Math.abs(h.d - g.d) < 1e-6 && h.n.every((x, k) => Math.abs(x - g.n[k]) < 1e-9);
// A seam's points (mesh coordinates), in order along it.
const seamPts = (s) => s.pts || s.edges.map(([u]) => new V3(S.pos[3*u], S.pos[3*u+1], S.pos[3*u+2]));
// Pieces made by plane cuts (core.solidPiece) and the cut faces between them.
function famOf(i) {
  if (!S.parts[i]?.solid) return null;
  solidCache(); const k = `ok:${i}`;
  if (!solidMemo.base.has(k)) solidMemo.base.set(k, core.isSolidPiece(S, i));
  return solidMemo.base.get(k) ? S.parts[i].solid.fam : null;
}
const seamName = (s, from = -1) => { const o = from === s.a ? s.b : from === s.b ? s.a : -1, t = o > 0 ? S.parts[o].name : `${S.parts[s.a].name} and ${S.parts[s.b].name}`; return s.of > 1 ? `${t} (${s.at})` : t; };
// Which points of part l's boundary loop lp its surface joins by an edge: (i, j) => bool, i and j indexes into lp.
const linkCache = new Map();
function loopJoined(l, lp) {
  const k = `${l}|${core.loopKey(lp)}|${S.nF}|${fullHash()}`;
  if (!linkCache.has(k)) {
    if (linkCache.size > 500) linkCache.clear();
    const at = new Map(lp.map(([a], i) => [a, i])), E = new Set();
    for (let f = 0; f < S.nF; f++) if (S.labels[f] === l) for (let e = 0; e < 3; e++) {
      const i = at.get(S.tri[3*f+e]), j = at.get(S.tri[3*f+(e+1)%3]); if (i !== undefined && j !== undefined) E.add(Math.min(i, j) * lp.length + Math.max(i, j));
    }
    linkCache.set(k, E);
  }
  const E = linkCache.get(k), n = lp.length;
  return (i, j) => E.has(Math.min(i, j) * n + Math.max(i, j));
}
// Loop lp's runs by the part across each edge: [{ i0, i1, nb }], edges i0 .. i1 - 1 of lp (read mod lp.length), one
// run when a single part is across the whole loop. Where runs meet, a third part starts (a T-junction).
function loopRuns(lp, hash) {
  const tw = twinLabels(hash), nV = S.nV, n = lp.length, nb = lp.map(([a, b]) => tw.get(b * nV + a) ?? -1);
  const s0 = nb.findIndex((v, i) => v !== nb[(i + n - 1) % n]);
  if (s0 < 0) return [{ i0: 0, i1: n, nb: nb[0] }];
  const runs = [];
  for (let i = s0; i < s0 + n;) { let j = i + 1; while (j < s0 + n && nb[j % n] === nb[i % n]) j++; runs.push({ i0: i, i1: j, nb: nb[i % n] }); i = j; }
  return runs;
}
// The cut a seam is on, as part l sees it: a closed seam's boundary loop of l; an open one's (a T-junction) stretch
// of that loop, closed by the straight line between its ends, where the third part starts. With a connector in it,
// the loop's cap is built from one such face per stretch (connLoopTris), so each seam's face is flat to its pin.
// { key, loop (the loop's key), span ([i0, i1]: P is lp's points i0 .. i1) or null, split (the loop splits cleanly
// into faces), P (points), out (unit normal out of l, Newell), joined (loopJoined, on P's indexes) }.
function cutOf(l, s) {
  if (s.plane) return planeCutOf(l, s);
  const nV = S.nV, hash = fullHash(), keys = new Set(s.edges.map(([u, v]) => (l === s.a ? u * nV + v : v * nV + u)));
  let lp = null, best = 0;
  for (const q of partLoops(l, { hash })) { let c = 0; for (const [u, v] of q) if (keys.has(u * nV + v)) c++; if (c > best) { best = c; lp = q; } }
  if (!lp) return null;
  const n = lp.length, joined = loopJoined(l, lp), at = (k) => lp[k % n][0];
  const runs = loopRuns(lp, hash), run = s.closed ? null : runs.find((r) => r.i1 - r.i0 < n && keys.has(at(r.i0) * nV + lp[r.i0 % n][1]));
  const idx = run ? Array.from({ length: run.i1 - run.i0 + 1 }, (_, q) => (run.i0 + q) % n) : lp.map((_, i) => i);
  const P = idx.map((i) => new V3(S.pos[3*at(i)], S.pos[3*at(i)+1], S.pos[3*at(i)+2]));
  // the lines between runs' ends mustn't be edges the surface already has (they'd fold a face onto it)
  const split = !run || runs.every((r) => r.i1 - r.i0 >= 2 && !joined(r.i0 % n, r.i1 % n));
  return { key: run ? `${core.loopKey(lp)}@${at(run.i0)}` : core.loopKey(lp), loop: core.loopKey(lp), span: run && [run.i0, run.i1], split, P, out: newell(P).negate().normalize(), joined: run ? (i, j) => joined(idx[i], idx[j]) : joined };
}
// A plane seam's cut, as piece l sees it. P is the outline of the face the two pieces share on that plane.
// The outlines of the face piece l shares with piece o on the plane of its cut k (o's cut ko): the face lies on that
// plane and inside both pieces' other cuts. [{ lp: [[x, y, z], ...], j }], wound counterclockwise seen from out.
function planeFaces(l, k, o, ko) {
  const h = S.parts[l].solid.hs[k], hs = [...S.parts[l].solid.hs.filter((_, j) => j !== k), ...S.parts[o].solid.hs.filter((_, j) => j !== ko), h];
  const face = core.solidPiece(S, l, solidCache(), { hs, face: hs.length - 1 });
  const out = new V3(...h.n).multiplyScalar(-h.s), [x, y] = planeBasis(out);
  const area = (lp) => { let a = 0; for (let j = 0; j < lp.length; j++) { const p = new V3(...lp[j]), q = new V3(...lp[(j+1) % lp.length]); a += p.dot(x) * q.dot(y) - q.dot(x) * p.dot(y); } return a; };
  return { out, list: (face || []).map((lp, j) => ({ lp, j })).filter(({ lp }) => area(lp) > 0) };
}
// The outline in list nearest to points pts.
function nearestOutline(list, pts) {
  const near = (lp) => pts.reduce((m, p) => Math.min(m, lp.reduce((q, x) => Math.min(q, p.distanceToSquared(new V3(...x))), Infinity)), Infinity);
  return list.reduce((m, o) => (near(o.lp) < near(m.lp) ? o : m));
}
function planeCutOf(l, s) {
  const k = l === s.a ? s.plane.ka : s.plane.kb, o = l === s.a ? s.b : s.a, ko = l === s.a ? s.plane.kb : s.plane.ka;
  const { out, list } = planeFaces(l, k, o, ko); if (!list.length) return null;
  const { lp, j } = l === s.a ? list.find((o) => o.j === s.plane.j) || list[0] : nearestOutline(list, s.pts);
  // wound like a boundary loop's cut (its Newell normal into the piece)
  return { key: `plane:${k}:${S.parts[o].uid ?? o}:${j}`, group: `plane:${k}`, loop: `plane:${k}`, span: null, split: true, P: lp.map((q) => new V3(...q)).reverse(), out, joined: () => false };
}
const seamCuts = (s) => (s.cuts ||= [cutOf(s.a, s), cutOf(s.b, s)]);
// Where a seam takes a pin: the point of the seam's face (cutOf) farthest from its edge (poleOf), the face's normal
// (from a into b) and that distance D. { C, n, D } or { why }.
function seamPin(s) {
  if (s.pin) return s.pin;
  const [ca, cb] = seamCuts(s);
  if (!ca || !cb) return (s.pin = { why: "This cut can't take a connector." });
  const pts = ca.P, O = pts.reduce((m, p) => m.add(p), new V3()).divideScalar(pts.length), n = ca.out.clone();
  const [x, y] = planeBasis(n), pole = poleOf(pts.map((p) => { const d = p.clone().sub(O); return [d.dot(x), d.dot(y)]; }));
  if (!(pole.d > 0)) return (s.pin = { why: "The parts touch along a line here, with no room for a pin." });
  return (s.pin = { C: O.clone().addScaledVector(x, pole.x).addScaledVector(y, pole.y), n, D: pole.d });
}
const connPoly = (shape, r) => { // convex cross-section, counterclockwise, r = across-flats radius
  const n = CONN_SIDES[shape] || 48, a0 = shape === "square" ? Math.PI / 4 : shape === "triangle" ? Math.PI / 2 : 0, rc = r / Math.cos(Math.PI / n);
  return Array.from({ length: n }, (_, k) => { const a = a0 + 2 * Math.PI * k / n; return [rc * Math.cos(a), rc * Math.sin(a)]; });
};
// Closed solid along local +Z through rings [[across-flats radius, z], ...] (bottom to top): the ghosts and dowels.
function ringSolid(shape, rings) {
  const out = [], R = rings.map(([r, z]) => connPoly(shape, r).map(([x, y]) => [x, y, z])), n = R[0].length;
  for (let j = 0; j + 1 < R.length; j++) for (let k = 0; k < n; k++) {
    const b0 = R[j][k], b1 = R[j][(k+1) % n], t0 = R[j+1][k], t1 = R[j+1][(k+1) % n];
    out.push(...b0, ...b1, ...t1, ...b0, ...t1, ...t0);
  }
  const B = R[0], T = R[R.length - 1], cb = [0, 0, rings[0][1]], ct = [0, 0, rings[rings.length - 1][1]];
  for (let k = 0; k < n; k++) { out.push(...cb, ...B[(k+1) % n], ...B[k]); out.push(...ct, ...T[k], ...T[(k+1) % n]); }
  return Float32Array.from(out);
}
// Connector c (size d, depth) on seam s: frame F (original coordinates; +Z = the way the peg points, from the plug's
// part into the hole's part (a dowel: from a into b), origin = the seam's pin), what each part gets at its cut (spec:
// part -> { hole, shape, r0, r1, z1 }; cut: part -> its cut) and ghost solids.
function connPlan(c, s, d, depth) {
  const pin = seamPin(s); if (pin.why) return { why: pin.why };
  const [ca, cb] = seamCuts(s), plug = !!c.peg, plugOn = plug ? (S.parts[s.a].uid === c.peg ? s.a : s.b) : -1, holeIn = plug ? (plugOn === s.a ? s.b : s.a) : -1;
  const z = plugOn === s.b ? pin.n.clone().negate() : pin.n.clone(), [x, y] = planeBasis(z);
  // at the connector's point (a seam can take several), on the seam's plane; without one, at the seam's pin
  const at = c.p ? new V3(...c.p) : pin.C.clone(); at.addScaledVector(pin.n, -at.clone().sub(pin.C).dot(pin.n));
  const F = new THREE.Matrix4().makeBasis(x, y, z).setPosition(at);
  const r = d / 2, h = depth, cl = Math.max(0, c.clr), dz = cl + 0.2, tip = plug && c.style === "frustum" ? CONN_TAPER : 1;
  const hole = (z1) => ({ hole: true, shape: c.shape, r0: r + cl, r1: r * (1 + (tip - 1) * Math.abs(z1) / h) + cl, z1 });
  const spec = new Map(), base = { s, F, spec, cut: new Map([[s.a, ca], [s.b, cb]]), plugOn, holeIn, dowel: !plug };
  if (plug) {
    spec.set(plugOn, { hole: false, shape: c.shape, r0: r, r1: r * tip, z1: h });
    spec.set(holeIn, hole(h + dz));
    return { ...base, peg: ringSolid(c.shape, [[r, 0], [r * tip, h]]), hole: ringSolid(c.shape, [[r + cl, 0], [spec.get(holeIn).r1, h + dz]]) };
  }
  spec.set(s.a, hole(-h - dz)); spec.set(s.b, hole(h + dz));
  return { ...base, peg: ringSolid(c.shape, [[r, -h], [r, h]]), hole: ringSolid(c.shape, [[r + cl, -h - dz], [r + cl, h + dz]]) };
}
// World matrix of part j's copy of a connector: it moves with that part, but stays true to size and square to the
// part's cut when the part is scaled or stretched, so a peg still fits the hole in the unscaled neighbor.
function connWorld(pl, j) {
  const M = partMat(j), x = new V3(), y = new V3(), z = new V3(); pl.F.extractBasis(x, y, z);
  z.applyMatrix3(new THREE.Matrix3().getNormalMatrix(M)).normalize(); x.transformDirection(M); y.transformDirection(M);
  x.addScaledVector(z, -x.dot(z)).normalize(); y.addScaledVector(z, -y.dot(z)).addScaledVector(x, -y.dot(x)).normalize();
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(new V3().setFromMatrixPosition(pl.F).applyMatrix4(M));
}
// Point-in-solid test for a closed triangle soup (ray parity, three directions, majority vote).
function solidTest(v) {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(v, 3));
  const bvh = new MeshBVH(g), dirs = [new V3(1, 0.13, 0.07), new V3(-0.11, 1, 0.05), new V3(0.09, -0.06, 1)].map((d) => d.normalize());
  const ray = new THREE.Ray();
  return (p) => dirs.reduce((s, d) => { ray.set(p, d); return s + (bvh.raycast(ray, THREE.DoubleSide).length % 2); }, 0) >= 2;
}
const insideCache = new Map();
function insideOf(j) { // point-in-part test on part j's closed original mesh (faces + fan caps), cached
  const key = `${j}|${S.nF}|${fullHash()}`;
  if (!insideCache.has(key)) { if (insideCache.size > 24) insideCache.clear(); const v = solidSoup(j, false) || partMesh(j)?.verts; insideCache.set(key, v ? solidTest(Float32Array.from(v)) : null); }
  return insideCache.get(key);
}
// Part j's cross-section of a connector where it meets the cut (original coordinates).
const connRing = (pl, j) => { const sp = pl.spec.get(j); return connPoly(sp.shape, sp.r0).map(([x, y]) => new V3(x, y, 0).applyMatrix4(pl.F)); };
// What keeps a connector from fitting its seam, as a sentence ("" = it fits). Checked on the original geometry: each
// cut must face the way its peg or hole goes and lay out flat with the pin's cross-section in it (capFaces), clear of
// the cut's edge (by CONN_WALL around a hole); each hole, with CONN_WALL of material around it, must stay inside its
// part below the cut's bumps near it.
function connFitWhy(pl) {
  if (pl.why) return pl.why;
  const z = new V3().setFromMatrixColumn(pl.F, 2), C = new V3().setFromMatrixPosition(pl.F), bad = [];
  for (const [j, sp] of pl.spec) {
    const cut = pl.cut.get(j), nm = S.parts[j].name;
    if (!cut.split) return `The cut on ${nm} is too ragged where the other parts meet it.`;
    if (cut.out.dot(z) * (sp.hole ? -Math.sign(sp.z1) : 1) < 0.5) return `The cut on ${nm} is too slanted for a pin here.`;
    const ring = connRing(pl, j), wall = sp.hole ? CONN_WALL : 0.2, [bx, by] = planeBasis(z); // seen along the pin
    const flat = (p) => { const d = p.clone().sub(C); return [d.dot(bx), d.dot(by)]; }, P2 = cut.P.map(flat), R2 = ring.map(flat);
    if (R2.some(([x, y]) => !inPoly(P2, x, y) || polyDist(P2, x, y) < wall) || P2.some(([x, y]) => inPoly(R2, x, y)))
      return `The ${sp.hole ? "hole" : "peg"} is too big for the cut on ${nm}.`;
    if (!connCutFaces(cut, [pl], j)) return `The cut on ${nm} is too uneven to take a connector here.`;
    if (!sp.hole) continue;
    const R = sp.r0 / Math.cos(Math.PI / (CONN_SIDES[sp.shape] || 48)) + CONN_WALL + 1, sg = Math.sign(sp.z1), z1 = Math.abs(sp.z1), test = insideOf(j), pts = [];
    // how far the cut strays from the pin's plane near it (its edge nearby, or where the axis enters the part): closer to
    // the cut, the test meets the test mesh's fan cap, not the part
    let bump = 0;
    for (const p of cut.P) { const d = p.clone().sub(C), h = d.dot(z); if (d.lengthSq() - h * h < R * R) bump = Math.max(bump, Math.abs(h)); }
    if (test) for (let h = 0; h < z1 && !test(C.clone().addScaledVector(z, sg * h)); h += 0.25) bump = Math.max(bump, h + 0.25);
    for (const [r, zz] of [[sp.r0 + CONN_WALL, 0.3], [(sp.r0 + sp.r1) / 2 + CONN_WALL, z1 / 2], [sp.r1 + CONN_WALL, z1], [0, z1 + CONN_WALL]]) {
      if (zz < bump + 0.3 && r) continue;
      for (let a = 0; a < 8; a++) { const t = a * Math.PI / 4; pts.push(new V3(r * Math.cos(t), r * Math.sin(t), sg * zz).applyMatrix4(pl.F)); if (!r) break; }
    }
    if (test && pts.some((q) => !test(q))) bad.push(nm);
  }
  return bad.length ? `The ${bad.length > 1 ? "holes break" : "hole breaks"} out of ${bad.join(" and ")} (or leave less than ${CONN_WALL} mm of wall): make it smaller or shallower.` : "";
}
const connGeoKey = (c, d, depth) => `${c.peg ?? ""}|${c.shape}|${c.style}|${c.clr}|${d}|${depth}|${c.p ? c.p.join(",") : ""}`;
function connFitCached(c, s, d, depth) { // connFitWhy, cached on the seam
  const k = connGeoKey(c, d, depth);
  if (!s.fits.has(k)) s.fits.set(k, connFitWhy(connPlan(c, s, d, depth)));
  return s.fits.get(k);
}
// The size Add gives a connector: the largest d (0.5 mm steps, at most CONN_MAX and the distance from the pin to the
// cut's edge) that fits, as deep as it is wide or else 0.6 of that, before trying a smaller d. { d, depth, why }; d 0:
// none fits, and why says why the smallest didn't.
function connAutoSize(c, s) {
  const k = `auto|${connGeoKey(c, 0, 0)}`;
  if (s.fits.has(k)) return s.fits.get(k);
  const pin = seamPin(s);
  let out = { d: 0, depth: 0, why: pin.why || "" };
  if (!pin.why) search: for (let d = Math.min(CONN_MAX, Math.floor(pin.D * 2) / 2); d >= 1; d -= 0.5) {
    let last = 0;
    for (const f of [1, 0.6]) {
      const depth = Math.max(2, Math.min(15, Math.round(d * f * 2) / 2)); if (depth === last) continue; last = depth;
      const why = connFitCached(c, s, d, depth);
      if (!why) { out = { d, depth, why: "" }; break search; }
      out.why = why;
    }
  }
  s.fits.set(k, out); return out;
}
// Why seam s gets no connector however it's sized ("" = it can have one): the parts must print apart there.
function connGate(s) {
  for (const j of [s.a, s.b]) {
    const p = S.parts[j];
    if (hasRep(p)) return `${p.name} is replaced with a file, so it gets no connector.`;
    if (trimOn(j)) return `Trim is on for ${p.name}, so it gets no connector.`;
  }
  const ctx = fillCtx(), cuts = seamCuts(s);
  if (s.plane) return "";
  for (const [k, j] of [s.a, s.b].entries()) { // a seam a plane cut runs across belongs to two pieces, so it gets no connector
    if (famOf(j) !== null && cuts[k] && !famLoops(famOf(j)).has(cuts[k].loop)) return `${S.parts[j].name} was cut across this seam, so it gets no connector.`;
  }
  for (const [k, j] of [s.a, s.b].entries()) {
    const lp = cuts[k] && partLoops(j, ctx).find((q) => core.loopKey(q) === cuts[k].loop); if (!lp) continue;
    const kind = loopPlans([lp], ctx)[0].kind;
    if (kind === "pocket") return `${S.parts[j].name} is a recess, so it gets no connector.`;
    if (kind !== "fan") return `Set At the cut to Open on ${S.parts[s.a].name} and ${S.parts[s.b].name}: with Fill or Anchor the parts print joined, so there's no connector.`;
  }
  return "";
}
// Every connector resolved on the current split: { list: [{ c, k (index in S.conns), ia, ib (its parts' indexes), s
// (seam), pl, state, why }], bySeam (seam -> its entry) }.
// state: "ok" (it's built), "bad" (it doesn't fit: left out of files, red), "lost" (no seam between its parts).
let connStateCache = { key: null, v: null };
function connState() {
  const ss = seams(), key = `${seamCache.key}|${S.parts.length}|${xfKey}|${JSON.stringify(S.conns || [])}|${S.parts.map((p) => `${p.uid || ""}:${p.rep?.id || ""}${p.trim ? "t" : ""}${p.fill ? "f" : ""}${p.anchor ? "a" : ""}`).join(",")}`;
  if (connStateCache.key === key) return connStateCache.v;
  const at = new Map(); S.parts.forEach((p, i) => { if (i > 0 && p.uid) at.set(p.uid, i); });
  const list = [], bySeam = new Map(), placed = [];
  (S.conns || []).forEach((c, k) => {
    const ia = at.get(c.a), ib = at.get(c.b), e = { c, k, ia, ib, s: null, pl: null, state: "lost", why: "Its parts no longer touch." };
    list.push(e);
    if (!(ia > 0) || !(ib > 0) || ia === ib) return;
    const P = new V3(...c.p); let bd = Infinity;
    for (const s of ss) {
      if (!((s.a === ia && s.b === ib) || (s.a === ib && s.b === ia))) continue;
      for (const q of seamPts(s)) { const dd = P.distanceToSquared(q); if (dd < bd) { bd = dd; e.s = s; } }
    }
    const s = e.s; if (!s) return;
    if (!bySeam.has(s)) bySeam.set(s, e); // a seam can take several: spaced apart below
    e.pl = connPlan(c, s, c.d, c.depth);
    e.why = connGate(s) || connFitCached(c, s, c.d, c.depth);
    if (e.pl.why) { e.state = "bad"; e.why = e.pl.why; return; }
    for (const [j, sp] of e.pl.spec) { // with others in the same cut: apart by CONN_WALL, and the cut still lays out with all of them
      // (a plane cut's face can hold the faces it shares with several pieces, so connectors keep apart across all of them)
      const cut = e.pl.cut.get(j), grp = (c) => c.group ?? c.key, near = placed.filter((o) => o.pl.spec.has(j) && grp(o.pl.cut.get(j)) === grp(cut)); if (e.why || !near.length) continue;
      const R = (q) => q.r0 / Math.cos(Math.PI / (CONN_SIDES[q.shape] || 48)), at = (pl) => new V3().setFromMatrixPosition(pl.F), same = near.filter((o) => o.pl.cut.get(j).key === cut.key);
      const o = near.find((o) => at(e.pl).distanceTo(at(o.pl)) < R(sp) + R(o.pl.spec.get(j)) + CONN_WALL)
        || (same.length && !connCutFaces(cut, [...same, e].map((q) => q.pl), j) && same[0]);
      if (o) e.why = `Too close to the connector between ${seamName(o.s)}.`;
    }
    // a piece cut on several planes: holes in its different cut faces mustn't run into each other inside it
    for (const [j, sp] of e.pl.spec) {
      if (e.why || !e.pl.cut.get(j).group) continue;
      const o = placed.find((o) => o.pl.spec.has(j) && o.pl.cut.get(j).group && o.pl.cut.get(j).group !== e.pl.cut.get(j).group
        && holeGap(e.pl, sp, o.pl, o.pl.spec.get(j)) < CONN_WALL);
      if (o) e.why = `Too close to the connector between ${seamName(o.s)}.`;
    }
    e.state = e.why ? "bad" : "ok";
    if (e.state === "ok") placed.push(e);
  });
  connStateCache = { key, v: { list, bySeam } };
  return connStateCache.v;
}
// Room between two connectors' holes (or pegs) in one part, mm: the distance between their axes (from the cut to the
// far end) less both radii.
function holeGap(pa, sa, pb, sb) {
  const seg = (pl, sp) => { const C = new V3().setFromMatrixPosition(pl.F), z = new V3().setFromMatrixColumn(pl.F, 2); return [C, C.clone().addScaledVector(z, sp.z1)]; };
  const [p0, p1] = seg(pa, sa), [q0, q1] = seg(pb, sb), b = new V3();
  let best = Infinity; // closest points of two segments, by sampling one and projecting onto the other
  for (let t = 0; t <= 1.0001; t += 0.05) { const p = p0.clone().lerp(p1, t); new THREE.Line3(q0, q1).closestPointToPoint(p, true, b); best = Math.min(best, p.distanceTo(b)); }
  const R = (sp) => Math.max(sp.r0, sp.r1) / Math.cos(Math.PI / (CONN_SIDES[sp.shape] || 48));
  return best - R(sa) - R(sb);
}
// The connectors built into part i's cuts, by loop: loopKey -> (cut key -> { cut, list: [{ pl, sp, Fw }], F }). Fw: the
// connector's frame in world coordinates for part i; F: the cut's cap layout (connCutFaces).
function connAt(i) {
  const m = new Map();
  for (const e of connState().list) {
    const sp = e.state === "ok" && e.pl.spec.get(i); if (!sp) continue;
    const cut = e.pl.cut.get(i); if (!m.has(cut.loop)) m.set(cut.loop, new Map());
    const g = m.get(cut.loop); if (!g.has(cut.key)) g.set(cut.key, { cut, list: [] });
    g.get(cut.key).list.push({ pl: e.pl, sp, Fw: connWorld(e.pl, i) });
  }
  for (const g of m.values()) for (const c of g.values()) c.F = connCutFaces(c.cut, c.list.map((q) => q.pl), i);
  return m;
}
// The cap layout (capFaces) of part i's cut with connectors pls in it, in original coordinates, the way connState
// checks it: what the files get, wherever the part has been moved.
const connCutFaces = (cut, pls, i) => capFaces(cut.P, pls.map((pl) => connRing(pl, i)), cut.out, pls.map((pl) => new V3().setFromMatrixColumn(pl.F, 2)), cut.joined);
// The cap over a cut (ring R, world, n points) with connectors in it (connAt's { list, F }): F's triangles over the
// ring and each connector's cross-section, then each cross-section gets the peg's walls and tip or the hole's walls
// and bottom (a peg or a hole by which side of the cut sp.z1 is on). The ring itself is unchanged and every edge pairs
// up, so the part stays closed and manifold. Pushes world triangles into out (wound the other way on a mirrored
// part, flip); false (nothing pushed) when the cut had no clean layout.
function connCapTris(R, { list, F }, flip, out) {
  if (!F) return false;
  const n = R.length / 3, rings = list.map(({ Fw, sp }) => {
    const cs = connPoly(sp.shape, sp.r0), k = sp.r1 / sp.r0;
    return { I: cs.map(([u, v]) => new V3(u, v, 0).applyMatrix4(Fw)), E: cs.map(([u, v]) => new V3(u * k, v * k, sp.z1).applyMatrix4(Fw)), c: new V3(0, 0, sp.z1).applyMatrix4(Fw) };
  });
  const V = [...Array.from({ length: n }, (_, a) => new V3(R[3*a], R[3*a+1], R[3*a+2])), ...rings.flatMap((r) => r.I)], used = new Set();
  const tri = (p, q, r) => (flip ? out.push(p.x, p.y, p.z, r.x, r.y, r.z, q.x, q.y, q.z) : out.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z));
  for (const [a, b, c] of F) { tri(V[a], V[b], V[c]); used.add(`${a}|${b}`); used.add(`${b}|${c}`); used.add(`${c}|${a}`); }
  let at = n;
  for (const { I, E, c } of rings) { // walls, then the tip or bottom: each edge runs opposite to its twin
    const m = I.length, fwd = used.has(`${at}|${at + 1}`);
    for (let j = 0; j < m; j++) {
      const k = (j + 1) % m;
      if (fwd) { tri(I[k], I[j], E[j]); tri(I[k], E[j], E[k]); tri(c, E[k], E[j]); }
      else { tri(I[j], I[k], E[k]); tri(I[j], E[k], E[j]); tri(c, E[j], E[k]); }
    }
    at += m;
  }
  return true;
}
// The cap over loop lp (ring R, world) with connectors in it (connAt's cuts on it): a closed seam's cut is the whole
// loop; else one face per run of the loop (loopRuns), each run closed by the line between its ends and the runs'
// ends joined by a fan in the middle. false (nothing pushed) when a cut doesn't lay out cleanly.
function connLoopTris(lp, R, cuts, flip, out, hash) {
  const n = lp.length, at = out.length, list = [...cuts.values()], whole = list.find((c) => !c.cut.span);
  if (whole) return whole.cut.P.length === n && connCapTris(R, whole, flip, out);
  const runs = loopRuns(lp, hash), ring = (idx) => { const W = new Float32Array(3 * idx.length); idx.forEach((k, q) => W.set(R.subarray(3 * (k % n), 3 * (k % n) + 3), 3 * q)); return W; };
  const fan = (W) => { const c = [0, 0, 0], m = W.length / 3; for (let j = 0; j < m; j++) for (let k = 0; k < 3; k++) c[k] += W[3*j+k] / m; ringTris([W], c, flip, out); };
  for (const r of runs) {
    const W = ring(Array.from({ length: r.i1 - r.i0 + 1 }, (_, q) => r.i0 + q)), c = list.find((c) => c.cut.span[0] % n === r.i0 % n);
    if (!c) fan(W);
    else if (c.cut.P.length !== W.length / 3 || !connCapTris(W, c, flip, out)) { out.length = at; return false; }
  }
  if (runs.length > 2) fan(ring(runs.map((r) => r.i0)));
  return true;
}
// Dowels print as their own pieces, when both parts they join are in the file (built: part indexes): [{ name, filament, soup }].
function connExtras(built) {
  const out = [];
  for (const e of connState().list) {
    if (e.state !== "ok" || !e.pl.dowel || !built.has(e.s.a) || !built.has(e.s.b)) continue;
    out.push({ name: `${S.parts[e.s.a].name} – ${S.parts[e.s.b].name} dowel`, filament: S.parts[e.s.a].filament, soup: xformSoup(e.pl.peg, connWorld(e.pl, e.s.a)) });
  }
  return out;
}
// The Connectors tool's settings: what Add gives each seam (kept on this computer). A seam whose largest pin is
// under min mm gets none.
const connAdd = { type: "plug", shape: "circle", style: "prism", clr: 0.15, min: 3 };
try { Object.assign(connAdd, JSON.parse(localStorage.getItem("meshsplit:connAdd"))); } catch {}
// Where plug c's peg goes on seam s: the hole in the side with more room for it (the bigger pin that fits), the peg
// on the other; a tie puts the peg on the smaller part.
function connPegSide(c, s) {
  const cnt = partCounts(), fit = (j) => connAutoSize({ ...c, peg: S.parts[j].uid }, s), A = fit(s.a), B = fit(s.b);
  const better = A.d !== B.d ? (A.d > B.d ? s.a : s.b) : A.depth !== B.depth ? (A.depth > B.depth ? s.a : s.b) : cnt[s.a] <= cnt[s.b] ? s.a : s.b;
  return S.parts[better].uid;
}
// Whether seam s is a flat cut on both sides (a plane cut): its pieces print lying on it, so it takes dowels.
function flatSeam(s) {
  const flat = (cut) => {
    if (!cut || cut.P.length < 3) return false;
    const n = newell(cut.P).normalize(), d0 = n.dot(cut.P[0]); let size = 0;
    for (const p of cut.P) size = Math.max(size, p.distanceTo(cut.P[0]));
    return cut.P.every((p) => Math.abs(n.dot(p) - d0) < Math.max(0.02, size * 1e-4));
  };
  const [ca, cb] = seamCuts(s); return flat(ca) && flat(cb);
}
// The connectors Add gives seam s, by geometry (docs: Connectors):
//  - type: dowels on a flat cut (flatSeam: its pieces lie on it, where a peg can't stand; a dowel printed lying down
//    has its lines along the pin, across the shear), else the Connectors tool's type
//  - size: d = the cut's inscribed width / 5 (0.5 mm steps, 4-10 mm, down to 3 mm when nothing bigger fits), as deep as
//    1.5 d (6-15 mm), else 1.0 d
//  - count: two pins fix the parts in the plane, and each one more adds fit error: two, as far apart as the cut allows,
//    plus one per 80 mm of cut past the first 80 mm, at most 4; one when two don't fit d + 2 x clearance + CONN_WALL apart
//  - place: at least d/2 + clearance + CONN_WALL from the cut's edge; the first two the farthest-apart pair, more by
//    farthest-point sampling; a lone pin at the seam's pin (the point farthest from the edge)
// [] when not even a 3 mm pin (or connAdd.min) fits. Its parts get uids.
function connNew(s) {
  const pin = seamPin(s); if (pin.why) return [];
  const [ca] = seamCuts(s), [x, y] = planeBasis(pin.n), O = pin.C;
  const P2 = ca.P.map((p) => { const d = p.clone().sub(O); return [d.dot(x), d.dot(y)]; });
  const H = core.hull2(P2); let len = 0;
  for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) len = Math.max(len, Math.hypot(H[i][0] - H[j][0], H[i][1] - H[j][1]));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [u, v] of P2) { x0 = Math.min(x0, u); y0 = Math.min(y0, v); x1 = Math.max(x1, u); y1 = Math.max(y1, v); }
  const N = 36, grid = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const u = x0 + (x1 - x0) * i / N, v = y0 + (y1 - y0) * j / N;
    if (inPoly(P2, u, v)) grid.push([u, v, polyDist(P2, u, v)]);
  }
  const dowel = flatSeam(s) || connAdd.type === "dowel", clr = connAdd.clr, W = 2 * pin.D;
  const base = { a: uidOf(s.a), b: uidOf(s.b), peg: null, shape: connAdd.shape, style: connAdd.style, clr };
  if (!dowel) base.peg = connPegSide({ ...base, p: pin.C.toArray() }, s);
  const top = Math.min(CONN_MAX, Math.max(4, Math.round(W / 5 * 2) / 2));
  for (let d = top; d >= Math.max(3, connAdd.min); d -= 0.5) {
    const m = d / 2 + clr + CONN_WALL, sep = d + 2 * clr + CONN_WALL, R = grid.filter((g) => g[2] >= m);
    if (!R.length) continue;
    let pick = [];
    let fa = null, fd = -1;
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const dd = Math.hypot(R[i][0] - R[j][0], R[i][1] - R[j][1]); if (dd > fd) { fd = dd; fa = [R[i], R[j]]; } }
    if (fa && fd >= sep) {
      const want = Math.min(4, 2 + Math.floor(Math.max(0, len - 80) / 80));
      pick = fa.slice();
      while (pick.length < want) {
        let best = null, bd = -1;
        for (const g of R) { const dd = Math.min(...pick.map((q) => Math.hypot(g[0] - q[0], g[1] - q[1]))); if (dd > bd) { bd = dd; best = g; } }
        if (!best || bd < sep) break;
        pick.push(best);
      }
    }
    // the pins spread over the face, else one at its middle (where the pin of this size might still fit)
    const sets = [...(pick.length ? [pick.map(([u, v]) => O.clone().addScaledVector(x, u).addScaledVector(y, v))] : []), [pin.C.clone()]];
    for (const pts of sets) {
      const out = [];
      for (const P of pts) {
        const c = { ...base, p: P.toArray().map((v) => +v.toFixed(3)), d, depth: 0 };
        for (const depth of [Math.max(6, Math.min(15, Math.round(1.5 * d * 2) / 2)), Math.max(3, Math.round(d * 2) / 2)]) {
          if (!connFitCached(c, s, d, depth)) { c.depth = depth; break; }
        }
        if (!c.depth) break;
        out.push(c);
      }
      if (out.length === pts.length) return out;
    }
  }
  return [];
}
function setConns(next, msg) { pushUndo(); S.conns = next; afterEdit(msg); }
// Add: a connector with connAdd's settings on each of seams ss, in place of any connector they had.
function addConns(ss, what = "") {
  if (!ss.length) { status("No two parts touch, so there's nowhere for a connector"); return; }
  const st = connState(), on = new Set(ss), add = [], cant = [];
  let small = 0;
  for (const s of ss) {
    const why = connGate(s); if (why) { cant.push(why); continue; }
    const cs = connNew(s); if (cs.length) add.push(...cs); else small++;
  }
  const { list, dropped } = withoutClashes([...S.conns.filter((_, k) => !on.has(st.list[k].s)), ...add], add);
  setConns(list, `Added ${plural(add.length - dropped, "connector")}${what}` +
    (small ? `; ${plural(small, "seam")} too small` : "") + (dropped ? `; ${plural(dropped, "connector")} left out, too close to another` : "") +
    (cant.length ? `; ${cant.length > 1 ? `${cant.length} seams can't take one` : cant[0]}` : ""));
}
// Connectors list with those of added that end up too close to another one (on a neighboring seam) left out.
function withoutClashes(list, added) {
  const prev = S.conns; S.conns = list;
  let st; try { st = connState(); } finally { S.conns = prev; }
  const bad = new Set(added.filter((c) => st.list[list.indexOf(c)]?.state === "bad"));
  return { list: list.filter((c) => !bad.has(c)), dropped: bad.size };
}
// Edit connectors ks (indexes in S.conns): fn(c, e) changes a copy of each (e: its connState entry).
function editConns(ks, fn, msg) {
  if (!ks.length) return;
  const st = connState(), next = S.conns.map((c) => ({ ...c }));
  for (const k of ks) fn(next[k], st.list[k]);
  setConns(next, msg);
}

// Ghosts: the peg (its part's color) and the hole's outline, red when it doesn't fit. A hovered seam is drawn on top.
const connGroup = new THREE.Group(); scene.add(connGroup);
let seamHover = null; // a seam whose line shows (hovering its row)
let connShowAll = false;
function updateConnGhosts() {
  for (const o of [...connGroup.children]) { connGroup.remove(o); o.geometry.dispose(); o.material.dispose(); }
  const sel = new Set(selected());
  if (S.G) for (const e of connState().list) {
    if (!e.pl || e.pl.why || (e.state !== "ok" && e.state !== "bad")) continue;
    const pl = e.pl, bad = e.state === "bad", own = pl.dowel ? pl.s.a : pl.plugOn, other = pl.dowel ? pl.s.b : pl.holeIn;
    if (S.parts[own]?.visible === false && S.parts[other]?.visible === false) continue;
    if (!(gzOn && gzMode === "conn") && !sel.has(own) && !sel.has(other)) continue;
    const geo = (v, j) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(xformSoup(v, connWorld(pl, j)), 3)); g.computeVertexNormals(); return g; };
    const peg = new THREE.Mesh(geo(pl.peg, own), new THREE.MeshBasicMaterial({ color: bad ? 0xff3030 : S.parts[own].color, transparent: true, opacity: 0.7, depthTest: false }));
    const hole = new THREE.LineSegments(new THREE.EdgesGeometry(geo(pl.hole, other), 20), new THREE.LineBasicMaterial({ color: bad ? 0xff3030 : 0xffffff, transparent: true, opacity: 0.85, depthTest: false }));
    peg.renderOrder = hole.renderOrder = 6; peg.userData.conn = e.k;
    connGroup.add(peg, hole);
  }
  const s = seamHover && seams().includes(seamHover) ? seamHover : null;
  if (s) {
    const M = partMat(s.a), pts = seamPts(s).map((q) => q.clone().applyMatrix4(M));
    if (s.closed) pts.push(pts[0]); else { const [, v] = s.edges[s.edges.length - 1]; pts.push(new V3(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]).applyMatrix4(M)); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffd54f, depthTest: false, transparent: true }));
    line.renderOrder = 7; connGroup.add(line);
  }
  render();
}
// The connector whose ghost is under the pointer (index in S.conns), or -1.
function connGhostAt(ev) {
  const pegs = connGroup.children.filter((o) => o.userData.conn !== undefined); if (!pegs.length) return -1;
  const r = renderer.domElement.getBoundingClientRect(), rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
  const h = rc.intersectObjects(pegs, false)[0];
  return h ? h.object.userData.conn : -1;
}

// The original face of part i nearest a world point (clicks on a trimmed part select / act on that part).
function nearestFace(i, w) {
  const M = xfMatrix(S.parts[i]), p = M ? w.clone().applyMatrix4(M.clone().invert()) : w;
  let best = -1, bd = Infinity;
  for (let f = 0; f < S.nF; f++) {
    if (S.labels[f] !== i) continue;
    const a = 3 * S.tri[3*f], b = 3 * S.tri[3*f+1], c = 3 * S.tri[3*f+2];
    const x = (S.pos[a] + S.pos[b] + S.pos[c]) / 3 - p.x, y = (S.pos[a+1] + S.pos[b+1] + S.pos[c+1]) / 3 - p.y, z = (S.pos[a+2] + S.pos[b+2] + S.pos[c+2]) / 3 - p.z;
    const d = x*x + y*y + z*z; if (d < bd) { bd = d; best = f; }
  }
  return best;
}

function filColor(n) { return orcaFil?.[n - 1] || S.parts.find((q) => q.filament === n)?.color || "#666"; }
let orcaFil = null; // OrcaSlicer's filament colors by slot (plugin), used by the filament view
// One part prints on the source object's filament (OrcaSlicer), else a plain light gray.
const oneColor = () => orcaFil?.[(S.source?.orca?.filaments?.[0] || 1) - 1] || "#d9d9d9";
let byFilament = false; try { byFilament = localStorage.getItem("meshsplit:byFil") === "1"; } catch {}
// Display color of part i: its own color, or (filament view) the color of the first part on the same slot.
function shownColor(i, plain) {
  const p = S.parts[i];
  let c = p.color;
  if (byFilament && !plain) {
    if (S.printAs === "one") c = oneColor(); // One part prints on one filament, so it shows as one color
    else { const q = S.parts.find((q) => q.filament === p.filament); if (q) c = q.color; if (orcaFil?.[p.filament - 1]) c = orcaFil[p.filament - 1]; }
  }
  const col = new THREE.Color(c);
  if (!plain && i === S.active && i > 0) col.lerp(new THREE.Color(0xffffff), 0.45); // selected part reads lighter
  return col;
}
function updateColors(plain = false) {
  if (!mesh) return;
  colorFillMesh(plain);
  const col = mesh.geometry.getAttribute("color").array;
  const cs = S.parts.map((_, i) => shownColor(i, plain).convertSRGBToLinear());
  for (const m of repMeshes.values()) if (S.parts[m.userData.part]) m.material.color.copy(shownColor(m.userData.part, plain));
  for (const [i, m] of trimMeshes) if (S.parts[i]) { const c = shownColor(i, plain).convertSRGBToLinear(), a = m.geometry.getAttribute("color"); for (let k = 0; k < a.count; k++) a.setXYZ(k, c.r, c.g, c.b); a.needsUpdate = true; }
  for (let f = 0; f < S.nF; f++) {
    const c = cs[S.labels[f]] || cs[0];
    for (let k = 0; k < 3; k++) { col[9*f+3*k] = c.r; col[9*f+3*k+1] = c.g; col[9*f+3*k+2] = c.b; }
  }
  mesh.geometry.getAttribute("color").needsUpdate = true;
  render();
}

let visKey = "";
function updateVisibility() {
  if (!mesh) return;
  const vis = S.parts.map((p, i) => p.visible && !(p.rep && REPS.has(p.rep.id)) && !trimMeshes.has(i));
  const key = vis.join(",") + "|" + (vis.every(Boolean) ? "" : hashLabels());
  if (key === visKey && mesh.geometry.boundsTree) return;
  visKey = key;
  const idx = [];
  for (let f = 0; f < S.nF; f++) if (vis[S.labels[f]] !== false) idx.push(3*f, 3*f+1, 3*f+2);
  const geo = mesh.geometry;
  geo.disposeBoundsTree?.();
  geo.setIndex(idx.length ? idx : [0, 0, 0]);
  geo.computeBoundsTree();
  render();
}
function fullHash() { let h = 0; for (let f = 0; f < S.nF; f++) h = (h * 31 + S.labels[f]) | 0; return h; }
function hashLabels() { let h = 0; for (let f = 0; f < S.nF; f += 7) h = (h * 31 + S.labels[f]) | 0; return h; }

function drawSeeds() {
  seedGroup.clear();
  if (!S.G) return;
  const r = S.G.diag * 0.006, sg = new THREE.SphereGeometry(r, 12, 8), outline = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide });
  S.parts.forEach((p, i) => {
    if (!p.visible) return;
    const m = new THREE.MeshBasicMaterial({ color: p.color }), M = xfMatrix(p);
    for (const f of p.seeds) {
      const pos = new THREE.Vector3(S.G.cen[3*f], S.G.cen[3*f+1], S.G.cen[3*f+2]);
      if (M) pos.applyMatrix4(M);
      const s = new THREE.Mesh(sg, m); s.position.copy(pos);
      const o = new THREE.Mesh(sg, outline); o.scale.setScalar(1.35); o.position.copy(pos);
      seedGroup.add(o, s);
    }
  });
  render();
}

// Print plate under the model, like OrcaSlicer's: 256 mm (an X1/P1 bed) or larger, under the model's footprint
// with its top at the model's lowest point. Display only: the mesh and every export keep their coordinates.
let plate = null;
function updatePlate() {
  if (plate) { scene.remove(plate); plate.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); plate = null; }
  if (!S.G) return;
  const b = S.G.bbox, size = Math.max(256, Math.ceil(Math.max(b[3] - b[0], b[4] - b[1]) / 10) * 10 + 20);
  plate = new THREE.Group();
  const base = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color: 0x3E3E45, roughness: 0.95, metalness: 0 }));
  base.position.z = -0.3;
  const grid = new THREE.GridHelper(size, size / 10, 0x6A6A73, 0x55555E);
  grid.rotation.x = Math.PI / 2;
  plate.add(base, grid);
  plate.position.set((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, b[2]);
  scene.add(plate);
}
function frame() {
  const b = S.G.bbox, c = new THREE.Vector3((b[0]+b[3])/2, (b[1]+b[4])/2, (b[2]+b[5])/2), d = S.G.diag;
  controls.target.copy(c);
  camera.near = d / 1000; camera.far = d * 20;
  camera.position.set(c.x + d * 0.55, c.y - d * 1.25, c.z + d * 0.45);
  camera.updateProjectionMatrix(); controls.update(); render();
}

// Keep the view direction, center on box b and fit it.
function frameBox(b) {
  if (!isFinite(b[0])) return;
  const c = new THREE.Vector3((b[0]+b[3])/2, (b[1]+b[4])/2, (b[2]+b[5])/2), d = Math.max(1e-3, Math.hypot(b[3]-b[0], b[4]-b[1], b[5]-b[2]));
  const dir = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, d * 2.2);
  camera.updateProjectionMatrix(); controls.update(); render();
}

// ---------------------------------------------------------------- picking & tools
const ray = new THREE.Raycaster(); ray.firstHitOnly = true;
function hit(ev) {
  if (!mesh) return null;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
  let h = ray.intersectObject(mesh, false)[0];
  const th = trimMeshes.size ? ray.intersectObjects([...trimMeshes.values()], false)[0] : null;
  if (th && (!h || th.distance < h.distance)) h = { ...th, face: { ...th.face, a: 3 * nearestFace(th.object.userData.part, th.point) } };
  if (!h) return null;
  const face = Math.floor(h.face.a / 3), M = xfMatrix(S.parts[S.labels[face]]);
  // tools work in the original mesh space; the brush ring is drawn at the world hit
  const point = M ? h.point.clone().applyMatrix4(M.clone().invert()) : h.point;
  return { face, point, world: h.point, wn: h.face.normal };
}

const TOOLS = [
  { id: "orbit", key: "v", icon: "pick", title: "Select (V), click a part to select it, drag rotate, right-drag pan, wheel zoom" },
  { id: "seed", key: "s", icon: "seed", title: "Seed (S), click adds a seed to the active part, Alt+click removes nearest" },
  { id: "fill", key: "f", icon: "fill", title: "Fill (F), flood the clicked region up to the fill-stop crease into the active part" },
  { id: "brush", key: "b", icon: "brush", title: "Brush (B), Shift erases, right-drag rotates" },
];
document.querySelectorAll("[data-tools]").forEach((g) => [...g.dataset.tools.split(",")].reverse().forEach((id) => {
  const t = TOOLS.find((t) => t.id === id), b = document.createElement("button");
  b.dataset.tool = t.id; b.title = t.title; setHTML(b, icon(t.icon));
  b.onclick = () => setTool(t.id);
  g.prepend(b);
}));
function setTool(t) {
  S.tool = t;
  if (t !== "orbit" && platesView) setView("model");
  document.querySelectorAll("[data-tool]").forEach((b) => b.classList.toggle("on", b.dataset.tool === t));
  if (t === "seed") showSplit(true, "seeds");
  else if (t === "fill" || t === "brush") showSplit(true, "paint");
  queueMicrotask(() => syncGizmo()); // the gizmo shows with the Select tool only
}

let down = null, painting = false;
const canvas = renderer.domElement;
let rdown = null;
// Block the browser's own menu (Back/Refresh/Save as/Print) everywhere but text fields. It can't be done on the
// canvas alone: on Windows (OrcaSlicer's WebView2) contextmenu fires after pointerup, which already opened our
// menu under the cursor, so the event lands on #ctxMenu instead of the canvas.
document.addEventListener("contextmenu", (ev) => { if (!ev.target.closest?.("input, textarea, [contenteditable]")) ev.preventDefault(); });
canvas.addEventListener("pointerdown", (ev) => {
  if (ev.button === 2) { rdown = { x: ev.clientX, y: ev.clientY }; return; }
  closeCtx();
  if (ev.button !== 0 || !mesh || platesView) return;
  if (gizmo.object && gizmo.axis) { down = null; return; } // on a gizmo handle: the gizmo owns this drag
  down = { x: ev.clientX, y: ev.clientY };
  if (S.tool === "brush" && !ev.ctrlKey && !placing) {
    const h = hit(ev);
    if (h) {
      controls.enabled = false; painting = true; paintBlocked = false; pushUndo();
      if (brushAt(h.face, h.point, ev.shiftKey ? 0 : S.active)) updateColors();
    }
  }
});
canvas.addEventListener("pointermove", (ev) => {
  if (!mesh || platesView) return;
  const h = hit(ev);
  if (placing) { showGhost(h, ev); return; }
  if (painting && h) { if (brushAt(h.face, h.point, ev.shiftKey ? 0 : S.active)) updateColors(); }
  if (h) {
    const p = S.parts[S.labels[h.face]];
    status(`${p.name}  ·  F${p.filament}  ·  face ${h.face}`);
    showBrush(S.tool === "brush" ? h : null);
  } else showBrush(null);
});
window.addEventListener("pointerup", (ev) => {
  if (ev.button === 2 && rdown) { // right click without drag (right-drag pans)
    const still = Math.hypot(ev.clientX - rdown.x, ev.clientY - rdown.y) <= 4; rdown = null;
    if (still && ev.target === canvas && !placing && !platesView) openCtx(ev);
    return;
  }
  if (painting) { painting = false; controls.enabled = true; dropEmptyParts(); afterEdit(paintBlocked ? PAINT_PIECE : paintedAcross() ? "Painting across a cut colors the faces but doesn't move the cut: each piece keeps its shape. To join two pieces, merge them." : undefined); }
  if (!down || ev.button !== 0) return;
  const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4; down = null;
  if (moved || ev.target !== canvas) return;
  if (pickingJoint) { pickJointAt(ev); return; }
  if (placing) { const h = hit(ev); if (h) placeAt(h); return; }
  if (S.tool === "orbit") { const k = connGhostAt(ev); if (k >= 0) { connPick(k); return; } }
  const h = hit(ev);
  if (!h) { if (S.tool === "orbit" && S.active) selectPart(0); return; }
  if ((ev.shiftKey && S.tool === "orbit") || (ev.ctrlKey && ev.shiftKey)) { toggleSel(S.labels[h.face]); return; }
  if (ev.ctrlKey || S.tool === "orbit") { selectPart(S.labels[h.face]); return; }
  if (S.tool === "seed") {
    if (ev.altKey) { removeNearestSeed(h.face); return; }
    if (S.active === 0) { pushUndo(); S.parts.push(newPart()); S.active = S.parts.length - 1; }
    else pushUndo();
    S.parts[S.active].seeds.push(h.face);
    afterEdit(`Seed added to ${S.parts[S.active].name}`);
  } else if (S.tool === "fill") fillFrom(h.face);
});
function removeNearestSeed(f0) {
  const c = S.G.cen; let best = null, bd = Infinity;
  S.parts.forEach((p, i) => p.seeds.forEach((f, j) => {
    const d = Math.hypot(c[3*f]-c[3*f0], c[3*f+1]-c[3*f0+1], c[3*f+2]-c[3*f0+2]);
    if (d < bd) { bd = d; best = [i, j]; }
  }));
  if (!best) return;
  pushUndo(); S.parts[best[0]].seeds.splice(best[1], 1); afterEdit("Seed removed");
}
function showBrush(h) {
  if (!h) { if (brushRing) { brushRing.visible = false; render(); } return; }
  if (!brushRing) {
    brushRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, side: THREE.DoubleSide }));
    brushRing.renderOrder = 3; scene.add(brushRing);
  }
  const r = +$("brushR").value, n = h.wn.clone().normalize();
  brushRing.visible = true; brushRing.scale.setScalar(r);
  brushRing.position.copy(h.world);
  brushRing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  render();
}
function status(t) { $("status").textContent = t; }

// ---------------------------------------------------------------- UI
function syncSliders() {
  $("lambdaOut").textContent = $("lambda").value + "°";
  $("smoothOut").textContent = $("smooth").value;
  $("fillAngOut").textContent = $("fillAng").value + "°";
  $("brushROut").textContent = (+$("brushR").value).toFixed(1);
}
["lambda", "smooth", "fillAng", "brushR"].forEach((id) => $(id).addEventListener("input", syncSliders));

let lastActive = -1;
const mergeSel = new Set(); // parts Shift+clicked in the list, merged into the selected part
function selectPart(i) { if (flow && flow.part !== i) closeFlow(); S.active = i; mergeSel.clear(); refreshUI(); }
// Parts list motion. Each part keeps a row key across re-renders and undo (kept beside the part, not in it, so
// sessions don't change). After a re-render, new rows fade in, removed rows fade out where they were, and the
// other rows glide from their old place to the new one (FLIP), instead of the list jumping.
const rowKeys = new WeakMap();
let rowSeq = 0;
function rowKey(p) { let k = rowKeys.get(p); if (!k) rowKeys.set(p, (k = ++rowSeq)); return k; }
const motionOK = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(.2, .8, .3, 1)";
// Rows are reused by key (not rebuilt), so a row's animation survives the many re-renders an edit triggers.
function animateRows(body, before) {
  if (!before || !motionOK() || !body.isConnected) return;
  let added = 0;
  for (const tr of body.children) {
    const old = before.get(tr.dataset.k);
    if (old) {
      before.delete(tr.dataset.k);
      tr.getAnimations().forEach((a) => a.id === "flip" && a.cancel());
      const dy = old.top - tr.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5) tr.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { id: "flip", duration: 200, easing: EASE });
    } else {
      tr.animate([{ opacity: 0, transform: "translateX(-12px)" }, { opacity: 1, transform: "none" }],
        { id: "in", duration: 220, easing: "ease-out", delay: Math.min(added++, 8) * 35, fill: "backwards" });
    }
  }
  for (const { tr, rect } of before.values()) { // removed: the old row fades out on top of where it was
    const t = document.createElement("table"); t.className = "parts ghost";
    Object.assign(t.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px` });
    tr.getAnimations().forEach((a) => a.cancel());
    t.appendChild(document.createElement("tbody")).appendChild(tr);
    document.body.appendChild(t);
    t.animate([{ opacity: 1 }, { opacity: 0, transform: "translateX(-12px)" }], { duration: 160, easing: "ease-in", fill: "forwards" }).onfinish = () => t.remove();
  }
}
function refreshUI() {
  const body = $("partsBody");
  const rows = new Map(), before = motionOK() && body.children.length ? new Map() : null;
  for (const tr of body.children) {
    rows.set(tr.dataset.k, tr);
    if (before) { const rect = tr.getBoundingClientRect(); before.set(tr.dataset.k, { tr, rect, top: rect.top }); }
  }
  if (!S.G) body.replaceChildren();
  document.body.classList.toggle("empty", !S.G);
  if (!S.G) { updateConnGhosts(); syncPlatesUI(); return; }
  const solo = isSolo(S.active);
  $("soloBtn").classList.toggle("on", solo); $("soloBtn").title = solo ? "Show all parts again" : "Show only this part";
  const cnt = partCounts(), pins = [];
  for (const i of [...mergeSel]) if (i <= 0 || i >= S.parts.length || i === S.active) mergeSel.delete(i);
  for (const l of partLinks()) for (const j of [l.a, l.b]) { const q = (pins[j] ||= { n: 0, bad: 0 }); q.n++; if (l.bad) q.bad++; }
  S.parts.forEach((p, i) => {
    if (i === 0 && !cnt[0]) return; // Unassigned is listed only while some faces are unassigned
    const key = String(rowKey(p)), tr = rows.get(key) || document.createElement("tr");
    rows.delete(key);
    tr.className = i === S.active ? "active" : mergeSel.has(i) ? "msel" : "";
    tr.title = i ? "Click: select · Ctrl/Shift+click: select more · Right-click: actions" : "Click: select · Right-click: actions";
    setHTML(tr, html`<td><span class="sw" style="background:${p.color}"></span></td>
      <td class="nm">${p.name}</td>
      <td class="fcol" title="Filament slot"><span class="fil" style="background:${filColor(p.filament)}">${p.filament}</span></td>
      <td class="n" title="${!cnt[i] && p.solid ? "Inside the model: no outside surface" : ""}">${!cnt[i] && p.solid ? "inside" : cnt[i].toLocaleString()}${p.seeds.length ? html` · ${p.seeds.length}●` : ""}</td>
      <td class="pins${pins[i]?.bad ? " bad" : ""}" title="${pins[i] ? html`${plural(pins[i].n, "connector")}${pins[i].bad ? html`, ${pins[i].bad} that ${pins[i].bad > 1 ? "don't" : "doesn't"} fit` : ""}` : ""}">${pins[i] ? html`${icon("pin")}${pins[i].n}` : ""}</td>
      <td><button class="eye" title="${p.visible ? "Hide" : "Show"}">${icon(p.visible ? "eye" : "eyeOff")}</button></td>`);
    tr.onclick = (ev) => {
      if (ev.target.closest(".eye")) return;
      if (ev.shiftKey || ev.ctrlKey || ev.metaKey) toggleSel(i); else selectPart(i);
    };
    tr.oncontextmenu = (ev) => {
      ev.preventDefault();
      if (i !== S.active && !mergeSel.has(i)) selectPart(i);
      openPartMenu(ev, i);
    };
    tr.querySelector(".eye").onclick = () => { p.visible = !p.visible; updateVisibility(); drawSeeds(); refreshUI(); };
    tr.onmouseenter = () => { linkHover = i; drawPartLinks(); };
    tr.onmouseleave = () => { if (linkHover === i) { linkHover = -1; drawPartLinks(); } };
    if (i) tr.querySelector(".nm").ondblclick = (ev) => { ev.stopPropagation(); startRename(i); };
    tr.dataset.part = i; tr.dataset.k = key;
    body.appendChild(tr); // appending a reused row moves it into its new place
  });
  for (const tr of rows.values()) tr.remove(); // rows of parts that are gone
  animateRows(body, before);
  drawPartLinks();
  if (lastActive !== S.active) { lastActive = S.active; updateColors(); }
  $("mergeBtn").hidden = !mergeSel.size;
  $("mergeBtn").title = `Merge ${mergeSel.size} part(s) into ${S.parts[S.active].name}`;
  refreshXfPanel();
  refreshConnUI();
  updateConnGhosts();
  $("undoBtn").disabled = !S.hist.past.length;
  $("redoBtn").disabled = !S.hist.future.length;
  syncPlatesUI();
}

// Inline rename in the parts list (double-click a name, or right-click > Rename).
function renamePart(i, name) {
  const p = S.parts[i]; name = (name || "").trim();
  if (!p || !name || name === p.name) return false;
  pushUndo(); p.name = name; autosave(); return true;
}
function startRename(i) {
  if (S.active !== i) selectPart(i);
  const td = document.querySelector(`#partsBody tr[data-part="${i}"] .nm`);
  if (!td) { $("pcName").focus(); $("pcName").select(); return; }
  const inp = document.createElement("input"); inp.type = "text"; inp.value = S.parts[i].name; inp.className = "nmEdit";
  td.textContent = ""; td.appendChild(inp);
  let done = false;
  const finish = (ok) => { if (done) return; done = true; if (ok) renamePart(i, inp.value); refreshUI(); };
  inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") finish(true); else if (e.key === "Escape") finish(false); };
  inp.onblur = () => finish(true);
  inp.onclick = inp.ondblclick = inp.onpointerdown = (e) => e.stopPropagation();
  inp.focus(); inp.select();
}

// ---------------------------------------------------------------- right-click menu
function closeCtx() { $("ctxMenu").hidden = true; }
function openCtx(ev) {
  const h = hit(ev); if (!h) { closeCtx(); return; }
  const f = h.face, l = S.labels[f], p = S.parts[l], act = S.active > 0 && S.active !== l ? S.parts[S.active] : null;
  const anyUn = S.labels.some((x) => x === 0);
  const items = [];
  const it = (ic, label, fn, cls = "") => items.push({ ic, label, fn, cls });
  if (l === 0) {
    it("fill", "Fill into nearest part", () => fillUnassigned(f));
    if (act) it("fill", `Fill into ${act.name}`, () => fillFrom(f));
  } else {
    it("pick", "Select", () => selectPart(l));
    if (act) it("fill", `Fill area into ${act.name}`, () => fillFrom(f));
    it("plus", "New part here", () => { placing = { part: -1, from: 0 }; placeAt(h); });
    it("solo", isSolo(l) ? "Show all again" : "Show only this", () => toggleSolo(l));
    it("eyeOff", "Hide", () => { p.visible = false; afterEdit(); });
    if (act) leaderOf(l) === S.active ? it("unlink", `Stop moving with ${act.name}`, () => setFollow([l], null))
      : it("link", `Move with ${act.name}`, () => setFollow([l], S.active));
    if (act) reachOf(l) === S.active ? it("unlink", `Stop reaching for ${act.name}`, () => setReach(l, 0))
      : it("reach", `Reach for ${act.name} (turn at its joint, stretch)`, () => setReach(l, S.active));
    it("replace", p.rep ? "Replace with another…" : "Replace with…", () => replaceWith(l));
    if (p.rep) it("reset", "Remove replacement", () => { selectPart(l); $("repDel").click(); });
    if (holesIn(l)) it("fill", "Close holes in this part", () => closeHoles(l));
    it("trash", "Delete (merge into neighbor)", () => deletePart(l), "danger");
    it("trash", "Delete geometry, close holes", () => deleteGeometry([l], true), "danger");
    it("trash", "Delete geometry, leave holes", () => deleteGeometry([l], false), "danger");
  }
  if (anyUn && l !== 0) it("fill", "Fill all unassigned", () => fillUnassigned(-1));
  else if (l === 0) it("fill", "Fill all unassigned", () => fillUnassigned(-1));
  { const sel2 = selected(); if (l > 0 && sel2.length === 2 && !sel2.includes(l)) it("reach", `Hold between ${S.parts[sel2[0]].name} and ${S.parts[sel2[1]].name}`, () => setHold(l, sel2[0], sel2[1])); }
  if (l > 0 && holdersOf(l)) it("unlink", "Release (no longer held)", () => setHold(l, 0));
  if (l > 0 && mergeSel.size && selected().includes(l)) it("merge", `Merge ${selected().length} selected into ${S.parts[S.active].name}`, mergeSelected);
  showMenu(ev, html`<span class="sw" style="background:${p.color}"></span>${p.name}`, items);
}
function showMenu(ev, head, items) {
  const m = $("ctxMenu"); setHTML(m, html`<div class="hd">${head}</div>`);
  for (const x of items) {
    if (x === "-") { setHTML(m, html`<div style="border-top:1px solid var(--line);margin:2px 0"></div>`, "beforeend"); continue; }
    const b = document.createElement("button"); if (x.cls) b.className = x.cls;
    setHTML(b, html`${icon(x.ic)}${x.label}`);
    b.onclick = (e) => { e.stopPropagation(); closeCtx(); later(x.fn); };
    m.appendChild(b);
  }
  m.hidden = false;
  m.style.left = `${Math.max(4, Math.min(ev.clientX, innerWidth - m.offsetWidth - 8))}px`;
  m.style.top = `${Math.max(4, Math.min(ev.clientY, innerHeight - m.offsetHeight - 8))}px`;
}
// Right-click on a row in the parts list.
function openPartMenu(ev, i) {
  const p = S.parts[i], sel = selected(), multi = sel.length > 1 && sel.includes(i), items = [];
  const it = (ic, label, fn, cls = "") => items.push({ ic, label, fn, cls });
  if (i === 0) {
    it("fill", "Fill all unassigned", () => fillUnassigned(-1));
    it("eyeOff", p.visible ? "Hide" : "Show", () => { p.visible = !p.visible; afterEdit(); });
    showMenu(ev, html`<span class="sw" style="background:${p.color}"></span>${p.name}`, items); return;
  }
  if (multi) {
    const main = S.parts[S.active];
    it("merge", `Merge ${sel.length} parts into ${main.name}`, mergeSelected);
    it("droplet", `Same filament as ${main.name} (F${main.filament})`, () => { pushUndo(); sel.forEach((j) => (S.parts[j].filament = main.filament)); afterEdit(`F${main.filament} on ${sel.length} parts`); });
    it("link", `Move with ${main.name}`, () => setFollow(sel.filter((j) => j !== S.active), S.active));
    it("solo", "Show only these", () => { S.parts.forEach((q, j) => (q.visible = sel.includes(j))); afterEdit(); });
    it("eyeOff", "Hide these", () => { sel.forEach((j) => (S.parts[j].visible = false)); afterEdit(); });
    items.push("-");
    it("trash", `Delete ${sel.length} parts (merge into neighbors)`, () => { const ps = sel.map((j) => S.parts[j]); mergeSel.clear(); for (const q of ps) { const j = S.parts.indexOf(q); if (j > 0) deletePart(j); } }, "danger");
    it("trash", `Delete geometry of ${sel.length} parts, close holes`, () => deleteGeometry(sel, true), "danger");
    it("trash", `Delete geometry of ${sel.length} parts, leave holes`, () => deleteGeometry(sel, false), "danger");
    showMenu(ev, html`${sel.length} parts selected`, items); return;
  }
  it("text", "Rename", () => startRename(i));
  it("frame", "Zoom to part", () => { selectPart(i); frameBox(partWorldBox(i)); });
  it("solo", isSolo(i) ? "Show all again" : "Show only this", () => toggleSolo(i));
  it(p.visible ? "eyeOff" : "eye", p.visible ? "Hide" : "Show", () => { p.visible = !p.visible; afterEdit(); });
  if (p.seeds.length) it("eraser", "Clear points", () => { pushUndo(); p.seeds = []; afterEdit(); });
  items.push("-");
  if (i > 0) it("replace", p.rep ? "Replace with another…" : "Replace with…", () => replaceWith(i));
  if (holesIn(i)) it("fill", "Close holes in this part", () => closeHoles(i));
  it("trash", "Delete (merge into neighbor)", () => deletePart(i), "danger");
  it("trash", "Delete geometry, close holes", () => deleteGeometry([i], true), "danger");
  it("trash", "Delete geometry, leave holes", () => deleteGeometry([i], false), "danger");
  showMenu(ev, html`<span class="sw" style="background:${p.color}"></span>${p.name} · F${p.filament}`, items);
}

// ---------------------------------------------------------------- guided add part
// + → click the model where the part is → it is grown from that point right away → a card next to the
// point offers Crease (re-grows live), another point, Done.
let placing = null, flow = null, ghost = null; // placing: {part: index|-1}; flow: {part, world}
function startPlacing(part = -1, from = 0) {
  if (!S.G) return;
  closeFlow(); closeAuto?.();
  placing = { part, from };
  $("view").classList.add("placing"); $("addPart").classList.add("on");
  $("placeHint").textContent = part < 0 ? "Click the new part" : `Click more of ${S.parts[part].name}`;
}
function stopPlacing() {
  placing = null;
  $("view").classList.remove("placing"); $("addPart").classList.remove("on");
  $("placeHint").hidden = true; if (ghost) ghost.visible = false; render();
}
function showGhost(h, ev) {
  if (!ghost) {
    ghost = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    ghost.renderOrder = 4; scene.add(ghost);
  }
  const r = view.getBoundingClientRect(), hint = $("placeHint");
  hint.hidden = false; hint.style.left = `${ev.clientX - r.left}px`; hint.style.top = `${ev.clientY - r.top}px`;
  if (!h) { ghost.visible = false; render(); return; }
  ghost.visible = true; ghost.scale.setScalar(S.G.diag * 0.009); ghost.position.copy(h.world);
  ghost.material.color.set(placing.part < 0 ? newPart().color : S.parts[placing.part].color);
  render();
}
function placeAt(h) {
  const snap = snapshot(), under = S.labels[h.face], from = placing.part < 0 ? under : placing.from;
  let i = placing.part;
  if (i < 0 || !S.parts[i]) { S.parts.push(newPart()); i = S.parts.length - 1; }
  S.parts[i].seeds.push(h.face); S.active = i;
  stopPlacing();
  busy(true);
  setTimeout(() => {
    try { segmentFromSeeds({ snap, only: [...new Set([i, under, from])] }); openFlow(i, h.world.clone(), from); }
    catch (e) { console.error(e); alert(e.message); } finally { busy(false); }
  }, 30);
}
function openFlow(i, world, from) {
  flow = { part: i, world, from };
  $("fpSw").style.background = S.parts[i].color; $("fpName").textContent = S.parts[i].name;
  $("fpCrease").value = $("lambda").value; $("fpCreaseOut").textContent = $("lambda").value + "°";
  $("flowPop").hidden = false; placeFlow();
}
function closeFlow() { flow = null; $("flowPop").hidden = true; }
function placeFlow() {
  if (!flow) return;
  const v = flow.world.clone().project(camera), r = view.getBoundingClientRect(), pop = $("flowPop");
  const x = (v.x + 1) / 2 * r.width, y = (1 - v.y) / 2 * r.height;
  pop.style.left = `${Math.min(r.width - pop.offsetWidth - 8, x + 36)}px`;
  pop.style.top = `${Math.max(8, Math.min(r.height - pop.offsetHeight - 8, y - 22))}px`;
}
controls.addEventListener("change", placeFlow);
canvas.addEventListener("pointerleave", () => { if (placing) { $("placeHint").hidden = true; if (ghost) ghost.visible = false; render(); } });
$("addPart").onclick = () => (placing ? stopPlacing() : startPlacing());
$("fpDone").onclick = closeFlow;
$("fpSeed").onclick = () => { if (flow) startPlacing(flow.part, flow.from); };
$("fpCrease").oninput = () => { $("fpCreaseOut").textContent = $("fpCrease").value + "°"; };
$("fpCrease").onchange = () => {
  $("lambda").value = $("fpCrease").value; syncSliders();
  const keep = flow; later(() => { segmentFromSeeds(keep ? { only: [keep.part, keep.from] } : {}); if (keep) openFlow(keep.part, keep.world, keep.from); });
};
// Ctrl/Shift+click: the first part selected stays the main one (merge target), others are added to mergeSel.
function toggleSel(i) {
  if (i <= 0) return;
  if (S.active <= 0) { selectPart(i); return; }
  if (i === S.active) { if (!mergeSel.size) return; const [n] = mergeSel; mergeSel.delete(n); S.active = n; refreshUI(); return; }
  mergeSel.has(i) ? mergeSel.delete(i) : mergeSel.add(i); refreshUI();
}
const selected = () => (S.active > 0 ? [S.active, ...mergeSel] : []);
$("mergeBtn").onclick = () => mergeSelected();
function mergeSelected() {
  const idx = [...mergeSel].filter((i) => i !== S.active && i > 0 && i < S.parts.length);
  mergeSel.clear();
  if (!idx.length || S.active <= 0) return;
  const snap = snapshot();
  if (!core.mergeSolids(S, [S.active, ...idx])) return status("Those parts don't join into one closed part. Merge pieces that share a whole cut face, or a part that lies within one piece's cuts.");
  pushUndo(snap);
  const set = new Set(idx);
  for (let f = 0; f < S.nF; f++) if (set.has(S.labels[f])) S.labels[f] = S.active;
  idx.forEach((i) => { S.parts[S.active].seeds.push(...S.parts[i].seeds); S.parts[i].seeds = []; delete S.parts[i].solid; });
  const into = S.parts[S.active], gone = new Set(idx.map((i) => S.parts[i].uid).filter(Boolean));
  if (gone.size) { // their connectors now join the part they merged into; one between two merged parts goes
    const u = uidOf(S.active), to = (x) => (gone.has(x) ? u : x);
    S.conns = (S.conns || []).map((c) => ({ ...c, a: to(c.a), b: to(c.b), peg: c.peg && to(c.peg) })).filter((c) => c.a !== c.b);
  }
  dropEmptyParts(); S.active = S.parts.indexOf(into); afterEdit(`Merged ${idx.length} part(s) into ${into.name}`);
}
$("clrSeeds").onclick = () => { pushUndo(); S.parts[S.active].seeds = []; afterEdit(); };
$("clrAllSeeds").onclick = () => { pushUndo(); S.parts.forEach((p) => (p.seeds = [])); afterEdit(); };
$("showAll").onclick = () => { S.parts.forEach((p) => (p.visible = true)); afterEdit(); };
let soloPrev = null; // visibility before "Show only this", restored when toggled off
function isSolo(i) { return S.parts.length > 1 && S.parts.every((q, j) => q.visible === (j === i)); }
function toggleSolo(i) {
  if (isSolo(i)) {
    const prev = soloPrev && soloPrev.length === S.parts.length && soloPrev.some((v, j) => v && j !== i) ? soloPrev : null;
    S.parts.forEach((q, j) => (q.visible = prev ? prev[j] : true));
    soloPrev = null;
  } else {
    soloPrev = S.parts.map((q) => q.visible);
    S.parts.forEach((q, j) => (q.visible = j === i));
  }
  afterEdit();
}
$("soloBtn").onclick = () => toggleSolo(S.active);
$("undoBtn").onclick = undo;
$("redoBtn").onclick = redo;
$("frameBtn").onclick = () => S.G && frame();
$("smoothBtn").onclick = () => S.G && later(() => smoothBoundaries());
$("segBtn").onclick = () => S.G && later(segmentFromSeeds);
$("shellBtn").onclick = () => S.G && later(splitShells);
$("openBtn").onclick = $("dropOpen").onclick = () => { closeMenus(); $("fileIn").click(); };
// selected-part card
const act = () => (S.G && S.active > 0 ? S.parts[S.active] : null);
$("pcColor").oninput = () => { const p = act(); if (p) { p.color = $("pcColor").value; updateColors(); drawSeeds(); syncReps(); } };
$("pcColor").onchange = () => refreshUI() || autosave();
// Commit as you type (some hosts never fire "change"), Enter/Esc leave the field.
let nameSnap = null; // undo snapshot taken on focus, pushed on the first real change
$("pcName").oninput = () => { const p = act(); const v = $("pcName").value.trim(); if (p && v && v !== p.name) { if (nameSnap) { pushUndo(nameSnap); nameSnap = null; } p.name = v; refreshUI(); autosave(); } };
$("pcName").onfocus = () => { nameSnap = act() ? snapshot() : null; };
$("pcName").onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") $("pcName").blur(); };
$("pcName").onblur = () => { const p = act(); if (p) $("pcName").value = p.name; };
$("pcFil").onchange = () => { const p = act(); if (p) { p.filament = Math.max(1, Math.min(32, Math.round(+$("pcFil").value || 1))); refreshUI(); autosave(); } };
$("pcClose").onclick = () => selectPart(0);
$("pcDel").onclick = () => S.active > 0 && deletePart(S.active);
$("pcDelGeo").onclick = () => S.active > 0 && later(() => deleteGeometry([S.active], true));
// Tool panels dock at the right of the view. While one is open, the view's center moves to the middle of the
// space left of it, so the model isn't hidden behind the panel and keeps its size.
function fitViewToPanels() {
  const w = view.clientWidth, h = view.clientHeight;
  const open = [...document.querySelectorAll("#view > .gp")].find((g) => !g.hidden);
  const shift = open && w > 2 * open.offsetWidth ? Math.round((open.offsetWidth + 12) / 2) : 0;
  if (shift === (camera.view?.enabled ? camera.view.offsetX : 0)) return;
  if (shift) camera.setViewOffset(w, h, shift, 0, w, h); else camera.clearViewOffset();
  render();
}
// Split panel: one place for every way to split. Seeds and Paint are the seed / brush / fill tools.
let splitMethod = "auto";
function showSplit(on, m = splitMethod) {
  const P = $("splitPanel");
  splitMethod = m;
  P.hidden = !on; $("autoBtn").classList.toggle("on", on);
  document.querySelectorAll("#splitMethods [data-method]").forEach((b) => b.classList.toggle("on", b.dataset.method === m));
  P.querySelectorAll("[data-m]").forEach((d) => d.classList.toggle("show", d.dataset.m.split(" ").includes(m)));
  syncGizmo();
  if (on) renderPaintSw();
  fitViewToPanels();
}
function setSplitMethod(m) {
  showSplit(true, m);
  if (m === "seeds") setTool("seed");
  else if (m === "paint") setTool(S.tool === "fill" ? "fill" : "brush");
  else if (S.tool !== "orbit") setTool("orbit");
}
document.querySelectorAll("#splitMethods [data-method]").forEach((b) => (b.onclick = () => setSplitMethod(b.dataset.method)));
const closeAuto = () => { showSplit(false); if (S.tool !== "orbit") setTool("orbit"); };
$("autoBtn").onclick = () => { if ($("splitPanel").hidden) { setSplitMethod(splitMethod); if (splitMethod === "auto") $("autoK").focus(); } else closeAuto(); };
$("splitDone").onclick = closeAuto;
$("autoRun").onclick = () => { $("autoK").blur(); S.G && later(() => autoSplit($("autoK").value === "" ? 0 : Math.max(2, Math.min(32, +$("autoK").value | 0)))); };
$("autoK").addEventListener("keydown", (e) => { if (e.key === "Enter") $("autoRun").click(); if (e.key === "Escape") closeAuto(); });
// Paint into part: one swatch per part, numbered like OrcaSlicer's filament swatches.
function renderPaintSw() {
  const box = $("paintSw"); if ($("splitPanel").hidden || splitMethod !== "paint" || !S.G) return;
  box.replaceChildren();
  S.parts.forEach((p, i) => {
    if (!i) return;
    const b = document.createElement("button");
    b.textContent = i; b.title = p.name; b.style.background = p.color; b.classList.toggle("on", i === S.active);
    b.onclick = () => selectPart(i);
    box.appendChild(b);
  });
  const add = document.createElement("button");
  add.textContent = "+"; add.title = "New part to paint into"; add.style.background = "var(--in)";
  add.onclick = () => { pushUndo(); S.parts.push(newPart()); S.active = S.parts.length - 1; afterEdit(`${S.parts[S.active].name} added: paint it on the model`); };
  box.appendChild(add);
}
// review card
// The card sits under the tool panels (Split, Transform) at the top right, so opening it closes them as Done does.
const showAi = (on, connect = true) => { // connect: open the Connect step when no AI model is set up
  if (on) { if (!$("splitPanel").hidden) closeAuto(); if (gzOn) setGizmo("off"); }
  $("aiCard").hidden = !on; $("aiToggle").classList.toggle("on", on);
  if (on && connect && LLM.st && !LLM.st.configured && !LLM.job) llmSettings(true);
};
$("aiToggle").onclick = () => showAi($("aiCard").hidden);
$("aiClose").onclick = () => showAi(false);
$("fileIn").onchange = async () => { const f = $("fileIn").files[0]; if (f) openFile(f); };
async function openBuf(name, buf, remember = true) {
  busy(true);
  try { await loadArrayBuffer(name, buf); if (remember) recentPut(name, buf); } catch (e) { console.error(e); alert(e.message); }
  busy(false);
}
async function openFile(f) { await openBuf(f.name, await f.arrayBuffer()); }
// recent files: bytes kept in IndexedDB (browser files have no path to reopen)
const RECENT_MAX = 8;
function rdb() { return new Promise((res, rej) => { const r = indexedDB.open("meshsplit", 1); r.onupgradeneeded = () => r.result.createObjectStore("recent", { keyPath: "name" }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
const rreq = (q) => new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
async function recentAll() { try { const db = await rdb(); return (await rreq(db.transaction("recent").objectStore("recent").getAll())).sort((a, b) => b.t - a.t); } catch { return []; } }
async function recentPut(name, buf) {
  if (buf.byteLength > 200e6) return;
  const parts = S.G ? partCounts().filter((n, i) => i > 0 && partThere(i)).length : 0, thumb = S.G ? homeThumb() : "";
  try {
    const db = await rdb(), st = db.transaction("recent", "readwrite").objectStore("recent");
    await rreq(st.put({ name, buf: buf.slice(0), size: buf.byteLength, t: Date.now(), parts, thumb }));
    const all = (await rreq(st.getAll())).sort((a, b) => b.t - a.t);
    for (const r of all.slice(RECENT_MAX)) st.delete(r.name);
  } catch (e) { console.warn("recent files:", e.message); }
  renderRecent();
}
const ago = (t) => { const m = (Date.now() - t) / 6e4; return m < 60 ? `${Math.max(1, m | 0)} min` : m < 1440 ? `${(m / 60) | 0} h` : `${(m / 1440) | 0} d`; };
const HOME_RECENT = 5;
async function renderRecent() {
  const all = await recentAll();
  const menu = $("recentMenu"), home = $("dropRecent");
  menu.replaceChildren(); home.replaceChildren();
  for (const r of all) {
    const b = document.createElement("button"); b.title = r.name;
    setHTML(b, html`${icon("open")}<span style="overflow:hidden;text-overflow:ellipsis;max-width:320px">${r.name}</span><span class="meta">${ago(r.t)}</span>`);
    b.onclick = () => { closeMenus(); openBuf(r.name, r.buf); };
    menu.appendChild(b);
  }
  for (const r of all.slice(0, HOME_RECENT)) { // the home screen lists the 5 most recent, with a picture and part count
    const b = document.createElement("button"); b.title = r.name;
    setHTML(b, html`${r.thumb ? html`<img src="${r.thumb}" alt="">` : html`<span class="ph"></span>`}<span class="txt"><span class="nm">${r.name}</span><span class="mt">${r.parts ? `${r.parts} parts · ` : ""}${ago(r.t)} ago</span></span>`);
    b.onclick = () => openBuf(r.name, r.buf);
    home.appendChild(b);
  }
  $("recentHd").hidden = !all.length;
  $("homeRecent").hidden = !all.length;
  $("homeSide").hidden = !HOME.examples.length && !all.length;
  if (HOME.mode) homeView.layout();
}
async function recentClear() {
  try { const db = await rdb(); await rreq(db.transaction("recent", "readwrite").objectStore("recent").clear()); } catch (e) { console.warn("recent files:", e.message); }
  renderRecent();
}
function closeMenus() { document.querySelectorAll(".menu").forEach((m) => (m.hidden = true)); }
function toggleMenu(id) { const m = $(id), was = m.hidden; closeMenus(); m.hidden = !was; }
$("fileBtn").onclick = (e) => { e.stopPropagation(); if (ORCA.on) orcaSend({ cmd: "objects" }); toggleMenu("fileMenu"); };
$("expBtn").onclick = (e) => { e.stopPropagation(); toggleMenu("expMenu"); };
document.addEventListener("click", (e) => { if (!e.target.closest(".menu")) closeMenus(); });
// filament color view
const setColorMode = (on) => { byFilament = on; $("colorMode").classList.toggle("on", on); try { localStorage.setItem("meshsplit:byFil", on ? "1" : "0"); } catch {} updateColors(); };
$("colorMode").onclick = () => setColorMode(!byFilament);
view.addEventListener("dragover", (e) => { e.preventDefault(); homeDragging(true); });
view.addEventListener("dragleave", (e) => { if (!view.contains(e.relatedTarget)) homeDragging(false); });
view.addEventListener("drop", (e) => { e.preventDefault(); homeDragging(false); const f = e.dataTransfer.files[0]; if (f) openFile(f); });
window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" && e.target.type !== "range") return;
  const k = e.key.toLowerCase();
  if (HOME.mode && !((e.ctrlKey || e.metaKey) && k === "o")) return; // the home screen: only Open, nothing on the hidden model
  if (e.ctrlKey || e.metaKey) {
    if (k === "z" || k === "y") { e.preventDefault(); (k === "y" || e.shiftKey ? redo : undo)(); }
    else if (k === "o" && !document.body.classList.contains("inOrca")) { e.preventDefault(); $("fileIn").click(); }
    else if (k === "e" && S.G && !document.body.classList.contains("inOrca")) { e.preventDefault(); $("expMain").click(); }
    return;
  }
  if (e.key === "Home" && S.G) { e.preventDefault(); frame(); return; }
  if (e.key === "Escape") { if (!$("ctxMenu").hidden) closeCtx(); else if (placing) stopPlacing(); else if (flow) closeFlow(); else if (pickingJoint) { pickingJoint = false; refreshUI(); status(""); } else if (S.G && S.active) selectPart(0); else if (!$("splitPanel").hidden) closeAuto(); return; }
  if (e.key === "Delete" && S.G && S.active > 0) { if (e.shiftKey) later(() => deleteGeometry(selected(), true)); else deletePart(S.active); return; }
  if (k === "c" && S.G) { setColorMode(!byFilament); return; }
  if (S.G && S.active > 0 && k === "j") { setGizmoJoint(!gzJointOn); return; }
  if (S.G && S.active > 0 && (k === "w" || k === "e" || k === "r")) { setGizmo({ w: "translate", e: "rotate", r: "scale" }[k]); return; }
  if (S.G && k === "q") { setGizmo("off"); return; }
  const t = TOOLS.find((t) => t.key === k);
  if (k === "a" && S.G) { $("autoBtn").click(); return; }
  if (t) setTool(t.id);
});

// ---------------------------------------------------------------- replace part
// part.rep = { id, name, fit, embed, flip, roll, joint:{p,n}|null }; mesh data lives in REPS (not in undo snapshots).
// Alignment: the old part's joint (its longest cut loop: centroid J, normal n pointing out of the part into the rest)
// is matched by the replacement's joint (an end of its long axis, or a clicked point), long axes are lined up,
// optionally scaled to the old part's length, and pushed `embed` mm into the rest so the slicer unions them.
const REPS = new Map();
const repMeshes = new Map(); // rep id -> THREE.Mesh
let repSeq = 1;
const pjCache = new Map();

function eig3(C) { // Jacobi; returns eigenvectors (columns) sorted by eigenvalue desc
  const a = C.map((r) => r.slice()), V = [[1,0,0],[0,1,0],[0,0,1]];
  for (let sweep = 0; sweep < 30; sweep++) for (const [p, q] of [[0,1],[0,2],[1,2]]) {
    if (Math.abs(a[p][q]) < 1e-12) continue;
    const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th*th + 1));
    const c = 1 / Math.sqrt(t*t + 1), s = t * c;
    for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c*akp - s*akq; a[k][q] = s*akp + c*akq; }
    for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c*apk - s*aqk; a[q][k] = s*apk + c*aqk; }
    for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c*vkp - s*vkq; V[k][q] = s*vkp + c*vkq; }
  }
  return [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]).map((i) => new THREE.Vector3(V[0][i], V[1][i], V[2][i]).normalize());
}
// Area-weighted PCA of a triangle soup (flat xyz x9 per triangle).
function soupPCA(v) {
  let A = 0; const m = new THREE.Vector3();
  const tris = [];
  for (let o = 0; o < v.length; o += 9) {
    const ux = v[o+3]-v[o], uy = v[o+4]-v[o+1], uz = v[o+5]-v[o+2], wx = v[o+6]-v[o], wy = v[o+7]-v[o+1], wz = v[o+8]-v[o+2];
    const a = Math.hypot(uy*wz - uz*wy, uz*wx - ux*wz, ux*wy - uy*wx) / 2 + 1e-12;
    const c = [(v[o]+v[o+3]+v[o+6])/3, (v[o+1]+v[o+4]+v[o+7])/3, (v[o+2]+v[o+5]+v[o+8])/3];
    tris.push([a, c]); A += a; m.x += a*c[0]; m.y += a*c[1]; m.z += a*c[2];
  }
  m.divideScalar(A);
  const C = [[0,0,0],[0,0,0],[0,0,0]];
  for (const [a, c] of tris) { const d = [c[0]-m.x, c[1]-m.y, c[2]-m.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += a*d[i]*d[j]; }
  return { mean: m, axes: eig3(C) };
}

// body: the cut the part turns about (core.partJoint: the cut toward the heavy side of the model, its pivot on a hinge
// pin when there is one). Cuts to parts that hang off this one (what it carries, holds or reaches for) are skipped.
// Without body (Replace), the longest cut.
function partJoint(pi, body = false) {
  const pm = meshOf((l) => l === pi);
  if (!pm) return null;
  const P = (v) => new THREE.Vector3(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]);
  const pca = soupPCA(pm.verts.slice(0, pm.nFaceVerts));
  if (body && pm.loopList.length) {
    const group = groupOf(pi), skip = new Set();
    for (const g of group) {
      const u = S.parts[g].uid;
      if (u) S.parts.forEach((q, j) => { if (j > 0 && (q.hold?.a === u || q.hold?.b === u || q.reach?.to === u)) skip.add(j); });
      if (reachOf(g) > 0) skip.add(reachOf(g));
    }
    const j = core.partJoint(S, pi, skip, group);
    if (!j) return null; // it and what moves with it are the whole piece: no cut left to turn on
    if (j.hub) return { J: new THREE.Vector3(...j.center), n: new THREE.Vector3(0, 0, 1), pca, verts: pm.verts, nv: pm.nFaceVerts, loopLen: j.len, loopKey: j.key, nb: 0, pin: false, hub: true, group,
      axes: [[0, 0, 1], [1, 0, 0], [0, 1, 0]].map((a) => new THREE.Vector3(...a)) }; // the root: turns about its middle on the model axes
    return { J: new THREE.Vector3(...j.J), n: new THREE.Vector3(...j.n), pca, verts: pm.verts, nv: pm.nFaceVerts, loopLen: j.len, loopKey: j.key, nb: j.neighbor, pin: j.pin, group, axes: j.axes.map((a) => new THREE.Vector3(...a)) };
  }
  let best = null, bestLen = -1;
  for (const loop of pm.loopList) {
    let len = 0; for (const [a, b] of loop) len += P(a).distanceTo(P(b));
    if (len > bestLen) { bestLen = len; best = loop; }
  }
  if (!best) { // no cut (whole shell): attach at the bottom
    const b = partBox(pi);
    return { J: new THREE.Vector3((b[0]+b[3])/2, (b[1]+b[4])/2, b[2]), n: new THREE.Vector3(0, 0, -1), pca, verts: pm.verts, nv: pm.nFaceVerts };
  }
  const J = new THREE.Vector3(); for (const [a] of best) J.add(P(a)); J.divideScalar(best.length);
  const n = new THREE.Vector3(); // sum of cap triangle normals (b, a, J): outward of the part through the cut
  for (const [a, b] of best) { const pb = P(b); n.add(new THREE.Vector3().subVectors(P(a), pb).cross(new THREE.Vector3().subVectors(J, pb))); }
  if (n.lengthSq() < 1e-12) n.subVectors(J, pca.mean);
  return { J, n: n.normalize(), pca, verts: pm.verts, nv: pm.nFaceVerts, loopLen: bestLen, loopKey: core.loopKey(best) };
}

function repJoint(R, rep) {
  if (rep.joint) return { p: new THREE.Vector3(...rep.joint.p), n: new THREE.Vector3(...rep.joint.n).normalize() };
  const ax = R.pca.axes[0], v = R.pos;
  let lo = Infinity, hi = -Infinity;
  for (let o = 0; o < v.length; o += 3) { const t = ax.x*v[o] + ax.y*v[o+1] + ax.z*v[o+2]; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  const band = (hi - lo) * 0.05, ends = [lo, hi].map((e) => {
    const c = new THREE.Vector3(); let n = 0, r = 0;
    for (let o = 0; o < v.length; o += 3) { const t = ax.x*v[o] + ax.y*v[o+1] + ax.z*v[o+2]; if (Math.abs(t - e) <= band) { c.x += v[o]; c.y += v[o+1]; c.z += v[o+2]; n++; } }
    c.divideScalar(n || 1);
    for (let o = 0; o < v.length; o += 3) { const t = ax.x*v[o] + ax.y*v[o+1] + ax.z*v[o+2]; if (Math.abs(t - e) <= band) r += Math.hypot(v[o]-c.x, v[o+1]-c.y, v[o+2]-c.z); }
    c.addScaledVector(ax, e - c.dot(ax)); // onto the end plane
    return { c, r: r / (n || 1) };
  });
  let k = ends[0].r <= ends[1].r ? 0 : 1; // default: the thinner end attaches
  if (rep.flip) k = 1 - k;
  return { p: ends[k].c, n: ax.clone().multiplyScalar(k === 0 ? -1 : 1) };
}

// Matrix from replacement-file space to world (before the part's own Transform panel offset).
function repAlign(pi) {
  const p = S.parts[pi], rep = p.rep, R = REPS.get(rep.id); if (!R) return null;
  if (rep.inPlace) return new THREE.Matrix4(); // already in this model's coordinates
  const ck = `${rep.id}|${pi}|${fullHash()}`;
  if (!pjCache.has(ck)) { pjCache.clear(); pjCache.set(ck, partJoint(pi)); }
  const pj = pjCache.get(ck); if (!pj) return null;
  const rj = repJoint(R, rep);
  const q1 = new THREE.Quaternion().setFromUnitVectors(rj.n, pj.n);
  // roll: line up the second principal axes in the joint plane
  const proj = (u) => u.clone().addScaledVector(pj.n, -u.dot(pj.n));
  const a = proj(R.pca.axes[1].clone().applyQuaternion(q1)), b = proj(pj.pca.axes[1]);
  let ang = 0;
  if (a.lengthSq() > 1e-8 && b.lengthSq() > 1e-8) {
    a.normalize(); b.normalize();
    ang = Math.atan2(new THREE.Vector3().crossVectors(a, b).dot(pj.n), a.dot(b));
    if (Math.abs(ang) > Math.PI / 2) ang -= Math.sign(ang) * Math.PI; // axes have no sign
  }
  const q = new THREE.Quaternion().setFromAxisAngle(pj.n, ang + (rep.roll || 0) * Math.PI / 180).multiply(q1);
  let s = 1;
  if (rep.fit) {
    const span = (v, n, ax) => { let lo = Infinity, hi = -Infinity; for (let o = 0; o < n; o += 3) { const t = ax.x*v[o] + ax.y*v[o+1] + ax.z*v[o+2]; lo = Math.min(lo, t); hi = Math.max(hi, t); } return hi - lo; };
    const Lp = span(pj.verts, pj.nv, pj.pca.axes[0]), Lr = span(R.pos, R.pos.length, R.pca.axes[0]); // longest dimension to longest dimension
    if (Lp > 0 && Lr > 0) s = Lp / Lr;
  }
  const at = pj.J.clone().addScaledVector(pj.n, +rep.embed || 0);
  return new THREE.Matrix4().compose(at, q, new THREE.Vector3(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-rj.p.x, -rj.p.y, -rj.p.z));
}
function repMatrix(pi) {
  const A = repAlign(pi); if (!A) return null;
  const X = xfMatrix(S.parts[pi]);
  return X ? X.multiply(A) : A;
}

function syncReps() {
  const live = new Set();
  S.parts.forEach((p, i) => {
    if (!p.rep || !REPS.has(p.rep.id)) return;
    live.add(p.rep.id);
    let m = repMeshes.get(p.rep.id);
    if (!m) {
      const R = REPS.get(p.rep.id), g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(R.pos, 3)); g.computeVertexNormals();
      m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, side: THREE.DoubleSide }));
      m.matrixAutoUpdate = false; repMeshes.set(p.rep.id, m); scene.add(m);
    }
    m.userData.part = i;
    m.material.color.copy(shownColor(i)); m.visible = p.visible;
    const M = repMatrix(i); if (M) { m.matrix.copy(M); m.matrixWorldNeedsUpdate = true; }
  });
  for (const [id, m] of repMeshes) if (!live.has(id)) { scene.remove(m); m.geometry.dispose(); repMeshes.delete(id); }
  render();
}

function readMeshFile(name, buf) {
  const ext = name.toLowerCase().split(".").pop();
  let pos, tri;
  if (ext === "stl") { pos = core.parseSTL(buf); tri = null; }
  else if (ext === "3mf") { const r = parse3MF(buf); pos = r.pos; tri = r.tri; }
  else throw new Error("Unsupported file type: " + ext);
  if (!tri) return new Float32Array(pos);
  const out = new Float32Array(tri.length * 3);
  for (let i = 0; i < tri.length; i++) for (let k = 0; k < 3; k++) out[3*i+k] = pos[3*tri[i]+k];
  return out;
}
function addRep(name, pos, id = `r${Date.now().toString(36)}${repSeq++}`) {
  REPS.set(id, { name, pos, pca: soupPCA(pos) });
  return id;
}
async function replaceActive(file) {
  const i = S.active; if (!S.G || i <= 0) return;
  const pos = readMeshFile(file.name, await file.arrayBuffer());
  if (pos.length < 9) throw new Error("No triangles in " + file.name);
  const id = addRep(file.name.replace(/\.[^.]+$/, ""), pos);
  pushUndo();
  const p = S.parts[i];
  const inPlace = overlapsPart(pos, i);
  p.rep = { id, name: REPS.get(id).name, fit: !inPlace, embed: inPlace ? 0 : 1, flip: false, roll: 0, joint: null, inPlace };
  const pj = inPlace ? null : partJoint(i);
  p.xf = { s: [1, 1, 1], r: [0, 0, 0], t: [0, 0, 0], c: pj ? pj.J.toArray() : ensureXf(i).c }; // transform pivots on the joint
  afterEdit(`${p.name} replaced by ${p.rep.name}${inPlace ? " (kept in place)" : pj?.loopLen ? "" : " (part has no cut, attached at its bottom)"}`);
}
// A replacement whose box matches the old part's (center within 10% of its size, same size within 25%) was made
// from this same model, e.g. the part edited elsewhere: keep its coordinates instead of snapping it onto the joint.
function overlapsPart(pos, i) {
  const a = partBox(i), b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let o = 0; o < pos.length; o += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], pos[o+k]); b[k+3] = Math.max(b[k+3], pos[o+k]); }
  const da = Math.hypot(a[3]-a[0], a[4]-a[1], a[5]-a[2]), db = Math.hypot(b[3]-b[0], b[4]-b[1], b[5]-b[2]);
  const dc = Math.hypot((a[0]+a[3]-b[0]-b[3])/2, (a[1]+a[4]-b[1]-b[4])/2, (a[2]+a[5]-b[2]-b[5])/2);
  return da > 0 && dc < 0.1 * da && db / da > 0.8 && db / da < 1.25;
}
// Right-click "Replace with…": select the part, then pick the mesh. The replacement keeps the part's name and filament
// slot, sits on the part's joint (its cut), is scaled to the old part's length (fit) and can be dragged with the gizmo.
function replaceWith(i) { if (i <= 0) return; selectPart(i); $("repIn").click(); }
function repEdit(fn, msg) { const p = S.parts[S.active]; if (!p?.rep) return; pushUndo(); fn(p.rep); afterEdit(msg); }

// ---------------------------------------------------------------- transform panel
let xfSnap = null;
const xfIn = (g, k) => $(`xf${g}${k}`);
function partWorldBox(i) {
  const rm = S.parts[i]?.rep && repMeshes.get(S.parts[i].rep.id);
  if (rm) { rm.updateMatrixWorld(); const bb = new THREE.Box3().setFromObject(rm); return [...bb.min.toArray(), ...bb.max.toArray()]; }
  const P = mesh.geometry.getAttribute("position").array, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) for (let o = 9 * f; o < 9 * f + 9; o += 3)
    for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], P[o+k]); b[k+3] = Math.max(b[k+3], P[o+k]); }
  return isFinite(b[0]) ? b : solidBox(i, xfMatrix(S.parts[i])) || b;
}
function refreshXfPanel() {
  const i = S.active, p = S.parts[i], ok = !!S.G && i > 0 && !!p;
  $("partCard").hidden = !ok;
  if (ok) {
    $("pcColor").value = p.color; $("pcFil").value = p.filament;
    if (document.activeElement !== $("pcName")) $("pcName").value = p.name;
    $("clrSeeds").disabled = !p.seeds.length;
  }
  $("clrAllSeeds").disabled = !S.G || !S.parts.some((q) => q.seeds.length);
  $("xfReset").disabled = !ok || (isIdXf(p?.xf) && !p?.xf?.st?.auto);
  $("gzCenter").classList.toggle("on", !gzJointOn);
  $("healRow").classList.toggle("hide", !ok || !!p?.rep);
  $("anchorRow").classList.toggle("hide", !ok || !!p?.rep);
  $("gapAnchor").classList.toggle("on", ok && !!p?.anchor); $("gapFill").classList.toggle("on", ok && !!p?.fill && !p?.anchor);
  $("gapOpen").classList.toggle("on", ok && !p?.fill && !p?.anchor);
  $("stretchRow").classList.toggle("hide", !ok || !!p?.rep);
  $("trimRow").classList.toggle("hide", !ok || !!p?.rep); $("trimOn").checked = ok && !!p?.trim;
  for (const [id, m] of [["mvFree", "free"], ["mvPlate", "plate"], ["mvJoint", "joint"]]) $(id).classList.toggle("on", gzSlide === m);
  const au = ok && !!p.xf?.st?.auto;
  if (ok && document.activeElement !== $("stretchPct")) $("stretchPct").value = +((p.xf?.st?.k ?? 1) * 100).toFixed(au ? 0 : 1);
  $("stretchAuto").checked = au; $("stretchPct").disabled = au; $("stretchGapRow").classList.toggle("hide", !au);
  if (au && document.activeElement !== $("stretchGap")) $("stretchGap").value = p.xf.st.gap ?? 1;
  if (ok && !p.rep) { $("healOn").checked = !!p.heal; if (document.activeElement !== $("healR")) $("healR").value = p.heal?.r ?? ""; $("healR").placeholder = "auto"; $("healR").disabled = !p.heal; }
  const x = (ok && p.xf) || { s: [1, 1, 1], r: [0, 0, 0], t: [0, 0, 0] };
  for (let k = 0; k < 3; k++) {
    xfIn("S", k).value = +(x.s[k] * 100).toFixed(2); xfIn("R", k).value = +x.r[k].toFixed(2); xfIn("T", k).value = +x.t[k].toFixed(3);
  }
  const r = ok && p.rep;
  $("repOpts").classList.toggle("hide", !r);
  $("repBtn").title = r ? "Swap for a different STL/3MF" : "Swap this part for another STL/3MF, lined up on the old part's joint";
  $("repDel").style.display = r ? "" : "none";
  $("repName").textContent = r ? `→ ${r.name}${REPS.has(r.id) ? "" : " (missing mesh)"}` : "";
  $("repName").title = r ? r.name : "";
  if (r) { $("repKeep").checked = !!r.inPlace; for (const id of ["repFlip", "repRoll", "repPick", "repFitL", "repEmbedL"]) $(id).style.display = r.inPlace ? "none" : "";
    $("repFit").checked = !!r.fit; $("repEmbed").value = r.embed; $("repFlip").classList.toggle("on", !!r.flip && !r.joint); $("repPick").classList.toggle("on", pickingJoint || !!r.joint); }
  renderFollowRow(i); renderHitRow(i);
  showXfDims();
  syncGizmo();
  renderPaintSw();
}
function showXfDims() {
  const i = S.active;
  const info = $("info");
  if (!S.G || !mesh || i <= 0) { info.hidden = true; return; }
  const b = partWorldBox(i), p = S.parts[i];
  const dims = isFinite(b[0]) ? `${(b[3]-b[0]).toFixed(1)} × ${(b[4]-b[1]).toFixed(1)} × ${(b[5]-b[2]).toFixed(1)} mm` : "no faces";
  setHTML(info, html`Part name: ${p.name}<br>Size: ${dims}<br>${!partCounts()[i] && p.solid ? "Inside the model (no outside surface)" : html`Triangles: ${partCounts()[i].toLocaleString()}`}${S.printAs === "one" ? "" : html` · Filament ${p.filament}`}`);
  info.hidden = false;
}
$("xfPanel").addEventListener("focusin", () => { if (S.G) xfSnap = snapshot(); });
$("xfPanel").addEventListener("input", (ev) => {
  const i = S.active; if (!S.G || i <= 0) return;
  const x = ensureXf(i), id = ev.target.id, num = (el, d) => (Number.isFinite(+el.value) && el.value !== "" ? +el.value : d);
  if (id.startsWith("xfS") && $("xfLock").checked) for (let k = 0; k < 3; k++) if (xfIn("S", k) !== ev.target) xfIn("S", k).value = ev.target.value;
  for (let k = 0; k < 3; k++) {
    let s = num(xfIn("S", k), 100) / 100; if (Math.abs(s) < 0.01) s = s < 0 ? -0.01 : 0.01;
    x.s[k] = s; x.r[k] = num(xfIn("R", k), 0); x.t[k] = num(xfIn("T", k), 0);
  }
  xfEdited(i); applyXf(); syncReps(); drawSeeds(); showXfDims();
});
$("xfPanel").addEventListener("change", () => {
  if (!S.G || S.active <= 0) return;
  if (xfSnap) pushUndo(xfSnap);
  xfSnap = snapshot();
  refreshUI(); autosave();
});
$("healOn").onchange = () => {
  const i = S.active, p = S.parts[i]; if (!S.G || i <= 0 || !p) return;
  if ($("healOn").checked && !healBase(i)) { $("healOn").checked = false; status(`${p.name} has no cut to heal`); return; }
  pushUndo();
  if ($("healOn").checked) p.heal = { r: healDefault(i) }; else delete p.heal;
  afterEdit($("healOn").checked ? `Heal joint on ${p.name}: blends ${p.heal.r} mm from the cut` : `Heal joint off on ${p.name}`);
};
$("healR").onchange = () => {
  const i = S.active, p = S.parts[i]; if (!S.G || i <= 0 || !p?.heal) return;
  const r = +$("healR").value; if (!(r > 0)) { refreshUI(); return; }
  pushUndo(); p.heal = { r }; afterEdit(`Heal blend on ${p.name}: ${r} mm`);
};
$("gapOpen").onclick = () => { if (S.G && S.active > 0) setGap(selected(), "open"); };
$("gapFill").onclick = () => { if (S.G && S.active > 0) setGap(selected(), "fill"); };
$("gapAnchor").onclick = () => { if (S.G && S.active > 0) setGap(selected(), "anchor"); };
$("trimOn").onchange = () => { if (S.G && S.active > 0) setTrim(selected(), $("trimOn").checked); };
$("stretchAuto").onchange = () => { if (S.G && S.active > 0) setAutoStretch(selected(), $("stretchAuto").checked); };
$("stretchGap").onchange = () => {
  const g = +$("stretchGap").value; if (!S.G || S.active <= 0 || !(g >= 0)) { refreshUI(); return; }
  setAutoStretch(selected(), true, g);
};
$("stretchPct").onchange = () => {
  if (!S.G || S.active <= 0) return;
  const v = +$("stretchPct").value; if (!(v > 0)) { refreshUI(); return; }
  setStretch(selected(), v);
};
$("xfReset").onclick = () => {
  const p = S.parts[S.active]; if (!S.G || S.active <= 0 || !p.xf) return;
  pushUndo(); delete p.xf; xfEdited(S.active); afterEdit(`Transform reset on ${p.name}`);
};

// ---------------------------------------------------------------- transform gizmo
// Drag handles in the view, mapped 1:1 onto part.xf: a proxy at pivot+t with rotation r and scale s has the same
// matrix as xfMatrix(). W/E/R pick move/rotate/scale, Q hides it; Shift snaps. One undo step per drag.
const gizmo = new TransformControls(camera, renderer.domElement);
gizmo.setSize(0.85);
const gzProxy = new THREE.Object3D();
scene.add(gzProxy); scene.add(gizmo.getHelper()); // three r169+: TransformControls is no longer an Object3D
let gzMode = "translate", gzOn = true, gzSnap = null, gzSync = false;
try { const m = localStorage.getItem("meshsplit:gizmo"); if (m === "off") gzOn = false; else if (m) gzMode = m; } catch {}
gizmo.addEventListener("change", render);
function gizmoTarget() { const i = S.active; return S.G && mesh && i > 0 && S.parts[i] && S.parts[i].visible !== false && partCounts()[i] > 0 ? i : -1; }
function syncGizmo() {
  const i = gizmoTarget();
  document.querySelectorAll("#gzModes [data-gz]").forEach((b) => b.classList.toggle("on", gzOn && b.dataset.gz === gzMode));
  $("gzJoint").classList.toggle("on", gzJointOn);
  const free = S.tool === "orbit" && !placing && !pickingJoint && $("splitPanel").hidden, card = $("xfCard");
  const own = gzMode === "conn" || gzMode === "cut"; // tools with their own panel, no gizmo
  card.hidden = !(gzOn && !own && i >= 0 && free); card.dataset.mode = gzMode;
  $("connPanel").hidden = !(gzOn && gzMode === "conn" && free);
  $("cutPanel").hidden = !(gzOn && gzMode === "cut" && free); syncCut();
  if (connShowAll !== (gzOn && gzMode === "conn")) { connShowAll = !connShowAll; updateConnGhosts(); }
  fitViewToPanels();
  $("gzCenter").classList.toggle("on", !gzJointOn);
  if (!gzOn || own || i < 0 || S.tool !== "orbit" || placing || pickingJoint) { jointAxis.visible = false; if (gizmo.object) { gizmo.detach(); render(); } return; }
  if (gizmo.dragging) return;
  const x = S.parts[i].xf || { s: [1, 1, 1], r: [0, 0, 0], t: [0, 0, 0], c: (() => { const b = partBox(i); return [0, 1, 2].map((k) => (b[k] + b[k+3]) / 2); })() };
  gzSync = true;
  gzProxy.position.set(x.c[0] + x.t[0], x.c[1] + x.t[1], x.c[2] + x.t[2]);
  gzProxy.rotation.set(...x.r.map((d) => d * Math.PI / 180), "XYZ");
  gzProxy.scale.set(...x.s);
  gzProxy.updateMatrixWorld();
  gzSync = false;
  const jf = gzMode === "rotate" && gzJointOn ? jointFrame(i) : null;
  if (jf) { gzSync = true; gzProxy.position.copy(jf.J); gzProxy.quaternion.copy(jf.q); gzProxy.scale.set(1, 1, 1); gzProxy.updateMatrixWorld(); gzSync = false; }
  const sf = gzMode === "translate" && gzSlide === "joint" ? jointFrame(i) : null; // slide along the cut: local X/Z span its plane
  if (sf) { gzSync = true; gzProxy.quaternion.copy(sf.q); gzProxy.scale.set(1, 1, 1); gzProxy.updateMatrixWorld(); gzSync = false; }
  gizmo.setMode(gzMode);
  gizmo.setSpace(gzMode === "scale" || jf || sf ? "local" : "world");
  gizmo.showX = gizmo.showZ = !jf?.pin; // on a hinge pin only the ring about the pin (local Y); a free joint also swings
  gizmo.showY = !sf; // sliding on the joint: no handle off the cut's plane
  if (gzMode === "translate" && gzSlide === "plate") gizmo.showZ = false; // on the plate: no up/down handle
  showJointAxis(jf || sf);
  if (gizmo.object !== gzProxy) gizmo.attach(gzProxy);
  render();
}
// Rotate on joint: the part's joint (longest cut loop: centroid J, plane normal n) moved by its current transform.
// The gizmo proxy sits at J with local Y along n; a drag becomes a rotation about that axis through J.
let gzJointOn = false, gzJoint = null;
try { gzJointOn = localStorage.getItem("meshsplit:gzJoint") === "1"; } catch {}
// Move along: "free" (X/Y/Z), "plate" (X/Y only: the part keeps its height, so a foot stays on the plate) or "joint"
// (the two axes in the plane of the part's cut: it slides along the part it joins).
let gzSlide = "free";
try { gzSlide = localStorage.getItem("meshsplit:gzSlide") || "free"; } catch {}
function setSlide(m) {
  gzSlide = m;
  try { localStorage.setItem("meshsplit:gzSlide", m); } catch {}
  if (m === "joint" && S.G && S.active > 0 && !jointFrame(S.active)) status(`${S.parts[S.active].name} has no cut, so it moves on the world axes`);
  refreshUI();
}
$("mvFree").onclick = () => setSlide("free");
$("mvPlate").onclick = () => setSlide("plate");
$("mvJoint").onclick = () => setSlide("joint");
const jointCache = new Map();
function bodyJoint(i) { // partJoint(i, true), cached
  const key = `${i}|${S.nF}|${fullHash()}|${S.parts.map((q) => (q.follow?.to ?? "") + "," + (q.hold ? q.hold.a + q.hold.b : "") + "," + (q.reach?.to ?? "")).join(";")}`;
  if (!jointCache.has(key)) { if (jointCache.size > 40) jointCache.clear(); jointCache.set(key, partJoint(i, true)); }
  return jointCache.get(key);
}
function jointFrame(i) {
  const pj = bodyJoint(i);
  if (!pj?.loopLen) return null; // no cut: plain world-axis rotation
  const M = xfMatrix(S.parts[i]) || new THREE.Matrix4();
  const N = new THREE.Matrix3().getNormalMatrix(M), J = pj.J.clone().applyMatrix4(M), n = pj.n.clone().applyMatrix3(N).normalize();
  // The gizmo frame: local Y on n (the twist ring); on a free joint local X and Z on the two swing axes (core.partJoint).
  let q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  if (pj.axes?.length === 3) {
    const h = pj.axes[1].clone().applyMatrix3(N); h.addScaledVector(n, -h.dot(n)).normalize();
    q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(h, n, h.clone().cross(n)));
  }
  return { J, n, q, len: pj.loopLen / Math.PI * 0.75, nb: pj.nb, pin: pj.pin, group: pj.group };
}
const jointAxis = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 1, 0)]),
  new THREE.LineDashedMaterial({ color: 0xffa000, dashSize: 0.06, gapSize: 0.04, depthTest: false, transparent: true }));
jointAxis.computeLineDistances(); jointAxis.renderOrder = 5; jointAxis.visible = false; scene.add(jointAxis);
function showJointAxis(jf) {
  jointAxis.visible = !!jf;
  if (!jf) return;
  jointAxis.position.copy(jf.J); jointAxis.quaternion.copy(jf.q); jointAxis.scale.setScalar(jf.len);
}
function setGizmoJoint(on) {
  gzJointOn = on;
  try { localStorage.setItem("meshsplit:gzJoint", on ? "1" : "0"); } catch {}
  if (on && S.G && S.active > 0) {
    if (!gzOn || gzMode !== "rotate") { gzOn = true; gzMode = "rotate"; if (S.tool !== "orbit") setTool("orbit"); }
    if (!jointFrame(S.active)) status(`${S.parts[S.active].name} has no cut, so it rotates on the world axes`);
  }
  syncGizmo();
}
$("gzJoint").onclick = () => setGizmoJoint(true);
$("gzCenter").onclick = () => setGizmoJoint(false);
$("xfDone").onclick = () => setGizmo("off");
function setGizmo(mode) {
  if (mode === "off" || (mode === gzMode && gzOn)) gzOn = false; else { gzOn = true; gzMode = mode; }
  if (gzOn && platesView) setView("model");
  if (gzMode !== "conn" && gzMode !== "cut") try { localStorage.setItem("meshsplit:gizmo", gzOn ? gzMode : "off"); } catch {}
  if (gzOn && S.tool !== "orbit") setTool("orbit");
  syncGizmo();
}
document.querySelectorAll("#gzModes [data-gz]").forEach((b) => (b.onclick = () => setGizmo(b.dataset.gz)));
// Turning part i on its joint carries what hangs off it, as with real parts: every part past the joint (away from the
// body side, neighbor nb) that doesn't move with something yet now moves with the part it hangs from. Part of the
// drag's undo step. Never makes a loop (a part that i already moves with stays put).
function carryLimb(i, nb, group) {
  const added = [], reached = new Set([...group].map(reachOf));
  for (const [j, l] of core.limbOf(S, i, nb, group)) {
    if (S.parts[j].follow || S.parts[j].hold || reachOf(j) > 0 || reached.has(j)) continue;
    let k = l, loop = false; for (let n = 0; k > 0 && n < S.parts.length; n++) { if (k === j) { loop = true; break; } k = leaderOf(k); }
    if (loop) continue;
    S.parts[j].follow = { to: uidOf(l), rel: carryMat(l, j).invert().multiply(baseMat(j)).toArray() };
    added.push(S.parts[j].name);
  }
  if (added.length) status(`${added.join(", ")} ${added.length > 1 ? "move" : "moves"} with ${S.parts[i].name} (Move with on each part's card)`);
}
gizmo.addEventListener("dragging-changed", (e) => {
  controls.enabled = !e.value;
  const i = S.active;
  if (e.value) {
    gzSnap = snapshot(); const x = ensureXf(i);
    const jf = gizmo.mode === "rotate" && gzJointOn && i > 0 ? jointFrame(i) : null;
    gzJoint = jf && { ...jf, carry: true, q0: gzProxy.quaternion.clone(), r0: new THREE.Quaternion().setFromEuler(new THREE.Euler(...x.r.map((d) => d * Math.PI / 180), "XYZ")),
      p0: new THREE.Vector3(...x.c).add(new THREE.Vector3(...x.t)) };
    return;
  }
  gzJoint = null;
  if (gzSnap) { pushUndo(gzSnap); gzSnap = null; }
  refreshUI(); autosave();
});
gizmo.addEventListener("objectChange", () => {
  const i = S.active; if (gzSync || i <= 0 || !S.parts[i]) return;
  const x = ensureXf(i), r2d = 180 / Math.PI;
  if (gzJoint) { // rotate the part about the joint's center: any way on a free joint, only about the pin on a hinge
    const d = gzProxy.quaternion.clone().multiply(gzJoint.q0.clone().invert()), n = gzJoint.n;
    const tw = gzJoint.pin ? new THREE.Quaternion(n.x * (d.x*n.x + d.y*n.y + d.z*n.z), n.y * (d.x*n.x + d.y*n.y + d.z*n.z), n.z * (d.x*n.x + d.y*n.y + d.z*n.z), d.w) : d;
    if (tw.lengthSq() < 1e-12) tw.identity(); else tw.normalize();
    if (gzJoint.carry) { // the parts past the joint join on the first real turn (over 1°): a click alone links nothing
      if (Math.abs(tw.w) > Math.cos(1 * Math.PI / 360)) tw.identity(); else { gzJoint.carry = false; carryLimb(i, gzJoint.nb, gzJoint.group); }
    }
    const e = new THREE.Euler().setFromQuaternion(tw.clone().multiply(gzJoint.r0), "XYZ");
    const p = gzJoint.p0.clone().sub(gzJoint.J).applyQuaternion(tw).add(gzJoint.J);
    x.r = [e.x, e.y, e.z].map((v) => +(v * r2d).toFixed(2));
    x.t = [0, 1, 2].map((k) => +(p.getComponent(k) - x.c[k]).toFixed(3));
    gzSync = true; gzProxy.quaternion.copy(tw.multiply(gzJoint.q0)); gzProxy.position.copy(gzJoint.J); gzSync = false;
    xfEdited(i); applyXf(); syncReps(); drawSeeds(); showXfDims();
    for (let k = 0; k < 3; k++) { xfIn("R", k).value = +x.r[k].toFixed(2); xfIn("T", k).value = +x.t[k].toFixed(3); }
    return;
  }
  if (gizmo.mode === "translate" && gzSlide !== "free") { // Move along plate / joint: only the position changes
    const z = x.t[2];
    x.t = [0, 1, 2].map((k) => +(gzProxy.position.getComponent(k) - x.c[k]).toFixed(3));
    if (gzSlide === "plate") x.t[2] = z;
    xfEdited(i); applyXf(); syncReps(); drawSeeds(); showXfDims();
    for (let k = 0; k < 3; k++) xfIn("T", k).value = +x.t[k].toFixed(3);
    return;
  }
  const sc = gzProxy.scale.toArray().map((v) => (Math.abs(v) < 0.01 ? (v < 0 ? -0.01 : 0.01) : v));
  if (gizmo.mode === "scale" && $("xfLock").checked) { // a single-axis drag scales all three when "uniform" is on
    const k = [0, 1, 2].reduce((a, j) => (Math.abs(sc[j] - x.s[j]) > Math.abs(sc[a] - x.s[a]) ? j : a), 0), f = sc[k] / (x.s[k] || 1);
    for (let j = 0; j < 3; j++) sc[j] = x.s[j] * f;
    gzSync = true; gzProxy.scale.set(...sc); gzSync = false;
  }
  x.s = sc.map((v) => +v.toFixed(4));
  x.r = [gzProxy.rotation.x, gzProxy.rotation.y, gzProxy.rotation.z].map((v) => +(v * r2d).toFixed(2));
  x.t = [0, 1, 2].map((k) => +(gzProxy.position.getComponent(k) - x.c[k]).toFixed(3));
  xfEdited(i); applyXf(); syncReps(); drawSeeds(); showXfDims();
  for (let k = 0; k < 3; k++) { xfIn("S", k).value = +(x.s[k] * 100).toFixed(2); xfIn("R", k).value = +x.r[k].toFixed(2); xfIn("T", k).value = +x.t[k].toFixed(3); }
});
function gizmoSnap(on) {
  gizmo.setTranslationSnap(on ? 1 : null);
  gizmo.setRotationSnap(on ? THREE.MathUtils.degToRad(15) : null);
  gizmo.setScaleSnap(on ? 0.05 : null);
}
window.addEventListener("keydown", (e) => { if (e.key === "Shift") gizmoSnap(true); });
window.addEventListener("keyup", (e) => { if (e.key === "Shift") gizmoSnap(false); });
window.addEventListener("blur", () => gizmoSnap(false));

let pickingJoint = false;
function pickJointAt(ev) {
  pickingJoint = false;
  const p = S.parts[S.active], m = p?.rep && repMeshes.get(p.rep.id);
  if (!m) { refreshUI(); return; }
  const r = renderer.domElement.getBoundingClientRect();
  const rc = new THREE.Raycaster();
  rc.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
  m.updateMatrixWorld();
  const h = rc.intersectObject(m, false)[0];
  if (!h) { status("Missed the replacement; Pick joint again"); refreshUI(); return; }
  const lp = m.worldToLocal(h.point.clone());
  repEdit((rp) => { rp.joint = { p: lp.toArray(), n: h.face.normal.toArray() }; rp.flip = false; }, "Joint set on the replacement");
}
$("repBtn").onclick = () => $("repIn").click();
$("repIn").onchange = async () => {
  const f = $("repIn").files[0]; $("repIn").value = ""; if (!f) return;
  busy(true); try { await replaceActive(f); } catch (e) { console.error(e); alert(e.message); } busy(false);
};
$("repDel").onclick = () => { const p = S.parts[S.active]; if (!p?.rep) return; pushUndo(); delete p.rep; afterEdit(`${p.name}: replacement removed`); };
// ---------------------------------------------------------------- connectors: panel, part card, parts list
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// Brackets in the parts list's left gutter, one per connector: [{ a, b (part indexes), bad }].
function partLinks() {
  return connState().list.filter((e) => e.state === "ok" || e.state === "bad").map((e) => ({ a: e.s.a, b: e.s.b, bad: e.state === "bad" }));
}
let linkHover = -1;
function drawPartLinks() {
  const svg = $("partsLinks"), wrap = $("partsWrap"), rows = new Map();
  for (const tr of $("partsBody").children) rows.set(+tr.dataset.part, tr.offsetTop + tr.offsetHeight / 2);
  const links = partLinks().filter((l) => rows.has(l.a) && rows.has(l.b)).map((l) => ({ ...l, y1: Math.min(rows.get(l.a), rows.get(l.b)), y2: Math.max(rows.get(l.a), rows.get(l.b)) }));
  links.sort((p, q) => p.y2 - p.y1 - (q.y2 - q.y1) || p.y1 - q.y1);
  const lanes = []; // per lane: the [y1, y2] spans it holds; a link takes the innermost lane where it overlaps none
  for (const l of links) {
    let k = 0; while (lanes[k]?.some(([y1, y2]) => l.y1 <= y2 && y1 <= l.y2)) k++;
    (lanes[k] ||= []).push([l.y1, l.y2]); l.lane = k;
  }
  // lanes squeeze closer past 8 so the names keep their room (Split to fit can link a hundred pieces)
  const gap = Math.min(4, 32 / Math.max(1, lanes.length)), gut = Math.max(12, 8 + gap * lanes.length), hi = new Set(linkHover > 0 ? [linkHover] : selected());
  wrap.style.setProperty("--gut", `${gut}px`);
  svg.setAttribute("width", gut); svg.setAttribute("height", wrap.offsetHeight);
  setHTML(svg, html`${links.map((l) => { const x = gut - 5 - gap * l.lane, xe = gut - 1;
    return html`<path class="${l.bad ? "bad" : ""}${hi.has(l.a) || hi.has(l.b) ? " hi" : ""}" d="M${xe} ${l.y1}H${x}V${l.y2}H${xe}"/>`; })}`);
}
function refreshConnUI() {
  if (!S.G) return;
  const ok = connState().list.filter((e) => e.state === "ok").length, left = S.printAs !== "parts" && ok;
  $("connPrint").hidden = !left;
  if (left) $("connPrintText").textContent = `${PRINT_AS[S.printAs]} prints the model as one piece, so your ${plural(ok, "connector")} ${ok > 1 ? "are" : "is"} left out.`;
  for (const b of $("caType").children) b.classList.toggle("on", b.dataset.v === connAdd.type);
  for (const b of $("caStyle").children) b.classList.toggle("on", b.dataset.v === connAdd.style);
  $("caStyleRow").hidden = connAdd.type === "dowel";
  $("caShape").value = connAdd.shape;
  if (document.activeElement !== $("caClr")) $("caClr").value = connAdd.clr;
  if (document.activeElement !== $("caMin")) $("caMin").value = connAdd.min;
  const sel = selSeams().length;
  $("connSel").disabled = !sel; $("connSelHint").hidden = !!sel;
  $("connAll").disabled = !seams().length; $("connNone").disabled = !S.conns.length;
  refreshConnCard();
}
const selSeams = () => { const set = new Set(selected()); return set.size > 1 ? seams().filter((s) => set.has(s.a) && set.has(s.b)) : []; };
const setConnAdd = (o) => { Object.assign(connAdd, o); try { localStorage.setItem("meshsplit:connAdd", JSON.stringify(connAdd)); } catch {} refreshConnUI(); };
for (const b of $("caType").children) b.onclick = () => setConnAdd({ type: b.dataset.v });
for (const b of $("caStyle").children) b.onclick = () => setConnAdd({ style: b.dataset.v });
$("caShape").onchange = () => setConnAdd({ shape: $("caShape").value });
$("caClr").onchange = () => setConnAdd({ clr: Math.max(0, Math.min(2, +$("caClr").value || 0)) });
$("caMin").onchange = () => setConnAdd({ min: Math.max(1, Math.min(CONN_MAX, +$("caMin").value || 1)) });
$("connAll").onclick = () => later(() => addConns(seams()));
$("connSel").onclick = () => later(() => addConns(selSeams(), " between the selected parts"));
$("connNone").onclick = () => setConns([], `Removed ${plural(S.conns.length, "connector")}`);
$("connDone").onclick = () => setGizmo("off");
$("connPrintParts").onclick = () => { setPrintAs("parts"); status(`Print as: ${PRINT_AS.parts}`); };
// The part card's Connectors: the selected parts' connectors. With one part selected, clicking one opens its settings
// under it; with several, the settings under the list apply to all of them ("Mixed" where they differ).
let connOpen = ""; // connKey of the open row
const connKey = (c) => `${c.a}|${c.b}|${c.p}`;
function connCard() {
  const sel = new Set(selected());
  return { list: connState().list.filter((e) => sel.has(e.ia) || sel.has(e.ib)), multi: sel.size > 1 };
}
// Its name in part from's card: the other part's name, or both parts' names.
function connName(e, from = -1) {
  if (e.s) return seamName(e.s, from);
  const nm = (j) => (j > 0 ? S.parts[j].name : "a deleted part");
  return from === e.ia ? nm(e.ib) : from === e.ib ? nm(e.ia) : `${nm(e.ia)} and ${nm(e.ib)}`;
}
function refreshConnCard() {
  const { list, multi } = connCard(), box = $("connBox"), ed = $("connEd"), rows = $("connRows");
  box.appendChild(ed); box.hidden = !list.length; box.classList.toggle("multi", multi);
  if (!list.length) return;
  if (!list.some((e) => connKey(e.c) === connOpen)) connOpen = "";
  rows.replaceChildren();
  for (const e of list) {
    const open = !multi && connKey(e.c) === connOpen, row = document.createElement("div");
    row.className = `cRow${e.state === "ok" ? "" : " bad"}${open ? " open" : ""}`;
    setHTML(row, html`<span class="nm">${connName(e, multi ? -1 : S.active)}</span><span class="what">${e.c.peg ? "Plug" : "Dowel"} ${e.c.d} mm</span>`);
    if (!multi) row.onclick = () => { connOpen = open ? "" : connKey(e.c); refreshConnCard(); };
    if (e.s) { row.onmouseenter = () => { seamHover = e.s; updateConnGhosts(); }; row.onmouseleave = () => { if (seamHover === e.s) { seamHover = null; updateConnGhosts(); } }; }
    rows.appendChild(row);
    if (e.state !== "ok") setHTML(rows, html`<div class="cWhy">${e.why}</div>`, "beforeend");
    if (open) rows.appendChild(ed);
  }
  const T = connTargets();
  ed.hidden = !T.length;
  if (!T.length) return;
  const same = (f) => { const v = T.map(f); return v.every((x) => x === v[0]) ? v[0] : undefined; }, type = same((e) => (e.c.peg ? "plug" : "dowel"));
  for (const b of $("connType").children) b.classList.toggle("on", type === b.dataset.ct);
  $("connShape").value = same((e) => e.c.shape) ?? "mixed";
  const style = same((e) => e.c.style);
  for (const b of $("connStyle").children) b.classList.toggle("on", style === b.dataset.cs);
  $("connStyle").style.visibility = type === "dowel" ? "hidden" : "";
  for (const [id, f] of [["connD", (e) => e.c.d], ["connDepth", (e) => e.c.depth], ["connClr", (e) => e.c.clr]]) {
    const v = same(f); $(id).placeholder = v === undefined ? "Mixed" : "";
    if (document.activeElement !== $(id)) $(id).value = v ?? "";
  }
  const plugs = T.filter((e) => e.c.peg && e.s), on = $("connOn");
  $("connOnRow").hidden = !plugs.length;
  if (multi) setHTML(on, html`<button data-swap="1" title="Put each peg on the other part, and its hole in this one">Swap sides</button>`);
  else if (plugs.length) { const e = plugs[0]; setHTML(on, html`${[e.s.a, e.s.b].map((j) => html`<button data-on="${j}" class="${S.parts[j].uid === e.c.peg ? "on" : ""}" title="The peg sticks out of ${S.parts[j].name}">${S.parts[j].name}</button>`)}`); }
  $("connNote").textContent = multi ? `Changes apply to these ${plural(T.length, "connector")}.` : "";
}
// The connectors the card's settings act on: the open one, or with several parts selected every one listed.
function connTargets() { const { list, multi } = connCard(); return multi ? list : list.filter((e) => connKey(e.c) === connOpen); }
const connEdit = (fn, what) => { const T = connTargets(); if (T.length) editConns(T.map((e) => e.k), fn, T.length > 1 ? `${what} on ${T.length} connectors` : `${what}: ${connName(T[0])}`); };
for (const b of $("connType").children) b.onclick = () => {
  const t = b.dataset.ct, T = connTargets(); if (!T.length) return;
  if (!t) setConns(S.conns.filter((_, k) => !T.some((e) => e.k === k)), `Removed ${plural(T.length, "connector")}`);
  else connEdit((c, e) => { if (t === "dowel") c.peg = null; else if (!c.peg) c.peg = e.s ? connPegSide(c, e.s) : c.a; }, t === "plug" ? "Plug" : "Dowel");
};
$("connShape").onchange = () => connEdit((c) => { c.shape = $("connShape").value; }, "Shape");
for (const b of $("connStyle").children) b.onclick = () => connEdit((c) => { if (c.peg) c.style = b.dataset.cs; }, b.dataset.cs === "prism" ? "Prism" : "Frustum");
for (const [id, k, lo, hi, what] of [["connD", "d", 0.5, Infinity, "Size"], ["connDepth", "depth", 0.5, Infinity, "Depth"], ["connClr", "clr", 0, 2, "Clearance"]])
  $(id).onchange = () => { const v = +$(id).value; if ($(id).value !== "" && v >= lo) connEdit((c) => { c[k] = Math.min(hi, v); }, `${what} ${v} mm`); };
$("connOn").onclick = (ev) => {
  const b = ev.target.closest("button"); if (!b) return;
  if (b.dataset.swap) connEdit((c) => { if (c.peg) c.peg = c.peg === c.a ? c.b : c.a; }, "Swapped peg and hole");
  else connEdit((c) => { c.peg = S.parts[+b.dataset.on].uid; }, `Peg on ${S.parts[+b.dataset.on].name}`);
};
// Clicking a connector's ghost opens it in the part card.
function connPick(k) {
  const e = connState().list[k]; if (!e) return;
  connOpen = connKey(e.c); selectPart(e.pl?.plugOn > 0 ? e.pl.plugOn : e.ia);
}
// One part / Painted / Merged STL leave connectors out: said with the export.
const connLeftOut = () => { const n = connState().list.filter((e) => e.state === "ok").length; return n ? ` Your ${plural(n, "connector")} ${n > 1 ? "are" : "is"} left out: Print as Parts includes them.` : ""; };
$("repFlip").onclick = () => repEdit((r) => { if (r.joint) r.joint = null; else r.flip = !r.flip; }, "Flipped joint end");
$("repRoll").onclick = () => repEdit((r) => { r.roll = ((r.roll || 0) + 90) % 360; }, "Rolled 90°");
$("repPick").onclick = () => {
  const p = S.parts[S.active]; if (!p?.rep) return;
  if (p.rep.joint && !pickingJoint) { repEdit((r) => { r.joint = null; }, "Joint back to auto"); return; }
  pickingJoint = !pickingJoint; refreshUI(); status(pickingJoint ? "Click the replacement where it attaches" : "");
};
$("repKeep").onchange = () => repEdit((r) => { r.inPlace = $("repKeep").checked; }, $("repKeep").checked ? "Kept in place" : "Lined up on the joint");
$("repFit").onchange = () => repEdit((r) => { r.fit = $("repFit").checked; }, $("repFit").checked ? "Fit to old part" : "Original size");
$("repEmbed").onchange = () => repEdit((r) => { r.embed = Math.max(0, +$("repEmbed").value || 0); }, "Embed changed");

// ---------------------------------------------------------------- AI review
// Layer 2 on top of the geometric split: renders labeled views + per-part stats, asks a vision model
// (via the local server -> OpenRouter, key stays server-side) to name parts and flag segmentation problems.
const VIEWS = [
  { name: "front (camera at -Y)", d: [0, -1, 0.12] }, { name: "back (+Y)", d: [0, 1, 0.12] },
  { name: "left (-X)", d: [-1, 0, 0.12] }, { name: "right (+X)", d: [1, 0, 0.12] },
  { name: "top (+Z)", d: [0, -0.02, 1] }, { name: "front-left iso", d: [-0.8, -1, 0.7] },
];
let shotR = null;
const shotCam = new THREE.PerspectiveCamera(30, 1, 0.1, 10000);
function shoot(view, w, h, mode) {
  if (!shotR) { shotR = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); scene.add(shotCam); }
  shotR.setPixelRatio(1); shotR.setSize(w, h, false);
  const geo = mesh.geometry, box = new THREE.Box3().setFromBufferAttribute(geo.getAttribute("position"));
  for (const m of repMeshes.values()) if (m.visible) { m.updateMatrixWorld(); box.union(new THREE.Box3().setFromObject(m)); }
  const sp = box.getBoundingSphere(new THREE.Sphere()), d = new THREE.Vector3(...view.d).normalize();
  const dist = sp.radius / Math.sin((shotCam.fov / 2) * Math.PI / 180) * 1.02;
  shotCam.aspect = w / h; shotCam.near = dist / 100; shotCam.far = dist * 4;
  shotCam.up.set(0, 0, 1); if (Math.abs(d.z) > 0.95) shotCam.up.set(0, 1, 0);
  shotCam.position.copy(sp.center).addScaledVector(d, dist); shotCam.lookAt(sp.center); shotCam.updateProjectionMatrix();
  shotCam.add(key); // headlight follows the shot camera
  const bg = scene.background, sv = seedGroup.visible, bv = brushRing?.visible;
  seedGroup.visible = false; if (brushRing) brushRing.visible = false; if (plate) plate.visible = false;
  if (mode === "id") {
    scene.background = null; shotR.setClearColor(0x000000, 1); shotR.outputColorSpace = THREE.LinearSRGBColorSpace;
    const col = geo.getAttribute("color"), keep = col.array, ids = new Float32Array(keep.length);
    for (let f = 0; f < S.nF; f++) { const l = S.labels[f] + 1, r = (l & 255) / 255, g = (l >> 8) / 255; for (let k = 0; k < 9; k += 3) { ids[9*f+k] = r; ids[9*f+k+1] = g; } }
    const saved = keep.slice(); keep.set(ids); col.needsUpdate = true; mesh.material = idMat;
    const rmats = [];
    for (const m of [...repMeshes.values(), ...trimMeshes.values()]) { const l = m.userData.part + 1; rmats.push([m, m.material]); m.material = new THREE.MeshBasicMaterial({ color: new THREE.Color((l & 255) / 255, (l >> 8) / 255, 0), toneMapped: false, side: THREE.DoubleSide }); }
    if (fillMesh) fillMesh.visible = false;
    shotR.render(scene, shotCam);
    if (fillMesh) fillMesh.visible = true;
    for (const [m, mat] of rmats) { m.material.dispose(); m.material = mat; }
    keep.set(saved); col.needsUpdate = true; mesh.material = material;
  } else {
    shotR.outputColorSpace = THREE.SRGBColorSpace;
    shotR.render(scene, shotCam);
  }
  scene.background = bg; seedGroup.visible = sv; if (brushRing) brushRing.visible = bv; if (plate) plate.visible = true;
  camera.add(key);
  return shotR.domElement;
}
const idMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });

// Per part: visible pixel count and the most interior visible pixel (label anchor), via a chamfer
// distance transform over the ID image; anti-aliased edge pixels sit at distance ~1 and never win.
function idAnalyze(cv, nParts) {
  const w = cv.width, h = cv.height, c2 = document.createElement("canvas"); c2.width = w; c2.height = h;
  const cx = c2.getContext("2d"); cx.drawImage(cv, 0, 0);
  const px = cx.getImageData(0, 0, w, h).data, id = new Int32Array(w * h), D = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) id[i] = px[4*i] + px[4*i+1] * 256 - 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, v = id[i];
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || id[i-1] !== v || id[i+1] !== v || id[i-w] !== v || id[i+w] !== v;
    D[i] = edge ? 0 : 1e9;
  }
  for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; D[i] = Math.min(D[i], D[i-1] + 1, D[i-w] + 1, D[i-w-1] + 1.4, D[i-w+1] + 1.4); }
  for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; D[i] = Math.min(D[i], D[i+1] + 1, D[i+w] + 1, D[i+w+1] + 1.4, D[i+w-1] + 1.4); }
  const count = new Int32Array(nParts), best = Array.from({ length: nParts }, () => ({ d: -1, x: 0, y: 0 }));
  for (let i = 0; i < w * h; i++) {
    const v = id[i]; if (v < 0 || v >= nParts) continue;
    count[v]++;
    if (D[i] > best[v].d) best[v] = { d: D[i], x: i % w, y: (i / w) | 0 };
  }
  return { count, best };
}

function label(cx, x, y, text, size = 15) {
  cx.font = `600 ${size}px system-ui,Segoe UI,sans-serif`; cx.textAlign = "center"; cx.textBaseline = "middle";
  cx.lineWidth = 4; cx.strokeStyle = "#000"; cx.strokeText(text, x, y); cx.fillStyle = "#fff"; cx.fillText(text, x, y);
}

function captureForNaming(stats) {
  const nP = S.parts.length, vis = S.parts.map((p) => p.visible);
  gizmo.detach(); setTimeout(syncGizmo, 0);
  S.parts.forEach((p) => (p.visible = true)); updateVisibility(); updateColors(true);
  try {
    const T = 448, cols = 3, over = document.createElement("canvas"); over.width = T * cols; over.height = T * 2;
    const ox = over.getContext("2d"), perView = [];
    VIEWS.forEach((v, n) => {
      const a = idAnalyze(shoot(v, T, T, "id"), nP); perView.push(a);
      const x0 = (n % cols) * T, y0 = Math.floor(n / cols) * T;
      ox.drawImage(shoot(v, T, T, "color"), x0, y0);
      ox.strokeStyle = "#555"; ox.strokeRect(x0 + 0.5, y0 + 0.5, T - 1, T - 1);
      ox.font = "12px system-ui"; ox.fillStyle = "#ccc"; ox.textAlign = "left"; ox.textBaseline = "top"; ox.fillText(v.name, x0 + 6, y0 + 5);
      for (let i = 0; i < nP; i++) if (a.count[i] >= 40 && a.best[i].d >= 3) label(ox, x0 + a.best[i].x, y0 + a.best[i].y, `#${i}`);
    });
    // contact sheet: each part highlighted from the view that shows most of it
    const cnt = partCounts();
    const list = S.parts.map((_, i) => i).filter((i) => cnt[i] > 0 && (i > 0 || cnt[0] > 0)).sort((a, b) => cnt[b] - cnt[a]).slice(0, 16).sort((a, b) => a - b);
    const t = 256, sc = 4, sheet = document.createElement("canvas"); sheet.width = t * sc; sheet.height = t * Math.ceil(list.length / sc);
    const sx = sheet.getContext("2d"); sx.fillStyle = "#202329"; sx.fillRect(0, 0, sheet.width, sheet.height);
    const col = mesh.geometry.getAttribute("color"), keep = col.array.slice(), dim = new THREE.Color("#9097a0").convertSRGBToLinear();
    list.forEach((i, n) => {
      let bv = 0; for (let v = 1; v < VIEWS.length; v++) if (perView[v].count[i] > perView[bv].count[i]) bv = v;
      const c = new THREE.Color(S.parts[i].color).convertSRGBToLinear();
      for (let f = 0; f < S.nF; f++) { const u = S.labels[f] === i ? c : dim; for (let k = 0; k < 9; k += 3) { col.array[9*f+k] = u.r; col.array[9*f+k+1] = u.g; col.array[9*f+k+2] = u.b; } }
      col.needsUpdate = true;
      for (const m of repMeshes.values()) m.material.color.set(m.userData.part === i ? S.parts[i].color : "#9097a0");
      const x0 = (n % sc) * t, y0 = Math.floor(n / sc) * t;
      sx.drawImage(shoot(VIEWS[bv], t, t, "color"), x0, y0);
      sx.strokeStyle = "#555"; sx.strokeRect(x0 + 0.5, y0 + 0.5, t - 1, t - 1);
      sx.font = "600 13px system-ui"; sx.fillStyle = "#fff"; sx.textAlign = "left"; sx.textBaseline = "top";
      sx.fillText(`#${i}  ${S.parts[i].name}`.slice(0, 34), x0 + 6, y0 + 5);
      sx.font = "11px system-ui"; sx.fillStyle = "#aaa"; sx.fillText(VIEWS[bv].name, x0 + 6, y0 + t - 17);
    });
    col.array.set(keep); col.needsUpdate = true;
    updateColors();
    return {
      images: [over.toDataURL("image/jpeg", 0.85), sheet.toDataURL("image/jpeg", 0.85)],
      captions: ["Image 1: six views, every part in its own color, labeled #id at its most visible spot.",
                 "Image 2: one tile per part (#id + current name), that part in color, the rest dark gray."],
    };
  } finally {
    S.parts.forEach((p, i) => (p.visible = vis[i])); updateVisibility(); render();
  }
}

// Geometry facts the model can't see well: fragments (part made of several disconnected patches), cut loops, size.
function partStats() {
  const G = S.G, n = S.parts.length, cnt = partCounts(), area = new Float64Array(n);
  let tot = 0; for (let f = 0; f < S.nF; f++) { area[S.labels[f]] += G.area[f]; tot += G.area[f]; }
  const comp = new Int32Array(S.nF).fill(-1), frags = Array.from({ length: n }, () => []), stack = [];
  for (let s = 0; s < S.nF; s++) {
    if (comp[s] >= 0) continue;
    const L = S.labels[s]; let a = 0; comp[s] = s; stack.push(s);
    while (stack.length) {
      const f = stack.pop(); a += G.area[f];
      for (let k = G.adjS[f]; k < G.adjS[f + 1]; k++) { const g = G.adjN[k]; if (comp[g] < 0 && S.labels[g] === L) { comp[g] = s; stack.push(g); } }
    }
    frags[L].push({ face: s, area: a });
  }
  const gb = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute("position"));
  const gs = gb.getSize(new THREE.Vector3());
  const r = (v, d = 1) => +v.toFixed(d);
  const parts = S.parts.map((p, i) => {
    if (!cnt[i]) return null;
    const b = partWorldBox(i), fr = frags[i].sort((x, y) => y.area - x.area);
    return {
      id: i, name: p.name, color: p.color, faces: cnt[i], area_pct: r(100 * area[i] / tot, 2),
      bbox_mm: [r(b[3]-b[0]), r(b[4]-b[1]), r(b[5]-b[2])],
      center_frac: [0, 1, 2].map((k) => r(((b[k] + b[k+3]) / 2 - gb.min.getComponent(k)) / (gs.getComponent(k) || 1), 2)),
      fragments: fr.length, stray_area_pct_of_part: r(100 * fr.slice(1).reduce((s, x) => s + x.area, 0) / (area[i] || 1), 2),
      cut_loops: i ? partMesh(i)?.loops ?? 0 : undefined, transformed: !isIdXf(p.xf) || undefined,
      replaced_with: hasRep(p) ? p.rep.name : undefined,
      _frags: fr,
    };
  }).filter(Boolean);
  return {
    file: S.name, faces: S.nF, shells: G.shells, model_bbox_mm: [r(gs.x), r(gs.y), r(gs.z)],
    axes: "Z up; front faces -Y; center_frac is the part center as 0..1 of the model bbox (x right, y back, z up)",
    parts,
  };
}
const statsForLLM = (st) => ({ ...st, parts: st.parts.map(({ _frags, ...p }) => p) });

function localChecks(st) {
  const out = [], un = st.parts.find((p) => p.id === 0);
  if (un) out.push({ severity: un.area_pct > 5 ? "high" : "medium", parts: [0], problem: `${un.faces.toLocaleString()} faces still Unassigned (${un.area_pct}% of area)`,
    fix: "Seed them into a part and Segment, or Fill/Brush them" });
  for (const p of st.parts) {
    if (p.id === 0) continue;
    if (p.fragments > 1) out.push({ severity: p.stray_area_pct_of_part > 2 ? "high" : p.stray_area_pct_of_part > 0.2 ? "medium" : "low", parts: [p.id],
      problem: `#${p.id} ${p.name} is in ${p.fragments} disconnected pieces (${p.stray_area_pct_of_part}% of its area is stray)`,
      fix: "Smooth, or Brush/Fill the stray pieces into the neighbor; each piece becomes its own body in Part STLs" });
    if (p.area_pct < 0.2) out.push({ severity: "low", parts: [p.id], problem: `#${p.id} ${p.name} is a sliver (${p.area_pct}% of area, ${p.faces} faces)`,
      fix: "Merge it into its neighbor unless it is a real detail" });
  }
  for (const p of st.parts) { // a closed part that encloses negative volume prints as nothing or as a hole
    if (p.id === 0) continue;
    const v = partSoup(p.id);
    if (v?.length && core.soupVolume(v) < 0) out.push({ severity: "high", parts: [p.id], problem: `#${p.id} ${p.name} is inside out as a separate solid (a recess with more than one cut)`,
      fix: "Merge it into the part it is cut into, or Brush its rim so it has a single cut" });
  }
  for (const h of hits) if (S.parts[h[0]] && S.parts[h[1]]) out.push({ severity: "high", parts: h, problem: hitText(h),
    fix: "Move, rotate or stretch one of them (e.g. stretch the arms that hold it) until the warning clears" });
  return out;
}

let lastNaming = null;
// Where AI naming requests go: inside OrcaSlicer the plugin makes them (window.orca messages); in the browser the
// local server does (/api/llm/*), and there the page never holds the saved key. The hosted app has no server: it sends
// straight from the browser to the provider (llm-direct.js), with the key kept in this browser. Nothing is sent until a click.
const IN_ORCA = !!(window.orca && window.orca.postMessage);
let DIRECT = null; // llm-direct.js once we know there is no local server
const DIRECT_JS = "./llm-direct.js"; // a variable, so the plugin bundle leaves it out (never used inside OrcaSlicer)
async function llmServerOrDirect() {
  if (DIRECT) return DIRECT;
  try {
    const r = await fetch("/api/llm/status");
    if (r.ok && (r.headers.get("Content-Type") || "").includes("json")) return null;
  } catch {}
  DIRECT = (await import(DIRECT_JS)).directLLM();
  return DIRECT;
}
const LLM = { st: null, wait: new Map(), prog: new Map(), seq: 0, models: {}, job: null, warned: "" };
function llmAsk(msgs, key, ms = 30000) { // plugin round trip: resolves with the reply that carries `key`
  return new Promise((res, rej) => {
    LLM.wait.set(key, res); for (const m of msgs) window.orca.postMessage(m);
    setTimeout(() => { if (LLM.wait.delete(key)) rej(new Error("No reply from the plugin")); }, ms);
  });
}
function llmReply(m) { // called from the plugin bridge for llm_* messages
  if (m.cmd === "llm_progress") { LLM.prog.get(m.id)?.(m); return; }
  const key = m.cmd === "llm_result" ? m.id : m.cmd, f = LLM.wait.get(key);
  if (m.cmd === "llm_result") LLM.prog.delete(m.id);
  if (f) { LLM.wait.delete(key); f(m); }
}
async function llmApi(path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  return r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
}
const llmGetStatus = async () => IN_ORCA ? llmAsk([{ cmd: "llm_status" }], "llm_status") : (await llmServerOrDirect())?.status() ?? llmApi("/api/llm/status");
const llmSaveSettings = (settings) => IN_ORCA ? llmAsk([{ cmd: "llm_settings", settings }], "llm_status") : DIRECT ? DIRECT.saveSettings(settings) : llmApi("/api/llm/settings", settings);
// Connection test: reaches the provider, checks the key and the model (no model data sent). 60 s: OrcaSlicer may ask first.
const llmTest = () => (IN_ORCA ? llmAsk([{ cmd: "llm_test" }], "llm_test", 60000) : DIRECT ? DIRECT.test() : llmApi("/api/llm/test")).catch((e) => ({ ok: false, error: e.message, models: [] }));
const PAGE_LIMIT = 16 * 60000; // the plugin / server always answers within its own limit (15 min for a local model)
// One naming request. onProgress gets {stage, chars, reasoning, bytes}; signal (an AbortController's) cancels it.
async function llmSendName(body, onProgress, signal) {
  const cancelled = { ok: false, cancelled: true, error: "Cancelled" };
  if (DIRECT) return DIRECT.nameParts(body, onProgress, signal);
  if (!IN_ORCA) {
    let r;
    try { r = await fetch("/api/llm/name-parts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }); }
    catch (e) { if (signal.aborted) return cancelled; throw e; }
    if (!r.body || !(r.headers.get("Content-Type") || "").includes("ndjson")) return r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "", last = null;
    try {
      for (;;) {
        const { value, done } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
          const m = JSON.parse(line); if (m.progress) onProgress({ ...m, stage: m.progress }); else last = m;
        }
      }
    } catch (e) { if (signal.aborted) return cancelled; throw e; }
    return last || { ok: false, error: "The local server closed the connection without an answer" };
  }
  const t = JSON.stringify(body), id = `n${Date.now().toString(36)}-${++LLM.seq}`, n = Math.max(1, Math.ceil(t.length / (512 * 1024)));
  const parts = Array.from({ length: n }, (_, i) => ({ cmd: "llm_name", id, part: i, of: n, data: t.slice(i * 512 * 1024, (i + 1) * 512 * 1024) }));
  LLM.prog.set(id, onProgress);
  signal.addEventListener("abort", () => {
    window.orca.postMessage({ cmd: "llm_cancel", id });
    LLM.prog.delete(id); const f = LLM.wait.get(id); if (f) { LLM.wait.delete(id); f(cancelled); }
  });
  try { return await llmAsk(parts, id, PAGE_LIMIT); }
  catch (e) { LLM.prog.delete(id); window.orca.postMessage({ cmd: "llm_cancel", id }); throw e; }
}
const llmWho = (j) => j.provider === "custom" ? (j.base_url || "").replace(/^https?:\/\//, "") : j.label;
function llmShow(j) {
  LLM.st = j;
  setHTML($("aiState"), html`${j.configured ? html`${llmWho(j)} · <b style="color:var(--fg)">${j.model || "the loaded model"}</b>` : "No AI model connected yet."}`);
  $("aiState").title = j.configured ? `${j.label}${j.has_key ? ` · key ${j.source === "saved" ? "saved" : `from ${j.key_note || j.source}`}` : ""}` : "";
  $("aiChange").textContent = j.configured ? "Change" : "Connect";
  $("aiBtn").disabled = !j.configured;
  llmFillModels(j.provider);
  return j;
}
const MODEL_HINTS = {
  openrouter: ["deepseek/deepseek-v4.1-flash", "google/gemini-2.5-flash", "google/gemini-2.5-pro", "anthropic/claude-opus-5-5", "openai/gpt-5-mini"],
  openai: ["gpt-5-mini", "gpt-5", "gpt-4.1-mini"],
  anthropic: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
  custom: [],
};
const KEY_HELP = { openrouter: "Get a key at openrouter.ai/keys", openai: "Get a key at platform.openai.com/api-keys",
  anthropic: "Get a key at console.anthropic.com", custom: "LM Studio, Ollama and other OpenAI-compatible servers. Key optional." };
function llmFillModels(pid) {
  const list = [...new Set([...(MODEL_HINTS[pid] || []), ...(LLM.models[pid] || [])])];
  setHTML($("aiModels"), html`${list.map((m) => html`<option value="${m}">`)}`);
}
function llmFillSettings(pid) {
  const j = LLM.st, p = j.providers.find((x) => x.id === pid) || j.providers[0], cur = pid === j.provider;
  setHTML($("aiProv"), html`${j.providers.map((x) => html`<option value="${x.id}">${x.label}</option>`)}`); $("aiProv").value = p.id;
  $("aiUrlRow").hidden = p.id !== "custom";
  $("aiUrl").value = cur && p.id === "custom" ? j.base_url : p.base_url;
  $("aiKey").value = "";
  const hasKey = cur && j.has_key;
  $("aiKey").placeholder = hasKey ? (j.source === "saved" ? "saved (type to replace)" : `set by ${j.key_note || j.source}`) : p.needs_key ? "paste your API key" : "optional";
  $("aiKeyNote").textContent = (KEY_HELP[p.id] || "") + (j.in_browser && p.needs_key ? ". The key is saved in this browser only and sent only to this provider." : "");
  $("aiModel").value = cur ? j.model : p.model;
  $("aiModel").placeholder = p.id === "custom" ? "blank: the model loaded in the server" : "model id";
  $("aiForget").hidden = !(hasKey && j.source === "saved");
  llmFillModels(p.id); llmConnNote("");
}
function llmConnNote(text, kind = "") { $("aiConn").hidden = !text; $("aiConn").textContent = text; $("aiConn").className = `small ${kind}`; }
function llmSettings(on) {
  if (on && !LLM.st) return;
  $("aiSet").hidden = !on; $("aiMain").hidden = on;
  if (on) { llmFillSettings(LLM.st.provider); $("aiSetCancel").hidden = !LLM.st.configured; LLM.warned = ""; (LLM.st.needs_key && !LLM.st.has_key ? $("aiKey") : $("aiModel")).focus(); }
}
async function llmStatus() {
  if (!IN_ORCA && location.protocol === "file:") { $("aiState").textContent = "AI naming needs the local server: uv run mesh-splitter"; $("aiBtn").disabled = true; $("aiChange").hidden = true; return { configured: false }; }
  try { return llmShow(await llmGetStatus()); }
  catch { $("aiState").textContent = IN_ORCA ? "The plugin is not answering. Reopen the Mesh Splitter tab." : "The local server is not running."; return { configured: false }; }
}
// Connect: save the settings, then test them. Closes on success; a warning (e.g. unknown model) closes on the second click.
async function llmSave(extra = {}) {
  const pid = $("aiProv").value, patch = { provider: pid, model: $("aiModel").value.trim(), ...extra };
  if (pid === "custom") patch.base_url = $("aiUrl").value.trim();
  if ($("aiKey").value.trim()) patch.api_key = $("aiKey").value.trim();
  const sig = JSON.stringify([patch.provider, patch.model, patch.base_url]);
  const j = await llmSaveSettings(patch).catch((e) => ({ ok: false, error: e.message }));
  if (j.ok === false) { llmConnNote(j.error, "bad"); return; }
  $("aiKey").value = ""; llmShow(j); llmFillSettings(j.provider); $("aiSetCancel").hidden = !j.configured;
  if (extra.clear_key) { llmConnNote("Key deleted.", ""); return; }
  if (!j.configured) { llmConnNote(`Paste your ${j.label} API key, then click Connect.`, "bad"); $("aiKey").focus(); return; }
  if (LLM.warned === sig) { llmSettings(false); return; }
  llmConnNote(`Checking ${llmWho(j)}…${IN_ORCA ? " Click Yes if OrcaSlicer asks to allow the connection." : ""}`);
  $("aiSave").disabled = true;
  const t = await llmTest(); $("aiSave").disabled = false;
  if (t.models?.length) { LLM.models[j.provider] = t.models; llmFillModels(j.provider); }
  if (!t.ok) { llmConnNote(t.error || "Could not connect.", "bad"); return; }
  if (t.warning) { LLM.warned = sig; llmConnNote(`${t.warning} Click Connect again to use it anyway.`, "warn"); return; }
  llmConnNote(`Connected to ${llmWho(j)}.`, "ok"); status(`AI naming uses ${llmWho(j)} · ${j.model || "the loaded model"}`);
  setTimeout(() => { if (!$("aiSet").hidden && $("aiConn").classList.contains("ok")) llmSettings(false); }, 700);
}
$("aiChange").onclick = () => llmSettings(true);
$("aiSetCancel").onclick = () => llmSettings(false);
$("aiProv").onchange = () => { llmFillSettings($("aiProv").value); $("aiSetCancel").hidden = !LLM.st.configured; };
$("aiSave").onclick = () => llmSave();
$("aiForget").onclick = () => llmSave({ clear_key: true });
for (const id of ["aiKey", "aiUrl", "aiModel"]) $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") llmSave(); });

function renderNaming(R) {
  const o = $("aiOut"), nP = S.parts.length; o.replaceChildren();
  const ai = R.ai, add = (h) => setHTML(o, h, "beforeend");
  if (R.error) add(html`<div class="iss high">${R.error}${R.raw ? html`<div class="fix">${R.raw.slice(0, 300)}</div>` : ""}</div>`);
  if (ai?.object || ai?.summary) add(html`<div class="small" style="margin-top:4px"><b style="color:var(--fg)">${ai.object || ""}</b> ${ai.summary || ""}</div>`);
  const names = (ai?.parts || []).filter((p) => Number.isInteger(p.id) && p.id > 0 && p.id < nP && p.name);
  if (names.length) {
    add(html`<div class="sec">Names</div>`);
    const box = document.createElement("div"); o.appendChild(box);
    for (const p of names) {
      const cur = S.parts[p.id], row = document.createElement("label"); row.className = "nm";
      const conf = typeof p.confidence === "number" ? ` (${Math.round(p.confidence * 100)}%)` : "";
      row.title = `Now: ${cur.name}${conf}`;
      setHTML(row, html`<input type="checkbox" ${p.name !== cur.name && (p.confidence ?? 1) >= 0.4 ? "checked" : ""}><span><span class="sw" style="background:${cur.color}"></span> #${p.id}</span><input type="text" value="${p.name}">`);
      row.dataset.id = p.id; box.appendChild(row);
    }
    const b = document.createElement("button"); setHTML(b, html`${icon("check")}Apply names`); b.style.marginTop = "4px";
    b.onclick = () => {
      const rows = [...box.querySelectorAll(".nm")].filter((r) => r.querySelector("input[type=checkbox]").checked);
      if (!rows.length) return;
      pushUndo();
      for (const r of rows) { const v = r.querySelector("input[type=text]").value.trim(); if (v) S.parts[+r.dataset.id].name = v; }
      afterEdit(`Renamed ${rows.length} part(s)`);
    };
    o.appendChild(b);
  }
  const issues = [...(R.checks || []).map((x) => ({ ...x, src: "check" })), ...(ai?.issues || []).map((x) => ({ ...x, src: "AI" }))];
  if (issues.length || R.checks) add(html`<div class="sec">Issues</div>`);
  if (!issues.length && R.checks && !R.pending) add(html`<div class="small">None found.</div>`);
  for (const x of issues) {
    const ids = (x.parts || []).filter((i) => Number.isInteger(i) && i >= 0 && i < nP);
    const d = document.createElement("div"); d.className = `iss ${["high", "medium", "low"].includes(x.severity) ? x.severity : "low"}`;
    setHTML(d, html`${x.problem} <span class="small">· ${x.src}</span>${x.fix ? html`<div class="fix">${x.fix}</div>` : ""}`);
    d.title = ids.length ? "Click: make the first part active and show only these parts (eye button shows all again)" : "";
    d.onclick = () => { if (!ids.length) return; S.active = ids[0]; S.parts.forEach((p, i) => (p.visible = ids.includes(i))); afterEdit(`Showing ${ids.map((i) => "#" + i).join(", ")}`); };
    o.appendChild(d);
  }
  if (R.images) {
    const urls = R.images.map((u) => { const b = atob(u.split(",")[1]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return URL.createObjectURL(new Blob([a], { type: "image/jpeg" })); });
    add(html`<div class="small" style="margin-top:6px">Sent: <a href="${urls[0]}" target="_blank" style="color:var(--acc)">views</a> · <a href="${urls[1]}" target="_blank" style="color:var(--acc)">part sheet</a>${R.usage ? ` · ${R.usage.prompt_tokens ?? "?"}+${R.usage.completion_tokens ?? "?"} tokens` : ""}</div>`);
  }
}

function runChecks() {
  if (!S.G) return;
  const st = partStats(), checks = localChecks(st); renderNaming({ checks });
  const o = $("aiOut"); o.style.animation = "none"; void o.offsetWidth; o.style.animation = "msFade .3s ease-out"; // shows a re-run with the same result
  o.scrollIntoView({ block: "nearest" });
  status(checks.length ? `Check parts: ${checks.length} issue${checks.length > 1 ? "s" : ""} found` : "Check parts: no issues found");
}
const mmss = (ms) => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
function aiProgress(job) { // the progress box: what is happening now, for how long, and Cancel
  const st = LLM.st || {}, who = llmWho(st), m = job.m || {}, secs = (Date.now() - job.since) / 1000;
  const text = {
    upload: "Handing the pictures to the plugin…",
    permission: "Asking OrcaSlicer to allow the connection…",
    sending: `Sending ${m.bytes ? `${(m.bytes / 1048576).toFixed(1)} MB ` : ""}to ${who}…`,
    waiting: "Waiting for the model to start answering…",
    thinking: "The model is thinking…",
    writing: "Receiving part names…",
  }[job.stage] || "Working…";
  const detail = job.stage === "permission" ? "Click Yes if OrcaSlicer asks."
    : job.stage === "thinking" ? `${(m.reasoning || 0).toLocaleString()} characters of reasoning so far.`
    : job.stage === "writing" ? `${(m.chars || 0).toLocaleString()} characters received.`
    : job.stage === "waiting" && secs > 20 ? `Connected. ${st.provider === "custom" ? "A local model can take a few minutes to read the pictures." : "Larger models can take a minute or two."}`
    : "";
  $("aiStage").textContent = text; $("aiDetail").textContent = detail; $("aiTime").textContent = mmss(Date.now() - job.t0);
}
async function runNaming() {
  if (!S.G || LLM.job) return;
  if (LLM.st && !LLM.st.configured) { showAi(true); llmSettings(true); return; }
  const model = LLM.st?.model || "", ac = new AbortController();
  const job = LLM.job = { t0: Date.now(), since: Date.now(), stage: "upload", ac };
  $("aiBtn").disabled = true; $("aiProg").hidden = false; $("aiStage").textContent = "Rendering views…"; $("aiDetail").textContent = ""; $("aiTime").textContent = "";
  await new Promise((r) => setTimeout(r, 30));
  let st, cap;
  try { st = partStats(); cap = captureForNaming(st); }
  catch (e) { console.error(e); LLM.job = null; $("aiProg").hidden = true; $("aiBtn").disabled = false; renderNaming({ error: e.message }); return; }
  const checks = localChecks(st);
  renderNaming({ checks, images: cap.images });
  const tick = setInterval(() => aiProgress(job), 500); aiProgress(job);
  const onProgress = (m) => { if (m.stage !== job.stage) job.since = Date.now(); job.stage = m.stage; job.m = m; aiProgress(job); };
  try {
    const j = await llmSendName({ model, images: cap.images, captions: cap.captions, stats: statsForLLM(st), hint: $("aiNote").value }, onProgress, ac.signal);
    lastNaming = j;
    if (j.cancelled) { renderNaming({ checks, images: cap.images }); status("AI naming cancelled"); }
    else if (!j.ok) { renderNaming({ checks, error: j.error, raw: j.raw, images: cap.images }); status("AI naming failed"); }
    else { renderNaming({ checks, ai: j.result, images: cap.images, usage: j.usage }); status(`Named by ${j.model} in ${mmss(Date.now() - job.t0)}`); }
  } catch (e) {
    renderNaming({ checks, error: IN_ORCA ? `No answer from the plugin (${e.message}). Reopen the Mesh Splitter tab and try again.` : DIRECT ? e.message : `The local server stopped answering: ${e.message}`, images: cap.images });
  } finally { clearInterval(tick); LLM.job = null; $("aiProg").hidden = true; $("aiBtn").disabled = !LLM.st?.configured; }
}
$("aiStop").onclick = () => LLM.job?.ac.abort();
$("aiBtn").onclick = runNaming;
$("aiChk").onclick = () => { if (S.G) { showAi(true, false); runChecks(); } }; // local checks need no AI model

// ---------------------------------------------------------------- export
// note: a warning to show once the file is saved
function download(name, data, type = "application/octet-stream", note = "") {
  if (ORCA.on) return ORCA.save(name, data, null, note);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  if (note) alert(note);
}
function exportPainted3MF() {
  if (!S.G) return;
  download(`${S.name}_painted.3mf`, buildPainted3MF(true), "model/3mf");
  const ch = changedParts();
  const cnt = partCounts(), fils = [...new Set(S.parts.filter((_, i) => cnt[i] > 0).map((p) => p.filament))].sort((a, b) => a - b);
  status(`Painted 3MF written. Uses filament slot(s) ${fils.join(", ")}; the slicer project needs at least ${Math.max(...fils)} filaments.` +
    (ch.size ? " Rebuilt from moved/replaced parts (overlaps fuse in the slicer); original 3MF settings not carried over." :
      S.source.type === "3mf" && S.tri !== S.mesh0[1] ? " Mesh rewritten for the smoothed boundaries; original 3MF settings not carried over." : "") + connLeftOut());
}
// One mesh, each triangle painted with its part's filament. reuse: keep the source 3MF (and its settings) when the
// mesh is untouched; Send to Orca passes false, since it writes the mesh into the project itself.
function buildPainted3MF(reuse) {
  const ch = changedParts();
  let fil = (f) => S.parts[S.labels[f]].filament, src = S;
  if (ch.size) { // moved/replaced parts: rebuild one mesh from the merged shells
    const m = mergedSoup(), w = weld(m.v, Uint32Array.from({ length: m.v.length / 3 }, (_, i) => i));
    // welding can collapse a sliver to a line (two corners on one point): drop those, or slicers report open edges
    const keep = [], tri = [];
    for (let f = 0; f < w.tri.length / 3; f++) {
      const a = w.tri[3*f], b = w.tri[3*f+1], c = w.tri[3*f+2];
      if (a !== b && b !== c && a !== c) { keep.push(m.fil[f]); tri.push(a, b, c); }
    }
    src = { pos: w.pos, tri: Uint32Array.from(tri), nV: w.pos.length / 3, nF: tri.length / 3 }; fil = (f) => keep[f];
  }
  // smoothed boundaries split faces: no 1:1 map to the file, so the source 3MF is only reused when untouched
  const keepSrc = reuse && S.source.type === "3mf" && !ch.size && S.tri === S.mesh0[1];
  return core.painted3MF(S.name, src, fil, keepSrc ? S.source : null);
}
// One part: the whole edited model as one closed mesh on one filament (moved/replaced parts overlap and fuse).
const buildOne3MF = () => core.parts3MF(S.name, [{ name: S.name, filament: 1, soup: mergedSoup().v }]).out;
function exportOne3MF() {
  if (!S.G) return;
  download(`${S.name}.3mf`, buildOne3MF(), "model/3mf");
  status(`3MF written: the model as one part.${connLeftOut()}`);
}

// ---------------------------------------------------------------- Print as: one part / painted / separate parts
// How the result prints, chosen up front: it decides what the main Export / Send to Orca writes, and One part
// hides the filament slots (part colors then only tell parts apart).
const PRINT_AS = { one: "One part", paint: "Painted", parts: "Separate parts" };
function setPrintAs(mode, save = true) {
  if (!PRINT_AS[mode]) mode = "one";
  S.printAs = mode;
  document.body.classList.toggle("oneFil", mode === "one");
  for (const b of $("printAs").children) b.classList.toggle("on", b.dataset.mode === mode);
  if (S.G) refreshUI();
  $("colorMode").title = `Filament colors (C): ${{ one: "the whole model in its one filament's color", paint: "each part in the color it's painted with", parts: "each part in its filament slot's color" }[mode]}`;
  updateColors();
  if (save) try { localStorage.setItem(`meshsplit:printAs:${S.name}`, mode); } catch {}
}
// Start from how the model prints now: OrcaSlicer's object (painted, several parts) or the opened 3MF.
function initialPrintAs() {
  try { const m = localStorage.getItem(`meshsplit:printAs:${S.name}`); if (PRINT_AS[m]) return m; } catch {}
  const o = S.source?.orca, src = S.source || {};
  if (o?.painted || src.painted) return "paint";
  if ((o?.parts || 0) > 1 || (src.meshes?.length || 0) > 1) return "parts";
  return "one";
}
for (const b of $("printAs").children) b.onclick = () => { setPrintAs(b.dataset.mode); status(`Print as: ${PRINT_AS[b.dataset.mode]}`); };
const exportMain = () => (platesOn() ? exportPlates3MF : { one: exportOne3MF, paint: exportPainted3MF, parts: exportParts3MF }[S.printAs || "one"])();
// ---------------------------------------------------------------- Split to fit, Cut, plates
// The bed every piece must fit: an X1 / P1 (256 mm, the default) or the size typed in the Split to fit bar.
let bedW = 256; try { bedW = Math.min(1000, Math.max(50, +localStorage.getItem("meshsplit:bed") || 256)); } catch {}
const theBed = () => (bedW === 256 ? core.X1_BED : { ...core.X1_BED, w: bedW, d: bedW, exclude: [] });
// The bed a part must fit, with room kept for the prime tower its filaments bring when it prints as separate parts.
function fitBed() {
  const cnt = partCounts(), fils = new Set(S.parts.filter((p, i) => i > 0 && cnt[i] > 0).map((p) => p.filament));
  if (cnt[0]) fils.add(S.parts.length > 1 ? 0 : 1); // unassigned faces print as one more part, in a filament of its own
  return core.towerBed(theBed(), S.printAs === "one" ? 1 : fils.size);
}
// Part i's transform as a function (x, y, z) -> [x, y, z], or null.
function xfFn(i) {
  const M = i > 0 ? xfMatrix(S.parts[i]) : null; if (!M) return null;
  const t = new V3(); return (x, y, z) => t.set(x, y, z).applyMatrix4(M).toArray();
}
let fitCache = { key: "" };
// big: parts that fit the bed no way; whole: whether the model, put together, fits it.
function fitState() {
  if (!S.G) return { big: [], whole: true };
  const key = `${S.nF}|${fullHash()}|${bedW}|${S.printAs}|${S.parts.map((p) => JSON.stringify(p.xf || 0) + hasRep(p) + p.filament).join()}`;
  if (fitCache.key !== key) {
    const cnt = partCounts(), bed = fitBed();
    const big = S.parts.map((_, i) => i).filter((i) => i > 0 && partThere(i, cnt) && !hasRep(S.parts[i]) && !core.partFits(S, i, bed, xfFn(i)));
    const whole = !big.length && core.partFits({ pos: S.pos, tri: S.tri, nV: S.nV, nF: S.nF, labels: new Int32Array(S.nF) }, 0, theBed());
    fitCache = { key, big, whole };
  }
  return fitCache;
}
// Pieces print on plates when the model prints as separate parts and, put together, doesn't fit the bed.
// Pieces print apart (Parts). A model that printed as One part keeps its one filament on every piece.
function printApart() {
  if (S.printAs === "parts") return;
  if (S.printAs === "one") { const f = S.source?.orca?.filaments?.[0] || 1; for (const p of S.parts.slice(1)) p.filament = f; }
  setPrintAs("parts");
}
const platesOn = () => !!S.G && S.printAs === "parts" && !fitState().whole;
let fitHidden = ""; // the model whose Split to fit bar was closed

// Split to fit: every face goes to a part (unassigned faces become one), parts print separately, each part that fits
// the bed no way is cut where it's narrowest, and every seam without a connector gets the ones its geometry calls for.
function splitFit() {
  if (!S.G) return;
  const before = snapshot(), bed = fitBed(), cnt = partCounts();
  if (cnt[0]) {
    const k = S.parts.length; S.parts.push(newPart({ name: S.parts.length > 1 ? "Rest" : S.name }));
    for (let f = 0; f < S.nF; f++) if (S.labels[f] === 0) S.labels[f] = k;
  }
  const n0 = S.parts.length, r = core.splitToFit(S, bed, { matrix: xfFn });
  if (r.cuts.length) setMesh(S.pos, S.tri, S.G);
  const st = connState(), has = new Set(st.list.map((e) => e.s));
  let added = 0;
  const fresh = [];
  for (const s of seams()) if (!has.has(s) && !connGate(s)) fresh.push(...connNew(s));
  const w = withoutClashes([...S.conns, ...fresh], fresh); S.conns = w.list; added = fresh.length - w.dropped;
  if (!r.cuts.length && S.parts.length === before.parts.length && !added && S.printAs === "parts") { status("Split to fit: nothing left to cut"); setView("plates"); return; }
  pushUndo(before);
  printApart();
  afterEdit();
  const P = packed();
  const msg = `Split to fit: ${plural(P.pieces.length, "piece")} on ${plural(P.plates.length, "plate")}` +
    (S.parts.length > n0 ? `, ${plural(S.parts.length - n0, "cut")}` : "") + (added ? `, ${plural(added, "connector")}` : "") +
    (r.left.length ? `. ${r.left.map((i) => S.parts[i].name).join(", ")} still ${r.left.length > 1 ? "don't" : "doesn't"} fit: cut ${r.left.length > 1 ? "them" : "it"} with the Cut tool` : "");
  status(msg); toast(msg, !r.left.length);
  setView("plates");
}
$("fitGo").onclick = () => later(splitFit);
$("fitClose").onclick = () => { fitHidden = S.name; syncPlatesUI(); };
$("bedSize").onchange = () => {
  const v = Math.round(+$("bedSize").value);
  bedW = v >= 50 && v <= 1000 ? v : 256; $("bedSize").value = bedW;
  try { localStorage.setItem("meshsplit:bed", String(bedW)); } catch {}
  syncPlatesUI();
};

// Cut tool: a plane across the selected part, along X, Y or Z; Cut splits the part there and adds the seam's connectors.
let cutAx = 2, cutT = null, cutFor = "";
const cutPlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffa000, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }));
cutPlane.renderOrder = 5; cutPlane.visible = false; scene.add(cutPlane);
const cutOpen = () => gzOn && gzMode === "cut" && !$("cutPanel").hidden;
function syncCut() {
  const i = S.active, on = cutOpen() && i > 0 && !!S.parts[i];
  $("cutHint").hidden = on; $("cutRows").hidden = !on; $("cutGo").disabled = !on;
  cutPlane.visible = on;
  if (!on) { render(); return; }
  const b = partWorldBox(i), lo = b[cutAx], hi = b[cutAx + 3], key = `${i}|${cutAx}|${lo}|${hi}`;
  if (cutFor !== key || cutT === null || cutT <= lo || cutT >= hi) { cutT = +((lo + hi) / 2).toFixed(1); cutFor = key; }
  for (const x of $("cutAxis").children) x.classList.toggle("on", +x.dataset.v === cutAx);
  $("cutPos").value = String(Math.round(((cutT - lo) / (hi - lo || 1)) * 1000)); $("cutAt").value = cutT;
  const u = (cutAx + 1) % 3, v = (cutAx + 2) % 3, pad = 1.15;
  cutPlane.scale.set((b[u+3] - b[u]) * pad + 4, (b[v+3] - b[v]) * pad + 4, 1);
  const c = [0, 1, 2].map((k) => (b[k] + b[k+3]) / 2); c[cutAx] = cutT; cutPlane.position.set(...c);
  // the plane's own X, Y run along u, v
  cutPlane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...[u, v, cutAx].map((k) => new V3(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0))));
  render();
}
for (const x of $("cutAxis").children) x.onclick = () => { cutAx = +x.dataset.v; cutT = null; syncCut(); };
$("cutPos").oninput = () => { const b = partWorldBox(S.active); cutT = +(b[cutAx] + (+$("cutPos").value / 1000) * (b[cutAx + 3] - b[cutAx])).toFixed(1); syncCut(); };
$("cutAt").onchange = () => { cutT = +$("cutAt").value; syncCut(); };
$("cutGo").onclick = () => later(() => cutPart(S.active, cutAx, cutT));
$("cutDone").onclick = () => setGizmo("off");
// The cut plane for part i across world axis ax at t, in the part's own coordinates: { n, d }.
function cutPlaneOf(i, ax, t) {
  const n = new V3(ax === 0 ? 1 : 0, ax === 1 ? 1 : 0, ax === 2 ? 1 : 0); let d = t;
  const M = xfMatrix(S.parts[i]);
  if (M) { // n·(A p + b) = t
    const e = M.elements, b = new V3(e[12], e[13], e[14]), nl = n.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(M).transpose());
    d = (t - n.dot(b)) / nl.length(); n.copy(nl.normalize());
  }
  return { n: n.toArray(), d };
}
// Cut part i across world axis ax at t (mm). Its pieces are "<name> 1" and "<name> 2", and the new seam gets connectors.
function cutPart(i, ax, t) {
  if (!S.G || i <= 0 || !S.parts[i]) return;
  const pl = cutPlaneOf(i, ax, t);
  const before = snapshot(), name = S.parts[i].name;
  const k = core.checkedCut(S, i, pl);
  if (k === -1) { status(`The plane misses ${name}. Move it across the part.`); return; }
  if (k === -3) { status(`A piece would be thinner than ${core.MIN_CUT} mm. Move the plane further into ${name}.`); return; }
  if (k < 0) { status(`This cut can't leave both pieces of ${name} solid here. It runs where a seam or an earlier cut meets it. Move it, or cut across another axis.`); return; }
  setMesh(S.pos, S.tri, S.G);
  S.parts[i].name = `${name} 1`; S.parts[k].name = `${name} 2`;
  // The new seam gets connectors. So does each seam with a part the cut part had connectors with that now has none
  // (the cut broke them, or left them all on the other piece).
  const ui = uidOf(i), st = connState(), redo = new Set(), add = [];
  for (const c of S.conns) if (c.a === ui || c.b === ui) redo.add(c.a === ui ? c.b : c.a);
  S.conns = S.conns.filter((c, j) => {
    return (c.a !== ui && c.b !== ui) || st.list[j]?.state === "ok";
  });
  const other = (s) => (s.a === i || s.a === k ? s.b : s.a);
  const lost = new Set();
  for (const s of seams()) {
    if (!(s.a === i || s.b === i || s.a === k || s.b === k)) continue;
    const o = other(s);
    if (connGate(s)) { if (redo.has(uidOf(o)) && core.isSolidPiece(S, i)) lost.add(S.parts[o].name); continue; }
    if (o === i || o === k || (redo.has(uidOf(o)) && st.bySeam.get(s)?.state !== "ok")) add.push(...connNew(s));
  }
  const w = withoutClashes([...S.conns, ...add], add); S.conns = w.list; const nAdd = add.length - w.dropped;
  pushUndo(before);
  printApart();
  S.active = k;
  const gone = lost.size ? ` The cut runs across its seam with ${[...lost].join(" and ")}, so that seam has no connector now.` : "";
  afterEdit(`Cut ${name} in two${nAdd ? `, with ${plural(nAdd, "connector")}` : ", with no room for a connector"}.${gone} Undo (Ctrl+Z) to move the cut`);
}

// Pieces as they print on plates: each part closed (with its connectors), plus the separate dowels.
function buildPieces() {
  const cnt = partCounts(), out = [];
  connOn = true;
  try {
    const built = new Set();
    S.parts.forEach((p, i) => {
      if (i === 0 || !partThere(i, cnt)) return;
      const v = partSoup(i); if (!v || !v.length) return;
      out.push({ name: p.name, filament: p.filament, color: p.color, soup: v }); built.add(i);
    });
    for (const d of connExtras(built)) out.push({ ...d, color: S.parts.find((q) => q.filament === d.filament)?.color || "#d9d9d9" });
  } finally { connOn = false; }
  return out;
}
let packCache = { key: "" };
// The pieces packed on plates: { pieces, plates: [[{ k, R, t }]], left: [piece indexes that fit no plate] }.
function packed() {
  const key = `${S.nF}|${fullHash()}|${bedW}|${JSON.stringify(S.conns)}|${S.parts.map((p) => JSON.stringify(p.xf || 0) + p.filament + p.name + hasRep(p)).join()}`;
  if (packCache.key !== key) {
    const pieces = buildPieces(), r = core.packPlates(pieces.map((p) => ({ v: p.soup, filament: p.filament })), theBed());
    packCache = { key, pieces, ...r };
  }
  return packCache;
}

// Model / Plates: the plates view shows the pieces laid out the way they print. Display only (camera layer 1).
let platesView = false, platesGroup = null, viewCam = null;
function setView(v) {
  const on = v === "plates" && platesOn();
  if (on && !platesView) { viewCam = { p: camera.position.clone(), t: controls.target.clone() }; if (gzOn) setGizmo("off"); }
  const fresh = on && !platesView;
  platesView = on;
  for (const b of $("viewSw").querySelectorAll("button")) b.classList.toggle("on", (b.dataset.v === "plates") === on);
  document.body.classList.toggle("platesView", on);
  drawPlates(fresh);
  if (!on && viewCam) { camera.position.copy(viewCam.p); controls.target.copy(viewCam.t); viewCam = null; controls.update(); render(); }
}
for (const b of $("viewSw").querySelectorAll("button")) b.onclick = () => later(() => setView(b.dataset.v));
let platesKey = "";
function drawPlates(fresh = false) {
  const key = platesView ? packed().key : "";
  if (key && key === platesKey && platesGroup && !fresh) return;
  if (platesGroup) { scene.remove(platesGroup); platesGroup.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); platesGroup = null; }
  platesKey = key;
  scene.traverse((o) => { if (o.isLight) o.layers.enable(1); });
  camera.layers.set(platesView ? 1 : 0);
  if (!platesView) { render(); return; }
  const P = packed(), bed = theBed(), n = P.plates.length, g = new THREE.Group(), box = [Infinity, Infinity, 0, -Infinity, -Infinity, 40];
  let top = 0;
  P.plates.forEach((pl, k) => {
    const [ox, oy] = core.plateOrigin(k, n, bed);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(bed.w, bed.d), new THREE.MeshStandardMaterial({ color: 0x3E3E45, roughness: 0.95, metalness: 0 }));
    base.position.set(ox + bed.w / 2, oy + bed.d / 2, -0.3);
    const grid = new THREE.GridHelper(bed.w, Math.round(bed.w / 10), 0x6A6A73, 0x55555E);
    grid.rotation.x = Math.PI / 2; grid.position.set(ox + bed.w / 2, oy + bed.d / 2, -0.2);
    g.add(base, grid);
    for (const [a, b, c, d] of bed.exclude || []) {
      const ex = new THREE.Mesh(new THREE.PlaneGeometry(c - a, d - b), new THREE.MeshBasicMaterial({ color: 0x2A2A2F }));
      ex.position.set(ox + (a + c) / 2, oy + (b + d) / 2, -0.1); g.add(ex);
    }
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 64;
    const x = cv.getContext("2d"); x.fillStyle = "#C8C8CC"; x.font = "600 40px system-ui, sans-serif"; x.textBaseline = "middle"; x.fillText(`Plate ${k + 1}`, 4, 34);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(bed.w * 0.5, bed.w * 0.0625), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    lbl.position.set(ox + bed.w * 0.25, oy - bed.w * 0.045, 0); g.add(lbl);
    for (const o of pl) {
      const pc = P.pieces[o.k], v = core.placeSoup(o.v, o.R, [o.t[0] + ox, o.t[1] + oy, o.t[2]]);
      for (let q = 2; q < v.length; q += 3) top = Math.max(top, v[q]);
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(v, 3)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: byFilament ? filColor(pc.filament) : pc.color, roughness: 0.7, metalness: 0, flatShading: true }));
      g.add(m);
    }
    box[0] = Math.min(box[0], ox); box[1] = Math.min(box[1], oy - bed.w * 0.08); box[3] = Math.max(box[3], ox + bed.w); box[4] = Math.max(box[4], oy + bed.d);
  });
  g.traverse((o) => o.layers.set(1));
  platesGroup = g; scene.add(g);
  if (fresh || !platesKey) { // from the front, looking down on the plates
    // the plates and the tallest piece standing on them, in a wide or a narrow view
    const c = new V3((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, top / 2), d = Math.hypot(box[3] - box[0], box[4] - box[1], top);
    const vf = (camera.fov * Math.PI) / 360, hf = Math.atan(Math.tan(vf) * camera.aspect);
    const dist = 0.8 * (d / 2) / Math.sin(Math.min(vf, hf));
    controls.target.copy(c); camera.position.copy(c).add(new V3(0, -0.5, 0.866).multiplyScalar(dist));
    camera.near = d / 1000; camera.far = d * 20; camera.updateProjectionMatrix(); controls.update(); render();
  }
  if (P.crowded.length) status(`${P.crowded.map((k) => P.pieces[k].name).join(", ")} fit${P.crowded.length > 1 ? "" : "s"} the bed but not beside the prime tower that ${P.tower} filaments need: give the parts fewer filaments`);
  else if (P.left.length) status(`${P.left.map((k) => P.pieces[k].name).join(", ")} fit${P.left.length > 1 ? "" : "s"} no plate: cut ${P.left.length > 1 ? "them" : "it"} with the Cut tool`);
}
// The Split to fit bar, the Model / Plates switch and the export button's label, after every change.
function syncPlatesUI() {
  const F = fitState(), need = !!S.G && (F.big.length > 0 || (!F.whole && S.printAs !== "parts"));
  $("fitBar").hidden = !need || fitHidden === S.name;
  if (need) {
    const b = theBed();
    $("fitText").textContent = F.big.length ? `${F.big.length > 1 || S.parts.length > 2 ? `${plural(F.big.length, "part")} ${F.big.length > 1 ? "are" : "is"}` : `${S.name} is`} too big for the bed` : `${S.name} is too big for the bed`;
    $("bedSize").value = b.w;
  }
  const on = platesOn();
  $("viewSw").hidden = !on;
  if (on) { const P = packed(); $("platesInfo").textContent = `${plural(P.pieces.length, "piece")} · ${plural(P.plates.length, "plate")}${P.left.length ? ` · ${P.left.length} too big` : ""}`; }
  if (platesView && !on) setView("model"); else if (platesView) drawPlates();
  if (!ORCA.on && S.G) $("expMain").lastChild.textContent = on ? "Export plates 3MF" : { one: "Export 3MF", paint: "Export painted 3MF", parts: "Export parts 3MF" }[S.printAs || "one"];
  syncCut();
}

// The downloaded plates 3MF carries OrcaSlicer's own X1C / PLA settings (orca-x1c.js), one filament per slot used, in
// the parts' colors, so OrcaSlicer and Bambu Studio open it as a project and keep every plate and position.
async function platesSettings(top, colors) {
  const m = await import("./orca-x1c.js");
  return core.withFilaments(m.default, m.FILAMENT_KEYS, top, colors);
}
// pieces on their plates, in bed coordinates: [{ name, filament, soup, plate }]
function platePieces() {
  const P = packed(), list = [];
  P.plates.forEach((pl, k) => pl.forEach((o) => { const pc = P.pieces[o.k]; list.push({ name: pc.name, filament: pc.filament, soup: core.placeSoup(o.v, o.R, o.t), plate: k }); }));
  return { list, left: P.left.map((k) => P.pieces[k].name), plates: P.plates.length };
}
// send: for Send to Orca, which puts the pieces into the open project (its own settings, its plates)
async function buildPlates3MF(send = false) {
  const { list, left } = platePieces();
  // never leave a piece out: the file (or the project, which loses the original) would be missing it
  if (left.length) throw new Error(`${left.join(", ")} ${left.length > 1 ? "don't" : "doesn't"} fit the bed any way. Cut ${left.length > 1 ? "them" : "it"} with the Cut tool (scissors), then try again.`);
  const colors = {}; for (const p of S.parts.slice(1)) colors[p.filament] ??= p.color;
  const settings = send ? null : await platesSettings(Math.max(1, ...list.map((p) => p.filament)), colors);
  return { ...core.plates3MF(S.name, list, { bed: theBed(), settings, local: send }), pieces: list.length, left, colors };
}
async function exportPlates3MF() {
  if (!S.G) return;
  try {
    const r = await buildPlates3MF();
    download(`${S.name}_plates.3mf`, r.out, "model/3mf");
    if (!ORCA.on) status(`Plates 3MF written: ${plural(r.pieces, "piece")} on ${plural(r.plates, "plate")}. Open it in OrcaSlicer with File > Open.`);
  } catch (e) { console.error(e); status(e.message); toast(e.message); }
}


// One closed mesh per part: the part's faces plus a fan cap over each open boundary loop.
const partMesh = (pi) => meshOf((l) => l === pi);
const meshOf = (inSet) => core.meshOf(S, inSet);

const hasRep = (p) => !!(p.rep && REPS.has(p.rep.id));
const changedParts = () => new Set(S.parts.map((_, i) => i).filter((i) => i > 0 && (hasRep(S.parts[i]) || !isIdXf(S.parts[i].xf))));
function xformSoup(v, M) {
  const out = Float32Array.from(v), t = new THREE.Vector3();
  for (let o = 0; o < out.length; o += 3) { t.fromArray(out, o).applyMatrix4(M); t.toArray(out, o); }
  if (M.determinant() < 0) for (let o = 0; o < out.length; o += 9) for (let k = 0; k < 3; k++) [out[o+3+k], out[o+6+k]] = [out[o+6+k], out[o+3+k]];
  return out;
}
// Final closed geometry of one part: its replacement, or its faces + caps, with the Transform applied.
function partSoup(i, raw = false, nbTris = null) {
  const p = S.parts[i];
  if (!raw && trimOn(i)) { const t = trimResult(i); if (t) return t.pos; }
  if (hasRep(p)) { const M = repMatrix(i); return M ? xformSoup(REPS.get(p.rep.id).pos, M) : null; }
  const so = solidSoup(i, connOn && !raw, xfMatrix(p)); if (so) return so;
  const m = partMesh(i); if (!m) return null;
  const M = xfMatrix(p), faces = Float32Array.from(m.verts.slice(0, m.nFaceVerts)), ctx = fillCtx();
  const body = M ? healSoup(i, faces, xformSoup(faces, M)) : Float32Array.from(faces);
  // caps start exactly on the part's own (float32) boundary positions, so the closed solid has no slivers
  ctx.fixL = i; ctx.fix = new Map(); ctx.fixV = body; let o = 0;
  if (connOn && !raw) ctx.conn = connAt(i); // connectors at its cuts (files whose parts print apart)
  for (let f = 0; f < S.nF; f++) if (S.labels[f] === i) { for (let c = 0; c < 3; c++, o += 3) ctx.fix.set(S.tri[3*f+c], o); }
  const nt = nbTris ? [] : null, caps = capTris(loopPlans(m.loopList, ctx), ctx, nt), out = new Float32Array(body.length + caps.length);
  if (nt) for (const [a, e, l] of nt) nbTris.push([a + body.length / 9, e + body.length / 9, l]);
  out.set(body); out.set(caps, body.length); return out;
}
// Piece i made by plane cuts (core.solidPiece), in original coordinates: its family's whole solid, with the connectors
// in the family's other cuts, clipped by its planes, with the connectors in its cut faces (conn). null when i isn't
// one, so partSoup caps its own loops.
let solidMemo = { key: "", cache: new Map(), base: new Map() };
function solidCache() {
  const key = `${S.nF}|${fullHash()}|${S.parts.map((p) => JSON.stringify(p.solid || 0)).join(",")}`;
  if (solidMemo.key !== key) solidMemo = { key, cache: new Map(), base: new Map() };
  return solidMemo.cache;
}
function famMembers(fam) { const m = new Set(); S.parts.forEach((p, j) => { if (j > 0 && p.solid?.fam === fam) m.add(j); }); return m; }
function famLoops(fam) { // loopKeys of the family's own boundary loops, where it meets other parts
  solidCache(); const k = `loops:${fam}`;
  if (!solidMemo.base.has(k)) { const mem = famMembers(fam), m = core.meshOf(S, (l) => mem.has(l)); solidMemo.base.set(k, new Set((m?.loopList || []).map(core.loopKey))); }
  return solidMemo.base.get(k);
}
function solidSoup(i, conn, M = null) {
  if (famOf(i) === null) return null;
  const fam = S.parts[i].solid.fam, cache = solidCache(), bk = `${fam}|${conn ? connKeyOf() : ""}`;
  if (!solidMemo.base.has(bk)) {
    const mem = famMembers(fam), m = core.meshOf(S, (l) => mem.has(l)); if (!m) return null;
    const ctx = fillCtx(), mat = ctx.mat, wpos = ctx.wpos;
    ctx.mat = (l) => (mem.has(l) ? null : mat(l)); // the family in its own place
    ctx.wpos = (l, v, out = new THREE.Vector3()) => (mem.has(l) ? out.set(S.pos[3*v], S.pos[3*v+1], S.pos[3*v+2]) : wpos(l, v, out));
    if (conn) { ctx.conn = new Map(); ctx.anyOwn = true; for (const j of mem) for (const [k, g] of connAt(j)) if (!k.startsWith("plane:")) ctx.conn.set(k, g); }
    const faces = Float32Array.from(m.verts.slice(0, m.nFaceVerts)), caps = capTris(loopPlans(m.loopList, ctx), ctx), v = new Float32Array(faces.length + caps.length);
    v.set(faces); v.set(caps, faces.length); solidMemo.base.set(bk, v);
  }
  // a moved piece is clipped in place, by its moved cuts, so a scaled piece's connector holes keep their true size
  const base = M ? xformSoup(solidMemo.base.get(bk), M) : solidMemo.base.get(bk), Nm = M && new THREE.Matrix3().getNormalMatrix(M);
  const hs = S.parts[i].solid.hs.map(({ n, d, s }) => {
    if (!M) return { n, d, s };
    const m = new V3(...n).applyMatrix3(Nm).normalize();
    return { n: m.toArray(), d: m.dot(new V3(...n).multiplyScalar(d).applyMatrix4(M)), s };
  });
  const tubes = new Map();
  if (conn) for (const [k, g] of connAt(i)) {
    if (!k.startsWith("plane:")) continue;
    const t = []; for (const c of g.values()) for (const { pl, sp } of c.list) {
      const F = M ? connWorld(pl, i) : pl.F, ring = (r, z) => connPoly(sp.shape, r).map(([x, y]) => new V3(x, y, z).applyMatrix4(F).toArray());
      t.push({ I: ring(sp.r0, 0), E: ring(sp.r1, sp.z1), c: new V3(0, 0, sp.z1).applyMatrix4(F).toArray() });
    }
    tubes.set(+k.split(":")[1], t);
  }
  // holes that run off the cut face or into each other can't be cut, and a closed piece without them beats an open one
  return core.solidPiece(S, i, cache, { base, hs, tubes }) || (tubes.size ? core.solidPiece(S, i, cache, { base, hs }) : null);
}
const connKeyOf = () => JSON.stringify(S.conns || []);
// Whole model as one triangle soup + filament per triangle. Unchanged parts keep their faces with the holes left by
// moved/replaced parts capped; each moved/replaced part is its own closed shell overlapping the rest (slicers union them).
function mergedSoup() {
  const ch = changedParts(), parts = [], fil = [];
  const rest = meshOf((l) => !ch.has(l));
  if (rest) {
    parts.push(rest.verts.slice(0, rest.nFaceVerts));
    rest.triLab.forEach((l) => fil.push(S.parts[l].filament));
    // holes left by moved/replaced parts: a Fill patch is the part's own surface (its filament); a cap hidden under
    // the moved part or its sleeve takes that part's filament
    const ctx = fillCtx();
    for (const pl of loopPlans(rest.loopList, ctx)) {
      // (an Anchor's "under" cap: the anchored part's sweep covers it with the rest's own surface, so it keeps that color)
      const t = planTris(pl, ctx), f = S.parts[pl.kind === "patch" || pl.kind === "under" || pl.nb < 0 ? pl.own : pl.nb]?.filament ?? 1;
      parts.push(Float32Array.from(t)); for (let o = 0; o < t.length; o += 9) fil.push(f);
    }
  }
  for (const i of ch) {
    const nt = [], v = partSoup(i, false, nt); if (!v) continue;
    parts.push(v); const f0 = fil.length; for (let o = 0; o < v.length; o += 9) fil.push(S.parts[i].filament);
    for (const [a, e, l] of nt) for (let t = a; t < e; t++) fil[f0 + t] = S.parts[l]?.filament ?? fil[f0 + t]; // Anchor cap on the neighbor
  }
  const n = parts.reduce((a, v) => a + v.length, 0), v = new Float32Array(n); let o = 0;
  for (const a of parts) { v.set(a, o); o += a.length; }
  return { v, fil };
}

// One object whose parts are the split parts (closed, transforms applied), each with its filament slot.
function buildParts3MF() {
  const cnt = partCounts(), soups = [];
  connOn = true;
  try {
    const built = new Set();
    S.parts.forEach((p, i) => {
      if (!partThere(i, cnt)) return;
      const v = partSoup(i); if (!v || !v.length) return;
      soups.push({ name: p.name, filament: p.filament, soup: v }); built.add(i);
    });
    soups.push(...connExtras(built));
  } finally { connOn = false; }
  return core.parts3MF(S.name, soups);
}
function exportParts3MF() {
  if (!S.G) return;
  const { out, parts } = buildParts3MF();
  const fils = [...new Set(parts.map((p) => p.filament))].sort((a, b) => a - b), top = fils[fils.length - 1];
  // Importing a file doesn't add filaments to the project (Send to Orca does): say so with the saved message
  const note = orcaFil?.length && top > orcaFil.length ? `Its parts use filament slots up to ${top}, and this project has ${orcaFil.length} filaments. ` +
    "Importing the file doesn't add filaments: add them in OrcaSlicer, change the parts' F numbers, or use Send to Orca, which adds them." : "";
  download(`${S.name}_parts.3mf`, out, "model/3mf", note);
  if (!ORCA.on) status(`Multi-part 3MF written: ${parts.length} part(s), filament slot(s) ${fils.join(", ")}.`);
}

function exportSTLs() {
  if (!S.G) return;
  const files = {}, cnt = partCounts(), names = new Set();
  const put = (name, v) => { let nm = `${safe(S.name)}_${safe(name)}`; while (names.has(nm)) nm += "_"; names.add(nm); files[`${nm}.stl`] = stlBinary(v); };
  connOn = true;
  try {
    const built = new Set();
    S.parts.forEach((p, i) => {
      if (!partThere(i, cnt)) return;
      const v = partSoup(i); if (v) { put(p.name, v); built.add(i); }
    });
    for (const d of connExtras(built)) put(d.name, d.soup);
  } finally { connOn = false; }
  download(`${S.name}_parts.zip`, zipSync(files, { level: 6 }), "application/zip");
  status(`${Object.keys(files).length} STL(s) zipped; cut openings capped${S.parts.some(hasRep) ? ", replacements included" : ""}.`);
}
function exportMergedSTL() {
  if (!S.G) return;
  const m = mergedSoup();
  download(`${S.name}_merged.stl`, stlBinary(m.v), "model/stl");
  status(`Merged STL written (${(m.v.length / 9).toLocaleString()} triangles); moved/replaced parts overlap the rest and fuse in the slicer.${connLeftOut()}`);
}

const sessCache = {};
function encodeSession() {
  const reps = {};
  for (const p of S.parts) if (hasRep(p) && !reps[p.rep.id]) { const R = REPS.get(p.rep.id); reps[p.rep.id] = { name: R.name, pos: R.pos }; }
  return core.encodeSession(S, reps, sessCache);
}
function applySession(txt) {
  const d = core.decodeSession(txt, S.mesh0[1].length / 3, S.coarse);
  S.labels = d.labels; S.parts = d.parts; S.conns = d.conns; S.active = 0;
  if (d.mesh) setMesh(d.mesh.pos, d.mesh.tri);
  else if (S.tri !== S.mesh0[1]) setMesh(...S.mesh0);
  for (const r of d.reps) if (!REPS.has(r.id)) addRep(r.name, r.pos, r.id);
  if (PRINT_AS[d.printAs] && d.printAs !== S.printAs) setPrintAs(d.printAs); // a session saved before 0.3.22 keeps the current one
}
function saveSession() { if (S.G) download(`${S.name}.split.json`, encodeSession(), "application/json"); }
function loadSession(txt) {
  const before = snapshot();
  try { applySession(txt); } catch (e) { alert(e.message); return; }
  pushUndo(before);
  afterEdit("Session loaded");
}
const autosaveKey = () => `meshsplit:${S.name}:${S.mesh0[1].length / 3}`;
// Each session also keeps which split its file opened with (S.loadedSplit, or "whole" for a file that opened as one
// part). A file that opens already split gets that session back only while it still has that split. OrcaSlicer may
// have changed the object's parts since, and a session on the same mesh opened whole must not replace them.
function autosave() {
  try {
    localStorage.setItem(autosaveKey(), encodeSession());
    localStorage.setItem(`${autosaveKey()}:from`, S.loadedSplit || "whole");
  } catch {}
}
function restoreAutosave(split = null) {
  let txt = null;
  try {
    txt = localStorage.getItem(autosaveKey()) || (S.coarse && localStorage.getItem(`meshsplit:${S.name}:${S.coarse.faces}`));
    const from = localStorage.getItem(`${autosaveKey()}:from`);
    if (split && from !== null && from !== split) txt = null; // a session saved before 0.3.22 has no :from and comes back, as in 0.3.21
  } catch {}
  if (!txt) return false;
  try { applySession(txt); afterEdit(`Restored your last session on ${S.name}. Auto split (A) starts over.`); return true; } catch (e) { console.warn("autosave ignored:", e.message); return false; }
}
$("exp3mf").onclick = () => { closeMenus(); later(exportPainted3MF); };
$("expParts").onclick = () => { closeMenus(); later(exportParts3MF); };
$("expMain").onclick = () => { closeMenus(); later(exportMain); };
$("expStl").onclick = () => { closeMenus(); later(exportSTLs); };
$("expMerged").onclick = () => { closeMenus(); later(exportMergedSTL); };
$("saveSess").onclick = () => { closeMenus(); saveSession(); };
$("loadSess").onclick = () => { closeMenus(); S.G ? $("sessIn").click() : alert("Open the mesh first."); };
$("sessIn").onchange = async () => { const f = $("sessIn").files[0]; if (f) loadSession(await f.text()); $("sessIn").value = ""; };

// ---------------------------------------------------------------- boot
document.querySelectorAll("[data-icon]").forEach((b) => setHTML(b, icon(b.dataset.icon), "afterbegin"));
document.querySelectorAll("[data-icon-span]").forEach((b) => setHTML(b, icon(b.dataset.iconSpan)));
new ResizeObserver(resize).observe(view);
setTool("orbit"); syncSliders(); resize(); llmStatus(); renderRecent(); $("colorMode").classList.toggle("on", byFilament);
const qp = new URLSearchParams(location.search).get("file");
if (qp) {
  busy(true);
  fetch("/" + qp.replace(/^\/+/, "")).then((r) => { if (!r.ok) throw new Error(`${qp}: HTTP ${r.status}`); return r.arrayBuffer(); })
    .then((buf) => openBuf(qp.split("/").pop(), buf)).catch((e) => alert(e.message)).finally(() => busy(false));
}

// ---------------------------------------------------------------- OrcaSlicer plugin bridge
// Inside OrcaSlicer the host injects window.orca (postMessage/onMessage). The plugin sends plate meshes
// in base64 chunks and writes files the page exports. Send to Orca hands the split to OrcaSlicer itself
// (plugin/handoff.py): added as a new object, or replacing the object it came from, its plate, or filling that
// plate with copies (plugin/project3mf.py). Outside OrcaSlicer none of this runs.
const ORCA = { on: !!(window.orca && window.orca.postMessage), objects: [], rx: null, req: 0, saves: new Map(), seq: 0,
  nonce: Math.random().toString(36).slice(2, 8) }; // ids stay unique across page reloads (the plugin outlives the page)
const CHUNK = 512 * 1024; // base64 chars per message
function orcaSend(msg) { window.orca.postMessage(msg); }
function u8ToB64(b) { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
// send: { mode, source, colors } asks the plugin to put the 3MF into the open project and hand that to OrcaSlicer
// (see ORCA.send) instead of only saving it.
ORCA.save = (name, data, send = null, note = "") => {
  const b = typeof data === "string" ? new TextEncoder().encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
  const t = u8ToB64(b), id = `${ORCA.nonce}-${++ORCA.seq}`, n = Math.max(1, Math.ceil(t.length / CHUNK));
  return new Promise((res, rej) => {
    ORCA.saves.set(id, { res, rej, name });
    for (let i = 0; i < n; i++) orcaSend({ cmd: "save", id, name, part: i, of: n, data: t.slice(i * CHUNK, (i + 1) * CHUNK), ...(send || {}) });
    status(send ? "Sending to OrcaSlicer…" : `Saving ${name}…`);
  }).then((m) => {
    if (m.cancelled) { status("Save canceled"); return null; }
    // after Send to Orca, OrcaSlicer opens the project with new object ids: the plugin says where the model is now
    if (send && m.source && S.source?.orca) { S.source.orca = { ...S.source.orca, ...m.source, id: null }; ORCA.cur = { ...S.source.orca }; }
    if (m.note) { status(m.note); toast(m.note, !m.warn); return m.path; }
    const base = String(m.path).split(/[\\/]/).pop(), where = m.folder || String(m.path).slice(0, -base.length - 1);
    const msg = `Saved ${base} to ${where}${m.warn || ""}.` + (/\.3mf$/i.test(base) ? " Import it in OrcaSlicer with Ctrl+I." : "");
    status(msg); toast(note ? `${msg} ${note}` : msg, !note);
    return m.path;
  }).catch((e) => { status(`Save failed: ${e.message}`); alert(`Save failed: ${e.message}`); });
};
// Send to Orca: the plugin adds the split to a copy of the project, next to the original when it came from the plate,
// and OrcaSlicer opens that copy as the project. (The plugin can also replace the original or its plate, but
// OrcaSlicer asks "Open as project / Import geometry only" either way, so the page only offers the add.)
ORCA.send = (mode = "add") => {
  if (!S.G) return;
  const src = S.source?.orca;
  // Print as decides the file: One part (the plugin puts it on the original object's filament), Painted (one part,
  // painted with the parts' filaments) or Parts (each part on its filament slot). The last two can use slots the
  // project doesn't have yet: the plugin adds them, in the parts' colors.
  const as = S.printAs || "one", source = src ? { id: src.id, index: src.index, name: src.name } : null;
  if (platesOn()) { // the pieces on plates: the original (too big for the bed) makes way for them
    ORCA.sentAt = Date.now();
    return buildPlates3MF(true).then((r) => ORCA.save(`${S.name}_plates.3mf`, r.out, { mode: "plates", colors: r.colors, single: false, source }))
      .then((path) => { if (path && S.source?.orca) S.source.orca = null; return path; }) // the plate now has its pieces, not the model
      .catch((e) => { console.error(e); status(e.message); toast(e.message); });
  }
  ORCA.sentAt = Date.now(); // the project this opens in OrcaSlicer is ours: don't offer to load it (orcaNewProject)
  const out = as === "parts" ? buildParts3MF().out : as === "paint" ? buildPainted3MF(false) : buildOne3MF();
  const colors = {}; // filament slot -> the part's color
  if (as !== "one") for (const p of S.parts.slice(1)) colors[p.filament] ??= p.color;
  const left = as === "parts" ? "" : connLeftOut();
  return ORCA.save(`${S.name}_parts.3mf`, out, { mode, colors, single: as !== "parts", source })
    .then((path) => { if (path && left) status(`${$("status").textContent}${left}`); return path; });
};
function orcaRenderObjects() {
  for (const box of [$("orcaMenu"), $("dropOrca")]) {
    box.replaceChildren();
    if (box === $("dropOrca") && ORCA.objects.length) setHTML(box, html`<div class="small" style="margin:8px 0 4px">From the plate:</div>`, "beforeend");
    for (const o of ORCA.objects) {
      const b = document.createElement("button"); b.title = o.name;
      setHTML(b, html`${icon("open")}<span style="overflow:hidden;text-overflow:ellipsis;max-width:320px">${o.name}</span><span class="meta">${o.faces.toLocaleString()} faces${o.parts > 1 ? html` · ${o.parts} parts` : ""}${o.ignored ? html` · ${o.ignored} modifier(s) ignored` : ""}</span>`);
      b.onclick = () => { closeMenus(); orcaLoad(o); };
      box.appendChild(b);
    }
    if (!ORCA.objects.length) setHTML(box, html`<div class="small" style="padding:6px 8px">No objects on the plate.</div>`, "beforeend");
  }
}
let rxTimer = 0;
function orcaLoad(o, auto = false) { // auto: opened by itself, so the home screen shows it first (Start with this model)
  ORCA.cur = o; ORCA.auto = auto; ORCA.rx = null; const req = `${ORCA.nonce}-m${++ORCA.req}`; ORCA.want = req;
  orcaSend({ cmd: "mesh", id: o.id, index: o.index, req }); busy(true); status(`Loading ${o.name} from the plate…`);
  clearTimeout(rxTimer);
  rxTimer = setTimeout(() => { if (ORCA.want === req) { ORCA.want = null; ORCA.rx = null; busy(false); alert(`${o.name} did not arrive from OrcaSlicer. Try again.`); } }, 60000);
}
let plateTimer = 0;
function orcaPlateChanged(m) {
  clearTimeout(plateTimer);
  plateTimer = setTimeout(() => orcaSend({ cmd: "objects" }), 300);
  if (/^(NewProject|ProjectOpened|ProjectClosed)$/.test(m.event || "")) ORCA.projEvent = true;
  const c = ORCA.cur, hit = c && ((m.id && m.id === String(c.id)) || (m.index >= 0 && m.index === c.index));
  if (HOME.mode === "plate" && hit && /Changed|Transformed/.test(m.event || "")) ORCA.homeStale = true; // homePlateSync reloads it
  else if (S.G && hit && /Changed|Deleted|Transformed/.test(m.event || ""))
    status(`${S.name} changed on the plate since you opened it. Reopen it from the file menu to pick up the change.`);
}
// A new project in OrcaSlicer (opened or started, or every object on the plate swapped) while a model from the old
// plate is open here: offer to load the new one, or load it without asking once the user opts in. The split of the
// old model stays in the autosave, so opening that model again picks it up.
const NEWPROJ_KEY = "meshsplit:autoLoadNewProject";
// "ask" (default), "load" (load the new model without asking) or "keep" (keep the current model, never ask)
function newProjMode() { try { const v = localStorage.getItem(NEWPROJ_KEY); return v === "load" || v === "keep" ? v : "ask"; } catch { return "ask"; } }
function setNewProjMode(v) { try { localStorage.setItem(NEWPROJ_KEY, v); } catch {} $("newProjMode").value = v; }
function orcaNewProject(prev, objs) {
  const src = S.G && S.source?.orca, ids = new Set(objs.map((o) => o.id));
  if (ORCA.projEvent || (src && !ids.has(src.id) && !prev.some((o) => ids.has(o.id)))) ORCA.newProj = true;
  ORCA.projEvent = false;
  if (!ORCA.newProj) return;
  if (!objs.length) { $("newProj").hidden = true; return; } // an empty project: wait for its first model
  ORCA.newProj = false;
  if (!src || ids.has(src.id)) return; // nothing from the plate open here, or it's still on the plate
  const own = ORCA.sentAt && Date.now() - ORCA.sentAt < 600000; ORCA.sentAt = 0;
  if (own) return; // the project our own Send to Orca opened
  const mode = newProjMode();
  if (mode === "keep") return;
  if (mode === "load" && objs.length === 1) {
    const old = S.name; $("newProj").hidden = true; orcaLoad(objs[0]);
    toast(`Loaded ${objs[0].name} from the new OrcaSlicer project. Your split of ${old} is saved: open it again to continue it.`, true);
    return;
  }
  $("newProjText").textContent = `Load ${objs.length === 1 ? "its model" : "one of its models"} here? Your split of ${S.name} is saved: open it again to continue it.`;
  const list = $("newProjList"); list.replaceChildren();
  for (const o of objs) {
    const b = document.createElement("button"); b.className = "pri"; b.title = o.name;
    b.textContent = `Load ${o.name}`;
    b.onclick = () => { if ($("newProjRemember").checked) setNewProjMode("load"); $("newProj").hidden = true; orcaLoad(o); };
    list.appendChild(b);
  }
  $("newProjRemember").checked = false;
  $("newProjRemember").parentElement.hidden = mode === "load"; // already set to load: several models, so the user picks one
  $("newProj").hidden = false;
}
$("newProjKeep").onclick = () => { if ($("newProjRemember").checked) setNewProjMode("keep"); $("newProj").hidden = true; };
$("newProjMode").onchange = () => setNewProjMode($("newProjMode").value);
function orcaMesh(m) { // chunks of the requested transfer, in any order
  if (!m.req || m.req !== ORCA.want) return; // a stale or superseded transfer
  if (!ORCA.rx || ORCA.rx.req !== m.req) ORCA.rx = { req: m.req, name: m.name, nV: m.nV, nF: m.nF, groups: m.groups, parts: new Array(m.of), got: 0 };
  const R = ORCA.rx;
  if (R.parts[m.part] == null) { R.parts[m.part] = m.data; R.got++; }
  if (R.got < m.of) return;
  ORCA.rx = null; ORCA.want = null; clearTimeout(rxTimer);
  try {
    const bin = atob(R.parts.join("")), b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    const pos = new Float32Array(b.buffer, 0, R.nV * 3), tri = new Uint32Array(b.buffer, R.nV * 12, R.nF * 3);
    loadRaw(R.name, { pos: Float32Array.from(pos), tri: Uint32Array.from(tri), groups: R.groups, source: { type: "orca", orca: { ...ORCA.cur } } });
    status(`Loaded ${R.name} from the plate${S.parts.length > 2 ? ` with its ${S.parts.length - 1} parts` : ""}`);
    if (ORCA.auto) homePlate(R.name);
  } catch (e) { console.error(e); alert(e.message); }
  finally { busy(false); }
}
// Messages show in the page (the toast), not as a browser pop-up: the same in the browser and in OrcaSlicer, whose
// plugin webviews don't document alert().
// In-page message instead of the browser's alert(); ok: a result to read, not an error (no red stripe).
function toast(t, ok = false) { const d = $("toast"); d.textContent = String(t); d.classList.toggle("ok", ok); d.hidden = false; clearTimeout(d._t); d._t = setTimeout(() => (d.hidden = true), 8000); }
window.alert = (t) => toast(t);
$("toast").onclick = () => ($("toast").hidden = true);
if (ORCA.on) {
  document.body.classList.add("inOrca");
  document.querySelectorAll("#fileMenu .meta").forEach((e) => e.remove()); // Ctrl+O is OrcaSlicer's Open project
  document.querySelectorAll(".orcaOnly").forEach((e) => (e.hidden = false));
  $("fileBtnLbl").textContent = "From plate";
  $("expMain").lastChild.textContent = "Send to Orca";
  $("expMain").title = "Add the split to the plate, next to the original. OrcaSlicer asks how to open it: pick Open as project";
  $("expMain").onclick = () => { closeMenus(); later(() => ORCA.send()); };
  $("expParts").title = "Save a multi-part 3MF (each part keeps its filament slot), to import in OrcaSlicer with Ctrl+I";
  // Welcome screen: say where it runs, point at the web app instead of the plugin, and copy links
  // (the plugin page has no browser to open them in, and following one would replace the app).
  $("whereLocal").textContent = "in Orca";
  Object.assign($("linkOther"), { href: "https://splitmesh.carrigg.dev/", textContent: "Web app" });
  for (const a of document.querySelectorAll("#welcomeFoot a")) a.onclick = (e) => {
    e.preventDefault();
    const t = document.createElement("textarea"); t.value = a.href; document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {} t.remove();
    alert(ok ? `Link copied: ${a.href}. Paste it in your browser.` : `Open this in your browser: ${a.href}`);
  };
  window.orca.onMessage((m) => {
    if (!m || typeof m !== "object") return;
    if (m.cmd === "objects") {
      const prev = ORCA.objects; ORCA.objects = m.objects || []; orcaRenderObjects();
      if (HOME.mode) homePlateSync(prev, m.auto); else orcaNewProject(prev, ORCA.objects);
      if (Array.isArray(m.filament_colors) && m.filament_colors.length) { orcaFil = m.filament_colors; updateColors(); }
    } else if (m.cmd === "mesh") orcaMesh(m);
    else if (m.cmd === "file") orcaFileChunk(m);
    else if (m.cmd === "examples") setExamples(m);
    else if (m.cmd === "plate_changed") orcaPlateChanged(m);
    else if (m.cmd === "saved" || m.cmd === "save_error") {
      const P = ORCA.saves.get(m.id); if (!P) return; ORCA.saves.delete(m.id);
      m.cmd === "saved" ? P.res(m) : P.rej(new Error(m.message || "unknown error"));
    } else if (/^llm_/.test(m.cmd || "")) llmReply(m);
    else if (m.cmd === "error") { busy(false); ORCA.rx = null; ORCA.want = null; clearTimeout(rxTimer); status(m.message); alert(m.message); }
  });
  $("newProjMode").value = newProjMode();
  // Back on the tab or window: refresh the plate list, in case OrcaSlicer didn't report a project change.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) orcaSend({ cmd: "objects" }); });
  window.addEventListener("focus", () => orcaSend({ cmd: "objects" }));
  orcaSend({ cmd: "objects", auto: true });
}

// ---------------------------------------------------------------- home screen
// Nothing open: a live preview of an example on the plate, with Open, the examples and the recent files. In
// OrcaSlicer, when the plate has one model, that model opens by itself and the home screen shows it split, until the
// user picks Start with this model (or opens something else).
// The examples are every examples/<name>/<name>_parts.3mf, listed in examples/index.json next to the page
// (examples/app_examples.mjs).
const HOME = { mode: null, ex: null, examples: [], data: {}, thumbs: {} };
const exLabel = (n) => n.charAt(0).toUpperCase() + n.slice(1).replace(/[_-]+/g, " ");
const homeView = createHome({
  host: $("homePlate"), tag: $("plateTag"), motion: motionOK,
  avoid: () => {
    const v = $("drop").getBoundingClientRect(), a = $("intro").getBoundingClientRect(), b = $("homeSide").getBoundingClientRect();
    if (matchMedia("(max-width:900px)").matches) // the cards stack above and below the plate
      return { left: 0, right: 0, top: a.bottom - v.top + 8, bottom: b.height ? Math.max(0, v.bottom - b.top + 8) : 0 };
    return { left: a.width ? a.right - v.left + 16 : 0, right: b.width ? v.right - b.left + 16 : 0 };
  },
});
// mode: "intro" (an example on the plate), "plate" (the model from OrcaSlicer's plate, split), null (the editor)
function setHome(mode) {
  HOME.mode = mode;
  $("drop").style.display = mode ? "" : "none";
  $("drop").classList.toggle("plate", mode === "plate");
  document.body.classList.toggle("home", !!mode);
  const plate = mode === "plate";
  $("homeStart").hidden = !plate;
  $("dropOpen").classList.toggle("pri", !plate); $("dropOpen").classList.toggle("quiet", plate);
  $("dropOpen").lastChild.textContent = plate ? "Open something else…" : "Open…";
  $("homeEyebrow").textContent = plate ? "On your Orca plate" : "Mesh Splitter";
  if (plate) {
    const n = partCounts().filter((c, i) => i > 0 && partThere(i)).length;
    setHTML($("homeTitle"), n > 1 ? html`Your model, split<br><span>into ${n} parts.</span>` : html`Your model,<br><span>ready to split.</span>`);
    $("homeLede").textContent = "The model on your plate is split into color-coded parts. Start with it to adjust the parts, then print in several filaments or as separate pieces.";
  } else {
    setHTML($("homeTitle"), html`Split it. Color it.<br><span>Print it.</span>`);
    $("homeLede").textContent = "Open one STL or 3MF and it comes back as color-coded parts. Adjust them, then print in several filaments or as separate pieces.";
  }
  $("homeHint").textContent = plate ? "or drag another STL or 3MF onto the" : "or drag an STL or 3MF onto the";
  homeTag();
  renderChips();
  if (mode) { homeView.start(); homeView.layout(); } else homeView.stop();
}
function homeTag(dragging = false) {
  $("plateTagFn").textContent = dragging ? "Release to split it" : HOME.mode === "plate" ? HOME.plateName : "Drop your model here";
  $("plateTagSrc").textContent = !dragging && HOME.mode === "plate" ? "· from your plate" : "";
}
function homeDragging(on) {
  if (!HOME.mode) return;
  $("drop").classList.toggle("dragging", on); homeView.setDragging(on); homeTag(on);
}
// Triangle corners of each part, for the preview: from a parsed multi-part 3MF (the examples) or the open split.
function groupSoups(raw) {
  const out = []; let f = 0;
  (raw.groups || [{ count: raw.tri.length / 3 }]).forEach((g, k) => {
    const P = new Float32Array(g.count * 9);
    for (let i = 0; i < g.count; i++, f++) for (let c = 0; c < 3; c++) { const v = raw.tri[3 * f + c]; P[9 * i + 3 * c] = raw.pos[3 * v]; P[9 * i + 3 * c + 1] = raw.pos[3 * v + 1]; P[9 * i + 3 * c + 2] = raw.pos[3 * v + 2]; }
    out.push({ pos: P, color: PALETTE[k % PALETTE.length] });
  });
  return out;
}
function partSoups() {
  const cnt = partCounts(), P = S.parts.map((p, i) => new Float32Array(cnt[i] * 9)), at = new Int32Array(S.parts.length);
  for (let f = 0; f < S.nF; f++) {
    const l = S.labels[f], A = P[l];
    for (let c = 0; c < 3; c++) { const v = S.tri[3 * f + c]; A[at[l]++] = S.pos[3 * v]; A[at[l]++] = S.pos[3 * v + 1]; A[at[l]++] = S.pos[3 * v + 2]; }
  }
  return S.parts.map((p, i) => ({ pos: P[i], color: p.color })).filter((p) => p.pos.length);
}
// The examples ship with the app: next to the page on the web, inside the plugin in OrcaSlicer.
async function fetchBuf(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); }
function exampleData(name) {
  return (HOME.data[name] ||= (ORCA.on ? orcaFile(name) : fetchBuf(`examples/${name}_parts.3mf`))
    .then((buf) => ({ buf, parts: groupSoups(exampleRaw(buf)) }))
    .catch((e) => { delete HOME.data[name]; throw e; }));
}
// The plugin sends its compact copy of an example (plugin/build.py compact_example); the web app fetches the 3MF
const exampleRaw = (buf) => (core.isExample(buf) ? core.parseExample(buf) : parse3MF(buf));
function orcaFile(name) {
  return new Promise((res, rej) => {
    const req = `${ORCA.nonce}-x${++ORCA.req}`;
    const t = setTimeout(() => { ORCA.files.delete(req); rej(new Error("The plugin did not send the example")); }, 30000);
    (ORCA.files ||= new Map()).set(req, { res, rej, t, parts: [], got: 0 });
    orcaSend({ cmd: "example", name, req });
  });
}
function orcaFileChunk(m) {
  const F = ORCA.files?.get(m.req); if (!F) return;
  if (m.error) { ORCA.files.delete(m.req); clearTimeout(F.t); F.rej(new Error(m.error)); return; }
  if (F.parts[m.part] == null) { F.parts[m.part] = m.data; F.got++; }
  if (F.got < m.of) return;
  ORCA.files.delete(m.req); clearTimeout(F.t);
  const bin = atob(F.parts.join("")), b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  F.res(b.buffer);
}
// The list: examples/index.json next to the page, or from the plugin, which ships them all
function setExamples(j) {
  HOME.examples = j.examples || [];
  Object.assign(HOME.thumbs, j.thumbs); // shipped pictures (examples/make_thumbs.mjs): no download to draw a chip
  HOME.ex = HOME.examples.includes(j.default) ? j.default : HOME.examples[0] || null;
  if (HOME.mode === "intro" && HOME.ex) showExample(HOME.ex); else renderChips();
}
async function loadExamples() {
  if (ORCA.on) { orcaSend({ cmd: "examples" }); return; }
  try { setExamples(JSON.parse(new TextDecoder().decode(await fetchBuf("examples/index.json")))); }
  catch (e) { console.warn("examples:", e.message); renderChips(); }
}
async function showExample(name) {
  if (!name) { if (HOME.mode === "plate") setHome("intro"); homeView.setModel([]); return; }
  HOME.ex = name;
  if (HOME.mode === "plate") setHome("intro"); else renderChips();
  try {
    const d = await exampleData(name);
    (HOME.loaded ||= {})[name] = d.parts.length;
    if (HOME.mode === "intro" && HOME.ex === name) { homeView.setModel(d.parts); renderChips(); }
    homeThumbs();
  } catch (e) { console.warn("example:", e.message); }
}
function renderChips() {
  const box = $("exChips"); box.replaceChildren();
  $("homeEx").hidden = !HOME.examples.length;
  $("homeSide").hidden = !HOME.examples.length && $("homeRecent").hidden;
  for (const name of HOME.examples) {
    const b = document.createElement("button"), th = HOME.thumbs[name];
    b.setAttribute("aria-pressed", String(HOME.mode === "intro" && HOME.ex === name));
    setHTML(b, html`${th ? html`<img src="${th}" alt="">` : html`<span class="ph"></span>`}${exLabel(name)}`);
    b.onclick = () => showExample(name);
    box.appendChild(b);
  }
  const n = HOME.mode === "intro" && HOME.loaded?.[HOME.ex];
  setHTML($("exOpen"), html`Open this example${n ? html` <span class="meta">· ${n} parts</span>` : ""}`);
  $("exOpen").disabled = HOME.mode !== "intro" || !HOME.ex; // on the plate model, pick an example first
  if (HOME.mode) homeView.layout(); // the cards changed size: keep the plate in the space they leave
}
// A small picture of the open split, for the recent list
function homeThumb() { try { return homeView.thumb(partSoups()); } catch (e) { console.warn("thumbnail:", e.message); return ""; } }
// Example pictures for the chips: drawn once from each example and kept in the browser
let thumbing = false;
async function homeThumbs() {
  if (thumbing) return; thumbing = true;
  try {
    for (const name of HOME.examples) {
      const k = `meshsplit:exThumb:${name}:1`;
      if (!HOME.thumbs[name]) { try { HOME.thumbs[name] = localStorage.getItem(k) || ""; } catch {} }
      if (!HOME.thumbs[name]) {
        const d = await exampleData(name);
        HOME.thumbs[name] = homeView.thumb(d.parts);
        try { localStorage.setItem(k, HOME.thumbs[name]); } catch {}
      }
    }
  } catch (e) { console.warn("example pictures:", e.message); }
  thumbing = false; renderChips();
}
$("exOpen").onclick = async () => {
  const name = HOME.ex; if (!name) return;
  busy(true);
  try { const d = await exampleData(name); loadRaw(`${name}.3mf`, exampleRaw(d.buf)); } catch (e) { console.error(e); alert(e.message); }
  busy(false);
};
$("homeStart").onclick = () => setHome(null);
$("recentClear").onclick = (e) => { e.preventDefault(); recentClear(); };
// The model from the plate, opened by itself: show it split, on the home screen
function homePlate(name) {
  HOME.plateName = name;
  setHome("plate");
  homeView.setModel(partSoups());
}
// OrcaSlicer's plate changed while the home screen shows: show its one model, or go back to the examples
function homePlateSync(prev, first) {
  const objs = ORCA.objects, cur = HOME.mode === "plate" ? S.source?.orca : null;
  const changed = first || objs.length !== prev.length || objs.some((o) => !prev.some((p) => p.id === o.id));
  const edited = ORCA.homeStale || (cur && objs[0]?.id === cur.id && objs[0].faces !== cur.faces); // scaled, cut, …
  ORCA.homeStale = false;
  if (objs.length === 1 && ((changed && (!cur || cur.id !== objs[0].id)) || (cur && objs[0].id === cur.id && edited))) { orcaLoad(objs[0], true); return; }
  // its model left the plate, or another joined it: back to the intro, which lists the plate's models
  if (cur && (objs.length !== 1 || objs[0].id !== cur.id)) { setHome("intro"); showExample(HOME.ex); }
}
if (!S.G) setHome("intro");
loadExamples();
window.app = { S, HOME, homeView, setHome, seamPin, splitFit, cutPart, setView, packed, platesOn, seams, connState, addConns, editConns, buildOne3MF, buildPainted3MF, setPrintAs, deleteGeometry, closeHoles, meshHoles, setAnchor, setGap, setTrim, trimResult, trimMeshes, setSlide, updateTrim, loopPlans, partLoops, fillCtx, fillMesh: () => fillMesh, setAutoStretch, solveAutoStretch, setStretch, stretchFrame, findHits, hits: () => hits, carryMat, ORCA, gizmo, gzProxy, setHold, holdersOf, setXfMatrix, xfEdited, reachPoints, setReach, reachOf, setFollow, leaderOf, followersOf, partMat, healField, healBase, partSoup, setGizmo, setGizmoJoint, jointFrame, xfMatrix, snapshot, buildParts3MF, exportParts3MF, loadRaw, scene, REPS, repMatrix, mergedSoup, partStats, localChecks, captureForNaming, runNaming, applyXf, ensureXf, undo, redo, deletePart, smoothBoundaries, smoothCut, snapCreases, encodeSession, segmentFromSeeds, autoSplit, splitShells, fillFrom, exportPainted3MF, exportSTLs, partMesh, paintCode, loadArrayBuffer, setTool, refreshUI, afterEdit, newPart, render, camera, controls, frame };
