// examples/robot/robot_parts.3mf from the robot's CAD parts: label every face of robot.stl with the CAD part it lies on
// (make_robot_parts.py), export the parts from the app, as Export 3MF does, then close each cut on the CAD surface.
//   cd plugin && npm ci; cd .. && node examples/make_robot_parts.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { openApp } from "./app_page.mjs";
const root = path.resolve(import.meta.dirname, ".."), out = path.join(root, "examples", "robot", "robot_parts.3mf");
const idealJson = path.join(mkdtempSync(path.join(os.tmpdir(), "robot-")), "parts.json");
const py = (...args) => execFileSync("uv", ["run", "-q", "--with", "manifold3d", "--with", "trimesh", "--with", "scikit-image",
  "--with", "scipy", "--with", "rtree", "python", path.join(root, "examples", "make_robot_parts.py"), ...args], { stdio: "inherit" });
py(idealJson);
const { page, close } = await openApp();
await page.setInputFiles("#fileIn", path.join(root, "examples", "robot", "robot.stl"));
await page.waitForFunction(() => app.S?.G && /robot/.test(document.getElementById("fileName").textContent));
const ideal = JSON.parse(readFileSync(idealJson, "utf8"));
const r = await page.evaluate(async (ideal) => {
  const THREE = await import("three"), { MeshBVH } = await import("three-mesh-bvh");
  const S = app.S;
  const bvhs = ideal.map((p) => {
    const b = Uint8Array.from(atob(p.pos), (c) => c.charCodeAt(0));
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(b.buffer), 3));
    return new MeshBVH(g);
  });
  const labels = new Int32Array(S.nF), c = new THREE.Vector3(), hit = {}; let worst = 0;
  for (let f = 0; f < S.nF; f++) {
    c.set(0, 0, 0);
    for (let k = 0; k < 3; k++) { const v = S.tri[3 * f + k]; c.x += S.pos[3 * v] / 3; c.y += S.pos[3 * v + 1] / 3; c.z += S.pos[3 * v + 2] / 3; }
    let best = Infinity, bi = 0;
    bvhs.forEach((b, i) => { const h = b.closestPointToPoint(c, hit); if (h && h.distance < best) { best = h.distance; bi = i; } });
    labels[f] = bi + 1; worst = Math.max(worst, best);
  }
  S.parts = [S.parts[0], ...ideal.map((p, i) => ({ name: p.name, color: p.color, filament: i + 2, seeds: [], visible: true }))];
  S.labels = labels; S.active = 1;
  app.refreshUI();
  return { worst, bytes: Array.from(app.buildParts3MF().out) };
}, ideal);
await close();
if (r.worst > 1e-3) throw new Error(`a face is ${r.worst} mm from every CAD part: robot.stl and make_robot_parts.py disagree`);
writeFileSync(out, Buffer.from(r.bytes));
py("--caps", out);
console.log(`${path.relative(root, out)}: ${ideal.length} CAD parts, every face within ${r.worst.toExponential(1)} mm of its part`);
