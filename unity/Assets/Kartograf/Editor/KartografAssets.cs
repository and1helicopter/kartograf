// Картограф → Unity: shared assets made in code, so the package needs no art to work:
// tiling ground textures for the terrain layers, a grass card, low-poly trees, materials for the active pipeline.
using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

namespace Kartograf.UnityImport
{
    public enum Pipe { BuiltIn, URP, HDRP }
    public enum GroundKind { Grass, Forest, Sand, Rock, Snow, Gravel, Dirt, Mud, Cobbles, Planks }

    public sealed class LayerDef
    {
        public readonly string id, title; public readonly GroundKind kind; public readonly Color32 color; public readonly float tile, smooth, bump;
        public LayerDef(string id, string title, GroundKind kind, byte r, byte g, byte b, float tile, float smooth, float bump)
        { this.id = id; this.title = title; this.kind = kind; color = new Color32(r, g, b, 255); this.tile = tile; this.smooth = smooth; this.bump = bump; }
    }

    public static class KAssets
    {
        public const string Root = "Assets/Kartograf";
        public const string Shared = "Assets/Kartograf/Shared";

        // ground colours follow Картограф's «natural» 3D palette
        public static readonly Dictionary<string, LayerDef> Biome = new Dictionary<string, LayerDef>
        {
            { "glacier",   new LayerDef("glacier",   "Ледник",               GroundKind.Snow,   232, 238, 242, 9f, 0.28f, 0.5f) },
            { "tundra",    new LayerDef("tundra",    "Тундра",               GroundKind.Grass,  146, 148, 118, 5f, 0.06f, 0.8f) },
            { "taiga",     new LayerDef("taiga",     "Тайга",                GroundKind.Forest,  62,  80,  52, 5f, 0.05f, 0.9f) },
            { "mixed",     new LayerDef("mixed",     "Смешанный лес",        GroundKind.Forest,  70,  90,  52, 5f, 0.05f, 0.9f) },
            { "broadleaf", new LayerDef("broadleaf", "Широколиственный лес", GroundKind.Forest,  78, 102,  50, 5f, 0.05f, 0.9f) },
            { "steppe",    new LayerDef("steppe",    "Степь",                GroundKind.Grass,  172, 156,  94, 5f, 0.04f, 0.7f) },
            { "medit",     new LayerDef("medit",     "Средиземноморье",      GroundKind.Grass,  136, 132,  82, 5f, 0.04f, 0.8f) },
            { "desert",    new LayerDef("desert",    "Пустыня",              GroundKind.Sand,   214, 172, 116, 7f, 0.04f, 0.6f) },
            { "savanna",   new LayerDef("savanna",   "Саванна",              GroundKind.Grass,  180, 156,  90, 5f, 0.04f, 0.7f) },
            { "jungle",    new LayerDef("jungle",    "Тропический лес",      GroundKind.Forest,  52,  90,  50, 5f, 0.08f, 0.9f) },
            { "swamp",     new LayerDef("swamp",     "Болото",               GroundKind.Mud,     82,  92,  64, 5f, 0.30f, 0.6f) },
            { "alpine",    new LayerDef("alpine",    "Альпийские луга",      GroundKind.Grass,  126, 132,  96, 5f, 0.05f, 0.8f) },
            { "meadow",    new LayerDef("meadow",    "Луга",                 GroundKind.Grass,  112, 146,  66, 5f, 0.05f, 0.8f) },
        };
        public static readonly LayerDef Seabed   = new LayerDef("seabed",   "Морское дно",  GroundKind.Sand,   176, 162, 124, 8f, 0.10f, 0.5f);
        public static readonly LayerDef Rock     = new LayerDef("rock",     "Скала",        GroundKind.Rock,   112, 104,  94, 12f, 0.12f, 1.2f);
        public static readonly LayerDef Riverbed = new LayerDef("riverbed", "Русло, галька", GroundKind.Gravel, 118, 112, 100, 2.5f, 0.20f, 1.0f);
        public static readonly LayerDef Road     = new LayerDef("road",     "Дорога",       GroundKind.Dirt,   150, 128,  96, 4f, 0.06f, 0.6f);
        public static readonly LayerDef Plot     = new LayerDef("plot",     "Площадка",     GroundKind.Dirt,   160, 142, 110, 4f, 0.06f, 0.4f);

        public static Pipe Pipeline()
        {
            var rp = GraphicsSettings.currentRenderPipeline;
            if (rp == null) return Pipe.BuiltIn;
            string n = rp.GetType().FullName ?? "";
            return n.Contains("HighDefinition") ? Pipe.HDRP : Pipe.URP;
        }

        public static void EnsureFolder(string path)
        {
            if (AssetDatabase.IsValidFolder(path)) return;
            int k = path.LastIndexOf('/');
            string parent = path.Substring(0, k), leaf = path.Substring(k + 1);
            EnsureFolder(parent);
            AssetDatabase.CreateFolder(parent, leaf);
        }

        static string Abs(string assetPath) { return Path.Combine(Path.GetDirectoryName(Application.dataPath), assetPath); }

        // ---------- materials ----------
        public static Shader LitShader()
        {
            var rp = GraphicsSettings.currentRenderPipeline;
            if (rp != null && rp.defaultMaterial != null) return rp.defaultMaterial.shader;
            return Shader.Find("Standard");
        }

        public static void SetColor(Material m, Color c)
        {
            if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c);
            if (m.HasProperty("_Color")) m.SetColor("_Color", c);
        }

        public static void SetSmooth(Material m, float s)
        {
            if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", s);
            if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", s);
            if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", 0f);
        }

        public static Material Lit(string name, Color c, float smooth)
        {
            EnsureFolder(Shared + "/Materials");
            string path = Shared + "/Materials/" + name + ".mat";
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m == null) { m = new Material(LitShader()); AssetDatabase.CreateAsset(m, path); }
            SetColor(m, c); SetSmooth(m, smooth); m.enableInstancing = true;
            EditorUtility.SetDirty(m);
            return m;
        }

        public static Material Water(string name, Color c, float smooth = 0.94f, string path = null)
        {
            Material m;
            if (path == null) m = Lit(name, c, smooth);
            else { EnsureFolder(path.Substring(0, path.LastIndexOf('/'))); m = AssetDatabase.LoadAssetAtPath<Material>(path); if (m == null) { m = new Material(LitShader()); AssetDatabase.CreateAsset(m, path); } SetColor(m, c); SetSmooth(m, smooth); m.enableInstancing = true; }
            switch (Pipeline())
            {
                case Pipe.URP:
                    m.SetFloat("_Surface", 1f); m.SetFloat("_Blend", 0f); m.SetOverrideTag("RenderType", "Transparent");
                    m.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha); m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha); m.SetFloat("_ZWrite", 0f);
                    m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT"); m.renderQueue = (int)RenderQueue.Transparent;
                    break;
                case Pipe.BuiltIn:
                    m.SetFloat("_Mode", 3f); m.SetOverrideTag("RenderType", "Transparent");
                    m.SetFloat("_SrcBlend", (float)BlendMode.One); m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha); m.SetFloat("_ZWrite", 0f);
                    m.DisableKeyword("_ALPHATEST_ON"); m.DisableKeyword("_ALPHABLEND_ON"); m.EnableKeyword("_ALPHAPREMULTIPLY_ON");
                    m.renderQueue = (int)RenderQueue.Transparent;
                    break;
                default: // HDRP: transparency needs its own material validation, water stays opaque and glossy
                    SetColor(m, new Color(c.r, c.g, c.b, 1f));
                    break;
            }
            EditorUtility.SetDirty(m);
            return m;
        }

        // ---------- tiling ground textures ----------
        sealed class TileNoise
        {
            readonly float[] v = new float[4096];
            public TileNoise(int seed) { var r = new System.Random(seed); for (int i = 0; i < v.Length; i++) v[i] = (float)r.NextDouble(); }
            float L(int x, int y, int p) { x = ((x % p) + p) % p; y = ((y % p) + p) % p; return v[(x * 73856093 ^ y * 19349663) & 4095]; }
            public float Value(float x, float y, int p)
            {
                int xi = (int)Math.Floor(x), yi = (int)Math.Floor(y); float tx = x - xi, ty = y - yi;
                tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
                float a = L(xi, yi, p), b = L(xi + 1, yi, p), c = L(xi, yi + 1, p), d = L(xi + 1, yi + 1, p);
                return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
            }
            // u, v in 0..1 tile seamlessly
            public float Fbm(float u, float v2, int p0, int oct)
            {
                float s = 0, amp = 0.5f, n = 0; int p = p0;
                for (int o = 0; o < oct; o++) { s += Value(u * p, v2 * p, p) * amp; n += amp; amp *= 0.5f; p *= 2; }
                return s / n;
            }
            // distance to the nearest of jittered cell points (pebbles), 0..~1
            public float Cells(float u, float v2, int p, out float id)
            {
                float x = u * p, y = v2 * p; int xi = (int)Math.Floor(x), yi = (int)Math.Floor(y); float best = 9f; id = 0;
                for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++)
                {
                    int cx = xi + dx, cy = yi + dy;
                    float px = cx + L(cx, cy, p) * 0.8f + 0.1f, py = cy + L(cx + 31, cy + 17, p) * 0.8f + 0.1f;
                    float d = (px - x) * (px - x) + (py - y) * (py - y);
                    if (d < best) { best = d; id = L(cx + 7, cy + 3, p); }
                }
                return (float)Math.Sqrt(best);
            }
        }

        static void Ground(LayerDef L, int S, out Color32[] albedo, out Color32[] normal)
        {
            int seed = 17; foreach (char ch in L.id) seed = seed * 31 + ch; // stable across runs
            var nz = new TileNoise(seed);
            var h = new float[S * S]; var col = new Color[S * S];
            Color basec = L.color;
            for (int y = 0; y < S; y++) for (int x = 0; x < S; x++)
            {
                float u = (float)x / S, v = (float)y / S, ht, k; Color c = basec; float id;
                float big = nz.Fbm(u, v, 3, 3), mid = nz.Fbm(u + 0.37f, v + 0.11f, 8, 4), fine = nz.Fbm(u, v, 64, 2);
                switch (L.kind)
                {
                    case GroundKind.Grass:
                        ht = mid * 0.6f + fine * 0.4f;
                        k = 0.80f + 0.32f * big + 0.18f * (fine - 0.5f);
                        c = new Color(c.r * k * (1.02f + 0.08f * (mid - 0.5f)), c.g * k, c.b * k * (0.96f + 0.06f * big));
                        if (nz.Value(u * 160, v * 160, 160) > 0.86f) c *= 0.78f; // dark tufts
                        break;
                    case GroundKind.Forest:
                        ht = mid * 0.5f + fine * 0.5f;
                        k = 0.72f + 0.4f * mid;
                        c = Color.Lerp(new Color(c.r * k, c.g * k, c.b * k), new Color(0.36f, 0.29f, 0.19f), Mathf.Clamp01((big - 0.52f) * 2.5f) * 0.55f);
                        break;
                    case GroundKind.Sand:
                        {
                            float rip = (float)Math.Sin((v * 14 + nz.Fbm(u, v, 4, 3) * 2.2f) * Math.PI * 2) * 0.5f + 0.5f;
                            ht = rip * 0.55f + fine * 0.45f;
                            k = 0.9f + 0.14f * (fine - 0.5f) + 0.08f * (rip - 0.5f) + 0.1f * (big - 0.5f);
                            c = new Color(c.r * k, c.g * k, c.b * k);
                            break;
                        }
                    case GroundKind.Rock:
                        {
                            float strata = Mathf.Abs((float)Math.Sin((v * 7 + nz.Fbm(u, v, 3, 3) * 1.4f) * Math.PI));
                            float crack = 1 - Mathf.Clamp01(Mathf.Abs(nz.Fbm(u + 0.5f, v, 6, 3) - 0.5f) * 14);
                            ht = mid * 0.55f + strata * 0.3f + fine * 0.15f - crack * 0.35f;
                            k = 0.66f + 0.5f * mid + 0.12f * strata - crack * 0.25f;
                            c = new Color(c.r * k * (1 + 0.05f * (big - 0.5f)), c.g * k, c.b * k * (1 - 0.05f * (big - 0.5f)));
                            break;
                        }
                    case GroundKind.Snow:
                        ht = mid * 0.7f + fine * 0.3f;
                        k = 0.94f + 0.08f * (mid - 0.5f);
                        c = new Color(c.r * k, c.g * k, Mathf.Min(1f, c.b * k * 1.02f));
                        break;
                    case GroundKind.Gravel:
                        {
                            float d = nz.Cells(u, v, 24, out id);
                            ht = Mathf.Clamp01(1 - d * 1.6f) * 0.8f + fine * 0.2f;
                            k = 0.7f + 0.45f * id + 0.15f * (ht - 0.5f);
                            c = new Color(c.r * k, c.g * k, c.b * k);
                            if (d > 0.48f) c *= 0.7f; // grit between pebbles
                            break;
                        }
                    case GroundKind.Cobbles:
                        {
                            const int rows = 12, columns = 10; // of stones in a tile; an even number of rows, as every other one is moved
                            int row = (int)(v * rows); float across = u * columns + row % 2 * 0.5f; int column = (int)across;
                            float ex = Mathf.Abs(across - column - 0.5f) * 2, ey = Mathf.Abs(v * rows - row - 0.5f) * 2;
                            float stone = Mathf.Clamp01((1 - Mathf.Pow(ex * ex * ex * ex + ey * ey * ey * ey, 0.25f)) * 4);
                            ht = stone * 0.8f + fine * 0.2f;
                            k = 0.78f + 0.3f * nz.Value(column % columns, row, 64) + 0.2f * (fine - 0.5f) - 0.4f * (1 - stone);
                            c = new Color(c.r * k, c.g * k, c.b * k);
                            break;
                        }
                    case GroundKind.Planks:
                        {
                            const int boards = 8;
                            int board = (int)(v * boards); float ey = Mathf.Abs(v * boards - board - 0.5f) * 2, end = Mathf.Repeat(u + nz.Value(board, 5, 64), 1f);
                            float gap = Mathf.Max(Mathf.Clamp01((ey - 0.9f) * 10), end < 0.008f ? 1f : 0f);
                            float grain = (float)Math.Sin((v * 72 + nz.Fbm(u, v, 3, 3) * 5) * Math.PI * 2) * 0.5f + 0.5f;
                            ht = (0.7f + 0.15f * grain + 0.15f * fine) * (1 - gap);
                            k = (0.8f + 0.25f * nz.Value(board, 11, 64) + 0.12f * grain) * (1 - 0.6f * gap);
                            c = new Color(c.r * k, c.g * k, c.b * k);
                            break;
                        }
                    case GroundKind.Mud:
                        ht = mid * 0.5f + fine * 0.5f;
                        k = 0.78f + 0.3f * big;
                        c = Color.Lerp(new Color(c.r * k, c.g * k, c.b * k), new Color(0.24f, 0.22f, 0.16f), Mathf.Clamp01((mid - 0.55f) * 3f) * 0.6f);
                        break;
                    default: // dirt: packed earth with faint ruts
                        {
                            float rut = Mathf.Abs((float)Math.Sin((u * 4 + nz.Fbm(u, v, 2, 2) * 0.6f) * Math.PI * 2));
                            ht = mid * 0.5f + fine * 0.35f + rut * 0.15f;
                            k = 0.82f + 0.25f * mid + 0.08f * (fine - 0.5f) - 0.06f * rut;
                            c = new Color(c.r * k, c.g * k, c.b * k);
                            break;
                        }
                }
                h[y * S + x] = ht; col[y * S + x] = c;
            }
            albedo = new Color32[S * S]; normal = new Color32[S * S];
            byte sm = (byte)Mathf.RoundToInt(L.smooth * 255); // terrain shaders read smoothness from the albedo alpha
            float str = L.bump * 6f;
            for (int y = 0; y < S; y++) for (int x = 0; x < S; x++)
            {
                int i = y * S + x; Color c = col[i];
                albedo[i] = new Color32((byte)Mathf.Clamp(c.r * 255, 0, 255), (byte)Mathf.Clamp(c.g * 255, 0, 255), (byte)Mathf.Clamp(c.b * 255, 0, 255), sm);
                float dx = h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S], dy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
                var n = new Vector3(-dx * str, -dy * str, 1f).normalized;
                normal[i] = new Color32((byte)((n.x * 0.5f + 0.5f) * 255), (byte)((n.y * 0.5f + 0.5f) * 255), (byte)((n.z * 0.5f + 0.5f) * 255), 255);
            }
        }

        static void WritePng(string assetPath, int w, int h, Color32[] px)
        {
            var t = new Texture2D(w, h, TextureFormat.RGBA32, false);
            t.SetPixels32(px); t.Apply();
            File.WriteAllBytes(Abs(assetPath), t.EncodeToPNG());
            Object.DestroyImmediate(t);
        }

        /// <summary>One TerrainLayer per ground type, shared by every import (made once, then reused).</summary>
        public static TerrainLayer[] Layers(IList<LayerDef> defs)
        {
            string dir = Shared + "/Layers"; EnsureFolder(dir);
            var fresh = new List<LayerDef>();
            foreach (var d in defs) if (AssetDatabase.LoadAssetAtPath<TerrainLayer>(dir + "/" + d.id + ".terrainlayer") == null) fresh.Add(d);
            if (fresh.Count > 0) MakeLayers(fresh, dir, 1f);
            var res = new TerrainLayer[defs.Count];
            for (int i = 0; i < defs.Count; i++) res[i] = AssetDatabase.LoadAssetAtPath<TerrainLayer>(dir + "/" + defs[i].id + ".terrainlayer");
            return res;
        }

        /// <summary>Makes layers with their textures in a folder that has none of these names.</summary>
        /// <param name="tileScale">metres of the scene for one metre of the textures</param>
        internal static TerrainLayer[] MakeLayers(IList<LayerDef> defs, string dir, float tileScale)
        {
            const int S = 512;
            foreach (var d in defs)
            {
                Color32[] a, n; Ground(d, S, out a, out n);
                WritePng(dir + "/" + d.id + "_albedo.png", S, S, a);
                WritePng(dir + "/" + d.id + "_normal.png", S, S, n);
            }
            AssetDatabase.Refresh();
            var made = new TerrainLayer[defs.Count];
            for (int i = 0; i < defs.Count; i++)
            {
                var d = defs[i];
                var ai = (TextureImporter)AssetImporter.GetAtPath(dir + "/" + d.id + "_albedo.png");
                ai.textureType = TextureImporterType.Default; ai.sRGBTexture = true; ai.alphaSource = TextureImporterAlphaSource.FromInput; ai.alphaIsTransparency = false;
                ai.wrapMode = TextureWrapMode.Repeat; ai.mipmapEnabled = true; ai.anisoLevel = 4; ai.SaveAndReimport();
                var ni = (TextureImporter)AssetImporter.GetAtPath(dir + "/" + d.id + "_normal.png");
                ni.textureType = TextureImporterType.NormalMap; ni.wrapMode = TextureWrapMode.Repeat; ni.mipmapEnabled = true; ni.anisoLevel = 4; ni.SaveAndReimport();
                var tl = new TerrainLayer();
                tl.diffuseTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(dir + "/" + d.id + "_albedo.png");
                tl.normalMapTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(dir + "/" + d.id + "_normal.png");
                tl.normalScale = 1f; tl.tileSize = new Vector2(d.tile, d.tile) * tileScale; tl.tileOffset = Vector2.zero;
                tl.smoothness = d.smooth; tl.metallic = 0f;
                AssetDatabase.CreateAsset(tl, dir + "/" + d.id + ".terrainlayer");
                made[i] = tl;
            }
            return made;
        }

        /// <summary>A grass card: a tuft of tapered blades on a transparent background.</summary>
        public static Texture2D GrassTexture()
        {
            string path = Shared + "/Layers/grass_card.png";
            var tex = AssetDatabase.LoadAssetAtPath<Texture2D>(path);
            if (tex != null) return tex;
            EnsureFolder(Shared + "/Layers");
            const int S = 128; var px = new Color32[S * S]; var rnd = new System.Random(5);
            for (int k = 0; k < 26; k++)
            {
                float bx = 14 + (float)rnd.NextDouble() * (S - 28), lean = ((float)rnd.NextDouble() - 0.5f) * 0.9f, hgt = S * (0.55f + 0.42f * (float)rnd.NextDouble()), w0 = 2.4f + (float)rnd.NextDouble() * 2.2f;
                float g = 0.75f + 0.25f * (float)rnd.NextDouble();
                for (int y = 0; y < (int)hgt; y++)
                {
                    float t = y / hgt, cx = bx + lean * y * (0.6f + t), half = w0 * (1 - t);
                    for (int x = (int)(cx - half - 1); x <= (int)(cx + half + 1); x++)
                    {
                        if (x < 0 || x >= S) continue;
                        float cov = Mathf.Clamp01(half + 0.5f - Mathf.Abs(x - cx)); if (cov <= 0) continue;
                        float shade = 0.55f + 0.45f * t;
                        var c = new Color32((byte)(150 * shade * g), (byte)(196 * shade * g), (byte)(92 * shade), (byte)(255 * cov));
                        int i = y * S + x; if (c.a > px[i].a) px[i] = c;
                    }
                }
            }
            WritePng(path, S, S, px);
            AssetDatabase.ImportAsset(path);
            var ti = (TextureImporter)AssetImporter.GetAtPath(path);
            ti.textureType = TextureImporterType.Default; ti.alphaIsTransparency = true; ti.wrapMode = TextureWrapMode.Clamp; ti.mipmapEnabled = true; ti.SaveAndReimport();
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }

        // ---------- low-poly trees ----------
        public sealed class MeshBuilder
        {
            public readonly List<Vector3> v = new List<Vector3>();
            public readonly List<List<int>> sub = new List<List<int>>();
            public MeshBuilder(int submeshes) { for (int i = 0; i < submeshes; i++) sub.Add(new List<int>()); }

            /// <summary>Adds a triangle facing `outward` (the winding is fixed to match), with its own vertices for a faceted look.</summary>
            public void Tri(int s, Vector3 a, Vector3 b, Vector3 c, Vector3 outward)
            {
                if (Vector3.Dot(Vector3.Cross(b - a, c - a), outward) < 0) { var t = b; b = c; c = t; }
                int i = v.Count; v.Add(a); v.Add(b); v.Add(c); sub[s].Add(i); sub[s].Add(i + 1); sub[s].Add(i + 2);
            }

            public void Quad(int s, Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector3 outward) { Tri(s, a, b, c, outward); Tri(s, a, c, d, outward); }

            /// <summary>Frustum (r1 = 0 gives a cone) around the Y axis at (cx, cz).</summary>
            public void Frustum(int s, Vector3 basePt, float r0, float r1, float h, int seg, float twist, bool caps)
            {
                for (int k = 0; k < seg; k++)
                {
                    float a0 = (k + twist) / seg * Mathf.PI * 2, a1 = (k + 1 + twist) / seg * Mathf.PI * 2;
                    var p0 = basePt + new Vector3(Mathf.Cos(a0) * r0, 0, Mathf.Sin(a0) * r0); var p1 = basePt + new Vector3(Mathf.Cos(a1) * r0, 0, Mathf.Sin(a1) * r0);
                    var q0 = basePt + new Vector3(Mathf.Cos(a0) * r1, h, Mathf.Sin(a0) * r1); var q1 = basePt + new Vector3(Mathf.Cos(a1) * r1, h, Mathf.Sin(a1) * r1);
                    var mid = (p0 + p1 + q0 + q1) * 0.25f; var outw = new Vector3(mid.x - basePt.x, 0.2f * (r0 - r1), mid.z - basePt.z);
                    if (r1 > 0.001f) Quad(s, p0, p1, q1, q0, outw); else Tri(s, p0, p1, q0, outw);
                    if (caps) { Tri(s, basePt, p0, p1, Vector3.down); if (r1 > 0.001f) Tri(s, basePt + Vector3.up * h, q0, q1, Vector3.up); }
                }
            }

            /// <summary>Lumpy low-poly blob (a crown).</summary>
            public void Blob(int s, Vector3 c, Vector3 r, int seed)
            {
                var rnd = new System.Random(seed); const int la = 5, lo = 8; var pts = new Vector3[la + 1, lo];
                for (int i = 0; i <= la; i++) for (int j = 0; j < lo; j++)
                {
                    float th = Mathf.PI * i / la, ph = Mathf.PI * 2 * (j + (i % 2) * 0.5f) / lo, k = 0.85f + 0.3f * (float)rnd.NextDouble();
                    pts[i, j] = c + new Vector3(Mathf.Sin(th) * Mathf.Cos(ph) * r.x * k, Mathf.Cos(th) * r.y * k, Mathf.Sin(th) * Mathf.Sin(ph) * r.z * k);
                }
                for (int i = 0; i < la; i++) for (int j = 0; j < lo; j++)
                {
                    var a = pts[i, j]; var b = pts[i, (j + 1) % lo]; var d = pts[i + 1, j]; var e = pts[i + 1, (j + 1) % lo];
                    Tri(s, a, b, e, (a + b + e) / 3 - c); Tri(s, a, e, d, (a + e + d) / 3 - c);
                }
            }

            /// <summary>smooth: shared vertices, soft normals (painted crowns). Always: UV3 carries normals averaged over each
            /// position, so an ink outline pushed along them stays closed at the corners of faceted shapes.</summary>
            public Mesh Build(string name, bool smooth = false)
            {
                var m = new Mesh { name = name };
                var verts = v; var tris = sub;
                if (smooth)
                {
                    var map = new Dictionary<Vector3, int>(); var nv = new List<Vector3>(); tris = new List<List<int>>();
                    foreach (var s0 in sub) { var t = new List<int>(s0.Count); foreach (int i in s0) { var key = Round(v[i]); int k; if (!map.TryGetValue(key, out k)) { k = nv.Count; nv.Add(v[i]); map[key] = k; } t.Add(k); } tris.Add(t); }
                    verts = nv;
                }
                if (verts.Count > 65000) m.indexFormat = IndexFormat.UInt32;
                m.SetVertices(verts); m.subMeshCount = tris.Count;
                for (int i = 0; i < tris.Count; i++) m.SetTriangles(tris[i], i);
                m.RecalculateNormals(); m.RecalculateBounds();
                var nr = m.normals; var acc = new Dictionary<Vector3, Vector3>();
                for (int i = 0; i < verts.Count; i++) { var key = Round(verts[i]); Vector3 a; acc.TryGetValue(key, out a); acc[key] = a + nr[i]; }
                var on = new List<Vector3>(verts.Count); for (int i = 0; i < verts.Count; i++) on.Add(acc[Round(verts[i])].normalized);
                m.SetUVs(3, on);
                return m;
            }
            static Vector3 Round(Vector3 p) { return new Vector3(Mathf.Round(p.x * 1000f) / 1000f, Mathf.Round(p.y * 1000f) / 1000f, Mathf.Round(p.z * 1000f) / 1000f); }
        }

        static Mesh SaveMesh(Mesh m, string path)
        {
            var old = AssetDatabase.LoadAssetAtPath<Mesh>(path);
            if (old != null) AssetDatabase.DeleteAsset(path);
            AssetDatabase.CreateAsset(m, path);
            return m;
        }

        public static readonly string[] TreeNames = { "conifer", "broadleaf", "palm", "acacia" };

        /// <summary>Bark, needles, leaves, palm and acacia without a style.</summary>
        internal static readonly Color[] PlainTreeColours = { new Color(0.33f, 0.25f, 0.18f), new Color(0.16f, 0.27f, 0.17f), new Color(0.25f, 0.38f, 0.16f), new Color(0.30f, 0.44f, 0.18f), new Color(0.36f, 0.40f, 0.18f) };

        /// <summary>Four tree prefabs (LOD group: detailed + far), made once in Assets/Kartograf/Shared/Trees.</summary>
        public static GameObject[] Trees()
        {
            return Trees(Shared + "/Trees", (name, c, sm) => Lit("Kartograf_" + name, c, sm), PlainTreeColours, false, true);
        }

        /// <summary>The same trees in other colours and materials (a map style): bark, needles, leaves, palm, acacia; smooth — soft crowns.</summary>
        public static GameObject[] Trees(string dir, Func<string, Color, float, Material> mat, Color[] cols, bool smooth, bool reuse = false)
        {
            EnsureFolder(dir);
            var res = new GameObject[TreeNames.Length];
            Material bark = null; Material[] crowns = null;
            for (int t = 0; t < TreeNames.Length; t++)
            {
                string path = dir + "/" + TreeNames[t] + ".prefab";
                res[t] = AssetDatabase.LoadAssetAtPath<GameObject>(path);
                if (res[t] != null && reuse) continue;
                if (bark == null)
                {
                    bark = mat("Bark", cols[0], 0.08f);
                    crowns = new[] { mat("Needles", cols[1], 0.1f), mat("Leaves", cols[2], 0.12f), mat("PalmLeaves", cols[3], 0.15f), mat("AcaciaLeaves", cols[4], 0.1f) };
                }
                MeshBuilder near = new MeshBuilder(2), far = new MeshBuilder(2);
                TreeShape(t, near, far);
                res[t] = SaveTree(dir, TreeNames[t], near, far, smooth, bark, crowns[t], 0.10f);
            }
            return res;
        }

        /// <summary>The trunk (submesh 0) and the crown (submesh 1) of a species of TreeNames, close up and from afar.</summary>
        internal static void TreeShape(int species, MeshBuilder near, MeshBuilder far)
        {
            switch (species)
            {
                case 0: // conifer, ~16 m
                    near.Frustum(0, Vector3.zero, 0.35f, 0.18f, 4f, 6, 0, false);
                    near.Frustum(1, new Vector3(0, 2.5f, 0), 3.2f, 0, 6.5f, 8, 0, true);
                    near.Frustum(1, new Vector3(0, 6.5f, 0), 2.5f, 0, 5.5f, 8, 0.5f, true);
                    near.Frustum(1, new Vector3(0, 10f, 0), 1.7f, 0, 6f, 8, 0.25f, true);
                    far.Frustum(1, new Vector3(0, 1.5f, 0), 3.0f, 0, 14.5f, 5, 0, true);
                    break;
                case 1: // broadleaf, ~12 m
                    near.Frustum(0, Vector3.zero, 0.45f, 0.28f, 5.5f, 6, 0, false);
                    near.Blob(1, new Vector3(0, 7.8f, 0), new Vector3(4.2f, 3.6f, 4.0f), 11);
                    near.Blob(1, new Vector3(1.6f, 9.4f, 0.8f), new Vector3(2.6f, 2.2f, 2.4f), 12);
                    far.Blob(1, new Vector3(0, 8f, 0), new Vector3(4.4f, 4.2f, 4.4f), 13);
                    break;
                case 2: // palm, ~11 m
                    {
                        Vector3 p = Vector3.zero;
                        for (int k = 0; k < 5; k++) { var next = p + new Vector3(0.28f, 2.1f, 0.05f * k); near.Frustum(0, p, 0.32f - k * 0.03f, 0.29f - k * 0.03f, next.y - p.y, 6, k * 0.3f, false); p = new Vector3(next.x, next.y, next.z); }
                        for (int k = 0; k < 7; k++)
                        {
                            float a = k / 7f * Mathf.PI * 2; var dir2 = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)); var side = Vector3.Cross(dir2, Vector3.up) * 0.7f;
                            var tip = p + dir2 * 4.6f + Vector3.down * 2.0f; var mid = p + dir2 * 2.4f + Vector3.up * 0.5f;
                            near.Tri(1, p, mid + side, mid - side, Vector3.up); near.Tri(1, p, mid - side, mid + side, Vector3.down);
                            near.Tri(1, mid + side, tip, mid - side, Vector3.up); near.Tri(1, mid - side, tip, mid + side, Vector3.down);
                        }
                        far.Frustum(0, Vector3.zero, 0.3f, 0.2f, p.y, 4, 0, false); far.Blob(1, p + Vector3.down * 0.6f, new Vector3(3.6f, 1.2f, 3.6f), 21);
                        break;
                    }
                default: // acacia: flat umbrella crown, ~7 m
                    near.Frustum(0, Vector3.zero, 0.3f, 0.2f, 4.5f, 6, 0, false);
                    near.Frustum(0, new Vector3(0, 3.2f, 0), 0.16f, 0.1f, 2.2f, 5, 0.3f, false);
                    near.Blob(1, new Vector3(0.4f, 6.0f, 0), new Vector3(4.8f, 1.1f, 4.2f), 31);
                    far.Blob(1, new Vector3(0.3f, 5.8f, 0), new Vector3(4.8f, 1.2f, 4.4f), 32);
                    break;
            }
        }

        /// <param name="nearShare">of the height of the screen, from which the detailed mesh is drawn</param>
        internal static GameObject SaveTree(string dir, string name, MeshBuilder near, MeshBuilder far, bool smooth, Material bark, Material crown, float nearShare)
        {
            var m0 = SaveMesh(near.Build(name + "_LOD0", smooth), dir + "/" + name + "_LOD0.asset");
            var m1 = SaveMesh(far.Build(name + "_LOD1", smooth), dir + "/" + name + "_LOD1.asset");
            var root = new GameObject(name);
            var g0 = new GameObject("LOD0"); g0.transform.SetParent(root.transform, false);
            g0.AddComponent<MeshFilter>().sharedMesh = m0; var r0 = g0.AddComponent<MeshRenderer>(); r0.sharedMaterials = new[] { bark, crown };
            var g1 = new GameObject("LOD1"); g1.transform.SetParent(root.transform, false);
            g1.AddComponent<MeshFilter>().sharedMesh = m1; var r1 = g1.AddComponent<MeshRenderer>(); r1.sharedMaterials = new[] { bark, crown };
            var lod = root.AddComponent<LODGroup>();
            lod.SetLODs(new[] { new LOD(nearShare, new Renderer[] { r0 }), new LOD(0.006f, new Renderer[] { r1 }) });
            lod.RecalculateBounds();
            var prefab = PrefabUtility.SaveAsPrefabAsset(root, dir + "/" + name + ".prefab");
            Object.DestroyImmediate(root);
            return prefab;
        }
    }
}
