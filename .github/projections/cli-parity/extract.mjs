// Extractor for "cli-parity": which app features the command line has too.
//
// catalog.json names each feature, the app controls that give it and the command line options that do the same.
// `cli: null` means the feature needs no command line (a view toggle, a shortcut, an OrcaSlicer-only step);
// `cli: []` means it should have one and doesn't yet. This reads the examined revision and keeps only what is really
// there: a control id in app/index.html, a part menu item or a piece of code in app/main.js, and an option in
// cli/split.mjs's parseArgs call. Every control (button, input, select, textarea), part menu item or option the
// catalog doesn't name is listed under "Not in the catalog yet", so a new one can't slip by.
import { readFileSync } from "node:fs";
import path from "node:path";
import { request, result } from "@githubnext/projections-sdk/extractor";

const PAGE = "app/index.html", MAIN = "app/main.js", CLI = "cli/split.mjs", NEW = "Not in the catalog yet";
const catalog = JSON.parse(readFileSync(new URL("./catalog.json", import.meta.url), "utf8"));
const files = new Set(request.files());
const read = (f) => (files.has(f) ? readFileSync(path.join(request.root, f), "utf8") : "");

const entities = {};
if (request.subjectExists(PAGE)) {
  const page = read(PAGE), app = page + read(MAIN), cli = read(CLI); // the app's code was inside index.html before #89
  const ids = new Set([...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const menu = menuItems(app), options = new Set(cliOptions(cli));
  const inApp = (a) => (a.startsWith("#") ? ids.has(a.slice(1)) : a.startsWith("menu:") ? menu.has(a.slice(5)) : app.includes(a.slice(5)));
  const add = (id, label, data, source) => {
    const status = data.app && data.cli ? "Both" : data.app ? (data.cli === null ? "No command line needed" : "App only") : "Command line only";
    if (data.cli === null) delete data.cli;
    entities[`feature:${id}`] = { kind: "feature", label, data: { ...data, status }, evidence: source.map((s) => ({ kind: "file", source: s })) };
  };

  for (const f of catalog.features) {
    const here = f.app.some(inApp), opts = (f.cli ?? []).filter((o) => options.has(o));
    if (!here && !opts.length) continue;
    add(f.id, f.label, { group: f.group, ...(here && { app: f.where ?? "App" }), cli: opts.length ? opts.join(" ") : f.cli === null ? null : undefined },
      [...(here ? [PAGE] : []), ...(opts.length ? [CLI] : [])]);
  }

  const known = (key, skip) => new Set([...skip, ...catalog.features.flatMap((f) => f[key] ?? [])]);
  const anchors = known("app", catalog.ignored.controls.map((c) => `#${c}`)), opts = known("cli", catalog.ignored.options);
  for (const [tag, kind, id] of page.matchAll(/<(button|input|select|textarea)\b[^>]*?\sid="([^"]+)"[^>]*>/g)) {
    if (anchors.has(`#${id}`)) continue;
    const title = tag.match(/\s(?:title|aria-label|placeholder)="([^"]+)"/)?.[1].split(/[:(.]/)[0].trim();
    add(`control:${id}`, title || `${kind[0].toUpperCase()}${kind.slice(1)} ${id}`, { group: NEW, app: `${kind} #${id}` }, [PAGE]);
  }
  const skip = new Set([...catalog.ignored.menu, ...[...anchors].filter((a) => a.startsWith("menu:")).map((a) => a.slice(5))]);
  for (const label of menu) if (!skip.has(label)) add(`menu:${label}`, label, { group: NEW, app: "Part menu" }, [files.has(MAIN) ? MAIN : PAGE]);
  for (const o of options) if (!opts.has(o)) add(`option:${o}`, `Option ${o}`, { group: NEW, cli: o }, [CLI]);
}
result({ entities });

// The part menu's items: it("icon", "Label", ...) or it("icon", `Label ${name}`, ...), each ${...} written "…".
function menuItems(src) {
  return new Set([...src.matchAll(/\bit\("\w+", (?:"([^"]+)"|`([^`]+)`)/g)].map((m) => m[1] ?? m[2].replace(/\$\{[^}]*\}/g, "…")));
}

// The options parseArgs accepts, read from its `options: { ... }` object, plus MESH, the positional argument.
function cliOptions(src) {
  if (!src) return [];
  const at = src.indexOf("options: {", src.indexOf("parseArgs({"));
  if (at < 0) throw new Error(`${CLI}: no parseArgs({ options: { ... } }) call: update extract.mjs`);
  let end = src.indexOf("{", at), depth = 0;
  const start = end;
  do { if (src[end] === "{") depth++; else if (src[end] === "}") depth--; end++; } while (depth && end < src.length);
  return ["MESH", ...[...src.slice(start, end).matchAll(/"?([\w-]+)"?: \{ type:/g)].map((m) => `--${m[1]}`)];
}
