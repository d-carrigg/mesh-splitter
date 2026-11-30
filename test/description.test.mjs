import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

// plugin/DESCRIPTION.md is sent to OrcaCloud as the listing's description on every release
// (publish-orcacloud.yml, DESCRIPTION_FILE). OrcaCloud fails the publish when it breaks these rules
// (cloud.orcaslicer.com/wiki/#publish-from-github), so they fail here first.
const root = new URL("..", import.meta.url);
const DESCRIPTION = "plugin/DESCRIPTION.md";
const DOCS_SITE = "https://d-carrigg.github.io/mesh-splitter/";
const read = (f) => readFileSync(new URL(f, root), "utf8");
const links = (md) => [...md.matchAll(/(!?)\[[^\]]*\]\(([^)\s]+)\)/g)].map(([, bang, url]) => ({ image: !!bang, url }));

// Same ids MkDocs' toc extension gives headings: lowercase, punctuation dropped, spaces to dashes.
const slug = (h) => h.trim().toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/[\s-]+/g, "-");
function docsTarget(url) {
  const [path, anchor] = url.slice(DOCS_SITE.length).split("#");
  const page = path.replace(/\/$/, "") || "index";
  const file = [`docs/${page}.md`, `docs/${page}/index.md`].find((f) => existsSync(new URL(f, root)));
  if (!file) return `no docs page for ${url}`;
  if (!anchor) return null;
  const ids = read(file).replace(/```[\s\S]*?```/g, "").split("\n").filter((l) => /^#{1,6} /.test(l))
    .map((l) => slug(l.replace(/^#+ /, "").replace(/\{[^}]*\}\s*$/, "")));
  return ids.includes(anchor) ? null : `${file} has no section "#${anchor}" (${url})`;
}

test("the OrcaCloud description fits OrcaSlicer's limits", () => {
  const n = [...read(DESCRIPTION)].length;
  assert.ok(n >= 100 && n <= 10000, `${DESCRIPTION} is ${n} characters; OrcaCloud takes 100 to 10,000`);
});

test("the OrcaCloud description's images and links resolve", () => {
  const errors = [];
  for (const { image, url } of links(read(DESCRIPTION))) {
    if (/^https?:/.test(url)) continue;
    if (!image) errors.push(`${url}: OrcaCloud rewrites only image paths, so write other links as full URLs`);
    else if (!existsSync(new URL(url, new URL(DESCRIPTION, root)))) errors.push(`${url}: no such file next to ${DESCRIPTION}`);
  }
  assert.deepEqual(errors, []);
});

test("links to the docs site point at pages and sections that exist", () => {
  const errors = [];
  for (const f of [DESCRIPTION, "README.md", "app/llms.txt"]) {
    for (const { url } of links(read(f))) {
      const err = url.startsWith(DOCS_SITE) && docsTarget(url);
      if (err) errors.push(`${f}: ${err}`);
    }
  }
  assert.deepEqual(errors, []);
});
