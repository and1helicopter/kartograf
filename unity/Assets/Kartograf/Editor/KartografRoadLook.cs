// Картограф → Unity: what a road is made of: its surface, the terrain layers and the materials for it.
using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;

namespace Kartograf.UnityImport
{
    /// <summary>Lines of one width each that are painted with the layer of a surface.</summary>
    public sealed class KRoadCoat { public int surface; public KLine[] lines; }

    public static class KRoadLook
    {
        public const int Earth = 0;
        private static readonly string[] Surfaces = { "earth", "gravel", "cobbles", "planks", "asphalt" };
        // the colours are those of ROAD_SURFACES in the editor
        private static readonly LayerDef[] Layers =
        {
            new LayerDef("road_earth",   "Дорога: грунт",     GroundKind.Dirt,    117,  99,  75, 4f,   0.06f, 0.6f),
            new LayerDef("road_gravel",  "Дорога: щебень",    GroundKind.Gravel,  143, 137, 125, 2.5f, 0.08f, 0.9f),
            new LayerDef("road_cobbles", "Дорога: брусчатка", GroundKind.Cobbles, 127, 119, 106, 3f,   0.14f, 1.0f),
            new LayerDef("road_planks",  "Дорога: настил",    GroundKind.Planks,  138, 106,  72, 3f,   0.10f, 0.8f),
            new LayerDef("road_asphalt", "Дорога: асфальт",   GroundKind.Snow,     75,  78,  82, 4f,   0.12f, 0.3f), // an even grain
        };
        private static readonly Color Marking = new Color32(233, 228, 214, 255);

        /// <summary>Whether the archive tells more of a road than its width.</summary>
        public static bool HasData(KWorld world) { return world.road_details != null && world.road_details.version >= 1; }

        /// <summary>The number of the surface; a road without one is earth, as in the editor.</summary>
        public static int SurfaceOf(KLine road) { return Math.Max(Earth, Array.IndexOf(Surfaces, road.surface)); }
        public static string NameOf(int surface) { return Surfaces[surface]; }
        public static LayerDef LayerOf(int surface) { return Layers[surface]; }
        public static int Count { get { return Surfaces.Length; } }

        /// <summary>What is painted on the ground, from the lowest: the wider strips of the shoulders, then every surface in use.</summary>
        public static List<KRoadCoat> Coats(KWorld world)
        {
            var shoulders = new List<KLine>();
            var ofSurface = new List<KLine>[Surfaces.Length];
            for (int k = 0; k < ofSurface.Length; k++) ofSurface[k] = new List<KLine>();
            foreach (var road in world.roads ?? new KLine[0])
                foreach (var points in KRoadPaint.RunsOf(road))
                {
                    if (road.shoulder_m > 0f) shoulders.Add(new KLine { width_m = road.width_m + 2f * road.shoulder_m, points = points });
                    ofSurface[SurfaceOf(road)].Add(new KLine { width_m = road.width_m, points = points });
                }
            var coats = new List<KRoadCoat>();
            if (shoulders.Count > 0) coats.Add(new KRoadCoat { surface = Earth, lines = shoulders.ToArray() });
            for (int k = 0; k < ofSurface.Length; k++)
                if (ofSurface[k].Count > 0) coats.Add(new KRoadCoat { surface = k, lines = ofSurface[k].ToArray() });
            return coats;
        }

        /// <summary>A material for the ribbon of a surface with the picture of its terrain layer. Without the normal map: ribbons have no tangents.</summary>
        public static Material RibbonMaterial(int surface, TerrainLayer layer, string folder)
        {
            return Save(Color.white, layer.diffuseTexture, Layers[surface].smooth, folder + "/" + Layers[surface].id + ".mat");
        }
        public static Material MarkingMaterial(string folder) { return Save(Marking, null, 0.1f, folder + "/road_marking.mat"); }

        private static Material Save(Color colour, Texture picture, float smooth, string path)
        {
            var material = new Material(KAssets.LitShader());
            KAssets.SetColor(material, colour);
            KAssets.SetSmooth(material, smooth);
            if (picture != null) material.mainTexture = picture;
            AssetDatabase.CreateAsset(material, path);
            return material;
        }

        public static Kartograf.Runtime.KartografRoadInfo.Road[] Describe(KWorld world)
        {
            return Array.ConvertAll(world.roads ?? new KLine[0], road => new Kartograf.Runtime.KartografRoadInfo.Road
            {
                surface = NameOf(SurfaceOf(road)), width = road.width_m, shoulder = road.shoulder_m,
                lanes = Math.Max(1, road.lanes), isMarked = road.marked, travel = road.travel ?? new string[0],
            });
        }
    }
}
