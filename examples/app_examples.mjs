// The examples the app's home screen offers: every examples/<name>/<name>_parts.3mf, found here so adding or removing
// an example folder needs no code change.
//   node examples/app_examples.mjs app/examples   copy them next to the page with index.json (the web app deploys)
import { readdirSync, existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT = "robot"; // shown first when it exists
export const partsFile = (name) => path.join(here, name, `${name}_parts.3mf`);
export const thumbFile = (name) => path.join(here, name, `${name}_thumb.png`); // make_thumbs.mjs
export function exampleNames() {
  return readdirSync(here, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(partsFile(d.name))).map((d) => d.name).sort();
}
// thumbs: each example's chip picture as a data URL, so the page needn't download every example to draw them
export function exampleIndex({ thumbs = true } = {}) {
  const names = exampleNames(), pics = {};
  if (thumbs) for (const n of names) if (existsSync(thumbFile(n))) pics[n] = `data:image/png;base64,${readFileSync(thumbFile(n)).toString("base64")}`;
  return JSON.stringify({ default: DEFAULT, examples: names, thumbs: pics });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2]; mkdirSync(out, { recursive: true });
  for (const n of exampleNames()) copyFileSync(partsFile(n), path.join(out, `${n}_parts.3mf`));
  writeFileSync(path.join(out, "index.json"), exampleIndex() + "\n");
  console.log(`${out}: ${exampleNames().join(", ")}`);
}
