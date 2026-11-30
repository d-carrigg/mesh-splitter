# Feature images

The images in `img/` are used by the docs pages ([Docs](../guide.md) and the home page).

## Regenerating the images

Every image here is made by `docs/demo/record.mjs` from the configs in `docs/features/demo/`, the same way as the README GIF:

```
cd plugin && npm ci && cd ..
node docs/demo/record.mjs docs/features/demo/*.json
```

A config with `"out": null` only writes its `shot` and `compare` steps (PNGs in `docs/features/img/`); one with an `out` path also records a GIF. The demo meshes aren't in the repo (see `docs/demo/prep_curling.py`). The shells example uses `sheet_tile.stl`, a curling sheet tile made of several separate shells.
