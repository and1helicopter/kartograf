// Картограф → Unity: which vegetation zone lies on top at a place, by the outlines themselves. vegetation_mask.png is coarse and
// its numbers repeat after 255, which is too little for groves whose every plant is known.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Kartograf.UnityImport
{
    public sealed class KGroveMap
    {
        private const int Side = 256; // squares along the map

        private struct Outline { public Vector2[] ring; public Vector2[][] holes; public Vector2 low, high; }

        private readonly Outline[] _outlines;
        private readonly List<int>[] _cells = new List<int>[Side * Side]; // zones that may lie there, the last one first
        private readonly float _cell;

        public KGroveMap(KVegZone[] zones, float size)
        {
            _cell = Math.Max(size / Side, 1e-3f);
            _outlines = new Outline[zones.Length];
            for (int k = zones.Length - 1; k >= 0; k--)
            {
                var ring = RingOf(zones[k].polygon, size);
                if (ring.Length < 3) continue;
                Vector2 low = ring[0], high = ring[0];
                foreach (var p in ring) { low = Vector2.Min(low, p); high = Vector2.Max(high, p); }
                var holes = Array.ConvertAll(zones[k].holes ?? new KRing[0], hole => RingOf(hole.polygon, size));
                _outlines[k] = new Outline { ring = ring, holes = holes, low = low, high = high };
                for (int z = CellOf(low.y); z <= CellOf(high.y); z++)
                    for (int x = CellOf(low.x); x <= CellOf(high.x); x++)
                        (_cells[z * Side + x] ?? (_cells[z * Side + x] = new List<int>())).Add(k);
            }
        }

        private static Vector2[] RingOf(KPt[] polygon, float size) { return Array.ConvertAll(polygon ?? new KPt[0], p => new Vector2(p.x_m, size - p.z_m)); }
        private int CellOf(float metres) { return Mathf.Clamp(Mathf.FloorToInt(metres / _cell), 0, Side - 1); }

        /// <returns>the place of the zone in veg_zones, from 0; -1: there is none</returns>
        public int TopAt(float x, float z)
        {
            var here = _cells[CellOf(z) * Side + CellOf(x)];
            if (here == null) return -1;
            foreach (int k in here)
            {
                var outline = _outlines[k];
                if (x < outline.low.x || z < outline.low.y || x > outline.high.x || z > outline.high.y || !IsIn(outline.ring, x, z)) continue;
                if (!Array.Exists(outline.holes, hole => IsIn(hole, x, z))) return k;
            }
            return -1;
        }

        private static bool IsIn(Vector2[] ring, float x, float z)
        {
            bool isInside = false;
            for (int k = 0, before = ring.Length - 1; k < ring.Length; before = k++)
            {
                Vector2 a = ring[before], b = ring[k];
                if (a.y > z != b.y > z && x < a.x + (b.x - a.x) * (z - a.y) / (b.y - a.y)) isInside = !isInside;
            }
            return isInside;
        }
    }
}
