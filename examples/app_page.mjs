// The app in headless Chromium, served from app/ with the examples next to it (as the deploy does) and the CDN
// libraries from plugin/node_modules. For the generators here: cd plugin && npm ci first.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { exampleIndex, exampleNames, partsFile } from "./app_examples.mjs";

const root = path.resolve(import.meta.dirname, ".."), app = path.join(root, "app"), nm = path.join(root, "plugin", "node_modules");
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json" };

export async function openApp({ viewport = { width: 1400, height: 900 }, thumbs = true } = {}) {
  const server = createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html");
    if (rel === "/examples/index.json") { res.writeHead(200, { "Content-Type": TYPES[".json"] }).end(exampleIndex({ thumbs })); return; }
    const ex = rel.match(/^\/examples\/(.+)_parts\.3mf$/)?.[1], known = exampleNames().includes(ex);
    const file = known ? partsFile(ex) : path.join(app, rel);
    if (!(known || file.startsWith(app + path.sep)) || !existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { chromium } = createRequire(path.join(nm, "x.js"))("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport });
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.route("https://cdn.jsdelivr.net/npm/**", (r) => {
    const m = new URL(r.request().url()).pathname.match(/^\/npm\/((?:@[^/]+\/)?[^@/]+)@[^/]+\/(.*)$/);
    const f = m && path.join(nm, m[1], m[2]);
    return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: "text/javascript" }) : r.continue();
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => !!window.app);
  return { page, close: async () => { await browser.close(); server.close(); } };
}
