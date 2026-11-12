// Картограф → Unity: the engine export's world.json, as JsonUtility classes.
// Only the fields the importer needs; everything else in the file is ignored.
using System;

namespace Kartograf.UnityImport
{
    [Serializable] public class KWorld
    {
        public string format;
        public string name;
        public KWorldInfo world;
        public KHeightmap heightmap;
        public KBiome[] biomes;
        public KMasks masks;
        public KPoi[] pois;
        public KLine[] rivers;
        public KLine[] roads;
        public KTown[] towns;
        public KStyleRef style;   // engine/style/style.json: the map style (absent in older exports)
    }

    [Serializable] public class KWorldInfo { public float width_m; public float depth_m; public float sea_level_m; }

    [Serializable] public class KHeightmap
    {
        public string file;
        public int resolution;
        public float min_height_m;
        public float max_height_m;
        public float height_range_m;
        public float metres_per_pixel;
        public KTiles tiles;   // high-resolution export: the terrain comes in tiles, the file above is a smaller overview
    }

    [Serializable] public class KTiles
    {
        public int count;            // tiles per side
        public int resolution;       // samples per tile side (2^n+1); neighbours share their edge row
        public float metres_per_pixel;
        public int grid;
        public string folder;        // relative to world.json
        public string file_pattern;  // tile_{x}_{z}.png, x east, z = 0 the northern row
    }

    [Serializable] public class KBiome { public int index; public string id; public string name; public string color; public string splat_file; public string splat_channel; }
    [Serializable] public class KMasks { public string rock; public string plots; public string rivers; public string roads; public string zones; public int resolution; }

    // x_m / z_m: metres from the north-west corner, +x east, +z south
    [Serializable] public class KPt { public float x_m; public float z_m; }

    [Serializable] public class KPoi
    {
        public string type;
        public string name;
        public string biome;
        public float x_m;
        public float z_m;
        public float elevation_m;
        public float footprint_m;
        public float diameter_m;
    }

    [Serializable] public class KLine { public float width_m; public KPt[] points; }

    [Serializable] public class KTown
    {
        public string name;
        public string culture;
        public int population;
        public KBuilding[] buildings;
        public KWall[] walls;
    }

    [Serializable] public class KBuilding { public string kind; public string roof; public int storeys; public float height_m; public KPt[] polygon; }
    [Serializable] public class KWall { public bool closed; public float thickness_m; public string tower_shape; public KPt[] polyline; public KTower[] towers; }
    [Serializable] public class KTower { public float x_m; public float z_m; public float scale; }
}
