# Examples

Test models in different styles, with the split made for each. The [Examples page](https://d-carrigg.github.io/mesh-splitter/examples/) in the docs shows them.

| Folder | Model | Style | Split |
| --- | --- | --- | --- |
| [robot](robot) | Waving robot holding a wrench | Hard-surface: boxes and cylinders, sharp creases | 12 parts from seed points; hands move with the arms, the wrench with the left hand, right arm stretched to 125% |
| [snowman](snowman) | Snowman in a top hat, holding a broom | Organic: round bodies, twig arms, small details | 8 CAD parts, split from seed points |
| [excavator](excavator) | Toy excavator | Hard-surface: tracks, cab, pinned boom, stick and bucket | 5 CAD parts, split from seed points |
| [lamp](lamp) | Desk lamp with springs | Mechanical: thin twin-bar arms, hinges, hollow shade | 5 CAD parts, split from seed points |
| [rocket](rocket) | Rocket with fins and portholes on a stand | Two shells, thin fins, recessed details | 7 parts from the auto split on open, renamed |

Each folder has:

- `<name>.stl`: the model.
- `<name>.seeds.json`: seed points for the [command line](../docs/features/command-line.md#seeds-file) (all but the rocket).
- `<name>.split.json`: the finished session. Open the STL in the app, then **Open > Load session…**.
- `<name>_parts.3mf`: the multi-part 3MF from **Export 3MF**, with transforms and heal applied. The robot's is its CAD
  parts instead (hips with the torso, shoulder balls with the arms), made by [make_robot_parts.mjs](make_robot_parts.mjs):
  every face of `robot.stl` goes to the CAD body it lies on, the app exports the parts, then each cut is closed on
  the CAD surface. It is the app's home screen example: `cd plugin && npm ci`, then
  `node examples/make_robot_parts.mjs`.
- `<name>_thumb.png`: the example's picture on the home screen, drawn by the app. After adding or changing an example,
  run `node examples/make_thumbs.mjs` (after `cd plugin && npm ci`).
- `<name>.cad.json` (snowman, excavator, lamp): the CAD part each face of the STL came from, and where each part really turns (pivot, axis, and the parts that turn with it). `test/cad-parts.test.mjs` checks the split from the seed points against it.

## Try them

```
# Auto split, the same as opening the model in the app
uv run mesh-splitter split examples/rocket/rocket.stl -o rocket_parts.3mf

# Split from seed points
uv run mesh-splitter split examples/robot/robot.stl --seeds examples/robot/robot.seeds.json --stl robot_parts/
```

## License and credit

These models are made from code by [make_models.py](make_models.py) for this repo and are under its [MIT license](../LICENSE), like the rest of it. No third-party models are used. To rebuild them:

```
uv run --with manifold3d --with trimesh --with scikit-image --with scipy python examples/make_models.py
```

The robot and rocket are refined to edges of 2.5 mm or less, which is finer than Mesh Splitter's own refinement of coarse meshes.

The snowman, excavator and lamp slice cleanly in OrcaSlicer 2.5.1 (Bambu Lab X1 Carbon, 0.20 mm Standard, Bambu PLA Basic, tree supports) three ways: whole, posed with `POSES` in make_models.py, and as their split parts.

`robot/parts/` holds the hats and round head the docs gallery swaps onto the robot, made by [make_parts.py](make_parts.py) in the robot's own coordinates:

```
uv run --with manifold3d --with trimesh python examples/make_parts.py
```

The docs gallery images come from `node docs/demo/record.mjs docs/examples/demo/gallery-*.json`. The edits for each image are in those configs (helpers in `docs/examples/demo/gallery.js`).
