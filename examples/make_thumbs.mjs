// examples/<name>/<name>_thumb.png: the picture on each example's chip on the home screen, drawn by the app, so a
// first visit downloads only the example it shows. Run after adding or changing an example:
//   cd plugin && npm ci; cd .. && node examples/make_thumbs.mjs
import { writeFileSync } from "node:fs";
import { openApp } from "./app_page.mjs";
import { exampleNames, thumbFile } from "./app_examples.mjs";

const { page, close } = await openApp({ thumbs: false });
const names = exampleNames();
const thumbs = await page.evaluate(async (names) => {
  await new Promise((r) => { const t = setInterval(() => { if (names.every((n) => app.HOME.thumbs[n])) { clearInterval(t); r(); } }, 200); });
  return app.HOME.thumbs;
}, names);
await close();
for (const n of names) writeFileSync(thumbFile(n), Buffer.from(thumbs[n].split(",")[1], "base64"));
console.log(`thumbnails: ${names.join(", ")}`);
