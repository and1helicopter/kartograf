// Картограф → Unity: the strips of roads and town streets that plants keep off. They come from the lines, not from the mask,
// whose pixels may be wider than a road.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Kartograf.UnityImport
{
    public enum KPlantKind { Tree, Bush, Grass }

    /// <summary>Stretches of lines sorted into squares of the map, so that a plant is compared only with what is near it.</summary>
    public sealed class KRoadStrips
    {
        // metres from the edge, as in the editor: TREE_ROOM, and 0.4 of it for bushes
        private static readonly float[] RoadRoom = { 3.5f, 1.4f, 0f }, StreetRoom = { 2.5f, 1f, 0f };
        private const int MaxSide = 1024; // squares along the map

        private struct Stretch { public Vector2 from, way; public float half, shoulder; public bool isStreet; }

        private readonly float _size, _cell;
        private readonly int _side;
        private readonly Dictionary<int, List<Stretch>> _cells = new Dictionary<int, List<Stretch>>();

        public KRoadStrips(KWorld world, IEnumerable<KLine> streets, float size)
        {
            _size = size;
            _cell = Math.Max(16f, size / MaxSide);
            _side = Mathf.Clamp(Mathf.CeilToInt(size / _cell), 1, MaxSide);
            foreach (var road in world.roads ?? new KLine[0])
                foreach (var points in KRoadPaint.RunsOf(road)) Add(points, road.width_m / 2f, Math.Max(0f, road.shoulder_m), false);
            foreach (var street in streets) Add(street.points, street.width_m / 2f, 0f, true);
        }

        private int CellOf(float metres) { return Mathf.Clamp(Mathf.FloorToInt(metres / _cell), 0, _side - 1); }

        private void Add(KPt[] points, float half, float shoulder, bool isStreet)
        {
            float reach = half + Math.Max(shoulder, RoadRoom[0]);
            for (int k = 1; k < points.Length; k++)
            {
                Vector2 a = new Vector2(points[k - 1].x_m, _size - points[k - 1].z_m), b = new Vector2(points[k].x_m, _size - points[k].z_m);
                var stretch = new Stretch { from = a, way = b - a, half = half, shoulder = shoulder, isStreet = isStreet };
                Vector2 low = Vector2.Min(a, b), high = Vector2.Max(a, b);
                for (int z = CellOf(low.y - reach); z <= CellOf(high.y + reach); z++)
                    for (int x = CellOf(low.x - reach); x <= CellOf(high.x + reach); x++)
                    {
                        // a long slanting stretch passes only some of the squares around it
                        var middle = new Vector2((x + 0.5f) * _cell, (z + 0.5f) * _cell);
                        if (Away(stretch, middle) > reach + _cell * 0.75f && x > 0 && z > 0 && x < _side - 1 && z < _side - 1) continue;
                        List<Stretch> here;
                        if (!_cells.TryGetValue(z * _side + x, out here)) _cells[z * _side + x] = here = new List<Stretch>();
                        here.Add(stretch);
                    }
            }
        }

        private static float Away(Stretch stretch, Vector2 place)
        {
            float length = stretch.way.sqrMagnitude, share = length > 1e-9f ? Mathf.Clamp01(Vector2.Dot(place - stretch.from, stretch.way) / length) : 0f;
            return (stretch.from + stretch.way * share - place).magnitude;
        }

        /// <summary>Whether a plant would stand, in Unity metres, on a road, on its shoulder or too close to it.</summary>
        public bool Covers(float x, float z, KPlantKind kind)
        {
            List<Stretch> near;
            if (_cells.Count == 0 || !_cells.TryGetValue(CellOf(z) * _side + CellOf(x), out near)) return false;
            var place = new Vector2(x, z);
            foreach (var stretch in near)
            {
                float room = (stretch.isStreet ? StreetRoom : RoadRoom)[(int)kind];
                if (Away(stretch, place) < stretch.half + Math.Max(stretch.shoulder, room)) return true;
            }
            return false;
        }
    }
}
