// Картограф → Unity: the ground under placed objects and road bridges, where no tree or bush is put.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Kartograf.UnityImport
{
    /// <summary>Outlines sorted into squares of the map, so that a tree is compared only with what is near it.</summary>
    public sealed class KFootprints
    {
        private const float Room = 2f;   // metres kept clear around an outline, as in the editor
        private const int MaxSide = 512; // squares along the map

        private readonly float _cell;
        private readonly int _side;
        private readonly Dictionary<int, List<Vector2[]>> _cells = new Dictionary<int, List<Vector2[]>>();

        /// <param name="rings">outlines in metres from the north-west corner; null for none</param>
        /// <param name="size">the side of the map in metres</param>
        public KFootprints(KRing[] rings, float size)
        {
            _cell = Math.Max(16f, size / MaxSide);
            _side = Mathf.Clamp(Mathf.CeilToInt(size / _cell), 1, MaxSide);
            if (rings == null) return;
            foreach (var ring in rings)
            {
                if (ring == null || ring.polygon == null || ring.polygon.Length < 3) continue;
                Add(Array.ConvertAll(ring.polygon, p => new Vector2(p.x_m, size - p.z_m)));
            }
        }

        private int CellOf(float metres) { return Mathf.Clamp(Mathf.FloorToInt(metres / _cell), 0, _side - 1); }

        private void Add(Vector2[] outline)
        {
            Vector2 low = outline[0], high = outline[0];
            foreach (var p in outline) { low = Vector2.Min(low, p); high = Vector2.Max(high, p); }
            for (int z = CellOf(low.y - Room); z <= CellOf(high.y + Room); z++)
                for (int x = CellOf(low.x - Room); x <= CellOf(high.x + Room); x++)
                {
                    List<Vector2[]> here;
                    if (!_cells.TryGetValue(z * _side + x, out here)) _cells[z * _side + x] = here = new List<Vector2[]>();
                    here.Add(outline);
                }
        }

        /// <summary>Whether a place, in Unity metres, is on an outline or too close to it.</summary>
        public bool Covers(float x, float z)
        {
            List<Vector2[]> near;
            if (_cells.Count == 0 || !_cells.TryGetValue(CellOf(z) * _side + CellOf(x), out near)) return false;
            var place = new Vector2(x, z);
            foreach (var outline in near) if (IsNear(outline, place)) return true;
            return false;
        }

        private static bool IsNear(Vector2[] outline, Vector2 p)
        {
            bool isInside = false;
            for (int k = 0, before = outline.Length - 1; k < outline.Length; before = k++)
            {
                Vector2 a = outline[before], b = outline[k], way = b - a;
                if (a.y > p.y != b.y > p.y && p.x < a.x + way.x * (p.y - a.y) / way.y) isInside = !isInside;
                float t = way.sqrMagnitude > 1e-9f ? Mathf.Clamp01(Vector2.Dot(p - a, way) / way.sqrMagnitude) : 0f;
                if ((a + way * t - p).sqrMagnitude < Room * Room) return true;
            }
            return isInside;
        }
    }
}
