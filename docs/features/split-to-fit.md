# Too big for the bed

Print a model that's bigger than your printer. Mesh Splitter cuts it into pieces that fit, adds connectors so they line up, and lays the pieces out on plates.

![Split to fit: one click cuts a rocket too tall for the bed and lays the pieces out on a plate](img/split-to-fit.gif)

- [Split to fit](#split-to-fit)
- [Model and Plates](#model-and-plates)
- [Cut](#cut)
- [Printing the plates](#printing-the-plates)

## Split to fit

When a part fits the bed no way (standing, lying down or turned), a bar at the top says so.

![The Split to fit bar over a rocket too tall for the bed](img/split-to-fit-bar.png)

1. Check **Bed**. 256 mm is a Bambu Lab X1 or P1. If your bed is a different width, type it.
2. Click **Split to fit**.

One click does four things:

- It puts **Print as** on **Parts**, so each part prints on its own.
- It cuts each part that's too big across its longest side, where it's narrowest (a neck or a waist) but still wide enough for a pin, and never closer than 15 mm to an end. A part that fits stays whole, so the model's own seams come first. A part too big both ways, like a wide slab or a big ring, gets cut both ways into even pieces. A part too big all three ways, like a big block, gets cut three ways. Every piece is solid, even the middle of a block cut in 27, which has no outside surface of its own, and the pieces add up to the whole part.
- It adds connectors to every seam that has none ([how they're sized](editing-parts.md#connectors)). A flat cut gets dowels, since both pieces print lying on it.
- It shows the pieces on plates.

The status bar says what it did, for example "Split to fit: 11 pieces on 1 plate, 1 cut, 3 connectors". **Undo** (Ctrl+Z) puts the model back, Print as included. Close the bar with **×** to leave the model as it is.

## Model and Plates

When the model, put together, is too big for the bed, a switch at the bottom of the view shows **Model** or **Plates**, with the number of pieces and plates.

![The rocket's 11 pieces laid out on one plate](img/plates-view.png)

**Plates** shows each piece the way it prints.

- Each piece lies on its largest flat face (a cut face, a flat base), or on the side that fits. A part that would fit only standing on a thin edge, like a big flat plate, is cut so it can lie flat.
- Pieces go on from the biggest down, 6 mm apart and 5 mm from the bed's edges. They stay clear of the X1's purge corner, and of the prime tower when a plate has more than one filament.
- Dowels are pieces of their own.

No piece is ever left out. If one fits the bed no way, the switch counts it as too big. Exporting and **Send to Orca** then stop and name it, so you can cut it first.

The view is for looking. Editing switches back to **Model**.

## Cut

Cut a part in two yourself, for example to make a piece smaller or to cut where it hides better.

![The Cut tool with a level plane across the nose cone](img/cut-tool.png)

1. Click **Cut** (the scissors) in the toolbar.
2. Click the part to cut.
3. Pick **X**, **Y** or **Z**. The plane goes across that direction. Drag the slider, or type a position in mm.
4. Click **Cut**.

The pieces are called "*name* 1" and "*name* 2", and the cut gets connectors sized to it. A plane can run anywhere across the part, across its seams and earlier cuts too. A seam the plane runs across, where the part meets another part, loses its connector, and the status bar says so. To move a cut, **Undo** and cut again.

Pieces of one cut part stay solid blocks when you edit them.

- **Merge** joins pieces back into one when together they make one block, like two side by side. Pieces that only touch at an edge, or would make an L, don't merge, and the status bar says so. A part that wasn't cut merges into a piece when it lies within that piece's cuts.
- **Delete** on a piece merges it into a neighbor piece, so no material goes missing. Its connectors go with it.
- Painting faces across a cut colors them but doesn't move the cut. Each piece keeps its shape. To join two pieces, merge them.
- Paint a piece only onto another piece of the same part. To paint part of a piece a color of its own, paint before **Split to fit** or **Cut**.

## Printing the plates

The main button writes the plates.

- **Export plates 3MF** in the browser. Open it in OrcaSlicer or Bambu Studio with **File > Open**, as a project. Every plate and piece is where Mesh Splitter put it. The file carries OrcaSlicer's own Bambu Lab X1 Carbon 0.4 nozzle, 0.20mm Standard and Generic PLA settings, one filament per slot the pieces use, in the parts' colors. Change the printer or filament after opening if yours differ.
- **Send to Orca** in the plugin. The pieces go into the open project. The original object comes off its plate, the pieces fill that plate and any other empty plate first, and new plates follow the last one. The project keeps its own printer and filament settings.

On the [command line](command-line.md), `--fit-plate`, `--cut` and `--plates` do the same.
