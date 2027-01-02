// Картограф → Unity: the engine export's world.json, as JsonUtility classes.
// Only the fields the importer needs; everything else in the file is ignored.
using System;

namespace Kartograf.UnityImport
{
    [Serializable] public class KWorld
    {
        public string format;
        public string id;     // a short stable name of the map: its assets go to a folder named after it (absent in older exports)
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
        public KStyleEntry[] styles;   // the styles of the archive: the one in use and the library (absent in older exports)
        public KVegZone[] veg_zones;   // vegetation zones: outlines with their own trees, grass and bushes
        public KLake[] lakes;          // lakes: outline and water level
        public KVersion road_details;  // roads have a surface, lanes, shoulders (absent before 0.0.0.20 and for other targets)
        public KPlantsInfo plants;     // the plants of groves one by one (absent before 0.0.0.20 and for other targets)
        public KObjects objects;       // placed objects and road bridges (absent before 0.0.0.19 and for other targets)
        public KZone[] zones;          // areas of the map: the number of each is its value in zones_mask.png (absent in older exports)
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

    [Serializable] public class KBiome { public int index; public string id; public string name; public string color; public string splat_file; public string splat_channel; public KVegetation vegetation; }
    [Serializable] public class KMasks { public string wetness; public string rock; public string plots; public string rivers; public string roads; public string zones; public string vegetation; public int resolution; }

    // x_m / z_m: metres from the north-west corner, +x east, +z south
    [Serializable] public class KPt { public float x_m; public float z_m; /* of a watercourse; 0: as the whole line */ public float width_m; }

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

    [Serializable] public class KLine { public float width_m; public KPt[] points; public KFall[] waterfalls; /* of a road with bridges or tunnels: points is the whole line, ground_runs its parts on the ground */ public bool has_spans; public KRun[] ground_runs;
        /* of a road, with road_details: */ public string surface; public int lanes; public float shoulder_m; public bool marked; public string[] travel; public KPt[] joins; }
    [Serializable] public class KVersion { public int version; }

    /// <summary>What plants.bin holds. As with KObjects, only the version tells that it is there.</summary>
    [Serializable] public class KPlantsInfo { public int version; public string file; public long crc32; public int count; public KGroveState[] zones; }
    /// <summary>index: the number of a grove in veg_zones; state: exact (every plant is in the file) or density (only those put by hand).</summary>
    [Serializable] public class KGroveState { public int index; public string state; public int count; }
    [Serializable] public class KRun { public KPt[] points; }

    /// <summary>What objects.glb holds. JsonUtility may make an empty one for a missing key, so only the version tells that it is there.</summary>
    [Serializable] public class KObjects { public int version; public string file; public int placed; public int bridges; public KRing[] footprints; }

    [Serializable] public class KFall { public int segment; }
    [Serializable] public class KStreet { public float width_m; public KPt[] polyline; public bool bridge; }

    [Serializable] public class KTown
    {
        public string name;
        public string culture;
        public int population;
        public KBuilding[] buildings;
        public KStreet[] streets;
        public KWall[] walls;
    }

    [Serializable] public class KBuilding { public string kind; public string roof; public int storeys; public float height_m; public KPt[] polygon; }
    [Serializable] public class KWall { public bool closed; public float thickness_m; public string tower_shape; public KPt[] polyline; public KTower[] towers; }
    [Serializable] public class KTower { public float x_m; public float z_m; public float scale; }

    // vegetation: trees per hectare where the biome (or a zone) covers the ground; the species share, the tree size range, grass and bush cover 0–1
    [Serializable] public class KSpecies { public float conifer, broadleaf, palm, acacia; }
    [Serializable] public class KVegetation { public float trees_per_ha; public KSpecies species; public float[] tree_scale; public float grass, bush; }
    [Serializable] public class KVegZone { public int index; public string name; public float trees_per_ha; public KSpecies species; public float[] tree_scale; public float grass, bush; public KPt[] polygon; public KRing[] holes; }
    [Serializable] public class KLake { public int index; public string name; public float level_m, depth_m; public KPt[] polygon; }
    // holes: the parts of the outline that do not belong to the area; the mask has 0 there. The field is absent when there are none.
    [Serializable] public class KZone { public int index; public string type; public string name; public string color; public string biome; public bool planned_region; public bool in_mask; public KPt[] polygon; public KRing[] holes; }
    [Serializable] public class KRing { public KPt[] polygon; }
    [Serializable] public class KStyleEntry { public string id; public string name; public string file; public bool active; public string tree_shape; }

    /// <summary>Scales the metres of the whole world (size, heights, objects, lines, water) by one factor; the pixel maps stay as they are,
    /// so the terrain, the trees and the water all grow or shrink together.</summary>
    public static class KWorldScale
    {
        public static void Apply(KWorld w, float s)
        {
            if (w == null || !(s > 0f) || Math.Abs(s - 1f) < 1e-6f) return;
            if (w.world != null) { w.world.width_m *= s; w.world.depth_m *= s; w.world.sea_level_m *= s; }
            var hm = w.heightmap;
            if (hm != null)
            {
                hm.min_height_m *= s; hm.max_height_m *= s; hm.height_range_m *= s; hm.metres_per_pixel *= s;
                if (hm.tiles != null) hm.tiles.metres_per_pixel *= s;
            }
            if (w.pois != null) foreach (var p in w.pois) { p.x_m *= s; p.z_m *= s; p.elevation_m *= s; p.footprint_m *= s; p.diameter_m *= s; }
            Lines(w.rivers, s); Lines(w.roads, s);
            if (w.objects != null && w.objects.footprints != null) foreach (var f in w.objects.footprints) Pts(f.polygon, s);
            if (w.towns != null) foreach (var t in w.towns)
            {
                if (t.streets != null) foreach (var st in t.streets) { st.width_m *= s; Pts(st.polyline, s); }
                if (t.buildings != null) foreach (var b in t.buildings) { b.height_m *= s; Pts(b.polygon, s); }
                if (t.walls != null) foreach (var wl in t.walls)
                {
                    wl.thickness_m *= s; Pts(wl.polyline, s);
                    if (wl.towers != null) foreach (var tw in wl.towers) { tw.x_m *= s; tw.z_m *= s; }
                }
            }
            if (w.veg_zones != null) foreach (var z in w.veg_zones)
            {
                Pts(z.polygon, s);
                if (z.holes != null) foreach (var ring in z.holes) Pts(ring.polygon, s);
            }
            if (w.zones != null) foreach (var z in w.zones)
            {
                Pts(z.polygon, s);
                if (z.holes != null) foreach (var ring in z.holes) Pts(ring.polygon, s);
            }
            if (w.lakes != null) foreach (var l in w.lakes) { l.level_m *= s; l.depth_m *= s; Pts(l.polygon, s); }
        }

        static void Lines(KLine[] ls, float s) { if (ls == null) return; foreach (var l in ls) { l.width_m *= s; l.shoulder_m *= s; Pts(l.points, s); Pts(l.joins, s); if (l.ground_runs != null) foreach (var run in l.ground_runs) Pts(run.points, s); } }
        static void Pts(KPt[] ps, float s) { if (ps == null) return; foreach (var p in ps) { p.x_m *= s; p.z_m *= s; p.width_m *= s; } }
    }
}
