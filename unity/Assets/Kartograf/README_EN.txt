Kartograf → Unity

The importer comes with every export of Kartograf: the archive holds Kartograf_Unity_Importer.unitypackage (the
«Put the Unity importer into the archive» checkbox), and the «Save the Unity importer» button in the «Export» window
saves it on its own. Install it once: with the project open, double-click the file and press Import.

1. Tools → Картограф → Импорт террейна… (the menu name is in Russian; the window has an RU / EN switch at the top).
2. «ZIP…» — choose the archive Kartograf saved with «Export»; the first checkbox of the «For a game engine» group must
   be on (it is on by default). Unpack an archive larger than 1.8 GB and choose the folder with «Folder…».
   An archive with regions keeps each one in regions/<name>: unpack it and point «Folder…» at a region's folder.
3. «Import». The scene Assets/Kartograf/<map>/<map>.unity is ready:
   terrain, ground layers by biome, rock on steep slopes, gravel in river beds, roads and plots,
   trees, bushes and grass by biome and by vegetation zone, the sea, water in rivers and lakes, place markers,
   the buildings of towns from Magna Urbis, placed objects, roads with their surfaces and road bridges.
   <map> is the name of the map plus its short id from the export, so two maps called the same do not share a folder
   and importing the same map again updates its own assets.

THE WHOLE MAP, TO WALK IT FROM EDGE TO EDGE
In Kartograf: «Export» → «For a game engine» → «The whole map in high resolution: seamless tiles for streaming».
A tile is 1025 × 1025; the number of tiles follows the detail you need (for a 60 km map: 16 × 16 = 3.7 m per point).
In Unity keep «Stream tiles» and «Walker» on:
 • every tile goes into its own scene Assets/Kartograf/<map>/Tiles/Tile_x_z.unity;
 • the main scene holds a light «far view» of the whole map and the loader KartografStreamer on the root object:
   in the game only the tiles nearer than the load radius are loaded, distant ones are unloaded and the far view
   takes their place;
 • all scenes are added to Build Settings (the main one first);
 • the walker stands at the first town: Play, then WASD to walk, the mouse to look (a click captures the cursor,
   Esc releases it), Shift to run, F to fly, the wheel for speed.
To edit a tile by hand open its scene (double-click Tile_x_z.unity; it can be opened additively to the main one).
The load and unload radii are in the inspector of KartografStreamer. For your own character drag it into Player.

Ground textures are computed per tile at the resolution of the heights (up to 1024 per tile; 2048 can be chosen in
the import window): rock by the slopes of the tile itself, river beds and roads by their lines, so the edges stay
sharp at any scale.

QUALITY AND WORLD SCALE
«Quality» — draft, normal, high, maximum: the terrain height error, the detail distance, the cap on trees and the
resolution of ground textures. A tree cap or a texture size set by hand is kept when the quality changes.
«World scale» stretches or shrinks the whole world: size and heights change together and the map pixels stay the
same. Trees and grass keep their numbers per hectare.

PLACED OBJECTS AND ROAD BRIDGES
Houses, towers, walls, rocks, assemblies, series and arrays come from engine/objects.glb with their cuts and openings and
stand on the exported heights. Each is an object of the scene with collision in the group «Размещённые объекты» (placed
objects), road bridges are in «Мосты дорог»: one can walk over a bridge and into an opening. No trees or bushes are put on
them, and no road is painted on the ground below a bridge or over a tunnel. The «Objects and road bridges» toggle turns
them off. With streaming the objects stay in the main scene, as towns do.
Every import puts the meshes and materials of objects into a new folder Objects_<date>_<code> in the folder of the map; the
summary of the import names it. The importer never changes or deletes the earlier folders, so that other scenes keep working,
and they add up over time. Delete one yourself when no scene uses it: without it the objects of that import are lost.
Archives made before Kartograf 0.0.0.19:
 • with the 3D model terrain_preview.glb: objects and bridges are taken from it as two merged meshes; the heights are
   approximate, so they may float or sink, and trees stay under them;
 • without the 3D model: the archive does not have the objects and bridges;
 • the road below bridges and over tunnels is removed by roads_mask.png; a short gap (about three pixels of the mask) may
   stay painted.
For an exact result export the map for Unity again. An older importer does not notice the new file: update it as well.
Not brought over: the entrance of a tunnel or cave (a hole in the terrain), the surface and markings on the bridges themselves,
the building finish of the style. Masonry and planks of objects are plain colours.

ROADS
Archives of Kartograf 0.0.0.20 and newer bring the surface (earth, gravel, cobbles, planks, asphalt), the width, shoulders, lanes
and markings. Every road is in the scene twice: painted on the terrain, to be seen from afar, and as a ribbon that follows the
relief, the object «Дороги» (roads) inside each tile. The ribbon has no collision of its own: one walks on the terrain. With
streaming it loads together with its tile. When you edit the relief of a tile by hand the ribbon does not move: import the map
again or delete it.
 • All ribbons of a map may take about 4 million vertices. What does not fit (narrow roads first) stays painted alone; the
   summary of the import tells how many roads that is.
 • Far away the paint may show in place of a ribbon. The textures of surfaces are built in and do not imitate painted or pixel styles.
 • Streets of towns are painted, as before.
 • The component KartografRoadInfo on the root object keeps for every road its surface, width, shoulder, number of lanes, markings
   and travel modes (foot, horse, cart, car). It does nothing by itself: it is data for your game.
 • Trees keep 3.5 m from the edge of a road and bushes 1.4 m; on shoulders and roads there is no grass either.

GROVES WITH RULES AND EDITS
A grove that has planting rules or edited trees in Kartograf comes plant by plant (engine/plants.bin): places, species, size and
turn are those of the map, removed trees are absent, those put by hand are in place, and stones and series of a grove are among the
placed objects. The importer adds no random trees or bushes there.
 • The export is limited to 300,000 generated plants in a package. Groves beyond that come by their density alone: rules and trees
   removed by hand have no effect there, those put by hand are in place. The export window, the README of the archive and the summary
   of the import tell how many such groves there are.
 • The tree cap of the import window goes to the plants of groves first and thins only random ones. «Tree density» below 1 thins
   groves too, but never what was put by hand; above 1 it does not change exact groves.
 • «World scale» stretches such groves with the world, the sizes of trees included.
 • The places agree with the 2D map of the editor. Its 3D view uses finer ground, so a few plants on steep or wet edges may differ.
 • The models are simple: the shape of crowns comes from the style (rounded, faceted, blocky), but leaves and trunks are not those of
   the editor.
 • When plants.bin is missing, damaged or left from another export, the import goes on: groves are planted by their density, and the
   summary gives the reason.
Ordinary forests and zones without rules or edits are still planted at random by their density.

Every import puts the layers and ribbons of roads, their materials and the tree prefabs into a new folder Roads_trees_<date>_<code> in
the folder of the map. The importer never changes or deletes the earlier ones. Delete one when no scene and no terrain uses it.
Archives made before Kartograf 0.0.0.20 are imported as before: roads painted by their width, groves by density. For surfaces and
exact groves export the map for Unity again and update the importer: an older one does not notice the new data.

VEGETATION
Trees and bushes by biome: how many per hectare, the mix of species (conifers, broadleaf, palms, acacias), size and
grass. The values of the biomes are set in Kartograf (the «Vegetation» tool). Vegetation zones drawn there have
their own values inside the outline and replace the biome. Bushes have a model of their own; with archives made before 0.0.0.20 they are small broadleaf trees.
The multipliers of the style (density, tree size, grass, bushes) come with the style. Any style of the archive can
be chosen in the import window.

MAP STYLE
The style is chosen in Kartograf (⚙ → «Map style») and comes in the export (engine/style/style.json and the ground
textures). The importer takes from it: ground layers, the colours and look of trees and buildings (low-poly, painted,
toon with an outline — the Kartograf/Toon shader, URP only), the colour and transparency of water, the sky (the
Kartograf/SkyGradient shader), the sun, ambient light, haze and URP post-processing. The pixel style adds
KartografPixelate to the camera. All of it lies in the folder of the map.

WHAT IT RUNS ON
Unity 2022.3 LTS and newer; the sources are checked by compiling against Unity 6000.6. URP gives everything.
On the built-in pipeline and on HDRP the toon shader and the style post-processing are missing; on HDRP there is
also no grass and the water is opaque. Both the old and the new input system work.
Ground textures and common materials are created in Assets/Kartograf/Shared and can be replaced with your own:
change the textures of a TerrainLayer; the next import picks the replacement up. The trees of fresh archives are in the
folder Roads_trees_… of their import: a replacement there works for that import, and the next one makes new ones.

From the command line:
Unity.exe -batchmode -projectPath <project> -executeMethod Kartograf.UnityImport.KartografImporter.ImportFromCommandLine -kartograf <export.zip> -quit
