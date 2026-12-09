# Too big for the bed

Print a model that's bigger than your printer: Mesh Splitter cuts it into pieces that fit, adds connectors so they line up, and lays the pieces out on plates.

![Split to fit: one click cuts a rocket too tall for the bed and lays the pieces out on two plates](img/split-to-fit.gif)

- [Split to fit](#split-to-fit)
- [Model and Plates](#model-and-plates)
- [Cut](#cut)
- [Printing the plates](#printing-the-plates)

## Split to fit

When a part fits the bed no way (standing, lying down or turned), a bar at the top says so.

![The Split to fit bar over a rocket too tall for the bed](img/split-to-fit-bar.png)

1. Check **Bed**: 256 mm is a Bambu Lab X1 or P1. Type your bed's width if it's different.
2. Click **Split to fit**.

In one click it:

- puts **Print as** on **Parts**, so each part prints on its own;
- cuts each part that's too big across its longest side, where it's narrowest (a neck or a waist) but still wide enough for a pin, and never closer than 15 mm to an end. A part that fits stays whole, so the model's own seams come first. A part too big both ways (a wide slab) is cut both ways, into even pieces;
- adds connectors to every seam that has none ([how they're sized](editing-parts.md#connectors)). A flat cut gets dowels, since both pieces print lying on it;
- shows the pieces on plates.

The status bar says what it did, for example "Split to fit: 11 pieces on 2 plates, 1 cut, 3 connectors". **Undo** (Ctrl+Z) puts the model back. Close the bar with **×** to leave the model as it is.

## Model and Plates

When the model, put together, is too big for the bed, a switch at the bottom of the view shows **Model** or **Plates**, with the number of pieces and plates.

![The pieces laid out on two plates](img/plates-view.png)

**Plates** shows each piece the way it prints:

- lying on its largest flat face (a cut face, a flat base), or on the side that fits;
- packed from the biggest piece down, 6 mm apart and 5 mm from the bed's edges, clear of the X1's purge corner, and of the prime tower when a plate has more than one filament;
- dowels as their own pieces.

No piece is ever left out. If one fits the bed no way, the switch says how many are too big, and exporting or **Send to Orca** names it and waits until you cut it.

The view is for looking. Editing switches back to **Model**.

## Cut

Cut a part in two yourself, for example to make a piece smaller or to cut where it hides better.

![The Cut tool with a level plane across the nose cone](img/cut-tool.png)

1. Click **Cut** (the scissors) in the toolbar.
2. Click the part to cut.
3. Pick **X**, **Y** or **Z**: the plane goes across that direction. Drag the slider, or type a position in mm.
4. Click **Cut**.

The pieces are called "*name* 1" and "*name* 2", and the cut gets connectors sized to it. A plane can run between two seams (an arm, from the shoulder to the hand) and across an earlier flat cut. A plane that runs into a curved seam, where the part meets another part, turns red, and **Cut** is off: that cut would leave an uneven cut face. Move it clear of the seam. To move a cut, **Undo** and cut again.

## Printing the plates

The main button writes the plates:

- **Export plates 3MF** in the browser. Open it in OrcaSlicer or Bambu Studio with **File > Open** (as a project): every plate and piece is where Mesh Splitter put it. The file carries OrcaSlicer's own Bambu Lab X1 Carbon 0.4 nozzle, 0.20mm Standard and Generic PLA settings, one filament per slot the pieces use, in the parts' colors. Change the printer or filament after opening if yours differ.
- **Send to Orca** in the plugin. The pieces go into the open project: the original object makes way, its plate (and any other empty plate) is filled first, then new plates follow the last one. The project keeps its own printer and filament settings.

On the [command line](command-line.md), `--fit-plate`, `--cut` and `--plates` do the same.
