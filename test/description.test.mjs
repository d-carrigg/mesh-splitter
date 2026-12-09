import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";

// plugin/DESCRIPTION.md is sent to OrcaCloud as the listing's description on every release
// (publish-orcacloud.yml, DESCRIPTION_FILE). OrcaCloud fails the publish when it breaks these rules
// (cloud.orcaslicer.com/wiki/#publish-from-github), so they fail here first.
const root = new URL("..", import.meta.url);
const DESCRIPTION = "plugin/DESCRIPTION.md";
const DOCS_SITE = "https://d-carrigg.github.io/mesh-splitter/";
const read = (f) => readFileSync(new URL(f, root), "utf8");
const links = (md) => [...md.matchAll(/(!?)\[[^\]]*\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)].map(([, bang, url]) => ({ image: !!bang, url }));

// Same ids MkDocs' toc extension gives headings: lowercase, punctuation dropped, spaces to dashes.
const slug = (h) => h.trim().toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/[\s-]+/g, "-");
function docsTarget(url) {
  const [path, anchor] = url.slice(DOCS_SITE.length).split("#");
  const page = path.replace(/\/$/, "") || "index";
  const excluded = read("mkdocs.yml").match(/exclude_docs: \|\n((?: {2}.*\n)+)/)[1].split("\n").map((l) => l.trim()).filter(Boolean);
  const md = [`${page}.md`, `${page}/index.md`].find((f) => existsSync(new URL(`docs/${f}`, root)) && !excluded.some((x) => f === x || f.startsWith(x)));
  if (!md) return `no docs page for ${url}`;
  const file = `docs/${md}`;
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
    else if (!existsSync(new URL(url, new URL(DESCRIPTION, root))) || !statSync(new URL(url, new URL(DESCRIPTION, root))).isFile()) errors.push(`${url}: no such file next to ${DESCRIPTION}`);
  }
  assert.deepEqual(errors, []);
});

test("links to the docs site point at pages and sections that exist", () => {
  const errors = [];
  for (const f of [DESCRIPTION, "README.md", "app/llms.txt", "app/index.html", ".claude-plugin/plugin.json", "claude/skills/split-mesh/SKILL.md", "examples/README.md"]) {
    for (const [url] of read(f).matchAll(/https:\/\/d-carrigg\.github\.io\/mesh-splitter\/[^\s)"'<>`]*/g)) {
      const err = docsTarget(url);
      if (err) errors.push(`${f}: ${err}`);
    }
  }
  assert.deepEqual(errors, []);
});
