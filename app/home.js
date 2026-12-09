// Home screen 3D preview: a model on an Orca-style build plate, its parts easing apart and back together while it
// slowly turns. It has its own renderer, so the editor's scene and state are never touched. The model is only ever
// moved as one rigid piece onto the plate; the explode moves whole parts. Nothing is stretched or reshaped.
import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

const PLATE = 256; // mm, the plate drawn under the model
const CYCLE = 8; // s: together, ease apart, hold, ease back
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export function explodeAt(p) {
  if (p < 0.2) return 0;
  if (p < 0.4) return ease((p - 0.2) / 0.2);
  if (p < 0.75) return 1;
  if (p < 0.95) return 1 - ease((p - 0.75) / 0.2);
  return 0;
}

function plateTexture(active) {
  const c = document.createElement("canvas"); c.width = c.height = 1024;
  const g = c.getContext("2d"), s = 1024 / PLATE;
  g.fillStyle = "#4B4B53"; g.fillRect(0, 0, 1024, 1024);
  for (let mm = 0; mm <= PLATE; mm += 10) {
    g.strokeStyle = mm % 50 === 0 ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.07)";
    g.lineWidth = mm % 50 === 0 ? 2 : 1.2;
    g.beginPath(); g.moveTo(mm * s, 0); g.lineTo(mm * s, 1024); g.moveTo(0, mm * s); g.lineTo(1024, mm * s); g.stroke();
  }
  g.strokeStyle = active ? "rgba(38,166,154,1)" : "rgba(38,166,154,.85)";
  g.lineWidth = active ? 10 : 6; g.setLineDash(active ? [] : [26, 18]);
  g.beginPath(); g.roundRect(22, 22, 980, 980, 26); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// parts: [{ pos: Float32Array of triangle corners (x, y, z, Z up, mm), color: "#rrggbb" }]
function buildParts(parts) {
  const box = new THREE.Box3(), items = [];
  for (const p of parts) {
    if (!p.pos.length) continue;
    let g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p.pos.slice(), 3)); // a copy: the caller keeps its array
    g.rotateX(-Math.PI / 2); // Z up (3MF, STL) to three.js Y up
    g = toCreasedNormals(g, Math.PI / 4);
    g.computeBoundingBox(); box.union(g.boundingBox);
    items.push({ g, color: p.color });
  }
  return { box, items };
}

export function createHome({ host, tag, avoid = () => ({ left: 0, right: 0, top: 0, bottom: 0 }), motion = () => true }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 8000);
  scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x3a3a40, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.3);
  key.position.set(-160, 320, 220); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0005;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x9fe8e0, 1.1); rim.position.set(220, 140, -260); scene.add(rim);

  const plateTex = [plateTexture(false), plateTexture(true)];
  const edge = () => new THREE.MeshStandardMaterial({ color: 0x3a3a41, roughness: 0.9 });
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex[0], roughness: 0.85, metalness: 0 });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(PLATE, 4, PLATE),
    [edge(), edge(), plateMat, new THREE.MeshStandardMaterial({ color: 0x2e2e33 }), edge(), edge()]);
  plate.position.y = -2; plate.receiveShadow = true; scene.add(plate);

  const turntable = new THREE.Group(); scene.add(turntable);
  let parts = [], modelH = 100, modelR = 60, W = 1, H = 1, running = false, frozen = null, raf = 0;
  const t0 = performance.now();
  frame();

  function frame() {
    const r = Math.max(modelR * 1.15, modelH * 0.62, 70, PLATE * 0.42);
    const dist = (r / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.25;
    const elev = THREE.MathUtils.degToRad(24), y = modelH * 0.4;
    camera.position.set(0, y + Math.sin(elev) * dist, Math.cos(elev) * dist);
    camera.lookAt(0, y, 0);
    camera.far = dist * 4; camera.updateProjectionMatrix();
    const s = Math.max(PLATE, modelR * 2.4, modelH * 1.6) * 0.75; // shadow box covers the exploded model
    Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 10, far: s * 6 });
    key.position.set(-0.5 * s, 1.0 * s, 0.7 * s); key.shadow.camera.updateProjectionMatrix();
  }

  function setModel(list) {
    for (const p of parts) { p.mesh.geometry.dispose(); p.mesh.material.dispose(); }
    turntable.clear(); parts = [];
    const { box, items } = buildParts(list);
    if (!items.length) { modelH = 100; modelR = 60; frame(); layout(); draw(); return; } // the empty plate
    const ctr = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    modelH = size.y;
    const core = new THREE.Vector3(0, modelH * 0.5, 0);
    for (const { g, color } of items) {
      g.translate(-ctr.x, -box.min.y, -ctr.z); // the whole model as one rigid piece, onto the plate
      g.computeBoundingBox();
      const c = g.boundingBox.getCenter(new THREE.Vector3());
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.02, side: THREE.DoubleSide }));
      mesh.castShadow = mesh.receiveShadow = true;
      // Explode away from the model's core: mostly sideways, a little up. The part nearest the core barely moves.
      const d = c.clone().sub(core); d.y *= 1.15;
      const len = d.length() || 1;
      parts.push({ mesh, off: d.normalize().multiplyScalar(size.length() * 0.04 + len * 0.36), minY: g.boundingBox.min.y });
      turntable.add(mesh);
    }
    const lift = Math.max(0, ...parts.map((p) => -(p.minY + p.off.y))); // no part sinks into the plate
    for (const p of parts) p.off.y += lift + 4;
    const xb = new THREE.Box3();
    for (const p of parts) xb.union(p.mesh.geometry.boundingBox.clone().translate(p.off));
    modelH = Math.max(xb.max.y, 1); modelR = Math.max(-xb.min.x, xb.max.x, -xb.min.z, xb.max.z, 1);
    frame(); layout(); draw();
  }

  function layout() {
    W = host.clientWidth || 1; H = host.clientHeight || 1;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // Center the plate in the space the cards leave free, and smaller when that space is narrow (the cards beside it)
    // or short (narrow windows, where they stack above and below it).
    const a = avoid(), top = a.top || 0, bottom = a.bottom || 0, left = a.left || 0, right = a.right || 0;
    const fx = (left + (W - right)) / 2, fy = (top + (H - bottom)) / 2 + H * 0.02;
    camera.zoom = Math.min(1, Math.max(0.3, Math.min(((H - top - bottom) / H) * 1.2, (W - left - right) / H * 1.3)));
    camera.setViewOffset(W, H, W / 2 - fx, H / 2 - fy, W, H);
    camera.updateProjectionMatrix();
  }

  const tagPt = new THREE.Vector3(), corner = new THREE.Vector3();
  function placeTag() {
    if (!tag) return;
    // Under the plate's front edge, or under the model if that is lower on screen.
    tagPt.set(0, 0, PLATE / 2).project(camera);
    let low = ((-tagPt.y + 1) / 2) * H;
    turntable.updateMatrixWorld(true);
    for (const p of parts) {
      const bb = p.mesh.geometry.boundingBox;
      for (let k = 0; k < 8; k++) {
        corner.set(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).applyMatrix4(p.mesh.matrixWorld).project(camera);
        low = Math.max(low, ((-corner.y + 1) / 2) * H);
      }
    }
    tag.style.left = `${((tagPt.x + 1) / 2) * W}px`;
    tag.style.top = `${Math.min(low + 30, H - 70)}px`;
  }

  function draw() {
    const still = !motion();
    const t = frozen !== null ? frozen * CYCLE : (performance.now() - t0) / 1000;
    const e = still ? 0.65 : explodeAt((t % CYCLE) / CYCLE);
    turntable.rotation.y = still || frozen !== null ? -0.55 : -0.55 + t * 0.18;
    for (const p of parts) p.mesh.position.copy(p.off).multiplyScalar(e);
    renderer.render(scene, camera);
    placeTag();
  }
  function loop() { raf = 0; if (!running) return; draw(); if (frozen === null && motion() && !document.hidden) raf = requestAnimationFrame(loop); }
  function start() { if (running) return; running = true; layout(); loop(); }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  document.addEventListener("visibilitychange", () => { if (running && !document.hidden && !raf) loop(); });
  new ResizeObserver(() => { if (running) { layout(); draw(); } }).observe(host);

  // A small still picture of a model (for the example chips), from a second renderer so the plate view never flickers.
  let thumbR = null;
  function thumb(list, size = 96) {
    thumbR ||= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    thumbR.setPixelRatio(2); thumbR.setSize(size, size, false); thumbR.outputColorSpace = THREE.SRGBColorSpace;
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 1, 8000);
    sc.add(new THREE.HemisphereLight(0xf4f6ff, 0x3a3a40, 1.6));
    const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(-1, 2, 1.5); sc.add(l);
    const { box, items } = buildParts(list), ctr = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    for (const { g, color } of items) { g.translate(-ctr.x, -ctr.y, -ctr.z); sc.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide }))); }
    const d = r / Math.sin(THREE.MathUtils.degToRad(15)) * 0.82;
    cam.position.set(Math.sin(-0.55) * d * 0.9, d * 0.38, Math.cos(-0.55) * d * 0.9); cam.lookAt(0, 0, 0);
    thumbR.render(sc, cam);
    const url = thumbR.domElement.toDataURL("image/png");
    sc.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    return url;
  }

  return {
    setModel, start, stop, layout, thumb,
    get running() { return running; },
    setDragging(on) { plateMat.map = plateTex[on ? 1 : 0]; plateMat.needsUpdate = true; if (running) draw(); },
    freeze(p) { frozen = p; if (running) draw(); }, // a fixed point in the cycle (0..1), for screenshots; null plays
  };
}
