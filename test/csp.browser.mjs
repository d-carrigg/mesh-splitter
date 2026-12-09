// Serves app/ with the exact headers from app/staticwebapp.config.json, opens it in Chromium, loads a model,
// calls every AI provider, and fails on any Content-Security-Policy violation the browser reports or any page error.
//   node test/csp.browser.mjs [--firefox] [staticwebapp.config.json]
// --firefox: the same in Firefox (needs WebGL: run it under xvfb-run, as the release workflow does).
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { exampleIndex, exampleNames, partsFile } from "../examples/app_examples.mjs";

const root = path.resolve(import.meta.dirname, "..");
const app = path.join(root, "app");
const args = process.argv.slice(2), ff = args.includes("--firefox"), cfgPath = args.find((a) => !a.startsWith("--"));
const config = JSON.parse(readFileSync(cfgPath || path.join(app, "staticwebapp.config.json"), "utf8"));
const pw = createRequire(path.join(root, "plugin", "package.json"))("playwright");

// Cloudflare Web Analytics adds this tag, as a module at the end of <head>, to every page the site serves (the live site
// and the PR previews). #105 shipped a CSP that blocked it; before #120 it came before the import map, so Firefox ignored
// the map and nothing loaded.
const CLOUDFLARE = `<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "test"}'></script><!-- End Cloudflare Web Analytics -->`;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ...config.mimeTypes };

const server = createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html");
  // The deploy copies the examples next to the page (examples/app_examples.mjs)
  if (rel === "/examples/index.json") { res.writeHead(200, { ...config.globalHeaders, "Content-Type": "application/json" }).end(exampleIndex()); return; }
  const ex = rel.match(/^\/examples\/(.+)_parts\.3mf$/)?.[1], known = exampleNames().includes(ex);
  const file = known ? partsFile(ex) : path.join(app, rel);
  if (!(known || file.startsWith(app + path.sep)) || !existsSync(file)) { res.writeHead(404).end(); return; }
  let body = readFileSync(file);
  if (file.endsWith(".html")) body = body.toString().replace("</head>", CLOUDFLARE + "</head>");
  res.writeHead(200, { ...config.globalHeaders, "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }).end(body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

// Firefox: headed (under xvfb), since headless Firefox has no WebGL
const browser = ff ? await pw.firefox.launch({ headless: false, firefoxUserPrefs: { "webgl.force-enabled": true } }) : await pw.chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
await page.addInitScript(() => {
  window.__violations = [];
  document.addEventListener("securitypolicyviolation", (e) => window.__violations.push(`${e.effectiveDirective} blocks ${e.blockedURI}`));
});
// Offline runs: serve the CDN's files from plugin/node_modules. The browser checks the CSP before the request reaches this route.
const nm = path.join(root, "plugin", "node_modules");
await page.route("https://cdn.jsdelivr.net/npm/**", (r) => {
  const m = new URL(r.request().url()).pathname.match(/^\/npm\/((?:@[^/]+\/)?[^@/]+)@[^/]+\/(.*)$/);
  const f = m && path.join(nm, m[1], m[2]);
  return f && existsSync(f) ? r.fulfill({ body: readFileSync(f), contentType: "text/javascript" }) : r.continue();
});
await page.route("https://static.cloudflareinsights.com/**", (r) => r.fulfill({ body: "", contentType: "text/javascript" }));

// Not page.waitForFunction: older Playwright evaluates its predicate as a string, which this CSP blocks.
async function until(fn, ms) {
  for (const end = Date.now() + ms; !(await page.evaluate(fn)); await page.waitForTimeout(200))
    if (Date.now() > end) throw new Error(`timed out after ${ms} ms waiting for ${fn}`);
}
let stuck = "";
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await until(() => !!window.app, 30000);
  await page.setInputFiles("#fileIn", path.join(root, "examples", "robot", "robot.stl"));
  await until(() => /robot\.stl/.test(document.getElementById("fileName").textContent), 60000);
  await page.evaluate(async () => {
    const { PROVIDERS } = await import("./llm-direct.js");
    const urls = [...Object.values(PROVIDERS).map((p) => p.base_url), "http://localhost:1234/v1"];
    await Promise.all(urls.map((u) => fetch(u + "/models", { signal: AbortSignal.timeout(5000) }).catch(() => {})));
  });
  await page.waitForTimeout(500);
} catch (e) { stuck = `The page did not finish (${e.message.split("\n")[0]})`; }
const violations = [...new Set(await page.evaluate(() => window.__violations))];
await browser.close(); server.close();

if (violations.length || errors.length || stuck) {
  console.error([...violations.map((v) => `${v}: allow it in the Content-Security-Policy in app/staticwebapp.config.json`), ...errors, stuck].filter(Boolean).join("\n"));
  process.exit(1);
}
console.log(`${ff ? "Firefox" : "Chromium"}: no CSP violations or page errors (page, robot.stl, AI providers, Cloudflare beacon)`);
