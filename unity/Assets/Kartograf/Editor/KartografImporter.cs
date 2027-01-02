// Картограф → Unity: builds a ready scene from Картограф's engine export (ZIP or folder):
// terrain tiles from the 16-bit heightmap, ground layers from the biome splats and rock/river/road masks,
// trees and grass by biome, sea and river water, labelled places, and the buildings of imported towns.
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.SceneManagement;
using Object = UnityEngine.Object;

namespace Kartograf.UnityImport
{
    public sealed class KImportOptions
    {
        public int tiles;                 // 0 = auto
        public bool trees = true;
        public float treeDensity = 1f;
        public int maxTrees = 150000;
        public bool grass = true;
        public bool sea = true;
        public bool rivers = true;
        public bool markers = true;
        public bool towns = true;
        public bool objects = true;       // placed objects and road bridges, and no trees on them
        public bool newScene = true;
        public bool stream = true;        // tiled maps: every tile its own scene, loaded around the player
        public bool walker = true;        // a walker to try the map out
        public int quality = 1;           // 0 draft, 1 normal, 2 high, 3 maximum (see KQuality)
        public float worldScale = 1f;     // the world's metres and heights scaled by this (the pixel maps stay the same)
        public float AppliedScale { get { return worldScale > 0f && Math.Abs(worldScale - 1f) > 1e-4f ? worldScale : 1f; } }
        public string styleFile;          // a style file of the archive; null = the style in use
        public bool bushes = true;        // small bushes between the trees, by the biome's and the zones' bush cover
        public bool lakes = true;         // lake water surfaces at their levels
        public int alphaRes = 0;          // ground-texture texels per tile side; 0 = auto (as fine as the heights, ≤ 1024)
    }

    /// <summary>Presets of the «Качество» popup: the height error of the terrain, the detail distance, the tree cap and the ground texture size.</summary>
    public static class KQuality
    {
        public static readonly string[] Names = { "Черновик", "Обычное", "Высокое", "Максимальное" };
        public static readonly string[] NamesEn = { "Draft", "Normal", "High", "Maximum" };
        public static readonly float[] PixelError = { 12f, 4f, 2f, 1f };
        public static readonly float[] DetailDistance = { 70f, 140f, 200f, 280f };
        public static readonly int[] MaxTrees = { 60000, 150000, 300000, 500000 };
        public static readonly int[] AlphaRes = { 512, 0, 1024, 2048 };
    }

    /// <summary>An opened export: where world.json lives and its contents.</summary>
    public sealed class KExport
    {
        public IKSource src; public string basePath; public KWorld world; public string sourcePath;
        public int version = 1;          // the number after the slash in world.json's format
        public const int Known = 2;      // the newest format this importer was written for

        public static KExport Open(string path)
        {
            if (string.IsNullOrEmpty(path)) throw new Exception(KL.T("Не выбран файл экспорта.", "No export file is chosen."));
            IKSource src;
            if (Directory.Exists(path)) src = new FolderSource(path);
            else if (File.Exists(path)) src = new ZipSource(path);
            else throw new FileNotFoundException(KL.T("Не найден ", "Not found: ") + path);
            string wj = null;
            foreach (var n in src.Names)
                if ((n == "world.json" || n.EndsWith("/world.json")) && (wj == null || n.Length < wj.Length)) wj = n;
            if (wj == null) throw new Exception(KL.T("В экспорте нет world.json. В Картографе в окне «Экспорт» оставьте включённой первую галочку в группе «Для движка».", "The export has no world.json. In the «Export» window of Kartograf keep the first checkbox of the «For a game engine» group on."));
            var w = JsonUtility.FromJson<KWorld>(Encoding.UTF8.GetString(src.Read(wj)));
            if (w == null || w.format == null || !w.format.StartsWith("kartograf-world") || w.heightmap == null || w.world == null)
                throw new Exception(KL.T("world.json не из Картографа или повреждён.", "world.json is not from Kartograf or is damaged."));
            int ver = 1; int slash = w.format.LastIndexOf('/'); if (slash >= 0) int.TryParse(w.format.Substring(slash + 1), out ver);
            return new KExport { src = src, basePath = wj.Substring(0, wj.Length - "world.json".Length), world = w, sourcePath = path, version = ver };
        }

        public bool Has(string rel) { return !string.IsNullOrEmpty(rel) && src.Has(basePath + rel); }
        public byte[] Read(string rel) { return src.Read(basePath + rel); }
        public long Size(string rel) { return src.Size(basePath + rel); }
        public Mask ReadMask(string rel) { return Has(rel) ? Mask.FromPng(Read(rel)) : null; }

        public KTiles Tiles { get { var t = world.heightmap.tiles; return t != null && t.count > 0 && t.resolution > 0 && !string.IsNullOrEmpty(t.folder) ? t : null; } }
        public float MetresPerPixel { get { var t = Tiles; return t != null ? t.metres_per_pixel : world.world.width_m / Math.Max(1, world.heightmap.resolution - 1); } }

        public static int[] TileChoices(int M) { var l = new List<int>(); for (int t = 1; t <= 8; t *= 2) if ((M - 1) / t >= 64) l.Add(t); return l.ToArray(); }

        public int AutoTiles()
        {
            int M = world.heightmap.resolution, T = 1; float size = world.world.width_m;
            while (size / T > 26000f && (M - 1) / (T * 2) >= 128) T *= 2;
            return T;
        }
    }

    public static class KartografImporter
    {
        // trees per hectare where a biome covers the ground fully, and the mix of tree kinds (conifer, broadleaf, palm, acacia)
        sealed class Mix { public float perHa; public float[] share; public float sMin, sMax; public Mix(float perHa, float[] share, float sMin, float sMax) { this.perHa = perHa; this.share = share; this.sMin = sMin; this.sMax = sMax; } }
        static readonly Dictionary<string, Mix> TreeMix = new Dictionary<string, Mix>
        {
            { "taiga",     new Mix(320, new[] { 1f, 0f, 0f, 0f }, 0.75f, 1.25f) },
            { "mixed",     new Mix(260, new[] { 0.5f, 0.5f, 0f, 0f }, 0.75f, 1.2f) },
            { "broadleaf", new Mix(220, new[] { 0f, 1f, 0f, 0f }, 0.8f, 1.3f) },
            { "jungle",    new Mix(380, new[] { 0f, 0.55f, 0.45f, 0f }, 0.9f, 1.5f) },
            { "swamp",     new Mix(60,  new[] { 0.2f, 0.8f, 0f, 0f }, 0.55f, 0.9f) },
            { "medit",     new Mix(35,  new[] { 0.15f, 0.85f, 0f, 0f }, 0.5f, 0.85f) },
            { "savanna",   new Mix(6,   new[] { 0f, 0f, 0.1f, 0.9f }, 0.8f, 1.2f) },
            { "alpine",    new Mix(12,  new[] { 1f, 0f, 0f, 0f }, 0.45f, 0.8f) },
            { "meadow",    new Mix(4,   new[] { 0.2f, 0.8f, 0f, 0f }, 0.7f, 1.1f) },
            { "steppe",    new Mix(1.5f, new[] { 0f, 0.6f, 0f, 0.4f }, 0.5f, 0.8f) },
            { "tundra",    new Mix(1,   new[] { 1f, 0f, 0f, 0f }, 0.35f, 0.55f) },
        };
        static readonly Dictionary<string, float> GrassAmount = new Dictionary<string, float>
        {
            { "meadow", 1f }, { "steppe", 0.8f }, { "alpine", 0.7f }, { "savanna", 0.6f }, { "medit", 0.55f }, { "swamp", 0.6f },
            { "tundra", 0.4f }, { "mixed", 0.25f }, { "broadleaf", 0.3f }, { "jungle", 0.2f }, { "taiga", 0.12f },
        };
        static readonly HashSet<string> NaturePoi = new HashSet<string> { "cave", "oasis", "peak", "landmark" };

        sealed class Ctx
        {
            public KExport ex; public KWorld w; public KImportOptions o; public Pipe pipe; public KStyle st;
            public int M, T, A; public float size, lo, range, mpp;
            public ushort[] H;
            public Mask[] splat; public Mask rock, rivers, roads, plots, wetness;
            public KLine[] roadLines;
            public List<LayerDef> layers = new List<LayerDef>();
            public int[] biomeLayer;            // per export biome → layer index or -1
            public int[] biomeSplat, biomeCh;   // where each biome's weight is stored
            public int seabed = -1, rockL = -1, riverL = -1, roadL = -1, plotL = -1;
            public Terrain[,] tiles; public string slug, dir;
            public GameObject root;
            public StringBuilder log = new StringBuilder();
            public List<TreeInstance>[,] treePlan; public TreePrototype[] treeProtos;
            public DetailPrototype grassProto; public float[] grassAmount;
            public Mask vegMask; public KVegZone[] vegZones;   // vegetation zones: the mask holds each zone's number (1-based)
            // fresh archives only, null for older ones:
            public List<KRoadCoat> roadCoats; public int[] roadCoatLayers;   // what is painted for country roads; surface → ground layer or -1
            public KRoadStrips roadStrips; public KRoadMesh roadMesh; public KPlants plants;
            public string ownFolder;   // the new assets of this import, see KOwnFolder

            public string OwnFolder() { return ownFolder ?? (ownFolder = KOwnFolder.Make(dir, "Roads_trees")); }

            public float Ground(float X, float Z) // metres, Unity coordinates (x east, z north)
            {
                float fx = X / size * (M - 1), fy = (size - Z) / size * (M - 1);
                if (fx < 0) fx = 0; else if (fx > M - 1) fx = M - 1;
                if (fy < 0) fy = 0; else if (fy > M - 1) fy = M - 1;
                int x0 = (int)fx, y0 = (int)fy, x1 = Math.Min(M - 1, x0 + 1), y1 = Math.Min(M - 1, y0 + 1); float tx = fx - x0, ty = fy - y0;
                float a = H[y0 * M + x0], b = H[y0 * M + x1], c = H[y1 * M + x0], d = H[y1 * M + x1];
                return lo + ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty) / 65535f * range;
            }

            public float Biome(int b, float fx, float fy) { return biomeSplat[b] < 0 ? 0 : splat[biomeSplat[b]].At(fx, fy, biomeCh[b]); }
            public float MaskAt(Mask m, float fx, float fy) { return m == null ? 0 : m.At(fx, fy, 0); }
        }

        static string Cancelled { get { return KL.T("Отменено.", "Cancelled."); } }

        static bool Step(string title, string info, float p)
        {
            if (Application.isBatchMode) return false;
            return EditorUtility.DisplayCancelableProgressBar(KL.T("Картограф", "Kartograf") + " → Unity: " + title, info, p);
        }

        public static string Import(string path, KImportOptions o)
        {
            var c = new Ctx { ex = KExport.Open(path), o = o, pipe = KAssets.Pipeline() };
            KWorldScale.Apply(c.ex.world, o.AppliedScale);
            c.st = KStyleKit.Load(c.ex, o.styleFile);
            try { return Run(c); }
            finally { EditorUtility.ClearProgressBar(); }
        }

        static string Run(Ctx c)
        {
            var w = c.w = c.ex.world; var hm = w.heightmap;
            c.M = hm.resolution; c.size = w.world.width_m; c.lo = hm.min_height_m; c.range = Math.Max(1f, hm.height_range_m);
            var tiled = c.ex.Tiles;
            c.mpp = tiled != null ? tiled.metres_per_pixel : c.size / (c.M - 1);
            if (tiled != null)
            {
                // high-resolution export: tiles carry the terrain, the overview heightmap and the masks share one smaller grid
                c.T = tiled.count;
                if (tiled.resolution < 33 || tiled.resolution > 4097 || ((tiled.resolution - 1) & (tiled.resolution - 2)) != 0) throw new Exception(KL.T("Тайл высот должен быть 2^n+1 точек, а в экспорте ", "A height tile must be 2^n+1 points, the export has ") + tiled.resolution + ".");
                if ((c.M - 1) % c.T != 0) throw new Exception(KL.T("Обзорная карта высот не делится на тайлы — экспорт повреждён.", "The overview heightmap does not divide into the tiles — the export is damaged."));
            }
            else
            {
                if (c.M < 65 || c.M > 4097 || ((c.M - 1) & (c.M - 2)) != 0) throw new Exception(KL.T("Сторона карты высот должна быть 2^n+1 (513, 1025, 2049, 4097), а в экспорте ", "The side of the heightmap must be 2^n+1 (513, 1025, 2049, 4097), the export has ") + c.M + ".");
                c.T = c.o.tiles > 0 ? c.o.tiles : c.ex.AutoTiles();
                if ((c.M - 1) % c.T != 0 || (c.M - 1) / c.T < 32) c.T = 1;
            }
            c.A = c.M - 1; // alphamap side across the whole map
            c.slug = FolderName(w);
            c.dir = KAssets.Root + "/" + c.slug;

            // ---- read ----
            if (Step(KL.T("чтение", "reading"), KL.T("Карта высот ", "Heightmap ") + c.M + "×" + c.M, 0.02f)) return Cancelled;
            var rb = c.ex.Read(hm.file);
            if (rb.Length != c.M * c.M * 2) throw new Exception(KL.T("Размер ", "The size of ") + hm.file + KL.T(" не совпадает с разрешением ", " does not match the resolution ") + c.M + ".");
            c.H = new ushort[c.M * c.M];
            for (int i = 0; i < c.H.Length; i++) c.H[i] = (ushort)(rb[2 * i] | (rb[2 * i + 1] << 8));
            rb = null;
            if (Step(KL.T("чтение", "reading"), KL.T("Маски биомов, скал, рек и дорог", "Masks of biomes, rock, rivers and roads"), 0.06f)) return Cancelled;
            var splatFiles = new List<string>();
            var biomes = w.biomes ?? new KBiome[0];
            c.biomeSplat = new int[biomes.Length]; c.biomeCh = new int[biomes.Length]; c.biomeLayer = new int[biomes.Length];
            for (int b = 0; b < biomes.Length; b++)
            {
                c.biomeLayer[b] = -1; c.biomeSplat[b] = -1;
                if (!c.ex.Has(biomes[b].splat_file)) continue;
                int k = splatFiles.IndexOf(biomes[b].splat_file); if (k < 0) { splatFiles.Add(biomes[b].splat_file); k = splatFiles.Count - 1; }
                c.biomeSplat[b] = k; c.biomeCh[b] = Math.Max(0, "RGBA".IndexOf(biomes[b].splat_channel ?? "R", StringComparison.Ordinal));
            }
            c.splat = new Mask[splatFiles.Count];
            for (int k = 0; k < splatFiles.Count; k++) c.splat[k] = c.ex.ReadMask(splatFiles[k]);
            if (w.masks != null) { c.wetness = c.ex.ReadMask(w.masks.wetness); c.rock = c.ex.ReadMask(w.masks.rock); c.rivers = c.ex.ReadMask(w.masks.rivers); c.roads = c.ex.ReadMask(w.masks.roads); c.plots = c.ex.ReadMask(w.masks.plots); c.vegMask = c.ex.ReadMask(w.masks.vegetation); }
            bool hasRoadDetails = KRoadLook.HasData(w);
            // with details country roads have layers of their own, and the common one is left to the streets of towns
            var roads = hasRoadDetails ? new List<KLine>() : KRoadPaint.Lines(w, c.roads);
            if (w.towns != null) foreach (var t in w.towns)
                if (t.streets != null) foreach (var st in t.streets)
                    if (!st.bridge && st.polyline != null) roads.Add(new KLine { width_m = st.width_m, points = st.polyline });
            c.roadLines = roads.ToArray();
            if (hasRoadDetails) { c.roadCoats = KRoadLook.Coats(w); c.roadStrips = new KRoadStrips(w, roads, c.size); }
            c.vegZones = w.veg_zones ?? new KVegZone[0];

            // ---- which ground layers this map needs ----
            int step = Math.Max(1, c.M / 512);
            for (int b = 0; b < biomes.Length; b++)
            {
                LayerDef def;
                if (c.biomeSplat[b] < 0 || !KAssets.Biome.TryGetValue(biomes[b].id ?? "", out def)) continue;
                if (c.splat[c.biomeSplat[b]].Max(c.biomeCh[b], step) < 26) continue; // under 10 % everywhere: blended away
                c.biomeLayer[b] = c.layers.Count; c.layers.Add(def);
            }
            bool hasSea = false; for (int i = 0; i < c.H.Length; i += 3) if (c.lo + c.H[i] / 65535f * c.range < c.w.world.sea_level_m) { hasSea = true; break; }
            if (hasSea || c.layers.Count == 0) { c.seabed = c.layers.Count; c.layers.Add(KAssets.Seabed); }
            if (c.rock != null && c.rock.Max(0, step) > 60) { c.rockL = c.layers.Count; c.layers.Add(KAssets.Rock); }
            if (c.rivers != null && w.rivers != null && w.rivers.Length > 0 && c.rivers.Max(0, 1) > 40) { c.riverL = c.layers.Count; c.layers.Add(KAssets.Riverbed); }
            if (c.plots != null && c.plots.Max(0, 1) > 0) { c.plotL = c.layers.Count; c.layers.Add(KAssets.Plot); }
            if (c.roads != null && c.roads.Max(0, 1) > 40 && (!hasRoadDetails || roads.Count > 0)) { c.roadL = c.layers.Count; c.layers.Add(KAssets.Road); }

            // ---- scene ----
            if (c.o.newScene)
            {
                if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return Cancelled;
                EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            }
            KAssets.EnsureFolder(c.dir);
            if (Step(KL.T("слои", "layers"), KL.T("Текстуры земли: ", "Ground textures: ") + c.layers.Count + KL.T(" слоёв", " layers"), 0.1f)) return Cancelled;
            var tl = KStyleKit.Layers(c.ex, c.st, c.layers, c.dir);
            if (hasRoadDetails && c.roadCoats.Count > 0) tl = WithRoads(c, tl);
            c.root = new GameObject(w.name + " (Картограф)");
            if (hasRoadDetails && w.roads != null && w.roads.Length > 0) c.root.AddComponent<Kartograf.Runtime.KartografRoadInfo>().Fill(KRoadLook.Describe(w));

            // ---- terrain tiles ----
            int tr = tiled != null ? tiled.resolution : (c.M - 1) / c.T + 1; float ts = c.size / c.T;
            // ground textures as fine as the heights (rock from the tile's own slopes, rivers and roads drawn from their lines)
            int aRes = c.o.alphaRes > 0 ? c.o.alphaRes : Math.Min(1024, Math.Max(c.A / c.T, tr - 1));
            aRes = Mathf.Clamp(Mathf.ClosestPowerOfTwo(aRes), 16, 4096);
            c.tiles = new Terrain[c.T, c.T];
            Material tmat = null; var rp = GraphicsSettings.currentRenderPipeline; if (rp != null) tmat = rp.defaultTerrainMaterial;
            bool stream = c.o.stream && c.T > 1;
            if (c.o.trees) { if (Step(KL.T("деревья", "trees"), KL.T("Расстановка по биомам", "Placing by biome"), 0.12f)) return Cancelled; TreesPlan(c); }
            bool grassOk = c.o.grass && c.pipe != Pipe.HDRP; // a coarse map gets blotchy grass, but the choice stays open
            if (grassOk) GrassSetup(c);
            var master = SceneManager.GetActiveScene();
            string[] scenePaths = stream ? new string[c.T * c.T] : null; var proxies = stream ? new GameObject[c.T * c.T] : null;
            GameObject proxyRoot = null; Material proxyMat = null;
            // Unity keeps one untitled scene at a time: the main scene gets its file before the tile scenes are made
            if (stream && string.IsNullOrEmpty(master.path)) EditorSceneManager.SaveScene(master, c.dir + "/" + c.slug + ".unity");
            if (stream) { KAssets.EnsureFolder(c.dir + "/Tiles"); proxyRoot = new GameObject("Дальний план"); proxyRoot.transform.SetParent(c.root.transform, false); proxyMat = ProxyMaterial(c); }
            for (int tz = 0; tz < c.T; tz++) for (int tx = 0; tx < c.T; tx++)
            {
                int idx = tz * c.T + tx; float p0 = 0.15f + 0.6f * idx / (c.T * c.T);
                if (Step(KL.T("террейн", "terrain"), KL.T("Тайл ", "Tile ") + (idx + 1) + KL.T(" из ", " of ") + c.T * c.T + (stream ? KL.T(" — своя сцена", " — its own scene") : ""), p0)) return Cancelled;
                Scene sc = default(Scene);
                if (stream) { sc = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive); SceneManager.SetActiveScene(sc); }
                float[,] prox; Mesh roadPart;
                var t = BuildTile(c, tx, tz, tr, aRes, ts, tl, tmat, tiled, grassOk, stream ? 32 : 0, out prox, out roadPart);
                if (stream)
                {
                    string sp = c.dir + "/Tiles/Tile_" + tx + "_" + tz + ".unity";
                    var tdone = t.terrainData;
                    EditorSceneManager.SaveScene(sc, sp);
                    SceneManager.SetActiveScene(master);
                    EditorSceneManager.CloseScene(sc, true);
                    scenePaths[idx] = sp;
                    proxies[idx] = Proxy(c, prox, tx, tz, ts, proxyMat, proxyRoot.transform);
                    // the tile is on disk: let its terrain data go, so hundreds of tiles never sit in memory together
                    AssetDatabase.SaveAssets(); Resources.UnloadAsset(tdone); if (roadPart != null) Resources.UnloadAsset(roadPart);
                }
                else c.tiles[tx, tz] = t;
            }
            if (!stream)
                for (int tz = 0; tz < c.T; tz++) for (int tx = 0; tx < c.T; tx++)
                    c.tiles[tx, tz].SetNeighbors(tx > 0 ? c.tiles[tx - 1, tz] : null, tz < c.T - 1 ? c.tiles[tx, tz + 1] : null, tx < c.T - 1 ? c.tiles[tx + 1, tz] : null, tz > 0 ? c.tiles[tx, tz - 1] : null);
            c.log.AppendFormat(KL.T("Террейн {0}×{0} км, {1}, высоты {2:0}…{3:0} м, {4:0.##} м на точку, текстуры земли {5}² на тайл. ", "Terrain {0}×{0} km, {1}, heights {2:0}…{3:0} m, {4:0.##} m per point, ground textures {5}² per tile. "), c.size / 1000f, c.T == 1 ? KL.T("один тайл ", "one tile ") + tr + "²" : c.T + "×" + c.T + KL.T(" тайлов по ", " tiles of ") + tr + "²", c.lo, c.lo + c.range, c.mpp, aRes);
            c.log.Append(KL.T("Слои земли: ", "Ground layers: ") + string.Join(", ", c.layers.ConvertAll(l => l.title).ToArray()) + ". ");
            if (c.treePlan != null) { int nt = 0; foreach (var l in c.treePlan) nt += l.Count; c.log.Append(KL.T("Деревьев: ", "Trees: ") + nt + ". "); }
            ReportRoads(c, hasRoadDetails);
            Kartograf.Runtime.KartografStreamer streamer = null;
            if (stream)
            {
                streamer = c.root.AddComponent<Kartograf.Runtime.KartografStreamer>();
                streamer.tiles = c.T; streamer.tileSize = ts; streamer.origin = Vector3.zero; streamer.scenes = scenePaths; streamer.proxies = proxies;
                // small tiles: the ring of neighbours; big ones (tens of km): only the neighbours you are getting close to
                streamer.loadRadius = Math.Min(Math.Max(1500f, ts * 1.15f), Math.Max(6000f, ts * 0.35f)); streamer.unloadRadius = streamer.loadRadius + Math.Max(600f, Math.Min(ts * 0.6f, 3000f));
                c.log.AppendFormat(KL.T("Стриминг: {0} сцен тайлов, вокруг игрока грузятся тайлы ближе {1:0.#} км. ", "Streaming: {0} tile scenes, the tiles nearer than {1:0.#} km load around the player. "), c.T * c.T, streamer.loadRadius / 1000f);
            }
            if (Step(KL.T("вода", "water"), KL.T("Море и реки", "Sea and rivers"), 0.85f)) return Cancelled;
            if (c.o.sea && hasSea) Sea(c);
            if (c.o.rivers && w.rivers != null && w.rivers.Length > 0) Rivers(c);
            if (c.o.lakes && w.lakes != null && w.lakes.Length > 0) Lakes(c);
            if (c.o.markers && w.pois != null && w.pois.Length > 0) Markers(c);
            if (c.o.towns && w.towns != null && w.towns.Length > 0) { if (Step(KL.T("города", "towns"), KL.T("Здания и стены", "Buildings and walls"), 0.9f)) return Cancelled; Towns(c); }
            if (Step(KL.T("объекты", "objects"), KL.T("Размещённые объекты и мосты дорог", "Placed objects and road bridges"), 0.93f)) return Cancelled;
            var objects = new KObjectsBuilder { ex = c.ex, style = c.st, dir = c.dir, root = c.root.transform, size = c.size, scale = c.o.AppliedScale, isWanted = c.o.objects };
            objects.cancelled = share => Step(KL.T("объекты", "objects"), KL.T("Размещённые объекты и мосты дорог", "Placed objects and road bridges"), 0.93f + 0.05f * share);
            if (!objects.Build(c.log)) return Cancelled;
            Stage(c);
            if (c.o.walker) Walker(c, streamer);
            if (!KStyleKit.IsDefault(c.st))
            {
                Camera pc = Camera.main; if (pc == null) foreach (var r in SceneManager.GetActiveScene().GetRootGameObjects()) { pc = r.GetComponentInChildren<Camera>(); if (pc != null) break; }
                string pn = KStyleKit.Post(c.st, pc, c.root.transform, c.dir);
                c.log.Append(KL.T("Стиль «", "Style «") + c.st.name + KL.T("»: свои текстуры земли, деревья, постройки, вода, небо и свет", "»: its own ground textures, trees, buildings, water, sky and light") + (string.IsNullOrEmpty(pn) ? "" : ", " + pn) + ". ");
            }

            AssetDatabase.SaveAssets();
            string mainPath = SceneManager.GetActiveScene().path;
            if (c.o.newScene)
            {
                mainPath = c.dir + "/" + c.slug + ".unity";
                EditorSceneManager.SaveScene(SceneManager.GetActiveScene(), mainPath);
                c.log.Append(KL.T("Сцена: ", "Scene: ") + mainPath + ". ");
            }
            else EditorSceneManager.MarkSceneDirty(SceneManager.GetActiveScene());
            if (stream)
            {
                var list = new List<string>(); if (!string.IsNullOrEmpty(mainPath)) list.Add(mainPath); list.AddRange(scenePaths);
                AddToBuild(list);
                c.log.Append(string.IsNullOrEmpty(mainPath) ? KL.T("Сохраните сцену и добавьте её в Build Settings первой. ", "Save the scene and add it to Build Settings first. ") : KL.T("Сцены добавлены в Build Settings. ", "The scenes are added to Build Settings. "));
                c.log.Append(KL.T("Нажмите Play: тайлы подгружаются вокруг игрока (WASD, Shift — бег, F — полёт).", "Press Play: tiles load around the player (WASD, Shift to run, F to fly)."));
            }
            Selection.activeGameObject = c.root;
            string summary = c.log.ToString();
            Debug.Log("[Картограф] " + summary);
            return summary;
        }

        // one terrain tile: heights, ground layers, trees and grass; prox gets a coarse (P+1)² copy of its heights for the far view
        static Terrain BuildTile(Ctx c, int tx, int tz, int tr, int aRes, float ts, TerrainLayer[] tl, Material tmat, KTiles tiled, bool grass, int P, out float[,] prox, out Mesh roadPart)
        {
            string tpath = c.dir + "/Terrain_" + tx + "_" + tz + ".asset";
            var td = AssetDatabase.LoadAssetAtPath<TerrainData>(tpath); // re-import reuses the asset: same GUID, scenes keep their references
            if (td == null) { td = new TerrainData(); AssetDatabase.CreateAsset(td, tpath); } // an asset before layers go in, or Unity drops its alpha maps on reload
            else { td.SetTreeInstances(new TreeInstance[0], false); td.treePrototypes = new TreePrototype[0]; td.detailPrototypes = new DetailPrototype[0]; }
            td.heightmapResolution = tr;                            // resolution first, size after it
            td.size = new Vector3(ts, c.range, ts);
            var h = new float[tr, tr];
            if (tiled != null)
            {
                string fn = tiled.folder + "/" + (string.IsNullOrEmpty(tiled.file_pattern) ? "tile_{x}_{z}.png" : tiled.file_pattern).Replace("{x}", tx.ToString()).Replace("{z}", (c.T - 1 - tz).ToString());
                int tw, th; var v = Mask.Png16(c.ex.Read(fn), out tw, out th);
                if (tw != tr || th != tr) throw new Exception(fn + ": " + tw + "×" + th + KL.T(" вместо ", " instead of ") + tr + "×" + tr + ".");
                for (int j = 0; j < tr; j++) { int o = (tr - 1 - j) * tr; for (int i = 0; i < tr; i++) h[j, i] = v[o + i] / 65535f; }
            }
            else for (int j = 0; j < tr; j++)
            {
                int row = (c.M - 1) - (tz * (tr - 1) + j);          // Unity rows run south → north, the image north → south
                int o = row * c.M + tx * (tr - 1);
                for (int i = 0; i < tr; i++) h[j, i] = c.H[o + i] / 65535f;
            }
            td.SetHeights(0, 0, h);
            prox = null;
            if (P > 0) { prox = new float[P + 1, P + 1]; for (int j = 0; j <= P; j++) for (int i = 0; i <= P; i++) prox[j, i] = h[j * (tr - 1) / P, i * (tr - 1) / P]; }
            td.alphamapResolution = aRes; td.baseMapResolution = Math.Min(1024, aRes);
            td.terrainLayers = tl;
            AlphamapsTile(c, td, tx, tz, aRes, h, tr, ts);
            h = null;
            if (c.treePlan != null) { td.treePrototypes = c.treeProtos; td.SetTreeInstances(c.treePlan[tx, tz].ToArray(), true); }
            if (grass) GrassTile(c, td, tx, tz, aRes);
            EditorUtility.SetDirty(td);
            var go = Terrain.CreateTerrainGameObject(td);
            go.name = c.T == 1 ? "Террейн" : "Террейн " + tx + "_" + tz;
            if (P == 0) go.transform.SetParent(c.root.transform, false);
            go.transform.position = new Vector3(tx * ts, c.lo, tz * ts);
            roadPart = c.roadMesh != null ? c.roadMesh.AddTo(go.transform, td, tx, tz) : null;
            var t = go.GetComponent<Terrain>();
            if (tmat != null) t.materialTemplate = tmat;
            t.groupingID = 7310; t.allowAutoConnect = true; t.drawInstanced = true;
            t.heightmapPixelError = KQuality.PixelError[Mathf.Clamp(c.o.quality, 0, 3)]; t.basemapDistance = Math.Max(1500f, ts * 0.4f);
            t.treeDistance = Math.Min(5000f, Math.Max(1500f, c.size * 0.3f)); t.treeBillboardDistance = 400; t.treeMaximumFullLODCount = 400;
            t.detailObjectDistance = KQuality.DetailDistance[Mathf.Clamp(c.o.quality, 0, 3)]; t.detailObjectDensity = 1f;
            return t;
        }

        // ground layers at the tile's own resolution: biome weights from the soft splats, rock from the tile's slopes,
        // riverbeds and roads drawn from their lines (crisp at any scale), plots from their mask
        static void AlphamapsTile(Ctx c, TerrainData td, int tx, int tz, int aRes, float[,] h, int tr, float ts)
        {
            int L = c.layers.Count, rows = Math.Max(1, Math.Min(aRes, (1 << 22) / (aRes * L)));
            var wgt = new float[L]; var biomes = c.w.biomes ?? new KBiome[0];
            float mppH = ts / (tr - 1), X0 = tx * ts, Z0 = tz * ts;
            float[,] riv = c.riverL >= 0 && c.w.rivers != null ? LineRaster(c.w.rivers, c, X0, Z0, ts, aRes, 0.6f, 1.2f) : null;
            float[,] rd = c.roadL >= 0 && c.roadLines.Length > 0 ? LineRaster(c.roadLines, c, X0, Z0, ts, aRes, 0.5f, 1.5f) : null;
            var coats = new List<KeyValuePair<int, float[,]>>(); // ground layer and its strength, from the lowest
            if (c.roadCoats != null) foreach (var coat in c.roadCoats)
            {
                var strength = LineRaster(coat.lines, c, X0, Z0, ts, aRes, 0.5f, 1.5f);
                if (strength != null) coats.Add(new KeyValuePair<int, float[,]>(c.roadCoatLayers[coat.surface], strength));
            }
            for (int z0 = 0; z0 < aRes; z0 += rows)
            {
                int n = Math.Min(rows, aRes - z0); var map = new float[n, aRes, L];
                for (int j = 0; j < n; j++)
                {
                    float Z = Z0 + (z0 + j + 0.5f) / aRes * ts, fy = (c.size - Z) / c.size * (c.M - 1);
                    int hz = Mathf.Clamp(Mathf.RoundToInt((z0 + j + 0.5f) / aRes * (tr - 1)), 1, tr - 2);
                    for (int i = 0; i < aRes; i++)
                    {
                        float X = X0 + (i + 0.5f) / aRes * ts, fx = X / c.size * (c.M - 1);
                        int hx = Mathf.Clamp(Mathf.RoundToInt((i + 0.5f) / aRes * (tr - 1)), 1, tr - 2);
                        Array.Clear(wgt, 0, L); float s = 0;
                        for (int b = 0; b < biomes.Length; b++) { int l = c.biomeLayer[b]; if (l < 0) continue; float v = c.Biome(b, fx, fy); wgt[l] += v; s += v; }
                        if (c.seabed >= 0) { if (s < 1) wgt[c.seabed] += 1 - s; }
                        else if (s <= 0.001f) wgt[0] = 1;
                        if (c.rockL >= 0)
                        {
                            float gx = (h[hz, hx + 1] - h[hz, hx - 1]) * c.range / (2 * mppH), gz = (h[hz + 1, hx] - h[hz - 1, hx]) * c.range / (2 * mppH);
                            float deg = Mathf.Atan(Mathf.Sqrt(gx * gx + gz * gz)) * 57.2958f, above = c.lo + h[hz, hx] * c.range;
                            float rk = above > 0.5f ? Mathf.Clamp01((deg - 31f) / 14f) : 0; rk = rk * rk * (3 - 2 * rk);
                            Over(wgt, c.rockL, rk);
                        }
                        if (c.wetness != null && c.riverL >= 0)
                            Over(wgt, c.riverL, Mathf.InverseLerp(0.56f, 1f, c.MaskAt(c.wetness, fx, fy)) * 0.32f);
                        Over(wgt, c.riverL, riv != null ? riv[z0 + j, i] * 0.9f : c.MaskAt(c.rivers, fx, fy) * 0.9f);
                        Over(wgt, c.plotL, c.MaskAt(c.plots, fx, fy) > 0 ? 0.85f : 0);
                        foreach (var coat in coats) Over(wgt, coat.Key, coat.Value[z0 + j, i]);
                        Over(wgt, c.roadL, rd != null ? rd[z0 + j, i] : c.roadCoats != null ? 0f : c.MaskAt(c.roads, fx, fy));
                        float sum = 0; for (int l = 0; l < L; l++) sum += wgt[l];
                        if (sum <= 0) { wgt[0] = 1; sum = 1; }
                        for (int l = 0; l < L; l++) map[j, i, l] = wgt[l] / sum;
                    }
                }
                td.SetAlphamaps(0, z0, map);
            }
        }

        // the layers of road surfaces after those of the ground, in a folder of this import, and the ribbons made of them
        static TerrainLayer[] WithRoads(Ctx c, TerrainLayer[] ground)
        {
            c.roadCoatLayers = new int[KRoadLook.Count]; for (int k = 0; k < KRoadLook.Count; k++) c.roadCoatLayers[k] = -1;
            var surfaces = new List<int>(); var defs = new List<LayerDef>();
            foreach (var coat in c.roadCoats) if (!surfaces.Contains(coat.surface)) { surfaces.Add(coat.surface); defs.Add(KRoadLook.LayerOf(coat.surface)); }
            string folder = c.OwnFolder(); var made = KAssets.MakeLayers(defs, folder, c.o.AppliedScale);
            var materials = new Material[KRoadLook.Count + 1];
            for (int k = 0; k < made.Length; k++)
            {
                c.roadCoatLayers[surfaces[k]] = c.layers.Count; c.layers.Add(defs[k]);
                materials[surfaces[k]] = KRoadLook.RibbonMaterial(surfaces[k], made[k], folder);
            }
            materials[KRoadLook.Count] = KRoadLook.MarkingMaterial(folder);
            c.roadMesh = new KRoadMesh(c.w, c.size, c.o.AppliedScale, c.mpp, materials, folder);
            var all = new List<TerrainLayer>(ground); all.AddRange(made); return all.ToArray();
        }

        static void ReportRoads(Ctx c, bool hasRoadDetails)
        {
            if (c.roadMesh != null)
            {
                c.log.Append(KL.T("Дорог с полотном, разметкой и обочинами: ", "Roads with a surface, markings and shoulders: ") + c.roadMesh.Laid + ". ");
                if (c.roadMesh.PaintedOnly > 0) c.log.Append(KL.T("Дорог только краской на земле: ", "Roads painted on the ground alone: ") + c.roadMesh.PaintedOnly + KL.T(" — предел полотна ", ": the ribbons are limited to ") + KRoadMesh.MaxVertices + KL.T(" вершин, узкие дороги уступают широким. ", " vertices, and narrow roads give way to wide ones. "));
            }
            if (c.ownFolder != null) c.log.Append(KL.T("Дороги и деревья этого импорта: ", "Roads and trees of this import: ") + c.ownFolder + ". ");
            if (!hasRoadDetails && !KPlants.HasData(c.w)) c.log.Append(KL.T("В архиве нет покрытия дорог и растений рощ: сделайте свежий экспорт для Unity. ", "The archive has no surfaces of roads and no plants of groves: make a fresh export for Unity. "));
        }

        // lines (rivers, roads) stamped into a tile's texel grid: full strength across the width, a soft bank outside it
        static float[,] LineRaster(KLine[] lines, Ctx c, float X0, float Z0, float ts, int aRes, float halfK, float bankTexels)
        {
            var m = new float[aRes, aRes]; float tex = ts / aRes, bank = Math.Max(tex * bankTexels, 1f); bool any = false;
            foreach (var l in lines)
            {
                if (l.points == null || l.points.Length < 2) continue;
                for (int k = 0; k < l.points.Length - 1; k++)
                {
                    // a watercourse may have a width of its own at each point
                    float w0 = l.points[k].width_m > 0 ? l.points[k].width_m : l.width_m, w1 = l.points[k + 1].width_m > 0 ? l.points[k + 1].width_m : l.width_m;
                    float R = Math.Max(tex * 0.5f, Math.Max(w0, w1) * halfK) + bank;
                    float ax = l.points[k].x_m, az = c.size - l.points[k].z_m, bx = l.points[k + 1].x_m, bz = c.size - l.points[k + 1].z_m;
                    if (Math.Max(ax, bx) + R < X0 || Math.Min(ax, bx) - R > X0 + ts || Math.Max(az, bz) + R < Z0 || Math.Min(az, bz) - R > Z0 + ts) continue;
                    int i0 = Math.Max(0, (int)((Math.Min(ax, bx) - R - X0) / tex)), i1 = Math.Min(aRes - 1, (int)((Math.Max(ax, bx) + R - X0) / tex));
                    int j0 = Math.Max(0, (int)((Math.Min(az, bz) - R - Z0) / tex)), j1 = Math.Min(aRes - 1, (int)((Math.Max(az, bz) + R - Z0) / tex));
                    float dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
                    for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++)
                    {
                        float px = X0 + (i + 0.5f) * tex, pz = Z0 + (j + 0.5f) * tex;
                        float t = l2 > 1e-6f ? Mathf.Clamp01(((px - ax) * dx + (pz - az) * dz) / l2) : 0f;
                        float qx = ax + dx * t - px, qz = az + dz * t - pz, d = Mathf.Sqrt(qx * qx + qz * qz);
                        if (d >= R) continue;
                        float half = Math.Max(tex * 0.5f, Mathf.Lerp(w0, w1, t) * halfK); if (d >= half + bank) continue;
                        float v = d <= half ? 1f : 1f - (d - half) / bank; if (v > m[j, i]) { m[j, i] = v; any = true; }
                    }
                }
            }
            return any ? m : null;
        }

        // far view: a coarse mesh of the tile with the map's natural colours, shown while the tile itself is not loaded
        static Material ProxyMaterial(Ctx c)
        {
            var mat = KAssets.Lit("Kartograf_" + c.slug + "_FarView", Color.white, 0.05f);
            if (c.ex.Has("terrain_color.png"))
            {
                var tex = new Texture2D(2, 2, TextureFormat.RGBA32, true);
                if (tex.LoadImage(c.ex.Read("terrain_color.png")))
                {
                    tex.wrapMode = TextureWrapMode.Clamp; tex.name = c.slug + "_far_colour";
                    string tp = c.dir + "/FarView_colour.asset"; if (AssetDatabase.LoadAssetAtPath<Texture2D>(tp) != null) AssetDatabase.DeleteAsset(tp);
                    AssetDatabase.CreateAsset(tex, tp); mat.mainTexture = tex; EditorUtility.SetDirty(mat);
                }
            }
            return mat;
        }

        static GameObject Proxy(Ctx c, float[,] g, int tx, int tz, float ts, Material mat, Transform parent)
        {
            int P = g.GetLength(0) - 1; var vs = new Vector3[(P + 1) * (P + 1)]; var uv = new Vector2[vs.Length]; var tri = new int[P * P * 6];
            for (int j = 0; j <= P; j++) for (int i = 0; i <= P; i++)
            {
                float X = (float)i / P * ts, Z = (float)j / P * ts; int k = j * (P + 1) + i;
                vs[k] = new Vector3(X, g[j, i] * c.range - 0.4f, Z);
                uv[k] = new Vector2((tx * ts + X) / c.size, (tz * ts + Z) / c.size);
            }
            int q = 0; for (int j = 0; j < P; j++) for (int i = 0; i < P; i++) { int a = j * (P + 1) + i; tri[q++] = a; tri[q++] = a + P + 1; tri[q++] = a + 1; tri[q++] = a + 1; tri[q++] = a + P + 1; tri[q++] = a + P + 2; }
            var m = new Mesh { name = "FarView_" + tx + "_" + tz }; m.vertices = vs; m.uv = uv; m.triangles = tri; m.RecalculateNormals(); m.RecalculateBounds();
            KAssets.EnsureFolder(c.dir + "/FarView"); string mp = c.dir + "/FarView/FarView_" + tx + "_" + tz + ".asset";
            if (AssetDatabase.LoadAssetAtPath<Mesh>(mp) != null) AssetDatabase.DeleteAsset(mp);
            AssetDatabase.CreateAsset(m, mp);
            var go = new GameObject("Дальний план " + tx + "_" + tz); go.transform.SetParent(parent, false); go.transform.position = new Vector3(tx * ts, c.lo, tz * ts);
            go.AddComponent<MeshFilter>().sharedMesh = m; var r = go.AddComponent<MeshRenderer>(); r.sharedMaterial = mat; r.shadowCastingMode = ShadowCastingMode.Off;
            return go;
        }

        // a walker at the first city (or the middle of the map), the main camera on its shoulders
        static void Walker(Ctx c, Kartograf.Runtime.KartografStreamer streamer)
        {
            float X = c.size / 2, Z = c.size / 2;
            if (c.w.pois != null) foreach (var p in c.w.pois) if (p.type == "city" || p.type == "village") { X = p.x_m; Z = c.size - p.z_m; break; }
            var go = new GameObject("Игрок (Картограф)");
            go.transform.position = new Vector3(X, Math.Max(c.Ground(X, Z), c.w.world.sea_level_m) + 2f, Z);
            var cc = go.AddComponent<CharacterController>(); cc.height = 1.8f; cc.radius = 0.35f; cc.center = new Vector3(0, 0.9f, 0); cc.slopeLimit = 50f; cc.stepOffset = 0.5f;
            var wk = go.AddComponent<Kartograf.Runtime.KartografWalker>();
            Camera cam = Camera.main; if (cam == null) foreach (var r in SceneManager.GetActiveScene().GetRootGameObjects()) { cam = r.GetComponent<Camera>(); if (cam != null) break; }
            if (cam == null) { var cg = new GameObject("Main Camera"); cam = cg.AddComponent<Camera>(); cg.tag = "MainCamera"; }
            cam.transform.SetParent(go.transform, false); cam.transform.localPosition = new Vector3(0, 1.65f, 0); cam.transform.localRotation = Quaternion.identity;
            cam.nearClipPlane = 0.2f; cam.farClipPlane = Math.Max(3000f, c.size * 1.5f);
            wk.view = cam.transform;
            if (streamer != null) streamer.player = go.transform;
            c.log.Append(KL.T("Игрок стоит у «", "The walker stands at «") + NearestName(c, X, Z) + "». ");
        }

        static string NearestName(Ctx c, float X, float Z)
        {
            if (c.w.pois != null) foreach (var p in c.w.pois) if (Math.Abs(p.x_m - X) < 1 && Math.Abs(c.size - p.z_m - Z) < 1 && !string.IsNullOrEmpty(p.name)) return p.name;
            return KL.T("середины карты", "the middle of the map");
        }

        static void AddToBuild(List<string> paths)
        {
            var list = new List<EditorBuildSettingsScene>(EditorBuildSettings.scenes);
            foreach (var p in paths) if (!string.IsNullOrEmpty(p) && !list.Exists(s => s.path == p)) list.Add(new EditorBuildSettingsScene(p, true));
            EditorBuildSettings.scenes = list.ToArray();
        }

        static void Over(float[] w, int layer, float a)
        {
            if (layer < 0 || a <= 0) return; if (a > 1) a = 1;
            for (int l = 0; l < w.Length; l++) w[l] *= 1 - a;
            w[layer] += a;
        }

        static void TreesPlan(Ctx c)
        {
            var biomes = c.w.biomes ?? new KBiome[0];
            bool isFresh = KPlants.HasData(c.w); int P = KAssets.TreeNames.Length; // species with a share; the shrub comes after them
            if (isFresh) c.plants = KPlants.Load(c.ex, c.size, c.o.AppliedScale, c.log);
            var protos = isFresh ? KTreeKit.Make(c.st, KTreeKit.ShapeFor(c.w, c.o.styleFile), c.OwnFolder()) : KStyleKit.Trees(c.st, c.dir);
            var mixes = new Mix[biomes.Length]; var bushOf = new float[biomes.Length]; var zones = ZonesOf(c);
            for (int b = 0; b < biomes.Length; b++) { mixes[b] = MixOf(c, biomes[b]); bushOf[b] = biomes[b].vegetation != null ? biomes[b].vegetation.bush : 0f; }
            var townBox = new List<Rect>();
            if (c.w.towns != null) foreach (var tn in c.w.towns)
            {
                if (tn.buildings == null || tn.buildings.Length == 0) continue;
                float bx0 = float.MaxValue, bz0 = float.MaxValue, bx1 = float.MinValue, bz1 = float.MinValue;
                foreach (var bd in tn.buildings) if (bd.polygon != null) foreach (var qq in bd.polygon) { bx0 = Math.Min(bx0, qq.x_m); bx1 = Math.Max(bx1, qq.x_m); bz0 = Math.Min(bz0, c.size - qq.z_m); bz1 = Math.Max(bz1, c.size - qq.z_m); }
                if (bx1 > bx0) townBox.Add(Rect.MinMaxRect(bx0 - 15f, bz0 - 15f, bx1 + 15f, bz1 + 15f));
            }
            var footprints = new KFootprints(c.o.objects && KObjectsBuilder.HasData(c.w) ? c.w.objects.footprints : null, c.size);
            // where nothing may be put at random: water, roads, objects and groves whose every plant is known
            Func<float, float, KPlantKind, bool> isTaken = (X, Z, kind) =>
            {
                float fx = X / c.size * (c.M - 1), fy = (c.size - Z) / c.size * (c.M - 1);
                return c.MaskAt(c.rivers, fx, fy) > 0.15f || (c.roadStrips != null ? c.roadStrips.Covers(X, Z, kind) : c.MaskAt(c.roads, fx, fy) > 0.15f)
                    || c.Ground(X, Z) < c.w.world.sea_level_m + 0.6f || footprints.Covers(X, Z) || (c.plants != null && c.plants.IsExactAt(X, Z));
            };
            // fresh archives: the zone by the outlines; what is random at the edge of an exact grove belongs to the ground around it
            Func<float, float, VegZone> zoneOf = (X, Z) =>
            {
                if (c.plants == null) return ZoneAt(c, zones, X / c.size * (c.M - 1), (c.size - Z) / c.size * (c.M - 1));
                int k = c.plants.IsExactAt(X, Z) ? -1 : c.plants.ZoneAt(X, Z); return k < 0 ? null : zones[k];
            };
            float cell = Math.Max(4f, c.size / 1600f); int nc = (int)Math.Ceiling(c.size / cell); float cellHa = cell * cell / 10000f;
            var dens = new float[nc * nc * P]; var bush = new float[nc * nc]; double total = 0;
            float dMul = c.st != null && c.st.vegetation != null ? Math.Max(0f, c.st.vegetation.density_mul) : 1f;
            for (int cz = 0; cz < nc; cz++) for (int cx = 0; cx < nc; cx++)
            {
                float X = (cx + 0.5f) * cell, Z = (cz + 0.5f) * cell, fx = X / c.size * (c.M - 1), fy = (c.size - Z) / c.size * (c.M - 1);
                if (c.Ground(X, Z) < c.w.world.sea_level_m + 0.6f) continue;
                if (c.plants != null && c.plants.IsExactSquare(X - cell / 2, Z - cell / 2, cell)) continue;
                float roadHere = c.roadStrips != null ? 0f : c.MaskAt(c.roads, fx, fy); // strips are compared plant by plant
                float block = Math.Max(c.MaskAt(c.rock, fx, fy) * 1.6f, Math.Max(c.MaskAt(c.rivers, fx, fy), roadHere) * 3f);
                if (c.MaskAt(c.plots, fx, fy) > 0) block = 1;
                foreach (var tb in townBox) if (tb.Contains(new Vector2(X, Z))) { block = 1; break; } // no forest inside towns
                if (block >= 1) continue;
                int o = (cz * nc + cx) * P, bo = cz * nc + cx;
                VegZone zone = zoneOf(X, Z);   // a vegetation zone replaces the biomes under it
                if (zone != null)
                {
                    float n = zone.perHa * cellHa * (1 - block) * c.o.treeDensity * dMul;
                    for (int p = 0; p < P; p++) { dens[o + p] += n * zone.share[p]; total += n * zone.share[p]; }
                    bush[bo] += zone.bush * BushPerHa * cellHa * (1 - block);
                }
                else for (int b = 0; b < biomes.Length; b++)
                {
                    var m = mixes[b]; if (m == null) continue; float wb = c.Biome(b, fx, fy); if (wb <= 0.01f) continue;
                    float n = m.perHa * cellHa * wb * (1 - block) * c.o.treeDensity * dMul;
                    for (int p = 0; p < P; p++) { dens[o + p] += n * m.share[p]; total += n * m.share[p]; }
                    bush[bo] += bushOf[b] * wb * BushPerHa * cellHa * (1 - block);
                }
            }
            // oases: a ring of palms around the water
            var oases = new List<KPoi>(); if (c.w.pois != null) foreach (var q in c.w.pois) if (q.type == "oasis") oases.Add(q);
            // streamed maps keep only the tiles around the player in memory, so they can carry far more trees
            double limit = c.o.stream && c.T > 1 ? Math.Max(c.o.maxTrees, 12000.0 * c.T * c.T) : c.o.maxTrees;
            var known = KnownPlants(c);   // they come first and are never thinned by the limit
            double room = Math.Max(0, limit - known.Count); float scale = total > room ? (float)(room / total) : 1f;
            var rnd = new System.Random(1912); var perTile = new List<TreeInstance>[c.T, c.T];
            for (int a = 0; a < c.T; a++) for (int b2 = 0; b2 < c.T; b2++) perTile[a, b2] = new List<TreeInstance>();
            float ts = c.size / c.T; int placed = 0;
            foreach (var plant in known) PutKnown(c, perTile, plant, ts);
            Action<float, float, int, float> put = (X, Z, p, s) =>
            {
                int tx = Mathf.Clamp((int)(X / ts), 0, c.T - 1), tz = Mathf.Clamp((int)(Z / ts), 0, c.T - 1);
                byte shade = (byte)rnd.Next(205, 256); if (isFresh) s *= KTreeKit.Fit[p];
                perTile[tx, tz].Add(new TreeInstance
                {
                    prototypeIndex = p, position = new Vector3((X - tx * ts) / ts, 0, (Z - tz * ts) / ts),
                    widthScale = s * (0.9f + 0.2f * (float)rnd.NextDouble()), heightScale = s, rotation = (float)(rnd.NextDouble() * Math.PI * 2),
                    color = new Color32(shade, shade, shade, 255), lightmapColor = new Color32(255, 255, 255, 255),
                });
                placed++;
            };
            for (int cz = 0; cz < nc; cz++) for (int cx = 0; cx < nc; cx++)
            {
                int o = (cz * nc + cx) * P;
                for (int p = 0; p < P; p++)
                {
                    float n = dens[o + p] * scale; if (n <= 0) continue;
                    int k = (int)n; if (rnd.NextDouble() < n - k) k++;
                    for (int q = 0; q < k; q++)
                    {
                        float X = (cx + (float)rnd.NextDouble()) * cell, Z = (cz + (float)rnd.NextDouble()) * cell;
                        float fx = X / c.size * (c.M - 1), fy = (c.size - Z) / c.size * (c.M - 1);
                        if (isTaken(X, Z, KPlantKind.Tree)) continue;
                        VegZone vz = zoneOf(X, Z); Mix m = vz == null ? DominantMix(c, mixes, fx, fy) : null;
                        float s = m != null ? Mathf.Lerp(m.sMin, m.sMax, (float)rnd.NextDouble()) : vz != null ? Mathf.Lerp(vz.sMin, vz.sMax, (float)rnd.NextDouble()) * vz.scale : 1f;
                        put(X, Z, p, s);
                    }
                }
            }
            // bushes between the trees, by the bush cover of the biome or zone: shrubs, for older archives small broadleaf trees
            int bushes = 0;
            if (c.o.bushes)
                for (int cz = 0; cz < nc; cz++) for (int cx = 0; cx < nc; cx++)
                {
                    float nb = bush[cz * nc + cx]; if (nb <= 0) continue;
                    int k = (int)nb; if (rnd.NextDouble() < nb - k) k++;
                    for (int q = 0; q < k; q++)
                    {
                        float X = (cx + (float)rnd.NextDouble()) * cell, Z = (cz + (float)rnd.NextDouble()) * cell;
                        float fx = X / c.size * (c.M - 1), fy = (c.size - Z) / c.size * (c.M - 1);
                        if (isTaken(X, Z, KPlantKind.Bush)) continue;
                        float dice = (float)rnd.NextDouble();
                        if (isFresh) put(X, Z, KPlants.Shrub, 0.6f + 0.9f * dice); else put(X, Z, 1, 0.28f + 0.2f * dice);
                        bushes++;
                    }
                }
            int palms = 0;
            foreach (var q in oases)
            {
                float d = q.footprint_m > 0 ? q.footprint_m : 300f, X0 = q.x_m, Z0 = c.size - q.z_m; int n = Mathf.Clamp((int)(d * d / 900f * c.o.treeDensity), 6, 600);
                for (int k = 0; k < n; k++)
                {
                    float a = (float)(rnd.NextDouble() * Math.PI * 2), r = d * (0.18f + 0.3f * (float)Math.Sqrt(rnd.NextDouble()));
                    float X = X0 + Mathf.Cos(a) * r, Z = Z0 + Mathf.Sin(a) * r; if (X < 0 || Z < 0 || X > c.size || Z > c.size || c.Ground(X, Z) < c.w.world.sea_level_m + 0.4f || footprints.Covers(X, Z) || (c.plants != null && c.plants.IsExactAt(X, Z))) continue;
                    put(X, Z, 2, 0.8f + 0.5f * (float)rnd.NextDouble()); palms++;
                }
            }
            var tp = new TreePrototype[protos.Length]; for (int p = 0; p < tp.Length; p++) tp[p] = new TreePrototype { prefab = protos[p], bendFactor = 0 };
            c.treePlan = perTile; c.treeProtos = tp;
            if (palms > 0 || scale < 1) c.log.Append((palms > 0 ? KL.T("Пальм у оазисов: ", "Palms at oases: ") + palms + ". " : "") + (scale < 1 ? KL.T(isFresh ? "Случайные деревья прорежены, общий предел " : "Деревья урезаны до лимита ", isFresh ? "Random trees are thinned, the cap on all trees is " : "Trees cut down to the cap of ") + (long)limit + ". " : ""));
            if (known.Count > limit) c.log.Append(KL.T("Растения рощ превышают предел деревьев: они оставлены все. ", "The plants of groves are over the cap on trees: all of them are kept. "));
        }

        // the plants of groves that are wanted: a density below 1 thins those of the generator by their rank, never those put by hand
        static List<KPlant> KnownPlants(Ctx c)
        {
            var list = new List<KPlant>(); if (c.plants == null) return list;
            foreach (var plant in c.plants.plants)
            {
                if (plant.species == KPlants.Shrub && !c.o.bushes) continue;
                if (plant.isByHand || c.o.treeDensity >= 1f || plant.rank < c.o.treeDensity) list.Add(plant);
            }
            return list;
        }

        // a plant of a grove where the editor has it; the editor has kept it off water, roads and houses already
        static void PutKnown(Ctx c, List<TreeInstance>[,] perTile, KPlant plant, float ts)
        {
            // one on a common edge belongs to the tile after it, and to that alone
            int tx = Mathf.Clamp((int)(plant.x / ts), 0, c.T - 1), tz = Mathf.Clamp((int)(plant.z / ts), 0, c.T - 1);
            float height = plant.size * KTreeKit.Fit[plant.species] * c.o.AppliedScale; byte shade = (byte)Mathf.RoundToInt(Mathf.Lerp(195f, 255f, plant.tint));
            perTile[tx, tz].Add(new TreeInstance
            {
                prototypeIndex = plant.species, position = new Vector3(Mathf.Clamp01((plant.x - tx * ts) / ts), 0, Mathf.Clamp01((plant.z - tz * ts) / ts)),
                widthScale = height * KTreeKit.VariantWidth[plant.variant], heightScale = height, rotation = plant.turn,
                color = new Color32(shade, shade, shade, 255), lightmapColor = new Color32(255, 255, 255, 255),
            });
        }

        const float BushPerHa = 60f; // bushes per hectare at full bush cover

        // a biome's vegetation: the export's values, or the built-in tables for an older export
        static Mix MixOf(Ctx c, KBiome b)
        {
            var v = b.vegetation;
            if (v == null) { Mix m; return TreeMix.TryGetValue(b.id ?? "", out m) ? m : null; }
            float ts = c.st != null && c.st.vegetation != null ? c.st.vegetation.tree_scale : 1f;
            bool hasRange = v.tree_scale != null && v.tree_scale.Length == 2;
            return new Mix(v.trees_per_ha, Shares(v.species), (hasRange ? v.tree_scale[0] : 0.8f) * ts, (hasRange ? v.tree_scale[1] : 1.2f) * ts);
        }
        static float[] Shares(KSpecies s) { return s == null ? new float[4] : new[] { s.conifer, s.broadleaf, s.palm, s.acacia }; }
        static float GrassOf(KBiome b) { if (b.vegetation != null) return b.vegetation.grass; float g; return GrassAmount.TryGetValue(b.id ?? "", out g) ? g : 0f; }

        // a vegetation zone: its own density, species, grass and bush cover
        sealed class VegZone { public float perHa, grass, bush, scale, sMin, sMax; public float[] share; }
        static VegZone[] ZonesOf(Ctx c)
        {
            var src = c.vegZones ?? new KVegZone[0]; var list = new VegZone[src.Length];
            float ts = c.st != null && c.st.vegetation != null ? c.st.vegetation.tree_scale : 1f;
            for (int k = 0; k < src.Length; k++)
            {
                var sizes = src[k].tree_scale; bool hasRange = sizes != null && sizes.Length == 2;   // absent in most archives
                list[k] = new VegZone { perHa = src[k].trees_per_ha, grass = src[k].grass, bush = src[k].bush, share = Shares(src[k].species), scale = ts, sMin = hasRange ? sizes[0] : 0.85f, sMax = hasRange ? sizes[1] : 1.25f };
            }
            return list;
        }
        // the zone under a map point, or null; the nearest pixel, so the zone edges stay sharp
        static VegZone ZoneAt(Ctx c, VegZone[] zones, float fx, float fy)
        {
            if (c.vegMask == null || zones == null || zones.Length == 0) return null;
            int v = c.vegMask.Nearest(fx, fy, 0); return v >= 1 && v <= zones.Length ? zones[v - 1] : null;
        }

        static Mix DominantMix(Ctx c, Mix[] mixes, float fx, float fy)
        {
            Mix best = null; float bw = 0;
            for (int b = 0; b < mixes.Length; b++) { if (mixes[b] == null) continue; float w = c.Biome(b, fx, fy) * mixes[b].perHa; if (w > bw) { bw = w; best = mixes[b]; } }
            return best;
        }

        static void GrassSetup(Ctx c)
        {
            var biomes = c.w.biomes ?? new KBiome[0]; var amount = new float[biomes.Length]; bool any = c.vegZones != null && c.vegZones.Length > 0;
            for (int b = 0; b < biomes.Length; b++) { amount[b] = c.biomeLayer[b] >= 0 ? GrassOf(biomes[b]) : 0; any |= amount[b] > 0; }
            if (!any) return;
            c.grassAmount = amount;
            c.grassProto = new DetailPrototype
            {
                prototypeTexture = KAssets.GrassTexture(), renderMode = DetailRenderMode.GrassBillboard, usePrototypeMesh = false,
                healthyColor = new Color(0.66f, 0.78f, 0.38f), dryColor = new Color(0.80f, 0.72f, 0.42f),
                minWidth = 0.6f, maxWidth = 1.3f, minHeight = 0.35f, maxHeight = 0.85f, noiseSpread = 0.35f,
            };
        }

        static void GrassTile(Ctx c, TerrainData td, int tx, int tz, int aRes)
        {
            if (c.grassProto == null) return;
            var biomes = c.w.biomes ?? new KBiome[0]; var amount = c.grassAmount; var zones = ZonesOf(c);
            float gMul = c.st != null && c.st.vegetation != null ? Math.Max(0f, c.st.vegetation.grass_mul) : 1f;
            int dRes = Math.Min(1024, aRes), patch = dRes >= 32 ? 32 : 8; float ts = c.size / c.T;
            SetInstanceCountMode(td);
            td.SetDetailResolution(dRes, patch); td.detailPrototypes = new[] { c.grassProto };
            var layer = new int[dRes, dRes];
            for (int j = 0; j < dRes; j++)
            {
                float Z = (tz + (j + 0.5f) / dRes) * ts, fy = (c.size - Z) / c.size * (c.M - 1);
                for (int i = 0; i < dRes; i++)
                {
                    float X = (tx + (i + 0.5f) / dRes) * ts, fx = X / c.size * (c.M - 1);
                    float g = 0; VegZone vz = ZoneAt(c, zones, fx, fy);
                    if (vz != null) g = vz.grass; else for (int b = 0; b < biomes.Length; b++) if (amount[b] > 0) g += c.Biome(b, fx, fy) * amount[b];
                    g *= gMul;
                    if (g <= 0.02f) continue;
                    g *= (1 - c.MaskAt(c.rock, fx, fy)) * (c.roadStrips == null ? 1 - c.MaskAt(c.roads, fx, fy) : c.roadStrips.Covers(X, Z, KPlantKind.Grass) ? 0f : 1f) * (1 - c.MaskAt(c.rivers, fx, fy)) * (c.MaskAt(c.plots, fx, fy) > 0 ? 0.25f : 1f);
                    g *= 0.55f + 0.9f * Mathf.PerlinNoise(X * 0.012f, Z * 0.012f);
                    layer[j, i] = Mathf.Clamp(Mathf.RoundToInt(g * 14f), 0, 16);
                }
            }
            td.SetDetailLayer(0, 0, 0, layer);
        }

        // Unity 2022.2+ defaults new terrains to «coverage» details; the counts written here are per-cell instance counts
        static void SetInstanceCountMode(TerrainData td)
        {
            var mi = typeof(TerrainData).GetMethod("SetDetailScatterMode", BindingFlags.Instance | BindingFlags.Public);
            var et = typeof(TerrainData).Assembly.GetType("UnityEngine.DetailScatterMode");
            if (mi == null || et == null) return;
            try { mi.Invoke(td, new[] { Enum.Parse(et, "InstanceCountMode") }); } catch (Exception) { }
        }

        static Mesh Quad(float x0, float z0, float x1, float z1, float y)
        {
            var m = new Mesh { name = "Kartograf_Water" };
            m.vertices = new[] { new Vector3(x0, y, z0), new Vector3(x0, y, z1), new Vector3(x1, y, z1), new Vector3(x1, y, z0) };
            m.uv = new[] { new Vector2(0, 0), new Vector2(0, 1), new Vector2(1, 1), new Vector2(1, 0) };
            m.triangles = new[] { 0, 1, 2, 0, 2, 3 };
            m.RecalculateNormals(); m.RecalculateBounds();
            return m;
        }

        static GameObject MeshObject(Ctx c, string name, Mesh mesh, Material[] mats, Transform parent, bool shadows)
        {
            string mpath = c.dir + "/" + Slug(name) + ".asset";
            if (AssetDatabase.LoadAssetAtPath<Mesh>(mpath) != null) AssetDatabase.DeleteAsset(mpath);
            AssetDatabase.CreateAsset(mesh, mpath);
            var go = new GameObject(name); go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var r = go.AddComponent<MeshRenderer>(); r.sharedMaterials = mats;
            r.shadowCastingMode = shadows ? ShadowCastingMode.On : ShadowCastingMode.Off;
            return go;
        }

        // the style's water: between its shallow and deep colours, with its opacity
        static Color WaterColor(Ctx c, float deep, float moreAlpha)
        {
            var p = c.st.palette; var w = Color.Lerp(KStyleKit.Hex(p.shallow, new Color(0.3f, 0.7f, 0.7f)), KStyleKit.Hex(p.deep, new Color(0.05f, 0.15f, 0.3f)), deep);
            w.a = Mathf.Clamp01((c.st.water.alpha > 0 ? c.st.water.alpha : 0.8f) + moreAlpha); return w;
        }

        static void Sea(Ctx c)
        {
            float pad = c.size * 0.5f;
            var mat = KStyleKit.IsDefault(c.st) || c.st.water == null ? KAssets.Water("Kartograf_Sea", new Color(0.10f, 0.30f, 0.40f, 0.78f))
                : KAssets.Water("Sea", WaterColor(c, 0.62f, 0f), c.st.water.kind == "realistic" ? c.st.water.smooth : Mathf.Min(c.st.water.smooth, 0.6f), c.dir + "/Materials/Sea.mat");
            MeshObject(c, "Море", Quad(-pad, -pad, c.size + pad, c.size + pad, c.w.world.sea_level_m), new[] { mat }, c.root.transform, false);
        }

        // ribbons along the carved riverbeds; the water level falls monotonically downstream and stays below both banks
        static void Rivers(Ctx c)
        {
            var mat = KStyleKit.IsDefault(c.st) || c.st.water == null ? KAssets.Water("Kartograf_River", new Color(0.16f, 0.36f, 0.40f, 0.86f))
                : KAssets.Water("River", WaterColor(c, 0.2f, 0.08f), c.st.water.kind == "realistic" ? c.st.water.smooth : Mathf.Min(c.st.water.smooth, 0.6f), c.dir + "/Materials/River.mat");
            var group = new GameObject("Реки"); group.transform.SetParent(c.root.transform, false);
            var mb = new KAssets.MeshBuilder(1); int n = 0;
            var foam = new KAssets.MeshBuilder(1);
            int cascades = 0;
            foreach (var r in c.w.rivers)
            {
                if (r.points == null || r.points.Length < 2) continue;
                var pts = new List<Vector3>(); foreach (var q in r.points) pts.Add(new Vector3(q.x_m, 0, c.size - q.z_m));
                bool reverse = c.Ground(pts[0].x, pts[0].z) < c.Ground(pts[pts.Count - 1].x, pts[pts.Count - 1].z);
                if (reverse) pts.Reverse(); // walk from the source down to the mouth
                var widths = new List<float>(); foreach (var q in r.points) widths.Add(q.width_m > 0 ? q.width_m : r.width_m);
                if (reverse) widths.Reverse();
                float level = float.MaxValue; var L = new Vector3[pts.Count]; var R = new Vector3[pts.Count];
                for (int k = 0; k < pts.Count; k++)
                {
                    var a = pts[Math.Max(0, k - 1)]; var b = pts[Math.Min(pts.Count - 1, k + 1)];
                    var dir = b - a; dir.y = 0; if (dir.sqrMagnitude < 1e-6f) dir = Vector3.forward; dir.Normalize();
                    var side = new Vector3(dir.z, 0, -dir.x);
                    float half = widths[k] * 0.5f + c.mpp * 0.8f, depth = Math.Min(6 + widths[k] / 12f, 3 + widths[k] / 6f);
                    float bed = c.Ground(pts[k].x, pts[k].z);
                    float bank = Math.Min(c.Ground(pts[k].x + side.x * (half + c.mpp), pts[k].z + side.z * (half + c.mpp)), c.Ground(pts[k].x - side.x * (half + c.mpp), pts[k].z - side.z * (half + c.mpp)));
                    float y = Math.Min(bed + depth * 0.55f, bank - 0.15f); y = Math.Max(y, bed + 0.15f);
                    level = Math.Min(level, y); if (level < c.w.world.sea_level_m + 0.05f) level = c.w.world.sea_level_m + 0.05f;
                    L[k] = new Vector3(pts[k].x - side.x * half, level, pts[k].z - side.z * half);
                    R[k] = new Vector3(pts[k].x + side.x * half, level, pts[k].z + side.z * half);
                }
                for (int k = 0; k < pts.Count - 1; k++) mb.Quad(0, L[k], R[k], R[k + 1], L[k + 1], Vector3.up);
                if (r.waterfalls != null) foreach (var fall in r.waterfalls)
                {
                    int k = reverse ? pts.Count - 2 - fall.segment : fall.segment;
                    if (k < 0 || k >= pts.Count - 1 || L[k].y <= L[k + 1].y) continue;
                    Vector3 left = L[k], right = R[k];
                    for (int j = 1; j <= 10; j++)
                    {
                        float f = j / 10f;
                        var a = Vector3.Lerp(L[k], L[k + 1], f);
                        var b = Vector3.Lerp(R[k], R[k + 1], f);
                        a.y = b.y = Mathf.Lerp(L[k].y, L[k + 1].y, f * f) + 0.08f;
                        foam.Quad(0, left, right, b, a, Vector3.up);
                        left = a; right = b;
                    }
                    cascades++;
                }
                n++;
            }
            if (n == 0) { Object.DestroyImmediate(group); return; }
            MeshObject(c, "Реки, вода", mb.Build("Kartograf_Rivers"), new[] { mat }, group.transform, false);
            if (cascades > 0)
            {
                var spray = KAssets.Water("Kartograf_Foam", new Color(0.76f, 0.94f, 1f, 0.92f));
                MeshObject(c, "Водопады", foam.Build("Kartograf_Waterfalls"), new[] { spray }, group.transform, false);
            }
            c.log.Append(KL.T("Рек: ", "Rivers: ") + n + ". ");
        }

        // lakes: each water surface lies flat at its level over the outline; the basin itself is in the terrain
        static void Lakes(Ctx c)
        {
            var lakes = c.w.lakes;
            var mat = KStyleKit.IsDefault(c.st) || c.st.water == null ? KAssets.Water("Kartograf_Lake", new Color(0.16f, 0.40f, 0.60f, 0.84f))
                : KAssets.Water("Lake", WaterColor(c, 0.3f, 0.1f), c.st.water.kind == "realistic" ? c.st.water.smooth : Mathf.Min(c.st.water.smooth, 0.6f), c.dir + "/Materials/Lake.mat");
            var mb = new KAssets.MeshBuilder(1); int n = 0;
            foreach (var l in lakes)
            {
                if (l.polygon == null || l.polygon.Length < 3) continue;
                var pts = new List<Vector2>();
                foreach (var q in l.polygon) { var v2 = new Vector2(q.x_m, c.size - q.z_m); if (pts.Count == 0 || (pts[pts.Count - 1] - v2).sqrMagnitude > 1e-6f) pts.Add(v2); }
                if (pts.Count > 3 && (pts[0] - pts[pts.Count - 1]).sqrMagnitude < 1e-6f) pts.RemoveAt(pts.Count - 1);
                if (pts.Count < 3) continue;
                var tris = Triangulate(pts);
                for (int k = 0; k + 2 < tris.Count; k += 3)
                    mb.Tri(0, new Vector3(pts[tris[k]].x, l.level_m, pts[tris[k]].y), new Vector3(pts[tris[k + 1]].x, l.level_m, pts[tris[k + 1]].y), new Vector3(pts[tris[k + 2]].x, l.level_m, pts[tris[k + 2]].y), Vector3.up);
                n++;
            }
            if (n == 0) return;
            MeshObject(c, "Озёра", mb.Build("Kartograf_Lakes"), new[] { mat }, c.root.transform, false);
            c.log.Append(KL.T("Озёр: ", "Lakes: ") + n + ". ");
        }

        static void Markers(Ctx c)
        {
            var nat = new GameObject("Природные места"); nat.transform.SetParent(c.root.transform, false);
            GameObject built = null; int count = 0;
            foreach (var p in c.w.pois)
            {
                bool natural = NaturePoi.Contains(p.type ?? "");
                if (!natural && built == null) { built = new GameObject("Структуры"); built.transform.SetParent(c.root.transform, false); }
                var go = new GameObject(string.IsNullOrEmpty(p.name) ? p.type : p.name);
                go.transform.SetParent((natural ? nat : built).transform, false);
                float X = p.x_m, Z = c.size - p.z_m; go.transform.position = new Vector3(X, c.Ground(X, Z) + 2f, Z);
                SetLabelIcon(go, natural ? 3 : 5);
                count++;
            }
            if (nat.transform.childCount == 0) Object.DestroyImmediate(nat);
            c.log.Append(KL.T("Меток: ", "Markers: ") + count + ". ");
        }

        static void SetLabelIcon(GameObject go, int color)
        {
            try
            {
                var gc = EditorGUIUtility.IconContent("sv_label_" + color); var tex = gc != null ? gc.image as Texture2D : null; if (tex == null) return;
                var mi = typeof(EditorGUIUtility).GetMethod("SetIconForObject", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic);
                if (mi != null) mi.Invoke(null, new object[] { go, tex });
            }
            catch (Exception) { }
        }

        // Generated towns and Magna Urbis imports: buildings as prisms coloured by roof, walls and towers in stone
        static void Towns(Ctx c)
        {
            Material wallsM, roofFlat, roofTile, roofDome, roofThatch, stone;
            if (KStyleKit.IsDefault(c.st) || c.st.buildings == null)
            {
                wallsM = KAssets.Lit("Kartograf_Plaster", new Color(0.82f, 0.74f, 0.60f), 0.1f);
                roofFlat = KAssets.Lit("Kartograf_RoofFlat", new Color(0.72f, 0.60f, 0.46f), 0.08f);
                roofTile = KAssets.Lit("Kartograf_RoofTile", new Color(0.58f, 0.27f, 0.18f), 0.15f);
                roofDome = KAssets.Lit("Kartograf_RoofDome", new Color(0.90f, 0.88f, 0.82f), 0.2f);
                roofThatch = KAssets.Lit("Kartograf_RoofThatch", new Color(0.62f, 0.54f, 0.34f), 0.05f);
                stone = KAssets.Lit("Kartograf_Stone", new Color(0.55f, 0.50f, 0.43f), 0.1f);
            }
            else
            {
                // buildings in the style's wall and roof colours and its kind of material
                var bs = c.st.buildings; string k = string.IsNullOrEmpty(bs.kind) ? "natural" : bs.kind, md = c.dir + "/Materials/";
                Color wc = KStyleKit.Hex(bs.walls, new Color(0.82f, 0.74f, 0.60f)), rc = KStyleKit.Hex(bs.roofs, new Color(0.58f, 0.27f, 0.18f)), sc = KStyleKit.Hex(c.st.palette.rock, new Color(0.55f, 0.50f, 0.43f));
                wallsM = KStyleKit.Mat(md + "Walls.mat", wc, 0.1f, k, bs.outline);
                roofFlat = KStyleKit.Mat(md + "RoofFlat.mat", Color.Lerp(wc, rc, 0.3f) * 0.92f, 0.08f, k, bs.outline);
                roofTile = KStyleKit.Mat(md + "RoofTile.mat", rc, 0.15f, k, bs.outline);
                roofDome = KStyleKit.Mat(md + "RoofDome.mat", Color.Lerp(wc, Color.white, 0.5f), 0.2f, k, bs.outline);
                roofThatch = KStyleKit.Mat(md + "RoofThatch.mat", Color.Lerp(new Color(0.62f, 0.54f, 0.34f), rc, 0.15f), 0.05f, k, bs.outline);
                stone = KStyleKit.Mat(md + "Stone.mat", Color.Lerp(sc, wc, 0.25f), 0.1f, k, bs.outline);
            }
            int nb = 0;
            foreach (var t in c.w.towns)
            {
                var g = new GameObject(string.IsNullOrEmpty(t.name) ? "Город" : t.name); g.transform.SetParent(c.root.transform, false);
                var mb = new KAssets.MeshBuilder(5);
                if (t.buildings != null) foreach (var b in t.buildings)
                {
                    if (b.polygon == null || b.polygon.Length < 3) continue;
                    var poly = new List<Vector2>(); foreach (var q in b.polygon) poly.Add(new Vector2(q.x_m, c.size - q.z_m));
                    float h = b.height_m > 0 ? b.height_m : 3.2f * Math.Max(1, b.storeys) + 1.5f;
                    Prism(c, mb, poly, h, RoofSub(b.roof)); nb++;
                }
                if (t.streets != null) foreach (var street in t.streets)
                {
                    if (!street.bridge || street.polyline == null || street.polyline.Length < 2) continue;
                    var p = street.polyline[0]; var q = street.polyline[1];
                    var a = new Vector2(p.x_m, c.size - p.z_m); var b = new Vector2(q.x_m, c.size - q.z_m);
                    var side = new Vector2(a.y - b.y, b.x - a.x).normalized * (street.width_m * 0.5f);
                    Prism(c, mb, new List<Vector2> { a + side, b + side, b - side, a - side }, 2f, 1, true);
                }
                MeshObject(c, (t.name ?? "Город") + ", здания", mb.Build("Kartograf_Town"), new[] { wallsM, roofFlat, roofTile, roofDome, roofThatch }, g.transform, true);
                if (t.walls != null && t.walls.Length > 0)
                {
                    var wb = new KAssets.MeshBuilder(1);
                    foreach (var wl in t.walls)
                    {
                        if (wl.polyline == null || wl.polyline.Length < 2) continue;
                        int segs = wl.polyline.Length - (wl.closed ? 0 : 1); float half = Math.Max(1f, wl.thickness_m);
                        for (int k = 0; k < segs; k++)
                        {
                            var a = wl.polyline[k]; var b = wl.polyline[(k + 1) % wl.polyline.Length];
                            var A2 = new Vector2(a.x_m, c.size - a.z_m); var B2 = new Vector2(b.x_m, c.size - b.z_m); var d = B2 - A2; if (d.sqrMagnitude < 0.01f) continue;
                            var nrm = new Vector2(-d.y, d.x).normalized * half;
                            Prism(c, wb, new List<Vector2> { A2 + nrm, B2 + nrm, B2 - nrm, A2 - nrm }, 9f, 0);
                        }
                        if (wl.towers != null) foreach (var tw in wl.towers)
                        {
                            var q = new List<Vector2>(); int sides = wl.tower_shape == "square" ? 4 : 8; float r = 4f * (tw.scale > 0 ? tw.scale : 1f);
                            for (int j = 0; j < sides; j++) { float an = (j + 0.5f) / sides * Mathf.PI * 2; q.Add(new Vector2(tw.x_m + Mathf.Cos(an) * r, c.size - tw.z_m + Mathf.Sin(an) * r)); }
                            Prism(c, wb, q, 13f, 0);
                        }
                    }
                    MeshObject(c, (t.name ?? "Город") + ", стены", wb.Build("Kartograf_Walls"), new[] { stone }, g.transform, true);
                }
            }
            c.log.Append(KL.T("Зданий: ", "Buildings: ") + nb + ". ");
        }

        static int RoofSub(string roof)
        {
            switch (roof ?? "")
            {
                case "gable": case "hip": case "tiled-hip": case "pyramidal": case "pagoda": case "conical": case "barrel": return 2;
                case "dome": return 3;
                case "thatch-round": return 4;
                default: return 1;
            }
        }

        static void Prism(Ctx c, KAssets.MeshBuilder mb, List<Vector2> poly, float height, int roofSub, bool deck = false)
        {
            float baseY = float.MaxValue, top = float.MinValue;
            foreach (var p in poly)
            {
                float ground = c.Ground(p.x, p.y);
                baseY = Math.Min(baseY, ground - 0.3f);
                top = Math.Max(top, ground + height);
            }
            if (deck) baseY = top - 1f;
            float area = 0; for (int k = 0; k < poly.Count; k++) { var a = poly[k]; var b = poly[(k + 1) % poly.Count]; area += a.x * b.y - b.x * a.y; }
            if (Math.Abs(area) < 1e-4f) return;
            Vector2 cen = Vector2.zero; foreach (var p in poly) cen += p; cen /= poly.Count;
            for (int k = 0; k < poly.Count; k++)
            {
                var a = poly[k]; var b = poly[(k + 1) % poly.Count]; var d = b - a; if (d.sqrMagnitude < 1e-6f) continue;
                var outw = area > 0 ? new Vector3(d.y, 0, -d.x) : new Vector3(-d.y, 0, d.x); // right of a counter-clockwise edge
                mb.Quad(0, new Vector3(a.x, baseY, a.y), new Vector3(b.x, baseY, b.y), new Vector3(b.x, top, b.y), new Vector3(a.x, top, a.y), outw);
            }
            var tris = Triangulate(poly);
            for (int k = 0; k + 2 < tris.Count; k += 3)
                mb.Tri(roofSub == 0 ? 0 : roofSub, new Vector3(poly[tris[k]].x, top, poly[tris[k]].y), new Vector3(poly[tris[k + 1]].x, top, poly[tris[k + 1]].y), new Vector3(poly[tris[k + 2]].x, top, poly[tris[k + 2]].y), Vector3.up);
        }

        /// <summary>Ear clipping for simple polygons (any winding); falls back to a fan if the outline is self-intersecting.</summary>
        static List<int> Triangulate(List<Vector2> p)
        {
            var res = new List<int>(); int n = p.Count; if (n < 3) return res;
            float area = 0; for (int k = 0; k < n; k++) { var a = p[k]; var b = p[(k + 1) % n]; area += a.x * b.y - b.x * a.y; }
            var idx = new List<int>(); for (int k = 0; k < n; k++) idx.Add(area > 0 ? k : n - 1 - k);
            int guard = n * n;
            while (idx.Count > 3 && guard-- > 0)
            {
                bool cut = false;
                for (int k = 0; k < idx.Count; k++)
                {
                    int i0 = idx[(k + idx.Count - 1) % idx.Count], i1 = idx[k], i2 = idx[(k + 1) % idx.Count];
                    Vector2 a = p[i0], b = p[i1], d = p[i2];
                    if ((b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x) <= 0) continue; // reflex corner
                    bool inside = false;
                    for (int q = 0; q < idx.Count && !inside; q++)
                    {
                        int j = idx[q]; if (j == i0 || j == i1 || j == i2) continue;
                        inside = InTri(p[j], a, b, d);
                    }
                    if (inside) continue;
                    res.Add(i0); res.Add(i1); res.Add(i2); idx.RemoveAt(k); cut = true; break;
                }
                if (!cut) break;
            }
            if (idx.Count == 3) { res.Add(idx[0]); res.Add(idx[1]); res.Add(idx[2]); }
            else if (idx.Count > 3) for (int k = 1; k + 1 < idx.Count; k++) { res.Add(idx[0]); res.Add(idx[k]); res.Add(idx[k + 1]); }
            return res;
        }

        static bool InTri(Vector2 p, Vector2 a, Vector2 b, Vector2 c)
        {
            float d1 = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x), d2 = (c.x - b.x) * (p.y - b.y) - (c.y - b.y) * (p.x - b.x), d3 = (a.x - c.x) * (p.y - c.y) - (a.y - c.y) * (p.x - c.x);
            return d1 >= 0 && d2 >= 0 && d3 >= 0;
        }

        // sun from the north-west like in Картограф, camera over the middle of the map
        static void Stage(Ctx c)
        {
            var center = new Vector3(c.size / 2, c.Ground(c.size / 2, c.size / 2), c.size / 2);
            Light sun = null; Camera cam = null;
            foreach (var go in SceneManager.GetActiveScene().GetRootGameObjects())
            {
                if (sun == null) { var l = go.GetComponent<Light>(); if (l != null && l.type == LightType.Directional) sun = l; }
                if (cam == null) cam = go.GetComponent<Camera>();
            }
            if (sun == null) { var g = new GameObject("Солнце"); sun = g.AddComponent<Light>(); sun.type = LightType.Directional; }
            sun.transform.rotation = Quaternion.Euler(42f, 135f, 0f); sun.color = new Color(1f, 0.95f, 0.86f); sun.shadows = LightShadows.Soft;
            if (c.pipe != Pipe.HDRP) sun.intensity = 1.25f;
            if (cam != null)
            {
                cam.transform.position = center + new Vector3(c.size * 0.32f, c.size * 0.22f + 60f, -c.size * 0.42f);
                cam.transform.LookAt(center); cam.farClipPlane = Math.Max(2000f, c.size * 2.2f); cam.nearClipPlane = Math.Max(0.3f, c.size / 40000f);
            }
            if (c.size > 20000f && c.pipe != Pipe.HDRP)
            {
                RenderSettings.fog = true; RenderSettings.fogMode = FogMode.Linear; RenderSettings.fogColor = new Color(0.70f, 0.78f, 0.84f);
                RenderSettings.fogStartDistance = c.size * 0.3f; RenderSettings.fogEndDistance = c.size * 1.4f;
            }
            KStyleKit.Sky(c.st, sun, c.size, c.dir);
            var sv = SceneView.lastActiveSceneView;
            if (sv != null) { sv.LookAt(center, Quaternion.Euler(38f, -35f, 0f), c.size * 0.55f); sv.Repaint(); }
        }

        /// <summary>The folder of a map under Assets/Kartograf: its name plus its id, so two maps with the same name do not share assets
        /// and the same map imported again finds its own. Exports made before the id existed use the name alone.</summary>
        public static string FolderName(KWorld w)
        {
            string s = Slug(string.IsNullOrEmpty(w.name) ? "karta" : w.name);
            return string.IsNullOrEmpty(w.id) ? s : s + "_" + Slug(w.id);
        }

        public static string Slug(string s)
        {
            const string ru = "абвгдеёжзийклмнопрстуфхцчшщъыьэюя";
            string[] la = { "a", "b", "v", "g", "d", "e", "e", "zh", "z", "i", "y", "k", "l", "m", "n", "o", "p", "r", "s", "t", "u", "f", "kh", "ts", "ch", "sh", "sch", "", "y", "", "e", "yu", "ya" };
            var sb = new StringBuilder();
            foreach (char ch0 in s.ToLowerInvariant())
            {
                int k = ru.IndexOf(ch0);
                if (k >= 0) sb.Append(la[k]);
                else if ((ch0 >= 'a' && ch0 <= 'z') || (ch0 >= '0' && ch0 <= '9')) sb.Append(ch0);
                else if (sb.Length > 0 && sb[sb.Length - 1] != '_') sb.Append('_');
            }
            string r = sb.ToString().Trim('_');
            return r.Length == 0 ? "karta" : (r.Length > 48 ? r.Substring(0, 48) : r);
        }

        /// <summary>Batch mode: Unity.exe -batchmode -projectPath P -executeMethod Kartograf.UnityImport.KartografImporter.ImportFromCommandLine -kartograf export.zip [-tiles 4] [-notrees] -quit</summary>
        public static void ImportFromCommandLine()
        {
            var args = Environment.GetCommandLineArgs(); string path = null; var o = new KImportOptions();
            for (int i = 0; i < args.Length; i++)
            {
                if (args[i] == "-kartograf" && i + 1 < args.Length) path = args[i + 1];
                if (args[i] == "-tiles" && i + 1 < args.Length) int.TryParse(args[i + 1], out o.tiles);
                if (args[i] == "-notrees") o.trees = false;
                if (args[i] == "-nograss") o.grass = false;
            }
            Debug.Log("[Картограф] " + Import(path, o));
        }
    }
}
