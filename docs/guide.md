# Docs

Open a model, split it, change the parts you want, and send it back to your slicer. Every edit can be undone with **Ctrl+Z**.

## Install

- **OrcaSlicer 2.5:** subscribe to **Mesh Splitter** on the [OrcaCloud Plugin Hub](https://cloud.orcaslicer.com/app/plugins/plugin-hub). Or download `mesh_splitter_any.whl` from the [latest release](https://github.com/d-carrigg/mesh-splitter/releases/latest), open **Plugins**, click the arrow next to **Browse plugins**, then **Install local plugin**. Tick **Activate** and allow writing to Downloads. A **Mesh Splitter** tab appears next to Prepare / Preview, lists the objects on your plate, and opens a single object by itself.
- **Browser:** open [splitmesh.carrigg.dev](https://splitmesh.carrigg.dev). Your model is split in your browser and is never uploaded. To run it on your own computer, install [uv](https://docs.astral.sh/uv/getting-started/installation/) and run `uv run mesh-splitter` in the repo folder; it opens at `http://127.0.0.1:8766/app/`.
- **Command line** and **Claude Code:** see [Command line](#command-line) and [Claude Code](claude-code.md).

## Split

### Auto split

A single-shell mesh is auto split as soon as it opens. Cuts land on concave creases (the valleys where an arm meets a body), so each part is a smooth piece of surface.

![One shell before, 11 parts after auto split](features/img/auto-split.png)

To split again, click **Split** in the toolbar (or press **A**). Set **Parts**, or leave it empty to pick the count from the creases. **Only inside the selected part** splits just that part. For soft, rounded models (a plush toy), lower **Crease** below 2 so softer creases count.

### Split by shells

One part per disconnected piece of the mesh, for files that already hold separate bodies, such as a multi-color tile. Click **Split**, pick **Shells**, then **Split by shells**.

![A curling sheet tile in one file, then one part per shell](features/img/shells.png)

### Seeds and Add part

Pick exactly where each part is. Each seed grows across the surface until it meets a crease or another part.

- **Seeds (S):** click the model once per part, then **Grow from seeds**. With a part selected, a click adds another seed to it. **Alt+click** removes the nearest seed.
- **Add part (+ above the parts list):** click the model where the new part is, click **Point** for any area it missed, drag **Crease** to grow it more or less, then **Done**.

![Adding the eyes as one part: two points, then Done](features/img/add-part.png)

## Edit parts

Each part gets its own color and filament slot. Select a part to change its name, color and filament in the sidebar's **Part** section.

### Fill

Select the part that should grow, press **F**, and click a region. It floods into the part and stops at creases sharper than **Fill stop angle**.

![Fill: the eye joins the selected body](features/img/fill.png)

### Brush

Select the part, press **B**, and drag over the model. **Pen size** sets the width; hold **Shift** to erase.

### Merge

Click the part to keep, **Shift+click** the others, then click **Merge** above the parts list. **Del** removes a part and gives its faces to the neighboring part.

### Delete geometry

**Shift+Del** (or right-click > **Delete geometry, close holes**) removes a part's faces from the model itself, such as a broom handle you will print separately. Each hole it leaves is closed with a patch that follows the neighbor's surface.

![The broom handle deleted: holes left open, then closed](features/img/delete-geometry.png)

### Replace with…

Right-click a part > **Replace with…** and pick an STL or 3MF. The replacement keeps the part's name and filament slot.

- Made from the same model (the same eyes edited in another program): it stays exactly in place.
- Anything else: it's lined up on the old part's cut. **fit** scales it to the old part's length, **embed** sinks it a few mm so the slicer fuses them, and **Flip**, **Roll 90°** and **Pick joint** change how it attaches.

![The eyes picked as one part, then replaced with eyes looking the other way](features/img/replace.png)

### Connectors

A peg and a matching hole where two parts touch, so parts printed separately line up and glue together.

1. Click **Connectors** in the toolbar.
2. Pick the settings in its panel.
3. Click **Add to all parts**, or Ctrl+click touching parts and click **Add to selected parts**.

![A connector's ghost in the view, the exported foot and base, and the arm pulled off the body at the shoulder](features/img/connectors.png)

| Setting | What it does |
| --- | --- |
| **Type** | **Plug** puts a peg on one part and a hole in the other. **Dowel** puts a hole in both and makes a separate peg. |
| **Shape** | Circle, square, hexagon or triangle. |
| **Style** | **Prism** has straight sides. **Frustum** tapers to 60% at the tip. |
| **Clearance** | Gap added to the hole on every side, in mm. 0.1 to 0.2 mm suits most PLA and PETG prints. |
| **Smallest pin** | A seam whose largest pin is smaller than this gets no connector. |

Each connector sits where its seam has the most room and is the largest that fits, up to 12 mm. Click a part to change its connectors at the bottom of its **Part** section. A connector that doesn't fit turns red and says why. Connectors print with **Print as Parts** and **Part STLs**.

### Show only this part and rename

Right-click a part > **Show only this** to check its shape and cut; do it again to bring the rest back. Double-click a name in the parts list to rename it. Names carry into the exported 3MF, and [AI part naming](#ai-part-naming) can suggest them all at once.

## Move, rotate and scale

Select a part and press **W** (move), **E** (rotate) or **R** (scale). Hold **Shift** to snap to 1 mm, 15° or 5%. The **Transform** panel at the right of the view takes typed values.

![Select the handle, move it on X with Shift held, then E and R, then undo](features/img/transforms.gif)

### Rotate on joint

Press **J** to spin a part about its cut instead of the world axes, so a part on an angled surface stays seated on the part it joins.

![The handle rotated 90° with E: it tilts off the stone](features/img/rotate-e.gif){ width="49%" } ![The handle rotated 90° with J: it stays seated](features/img/rotate-j.gif){ width="49%" }

### Heal joint

After a move or rotate, tick **Heal joint** in the Transform panel. The part is stretched or squeezed near its cut so the cut's edge lands back on its neighbor. **mm blend** sets how far from the cut the shape may change.

![The handle lifted 4 mm: a step without heal joint, flush with heal joint](features/img/heal-joint.png)

### Fill and anchor

When a part moves off the part it joined, **At the cut** in the Transform panel picks what happens to the gap:

- **Open** (default): the gap shows. Exports close each side with a flat cap.
- **Fill:** the hole is patched, following the bigger part's curve.
- **Anchor:** new material sweeps from the neighbor to the moved part, so a raised arm stays on the body.

![Side view of the back arm: the hole at its shoulder, Fill closing the body while the arm floats off, and Anchor keeping it joined with new material](features/img/gap-anchor.png)

### Move along, trim and stretch

- **Move along** limits a move to the **Plate** (keeps the height) or the **Joint** (slides along the part it joins).
- **Trim overlap** cuts the part where it ends up inside other parts.
- **Stretch** lengthens or shortens a part from its joint. **Auto** picks the smallest stretch that keeps what the parts hold at least **Gap** mm from everything else.
- A part that ends up passing through another shows **⚠ Goes through …**.

![Before: the stick goes through the handle. After: both arms stretched and the stick clears it](features/img/stretch.png)

## Export

### Print as

Under the model's name, **Print as** picks how the result prints. Send to Orca and the main Export button follow it.

| Print as | What you get |
| --- | --- |
| **One part** | The whole edited model as one part, on the original object's filament. |
| **Painted** | One part, with each part's faces painted with its filament. |
| **Parts** | Each part as its own part on its own filament slot. |

**C** previews the filament colors.

### Send to Orca

In OrcaSlicer, **Send to Orca** puts the edited model back on the plate, next to the original. The arrow next to it can also replace the original or its plate, or fill the plate with copies. When OrcaSlicer asks how to open the file, pick **Open as project**. On macOS, open the saved file with **File > Open Project**.

![The plugin tab after Send to Orca](features/img/orca-send.png)

### Other exports

The arrow next to the main button also offers a **Multi-part 3MF**, a **Painted 3MF**, **Part STLs** (one closed STL per part, cut faces capped) and a **Merged STL**.

## Controls

| Key | Action |
| --- | --- |
| W / E / R / Q | Move / rotate / scale handles, then hide them |
| J | Rotate on joint |
| Shift (while dragging) | Snap to 1 mm, 15° or 5% |
| C | Toggle part colors / filament colors |
| Home | Frame the model |
| Del | Delete the part (its faces join the neighbor) |
| Shift+Del | Delete the part's geometry and close the holes it leaves |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Right-click | Part actions: rename, show only, replace, … |

## Command line

Splits and exports without opening the app, with the same results. Download the file for your computer from the [latest release](https://github.com/d-carrigg/mesh-splitter/releases/latest) (Windows, Mac, Linux; nothing to install), or use `npx github:d-carrigg/mesh-splitter` with [Node.js](https://nodejs.org/) 20+, or `uv run mesh-splitter split` in the repo folder.

The files aren't code-signed. On Windows, if SmartScreen stops it, click **More info**, then **Run anyway**. On a Mac or Linux, run `chmod +x` on the file first, and on a Mac also `xattr -d com.apple.quarantine`.

```
# Auto split, count picked from the creases; writes figure_parts.3mf
mesh-splitter figure.stl

# Exactly 6 parts, plus one STL per part
mesh-splitter figure.stl --auto 6 -o figure.3mf --stl parts/

# One part per shell, as a painted 3MF
mesh-splitter kit.3mf --shells --painted kit_painted.3mf

# Rename and join parts
mesh-splitter figure.stl --merge "Body=Part 1,Part 4" --merge "Head=Part 2"
```

| Option | What it does |
| --- | --- |
| `--auto [N]` | Auto split into N parts (2 to 32), or pick the count from the creases |
| `--shells` | One part per separate piece |
| `--seeds FILE` | Grow parts from seed points (see [Seeds file](#seeds-file)) |
| `--session FILE` | Apply a `.split.json` saved from the app (**Save session**) |
| `--merge "NAME=A,B"` | Join parts A and B into one part called NAME |
| `-o, --out FILE` | Multi-part 3MF (the default, `<name>_parts.3mf`) |
| `--painted FILE` | Painted 3MF |
| `--stl DIR` | One closed STL per part |
| `--merged FILE` | All parts in one STL |
| `--save-session FILE` | A `.split.json` to keep editing in the app (**Load session**) |
| `--report FILE` | JSON summary of each part's name, filament slot, faces and bounds |
| `--crease DEG` / `--denoise N` | Same as the app's **Crease** (default 2) and **Denoise** (default 4) |
| `--filaments N` | Your printer has N filament slots; parts reuse them past N |

Moves, rotations, scaling and replacements in a session aren't applied; those parts are written in their original shape.

### Seeds file

A JSON list of parts. Each part has seed points (x, y, z in mm), face indices, or both. `name` and `filament` (1 to 16) are optional.

```json
[
  { "name": "Head", "filament": 2, "points": [[0, 0, 40]] },
  { "name": "Body", "filament": 3, "points": [[0, 0, 10], [0, 5, 0]] },
  { "name": "Base", "faces": [120] }
]
```

## AI part naming

Optional. Sends pictures of the split model and each part's stats to a vision model, which suggests a name for every part and points out bad cuts. Nothing changes until you click **Apply names**.

![Set up a local model (LM Studio), click Name parts, then Apply names](features/img/ai-naming.gif)

1. Click **AI names** in the Parts header.
2. Pick a provider (OpenRouter, OpenAI, Anthropic Claude, or a custom or local server), paste your key, and click **Connect**.
3. Click **Name parts**, then **Apply names**.

Nothing is sent until you click **Connect** or **Name parts**, and only to the provider you pick. The mesh file itself isn't sent, there is no telemetry, and your key stays on your computer. **Check**, next to it, runs the same cut checks locally without AI.

### Local models (LM Studio, Ollama)

Pick **Custom or local**, enter the server's base URL (LM Studio `http://localhost:1234/v1`, Ollama `http://localhost:11434/v1`), and load a model that takes images. No key is needed, and nothing leaves your computer. In the hosted web app, the server must allow requests from the app's address: turn on **Enable CORS** in LM Studio, or set `OLLAMA_ORIGINS` for Ollama.

## How it works

Parts are grown from seeds across the mesh and stop at concave creases, the valleys where one part meets the next. Auto split places the seeds itself, then the cut lines are snapped onto the creases and smoothed. The app, the OrcaSlicer plugin and the command line run the same code, so the same settings give the same parts.

![Concave creases on the figure, and the auto split that follows them](how-it-works/img/crease-map.png)
