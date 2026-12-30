// Run after `vite build`: the SDK's bundled code uses a few British spellings (a CSS class, two object keys) and
// this repository is written in American English (test/wording.test.mjs). Each is renamed everywhere it occurs in
// the page, so the code still matches itself. aria-labelledby is HTML's own attribute name and stays.
import { readFileSync, writeFileSync } from "node:fs";

const PAGE = new URL("./dist/index.html", import.meta.url);
const WORDS = [[/\bpk-pixel-centred\b/g, "pk-pixel-centered"], [/\bcentre\b/g, "center"], [/\bneighbours\b/g, "neighbors"]];
let page = readFileSync(PAGE, "utf8");
for (const [from, to] of WORDS) page = page.replace(from, to);
writeFileSync(PAGE, page);
