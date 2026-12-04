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
   the buildings of towns from Magna Urbis.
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

VEGETATION
Trees and bushes by biome: how many per hectare, the mix of species (conifers, broadleaf, palms, acacias), size and
grass. The values of the biomes are set in Kartograf (the «Vegetation» tool). Vegetation zones drawn there have
their own values inside the outline and replace the biome. Bushes are small broadleaf instances.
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
Ground textures, trees and materials are created in Assets/Kartograf/Shared and can be replaced with your own:
change the textures of a TerrainLayer, the meshes of the tree prefabs; the next import picks the replacement up.

From the command line:
Unity.exe -batchmode -projectPath <project> -executeMethod Kartograf.UnityImport.KartografImporter.ImportFromCommandLine -kartograf <export.zip> -quit
