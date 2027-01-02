// Картограф → Unity: the trees and the shrub for archives that bring the plants of groves: in the shape that the style asks for
// and, together with Fit, as tall as the editor draws them.
using System;
using UnityEngine;

namespace Kartograf.UnityImport
{
    public static class KTreeKit
    {
        private const string Rounded = "rounded", Blocky = "blocky";
        private const float ShrubNearShare = 0.03f;

        /// <summary>Times a prefab has to be enlarged for a plant of size 1: the height in the editor by that of the prefab.</summary>
        public static readonly float[] Fit = { 21f / 16f, 17f / 12f, 13f / 11f, 9f / 7f, 1f };
        /// <summary>The three variants of a species differ in their proportions alone; the height is that of the editor.</summary>
        public static readonly float[] VariantWidth = { 1f, 0.88f, 1.14f };

        /// <summary>The shape for the chosen style.</summary>
        /// <param name="styleFile">null: the style in use</param>
        public static string ShapeFor(KWorld world, string styleFile)
        {
            string file = styleFile ?? (world.style != null ? world.style.file : null);
            foreach (var entry in world.styles ?? new KStyleEntry[0])
                if (entry.file == file && !string.IsNullOrEmpty(entry.tree_shape)) return entry.tree_shape;
            return "natural";
        }

        /// <summary>Prefabs of the four trees in the order of KAssets.TreeNames and of the shrub.</summary>
        /// <param name="folder">made by this import, so nothing in it can be overwritten</param>
        public static GameObject[] Make(KStyle style, string shape, string folder)
        {
            bool isPlain = KStyleKit.IsDefault(style) || style.trees == null;
            var colours = isPlain ? KAssets.PlainTreeColours : KStyleKit.TreeColours(style);
            var shrubColour = isPlain ? new Color(0.27f, 0.36f, 0.17f) : KStyleKit.Sat(KStyleKit.Hex(style.palette.medit, colours[2]), style.trees.sat > 0f ? style.trees.sat : 1f);
            string kind = isPlain || string.IsNullOrEmpty(style.trees.kind) ? "natural" : style.trees.kind;
            Func<string, Color, float, Material> material = (name, colour, smooth) =>
                KStyleKit.Mat(folder + "/Tree_" + name + ".mat", colour, smooth, kind, isPlain ? 0f : style.trees.outline);
            var bark = material("Bark", colours[0], 0.08f);
            var crowns = new[]
            {
                material("Needles", colours[1], 0.1f), material("Leaves", colours[2], 0.12f), material("PalmLeaves", colours[3], 0.15f),
                material("AcaciaLeaves", colours[4], 0.1f), material("ShrubLeaves", shrubColour, 0.1f),
            };
            var prefabs = new GameObject[crowns.Length];
            for (int species = 0; species < prefabs.Length; species++)
            {
                KAssets.MeshBuilder near = new KAssets.MeshBuilder(2), far = new KAssets.MeshBuilder(2);
                bool isShrub = species == KPlants.Shrub;
                if (shape == Blocky) { Blocks(species, near); Blocks(species, far); }
                else if (isShrub) { Bush(near, true); Bush(far, false); }
                else KAssets.TreeShape(species, near, far);
                string name = isShrub ? "shrub" : KAssets.TreeNames[species];
                prefabs[species] = KAssets.SaveTree(folder, name, near, far, shape == Rounded, bark, crowns[species], isShrub ? ShrubNearShare : 0.10f);
            }
            return prefabs;
        }

        /// <summary>A shrub about 1.7 m tall: crowns from the ground up.</summary>
        private static void Bush(KAssets.MeshBuilder mesh, bool isNear)
        {
            mesh.Frustum(0, Vector3.zero, 0.06f, 0.04f, 0.5f, 4, 0f, false);
            if (!isNear) { mesh.Blob(1, new Vector3(0f, 0.8f, 0f), new Vector3(0.85f, 0.85f, 0.85f), 41); return; }
            mesh.Blob(1, new Vector3(0f, 0.95f, 0f), new Vector3(0.62f, 0.72f, 0.6f), 42);
            mesh.Blob(1, new Vector3(0.38f, 0.55f, 0.15f), new Vector3(0.48f, 0.5f, 0.46f), 43);
            mesh.Blob(1, new Vector3(-0.3f, 0.5f, -0.25f), new Vector3(0.5f, 0.46f, 0.5f), 44);
        }

        /// <summary>The same plants out of boxes, of the heights of the other prefabs.</summary>
        private static void Blocks(int species, KAssets.MeshBuilder mesh)
        {
            switch (species)
            {
                case 0:
                    Box(mesh, 0, Vector3.zero, 0.3f, 3f, 0.3f);
                    for (int tier = 0; tier < 5; tier++)
                    {
                        float half = 2.9f - 0.55f * tier;
                        Box(mesh, 1, new Vector3(0f, 2.2f + 2.76f * tier, 0f), half, 2.76f, half);
                    }
                    break;
                case 1:
                    Box(mesh, 0, Vector3.zero, 0.4f, 5f, 0.4f);
                    Box(mesh, 1, new Vector3(0f, 4.6f, 0f), 3.8f, 4.8f, 3.6f);
                    Box(mesh, 1, new Vector3(0.8f, 9.4f, 0.4f), 2.3f, 2.6f, 2.2f);
                    break;
                case 2:
                    Box(mesh, 0, Vector3.zero, 0.28f, 10.4f, 0.28f);
                    Box(mesh, 1, new Vector3(0f, 10.2f, 0f), 3.8f, 0.5f, 0.7f);
                    Box(mesh, 1, new Vector3(0f, 10.4f, 0f), 0.7f, 0.6f, 3.8f);
                    break;
                case 3:
                    Box(mesh, 0, Vector3.zero, 0.25f, 5.2f, 0.25f);
                    Box(mesh, 1, new Vector3(0.3f, 5.1f, 0f), 4.4f, 1.9f, 4f);
                    break;
                default:
                    Box(mesh, 1, Vector3.zero, 0.7f, 1.2f, 0.65f);
                    Box(mesh, 1, new Vector3(0.1f, 1.2f, 0f), 0.42f, 0.5f, 0.4f);
                    break;
            }
        }

        /// <param name="foot">the middle of the bottom</param>
        private static void Box(KAssets.MeshBuilder mesh, int part, Vector3 foot, float halfX, float height, float halfZ)
        {
            Func<int, int, int, Vector3> corner = (x, y, z) => foot + new Vector3(x * halfX, y * height, z * halfZ);
            mesh.Quad(part, corner(-1, 0, -1), corner(1, 0, -1), corner(1, 1, -1), corner(-1, 1, -1), Vector3.back);
            mesh.Quad(part, corner(-1, 0, 1), corner(1, 0, 1), corner(1, 1, 1), corner(-1, 1, 1), Vector3.forward);
            mesh.Quad(part, corner(-1, 0, -1), corner(-1, 0, 1), corner(-1, 1, 1), corner(-1, 1, -1), Vector3.left);
            mesh.Quad(part, corner(1, 0, -1), corner(1, 0, 1), corner(1, 1, 1), corner(1, 1, -1), Vector3.right);
            mesh.Quad(part, corner(-1, 1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(-1, 1, 1), Vector3.up);
            mesh.Quad(part, corner(-1, 0, -1), corner(1, 0, -1), corner(1, 0, 1), corner(-1, 0, 1), Vector3.down);
        }
    }
}
