#!/usr/bin/env node
// Mesh Splitter on the command line. Uses app/core.js, the same splitting code as the browser app and the
// OrcaSlicer plugin, so a split made here matches one made there with the same settings.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DOMParser } from "@xmldom/xmldom";
import * as core from "../app/core.js";
import ORCA_X1C, { FILAMENT_KEYS } from "../app/orca-x1c.js";

// Release binaries (bun build --compile) get the version baked in with --define; from source it's read from pyproject.toml.
const VERSION = typeof MESH_SPLITTER_VERSION !== "undefined" ? MESH_SPLITTER_VERSION : (() => {
  try { return fs.readFileSync(new URL("../pyproject.toml", import.meta.url), "utf8").match(/^version = "(.+)"/m)[1]; } catch { return "dev"; }
})();

const HELP = `Split a mesh into parts without opening the app.

Usage:
  mesh-splitter split MESH [method] [outputs] [options]
  ("split" is optional: node cli/split.mjs MESH ... and the Claude Code plugin's run.mjs MESH ... work the same)

MESH is an .stl or .3mf file.

Method (pick one; default --auto):
  --auto [N]            auto split into N parts (2-32); without N the count is picked from the creases
  --shells              one part per separate shell
  --seeds FILE          grow parts from seed points (JSON, see below)
  --session FILE        apply a .split.json saved from the app (Export > Save session)

Combine and rename (after the method, any number of times):
  --merge "NAME=A,B"    join parts A and B (by name, such as "Part 3") into one part called NAME;
                        with one part it just renames it: --merge "Head=Part 3"

Cut and print on plates (after merges):
  --cut "PART:AXIS=MM"  cut a part in two along a plane across X, Y or Z at MM (mesh coordinates), the app's Cut
                        tool: --cut "Body:z=120". The pieces are "PART 1" (below) and "PART 2". Any number of times
  --fit-plate [MM]      Split to fit: cut each part too big for an MM bed (default 256, a Bambu Lab X1 / P1) where
                        it's narrowest, lay the pieces flat and pack them on plates. Writes MESH_plates.3mf, or the --plates FILE
  --plates FILE         plates 3MF: each part (piece) on its own, laid flat and packed on plates, with OrcaSlicer's
                        Bambu Lab X1 Carbon / Generic PLA settings, so OrcaSlicer and Bambu Studio open it as a
                        project with the plates as laid out. Connectors aren't added on the command line yet

Outputs (default: MESH_parts.3mf next to MESH):
  -o, --out FILE        multi-part 3MF: one object, one part per split part with its filament slot
  --painted FILE        painted 3MF: one mesh, each face painted with its part's filament slot
  --stl DIR             one closed STL per part
  --merged FILE         all parts in one STL (each part closed, so the cut caps stay inside where parts touch)
  --save-session FILE   .split.json to open in the app and keep editing
  --report FILE         JSON summary: the mesh's bounds and each part's name, filament, faces, bounds and center

Options:
  --crease DEG          crease step, the app's Crease slider (default ${core.DEFAULTS.step})
  --denoise N           concavity smoothing passes, the app's Denoise slider (default ${core.DEFAULTS.smooth})
  --filaments N         the printer has N filament slots (1-16, e.g. 4 for one AMS): number the parts 1..N,
                        reusing slots when there are more parts than slots. Replaces slots from seeds or a session
  -q, --quiet           print nothing but errors
  -v, --version         print the version
  -h, --help

Seeds file: a list of parts, each with seed points (x, y, z in the mesh's units) and/or face indices:
  [{ "name": "Head", "filament": 2, "points": [[0, 0, 40]] },
   { "name": "Body", "points": [[0, 0, 10], [0, 5, 0]] }]
Each point picks the nearest face. Parts without a filament get the next free slot.
Existing output files are replaced; the log says "Replaced" for those.`;

const fail = (msg) => { console.error(`mesh-splitter: ${msg}`); process.exit(1); };

export function main(argv) {
  if (argv[0] === "split") argv = argv.slice(1);
  // --auto takes an optional count: a bare "--auto" followed by a non-number means "pick the count"
  const ai = argv.indexOf("--auto");
  if (ai >= 0 && !/^\d+$/.test(argv[ai + 1] ?? "")) argv = [...argv.slice(0, ai + 1), "0", ...argv.slice(ai + 1)];
  const fi = argv.indexOf("--fit-plate"); // likewise --fit-plate [MM]
  if (fi >= 0 && !/^\d+(\.\d+)?$/.test(argv[fi + 1] ?? "")) argv = [...argv.slice(0, fi + 1), "256", ...argv.slice(fi + 1)];
  let a;
  try {
    a = parseArgs({
      args: argv, allowPositionals: true, options: {
        auto: { type: "string" }, shells: { type: "boolean" }, seeds: { type: "string" }, session: { type: "string" },
        out: { type: "string", short: "o" }, painted: { type: "string" }, stl: { type: "string" }, merged: { type: "string" },
        "save-session": { type: "string" }, report: { type: "string" }, merge: { type: "string", multiple: true }, cut: { type: "string", multiple: true },
        "fit-plate": { type: "string" }, plates: { type: "string" }, crease: { type: "string" }, denoise: { type: "string" }, filaments: { type: "string" },
        quiet: { type: "boolean", short: "q" }, version: { type: "boolean", short: "v" }, help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) { fail(`${e.message}\nRun with --help for usage.`); }
  const o = a.values;
  if (o.version) { console.log(`mesh-splitter ${VERSION}`); return; }
  if (o.help || !a.positionals.length) { console.log(HELP); return; }
  if (a.positionals.length > 1) fail(`one mesh at a time (got ${a.positionals.join(", ")})`);
  const log = o.quiet ? () => {} : (...m) => console.log(...m);
  const methods = ["auto", "shells", "seeds", "session"].filter((k) => o[k] !== undefined);
  if (methods.length > 1) fail(`pick one method, not ${methods.map((m) => "--" + m).join(" and ")}`);
  const step = o.crease !== undefined ? +o.crease : core.DEFAULTS.step;
  const smooth = o.denoise !== undefined ? Math.round(+o.denoise) : core.DEFAULTS.smooth;
  if (!(step >= 0 && step <= 90)) fail("--crease must be a number of degrees from 0 to 90");
  if (!(smooth >= 0 && smooth <= 50)) fail("--denoise must be a whole number from 0 to 50");
  const nFil = o.filaments !== undefined ? +o.filaments : 0;
  if (o.filaments !== undefined && !(Number.isInteger(nFil) && nFil >= 1 && nFil <= 16)) fail("--filaments N must be a whole number from 1 to 16");

  const k = +(o.auto ?? 0);
  if (k && (k < 2 || k > 32 || !Number.isInteger(k))) fail("--auto N must be a whole number from 2 to 32");
  const file = a.positionals[0];
  if (!fs.existsSync(file)) fail(`${file}: no such file`);
  const S = load(file), loadedFaces = S.nF;
  log(`${path.basename(file)}: ${S.nF.toLocaleString()} faces, ${S.G.shells} shell${S.G.shells > 1 ? "s" : ""}`);
  if (S.refined) log(`  split long edges: +${S.refined.toLocaleString()} faces, so the creases show`);
  if (S.flipped) log(`  turned ${S.flipped} inside-out shell${S.flipped > 1 ? "s" : ""} right side out`);

  const opts = { step, smooth };
  try {
    if (o.shells) core.splitShells(S);
    else if (o.seeds) seedSplit(S, JSON.parse(read(o.seeds, "utf8")), opts);
    else if (o.session) applySession(S, read(o.session, "utf8"), log);
    else core.autoSplit(S, +(o.auto ?? 0), opts);
    for (const m of o.merge ?? []) merge(S, m);
    for (const c of o.cut ?? []) cut(S, c, log);
  } catch (e) { fail(e.message); }
  const bedW = o["fit-plate"] !== undefined ? +o["fit-plate"] : 256;
  if (!(bedW >= 50 && bedW <= 1000)) fail("--fit-plate MM must be a bed size from 50 to 1000 mm");
  const bed = bedW === 256 ? core.X1_BED : { ...core.X1_BED, w: bedW, d: bedW, exclude: [] };
  if (o["fit-plate"] !== undefined) {
    if (core.partCounts(S)[0]) { // unassigned faces print as one more part
      const k = S.parts.length; S.parts.push(core.newPart(S, { name: S.parts.length > 1 ? "Rest" : S.name }));
      for (let f = 0; f < S.nF; f++) if (S.labels[f] === 0) S.labels[f] = k;
    }
    // the filaments the pieces will use, for the prime tower's room: --filaments N numbers them 1..N
    const cnt0 = core.partCounts(S), had = S.parts.filter((p, i) => i > 0 && cnt0[i] > 0);
    const r = core.splitToFit(S, core.towerBed(bed, nFil ? Math.min(nFil, Math.max(had.length, 2)) : new Set(had.map((p) => p.filament)).size));
    log(`Split to fit a ${bedW} mm bed: ${r.cuts.length} cut${r.cuts.length === 1 ? "" : "s"}`);
    for (const i of r.left) console.error(`Warning: ${S.parts[i].name} still doesn't fit the bed: cut it with --cut`);
  }

  const cnt = core.partCounts(S), used = S.parts.map((p, i) => [p, i]).filter(([p, i]) => cnt[i] > 0 || (i > 0 && p.solid));
  const auto = !o.seeds && !o.session;
  if (nFil) used.forEach(([p], j) => { p.filament = (j % nFil) + 1; });
  else if (auto && o.merge?.length) used.forEach(([p], j) => { p.filament = Math.min(j + 2, 16); }); // no gaps left by merged parts
  const nF = S.tri.length / 3;
  log(`${used.length} part${used.length > 1 ? "s" : ""}${nF !== loadedFaces ? ` (${nF.toLocaleString()} faces: cutting along the part boundaries added ${(nF - loadedFaces).toLocaleString()})` : ""}:`);
  for (const [p, i] of used) log(`  ${p.name.padEnd(16)} filament ${String(p.filament).padStart(2)}  ${cnt[i].toLocaleString()} faces`);
  if (!o.cut?.length && o["fit-plate"] === undefined) slotWarnings(used, nFil, o.quiet); // cut pieces share their part's slot

  const outs = ["out", "painted", "stl", "merged", "save-session", "report", "plates"].some((k) => o[k] !== undefined);
  const base = path.join(path.dirname(file), S.name);
  const fit = o["fit-plate"] !== undefined;
  write(o.out ?? (outs || fit ? null : `${base}_parts.3mf`), () => core.parts3MF(S.name, soups(S, used)).out, log);
  write(o.painted, () => core.painted3MF(S.name, S, (f) => S.parts[S.labels[f]].filament, S.tri === S.mesh0[1] ? S.source : null), log);
  write(o.merged, () => core.stlBinary(concat(soups(S, used).map((p) => p.soup))), log);
  write(o["save-session"], () => core.encodeSession(S, S.reps), log);
  write(o.report, () => JSON.stringify(report(S, used, cnt), null, 2) + "\n", log);
  if (o.stl) {
    const names = new Set();
    for (const p of soups(S, used)) {
      let nm = `${core.safeName(S.name)}_${core.safeName(p.name)}`; while (names.has(nm.toLowerCase())) nm += "_"; names.add(nm.toLowerCase()); // case-insensitive file systems
      write(path.join(o.stl, `${nm}.stl`), () => core.stlBinary(p.soup), log);
    }
  }
  // last: a piece that fits no plate stops here, after the other outputs are written
  write(o.plates ?? (fit ? `${base}_plates.3mf` : null), () => plates(S, used, bed, log, fit), log);
}

// --cut "PART:AXIS=MM": the Cut tool. PART 1 is the piece below the plane, PART 2 the piece above.
const CUT_BAD = "this cut can't leave both pieces solid here (it runs where a seam or an earlier cut meets it). Move it, or cut across another axis";
function cut(S, spec, log) {
  const m = spec.match(/^(.+):\s*([xyzXYZ])\s*=\s*(-?(?:\d+\.?\d*|\.\d+))$/);
  if (!m) throw new Error(`--cut "${spec}": expected PART:AXIS=MM, such as "Body:z=120"`);
  const i = S.parts.findIndex((p, j) => j > 0 && p.name === m[1].trim());
  if (i < 0) throw new Error(`--cut "${spec}": no part named "${m[1].trim()}" (parts: ${S.parts.slice(1).map((p) => p.name).join(", ")})`);
  const ax = "xyz".indexOf(m[2].toLowerCase()), n = [0, 0, 0]; n[ax] = 1;
  const pl = { n, d: +m[3] }, name = S.parts[i].name;
  const k = core.checkedCut(S, i, pl);
  if (k === -1) throw new Error(`--cut "${spec}": the plane misses ${name}`);
  if (k === -3) throw new Error(`--cut "${spec}": a piece would be thinner than ${core.MIN_CUT} mm. Move the plane further into ${name}`);
  if (k < 0) throw new Error(`--cut "${spec}": ${CUT_BAD}`);
  S.parts[i].name = `${name} 1`; S.parts[k].name = `${name} 2`;
  log(`Cut ${name} across ${m[2].toUpperCase()} at ${m[3]}`);
}

// The plates 3MF: each part on its own, laid flat and packed on plates (core.packPlates), with OrcaSlicer's X1C settings.
function plates(S, used, bed, log, fit) {
  const pieces = soups(S, used), P = core.packPlates(pieces.map((p) => ({ v: p.soup, filament: p.filament })), bed);
  if (P.crowded.length) throw new Error(`--plates: ${P.crowded.map((k) => pieces[k].name).join(", ")} fit${P.crowded.length > 1 ? "" : "s"} the bed but not beside the prime tower that ${P.tower} filaments need: use fewer with --filaments, or a bigger bed`);
  if (P.left.length) throw new Error(`--plates: ${P.left.map((k) => pieces[k].name).join(", ")} fit${P.left.length > 1 ? "" : "s"} no plate: cut ${P.left.length > 1 ? "them" : "it"} with --cut${fit ? "" : ", or use --fit-plate"}`);
  const list = [];
  P.plates.forEach((pl, k) => pl.forEach((q) => list.push({ name: pieces[q.k].name, filament: pieces[q.k].filament, soup: core.placeSoup(q.v, q.R, q.t), plate: k })));
  const top = Math.max(1, ...list.map((p) => p.filament));
  log(`${list.length} piece${list.length === 1 ? "" : "s"} on ${P.plates.length} plate${P.plates.length === 1 ? "" : "s"}`);
  return core.plates3MF(S.name, list, { bed, settings: core.withFilaments(ORCA_X1C, FILAMENT_KEYS, top) }).out;
}

// Parts that share a filament slot print in the same filament: say so, unless --filaments asked for it.
function slotWarnings(used, nFil, quiet) {
  const by = new Map();
  for (const [p] of used) by.set(p.filament, [...(by.get(p.filament) ?? []), p.name]);
  const shared = [...by].filter(([, names]) => names.length > 1);
  if (!shared.length) return;
  if (nFil) { if (!quiet) console.error(`Note: ${used.length} parts on ${nFil} filament slots, so some parts share a slot. Change a part's filament in the slicer if two neighbors match.`); return; }
  for (const [f, names] of shared) console.error(`Warning: ${names.join(", ")} all use filament ${f}${f === 16 ? " (16 is the last slot)" : ""}. Use --merge to combine parts, or --filaments N to number them for your printer.`);
}

// --merge "NAME=A,B,...": relabel parts B... into A, then call A NAME. Names are matched before any rename in this call.
function merge(S, spec) {
  const eq = spec.indexOf("=");
  const name = spec.slice(0, eq).trim(), list = spec.slice(eq + 1).split(",").map((t) => t.trim()).filter(Boolean);
  if (eq < 1 || !name || !list.length) throw new Error(`--merge "${spec}": expected NAME=PART[,PART...]`);
  const idx = list.map((t) => {
    const i = S.parts.findIndex((p, j) => j > 0 && p.name === t);
    if (i < 0) throw new Error(`--merge "${spec}": no part named "${t}" (parts: ${S.parts.slice(1).map((p) => p.name).join(", ")})`);
    return i;
  });
  const [keep, ...rest] = [...new Set(idx)], gone = new Set(rest);
  if (!core.mergeSolids(S, [keep, ...rest])) throw new Error(`--merge "${spec}": those parts don't join into one closed part (merge pieces that share a whole cut face, or a part that lies within one piece's cuts)`);
  for (let f = 0; f < S.nF; f++) if (gone.has(S.labels[f])) S.labels[f] = keep;
  for (const i of gone) { S.parts[i].seeds = []; delete S.parts[i].solid; }
  if (S.parts.some((p, j) => j !== keep && !gone.has(j) && p.name === name)) throw new Error(`--merge "${spec}": another part is already called "${name}"`);
  S.parts[keep].name = name;
  if (gone.has(S.active)) S.active = keep;
  core.dropEmptyParts(S);
}

// Bounds and center of the whole mesh and of each part, so a script (or Claude) can tell the parts apart.
function report(S, used, cnt) {
  const r3 = (v) => v.map((x) => Math.round(x * 100) / 100);
  const box = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], sum: [0, 0, 0], n: 0 });
  const all = box(), per = new Map(used.map(([, i]) => [i, box()]));
  for (let f = 0; f < S.tri.length / 3; f++) {
    const b = per.get(S.labels[f]);
    for (let c = 0; c < 3; c++) {
      const v = S.tri[3 * f + c];
      for (const t of b ? [all, b] : [all]) for (let k = 0; k < 3; k++) {
        const x = S.pos[3 * v + k];
        if (x < t.min[k]) t.min[k] = x; if (x > t.max[k]) t.max[k] = x; t.sum[k] += x;
      }
      all.n++; if (b) b.n++;
    }
  }
  const out = (t) => ({ min: r3(t.min), max: r3(t.max), size: r3(t.max.map((x, k) => x - t.min[k])), center: r3(t.sum.map((x) => x / t.n)) });
  return {
    file: S.name, faces: S.tri.length / 3, shells: S.G.shells, ...out(all),
    parts: used.map(([p, i]) => ({ name: p.name, filament: p.filament, faces: cnt[i], ...out(per.get(i)) })),
  };
}

function read(f, enc) { try { return fs.readFileSync(f, enc); } catch (e) { fail(`${f}: ${e.code === "ENOENT" ? "no such file" : e.message}`); } }

function load(file) {
  const buf = read(file), ext = path.extname(file).toLowerCase();
  let raw;
  try {
    if (ext === ".stl") { const pos = core.parseSTL(buf); raw = { pos, tri: core.soupIndex(pos), source: { type: "stl" } }; }
    else if (ext === ".3mf") raw = core.parse3MF(buf, (t) => new DOMParser().parseFromString(t, "application/xml"));
    else fail(`${file}: only .stl and .3mf are supported`);
  } catch (e) { fail(`${file}: ${e.message}`); }
  return core.newSplit(path.basename(file), raw);
}

// The face nearest to a point: distance to the triangle itself, not its center, so a point on a big flat face
// (CAD-style meshes with long thin triangles) doesn't pick a small face nearby whose center happens to be closer.
function nearestFace(S, p) {
  let best = -1, bd = Infinity;
  for (let f = 0; f < S.nF; f++) {
    const d = triDist2(p, ...[0, 1, 2].map((c) => { const v = S.tri[3 * f + c]; return [S.pos[3 * v], S.pos[3 * v + 1], S.pos[3 * v + 2]]; }));
    if (d < bd) { bd = d; best = f; }
  }
  return best;
}
// Squared distance from point p to triangle abc (closest-point regions, Ericson, Real-Time Collision Detection 5.1.5).
function triDist2(p, a, b, c) {
  const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const at = (o, u, s, w, t) => [o[0] + u[0] * s + w[0] * t, o[1] + u[1] * s + w[1] * t, o[2] + u[2] * s + w[2] * t];
  const d2 = (q) => { const d = sub(p, q); return dot(d, d); };
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2_ = dot(ac, ap);
  if (d1 <= 0 && d2_ <= 0) return d2(a);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return d2(b);
  const vc = d1 * d4 - d3 * d2_;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return d2(at(a, ab, d1 / (d1 - d3), ac, 0));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return d2(c);
  const vb = d5 * d2_ - d1 * d6;
  if (vb <= 0 && d2_ >= 0 && d6 <= 0) return d2(at(a, ab, 0, ac, d2_ / (d2_ - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return d2(at(b, sub(c, b), w, ab, 0)); }
  const den = 1 / (va + vb + vc);
  return d2(at(a, ab, vb * den, ac, vc * den));
}

function seedSplit(S, spec, opts) {
  const list = Array.isArray(spec) ? spec : spec?.parts;
  if (!Array.isArray(list) || !list.length) throw new Error("seeds file: expected a list of parts");
  const taken = new Set(list.map((q) => q.filament).filter((f) => f !== undefined)); // explicit slots first
  for (const [n, q] of list.entries()) {
    const seeds = [];
    for (const pt of q.points || []) {
      if (!Array.isArray(pt) || pt.length !== 3 || pt.some((v) => !Number.isFinite(+v))) throw new Error(`seeds file, part ${n + 1}: a point must be [x, y, z]`);
      seeds.push(nearestFace(S, pt.map(Number)));
    }
    for (const f of q.faces || []) {
      if (!Number.isInteger(f) || f < 0 || f >= S.nF) throw new Error(`seeds file, part ${n + 1}: face ${f} is not in the mesh (0-${S.nF - 1})`);
      seeds.push(f);
    }
    if (!seeds.length) throw new Error(`seeds file, part ${n + 1}: no points or faces`);
    const o = { seeds: [...new Set(seeds)] };
    if (q.name) o.name = String(q.name);
    if (q.filament !== undefined) {
      if (!Number.isInteger(q.filament) || q.filament < 1 || q.filament > 16) throw new Error(`seeds file, part ${n + 1}: filament must be 1-16`);
      o.filament = q.filament;
    } else {
      let f = 2; while (f < 16 && (taken.has(f) || S.parts.some((p, i) => i > 0 && p.filament === f))) f++;
      o.filament = f;
    }
    S.parts.push(core.newPart(S, o));
  }
  core.segmentFromSeeds(S, opts);
  core.dropEmptyParts(S);
}

function applySession(S, txt, log) {
  const d = core.decodeSession(txt, S.mesh0[1].length / 3, S.coarse);
  S.labels = d.labels; S.parts = d.parts; S.reps = Object.fromEntries(d.reps.map((r) => [r.id, r]));
  if (d.mesh) core.setMesh(S, d.mesh.pos, d.mesh.tri);
  const moved = S.parts.filter((p, i) => i > 0 && (p.rep || (p.xf && !(p.xf.s.every((v) => v === 1) && p.xf.r.every((v) => v === 0) && p.xf.t.every((v) => v === 0)))));
  if (moved.length) log(`Note: ${moved.map((p) => p.name).join(", ")} moved or replaced in the app; written here in the original position and shape.`);
}

// Closed triangle soup per part: its faces plus caps over the cut openings (a recess gets a skin, see core.pocketShell).
function soups(S, used) {
  const pockets = new Map();
  return used.map(([p, i]) => ({ name: p.name, filament: p.filament, soup: core.closedPart(S, i, pockets) }));
}
function concat(arrs) { const v = new Float32Array(arrs.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of arrs) { v.set(a, o); o += a.length; } return v; }

function write(file, make, log) {
  if (!file) return;
  let existed = false;
  try {
    const data = make();
    existed = fs.existsSync(file);
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.writeFileSync(file, data);
  } catch (e) { fail(`${file}: ${e.message}`); }
  log(`${existed ? "Replaced" : "Wrote"} ${file}`);
}

main(process.argv.slice(2));
