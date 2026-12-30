# Kartograf data formats

What Kartograf writes and reads, for people who build importers, tools or engine pipelines around it.
Two things are documented here: the **export archive** (what an engine or a tool reads) and the **project file**
(what Kartograf itself saves and reopens).

Compatibility rule: fields are only ever **added**. A reader must ignore keys it does not know. A change that breaks an
existing reader gets a new version in `format` (`kartograf-world/3`, `kartograf/3`); the old version is still read.

## 1. Export archive

`Export → Build .zip` writes `<name>_world.zip` (or `<name>_region.zip`). Paths use `/`, text is UTF-8.

```
README.md                       how to use this archive, in the interface language of the export
<name>.kartograf.json           the project file (section 3); optional
Kartograf_Unity_Importer.unitypackage   only for the Unity target
engine/
  world.json                    the description of the world (section 2)
  heightmap_<M>.r16             16-bit RAW heightmap, little-endian, M x M
  heightmap_<M>_16bit.png       the same heightmap as a 16-bit grey PNG
  heightmap_tiles/tile_<x>_<z>.png   high-resolution tiles (16-bit PNG); only with "whole map in high resolution"
  rock_mask.png                 slopes steeper than about 35 degrees (0..255)
  wetness_mask.png              relative surface wetness (0..255)
  terrain_color.png             natural ground colour, no shading
  biome_index.png, biome_preview.png, biome_splat_<k>.png   biome maps (section 2.3)
  zones_mask.png, lakes_mask.png, vegetation_mask.png, plots_mask.png, rivers_mask.png, roads_mask.png, buildings_mask.png
  style/style.json, style/ground/<layer>_albedo.png, _normal.png   the map style and its ground textures
  style/library/<id>.json       the other styles of the library
  terrain_preview.glb           optional 3D model
regions/NN_<name>/              with "all regions": each region is a complete archive of its own
magna_urbis/heightmap.png       optional, for the Magna Urbis city generator
terrain_diffusion/*.tif         optional, climate maps for Terrain Diffusion
```

The heightmap size M is chosen in the export dialog; each [export target](#4-export-targets) proposes its own.

### 1.1 Heightmap

- `.r16`: unsigned 16-bit, little-endian, row by row from the **northern** row; value 0 is `min_height_m`, 65535 is
  `max_height_m`: `height_m = min_height_m + value / 65535 * height_range_m`.
- Sea level is 0 m. Heights are metres.
- The file carries neither its size nor its range: both are in `engine/world.json` → `heightmap`.

### 1.2 Masks

All masks are 8-bit grey PNGs of the heightmap size M x M unless noted.

| File | Value of a pixel |
|---|---|
| `rock_mask.png` | 0..255, strength of "rock" (steep ground above sea level) |
| `rivers_mask.png`, `roads_mask.png` | 255 on a river or road (towns' streets are in `roads_mask.png`), 0 elsewhere |
| `plots_mask.png` | the plot type number (`plot_types` in `world.json`), 0 outside plots |
| `zones_mask.png` | the zone number (`index` in `zones`), 0 outside zones |
| `lakes_mask.png` | the lake number (`index` in `lakes`), 0 where there is no water |
| `vegetation_mask.png` | the vegetation zone number (`index` in `veg_zones`), 0 outside |
| `buildings_mask.png` | 255 inside a building footprint. Present when the document has towns. |
| `wetness_mask.png` | 0 for dry ground to 255 for saturated ground. Derived from upstream area, local slope and proximity to water. |
| `biome_index.png` | biome index at the editing grid size (`biome_index.resolution`), 0 = water |
| `biome_splat_<k>.png` | RGBA, M x M: weights of four biomes per image (section 2.3) |

## 2. `engine/world.json`

JSON, `format: "kartograf-world/2"`. Distances are metres, angles degrees. The origin is the **north-west corner**:
`x` grows east, `z` grows south; `u`, `v` are the same position in 0..1.

### 2.1 Top-level keys

| Key | Meaning |
|---|---|
| `format` | `kartograf-world/2` |
| `export_target` | the export target id: `unity`, `godot`, `unreal` or `generic` (section 4) |
| `id` | short stable id of the map (kept by the project file) |
| `name` | map title |
| `exported` | ISO time of the export |
| `vertical_scale` | vertical exaggeration used in the editor, 1 = true scale |
| `world` | `width_m`, `depth_m`, `sea_level_m`, `origin` (text) |
| `region` | `null` for a world; for a region: `parent`, `origin_m` (from the world's corner), `size_m` |
| `heightmap` | `file`, `png16`, `resolution`, `byte_order`, `min_height_m`, `max_height_m`, `height_range_m`, `metres_per_pixel`, `decode`, `tiles` (null or the tile description) |
| `unity` | numbers the Unity importer reads: `heightmap_resolution`, `tiles_per_side`, `terrain_size`, `terrain_position_y`. Present for every target |
| `targets` | import numbers of the chosen engine target, only for `godot` and `unreal` (section 4) |
| `biomes` | the biome table (section 2.3) |
| `biome_index` | `file`, `resolution`, `note` |
| `masks` | file names of the masks of section 1.2 (null when absent) |
| `plot_types` | `value`, `id`, `name` of every plot type |
| `cliffs`, `plots`, `towns`, `lakes`, `zones`, `veg_zones`, `pois`, `rivers`, `roads` | drawn objects, section 2.2 |
| `style` | `file`, `id`, `base`, `name` of the style in use |
| `styles` | the style library: `id`, `name`, `file`, `active` |

### 2.2 Objects

Every point is `{x_m, z_m, u, v}`.

- Each entry in `rivers[]` has `width_m`, `points[]` ordered downstream and optional `name`, `kind`, `navigable`, `fast`, `basin_km2` and `gradient`. Each point includes `bed_m`, the elevation sampled from the working grid. Each entry in `waterfalls[]` refers to a zero-based `segment` between `points[segment]` and `points[segment + 1]`. The surface heights `top_m`, `bottom_m` and their difference `drop_m` include lake levels and use interpolation. They can differ from the nearest bed samples.
- `roads[]`: `width_m`, `points[]`.
- `lakes[]`: `index`, `name`, `level_m` (water level), `depth_m`, `polygon[]`.
- `zones[]`: `index`, `type`, `name`, `color`, `biome`, `polygon[]`.
- `veg_zones[]`: `index`, `name`, `trees_per_ha`, `species`, `grass`, `bush`, `polygon[]`.
- `plots[]`: `type`, `name`, `level_m`, `flattened`, `edge`, `polygon[]`.
- `cliffs[]`: `height_m`, `face_width_m`, `top_reach_m`, `high_side`, `points[]` with `elevation_m`.
- A town has `name`, optional `culture`, `population`, `buildings[]`, `streets[]`, `walls[]` and an optional `source`. Locally generated plans use `source: "kartograf"` and include a `boundary[]` polygon and a `layout` of `old`, `grid` or `village`. Population is an estimate.
  - Each building has a footprint `polygon[]`, `kind`, `storeys`, `height_m`, `roof`, `material` and `base_m` sampled at the lowest footprint vertex.
  - Each street has a `polyline[]`, `width_m`, `rank` and optional boolean `bridge`. Adjacent bridge spans can share an endpoint. Their decks cross over the water. Keep the river below the street in the terrain data.
  - Walls use `polyline[]`, `closed`, `thickness_m`, `tower_shape` and `towers[]` with a `scale` at each tower location. Open spans leave gaps at entrances and waterways.
- `pois[]`: objects such as structures and landmarks: `type`, `name`, a point, `elevation_m`, `biome` and type-specific sizes.

### 2.3 Biomes

`biomes[]` lists every biome except water: `index`, `id`, `name`, `color`, `splat_file`, `splat_channel` (`R`, `G`, `B` or
`A`), `climate` (temperature and precipitation), and the default vegetation. The weight of biome `index` at a pixel is
the value of its `splat_channel` in `splat_file`, 0..255.

## 3. Project file `*.kartograf.json`

What saving a project (a file on disk, in a folder, in the browser library or a download) and the archive option "project
file" write; `format: "kartograf/2"` (version 1 files are still read).

| Key | Meaning |
|---|---|
| `format` | `kartograf/2` |
| `savedAt` | ISO time |
| `world` | the world document |
| `regions[]` | region documents (a region is a finer copy of part of the world) |
| `history` | optional: last steps, branches and versions, for the editor only (section 3.1) |

A document has: `kind` (`world` or `region`), `id`, `name`, `size` (grid N x N), `km` (side, km), `latN`, `latS`, `seed`,
`elevation_q05_int16_b64` (heights in 0.5 m steps, int16, base64; an older key `elevation_q025_int16_b64` has 0.25 m
steps), `biome_u8_b64`, `vscale`, `manual`, `style`, **`exportTarget`** (the export target of the project; present on every document, only the
world's is used; missing or unknown means `unity`), and the drawn objects `rivers`, `roads`, `pois`, `cliffs`, `canyons`,
`plots`, `zones`, `lakes`, `vegZones`, `vegBiome`, `towns`, `proposals`, `sketch`, `ref`.

`savedViews` is an optional list (at most 40) of named camera places, used by the editor only: a file without it is
valid, the archive for a game (`world.json`, masks, models) never holds it, and importers must ignore it. A record is
dropped when the file is read if its name or `view` is missing, or a number is missing or far out: `x` or `y` beyond ±10,
`span` not above 0 or over 100, `altitude` beyond ±100 000, `theta` beyond ±10 000, `phi` beyond ±10. Numbers nearer to
the bounds of the table are brought back into them. An `id` that is not such a string, or is repeated, gets a new value.

| Field | Meaning |
|---|---|
| `id` | short id, `a-z0-9`, unique in the list |
| `name` | 1-60 characters |
| `view` | `map` (2D) or `scene` (3D) |
| `x`, `y` | centre of the view as a fraction of the map, from the north-west corner, -0.2 to 1.2 |
| `span` | visible ground across the smaller side of the picture as a fraction of the map side, 1e-7 to 10 |
| `altitude`, `theta`, `phi` | 3D only: height of the point looked at in metres above the sea, direction and tilt in radians |
| `projection` | 3D only: `perspective` or `parallel` |
| `mode`, `isFitted` | 2D only: colouring of the map; whether the whole map is fitted to the screen |
| `layers` | object `{switch id: boolean}` of the layers that were on; unknown ids are ignored |
| `key` | key combination that shows the view, or an empty string |
| `isSkipped` | `true`: left out of the flight through the views |

Native towns retain `outline` and `options` including the layout seed, alongside the generated geometry. A town is a snapshot of a site. Later terrain edits never silently rebuild the plan. River `falls` contains segment indices. Rebuilding the network replaces only reaches flagged with `runoff: true`. An explicitly traced spring uses `role: "spring"`.

The project file is the only complete record of a map: the archive loses the editing grid. The project file inside an
archive has no `history`. Reopen a map by opening the project file, or the whole archive when it contains one.

### 3.1 `history`

Optional, and used by the editor only. A file without it is valid; the archive for a game never holds it, and importers
must ignore it. A build before 0.0.0.11 opens such a file as usual and drops the key when it saves the project again.

`{"v": 1, "docs": {"<document id>": {...}}, "versions": [...]}`

Ground is cut into tiles of 64 x 64 cells, numbered by rows from the north-west corner. Heights are int16 in half metres,
biomes uint8, all in base64 like in the documents.

One entry of `docs`:

| Field | Meaning |
|---|---|
| `size` | grid N of the document; an entry for another grid is ignored |
| `root` | `{id, at}`: the state before the oldest step that is kept |
| `open` | id of the open branch |
| `at` | id of the step whose state the document in this file has; steps after it can be redone |
| `branches[]` | `{id, name, isMain, tip, at}`; `tip` is the id of the last step |
| `steps[]` | the steps, every parent before its children |

A step:

| Field | Meaning |
|---|---|
| `id`, `parent` | whole numbers, unique in the document; the parent of the first steps is `root.id` |
| `at`, `tool` | time in milliseconds, id of the tool |
| `name` | optional name of the step |
| `of` | optional: what an operation of the history was made on, as `[{text, isUser}]`; `isUser` marks a name given by a person |
| `excludes` | optional: ids of the steps that this one takes out; they may be older than `root` |
| `continues` | optional: values that a merge has brought back, `[{field, key, to, steps}]`; `to` is JSON text, `steps` the ids it comes from, maybe older than `root` |
| `style` | optional: map style on the other side of the step |
| `objects` | `{field: JSON text}` of the changed fields with drawn objects |
| `tiles[]` | `[index, heights or null, biomes or null, mask]`; the mask has one bit per cell, 512 bytes |

The patch of a step holds one side of the change. Steps on the way from `root` to `at` hold the values from **before** the
step, all others the values from **after** it. So the document itself is always the state of `at`, and walking along the
history swaps the sides.

One entry of `versions`:

| Field | Meaning |
|---|---|
| `id`, `name`, `at` | id, name, time in milliseconds |
| `isAuto` | made by the editor before returning to another version |
| `picture` | small picture as a `data:image/` address |
| `open` | id of the document that was open |
| `docs[]` | fields of the documents as they were, the world first, with their ground |

The ground of a document in a version is `tiles[]` with `[index, heights or false, biomes or false]`: the tiles that differ
from the document with the same id, kind and grid in this file. Without such a document it is whole: `elevation`, `biomes`.

By default the file has the last 10 steps of every document, and more when the open state or a branch with a name needs
them; the number is a setting, and 0 leaves only branches with names and versions.

The whole key takes at most 64 MB (64 x 1048576 bytes of the UTF-8 file, the name of the key included). Over it the
oldest ordinary steps go first; versions and branches with names are left out only after a question. A reader may refuse
more than that, but must not refuse what fits: there is no other limit on the number of steps or branches. A file has at
most 100 versions. Names are at most 200 characters (a step), 40 (a branch) and 60 (a version, an id of a tool); longer
ones are cut, not refused.

When a file is read, sizes, numbers and references are checked. A damaged part is left out and the person is told, and
the map opens. Every document and every version is checked by itself: one that is damaged or too big takes nothing from
the others.

## 4. Export targets

A target tells Kartograf which program reads the export. It sets the dialog presets and adds import numbers to
`world.json` and the archive `README.md`. The choice is stored in the project (`exportTarget`). `unity` is the default
and its archive is the one earlier versions wrote (plus the key `export_target`).

| Target | Heightmap size | Hi-res tiles | Importer | `targets` block |
|---|---|---|---|---|
| `unity` | 1025 (region: 513 / 1025 / 2049 by grid) | yes (default for big maps) | Kartograf Unity importer in the archive | none (the `unity` block) |
| `godot` (Terrain3D) | 1024 (region: 512 / 1024 / 2048) | no | none | `targets.godot` |
| `unreal` (Landscape) | 1009 (region: 505 / 1009 / 2017) | no | none | `targets.unreal` |
| `generic` | 1025 | optional | none | none |

Region sizes are chosen by the region's grid: N >= 2048, N >= 1024, otherwise the smallest.

### 4.1 `targets.godot`

```json
{
  "schema": 1,
  "heightmap_file": "heightmap_1024.r16",
  "resolution": 1024,
  "format": "r16 little-endian, value 0..65535",
  "r16_height_range_m": [-73, 340],
  "r16_size": [1024, 1024],
  "import_scale": 1,
  "import_offset_m": 0,
  "vertex_spacing_m": 39.100684
}
```

An R16 file has no range or size, and the Terrain3D importer asks for both: enter `r16_height_range_m` and `r16_size`;
the scale stays 1 and the offset 0 (the range already puts the heights in metres). `vertex_spacing_m` =
`width_m / (resolution - 1)`; Terrain3D assumes 1 pixel = 1 m by default, so set its vertex spacing to this value.

### 4.2 `targets.unreal`

```json
{
  "schema": 1,
  "heightmap_file": "heightmap_1009.r16",
  "resolution": 1009,
  "scale_xy_cm": 3968.253968,
  "scale_z": 80.664063,
  "location_z_cm": 13350
}
```

- `scale_xy_cm` = `100 * width_m / (resolution - 1)`: Unreal units are centimetres, a landscape quad is one scale unit.
- `scale_z` = `100 * (max_height_m - min_height_m) / 512`: at Z scale 100 the 16-bit range covers 512 m.
  The same rule as Epic's `max height in metres * 100 * (1/512)`, written for a range that does not start at 0.
- `location_z_cm` (derived) = `100 * (min_height_m + max_height_m) / 2`: the middle of the 16-bit range (value 32768) is at
  the actor's Z, so the range is centred on the map's real heights.
- The sizes 505, 1009, 2017, 4033 are `63 * k + 1`: Landscape sizes made of 63-quad components.

### 4.3 Verification

The numbers follow the engine documentation listed below; an import into Unity, Godot or Unreal was **not run** by the
Kartograf authors (no engine or licence in the build environment). The Unity importer is checked by compiling it
(`npm run unity:check`), not by an import.

Documentation used:

- Epic, [Importing and exporting landscape heightmaps in Unreal Engine](https://dev.epicgames.com/documentation/unreal-engine/importing-and-exporting-landscape-heightmaps-in-unreal-engine): Z scale from the maximum height, 16-bit range of 512 m at Z scale 100.
- Epic, [Landscape technical guide](https://dev.epicgames.com/documentation/unreal-engine/landscape-technical-guide-in-unreal-engine): component sizes (`63 * k + 1` vertices).
- Terrain3D, [Importing and exporting data](https://terrain3d.readthedocs.io/en/latest/docs/import_export.html) and [Heightmaps](https://terrain3d.readthedocs.io/en/stable/docs/heightmaps.html): R16 files carry no range or size, values are normalised 0..65535, the importer takes the range, import scale is applied before the offset, 1 pixel = 1 m by default.

## 5. Artwork and underground routes

Project documents (world and regions) can contain two additional fields. Older files open with an empty illustration and no passages. Coordinates use a square page from 0 to 1000, with the origin in the north-west corner, x east and y south. These page units are independent of grid resolution.

- `atlas` holds a `style` index (0 parchment, 1 atlas, 2 midnight), the `ornament` and `labels` flags, and `marks` in drawing order. A mark has `type` (town, peak, wood, text or trail), `x`, `y`, `text`, `size` and `pts`. Trails use an array of `[x, y]` pairs in `pts`. The PNG command renders the full sheet at 2000 × 2000 including the selected base and artwork.
- `caves` is an array of routes. Each has `name`, `radius` in metres (1–2000) and a nonempty `points` list. Each point stores `x`, `y` and `depth` in metres (0–9000) below the current surface. Zero depth indicates an opening. A single point represents a chamber. Adjacent points form straight passages with rounded bends at the stations.

When routes exist, the engine's `world.json` stores them as `caves[]` with `name`, `radius_m` and `points[]`. Each point has `x_m = x * km`, `z_m = y * km`, `y_m = local elevation - depth` and `depth_m`, where `km` is the document width in kilometres. X and Z measure east and south from the north-west corner. Vertical coordinates use sea level as zero.

The optional GLB adds merged nodes named `settlements`, `rivers` and `lakes` when present. They use metre units, Y up, triangle normals and vertex colours. The settlement mesh includes streets, bridge decks, buildings and walls. For individual objects, use the vector records in `world.json`. Editor overlays do not filter the geometry. The GLB omits the editor's lighting, procedural fine detail and flow shader.

In `terrain_preview.glb`, X and Z are offset by half the world width to centre the terrain. Each route is one node with one mesh, `passage` (`chamber` for a single point), whose `translation` is its first ring. The mesh is a continuous tube with triangle normals facing inwards: rounded bends, a flat floor 0.55 of the local radius below the centre, the full `radius` at the stations inside the rock and 0.72 of it between them. The path passes within 0.35 of the radius of every station. At zero-depth ends the tube runs on until it leaves the hillside and stops at the ground.

The terrain mesh has real openings: triangles inside a tube are left out, and those at the edge are divided down to about a sixth of the radius first. The new vertices lie on the old faces, so the ground keeps its shape elsewhere. There is no alpha mask. Both meshes can serve as collision geometry. The height maps are not cut: an engine terrain made from them needs its own holes at the openings.
