# Mesh Splitter

Split one solid mesh into separate, color-coded parts to edit it, color it, or print it in several filaments, right inside OrcaSlicer. Scale, rotate, or completely replace sections of the mesh for easy customization of single or multi-material prints. If you have ever been asked to print a part and customize "just this one thing," you may like this plugin.

For the example photo, I made the eyes 1 part, then replaced them with a flipped version to change where the figure looked. It also runs in **any browser**.

![Splitting a curling-stone figure, picking the eyes as a part, and replacing them with a flipped version](demo.gif)

<div class="grid cards" markdown>

-   **In OrcaSlicer**

    Get **Mesh Splitter** from the [OrcaCloud Plugin Hub](https://cloud.orcaslicer.com/app/plugins/plugin-hub), or [install the file](#install-in-orcaslicer) from GitHub. It opens as a tab next to Prepare / Preview.

-   **In a browser**

    Open [splitmesh.carrigg.dev](https://splitmesh.carrigg.dev). Nothing to install, and your model never leaves your computer.

-   **From Claude Code**

    Ask Claude to split a model and hand you a 3MF for your slicer. [Set it up](features/claude-code.md).

</div>

## What's new

<div class="grid cards" markdown>

-   **Connectors**

    ![Connectors between parts](features/img/connectors.png)

    A peg and a matching hole (or a separate dowel) wherever parts touch, so parts printed separately line up and glue together. [More](features/editing-parts.md#connectors)

-   **Send to Orca**

    ![The plugin tab after Send to Orca](features/img/orca-send.png)

    The edited model goes back on the plate: next to the original, in its place, or filling the plate, as one part, painted, or one part per filament. [More](features/exporting.md#send-to-orca)

-   **Replace with…**

    ![The eyes replaced with eyes looking the other way](features/img/replace.png)

    Swap a part for another STL. It snaps onto the joint and keeps the part's name and filament. [More](features/editing-parts.md#replace-with)

</div>

## Split once, then make it yours

Every picture below is the same model, split once and edited in Mesh Splitter. The models are in the repo's [examples folder](https://github.com/d-carrigg/mesh-splitter/tree/main/examples).

| | | |
| --- | --- | --- |
| ![Robot: original](examples/img/robot-model.png)<br>Original | ![Robot: both arms up](examples/img/robot-arms-up.png)<br>Arms up | ![Robot: walking legs](examples/img/robot-walk.png)<br>Walking legs |
| ![Robot: antenna swapped for a top hat](examples/img/robot-top-hat.png)<br>Antenna swapped for a top hat | ![Teddy bear: waving](examples/img/bear-wave.png)<br>Waving | ![Teddy bear: bigger head](examples/img/bear-big-head.png)<br>Bigger head |
| ![Rocket: longer body](examples/img/rocket-long-body.png)<br>Longer body | ![Rocket: bigger fins](examples/img/rocket-big-fins.png)<br>Bigger fins | ![Rocket: lifted off the stand](examples/img/rocket-lift-off.png)<br>Lifted off the stand |

## Install in OrcaSlicer

1. Download `mesh_splitter_any.whl` from the [latest release](https://github.com/d-carrigg/mesh-splitter/releases/latest).
2. In OrcaSlicer 2.5, open **Plugins**, click the arrow next to **Browse plugins**, then **Install local plugin** and pick the file.
3. Tick **Activate** and allow writing to Downloads. A **Mesh Splitter** tab appears next to Prepare / Preview.

The tab lists the objects on your plate, and a single object opens automatically. **[Print as](features/exporting.md#print-as)** picks how the result prints: as one part on its original filament (the default for a plain object), painted, or as separate parts on their own filaments. **Send to Orca** puts the split on the plate, next to the original. The arrow next to it can also replace the original or its plate, or fill the plate with copies. OrcaSlicer asks how to open it: pick **Open as project**.

## Run in a browser

Open **[splitmesh.carrigg.dev](https://splitmesh.carrigg.dev)**. Nothing to install. Your model is split in your browser and is never uploaded.

To run it on your own computer instead, install [uv](https://docs.astral.sh/uv/getting-started/installation/), then run:

```
uv run mesh-splitter
```

It opens at `http://127.0.0.1:8766/app/`. Everything runs locally, and nothing is uploaded.

## Controls

| Key | Action |
| --- | --- |
| W / E / R / Q | Move / rotate / scale handles, then hide them |
| J | Rotate on joint: one ring about the part's cut axis, pivoting at the cut's center |
| Shift (while dragging) | Snap to 1 mm, 15° or 5% |
| C | Toggle part colors / filament colors (follows Print as) |
| Home | Frame the model |
| Del | Delete the part (its faces join the neighbor) |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Right-click | Part actions: rename, show only, replace, … |

## Credits

Source, issues and releases: [github.com/d-carrigg/mesh-splitter](https://github.com/d-carrigg/mesh-splitter). MIT license. The only official release is by @dcarrigg, on the OrcaCloud Plugin Hub and on GitHub.

The figure in these docs is a model created with [Meshy](https://www.meshy.ai/) under the [CC BY 4.0 License](https://creativecommons.org/licenses/by/4.0/). The model is not included in the repo.
