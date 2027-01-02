// Картограф → Unity: placed objects and road bridges. Fresh archives bring them in engine/objects.glb, each as a node of its
// own on the exported heights; for older ones the merged meshes of terrain_preview.glb are taken, with approximate heights.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using Object = UnityEngine.Object;

namespace Kartograf.UnityImport
{
    public sealed class KObjectsBuilder
    {
        private const string FreshFile = "objects.glb", PreviewFile = "terrain_preview.glb";
        private const string PlacedNode = "placed", BridgesNode = "road_bridges";
        private const int MaxMaterials = 256;

        public KExport ex;
        public KStyle style;
        public string dir;             // the folder of the map
        public Transform root;
        public float size, scale;      // the side of the map in metres of the scene; metres of the scene for one of the file
        public bool isWanted;
        public Func<float, bool> cancelled;   // told the share that is done, answers whether the person has had enough

        private readonly Dictionary<int, Material> _materials = new Dictionary<int, Material>();
        private readonly List<GameObject> _groups = new List<GameObject>();
        private string _ownFolder;     // made by this import; null until then

        private sealed class Made { public string name; public Vector3 place; public Mesh mesh; public int[] colours; }

        /// <summary>Whether the archive was made by a Картограф that writes objects for Unity.</summary>
        public static bool HasData(KWorld world) { return world.objects != null && world.objects.version >= 1; }

        /// <summary>Builds both groups, or neither when the file is damaged: the rest of the import goes on.</summary>
        /// <returns>false: cancelled</returns>
        public bool Build(StringBuilder log)
        {
            if (!isWanted) return true;
            bool isFresh = HasData(ex.world);
            string file = isFresh ? FreshFile : PreviewFile;
            var placed = new List<Made>();
            var bridges = new List<Made>();
            try
            {
                if (isFresh ? IsFreshFileThere() : ex.Has(PreviewFile))
                    if (!ReadAll(file, isFresh, placed, bridges)) { DropMeshes(placed, bridges); return false; }
                Save(placed, bridges);
                AddGroup("Размещённые объекты", placed);
                AddGroup("Мосты дорог", bridges);
                Report(log, isFresh, placed.Count, bridges.Count);
                if (_ownFolder != null) log.Append(KL.T("Их меши и материалы: ", "Their meshes and materials: ") + _ownFolder + ". ");
            }
            catch (Exception e)
            {
                foreach (var group in _groups) Object.DestroyImmediate(group);
                DropMeshes(placed, bridges);
                DropOwnFolder();
                string text = KL.T("Размещённые объекты и мосты дорог не построены: ", "Placed objects and road bridges were not built: ") + file + " — " + e.Message;
                Debug.LogWarning("[Картограф] " + text);
                log.Append(text.TrimEnd('.') + ". ");
            }
            return true;
        }

        // ---------- reading ----------

        /// <summary>The archive names one file beside world.json and nothing else; no file means that there is nothing to build.</summary>
        private bool IsFreshFileThere()
        {
            var about = ex.world.objects;
            if (string.IsNullOrEmpty(about.file))
            {
                if (about.placed > 0 || about.bridges > 0) throw new InvalidDataException(KL.T("в world.json нет имени файла", "world.json does not name the file"));
                return false;
            }
            if (about.file != FreshFile) throw new InvalidDataException(KL.T("в world.json неожиданное имя файла", "world.json names an unexpected file"));
            if (!ex.Has(FreshFile)) throw new FileNotFoundException(KL.T("файла нет в архиве; архив «только изменения» сначала распакуйте поверх прежнего пакета", "the file is not in the archive; unpack an archive with changes alone over the earlier package first"));
            return true;
        }

        private bool ReadAll(string file, bool isFresh, List<Made> placed, List<Made> bridges)
        {
            if (ex.Size(file) > GlbFile.MaxBytes) throw new InvalidDataException(KL.T("файл слишком большой", "the file is too big"));
            var glb = new GlbFile(ex.Read(file));
            List<GlbPart> objects = glb.Parts(PlacedNode), decks = glb.Parts(BridgesNode);
            var about = ex.world.objects;
            if (isFresh && (objects.Count != about.placed || decks.Count != about.bridges))
                throw new InvalidDataException(KL.T("файл от другого экспорта: число объектов не то, что в world.json", "the file is from another export: its number of objects is not that of world.json"));
            int drop = BitsToDrop(glb, objects, decks), total = objects.Count + decks.Count, done = 0;
            foreach (var part in objects)
            {
                if (done++ % 50 == 0 && cancelled((float)done / total)) return false;
                AddMade(glb, part, drop, placed);
            }
            foreach (var part in decks)
            {
                if (done++ % 50 == 0 && cancelled((float)done / total)) return false;
                AddMade(glb, part, drop, bridges);
            }
            return true;
        }

        /// <summary>How coarse the colours have to be for one material each not to become too many.</summary>
        private static int BitsToDrop(GlbFile glb, List<GlbPart> objects, List<GlbPart> decks)
        {
            var exact = new HashSet<int>();
            foreach (var parts in new[] { objects, decks })
                foreach (var part in parts)
                    foreach (var colour in glb.ReadColours(part)) exact.Add(Key(colour, 0));
            for (int drop = 0; drop < 6; drop++)
            {
                var left = new HashSet<int>();
                foreach (int key in exact) left.Add(Key(ColourOf(key), drop));
                if (left.Count <= MaxMaterials) return drop;
            }
            return 6;
        }

        private static int Key(Color32 colour, int drop)
        {
            int half = drop > 0 ? 1 << (drop - 1) : 0; // the middle of the step, so that nothing gets darker
            Func<byte, int> coarse = v => (v >> drop << drop) + half;
            return coarse(colour.r) << 16 | coarse(colour.g) << 8 | coarse(colour.b);
        }

        private static Color32 ColourOf(int key) { return new Color32((byte)(key >> 16), (byte)(key >> 8), (byte)key, 255); }

        // ---------- meshes ----------

        /// <summary>The one place where the axes change: the file has Z to the south from the middle of the map, the scene has it to
        /// the north from the south-west corner. That mirrors the mesh, so every triangle is turned to face along its normal.</summary>
        private static Vector3 Turned(Vector3 v) { return new Vector3(v.x, v.y, -v.z); }

        private void AddMade(GlbFile glb, GlbPart part, int drop, List<Made> into)
        {
            var read = glb.Read(part);
            var colours = new List<int>();
            var submeshes = new Dictionary<int, int>();
            foreach (var colour in read.colour)
            {
                int key = Key(colour, drop);
                if (submeshes.ContainsKey(key)) continue;
                submeshes[key] = colours.Count;
                colours.Add(key);
            }
            var builder = new KAssets.MeshBuilder(colours.Count);
            for (int k = 0; k < read.position.Length; k += 3)
            {
                Vector3 a = Turned(read.position[k]) * scale, b = Turned(read.position[k + 1]) * scale, c = Turned(read.position[k + 2]) * scale;
                if (Vector3.Cross(b - a, c - a).sqrMagnitude <= 0f) continue; // collision cannot be made of it
                builder.Tri(submeshes[Key(read.colour[k / 3], drop)], a, b, c, Turned(read.normal[k]));
            }
            if (builder.v.Count == 0) return;
            var middle = new Vector3(size / 2f, 0f, size / 2f);
            string name = string.IsNullOrEmpty(part.name) ? "Объект" : part.name;
            into.Add(new Made { name = name, place = Turned(part.translation) * scale + middle, mesh = builder.Build(name), colours = colours.ToArray() });
        }

        private static void DropMeshes(params List<Made>[] lists)
        {
            foreach (var list in lists)
                foreach (var made in list)
                    if (made.mesh != null && !EditorUtility.IsPersistent(made.mesh)) Object.DestroyImmediate(made.mesh);
        }

        // ---------- assets ----------

        /// <summary>Everything goes into a folder that this import makes for itself. Assets of earlier imports are never changed or
        /// deleted: another scene, or an earlier copy of the map in this one, may still use them.</summary>
        private void Save(List<Made> placed, List<Made> bridges)
        {
            var all = new List<Made>(placed);
            all.AddRange(bridges);
            if (all.Count == 0) return;
            MakeOwnFolder();
            string meshes = _ownFolder + "/PlacedObjects.asset";
            for (int k = 0; k < all.Count; k++)
                if (k == 0) AssetDatabase.CreateAsset(all[k].mesh, meshes);
                else AssetDatabase.AddObjectToAsset(all[k].mesh, meshes);
            var colours = new HashSet<int>();
            foreach (var made in all) colours.UnionWith(made.colours);
            MakeMaterials(colours);
        }

        private void MakeOwnFolder()
        {
            _ownFolder = KOwnFolder.Make(dir, "Objects");
        }

        /// <summary>After a failure: takes away the folder of this very import and nothing else.</summary>
        private void DropOwnFolder()
        {
            if (_ownFolder == null) return;
            if (!AssetDatabase.DeleteAsset(_ownFolder)) Debug.LogWarning("[Картограф] " + KL.T("Не удалось удалить папку неудачного импорта: ", "Could not delete the folder of the failed import: ") + _ownFolder);
            _ownFolder = null;
        }

        private void MakeMaterials(HashSet<int> colours)
        {
            var buildings = KStyleKit.IsDefault(style) ? null : style.buildings;
            string kind = buildings == null || string.IsNullOrEmpty(buildings.kind) ? "natural" : buildings.kind;
            AssetDatabase.StartAssetEditing();
            try
            {
                foreach (int colour in colours)
                    _materials[colour] = KStyleKit.Mat(_ownFolder + "/Object_" + colour.ToString("X6") + ".mat", ColourOf(colour), 0.1f, kind, buildings == null ? 0f : buildings.outline);
            }
            finally { AssetDatabase.StopAssetEditing(); }
        }

        // ---------- the scene ----------

        private void AddGroup(string name, List<Made> parts)
        {
            if (parts.Count == 0) return;
            var group = new GameObject(name);
            _groups.Add(group);
            group.transform.SetParent(root, false);
            foreach (var made in parts)
            {
                var one = new GameObject(made.name);
                one.transform.SetParent(group.transform, false);
                one.transform.localPosition = made.place;
                one.AddComponent<MeshFilter>().sharedMesh = made.mesh;
                var renderer = one.AddComponent<MeshRenderer>();
                renderer.sharedMaterials = Array.ConvertAll(made.colours, colour => _materials[colour]);
                renderer.shadowCastingMode = ShadowCastingMode.On;
                // not convex: one can walk over a bridge and through an opening
                one.AddComponent<MeshCollider>().sharedMesh = made.mesh;
            }
        }

        private static void Report(StringBuilder log, bool isFresh, int placed, int bridges)
        {
            if (isFresh || placed + bridges == 0)
                log.Append(KL.T("Размещённых объектов: ", "Placed objects: ") + placed + KL.T(", мостов дорог: ", ", road bridges: ") + bridges + ". ");
            if (isFresh) return;
            string text = placed + bridges > 0
                ? KL.T("Старый архив: размещённые объекты и мосты дорог взяты из обзорной 3D-модели (сеток: ", "An older archive: placed objects and road bridges are taken from the overview 3D model (meshes: ") + (placed + bridges)
                    + KL.T("), высоты приблизительные — объекты могут висеть или тонуть, деревья под ними не убраны. Для точных высот и отдельных объектов сделайте свежий экспорт для Unity. ", "); their heights are approximate, so they may float or sink, and trees are not cleared from them. For exact heights and separate objects make a fresh export for Unity. ")
                : KL.T("Если на карте есть размещённые объекты или мосты дорог, сделайте свежий экспорт для Unity: в этом архиве их нет. ", "If the map has placed objects or road bridges, make a fresh export for Unity: this archive does not have them. ");
            if (placed + bridges > 0) Debug.LogWarning("[Картограф] " + text);
            log.Append(text);
        }
    }
}
