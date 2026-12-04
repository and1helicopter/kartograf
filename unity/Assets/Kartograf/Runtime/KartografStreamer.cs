// Картограф → Unity: streams a large map tile by tile. Every terrain tile lives in its own scene; the tiles around the
// player are loaded additively, far ones are unloaded, and a light low-detail stand-in of each tile stays in the main
// scene so the horizon is never empty. Walk from one edge of the map to the other with only a few tiles in memory.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Kartograf.Runtime
{
    [DisallowMultipleComponent]
    public sealed class KartografStreamer : MonoBehaviour
    {
        [Tooltip("Кого отслеживать. Пусто — главная камера. · What to follow. Empty means the main camera.")] public Transform player;
        [Tooltip("Тайлов по стороне · Tiles per side")] public int tiles = 1;
        [Tooltip("Сторона тайла, м · Tile side, m")] public float tileSize = 1000f;
        [Tooltip("Где угол тайла 0,0 (юго-запад) в мире · Where the corner of tile 0,0 (south-west) is in the world")] public Vector3 origin;
        [Tooltip("Сцены тайлов, индекс = z * тайлов + x (z растёт на север) · Tile scenes, index = z * tiles + x (z grows to the north)")] public string[] scenes = new string[0];
        [Tooltip("Дальний план: лёгкая сетка на месте каждого тайла, пока он не загружен · Far view: a light mesh in place of every tile until it is loaded")] public GameObject[] proxies = new GameObject[0];
        [Tooltip("Тайлы ближе этого расстояния загружаются, м · Tiles nearer than this are loaded, m")] public float loadRadius = 3000f;
        [Tooltip("Тайлы дальше этого расстояния выгружаются, м (больше радиуса загрузки, чтобы на границе не мигало) · Tiles farther than this are unloaded, m (more than the load radius, so the border does not flicker)")] public float unloadRadius = 4200f;
        [Tooltip("Сколько тайлов грузить одновременно · How many tiles to load at once")] [Range(1, 8)] public int maxConcurrentLoads = 2;

        enum St : byte { Out, Loading, In, Unloading }
        St[] st; int busy; float next;
        readonly List<int> order = new List<int>();

        public int LoadedCount { get { int n = 0; if (st != null) foreach (var s in st) if (s == St.In) n++; return n; } }

        void Awake() { st = new St[scenes.Length]; }

        void Update()
        {
            if (Time.unscaledTime < next) return;
            next = Time.unscaledTime + 0.2f;
            Tick();
        }

        /// <summary>True when the tile under this point is loaded (its terrain and collider are there).</summary>
        public bool IsReadyAt(Vector3 p)
        {
            int i = TileAt(p); return i >= 0 && st != null && st[i] == St.In;
        }

        public int TileAt(Vector3 p)
        {
            int tx = Mathf.FloorToInt((p.x - origin.x) / tileSize), tz = Mathf.FloorToInt((p.z - origin.z) / tileSize);
            if (tx < 0 || tz < 0 || tx >= tiles || tz >= tiles) return -1;
            return tz * tiles + tx;
        }

        float DistToTile(Vector3 p, int i)
        {
            int tx = i % tiles, tz = i / tiles;
            float x0 = origin.x + tx * tileSize, z0 = origin.z + tz * tileSize;
            float dx = Mathf.Max(0f, Mathf.Max(x0 - p.x, p.x - (x0 + tileSize))), dz = Mathf.Max(0f, Mathf.Max(z0 - p.z, p.z - (z0 + tileSize)));
            return Mathf.Sqrt(dx * dx + dz * dz);
        }

        void Tick()
        {
            var t = player != null ? player : (Camera.main != null ? Camera.main.transform : null);
            if (t == null || scenes.Length == 0) return;
            if (st == null || st.Length != scenes.Length) st = new St[scenes.Length];
            Vector3 p = t.position;
            order.Clear(); for (int i = 0; i < scenes.Length; i++) order.Add(i);
            order.Sort((a, b) => DistToTile(p, a).CompareTo(DistToTile(p, b))); // nearest first
            foreach (int i in order)
            {
                float d = DistToTile(p, i);
                if (d <= loadRadius && st[i] == St.Out && busy < maxConcurrentLoads) Load(i);
                else if (d > unloadRadius && st[i] == St.In) Unload(i);
            }
        }

        void Load(int i)
        {
            if (string.IsNullOrEmpty(scenes[i])) return;
            var op = SceneManager.LoadSceneAsync(scenes[i], LoadSceneMode.Additive);
            if (op == null) { Debug.LogWarning("[Картограф] Сцена тайла не в списке сборки: " + scenes[i]); scenes[i] = null; return; }
            st[i] = St.Loading; busy++;
            op.completed += _ =>
            {
                busy--;
                if (st[i] != St.Loading) return;
                st[i] = St.In;
                if (i < proxies.Length && proxies[i] != null) proxies[i].SetActive(false);
                Terrain.SetConnectivityDirty(); // seams: neighbours in the same group connect on their own
            };
        }

        void Unload(int i)
        {
            st[i] = St.Unloading;
            if (i < proxies.Length && proxies[i] != null) proxies[i].SetActive(true);
            var op = SceneManager.UnloadSceneAsync(scenes[i]);
            if (op == null) { st[i] = St.Out; return; }
            op.completed += _ => { st[i] = St.Out; Terrain.SetConnectivityDirty(); };
        }

        void OnDrawGizmosSelected()
        {
            var t = player != null ? player : (Camera.main != null ? Camera.main.transform : null); if (t == null) return;
            Gizmos.color = new Color(0.2f, 0.8f, 0.4f, 0.6f); Gizmos.DrawWireSphere(t.position, loadRadius);
            Gizmos.color = new Color(0.9f, 0.5f, 0.2f, 0.4f); Gizmos.DrawWireSphere(t.position, unloadRadius);
        }
    }
}
