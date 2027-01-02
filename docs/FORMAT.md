# Kartograf data formats

What Kartograf writes and reads, for people who build importers, tools or engine pipelines around it.
Two things are documented here: the **export archive** (what an engine or a tool reads) and the **project file**
(what Kartograf itself saves and reopens).

Compatibility rule: fields are only ever **added**. A reader must ignore keys it does not know. A change that breaks an
existing reader gets a new version in `format`. The two formats have versions of their own: the archive for a game is
`kartograf-world/2`, the project of the editor is `kartograf/3`.

Kartograf opens **only** projects of `kartograf/3`, also inside an archive. A file of version 1, 2 or an unknown one is
refused with a message; the open map, its unsaved changes and the file itself stay as they were. Nothing is converted.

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
  objects.glb                   placed objects and road bridges; only for the Unity target and only when there are any (section 2.4)
  plants.bin                    the plants of groves one by one; only for the Unity target and only when there are any (section 2.5)
  terrain_preview.glb           optional 3D model
regions/NN_<name>/              with "all regions" or separate packages: each folder is a complete archive of its own
magna_urbis/heightmap.png       optional, for the Magna Urbis city generator
terrain_diffusion/*.tif         optional, climate maps for Terrain Diffusion
```

**A part of the world.** Areas or a drawn outline are exported as the smallest square around them, in the same layout. Such
a package is described like a region: `world.json` has `region` with the parent, the origin and the size in metres. The
heights and the biome masks cover the whole square; objects come from the chosen ground only, and those on its edge are
kept whole, cut or left out as the person has chosen. No finer relief is added to the square.

**Separate packages.** Several areas or regions go into `regions/NN_<name>/`, each with its own heightmap, masks,
`world.json` and README. The root then holds only a README with the list of folders, the importer and the project file.

**Only changes.** `<name>_world_changes.zip` has the same names and fewer files: those that differ from the package that
the person has confirmed, and always `world.json` and `README.md`. It is unpacked over the folder of that package. The
README begins with a note about it and lists files that are not used any more. The archive alone is not a whole package.

The heightmap size M is chosen in the export dialog; each [export target](#4-export-targets) proposes its own.

### 1.1 Heightmap

- `.r16`: unsigned 16-bit, little-endian, row by row from the **northern** row; value 0 is `min_height_m`, 65535 is
  `max_height_m`: `height_m = min_height_m + value / 65535 * height_range_m`.
- Heights are metres, the same numbers as in the editor. The sea is at `world.sea_level_m`, usually 0: a project may set
  another level. The Unity importer before 0.0.0.14 takes 0 for its seabed and plants.
- The file carries neither its size nor its range: both are in `engine/world.json` → `heightmap`.

### 1.2 Masks

All masks are 8-bit grey PNGs of the heightmap size M x M unless noted.

| File | Value of a pixel |
|---|---|
| `rock_mask.png` | 0..255, strength of "rock" (steep ground above sea level) |
| `rivers_mask.png`, `roads_mask.png` | 255 on a river or road (towns' streets are in `roads_mask.png`), 0 elsewhere. The decks of road bridges and the parts of a road inside a tunnel are not painted: there is no road on the ground there |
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
| `world` | `width_m`, `depth_m`, `sea_level_m` (height of the sea in the metres of the heightmap), `origin` (text) |
| `region` | `null` for a world; for a region: `parent`, `origin_m` (from the world's corner), `size_m` |
| `heightmap` | `file`, `png16`, `resolution`, `byte_order`, `min_height_m`, `max_height_m`, `height_range_m`, `metres_per_pixel`, `decode`, `tiles` (null or the tile description) |
| `unity` | numbers the Unity importer reads: `heightmap_resolution`, `tiles_per_side`, `terrain_size`, `terrain_position_y`. Present for every target |
| `targets` | import numbers of the chosen engine target, only for `godot` and `unreal` (section 4) |
| `biomes` | the biome table (section 2.3) |
| `biome_index` | `file`, `resolution`, `note` |
| `masks` | file names of the masks of section 1.2 (null when absent) |
| `plot_types` | `value`, `id`, `name` of every plot type |
| `cliffs`, `plots`, `towns`, `lakes`, `zones`, `veg_zones`, `pois`, `rivers`, `roads` | drawn objects, section 2.2 |
| `objects` | what `objects.glb` holds, only for the `unity` target since 0.0.0.19 (section 2.4) |
| `road_details` | `{version: 1}`: the entries of `roads` have the fields of a road's look, only for the `unity` target since 0.0.0.20 (section 2.2) |
| `plants` | what `plants.bin` holds, only for the `unity` target since 0.0.0.20 (section 2.5) |
| `style` | `file`, `id`, `base`, `name` of the style in use |
| `styles` | the style library: `id`, `name`, `file`, `active`; for the `unity` target also `tree_shape`: `natural`, `rounded`, `faceted` or `blocky` |

### 2.2 Objects

Every point is `{x_m, z_m, u, v}`.

- Each entry in `rivers[]` has `width_m`, `points[]` ordered downstream and optional `name`, `kind`, `navigable`, `fast`, `basin_km2` and `gradient`. Each point includes `bed_m`, the elevation sampled from the working grid, and `width_m` when the width of the watercourse changes along it; without it the width of the whole entry counts. Each entry in `waterfalls[]` refers to a zero-based `segment` between `points[segment]` and `points[segment + 1]`. The surface heights `top_m`, `bottom_m` and their difference `drop_m` include lake levels and use interpolation. They can differ from the nearest bed samples.
- `roads[]`: `width_m`, `points[]`. For the `unity` target a road with bridges or tunnels also has `has_spans: true` and
  `ground_runs[]` of `{points[]}`: the parts of its line that lie on the ground. The list may be empty. `points[]` is always
  the whole line. A road without bridges and tunnels has neither key.
  With `road_details` each road also has:
  - `surface`: `earth`, `gravel`, `cobbles`, `planks` or `asphalt`; absent when none was chosen, then it is earth;
  - `lanes` (1 or more), `shoulder_m` (the width of each shoulder, outside `width_m`), `marked` (lines between the lanes);
  - `travel[]`: `foot`, `horse`, `cart`, `car`; absent when nothing was chosen. It is information for the game;
  - `joins[]` of `{x_m, z_m}`: where the road meets others at the same level, and markings are left out; absent when there are none.
- `lakes[]`: `index`, `name`, `level_m` (water level), `depth_m`, `polygon[]`.
- `zones[]`: `index`, `type`, `name`, `color`, `biome`, `planned_region`, `size_km`, `in_mask`, `polygon[]` and optional
  `holes[]`. Each hole is `{polygon[]}`: a ring inside the outline that does not belong to the zone, so `zones_mask.png`
  has 0 there (or the number of another zone). The key is absent when there are no holes. A reader that needs only the
  mask may ignore it. The Unity importer reads and scales the zones and their holes and builds nothing from them.
- `veg_zones[]`: `index`, `name`, `trees_per_ha`, `species`, `grass`, `bush`, `polygon[]` and optional `tree_scale` (smallest, largest).
  Glades and places without planting are entries of their own right after their grove, with zero densities. They are
  drawn over the grove, so `vegetation_mask.png` has their numbers there. There are no new keys. An 8-bit mask has 255
  numbers: with more entries they repeat, and the world check warns of it.
  For the `unity` target an entry may also have `holes[]` of `{polygon[]}`: rings inside the outline that do not belong to it.
- `plots[]`: `type`, `name`, `level_m`, `flattened`, `edge`, `polygon[]`.
- `cliffs[]`: `height_m`, `face_width_m`, `top_reach_m`, `high_side`, `points[]` with `elevation_m`.
- A town has `name`, optional `culture`, `population`, `buildings[]`, `streets[]`, `walls[]` and an optional `source`. Locally generated plans use `source: "kartograf"` and include a `boundary[]` polygon and a `layout` of `old`, `grid` or `village`. Population is an estimate.
  - Each building has a footprint `polygon[]`, `kind`, `storeys`, `height_m`, `roof`, `material` and `base_m` sampled at the lowest footprint vertex.
  - Each street has a `polyline[]`, `width_m`, `rank` and optional boolean `bridge`. Adjacent bridge spans can share an endpoint. Their decks cross over the water. Keep the river below the street in the terrain data.
  - Walls use `polyline[]`, `closed`, `thickness_m`, `tower_shape` and `towers[]` with a `scale` at each tower location. Open spans leave gaps at entrances and waterways.
- `pois[]`: objects such as structures and landmarks: `type`, `name`, a point, `elevation_m`, `biome` and type-specific sizes.

**Excluded objects.** An object marked «Не выгружать» in the editor, by itself or through a folder, is in no list, mask,
count or model of the archive, and an excluded region has no folder in `regions/`. The numbers follow the lists that are
written: `index` and the values of the masks begin at 1 and have no gaps. Such objects are not reported in `world.json`;
the `README.md` of the archive tells how many there are. The heights stay as the object has shaped them, and waterfalls end
at the water of the lakes that are written. An object that
is only hidden in the editor is exported. The project file in the archive keeps everything.

### 2.3 Biomes

`biomes[]` lists every biome except water: `index`, `id`, `name`, `color`, `splat_file`, `splat_channel` (`R`, `G`, `B` or
`A`), `climate` (temperature and precipitation), and the default vegetation. The weight of biome `index` at a pixel is
the value of its `splat_channel` in `splat_file`, 0..255.

### 2.4 Placed objects and road bridges: `objects` and `objects.glb`

Written for the `unity` target together with the engine files, whether or not the 3D model is chosen. Other targets have
neither; their objects are only in `terrain_preview.glb` (section 5).

`objects` in `world.json` is `{version: 1, file, placed, bridges, footprints[]}`:

| Key | Meaning |
|---|---|
| `version` | 1. A reader decides by it that the archive was made with this data |
| `file` | `objects.glb`, or `null` when there is nothing to build. Then a file that is left from an earlier package is not used |
| `placed`, `bridges` | how many nodes of each group the file has. Other numbers mean that the file is from another export |
| `footprints[]` | `{polygon[]}`: the ground below each object and each road bridge, where nothing is planted |

`engine/objects.glb` is a glTF 2.0 binary with one data chunk. The scene has up to two parent nodes, `placed` and
`road_bridges`; their `children` are one node for each object, named like it, and one for each bridge, `road_bridge_<n>`.

- Metres, Y up with the heights of the heightmap, X east, Z south, the origin in the middle of the map: `x_m = x + width_m / 2`.
- A node has only a `translation`: the middle of the object at the height of its base. Vertices count from it.
- A mesh has `POSITION`, `NORMAL` and `COLOR_0` (linear RGB), all `float` and three to a triangle, without indices, textures
  and materials of its own. Cuts, openings, arrays, lean and foundations are in the shape already.
- Objects stand on the values of the exported heightmap; with tiles, on those of the tiles.

The Unity importer makes an object with a collider of each node. It reads only the layouts of `objects.glb` and
`terrain_preview.glb` and refuses anything else; a missing or damaged file is reported and the rest of the map is imported.
For an archive without `objects` it takes the merged nodes `placed` and `road_bridges` of `terrain_preview.glb`, whose
heights belong to a 256 x 256 grid and are approximate, and cuts the painted roads by `roads_mask.png`.

An importer older than 0.0.0.19 ignores these keys and the file.

### 2.5 Plants of groves: `plants` and `plants.bin`

Written for the `unity` target together with the engine files. A grove with planting rules or edited plants is grown by the
generator of the editor, from the heights of its 2D map, and every plant is written. Ordinary vegetation zones and biomes have
only their densities. Stones and series of a grove are in `objects.glb`, in the group `placed`.

`plants` in `world.json` is `{version: 1, file, crc32, count, zones[]}`:

| Key | Meaning |
|---|---|
| `version` | 1. A reader decides by it that the archive was made with this data. The block is there even without groves |
| `file` | `plants.bin`, or `null` when there are no records. Then a file that is left from an earlier package is not used |
| `crc32` | CRC-32 of the whole file (the one of ZIP). Another number means that the file is damaged or from another export |
| `count` | records in the file, 500,000 at most |
| `zones[]` | one entry for each grove with rules or edits: `index` in `veg_zones`, `state`, `count` of its plants |

`state` is `exact` when every plant of the grove is in the file: nothing else may be planted where the grove is the last entry of
`veg_zones` over a place. It is `density` when the grove was over the limit of 300,000 generated plants in a package: the file has
only its plants put by hand, and the rest is planted by `trees_per_ha`, `species` and `bush`.

`engine/plants.bin` is little-endian. The head has 16 bytes: `KPLT`, `uint32` version 1, `uint32` count, `uint32` 0. Then 16 bytes
for each plant:

| Offset | Type | Meaning |
|---|---|---|
| 0, 4 | float32 x 2 | `x_m`, `z_m` from the north-west corner |
| 8 | uint16 | turn, a full circle is 65536; clockwise as seen from above |
| 10 | uint16 | size x 3000; 1 is the usual size of the species |
| 12 | uint8 | species x 3 + variant (0 to 2). Species: 0 conifer, 1 broadleaf, 2 palm, 3 acacia, 4 shrub |
| 13 | uint8 | flags; bit 0: put by hand |
| 14 | uint8 | rank, 0 to 255: a reader that wants fewer plants leaves out the highest ones |
| 15 | uint8 | tint, 0 to 255: a small difference in brightness |

There are no heights: a plant stands on the terrain. The places are checked against water, slopes, roads and buildings already.
When the file is missing or does not agree with `world.json`, the Unity importer says so and plants all groves by density.
An importer older than 0.0.0.20 ignores `road_details`, `plants` and the file.

## 3. Project file `*.kartograf.json`

What saving a project (a file on disk, in a folder, in the browser library or a download) and the archive option "project
file" write; `format: "kartograf/3"`. Other versions are refused, see the compatibility rule above.

| Key | Meaning |
|---|---|
| `format` | `kartograf/3` |
| `savedAt` | ISO time |
| `world` | the world document |
| `regions[]` | region documents (a region is a finer copy of part of the world) |
| `history` | optional: last steps, branches and versions, for the editor only (section 3.1) |

A document has: `kind` (`world` or `region`), `id`, `name`, `size` (grid N x N), `km` (side, km), `latN`, `latS`, `seed`,
`elevation_q05_int16_b64` (heights in 0.5 m steps, int16, base64), `biome_u8_b64`, `vscale`, `manual`, `style`, **`exportTarget`** (the export target of the project; present on every document, only the
world's is used; missing or unknown means `unity`), and the drawn objects `rivers`, `roads`, `pois`, `cliffs`, `canyons`,
`plots`, `zones`, `lakes`, `vegZones`, `vegBiome`, `towns`, `proposals`, `sketch`, `ref`. For `sketch`, `generation` and
`genBaseline` see «Sketch and generation».

**What the person has arranged** is optional and used by the editor only. It is part of the document and of its history.

| Key of a document | Meaning |
|---|---|
| `isExcluded` | `true` on a region: it stays out of the archive of the world |
| `link` | on a region: what it and its place in the world were like when they were linked last, see below; no step of the history |
| `folders[]` | at most 2000 folders of «Структура», see below; a folder is known by its `id` |
| `sightSets[]` | at most 100 sets of visibility: `{id, name, layers: {layer id: boolean}, folders: [ids of hidden ones], objects: [uids of hidden ones]}` |
| `mapLooks[]` | at most 40 named combinations of a picture, overlays and layers, see below; like `savedViews` they have no step in the history |
| `guideGroups[]` | at most 100 groups of guidelines: `{id, name}` and optional `isLocked: true` |
| `guides[]` | at most 500 guidelines: lines to draw by and to snap to, see below |
| `hierarchies[]` | at most 20 hierarchies of areas made by the person: `{id, name}`; `geo`, `politics` and `climate` are built in and never listed |
| `terrainLayers[]`, `terrainMasks[]`, `terrainTiles[]`, `terrainActive` | layers of heights and biomes over the ground, see «Terrain layers» below |

A folder is `{id, name}` with optional `parent` (id of the outer folder), the flags of the table below and `filter`. A
folder with `filter` is dynamic: it holds nothing and lists what the filter finds. A filter has at least one of `text`,
`kinds[]` (names of the lists), `types[]` (`list:type`), `states[]` (`visible`, `hidden`, `locked`, `unpickable`,
`excluded`, `linked`, `conflict`), `quick` (`favourite`, `pinned`), `owner`, `purpose`, `folder` (id) and `area` (uid of a zone). Every part
that is given must hold.

Each record of `pois`, `towns`, `rivers`, `lakes`, `roads`, `plots`, `zones`, `vegZones`, `cliffs` and `canyons` may have:

| Field | Meaning |
|---|---|
| `folder` | id of its folder; missing or unknown means the top |
| `uid` | id by which a set, a filter or the link of a region names the record, given only when one of them needs it; unique in the document |
| `isLocked`, `isUnpickable`, `isExcluded` | `true`: not changed, not selected on the map, not exported to the game |
| `isFavourite`, `isPinned` | `true`: listed by the quick filters |
| `owner`, `purpose` | 1-60 characters |

A flag of a folder holds for everything inside it, `isFavourite` and `isPinned` of a folder also in the quick filters. A
flag that is off is absent. Ids are strings of 1-40 characters. When a file is read, a damaged folder, set or field is
left out and the rest is kept; a folder whose `parent` is missing, dynamic or leads back to the folder itself lies at the
top. A copy of records into a region gets new folder ids and no `uid`; only the two records of a link share one when they can. What is hidden now is not in the project: it belongs
to the session of the browser.

**The link of a region with the world.** Nothing is synchronized by it: it only lets the editor tell later which of the two
maps has changed. `link` is `{kinds, grid, heights, biomes, objects}`:

| Key | Meaning |
|---|---|
| `kinds[]` | what is linked: `heights`, `biomes` and names of the object lists above; everything else is local |
| `grid` | `{x, y, cols, rows, step}`: the cells of the world inside the frame (`rect`), from cell `x`, `y`; `step` is 1, or more when a cell of the region is larger than one of the world |
| `heights` | `{world, region}`: mean heights of each grid cell on both maps, 0.5 m steps, int16, base64; `null` when not linked |
| `biomes` | `{world, region}`: the prevailing biome of each grid cell, one byte, 0 is water, base64; `null` when not linked |
| `objects[]` | at most 50 000 of `{list, world, region}`. Each side is `null` (the object was not on that map: linking for the first time deletes nothing, so an object of one map stays there and is remembered like this) or `{uid, was}`, where `was` has a short print of each field: its JSON up to 80 characters, or `#length:hash` |

A link that is damaged in any part is left out as a whole, the editor names the region, and both maps open as they are. A
link whose `grid` no longer fits the maps is kept, but it is not used for comparing. Importers must ignore the key.

A guideline is `{id, type, name, pts}`, where `pts` is a list of `[x, y]` in cells, at most 65 536 from the corner:

| `type` | `pts` |
|---|---|
| `point` | the point |
| `line`, `parallel`, `perpendicular` | two different points of an endless line; the name of the type only says how it was drawn |
| `circle` | the middle and a point of the circle |
| `arc` | the beginning, a point between and the end |
| `contour` | 3 to 1000 corners, without the first one again |
| `level` | the place where the height was taken; `h` is the height in metres above the sea |

`isLocked: true` keeps it from being renamed, moved to another group and deleted. Neighbouring points must differ. Optional
`group` is the id of a group of the same document; an unknown id means no group. A lock of a group holds for all its
members and is not written into them. Groups do not contain each other.

A combination is `{id, name, picture, overlays, layers, dimmed, seenThrough}`:

| Field | Meaning |
|---|---|
| `id`, `name` | 1-40 and 1-60 characters; an entry without one of them is left out |
| `picture` | `map`, `natural`, `relief`, `height`, `biome`, `slope`, `moisture`, `warmth`, `hydrology`, `building`, `underground`, `ground` or `technical`; anything else means `map` |
| `overlays[]` | `{id, opacity}`, the lowest first, each layer once: `flatOn`, `wetOn`, `slopeOn`, `rainOn`, `warmOn`, `groundOn`; `opacity` is brought into 0.1 to 1, missing means 0.55 |
| `layers` | `{layer id: boolean}` of the other layers |
| `dimmed[]`, `seenThrough[]` | ids of layers drawn pale, and seen through the ground of the 3D view |

Unknown layers and fields are left out one by one and the rest of the entry is kept. An absent list means no combinations.
Importers must ignore the key, and the archive for a game never holds it.

A damaged entry of `folders`, `sightSets`, `mapLooks`, `guideGroups`, `guides` or `hierarchies`, a second one with the same id and everything over the
limit is left out when the file is read, and the editor tells how many there were. Guidelines and their groups never get
into the archive for a game, and importers must ignore them. What of them is hidden now belongs to the session of the
browser, and the kind and the step of the grid to its settings.

A zone may have `holes`: a list of rings `[[x, y], ...]` in cells, each with at least 3 points, inside its outline.

**Terrain layers.** `elevation_q05_int16_b64` and `biome_u8_b64` always hold the finished map. A document may also say
what it was put together from. Importers must ignore these keys: nothing of them is needed for the finished map.

| Key | Meaning |
|---|---|
| `terrainLayers[]` | at most 32, the lowest first: `{id, name, kind, mode, opacity}` and optional `mask` (id), `isHidden` (left out of the finished map), `isLocked` and `mods`, see below. `kind` is `height` or `biome`; `mode` is `add`, `subtract`, `replace`, `max`, `min`, `blend` or `ops` (the layer holds only operations), for biomes only `replace`; `opacity` is 0 to 1, for biomes the share of the cells |
| `terrainMasks[]` | at most 32: `{id, name, fill}` where `fill`, 0 or 255, is the value outside the tiles; optional `rules` (`{height: [from, to], slope: [from, to], biomes: [indexes], area: uid}`, metres and degrees) it was calculated by and `isTouched: true` when it was changed by hand later. `isAuto: true`: it is made again after edits, never with a rule about biomes; `isStale: true`: it has yet to be made again; `print`: a mark of the outline of the area it was made from |
| `terrainTiles[]` | `[key, mark, data]` for every tile of 64 x 64 cells that holds something. `key` is `owner:index`, the index goes along the rows of tiles. The owner is the id of a layer, an operation or a mask, or `base-height` or `base-biome` for the ground under the layers, which exists only where some layer of that kind has a tile. `mark` 1: int16 in 0.5 m steps, -32768 is an empty cell; `mark` 0: one byte for a cell, 255 is empty for a biome layer, 0 to 255 is the strength for a mask. `data` is base64 |
| `terrainActive` | `{height, biome, mask}`: ids of the layers that take the edits and of the chosen mask; empty means the ground |

`mods` of a height layer is a list of at most 16 operations in the order they act: `{id, op, params, strength}` and
optional `mask` (id), `isHidden`, `isFrozen` (never calculated again) and `isStale` (its tiles belong to older parameters
or ground). The tiles of an operation hold the metres that it adds, with its own strength and mask already in them, and
have no empty cells. They are added to what the layer gives at full strength, before its `opacity` and `mask`. A layer acts
only in the cells that it has drawn; one with the mode `ops` acts everywhere and has no tiles of its own.

| `op` | `params` |
|---|---|
| `smooth` | `radius`, m |
| `terrace` | `step`, m; `riser`, the share of a step that is a slope, 0.02 to 1 |
| `noise` | `amplitude`, m; `size` of the hills, m; `seed` |
| `raise` | `metres`, negative to lower |
| `level` | `height`, m; `way`: `both`, `up` or `down` |
| `rain` | `amount`, 0.05 to 3; `depth`, 0 to 1; `talus`: `yes` or `no`; `seed` |
| `scree` | `angle`, degrees; `passes` |
| `valleys` | `power`, 0.05 to 1 |

The world may have `operationSets[]`, at most 60 reusable sets for the editor: `{id, name, ops: [{op, params, strength}]}`.
A file with sets is `{"format": "kartograf-operations/1", "sets": [{name, ops}]}`. A damaged set is left out.

The layers are opened only when all of them are good and give the finished map beside them. Otherwise they are left out as
a whole, the map opens as it is and the editor says so.

**Areas.** A zone may also have these optional fields, used by the editor only; importers must ignore them:

| Field | Meaning |
|---|---|
| `parents` | `{hierarchy id: uid}`: the main parent of the zone in each hierarchy |
| `links` | `{hierarchy id: [uids]}`: extra links, at most 50 in a hierarchy |
| `rules` | parameters that the zone sets, see below |
| `rulesFrom` | id of the hierarchy that is asked for parameters first |
| `range` | `[from, to]` in metres, `from` below `to`: the heights that the zone stands for |
| `border` | `"shared"`: points in common with other zones move in both |
| `seams` | `[[x, y], ...]` in cells, at most 2000: points where only a stretch of the border is linked |
| `isBorderLocked` | `true`: the outline is not changed |

`rules` has any of `colour` (`#rrggbb`), `outline` (`dash`, `line`, `bold`, `none`), `name`, `lock`, `export` (booleans)
and `kinds` (names of the lists whose objects may stand there). Each is `{value}` with optional `isFrozen: true` and
`from` (the value was taken over from the zone of that name), `when` (only zones of this type inherit it), or
`{isApart: true}`: the parents are not listened to. What is inherited is never written. A parent or a hierarchy that is
not in the document means none, and a circle of parents, which only a merge can make, is broken when it is read. A field
with a damaged value is left out as a whole. A copy on another map keeps the rules and the range; of the links it keeps
only the parents that were copied with it. `colour` and `export` reach the game: as `color` of the zone in `world.json`,
and as a zone that is left out.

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
| `mode`, `isFitted` | 2D only: colouring of the map, one of the values of `picture` above except `natural`; whether the whole map is fitted to the screen |
| `layers` | object `{switch id: boolean}` of the layers that were on; unknown ids are ignored |
| `key` | key combination that shows the view, or an empty string |
| `isSkipped` | `true`: left out of the flight through the views |

Native towns retain `outline` and `options` including the layout seed, alongside the generated geometry. A town is a snapshot of a site. Later terrain edits never silently rebuild the plan. River `falls` contains segment indices. Rebuilding the network replaces only reaches flagged with `runoff: true`. An explicitly traced spring uses `role: "spring"`.

The project file is the only complete record of a map: the archive loses the editing grid. The project file inside an
archive has no `history`. Reopen a map by opening the project file, or the whole archive when it contains one.

### Relief and nature

All these fields are optional and were added in 0.0.0.14 to the same `kartograf/3`. A missing one means the behaviour from
before it existed. A damaged one is left out when the project opens, and the person is told.

| Field | Where | Meaning |
|---|---|---|
| `heights` | world | `{items[], pinned[]}`: the catalogue of heights; an item is `{id, name, kind, value}`, `kind` is `abs` (metres of the map) or `sea` (metres from the sea level); `pinned` has six ids |
| `heightSets[]` | world | named sets `{id, name, items[], pinned[]}` |
| `seaLevel` | world | metres, −9000…9000, for the world and all regions; missing is 0. The heights of the grid do not follow it |
| `blend` | both | width of the borders of biomes in metres, 0 chooses it automatically. A region without the key uses the one of the world; a region that has it, 0 included, keeps its own |
| `biomeEdges[]` | both | borders that differ from the project: `{a, b}` are numbers of biomes, `a < b`, at most one entry for a pair; `width` in metres, `mode` is `pattern` (default), `smooth` or `sharp` |
| `cliffs[].form`, `canyons[].form` | both | `gentle` for a gentle slope, `river` for a river valley |
| `rivers[].ctrl[]` | both | control points `{u, v, w, d}`: place in parts of the side of the map, optional width and depth in metres. `pts` stays the finished line |
| `rivers[].locked[]` | both | numbers of the stretches between control points that recalculation leaves alone |
| `rivers[].widths[]` | both | width at every point of `pts`, made from `ctrl`; ignored when its length differs |
| operations `ridgeLine`, `valleyLine` | `mods` of a layer | `line[]` of `{u, v, h, w}`: height and width of influence in metres |

Kartograf 0.0.0.13 and older open such a file but ignore these fields: the sea is at 0, a region without `blend` takes the
automatic width, a watercourse has one width, and saving there loses the fields. Two cases lose more: a map with an
operation along a line loses all its terrain layers, and a history with a step about `biomeEdges` is not read.

### Objects and networks

All these fields are optional and were added in 0.0.0.15 to the same `kartograf/3`. A missing one means the behaviour from
before it existed. Nothing is turned into the new records when an older map opens. A damaged entry of a list, a second one
with the same id and everything over the limit is left out when the file is read. Lengths are metres, places are cells of
the map, turns are degrees clockwise. **None of this reaches the archive for a game yet**, except roads, settlements and
vegetation zones in the form described in section 2.2; the export window tells how much is left out.

| List of a document | At most | Entry |
|---|---|---|
| `placed[]` | 5000 | an object, see below |
| `components[]` | 300 | a series: `{id, name, version, parts[], past[]}`, `past` keeps `{version, parts}` for the instances that have not moved to the new version |
| `arrays[]` | 300 | `{id, name, kind, count, rows, step, rowStep, radius, turn, facing, spread, turnSpread, sizeSpread, seed, sample, x, y}` and optional `ring`; `kind` is `line`, `ring`, `grid`, `path` or `area`; `facing` is `keep`, `along` or `out`; its members are ordinary objects in `placed` |
| `pickSets[]` | 200 | a saved selection: `{id, name, objects[]}` with ids of `placed` and `uid`s of other records, or `{id, name, kind, of: [id, id]}` with `kind` `union`, `common` or `minus` of two other sets |
| `grovePresets[]` | 100 | settings of a grove under a name: `{id, name, zone, rules}` |
| `accepted[]` | 2000 | overlaps that a person has found right: `{id, pair: [id, id], models: [text, text]}` |

`objectLimits` (`gap`, `sink`, `near`, `slope`, `road`) on the world holds the limits of the object check that differ from
the usual ones.

A placed object is `{id, name, x, y, turn, scale, axis, isOnSurface, lift}` with exactly one source of its look: `model`
(`house`, `tower`, `wall`, `gate`, `rock`) with optional `size` `[width, height, depth]` and `colour`; `parts[]` of models;
or `component` with `version` and optional `overrides` by the id of a part. Besides:

| Field | Meaning |
|---|---|
| `axis` | `upright`, `normal` (leans with the ground) or `pad` |
| `isOnSurface`, `lift`, `base` | with `true` the height is the ground plus `lift`; otherwise it is `base`, metres of the map |
| `isMirrored` | `true`: mirrored left to right |
| `array`, `slot`, `isOwnPlace` | the array that has made it, its number there, and `true` when changes of the array leave it in its place |
| `cuts[]` | live cuts `{id, cutter, isEnabled, kind}`: `cutter` is the id of another object, `kind` is `minus` (default), `common` or `half`. The opening itself is never stored: it follows both objects |
| `openings[]` | fixed cuts `{ring, low, high, kind, group}` in metres of the object itself |

Objects also take the fields of «What the person has arranged» above. An `id` is unique in the document.

| Field | Where | Meaning |
|---|---|---|
| `vegZones[].placement` | both | planting rules: `seed`, `spacing`, `clump`, `setback`, `fade`, `heightFrom`, `heightTo`, `slopeTo`, `turn`, `turnSpread`, `exclude[]` (rings) and `fill` `{model or component, perHa, spread}` |
| `vegZones[].edits` | both | changes by hand that stay through regeneration: `removed[]` `{x, y, key, seed}`, `added[]` `{x, y, turn, size, kind}`, `glades[]` (rings) |
| `roads[].ctrl[]`, `.locked[]`, `.isStraight` | both | control points `{u, v, r, g}` in parts of the side of the map, `r` metres of fill (+) or cut (−), `g` the greatest grade in per cent from here on; numbers of pinned stretches; straight lines between the points. `pts` stays the finished line |
| `roads[].surface`, `.lanes`, `.shoulder`, `.isMarked`, `.travel[]` | both | `earth`, `gravel`, `cobbles`, `planks` or `asphalt`; 1-8; metres on each side; markings; `foot`, `horse`, `cart`, `car` |
| `roads[].profile` | both | the settings used last: `{kind, grade, rise}`, `kind` is `ground`, `level`, `fill` or `cut`. The ground itself is in the heights |
| `roads[].spans[]` | both | stretches off the ground: `{kind: 'bridge' or 'tunnel', pts, clear}`. A tunnel also has a route in `caves`, which is independent of the road afterwards |
| `roads[].joins[]` | both | places where the road meets others at the same level |
| `isKept` of a part of a town | both | `true` on a building, street or wall: a new plan goes around it |
| `options.layout` of a town | both | `radial` and `linear` besides the older ones |

Kartograf 0.0.0.14 and older open such a file but do not know these fields. What is lost by **saving** there: every list of
the first table, so all placed objects, series, arrays, saved selections and accepted overlaps. Fields of roads, zones and
parts of towns are not used there: a grove looks as it would without rules and edits, a bridge or a tunnel is a road on the
ground, moving a road leaves `ctrl` behind its line, and a new plan of a town does not spare the kept parts. Keep a copy
before such a map is opened in an older version.

## Sketch and generation

All these fields are optional and were added in 0.0.0.16 to the same `kartograf/3`. They belong to the editor only and
never go into a game package. Every one is checked when it is read; a broken one is dropped.

`sketch` may stand in the world and in every region; each is a drawing of its own. Coordinates are cells of the document.

| Field | Meaning |
|---|---|
| `sketch.stage` | `sketch` or `points`: the sketch was open last; `model`: the map was |
| `sketch.land[]`, `.lines[]`, `.marks[]` | as before; each element may have the fields below |
| `id` | id of an element, given when something has to name it |
| `nodes[]`, `isSharp` | points the curve was drawn by; `true` for straight pieces between them. `pts` stays the finished line |
| `follow` | `exact`, `approx` or `ignore`: how closely the generator keeps to the element |
| `links[]` | uids of the records of the map that stand for the element, at most 200 |
| `isLinkOff`, `worldShape[]` | `true`: the world view is frozen, and the outlines it showed then |
| `sketch.notes[]` | `{id, x, y, text}`, at most 400 characters; the generator does not read them |
| `sketch.layers` | category id to `{isHidden, isLocked}` |
| `sketch.underlay` | `{src, x, y, w, h, opacity}`: a picture under the drawing, `src` is a data URL of PNG, JPEG or WebP |

`generation` of a document is a setting and makes no step of the history:

| Field | Meaning |
|---|---|
| `recipes[]` | at most 30 `{id, name, ops[]}`; the list of stages and the nodes show the same `ops` |
| `recipes[].ops[]` | at most 20 `{id, kind, mode, input, params, x, y}`. `kind`: `sketch`, `map`, `relief`, `erosion`, `soften`, `rivers`, `biomes`, `places`, `roads`, `zones`; `mode`: `run`, `skip`, `keep`; `input`: id of the operation it takes its data from; `params`: only the values that differ from the sketch or the usual ones; `x`, `y`: place of the node |
| `recipe` | id of the open recipe |
| `rules[]` | rules of acceptance `{id, category, type, isOn}`; an empty `type` means every type |
| `variants[]` | at most 40 notes `{id, name, seed, at, isFavourite, recipe}`. The grids of a variant are not saved: it is counted again from its recipe and seed |
| `shields[]` | uids of areas that no proposal touches |

`genBaseline` is a list of at most one `{id, n, ground, biomes, records}` and goes through the history with the map:
prints of 64 × 64 blocks of heights and biomes (`Uint16`, base64, 0 means «not from the generator») and of the records the
generator has placed (list, uid, print). What does not match its print counts as made by hand and is protected. A
document without it is protected as a whole.

Kartograf 0.0.0.15 and older open such a file. **Saving** there may drop `generation` and `genBaseline`: recipes, rules and
names of variants are lost, and the whole map counts as made by hand afterwards. Older editors open the sketch only for
the world and may rebuild the map from it. Keep a copy before such a map is opened in an older version.

### Appearance, names and signs

All these fields are optional and were added in 0.0.0.17 to the same `kartograf/3`. They change only the look in the
editor and never the ground, places or lists of a map. The archive for a game gets the 3D style alone. Every field is
checked when it is read; a broken entry of a list is dropped, a broken `appearance` as a whole is dropped with a message.

`appearance` of a document goes through the history with the map:

| Field | Where | Meaning |
|---|---|---|
| `source` | world | the style that was chosen last; `style` of the document stays the finished one |
| `pins[]` | world | ids of categories that a change of style leaves alone |
| `flat` | world | category id to `{path: value}`: what the 2D map has of its own; a category that is missing follows 3D |
| `naming` | world | placing of names: `mode` (`auto`, `mixed`, `manual`), `gap` px, `least`, `sides[]`, `order[]`, `dense`, `language`, `exportLanguage` (kept, not used by the archive yet), `auto[]` of `biomes`, `biomes3D`, `areas3D`: names that are written only on request. Names of biomes are made from the biomes of the map and are not stored |
| `rules[]` | both | at most 60 rules `{id, name, isOn, scope, when, soft, values, preset}`; `scope.kind`: `map`, `area`, `biome`, `mask`, `type`. The first one is the strongest |
| `signs[]` | both | `{id, name, layers[]}`; a layer is a built-in shape, a sign of a place or `picture` (a key of `signPictures`) |
| `signRules[]` | both | `{id, type, sign, view, zoom, prop}`; the first one that fits gives the sign |
| `resources[]` | both | which copies came from the library: `{id, lib, version}`. The copy itself is in the map |

`signPictures` of the world is `{key: data URL of a PNG}`, 128 px at most. It has no steps of its own; pictures that
neither the maps nor their history name are left out on saving.

Fields of a record (place, settlement, river, lake, plot, area, grove, placed object):

| Field | Meaning |
|---|---|
| `ownLook` | `{path: value}`: values of the object itself; they go over every rule |
| `ownSign` | id of a sign |
| `naming` | `short`; `by` (language to text); `past[]` of `{when, text}`; `pin` `[east, south]` in metres from the usual place; `side`; `bend`, −1 to 1; `note` `{value, uid}`: a text that shows a value of an object |

A new region takes the rules, signs and sign rules of its place in the world, except rules of masks, which stay in the
world. A transfer between a region and the world carries the fields of the records and the signs that they name.

Kartograf 0.0.0.16 and older open such a file with the finished 3D style, usual signs and main names. **Saving** there
loses `appearance` and `signPictures`, and a history with steps about `appearance` may be dropped.

A file of the resource library is `{"format": "kartograf-library/1", …}`. It is separate from the project: the library
belongs to the browser, and a project never needs it to open.

### World check and export

Added in 0.0.0.18 to the same `kartograf/3`. The world may have `exportCheck`; importers must ignore it. A missing field
means the usual strictness, nothing ignored and no profiles. Damaged entries are dropped with a message.

| Field of `exportCheck` | Value |
|---|---|
| `strictness` | `free` or `strict`; absent for the usual one |
| `ignored[]` | at most 5000 names of ignored issues, made of the type of the issue and the ids of its objects |
| `profiles[]` | at most 50: `{id, name, target, composition, territory, packages, rules, mode}` |

In a profile `composition` holds the fields of the export dialog, `territory` is `{kind, keys, names, ring}` with `kind`
`world`, `areas`, `regions` or `outline` and `ring` in parts of the side of the world, `packages` is `single` or
`separate`, `rules` has `keep`, `cut` or `drop` by the type of an object, and `mode` is `full` or `changes`. A profile names
no style. The record of the last confirmed package is not in the project: it stays in the browser.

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
| `terrain` | optional: tiles of the terrain layers that the step changed, as in `terrainTiles`; `data` is `null` where the tile was absent |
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
- `caves` is an array of routes. Each has `name`, `radius` in metres (1–2000) and a nonempty `points` list. Each point stores `x`, `y` and `depth` in metres (0–9000) below the current surface. Zero depth indicates an opening. A point may also have its own `radius`, even between two points, and `level`, the name of its level. A route may have `id` and `kept[]` with `{id, x, y}`: contacts with another route that the person has decided to leave. A single point represents a chamber. Adjacent points form straight passages with rounded bends at the stations.

When routes exist, the engine's `world.json` stores them as `caves[]` with `name`, `radius_m` and `points[]`. Each point has `x_m = x * km`, `z_m = y * km`, `y_m = local elevation - depth`, `depth_m` and optional `radius_m` and `level`, where `km` is the document width in kilometres. X and Z measure east and south from the north-west corner. Vertical coordinates use sea level as zero.

The optional GLB adds merged nodes named `settlements`, `rivers`, `lakes`, `placed` (placed objects with their cuts and openings) and `road_bridges` (decks, rails and supports of road bridges) when present. Objects of `placed` have no vector records in `world.json`. The Unity importer takes them from `objects.glb` (section 2.4) and reads this model only for archives made before 0.0.0.19. They use metre units, Y up, triangle normals and vertex colours. The settlement mesh includes streets, bridge decks, buildings and walls. For individual settlements, rivers and lakes, use the vector records in `world.json`. Editor overlays do not filter the geometry. The GLB omits the editor's lighting, procedural fine detail and flow shader.

In `terrain_preview.glb`, X and Z are offset by half the world width to centre the terrain. Each route is one node with one mesh, `passage` (`chamber` for a single point), whose `translation` is its first ring. The mesh is a continuous tube with triangle normals facing inwards: rounded bends, a flat floor 0.55 of the local radius below the centre, the full `radius` at the stations inside the rock and 0.72 of it between them. The path passes within 0.35 of the radius of every station. At zero-depth ends the tube runs on until it leaves the hillside and stops at the ground.

The terrain mesh has real openings: triangles inside a tube are left out, and those at the edge are divided down to about a sixth of the radius first. The new vertices lie on the old faces, so the ground keeps its shape elsewhere. There is no alpha mask. Both meshes can serve as collision geometry. The height maps are not cut: an engine terrain made from them needs its own holes at the openings.
