// The examples the app's home screen offers: every examples/<name>/<name>_parts.3mf, found here so adding or removing
// an example folder needs no code change.
//   node examples/app_examples.mjs app/examples   copy them next to the page with index.json (the web app deploys)
import { readdirSync, existsSync, mkdirSync, copyFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT = "robot"; // shown first when it exists
export const partsFile = (name) => path.join(here, name, `${name}_parts.3mf`);
export function exampleNames() {
  return readdirSync(here, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(partsFile(d.name))).map((d) => d.name).sort();
}
export const exampleIndex = () => JSON.stringify({ default: DEFAULT, examples: exampleNames() });

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2]; mkdirSync(out, { recursive: true });
  for (const n of exampleNames()) copyFileSync(partsFile(n), path.join(out, `${n}_parts.3mf`));
  writeFileSync(path.join(out, "index.json"), exampleIndex() + "\n");
  console.log(`${out}: ${exampleNames().join(", ")}`);
}
