// Картограф → Unity: roads as ribbons on the terrain, as the editor lays them in its 3D view (addRibbon and roadRibbons): a
// thin strip over the ground whose edges are sunk into it. Every terrain tile gets the part of the roads inside it, on its
// own heights, so the parts of neighbours meet at the common edge and a streamed tile brings its roads along.
using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace Kartograf.UnityImport
{
    public sealed class KRoadMesh
    {
        public const int MaxVertices = 4000000; // for the whole map; the roads beyond it are only painted
        private const float MaxStep = 2f, MinStep = 0.5f;
        // metres, as in the editor
        private const float Lift = 0.09f, SurfaceLift = 0.02f, ShoulderLift = 0.06f, MarkingLift = 0.03f, MarkingWidth = 0.34f;
        private const float EdgeOut = 0.55f, EdgeIn = 0.1f, EdgeDepth = 0.3f, MostCrown = 0.05f;
        // crossing roads: each narrower one lies a little higher, so that they do not flicker
        private const float LevelStep = 0.012f, LevelCell = 16f;
        private const int MaxLevel = 10;

        /// <summary>A strip along a road: places across it from left to right, metres from the middle and over the ground.</summary>
        private sealed class Band { public float[] aside, up; public int part; public float tile; public bool isMarking; }
        private sealed class Ribbon { public List<Vector2[]> runs; public Band[] bands; public float half, reach; }
        private struct Row { public Vector2 at, across; }
        private struct Join { public Vector2 at; public float reach; }

        /// <summary>The mesh of one tile while it is being put together.</summary>
        private sealed class Sketch
        {
            public TerrainData ground;
            public Vector2 corner;   // of the tile on the map
            public float side;
            public readonly List<Vector3> vertices = new List<Vector3>(), normals = new List<Vector3>();
            public readonly List<Vector2> uv = new List<Vector2>();
            public readonly List<int>[] parts;
            public Sketch(int count) { parts = new List<int>[count]; for (int k = 0; k < count; k++) parts[k] = new List<int>(); }
        }

        private readonly List<Ribbon> _ribbons = new List<Ribbon>();
        private readonly List<Join> _joins = new List<Join>();
        private readonly float _size, _scale, _step;
        private readonly Material[] _materials; // by surface, then the markings
        private readonly string _folder;
        private readonly List<Vector3> _clipped = new List<Vector3>(8), _next = new List<Vector3>(8);

        public int Laid { get; private set; }
        public int PaintedOnly { get; private set; }

        /// <param name="scale">metres of the scene for one metre of the map</param>
        /// <param name="gridStep">metres between two heights of the terrain</param>
        /// <param name="materials">by surface, null for those not in use; the last one for markings</param>
        public KRoadMesh(KWorld world, float size, float scale, float gridStep, Material[] materials, string folder)
        {
            _size = size;
            _scale = scale;
            _step = Mathf.Clamp(gridStep * 0.5f, MinStep, MaxStep);
            _materials = materials;
            _folder = folder;
            var order = new List<KLine>();
            foreach (var road in world.roads ?? new KLine[0]) if (road.width_m > 0f) order.Add(road);
            order.Sort((a, b) => b.width_m.CompareTo(a.width_m));
            var levels = new Dictionary<long, int>();
            long left = MaxVertices;
            foreach (var road in order)
            {
                var runs = SoundRuns(road);
                if (runs.Count == 0) continue;
                var ribbon = Measure(road, runs, TakeLevel(runs, levels));
                long cost = CostOf(ribbon);
                if (cost > left) { PaintedOnly++; continue; }
                left -= cost;
                Laid++;
                _ribbons.Add(ribbon);
                foreach (var join in road.joins ?? new KPt[0]) _joins.Add(new Join { at = Place(join), reach = ribbon.half });
            }
        }

        private Vector2 Place(KPt point) { return new Vector2(point.x_m, _size - point.z_m); }

        private List<Vector2[]> SoundRuns(KLine road)
        {
            var runs = new List<Vector2[]>();
            foreach (var points in KRoadPaint.RunsOf(road))
            {
                var line = new List<Vector2>();
                foreach (var point in points)
                {
                    var place = Place(point);
                    if (float.IsNaN(place.x + place.y) || float.IsInfinity(place.x + place.y)) continue;
                    if (line.Count == 0 || (place - line[line.Count - 1]).magnitude >= 0.01f) line.Add(place);
                }
                if (line.Count > 1) runs.Add(line.ToArray());
            }
            return runs;
        }

        /// <summary>One more than the highest road that was laid before and passes here.</summary>
        private int TakeLevel(List<Vector2[]> runs, Dictionary<long, int> levels)
        {
            var cells = new HashSet<long>();
            float cell = LevelCell * _scale;
            foreach (var run in runs)
                for (int k = 1; k < run.Length; k++)
                {
                    int count = Mathf.Max(1, Mathf.CeilToInt((run[k] - run[k - 1]).magnitude / (cell * 0.5f)));
                    for (int n = 0; n <= count; n++)
                    {
                        var at = Vector2.Lerp(run[k - 1], run[k], (float)n / count);
                        cells.Add((long)Mathf.FloorToInt(at.y / cell) << 32 ^ (uint)Mathf.FloorToInt(at.x / cell));
                    }
                }
            int level = 0, before;
            foreach (long key in cells) if (levels.TryGetValue(key, out before)) level = Math.Max(level, before + 1);
            level = Math.Min(level, MaxLevel);
            foreach (long key in cells) if (!levels.TryGetValue(key, out before) || before < level) levels[key] = level;
            return level;
        }

        // ---------- the cross section ----------

        private Ribbon Measure(KLine road, List<Vector2[]> runs, int level)
        {
            int surface = KRoadLook.SurfaceOf(road);
            float half = road.width_m / 2f, raise = level * LevelStep * _scale;
            float lift = (Lift + (string.IsNullOrEmpty(road.surface) ? 0f : SurfaceLift)) * _scale + raise;
            float inner = Math.Max(half - EdgeIn * _scale, half * 0.5f), crown = Math.Min(MostCrown * _scale, half * 0.02f);
            Func<float, float> surfaceAt = aside => lift + crown * (1f - Mathf.Clamp01(Mathf.Abs(aside) / inner));
            var bands = new List<Band>();
            if (road.shoulder_m > 0f)
            {
                // only the sides: what lies below the road would never be seen
                float outer = half + road.shoulder_m, height = ShoulderLift * _scale + raise, from = Math.Max(0f, half - 0.3f * _scale);
                var aside = Across(from, Math.Max(from + 0.01f, outer - EdgeIn * _scale));
                aside.Add(outer + EdgeOut * _scale);
                var right = aside.ToArray();
                var up = Array.ConvertAll(right, v => height);
                up[up.Length - 1] = -EdgeDepth * _scale;
                bands.Add(new Band { aside = right, up = up, part = KRoadLook.Earth, tile = TileOf(KRoadLook.Earth) });
                bands.Add(new Band { aside = Array.ConvertAll(right, v => -v), up = up, part = KRoadLook.Earth, tile = TileOf(KRoadLook.Earth) });
            }
            var main = Across(-inner, inner);
            var mainUp = main.ConvertAll(v => surfaceAt(v));
            main.Insert(0, -half - EdgeOut * _scale); mainUp.Insert(0, -EdgeDepth * _scale);
            main.Add(half + EdgeOut * _scale); mainUp.Add(-EdgeDepth * _scale);
            bands.Add(new Band { aside = main.ToArray(), up = mainUp.ToArray(), part = surface, tile = TileOf(surface) });
            int lanes = road.marked ? Mathf.Clamp(road.lanes, 1, 8) : 1;
            for (int k = 1; k < lanes; k++)
            {
                float middle = road.width_m * ((float)k / lanes - 0.5f), side = MarkingWidth * _scale / 2f;
                var aside = new[] { middle - side, middle + side };
                bands.Add(new Band { aside = aside, up = Array.ConvertAll(aside, v => surfaceAt(v) + MarkingLift * _scale), part = KRoadLook.Count, tile = 1f, isMarking = true });
            }
            return new Ribbon { runs = runs, bands = bands.ToArray(), half = half, reach = half + Math.Max(0f, road.shoulder_m) + EdgeOut * _scale };
        }

        private float TileOf(int surface) { return KRoadLook.LayerOf(surface).tile * _scale; }

        /// <summary>Places between two ones, no farther apart than the ground below needs; with the middle of a road among them.</summary>
        private List<float> Across(float from, float to)
        {
            int count = Mathf.Max(1, Mathf.CeilToInt((to - from) / _step));
            if (from < 0f && count % 2 == 1) count++;
            var places = new List<float>();
            for (int k = 0; k <= count; k++) places.Add(Mathf.Lerp(from, to, (float)k / count));
            return places;
        }

        private int StepsOf(Vector2 from, Vector2 to) { return Mathf.Max(1, Mathf.CeilToInt((to - from).magnitude / _step)); }

        private long CostOf(Ribbon ribbon)
        {
            long rows = 0, across = 0;
            foreach (var run in ribbon.runs) for (int k = 1; k < run.Length; k++) rows += StepsOf(run[k - 1], run[k]) + 1;
            foreach (var band in ribbon.bands) across += band.aside.Length;
            return rows * across;
        }

        // ---------- a tile ----------

        /// <summary>Lays the roads of one tile as a child of its terrain. One walks on the terrain: the ribbons have no collider.</summary>
        /// <returns>null: no road passes here</returns>
        public Mesh AddTo(Transform terrain, TerrainData ground, int tx, int tz)
        {
            var sketch = new Sketch(_materials.Length) { ground = ground, side = ground.size.x, corner = new Vector2(tx, tz) * ground.size.x };
            var near = _joins.FindAll(join => IsBeside(sketch, join.at, join.at, join.reach));
            foreach (var ribbon in _ribbons)
                foreach (var run in ribbon.runs)
                    for (int k = 1; k < run.Length; k++)
                        if (IsBeside(sketch, run[k - 1], run[k], ribbon.reach)) LayStretch(sketch, ribbon, run, k, near);
            if (sketch.vertices.Count == 0) return null;
            var mesh = new Mesh { name = "Roads_" + tx + "_" + tz };
            if (sketch.vertices.Count > 65000) mesh.indexFormat = IndexFormat.UInt32;
            mesh.SetVertices(sketch.vertices);
            mesh.SetNormals(sketch.normals);
            mesh.SetUVs(0, sketch.uv);
            var materials = new List<Material>();
            var used = new List<List<int>>();
            for (int k = 0; k < sketch.parts.Length; k++)
                if (sketch.parts[k].Count > 0) { used.Add(sketch.parts[k]); materials.Add(_materials[k]); }
            mesh.subMeshCount = used.Count;
            for (int k = 0; k < used.Count; k++) mesh.SetTriangles(used[k], k);
            mesh.RecalculateBounds();
            AssetDatabase.CreateAsset(mesh, _folder + "/" + mesh.name + ".asset");
            var holder = new GameObject("Дороги");
            holder.transform.SetParent(terrain, false);
            holder.AddComponent<MeshFilter>().sharedMesh = mesh;
            var renderer = holder.AddComponent<MeshRenderer>();
            renderer.sharedMaterials = materials.ToArray();
            renderer.shadowCastingMode = ShadowCastingMode.Off;
            return mesh;
        }

        private static bool IsBeside(Sketch sketch, Vector2 a, Vector2 b, float reach)
        {
            a -= sketch.corner;
            b -= sketch.corner;
            return Math.Max(a.x, b.x) + reach >= 0f && Math.Max(a.y, b.y) + reach >= 0f
                && Math.Min(a.x, b.x) - reach <= sketch.side && Math.Min(a.y, b.y) - reach <= sketch.side;
        }

        private static Vector2 WayOf(Vector2[] run, int k) { return (run[k] - run[k - 1]).normalized; }

        /// <summary>At a bend both directions share the cross section.</summary>
        private static Vector2 MeanWay(Vector2[] run, int k, int other)
        {
            if (other < 1 || other >= run.Length) return WayOf(run, k);
            var sum = WayOf(run, k) + WayOf(run, other);
            return sum.sqrMagnitude > 1e-4f ? sum.normalized : WayOf(run, k);
        }

        private void LayStretch(Sketch sketch, Ribbon ribbon, Vector2[] run, int k, List<Join> joins)
        {
            Vector2 from = run[k - 1] - sketch.corner, to = run[k] - sketch.corner, way = WayOf(run, k);
            int count = StepsOf(run[k - 1], run[k]);
            var rows = new Row[count + 1];
            for (int n = 0; n <= count; n++)
            {
                var here = n == 0 ? MeanWay(run, k, k - 1) : n == count ? MeanWay(run, k, k + 1) : way;
                rows[n] = new Row { at = Vector2.Lerp(from, to, (float)n / count), across = new Vector2(here.y, -here.x) };
            }
            foreach (var band in ribbon.bands) LayBand(sketch, band, rows, joins);
        }

        private void LayBand(Sketch sketch, Band band, Row[] rows, List<Join> joins)
        {
            int wide = band.aside.Length;
            int[] before = null;
            for (int n = 0; n < rows.Length; n++)
            {
                if (band.isMarking && IsAtJoin(rows[n].at + sketch.corner, joins)) { before = null; continue; }
                var row = new int[wide];
                for (int j = 0; j < wide; j++) row[j] = -1;
                if (before != null)
                    for (int j = 1; j < wide; j++)
                        LayQuad(sketch, band, rows[n - 1], rows[n], j, before, row);
                before = row;
            }
        }

        private static bool IsAtJoin(Vector2 at, List<Join> joins)
        {
            foreach (var join in joins) if ((join.at - at).sqrMagnitude < join.reach * join.reach) return true;
            return false;
        }

        /// <summary>x and y of a place in the tile, z: metres over its ground.</summary>
        private static Vector3 CornerOf(Band band, Row row, int j)
        {
            var place = row.at + row.across * band.aside[j];
            return new Vector3(place.x, place.y, band.up[j]);
        }

        private void LayQuad(Sketch sketch, Band band, Row last, Row next, int j, int[] before, int[] row)
        {
            Vector3 a = CornerOf(band, last, j - 1), b = CornerOf(band, last, j), c = CornerOf(band, next, j), d = CornerOf(band, next, j - 1);
            float side = sketch.side;
            if (IsInside(a, side) && IsInside(b, side) && IsInside(c, side) && IsInside(d, side))
            {
                int ia = Known(sketch, band, a, before, j - 1), ib = Known(sketch, band, b, before, j), ic = Known(sketch, band, c, row, j), id = Known(sketch, band, d, row, j - 1);
                AddTriangle(sketch, band.part, ia, ib, ic);
                AddTriangle(sketch, band.part, ia, ic, id);
                return;
            }
            LayClipped(sketch, band, a, b, c);
            LayClipped(sketch, band, a, c, d);
        }

        private static bool IsInside(Vector3 p, float side) { return p.x >= 0f && p.y >= 0f && p.x <= side && p.y <= side; }

        /// <summary>The corner of a row; neighbours in the strip share it.</summary>
        private static int Known(Sketch sketch, Band band, Vector3 corner, int[] row, int j)
        {
            if (row[j] < 0) row[j] = AddVertex(sketch, band, corner);
            return row[j];
        }

        /// <summary>The height comes from the terrain of this very tile, by the triangles that Unity draws.</summary>
        private static int AddVertex(Sketch sketch, Band band, Vector3 corner)
        {
            float u = Mathf.Clamp01(corner.x / sketch.side), v = Mathf.Clamp01(corner.y / sketch.side);
            sketch.vertices.Add(new Vector3(corner.x, sketch.ground.GetInterpolatedHeight(u, v) + corner.z, corner.y));
            sketch.normals.Add(sketch.ground.GetInterpolatedNormal(u, v));
            // counted from the tile, or the numbers would be too large to be exact; whole pictures are left out
            sketch.uv.Add(new Vector2(Mathf.Repeat(sketch.corner.x, band.tile) + corner.x, Mathf.Repeat(sketch.corner.y, band.tile) + corner.y) / band.tile);
            return sketch.vertices.Count - 1;
        }

        private static void AddTriangle(Sketch sketch, int part, int a, int b, int c)
        {
            Vector3 p = sketch.vertices[a], q = sketch.vertices[b] - p, r = sketch.vertices[c] - p;
            float up = q.z * r.x - q.x * r.z; // of the cross product: the side that is drawn has to look up
            if (Mathf.Abs(up) < 1e-7f) return;
            sketch.parts[part].Add(a);
            sketch.parts[part].Add(up > 0f ? b : c);
            sketch.parts[part].Add(up > 0f ? c : b);
        }

        /// <summary>Cuts a triangle by the four sides of the tile and lays what is left.</summary>
        private void LayClipped(Sketch sketch, Band band, Vector3 a, Vector3 b, Vector3 c)
        {
            float side = sketch.side;
            if (Math.Max(a.x, Math.Max(b.x, c.x)) <= 0f || Math.Max(a.y, Math.Max(b.y, c.y)) <= 0f) return;
            if (Math.Min(a.x, Math.Min(b.x, c.x)) >= side || Math.Min(a.y, Math.Min(b.y, c.y)) >= side) return;
            _clipped.Clear();
            _clipped.Add(a); _clipped.Add(b); _clipped.Add(c);
            for (int edge = 0; edge < 4 && _clipped.Count > 2; edge++)
            {
                _next.Clear();
                for (int k = 0; k < _clipped.Count; k++)
                {
                    Vector3 p = _clipped[k], q = _clipped[(k + 1) % _clipped.Count];
                    float inP = Depth(p, edge, side), inQ = Depth(q, edge, side);
                    if (inP >= 0f) _next.Add(p);
                    if (inP >= 0f != inQ >= 0f) _next.Add(Vector3.Lerp(p, q, inP / (inP - inQ)));
                }
                _clipped.Clear();
                _clipped.AddRange(_next);
            }
            if (_clipped.Count < 3) return;
            int first = AddVertex(sketch, band, _clipped[0]);
            for (int k = 1; k < _clipped.Count; k++) AddVertex(sketch, band, _clipped[k]);
            for (int k = 2; k < _clipped.Count; k++) AddTriangle(sketch, band.part, first, first + k - 1, first + k);
        }

        /// <summary>How far a place is inside one side of the tile; below zero it is beyond it.</summary>
        private static float Depth(Vector3 p, int edge, float side)
        {
            switch (edge)
            {
                case 0: return p.x;
                case 1: return side - p.x;
                case 2: return p.y;
                default: return side - p.y;
            }
        }
    }
}
