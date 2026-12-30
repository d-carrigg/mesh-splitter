// Extractor for "site-csp": what the hosted app loads, and what in its Content-Security-Policy lets it.
//
// The policy is read from app/staticwebapp.config.json. What the page loads is read from app/index.html (scripts,
// styles and the import map), app/llm-direct.js (the AI providers) and test/csp.browser.mjs (the Cloudflare script
// that Cloudflare adds to every page the site serves). Anything the policy doesn't allow points at "Blocked".
import { readFileSync } from "node:fs";
import path from "node:path";
import { request, result } from "@githubnext/projections-sdk/extractor";

const CONFIG = "app/staticwebapp.config.json", PAGE = "app/index.html", LLM = "app/llm-direct.js", BEACON = "test/csp.browser.mjs";
const files = new Set(request.files());
const read = (f) => (files.has(f) ? readFileSync(path.join(request.root, f), "utf8") : "");

const entities = {}, relationships = {};
const add = (id, kind, label, data, source) => { entities[id] = { kind, label, data, evidence: [{ kind: "file", source }] }; return id; };
const link = (kind, from, to) => { relationships[`${kind}:${from}->${to}`] = { kind, from, to }; };

if (request.subjectExists(CONFIG)) {
  const csp = JSON.parse(read(CONFIG)).globalHeaders?.["Content-Security-Policy"] ?? "";
  const policy = new Map(csp.split(";").map((d) => d.trim().split(/\s+/)).filter(([d]) => d).map(([d, ...allow]) => [d, allow]));
  for (const [d, allow] of policy) for (const a of allow) add(`allow:${d} ${a}`, "csp", `${d} ${a}`, {}, CONFIG);

  const page = read(PAGE), loads = [];
  const load = (group, label, directive, url) => loads.push({ group, label, directive, url });
  const map = page.match(/<script type="importmap">([\s\S]*?)<\/script>/)?.[1];
  if (map) {
    load("The page", "Import map (inline script)", "script-src", "'unsafe-inline'");
    for (const [name, url] of Object.entries(JSON.parse(map).imports)) load("Import map", name, "script-src", url);
  }
  for (const [, src] of page.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)) load("The page", src, "script-src", src);
  for (const [, href] of page.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) load("The page", href, "style-src", href);
  if (/\sstyle="/.test(page)) load("The page", "Inline styles", "style-src", "'unsafe-inline'");
  for (const [, label, url] of read(LLM).matchAll(/label: "([^"]+)"[^\n]*?base_url: "([^"]+)"/g)) load("AI naming", label, "connect-src", url);
  for (const [, url] of read(BEACON).matchAll(/<script[^>]*\ssrc='(https:[^']+)'/g)) load("Added by Cloudflare", "Web Analytics", "script-src", url);

  for (const { group, label, directive, url } of loads) {
    const version = url.match(/@(\d[^/]*)/)?.[1]; // kept apart, so an upgrade isn't a change of what the page loads
    const id = add(`load:${group}/${label}`, "load", label,
      { ...(/^https?:/.test(url) && { url: version ? url.replace(`@${version}`, "") : url }), ...(version && { version }) },
      group === "AI naming" ? LLM : group === "Added by Cloudflare" ? BEACON : PAGE);
    link("loads", add(`from:${group}`, "source", group, {}, PAGE), id);
    const used = policy.has(directive) ? directive : "default-src", by = policy.get(used)?.find((a) => matches(a, url));
    // Without the directive or default-src the policy doesn't limit this load at all
    if (by) link("allowed-by", id, `allow:${used} ${by}`);
    else if (policy.has(used)) link("blocked-by", id, add("blocked", "blocked", "Blocked: the policy doesn't allow it", {}, CONFIG));
  }
}
result({ entities, relationships });

// Whether one source expression ('self', https:, https://host, http://host:*) allows a URL the page loads.
function matches(allow, url) {
  if (url.startsWith("'")) return allow === url;
  if (!/^https?:/.test(url)) return allow === "'self'"; // a file served next to the page
  const u = new URL(url);
  if (/^[a-z]+:$/.test(allow)) return u.protocol === allow;
  const m = allow.match(/^(https?:)\/\/(\*\.)?([^/:]+)(?::(\*|\d+))?(\/.*)?$/);
  if (!m) return false;
  const [, scheme, wild, host, port, dir] = m;
  return u.protocol === scheme && (wild ? u.hostname.endsWith(`.${host}`) : u.hostname === host)
    && (port === "*" || u.port === (port ?? "")) && (!dir || (dir.endsWith("/") ? u.pathname.startsWith(dir) : u.pathname === dir));
}
