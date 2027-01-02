// Картограф → Unity: which parts of the roads are painted on the ground. Nothing is painted below a bridge or over a tunnel.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Kartograf.UnityImport
{
    public static class KRoadPaint
    {
        private const int MaxSteps = 100000; // along one stretch of a line

        /// <param name="mask">roads_mask.png; null when the archive has none</param>
        public static List<KLine> Lines(KWorld world, Mask mask)
        {
            var lines = new List<KLine>();
            if (world.roads == null) return lines;
            bool isNew = KObjectsBuilder.HasData(world);
            foreach (var road in world.roads)
            {
                if (road.has_spans) AddRuns(road, lines);
                else if (isNew || mask == null) lines.Add(road);
                else AddPainted(road, mask, world.world.width_m, lines);
            }
            return lines;
        }

        private static void AddRuns(KLine road, List<KLine> lines)
        {
            foreach (var points in RunsOf(road)) lines.Add(new KLine { width_m = road.width_m, points = points });
        }

        /// <summary>The parts of a road that lie on the ground, for an archive that tells of its spans.</summary>
        public static List<KPt[]> RunsOf(KLine road)
        {
            var runs = new List<KPt[]>();
            if (!road.has_spans) { if (road.points != null && road.points.Length > 1) runs.Add(road.points); return runs; }
            if (road.ground_runs == null) return runs;
            foreach (var run in road.ground_runs)
                if (run.points != null && run.points.Length > 1) runs.Add(run.points);
            return runs;
        }

        /// <summary>An archive older than ground_runs: its lines are whole, but its mask is empty where a road leaves the ground.
        /// A gap shorter than about three pixels of the mask cannot be told from the edge of the road.</summary>
        private static void AddPainted(KLine road, Mask mask, float size, List<KLine> lines)
        {
            if (road.points == null || road.points.Length < 2 || !(size > 0f)) { lines.Add(road); return; }
            float step = size / mask.width / 2f;
            var run = new List<KPt>();
            KPt last = null;
            Action close = () =>
            {
                if (run.Count > 0 && run[run.Count - 1] != last) run.Add(last);
                if (run.Count > 1) lines.Add(new KLine { width_m = road.width_m, points = run.ToArray() });
                run.Clear();
            };
            for (int k = 1; k < road.points.Length; k++)
            {
                KPt a = road.points[k - 1], b = road.points[k];
                float dx = b.x_m - a.x_m, dz = b.z_m - a.z_m;
                int steps = Mathf.Max(1, (int)Math.Min(MaxSteps, Math.Ceiling(Math.Sqrt((double)dx * dx + (double)dz * dz) / step)));
                for (int n = k == 1 ? 0 : 1; n <= steps; n++)
                {
                    float t = (float)n / steps;
                    var here = new KPt { x_m = a.x_m + dx * t, z_m = a.z_m + dz * t };
                    if (!IsPainted(mask, here, size)) { close(); continue; }
                    // the line keeps its own corners and the ends of the painted part
                    if (run.Count == 0 || n == steps) run.Add(here);
                    last = here;
                }
            }
            close();
        }

        private static bool IsPainted(Mask mask, KPt p, float size)
        {
            float fx = p.x_m / size * mask.width, fy = p.z_m / size * mask.height;
            if (!(fx >= 0f && fy >= 0f && fx < mask.width && fy < mask.height)) return true; // outside the map the mask says nothing
            int x = (int)fx, y = (int)fy;
            for (int j = Math.Max(0, y - 1); j <= Math.Min(mask.height - 1, y + 1); j++)
                for (int i = Math.Max(0, x - 1); i <= Math.Min(mask.width - 1, x + 1); i++)
                    if (mask.data[(j * mask.width + i) * mask.channels] > 0) return true;
            return false;
        }
    }
}
