# Get started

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
