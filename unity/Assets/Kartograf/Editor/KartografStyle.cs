// Картограф → Unity: the map style from the export (engine/style/style.json) — ground layers made for the style,
// trees and buildings of its kind, water colours, sky, sun, ambient light, haze and post-processing.
// No style in the export (older exports) or the built-in «realism» style: everything stays as before.
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

namespace Kartograf.UnityImport
{
    [Serializable] public class KStyleRef { public string file; public string id; public string name; }
    [Serializable] public class KStyle
    {
        public string id; public string name;
        public KStylePalette palette; public KStyleGround ground; public KStyleTrees trees; public KStyleBuildings buildings;
        public KStyleWater water; public KStyleSky sky; public KStylePost post; public KGroundLayer[] ground_layers;
        public KStyleVegetation vegetation; // density, tree size, grass and bush multipliers (null in older styles: all 1)
    }
    [Serializable] public class KStylePalette { public string glacier, tundra, taiga, mixed, broadleaf, steppe, medit, desert, savanna, jungle, swamp, alpine, meadow, rock, sand, snow, seabed, riverbed, road, plot, shallow, deep; }
    [Serializable] public class KStyleGround { public string kind; public int res; public float tile, bump; public string filter; }
    [Serializable] public class KStyleTrees { public string kind; public float sat, outline; }
    [Serializable] public class KStyleVegetation { public float density_mul, tree_scale, grass_mul, bush_mul; }
    [Serializable] public class KStyleBuildings { public string kind; public float outline; public string walls, roofs; }
    [Serializable] public class KStyleWater { public string kind; public float alpha, smooth; }
    [Serializable] public class KStyleSky { public string zenith, horizon, ground, sun, fogColor; public float sunIntensity, sunElev, sunAz, ambient, fog, shadows; }
    [Serializable] public class KStylePost { public float saturation, contrast, exposure, bloom, grain, vignette, pixelate; public string tonemap; }
    [Serializable] public class KGroundLayer { public string id, kind, albedo, normal, filter; public int size_px; public float tile_m, smoothness; }

    public static class KStyleKit
    {
        public static KStyle Load(KExport ex, string file = null)
        {
            var r = ex.world.style; string f = file ?? (r != null ? r.file : null); if (string.IsNullOrEmpty(f) || !ex.Has(f)) return null;
            try { var st = JsonUtility.FromJson<KStyle>(System.Text.Encoding.UTF8.GetString(ex.Read(f))); if (st != null && string.IsNullOrEmpty(st.id) && r != null) st.id = r.id; return st; }
            catch (Exception e) { Debug.LogWarning("[Картограф] " + KL.T("Стиль не прочитан: ", "The style was not read: ") + e.Message); return null; }
        }

        /// <summary>No style, or the built-in realism: the importer's own look.</summary>
        public static bool IsDefault(KStyle st) { return st == null || st.id == "realism" || st.palette == null; }

        public static Color Hex(string h, Color fallback)
        {
            Color c; if (!string.IsNullOrEmpty(h) && ColorUtility.TryParseHtmlString(h, out c)) return c; return fallback;
        }

        public static Color Sat(Color c, float s)
        {
            float l = c.r * 0.299f + c.g * 0.587f + c.b * 0.114f;
            return new Color(Mathf.Clamp01(l + (c.r - l) * s), Mathf.Clamp01(l + (c.g - l) * s), Mathf.Clamp01(l + (c.b - l) * s), c.a);
        }

        static string Abs(string assetPath) { return Path.Combine(Path.GetDirectoryName(Application.dataPath), assetPath); }

        public static Shader ToonShader() { return KAssets.Pipeline() == Pipe.URP ? Shader.Find("Kartograf/Toon") : null; }

        /// <summary>A material of the style's kind: cel-shaded with an ink outline (toon, URP), flat (no gloss) or lit.</summary>
        public static Material Mat(string path, Color c, float smooth, string kind, float outline)
        {
            KAssets.EnsureFolder(path.Substring(0, path.LastIndexOf('/')));
            var toon = kind == "toon" ? ToonShader() : null; var shader = toon != null ? toon : KAssets.LitShader();
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m == null) { m = new Material(shader); AssetDatabase.CreateAsset(m, path); } else if (m.shader != shader) m.shader = shader;
            KAssets.SetColor(m, c);
            if (toon != null)
            {
                m.SetColor("_ShadeColor", new Color(0.66f, 0.64f, 0.8f)); m.SetFloat("_OutlineWidth", 0.0016f * Mathf.Max(0f, outline));
                m.SetColor("_OutlineColor", new Color(0.13f, 0.1f, 0.15f));
            }
            else KAssets.SetSmooth(m, kind == "flat" || kind == "lowpoly" ? 0f : kind == "painted" ? Mathf.Min(smooth, 0.06f) : smooth);
            m.enableInstancing = true; EditorUtility.SetDirty(m);
            return m;
        }

        // ---------- ground ----------
        /// <summary>Terrain layers from the style's own textures (in the map's folder); the built-in ones where the export has none.</summary>
        public static TerrainLayer[] Layers(KExport ex, KStyle st, IList<LayerDef> defs, string dir)
        {
            var builtIn = KAssets.Layers(defs);
            if (IsDefault(st) || st.ground_layers == null || st.ground_layers.Length == 0) return builtIn;
            string sd = dir + "/Style"; KAssets.EnsureFolder(sd);
            var found = new KGroundLayer[defs.Count];
            for (int i = 0; i < defs.Count; i++)
            {
                foreach (var g in st.ground_layers) if (g != null && g.id == defs[i].id && ex.Has(g.albedo)) { found[i] = g; break; }
                if (found[i] == null) continue;
                File.WriteAllBytes(Abs(sd + "/" + defs[i].id + "_albedo.png"), ex.Read(found[i].albedo));
                if (ex.Has(found[i].normal)) File.WriteAllBytes(Abs(sd + "/" + defs[i].id + "_normal.png"), ex.Read(found[i].normal));
            }
            AssetDatabase.Refresh();
            var res = new TerrainLayer[defs.Count];
            for (int i = 0; i < defs.Count; i++)
            {
                var g = found[i]; if (g == null) { res[i] = builtIn[i]; continue; }
                bool point = g.filter == "point"; string a = sd + "/" + defs[i].id + "_albedo.png", n = sd + "/" + defs[i].id + "_normal.png";
                var ai = (TextureImporter)AssetImporter.GetAtPath(a);
                ai.textureType = TextureImporterType.Default; ai.sRGBTexture = true; ai.alphaSource = TextureImporterAlphaSource.FromInput; ai.alphaIsTransparency = false;
                ai.wrapMode = TextureWrapMode.Repeat; ai.mipmapEnabled = true; ai.filterMode = point ? FilterMode.Point : FilterMode.Bilinear; ai.anisoLevel = point ? 0 : 4;
                ai.textureCompression = point ? TextureImporterCompression.Uncompressed : TextureImporterCompression.Compressed; ai.SaveAndReimport();
                Texture2D nt = null;
                if (File.Exists(Abs(n)))
                {
                    var ni = (TextureImporter)AssetImporter.GetAtPath(n);
                    ni.textureType = TextureImporterType.NormalMap; ni.wrapMode = TextureWrapMode.Repeat; ni.mipmapEnabled = true; ni.filterMode = point ? FilterMode.Point : FilterMode.Bilinear; ni.SaveAndReimport();
                    nt = AssetDatabase.LoadAssetAtPath<Texture2D>(n);
                }
                string lp = sd + "/" + defs[i].id + ".terrainlayer";
                if (AssetDatabase.LoadAssetAtPath<TerrainLayer>(lp) != null) AssetDatabase.DeleteAsset(lp);
                var tl = new TerrainLayer();
                tl.diffuseTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(a); tl.normalMapTexture = nt;
                tl.normalScale = st.ground != null ? Mathf.Max(0f, st.ground.bump) : 1f; float tile = g.tile_m > 0 ? g.tile_m : defs[i].tile;
                tl.tileSize = new Vector2(tile, tile); tl.tileOffset = Vector2.zero; tl.smoothness = g.smoothness; tl.metallic = 0f;
                AssetDatabase.CreateAsset(tl, lp); res[i] = tl;
            }
            return res;
        }

        // ---------- trees ----------
        /// <summary>The four tree kinds in the style's colours and kind (made in the map's folder).</summary>
        public static GameObject[] Trees(KStyle st, string dir)
        {
            if (IsDefault(st) || st.trees == null) return KAssets.Trees();
            string kind = string.IsNullOrEmpty(st.trees.kind) ? "natural" : st.trees.kind;
            string md = dir + "/Materials", outlineKind = kind == "toon" ? "toon" : kind;
            Func<string, Color, float, Material> mat = (name, c, sm) => Mat(md + "/" + name + ".mat", c, sm, outlineKind, st.trees.outline);
            return KAssets.Trees(dir + "/Trees", mat, TreeColours(st), kind == "painted");
        }

        /// <summary>Bark, needles, leaves, palm and acacia in the colours of a style that has a palette and trees.</summary>
        internal static Color[] TreeColours(KStyle st)
        {
            var P = st.palette; string kind = string.IsNullOrEmpty(st.trees.kind) ? "natural" : st.trees.kind; float s = st.trees.sat > 0 ? st.trees.sat : 1f;
            float lift = kind == "natural" ? 1f : 1.12f;
            Color bark = Sat(new Color(0.36f, 0.27f, 0.19f), s * 0.9f);
            Color needles = Sat(Hex(P.taiga, new Color(0.16f, 0.27f, 0.17f)) * lift, s), leaves = Sat(Hex(P.broadleaf, new Color(0.25f, 0.38f, 0.16f)) * lift, s);
            Color palm = Sat(Hex(P.jungle, new Color(0.30f, 0.44f, 0.18f)) * (lift * 1.1f), s), dry = Sat(Color.Lerp(Hex(P.savanna, new Color(0.6f, 0.55f, 0.3f)), Hex(P.broadleaf, new Color(0.3f, 0.4f, 0.2f)), 0.6f) * lift, s);
            needles.a = leaves.a = palm.a = dry.a = bark.a = 1f;
            return new[] { bark, needles, leaves, palm, dry };
        }

        // ---------- sky, sun, ambient light, haze ----------
        public static void Sky(KStyle st, Light sun, float size, string dir)
        {
            if (IsDefault(st) || st.sky == null) return;
            var k = st.sky;
            Color zen = Hex(k.zenith, new Color(0.3f, 0.52f, 0.82f)), hor = Hex(k.horizon, new Color(0.8f, 0.88f, 0.94f)), gnd = Hex(k.ground, new Color(0.42f, 0.41f, 0.37f));
            Color sunC = Hex(k.sun, Color.white), fogC = Hex(k.fogColor, hor);
            var rot = Quaternion.Euler(Mathf.Clamp(k.sunElev, 3f, 90f), k.sunAz, 0f);
            if (sun != null)
            {
                sun.transform.rotation = rot; sun.color = sunC; sun.intensity = k.sunIntensity > 0 ? k.sunIntensity : 1.2f;
                sun.shadows = LightShadows.Soft; sun.shadowStrength = Mathf.Clamp01(k.shadows);
            }
            var sh = Shader.Find("Kartograf/SkyGradient");
            if (sh != null)
            {
                KAssets.EnsureFolder(dir + "/Materials"); string path = dir + "/Materials/Sky.mat";
                var m = AssetDatabase.LoadAssetAtPath<Material>(path); if (m == null) { m = new Material(sh); AssetDatabase.CreateAsset(m, path); } else m.shader = sh;
                m.SetColor("_Zenith", zen); m.SetColor("_Horizon", hor); m.SetColor("_Ground", gnd); m.SetColor("_SunColor", sunC);
                m.SetVector("_SunDir", -(rot * Vector3.forward)); m.SetFloat("_SunSize", 0.025f);
                m.SetFloat("_Bands", st.ground != null && (st.ground.kind == "pixel") ? 6f : 0f);
                EditorUtility.SetDirty(m); RenderSettings.skybox = m;
            }
            float amb = k.ambient > 0 ? k.ambient : 1f;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = zen * (0.85f * amb); RenderSettings.ambientEquatorColor = hor * (0.62f * amb); RenderSettings.ambientGroundColor = gnd * (0.45f * amb);
            // haze: the denser, the closer it ends; on big maps it also hides the coarse far view
            float f = Mathf.Clamp01(k.fog), far = Mathf.Clamp(size, 8000f, 60000f) * (1.6f - 1.2f * f);
            RenderSettings.fog = f > 0.01f; RenderSettings.fogMode = FogMode.Linear; RenderSettings.fogColor = fogC;
            RenderSettings.fogStartDistance = far * (0.35f - 0.3f * f); RenderSettings.fogEndDistance = far;
            DynamicGI.UpdateEnvironment();
        }

        // ---------- post-processing (URP volume, by reflection so the package also compiles without URP) ----------
        static Type T(string n) { foreach (var a in AppDomain.CurrentDomain.GetAssemblies()) { var t = a.GetType(n); if (t != null) return t; } return null; }
        static void Param(object comp, string field, object value)
        {
            if (comp == null) return; var f = comp.GetType().GetField(field, BindingFlags.Public | BindingFlags.Instance); if (f == null) return;
            var p = f.GetValue(comp); if (p == null) return; var pt = p.GetType();
            var ov = pt.GetProperty("overrideState"); if (ov != null) ov.SetValue(p, true, null);
            var vp = pt.GetProperty("value"); if (vp == null) return;
            try { vp.SetValue(p, vp.PropertyType.IsEnum ? Enum.ToObject(vp.PropertyType, value) : Convert.ChangeType(value, vp.PropertyType), null); } catch (Exception e) { Debug.LogWarning("[Картограф] " + field + ": " + e.Message); }
        }
        public static string Post(KStyle st, Camera cam, Transform parent, string dir)
        {
            if (IsDefault(st) || st.post == null) return null;
            var p = st.post; var notes = new List<string>();
            if (cam != null && p.pixelate > 1.5f)
            {
                var px = cam.GetComponent<Kartograf.Runtime.KartografPixelate>(); if (px == null) px = cam.gameObject.AddComponent<Kartograf.Runtime.KartografPixelate>();
                px.pixel = Mathf.RoundToInt(p.pixelate); notes.Add(KL.T("пиксели ×", "pixels ×") + px.pixel);
            }
            if (KAssets.Pipeline() != Pipe.URP) return string.Join(", ", notes.ToArray());
            Type volT = T("UnityEngine.Rendering.Volume"), profT = T("UnityEngine.Rendering.VolumeProfile");
            if (volT == null || profT == null) return string.Join(", ", notes.ToArray());
            string path = dir + "/Style_PostProcess.asset";
            if (AssetDatabase.LoadAssetAtPath<Object>(path) != null) AssetDatabase.DeleteAsset(path);
            var prof = (ScriptableObject)ScriptableObject.CreateInstance(profT); AssetDatabase.CreateAsset(prof, path);
            var add = profT.GetMethod("Add", new[] { typeof(Type), typeof(bool) });
            Func<string, object> comp = (name) =>
            {
                var ct = T("UnityEngine.Rendering.Universal." + name); if (ct == null || add == null) return null;
                var c = (ScriptableObject)add.Invoke(prof, new object[] { ct, false }); if (c != null) { c.name = name; c.hideFlags = HideFlags.HideInInspector | HideFlags.HideInHierarchy; AssetDatabase.AddObjectToAsset(c, prof); }
                return c;
            };
            var ca = comp("ColorAdjustments"); Param(ca, "saturation", p.saturation); Param(ca, "contrast", p.contrast); Param(ca, "postExposure", p.exposure);
            if (p.bloom > 0.01f) { var b = comp("Bloom"); Param(b, "intensity", p.bloom); Param(b, "threshold", 0.95f); }
            var tm = comp("Tonemapping"); Param(tm, "mode", p.tonemap == "aces" ? 2 : p.tonemap == "neutral" ? 1 : 0);
            if (p.grain > 0.01f) { var g = comp("FilmGrain"); Param(g, "intensity", Mathf.Clamp01(p.grain)); }
            if (p.vignette > 0.01f) { var v = comp("Vignette"); Param(v, "intensity", Mathf.Clamp01(p.vignette)); }
            EditorUtility.SetDirty(prof); AssetDatabase.SaveAssets();
            var go = new GameObject("Постобработка стиля"); go.transform.SetParent(parent, false);
            var vol = go.AddComponent(volT);
            var fg = volT.GetField("isGlobal"); if (fg != null) fg.SetValue(vol, true); else { var pg = volT.GetProperty("isGlobal"); if (pg != null) pg.SetValue(vol, true, null); }
            var fp = volT.GetField("sharedProfile"); if (fp != null) fp.SetValue(vol, prof);
            if (cam != null)
            {
                var acdT = T("UnityEngine.Rendering.Universal.UniversalAdditionalCameraData");
                if (acdT != null) { var acd = cam.GetComponent(acdT); if (acd == null) acd = cam.gameObject.AddComponent(acdT); var rp = acdT.GetProperty("renderPostProcessing"); if (rp != null) rp.SetValue(acd, true, null); }
            }
            notes.Insert(0, KL.T("постобработка (насыщенность ", "post-processing (saturation ") + p.saturation.ToString("0") + KL.T(", контраст ", ", contrast ") + p.contrast.ToString("0") + (p.bloom > 0.01f ? KL.T(", свечение", ", bloom") : "") + (p.grain > 0.01f ? KL.T(", зерно", ", grain") : "") + ")");
            return string.Join(", ", notes.ToArray());
        }
    }
}
