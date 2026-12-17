// Extractor for "cli-parity": which app features the command line has too.
//
// catalog.json names each feature, the app control that gives it and the command line options that do the same.
// This reads the examined revision and keeps only what is really there: the control in app/index.html or app/main.js,
// and the option in cli/split.mjs's parseArgs call. A button, part menu item or option the catalog doesn't name is
// listed under "Not in the catalog yet", so a new one can't slip by.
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
  const options = new Set(cliOptions(cli));
  const inApp = (anchor) => (anchor.startsWith("#") ? ids.has(anchor.slice(1)) : app.includes(anchor.slice("text:".length)));
  const add = (id, label, data, source) => {
    const status = data.app && data.cli ? "Both" : data.app ? "App only" : "Command line only";
    entities[`feature:${id}`] = { kind: "feature", label, data: { ...data, status }, evidence: source.map((s) => ({ kind: "file", source: s })) };
  };

  for (const f of catalog.features) {
    const here = f.app.some(inApp), opts = f.cli.filter((o) => options.has(o));
    if (!here && !opts.length) continue;
    add(f.id, f.label, { group: f.group, ...(here && { app: f.where }), ...(opts.length && { cli: opts.join(" ") }) },
      [...(here ? [PAGE] : []), ...(opts.length ? [CLI] : [])]);
  }

  const known = (key, skip) => new Set([...skip, ...catalog.features.flatMap((f) => f[key])]);
  const anchors = known("app", catalog.ignored.buttons.map((b) => `#${b}`)), opts = known("cli", catalog.ignored.options);
  for (const [tag, id] of page.matchAll(/<button\b[^>]*?\sid="([^"]+)"[^>]*>/g)) {
    if (anchors.has(`#${id}`)) continue;
    const title = tag.match(/\stitle="([^"]+)"/)?.[1].split(/[:(.]/)[0].trim();
    add(`button:${id}`, title || `Button ${id}`, { group: NEW, app: `Button ${id}` }, [PAGE]);
  }
  const menu = new Set([...catalog.ignored.menu, ...[...anchors].map((a) => a.match(/^text:"(.+)"$/)?.[1])]);
  for (const [, label] of app.matchAll(/\bit\("\w+", "([^"]+)"/g)) if (!menu.has(label)) add(`menu:${label}`, label, { group: NEW, app: "Part menu" }, [files.has(MAIN) ? MAIN : PAGE]);
  for (const o of options) if (!opts.has(o)) add(`option:${o}`, `Option ${o}`, { group: NEW, cli: o }, [CLI]);
}
result({ entities });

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
