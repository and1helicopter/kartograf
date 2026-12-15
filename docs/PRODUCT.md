# Kartograf: product definition

## Purpose

**Kartograf is a map editor for game worlds.** A designer sketches or generates a world on one static web page, shapes its
relief, water, biomes, roads and settlements with brushes, checks it in 3D and exports engine-ready data: a heightmap,
masks, a documented `world.json` and a visual style. The export targets Unity, Godot, Unreal or any custom pipeline.
There is no server and no account; it works offline from a single HTML file.

## Who it is for

- Game developers and level or world designers (indie and small teams) who need a believable large-scale terrain with
  rivers, biomes, roads and towns, without learning a heavy terrain package.
- Authors of tools and pipelines that read the export (the format is documented in [FORMAT.md](FORMAT.md)).
- Worldbuilders who need a map picture of their world (the map can be saved as a PNG).

## What it is not

- Not a game engine and not a level editor of a particular engine: it produces the base data an engine imports.
- Not a GIS tool: heights, climate and rivers are made for plausible game worlds, not for surveying.
- Not a hosted service: nothing leaves the browser except files the user saves.

## Principles

1. **One page, one file.** The product is a single HTML file (under 16 MB) that also runs as a Claude artifact.
2. **No runtime dependencies.** The build embeds Three.js for terrain, Konva for draggable artwork and Anime.js for panel transitions, including their licence notices.
3. **The document is the truth.** Every edit goes through undo, autosave and the project file; a project can always be
   reopened.
4. **Formats are contracts.** The export, its documentation ([FORMAT.md](FORMAT.md)) and the importer change together;
   fields are only added.
5. **Tested on the real page.** Tests drive the built page in a browser.

## Export targets

| Target | What you get | How it was verified |
|---|---|---|
| Unity | terrain, streaming tiles, ground textures in the chosen style, the importer package | importer compiles against Unity's libraries; an import was not run (no licence) |
| Godot (Terrain3D) | 16-bit heightmap, height range, size and vertex spacing for the importer | file layout and numbers from the Terrain3D documentation; not imported |
| Unreal (Landscape) | heightmap of a valid Landscape size, scale and location numbers | numbers computed from the Unreal documentation; not imported |
| Generic | heightmap, masks and `world.json` for any program | file layout covered by the tests |

The target is chosen in the export dialog and stored in the project.

## Editor workflow

The top bar switches between five views of the same project. The 2D workspace groups brushes by task and lets the designer overlay sketches, symbols and passages on a terrain, elevation or biome map. The 3D workspace shares the height field and supports sculpting. A sketch can be traced over the current world and stays independent until the designer explicitly rebuilds the terrain.

The illustrated map derives a printable base from the world, then adds editable symbols, labels and paths on a separate layer. The caves workspace accepts points on the 3D terrain. Its longitudinal profile compares the tunnel roof with the sampled surface. The document stores each point's depth so subsequent sculpting moves the point with its local terrain. The scene preview and export represent passages as volumes. Each game handles its own terrain cuts and collision geometry.

## Further work

1. **Navigation.** Add a searchable command palette and reusable project defaults.
2. **Reusable projects.** Validation and clear messages when a project or archive is opened, round-trip and compatibility
   tests; a headless `export` command and a stable public API in place of the test-only hooks.
3. **Edit what was drawn.** Move the points of a river, cliff or plot after drawing (the relief under the object has to be
   restored first). Godot and Unreal import helpers once those engines can be run for verification.
4. **Professional finishing.** Accessibility, responsive layout, performance on very large maps, release packaging and
   versioning.
5. **Carried over.** A real import in Unity (needs a licence); the old compact code brought to the code style area by
   area, one area per task.
