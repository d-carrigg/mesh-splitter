# Mesh Splitter

Split one solid mesh into separate, color-coded parts to edit it, color it, or print it in several filaments, right inside OrcaSlicer. Scale, rotate, or completely replace sections of the mesh for easy customization of single or multi-material prints. If you have ever been asked to print a part and customize "just this one thing," you may like this plugin.

For the example photo, I made the eyes 1 part, then replaced them with a flipped version to change where the figure looked. It also runs in **any browser**.

![Splitting a curling-stone figure, picking the eyes as a part, and replacing them with a flipped version](demo.gif)

<div class="grid cards" markdown>

-   **In OrcaSlicer**

    Get **Mesh Splitter** from the [OrcaCloud Plugin Hub](https://cloud.orcaslicer.com/app/plugins/plugin-hub), or [install the file](get-started.md#install-in-orcaslicer) from GitHub. It opens as a tab next to Prepare / Preview.

-   **In a browser**

    Open [splitmesh.carrigg.dev](https://splitmesh.carrigg.dev). Nothing to install. Your model is split in your browser and is never uploaded.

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

    Puts the edited model back on the plate, next to the original, in its place, or filling the plate. It prints as one part, painted, or one part per filament. [More](features/exporting.md#send-to-orca)

-   **Replace with…**

    ![The eyes replaced with eyes looking the other way](features/img/replace.png)

    Swap a part for another STL. It snaps onto the joint and keeps the part's name and filament. [More](features/editing-parts.md#replace-with)

</div>

## Examples

Each model below was split once in Mesh Splitter, then posed, resized or given new parts. [See all examples](examples.md).

| | | |
| --- | --- | --- |
| ![Robot: original](examples/img/robot-model.png)<br>Original | ![Robot: both arms up](examples/img/robot-arms-up.png)<br>Arms up | ![Robot: walking legs](examples/img/robot-walk.png)<br>Walking legs |
| ![Robot: antenna swapped for a top hat](examples/img/robot-top-hat.png)<br>Antenna swapped for a top hat | ![Robot: crown](examples/img/robot-crown.png)<br>Crown | ![Robot: head turned](examples/img/robot-head-turn.png)<br>Head turned |
| ![Rocket: original](examples/img/rocket-model.png)<br>Original | ![Rocket: longer body](examples/img/rocket-long-body.png)<br>Longer body | ![Rocket: bigger fins](examples/img/rocket-big-fins.png)<br>Bigger fins |
| ![Rocket: wider body](examples/img/rocket-wide-body.png)<br>Wider body | ![Rocket: bigger window](examples/img/rocket-big-window.png)<br>Bigger window | ![Rocket: lifted off the stand](examples/img/rocket-lift-off.png)<br>Lifted off the stand |

## Credits

Source, issues and releases: [github.com/d-carrigg/mesh-splitter](https://github.com/d-carrigg/mesh-splitter). MIT license. The only official release is by @dcarrigg, on the OrcaCloud Plugin Hub and on GitHub.

The figure in these docs is a model created with [Meshy](https://www.meshy.ai/) under the [CC BY 4.0 License](https://creativecommons.org/licenses/by/4.0/). The model is not included in the repo.
