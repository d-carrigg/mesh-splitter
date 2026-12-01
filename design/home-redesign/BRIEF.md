# Mesh Splitter home screen redesign: shared brief

Goal: a rendered mockup of a redesigned welcome/home screen (the empty state before a model is loaded). Exploration only.

## Current screen
- Markup: `app/index.html` lines ~90-110 (`#drop`, `#welcome`, `#welcomeFoot`). Styles: `app/styles.css` (tokens on `:root`, lines 2-4; welcome rules ~169-178).
- Today: flat gray canvas (#5C5C63), dashed drop border, centered "Welcome to Mesh Splitter", tagline, "Drop an STL or 3MF here", an "Open…" button, a lock line about local processing, links (OrcaSlicer plugin, Docs, Claude Code plugin, GitHub), and an official-build line. The owner calls it "bland and boring".
- Same page runs as a hosted web app (with a top app bar) and as a tab inside OrcaSlicer (the plugin owns only the area below Orca's tab bar). In the plugin there is also a "From plate" action (take the model currently on Orca's plate) and the page is ~1280x760.

## Product facts (do not invent features)
- Splits one mesh (STL or 3MF) into color-coded parts automatically on load; then you adjust (rename, recolor/assign filament, move/rotate/scale parts, connectors per seam, split to fit plates) and print: export a multi-part 3MF or "Send to Orca".
- Runs locally in the browser; nothing is uploaded unless the user turns on optional AI part naming (cloud providers or local LM Studio/Ollama).
- Also has a command line and a Claude Code plugin (secondary; never the headline).
- Product north star: Apple-like "click, adjust, print" for normal users. Fewest steps.
- Wording rules: American English. NEVER describe Mesh Splitter as made for AI-generated models/figures. It is a general mesh-splitting tool.
- Keep: drop + Open as the primary action, the local-processing reassurance, the official-build line, links to docs/plugin/GitHub (can be restyled/moved).
- Allowed additions: images, GIFs, example models to try, recent files, drag-and-drop affordances, color changes, new layout. Keep it buildable later (plain HTML/CSS/JS; three.js is available in `plugin/node_modules/three` after `cd plugin && npm ci`).

## Real assets you can use (relative to repo root)
- `docs/screenshot.png` (curling figure split into parts), `docs/supercut.gif`, `docs/demo.gif`, `docs/icon.png`, `docs/assets/logo.png`, `plugin/icon.webp`.
- Example renders: `docs/examples/img/*.png` (bear, robot, rocket...). Example models: `examples/` (bear, robot, rocket STL/3MF).
- Orca's real colors: canvas #5C5C63, bed #4B4B53, toolbar #42454B, panels #39393D, inputs #404046, buttons #46464E, accent teal #009688 / #26A69A, text #EFEFF0 / #B2B3B5.

## Output
- Your folder: `design/home-redesign/<NN-slug>/`. Put `index.html` there (self-contained; reference assets with relative paths like `../../../docs/screenshot.png`, or copy them into your folder). No network/CDN: the sandbox blocks cdn.jsdelivr.net; use local files only.
- Render with Playwright (preinstalled: `require('playwright')`, `chromium.launch()` needs no options; do NOT install playwright). Run node from your folder or the scratchpad, not with a new playwright install.
- Screenshots (deviceScaleFactor 2):
  - `web.png`: web app, viewport 1600x1000.
  - `plugin.png`: the OrcaSlicer plugin tab version, viewport 1280x760 (no app bar; include "From plate").
- Look at your own screenshots with the Read tool and iterate until it looks polished: no overlapping text, no clipped elements, no broken images, consistent spacing.
- Do NOT edit anything outside your folder. No git commands. No app code changes.
- Final report (short): direction name, 3-5 bullets of what's new, paths to both PNGs.

## Round 2 (Darin liked 01-orca-native and 05-live-3d best)
New directions combine those two. Start by reading `01-orca-native/index.html` and `05-live-3d/index.html` and viewing their web.png/plugin.png; reuse their code (Orca colors, plate, three.js loader, example data) rather than starting over. Output folders: `r2-06-.../`, `r2-07-.../`, `r2-08-.../`. Serve from the repo root with a small local HTTP server for three.js (see 05); launch Chromium with `--use-angle=swiftshader --enable-unsafe-swiftshader`; freeze the animation for screenshots mid-explode.
