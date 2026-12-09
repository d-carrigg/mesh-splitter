# Exporting

Get the parts out as a 3MF or STLs, from OrcaSlicer or the browser.

- [Print as](#print-as)
- [Send to Orca](#send-to-orca)
- [Other exports](#other-exports)

## Print as

Under the model's name, **Print as** says how the result prints. Send to Orca and the main Export button follow it.

| Print as | For | What you get |
| --- | --- | --- |
| **One part** | Editing a model and printing it | The whole edited model as one part. In OrcaSlicer it stays on the original object's filament. Part colors only tell the parts apart, so the filament slots are hidden. |
| **Painted** | Editing a model, maybe coloring it | One part, with each part's faces painted with its filament (OrcaSlicer's color painting). |
| **Parts** | Splitting a model for multi-material | Each part as its own part on its own filament slot. |

**Filament colors** (the droplet in the toolbar, or C) previews the print: in **One part** the whole model shows in one color (in OrcaSlicer, the original object's filament color), and in **Painted** and **Parts** each part shows in its filament slot's color.

When the model, put together, is too big for the bed, **Parts** prints the pieces on plates. The main button becomes **Export plates 3MF**, and Send to Orca puts each piece on its plate. See [Too big for the bed](split-to-fit.md#printing-the-plates).

It starts from how the model prints now. An OrcaSlicer object that is color-painted starts as Painted. One that already has several parts starts as Parts. Anything else starts as One part. Painted and Parts add any filament slots the project doesn't have yet, in the parts' colors.

## Send to Orca

Inside OrcaSlicer, the main button is **Send to Orca**. It puts the edited model back on the plate as one object.

![The plugin tab after Send to Orca](img/orca-send.png)

### How to use it

1. Install the plugin (see [Install in OrcaSlicer](../get-started.md#install-in-orcaslicer)) and open the **Mesh Splitter** tab.
2. Pick the object from the plate in the file menu. A single object on the plate opens by itself.
3. Split it, then click **Send to Orca**. The split goes next to the original. If you deleted the original in OrcaSlicer, it goes where the original was.
4. OrcaSlicer asks how to open the file. Pick **Open as project**. If it offers to save the current project, **No** is fine: your unsaved changes are already in the new one.

What goes back depends on [Print as](#print-as).

![Objects on the plate, in the file menu](img/orca-plate-menu.png)

### How it works

OrcaSlicer's plugin API can read the plate but can't add or replace objects. So the plugin edits a copy of the open project, keeps it in its own folder as `<project> - Mesh Splitter.3mf`, and hands it to OrcaSlicer the same way opening a file from your file manager does. Everything else in the project (other objects and plates, settings, paint) stays as it was.

- **Pick Open as project.** **Import geometry only** adds the whole project a second time.
- To keep the project in your own folder, use **File > Save Project As**.
- The file exports in the arrow menu (**Multi-part 3MF**, **Painted 3MF**, **Part STLs**, **Merged STL**) save a file instead. Your system's Save dialog asks where. OrcaSlicer then asks once to allow each new file. Click **Yes**. Import a 3MF with **Ctrl+I**.
- The plugin asks for no folder access when you install it.

## Other exports

The arrow next to the main button (in the plugin and the browser) also offers:

- **Multi-part 3MF** in the plugin: the split as `<name>_parts.3mf`, to import with **Ctrl+I**.

- **Painted 3MF:** the same mesh, each triangle painted with its part's filament.
- **Part STLs (.zip):** one closed STL per part, cut faces capped.

A part that is a recess (a porthole, an eye socket) can't be capped flat: that would make a solid of the air in it. Instead it gets a 1 mm skin of material behind its surface, and the part around it is closed over that skin, so the parts still add up to the original model. This applies to the multi-part 3MF and the part STLs while both parts are in place.
- **Merged STL:** the whole model as one STL, with moved and replaced parts where you put them.

In the browser version the main button follows [Print as](#print-as): **Export 3MF** (one part), **Export painted 3MF** or **Export parts 3MF** (the multi-part 3MF).
