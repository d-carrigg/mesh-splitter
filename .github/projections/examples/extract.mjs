// Extractor for "examples": each example model and every place that should offer or describe it.
//
// A model is any name found in one of these places, so one that is missing from the others shows:
//   examples/<name>/              the model's folder; <name>_parts.3mf is what the apps open
//   examples/make_models.py       the script that makes it (save(...) and save_cad(...) calls)
//   the web app's home screen     every folder with <name>_parts.3mf (examples/app_examples.mjs)
//   the plugin's home screen      the same, but those in NOT_IN_PLUGIN (plugin/plugin.py and plugin/build.py); the
//                                 comment above NOT_IN_PLUGIN says why, so a model left out there is not flagged
//   docs/examples.md              a "## <Title>" section that names it
//   examples/README.md            a "| [name](name) |" row
//   examples/publish/<name>/      an upload kit (only some models have one, so a missing kit is not flagged)
import { readFileSync } from "node:fs";
import path from "node:path";
import { request, result } from "@githubnext/projections-sdk/extractor";

const MAKER = "examples/make_models.py", DOCS = "docs/examples.md", README = "examples/README.md";
const PLUGIN = "plugin/plugin.py", BUILD = "plugin/build.py";
const files = request.files();
const has = new Set(files);
const read = (f) => (has.has(f) ? readFileSync(path.join(request.root, f), "utf8") : "");

const folders = new Set(files.map((f) => f.match(/^examples\/([^/]+)\/\1_parts\.3mf$/)?.[1]).filter(Boolean));
const anyFolder = new Set(files.map((f) => f.match(/^examples\/([^/]+)\//)?.[1]).filter((n) => n && n !== "publish"));
const kits = new Set(files.map((f) => f.match(/^examples\/publish\/([^/]+)\//)?.[1]).filter(Boolean));
const made = new Set([...read(MAKER).matchAll(/^\s+save(?:_cad)?\(\w+\(\)[^,]*,\s*"(\w+)"/gm)].map((m) => m[1]));
const docsHeadings = [...read(DOCS).matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
const readme = new Set([...read(README).matchAll(/^\| \[(\w+)\]\(\1\)/gm)].map((m) => m[1]));
const leftOut = notInPlugin(read(PLUGIN)), leftOutBuild = notInPlugin(read(BUILD));

const entities = {};
const names = [...new Set([...anyFolder, ...made, ...readme, ...kits])].sort();
for (const name of names) {
  const heading = docsHeadings.find((h) => h.toLowerCase().split(/\W+/).includes(name));
  const web = folders.has(name);
  const thumb = has.has(`examples/${name}/${name}_thumb.png`);
  const out = leftOut.names.has(name), outBuild = leftOutBuild.names.has(name);
  const plugin = !web ? "No" : out && outBuild ? "Left out on purpose" : out || outBuild ? `Left out by ${out ? "plugin.py" : "build.py"} only` : "Yes";
  const missing = [
    ...(anyFolder.has(name) ? [] : ["its folder"]),
    ...(made.has(name) ? [] : ["make_models.py"]),
    ...(web ? [] : ["the apps"]),
    ...(web && out !== outBuild ? ["the plugin"] : []),
    ...(heading ? [] : ["the examples page"]),
    ...(readme.has(name) ? [] : ["the examples README"]),
    ...(web && !thumb ? ["its thumbnail"] : []),
  ];
  entities[`model:${name}`] = {
    kind: "model", label: name,
    data: {
      group: "Example models",
      web: web ? (thumb ? "Yes" : "Yes, no thumbnail") : "No",
      plugin,
      // the table shows the comment's first clause (a long cell wraps badly in the side-by-side view); reason keeps all of it
      why: out ? (leftOut.why.split(/[,;(]/)[0].trim() || "NOT_IN_PLUGIN names it").replace(/^\w/, (c) => c.toUpperCase()) : "",
      ...(out && leftOut.why && { reason: leftOut.why }),
      docs: heading ?? "No",
      readme: readme.has(name) ? "Yes" : "No",
      kit: kits.has(name) ? "Yes" : "No",
      maker: made.has(name) ? "make_models.py" : "None",
      status: missing.length ? `Missing from ${missing.join(", ")}` : "Everywhere it should be",
      ...(missing.length && { flag: true }),
    },
    evidence: [{ kind: "file", source: anyFolder.has(name) ? `examples/${name}` : MAKER }],
  };
}
result({ entities });

// NOT_IN_PLUGIN = {"rocket", ...} and the reason the comment above it gives (after its first colon).
function notInPlugin(src) {
  const m = src.match(/((?:^#[^\n]*\n)*)^NOT_IN_PLUGIN = \{([^}]*)\}/m);
  if (!m) return { names: new Set(), why: "" };
  const comment = m[1].split("\n").map((l) => l.replace(/^#\s?/, "").trim()).join(" ").trim();
  return { names: new Set([...m[2].matchAll(/"(\w+)"/g)].map((x) => x[1])), why: comment.replace(/^[^:]*:\s*/, "") };
}
