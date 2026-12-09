# Upload kit: snowman, excavator, desk lamp

Everything needed to post the three example models on Printables and MakerWorld under CC BY 4.0. Neither site has an upload API, so posting is done in the browser.

Each folder has:
- `LISTING.md`: title, summary, description, tags, category, license, and which files to upload
- `<name>_X1C.3mf`: ready-to-print OrcaSlicer project (X1 Carbon, 0.20 mm Standard, tree supports, Bambu PLA Basic, one filament per color)
- `stl/`: one STL per color, in place (load them together as one multi-part object)
- `parts/`: one STL per model part (the parts Mesh Splitter splits the model into)
- `covers/`: cover renders, cover image first
- `<name>_colors.3mf`, `kit.json`: what the X1C project was made from

Fewest steps: post each model on Printables, then on MakerWorld use **Import from Printables** (it lands as a draft to check and publish).

## Rebuild

```
uv run --with manifold3d --with trimesh --with scikit-image --with scipy python examples/publish/make_kit.py
```

The geometry comes from [make_models.py](../make_models.py). The `_X1C.3mf` projects come from OrcaSlicer 2.5.1's command line: `--load-settings "machine.json;process.json" --load-filaments "<one filament JSON per color>" --orient 0 --arrange 1 --export-3mf <name>_X1C.3mf <name>_colors.3mf`, with the BBL X1 Carbon 0.4 nozzle, 0.20mm Standard @BBL X1C (enable_support 1, tree(auto)) and Bambu PLA Basic @BBL X1C profiles, each filament JSON with its `filament_colour` set.
