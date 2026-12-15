// Renders plugin/DESCRIPTION.md as the OrcaCloud plugin page will show it after the next release, so the whole
// listing can be checked before it is published (publish-orcacloud.yml sends the file on every release).
// Images load from their repo paths, as OrcaCloud loads them from the release commit.
//   node plugin/preview_description.mjs [version]   ->  plugin/dist/description-preview.html
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { marked } from "marked";

const here = new URL(".", import.meta.url);
const read = (f) => readFileSync(new URL(f, here), "utf8");
const version = process.argv[2] ?? "next release";
const dist = new URL("dist/", here);

// Paths in DESCRIPTION.md are relative to plugin/; the preview sits in plugin/dist/.
const renderer = new marked.Renderer();
const image = renderer.image.bind(renderer);
renderer.image = (token) => image({ ...token, href: /^[a-z]+:/i.test(token.href) ? token.href : `../${token.href}` });
const body = marked.parse(read("DESCRIPTION.md"), { renderer, gfm: true });

const side = [
  ["Version", version],
  ["Security", "Low risk"],
  ["Plugin type", "Script"],
  ["Supported OS", "All"],
  ["Compatible OrcaSlicer version", "2.5.0 and later"],
  ["Tags", "multi-material · segmentation · utility"],
].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Mesh Splitter ${version}: OrcaCloud listing preview</title>
<style>
  body { margin: 0; background: #0b1220; color: #e6e9ef; font: 17px/1.75 system-ui, "Segoe UI", sans-serif; }
  header { display: flex; align-items: center; gap: 20px; padding: 32px 56px 24px; }
  header img { width: 72px; height: 72px; border-radius: 12px; }
  header h1 { margin: 0; font-size: 44px; }
  .note { margin: 0 56px 16px; color: #8b95a7; font-size: 13px; }
  main { display: grid; grid-template-columns: minmax(0, 1fr) 460px; gap: 32px; padding: 0 56px 56px; }
  article { background: #111a2b; border-radius: 16px; padding: 28px; }
  article img { max-width: 100%; }
  article a { color: #e6e9ef; text-decoration-color: #19c2a6; text-underline-offset: 4px; }
  article h2 { font-size: 26px; margin-top: 32px; }
  article blockquote { margin: 0 0 16px; padding: 4px 20px; border-left: 4px solid #19c2a6; background: #16233a; border-radius: 0 8px 8px 0; }
  aside { background: #111a2b; border-radius: 16px; padding: 28px; align-self: start; }
  dt { color: #8b95a7; text-transform: uppercase; letter-spacing: .06em; font-size: 14px; margin-top: 16px; }
  dd { margin: 0; }
</style></head><body>
<header><img src="../icon.webp" alt=""><h1>Mesh Splitter</h1></header>
<p class="note">Preview of plugin/DESCRIPTION.md as the listing after release ${version}. Layout approximates OrcaCloud; the side panel shows sample values.</p>
<main><article>${body}</article><aside><dl>${side}</dl></aside></main>
</body></html>
`;
mkdirSync(dist, { recursive: true });
writeFileSync(new URL("description-preview.html", dist), html);
console.log(new URL("description-preview.html", dist).pathname);
