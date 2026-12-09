// examples/robot/robot_parts.3mf from the robot's CAD parts: label every face of robot.stl with the CAD part it lies on
// (make_robot_parts.py), export the parts from the app, as Export 3MF does, then close each cut on the CAD surface.
//   cd plugin && npm ci; cd .. && node examples/make_robot_parts.mjs
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, existsSync, writeFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
const root = path.resolve(import.meta.dirname, ".."), out = path.join(root, "examples", "robot", "robot_parts.3mf");
const idealJson = path.join(mkdtempSync(path.join(os.tmpdir(), "robot-")), "parts.json");
const py = (...args) => execFileSync("uv", ["run", "-q", "--with", "manifold3d", "--with", "trimesh", "--with", "scikit-image",
  "--with", "scipy", "--with", "rtree", "python", path.join(root, "examples", "make_robot_parts.py"), ...args], { stdio: "inherit" });
py(idealJson);
const app = path.join(root, "app");
const { chromium } = createRequire(path.join(root, "plugin", "package.json"))("playwright");
const server = createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html");
  const file = path.join(app, rel);
  if (!file.startsWith(app) || !existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "Content-Type": file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html" }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on("pageerror", (e) => console.log("pageerror", e.message));
const nm = path.join(root, "plugin", "node_modules");
await page.route("https://cdn.jsdelivr.net/npm/**", (r) => {
  const m = new URL(r.request().url()).pathname.match(/^\/npm\/((?:@[^/]+\/)?[^@/]+)@[^/]+\/(.*)$/);
  const f = m && path.join(nm, m[1], m[2]);
  return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: "text/javascript" }) : r.continue();
});
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => !!window.app);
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
await browser.close(); server.close();
if (r.worst > 1e-3) throw new Error(`a face is ${r.worst} mm from every CAD part: robot.stl and make_robot_parts.py disagree`);
writeFileSync(out, Buffer.from(r.bytes));
py("--caps", out);
console.log(`${path.relative(root, out)}: ${ideal.length} CAD parts, every face within ${r.worst.toExponential(1)} mm of its part`);
