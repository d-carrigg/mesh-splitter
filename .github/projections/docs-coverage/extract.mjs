// Extractor for "docs-coverage": which app features the docs explain, and which have a screenshot.
//
// It reads the feature catalog cli-parity keeps (../cli-parity/catalog.json), so a feature added there is checked
// here too. Each feature's `docs` names the page and section that explain it ("transforms.md#stretch", a page in
// docs/features/ or docs/) and `docsText` a word the section must use. A feature is kept when the examined revision
// still has it (the same test cli-parity makes), and flagged when it has no docs page, its section is gone or never
// names it, or the section has no screenshot. Keyboard shortcuts and command line options need no screenshot.
import { readFileSync } from "node:fs";
import path from "node:path";
import { request, result } from "@githubnext/projections-sdk/extractor";

const PAGE = "app/index.html", MAIN = "app/main.js", CLI = "cli/split.mjs";
const catalog = JSON.parse(readFileSync(new URL("../cli-parity/catalog.json", import.meta.url), "utf8"));
const files = new Set(request.files());
const read = (f) => (files.has(f) ? readFileSync(path.join(request.root, f), "utf8") : "");

const entities = {};
if (request.subjectExists(PAGE)) {
  const page = read(PAGE), app = page + read(MAIN), cli = read(CLI);
  const ids = new Set([...page.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const menu = new Set([...app.matchAll(/\bit\("\w+", (?:"([^"]+)"|`([^`]+)`)/g)].map((m) => m[1] ?? m[2].replace(/\$\{[^}]*\}/g, "…")));
  const inApp = (a) => (a.startsWith("#") ? ids.has(a.slice(1)) : a.startsWith("menu:") ? menu.has(a.slice(5)) : app.includes(a.slice(5)));
  const inCli = (o) => o === "MESH" ? !!cli : new RegExp(`"?${o.slice(2)}"?: \\{ type:`).test(cli);

  for (const f of catalog.features) {
    const here = f.app.some(inApp);
    if (!here && !(f.cli ?? []).some(inCli)) continue;
    const needsImage = here && f.group !== "Keyboard shortcuts";
    const [file, anchor] = (f.docs ?? "").split("#");
    const doc = file && [`docs/features/${file}`, `docs/${file}`].find((p) => files.has(p));
    let data;
    if (!doc) data = { page: "None", status: "No docs page", flag: true };
    else {
      const section = sectionOf(read(doc), anchor);
      const where = { page: file, section: section ? section.title || "The whole page" : `#${anchor}, gone` };
      const image = !needsImage ? "Not needed" : section && /!\[|<img\b/.test(section.text) ? "Yes" : "No";
      const status = !section ? "Section is gone"
        : f.docsText && !names(section.text, f.docsText) ? "Section doesn't name it"
        : image === "No" ? "No screenshot" : "Documented";
      data = { ...where, image, status, ...(status !== "Documented" && { flag: true }) };
    }
    entities[`feature:${f.id}`] = { kind: "feature", label: f.label, data: { group: f.group, ...data },
      evidence: [{ kind: "file", source: doc || PAGE }] };
  }
}
result({ entities });

// Whether the text uses the word or phrase, in any case, as a whole word ("Enter", not "center").
function names(text, words) {
  const edge = (c) => (/\w/.test(c) ? "\\b" : "");
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`${edge(words[0])}${escaped}${edge(words.at(-1))}`, "i").test(text);
}

// The section a GitHub heading anchor names: its title and its text up to the next heading of the same or a higher
// level. No anchor: the whole page. Null when no heading has that anchor.
function sectionOf(md, anchor) {
  const lines = md.split(/\r?\n/);
  if (!anchor) return { title: "", text: md };
  const slug = (t) => t.trim().toLowerCase().replace(/[^\w\- ]/g, "").replace(/ /g, "-");
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^```/.test(lines[i])) fence = !fence;
    const h = !fence && lines[i].match(/^(#{1,6})\s+(.*)$/);
    if (!h || slug(h[2]) !== anchor) continue;
    let j = i + 1, inner = false;
    for (; j < lines.length; j++) {
      if (/^```/.test(lines[j])) inner = !inner;
      const k = !inner && lines[j].match(/^(#{1,6})\s/);
      if (k && k[1].length <= h[1].length) break;
    }
    return { title: h[2].trim().replace(/…$/, ""), text: lines.slice(i, j).join("\n") };
  }
  return null;
}
