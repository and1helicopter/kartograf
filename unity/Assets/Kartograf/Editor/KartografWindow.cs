// Картограф → Unity: the import window (Tools → Картограф → Импорт террейна).
using System;
using System.IO;
using UnityEditor;
using UnityEngine;

namespace Kartograf.UnityImport
{
    public sealed class KartografWindow : EditorWindow
    {
        const string PrefPath = "Kartograf.LastExport";
        string path = "", error, result;
        KExport info; int[] tileChoices; string[] tileLabels; int tileIdx, alphaIdx;
        static readonly int[] AlphaChoices = { 0, 512, 1024, 2048 }; static readonly string[] AlphaLabels = { "Авто (как высоты, до 1024)", "512 — быстрее", "1024", "2048 — чётче, тяжелее" };
        readonly KImportOptions opt = new KImportOptions();
        Vector2 scroll;

        [MenuItem("Tools/Картограф/Импорт террейна…", false, 10)]
        public static void Open()
        {
            var w = GetWindow<KartografWindow>(false, "Картограф", true);
            w.minSize = new Vector2(380, 460);
            w.path = EditorPrefs.GetString(PrefPath, "");
            w.Inspect();
        }

        [MenuItem("Tools/Картограф/Папка с ассетами", false, 30)]
        static void Reveal() { KAssets.EnsureFolder(KAssets.Root); EditorGUIUtility.PingObject(AssetDatabase.LoadAssetAtPath<UnityEngine.Object>(KAssets.Root)); }

        void Inspect()
        {
            info = null; error = null; result = null;
            if (string.IsNullOrEmpty(path)) return;
            try
            {
                info = KExport.Open(path);
                int M = info.world.heightmap.resolution; var tl = info.Tiles;
                if (tl != null) { tileChoices = new int[0]; tileLabels = new[] { "Из экспорта: " + tl.count + "×" + tl.count + " по " + tl.resolution + "²" }; tileIdx = 0; opt.grass = info.MetresPerPixel <= 8f; return; }
                tileChoices = KExport.TileChoices(M); tileLabels = new string[tileChoices.Length + 1]; tileLabels[0] = "Авто (" + info.AutoTiles() + "×" + info.AutoTiles() + ")";
                for (int i = 0; i < tileChoices.Length; i++)
                {
                    int t = tileChoices[i];
                    tileLabels[i + 1] = t + "×" + t + " — по " + Km(info.world.world.width_m / t) + ", " + ((M - 1) / t + 1) + "²";
                }
                tileIdx = 0;
                opt.grass = info.MetresPerPixel <= 8f;
            }
            catch (Exception e) { error = e.Message; info = null; }
        }

        static string Km(float m) { return m >= 1000 ? (m / 1000f).ToString(m >= 10000 ? "0" : "0.#") + " км" : Mathf.RoundToInt(m) + " м"; }

        void OnGUI()
        {
            scroll = EditorGUILayout.BeginScrollView(scroll);
            EditorGUILayout.Space(4);
            EditorGUILayout.LabelField("Картограф → Unity", EditorStyles.boldLabel);
            EditorGUILayout.HelpBox("Выберите ZIP, который Картограф сохранил кнопкой «Экспорт» с галочкой «Для движка (Unity, Godot)», или распакованную папку. Импорт соберёт сцену: террейн, слои земли по биомам, деревья, траву, воду и метки.", MessageType.None);
            using (new EditorGUILayout.HorizontalScope())
            {
                EditorGUI.BeginChangeCheck();
                path = EditorGUILayout.TextField(path);
                if (EditorGUI.EndChangeCheck()) Inspect();
                if (GUILayout.Button("ZIP…", GUILayout.Width(52)))
                {
                    var p = EditorUtility.OpenFilePanel("Экспорт Картографа", DirOf(path), "zip");
                    if (!string.IsNullOrEmpty(p)) { path = p; Inspect(); }
                }
                if (GUILayout.Button("Папка…", GUILayout.Width(62)))
                {
                    var p = EditorUtility.OpenFolderPanel("Распакованный экспорт Картографа", DirOf(path), "");
                    if (!string.IsNullOrEmpty(p)) { path = p; Inspect(); }
                }
            }
            if (error != null) EditorGUILayout.HelpBox(error, MessageType.Error);

            if (info != null)
            {
                var w = info.world; var hm = w.heightmap;
                EditorGUILayout.Space(6);
                EditorGUILayout.LabelField(w.name, EditorStyles.boldLabel);
                EditorGUILayout.LabelField("Размер", Km(w.world.width_m) + " × " + Km(w.world.depth_m > 0 ? w.world.depth_m : w.world.width_m));
                EditorGUILayout.LabelField("Высоты", Mathf.RoundToInt(hm.min_height_m) + " … " + Mathf.RoundToInt(hm.max_height_m) + " м");
                var tl = info.Tiles;
                EditorGUILayout.LabelField("Карта высот", tl != null ? tl.grid + " × " + tl.grid + " в " + tl.count * tl.count + " тайлах, " + info.MetresPerPixel.ToString("0.##") + " м на точку" : hm.resolution + " × " + hm.resolution + ", " + info.MetresPerPixel.ToString("0.##") + " м на точку");
                EditorGUILayout.LabelField("Объекты", "мест " + Len(w.pois) + " · рек " + Len(w.rivers) + " · дорог " + Len(w.roads) + (Len(w.towns) > 0 ? " · городов " + Len(w.towns) : ""));
                EditorGUILayout.LabelField("Стиль", w.style != null && !string.IsNullOrEmpty(w.style.name) ? w.style.name + (w.style.id == "realism" ? "" : " — текстуры, деревья, постройки, вода, небо и свет по стилю") : "реализм (в экспорте нет стиля)");

                EditorGUILayout.Space(8);
                EditorGUILayout.LabelField("Что строить", EditorStyles.boldLabel);
                using (new EditorGUI.DisabledScope(tl != null)) tileIdx = EditorGUILayout.Popup("Тайлы", tileIdx, tileLabels);
                opt.tiles = tileIdx == 0 || tileChoices.Length == 0 ? 0 : tileChoices[tileIdx - 1];
                opt.trees = EditorGUILayout.Toggle("Деревья по биомам", opt.trees);
                using (new EditorGUI.DisabledScope(!opt.trees))
                {
                    opt.treeDensity = EditorGUILayout.Slider("   Густота", opt.treeDensity, 0.1f, 2f);
                    opt.maxTrees = EditorGUILayout.IntSlider("   Не больше", opt.maxTrees, 5000, 500000);
                }
                bool grassAllowed = info.MetresPerPixel <= 8f && KAssets.Pipeline() != Pipe.HDRP;
                using (new EditorGUI.DisabledScope(!grassAllowed)) opt.grass = EditorGUILayout.Toggle(grassAllowed ? "Трава" : "Трава (для регионов, не HDRP)", opt.grass && grassAllowed);
                opt.sea = EditorGUILayout.Toggle("Море", opt.sea);
                opt.rivers = EditorGUILayout.Toggle("Вода в реках", opt.rivers);
                opt.markers = EditorGUILayout.Toggle("Метки мест", opt.markers);
                if (Len(w.towns) > 0) opt.towns = EditorGUILayout.Toggle("Здания городов", opt.towns);
                opt.newScene = EditorGUILayout.Toggle("В новую сцену", opt.newScene);
                alphaIdx = EditorGUILayout.Popup("Текстуры земли на тайл", alphaIdx, AlphaLabels); opt.alphaRes = AlphaChoices[alphaIdx];
                int tcount = tl != null ? tl.count : (opt.tiles > 0 ? opt.tiles : info.AutoTiles());
                using (new EditorGUI.DisabledScope(tcount < 2)) opt.stream = EditorGUILayout.Toggle(tcount < 2 ? "Стриминг (нужно 2×2 тайла и больше)" : "Стриминг тайлов", opt.stream);
                opt.walker = EditorGUILayout.Toggle("Игрок для прогулки", opt.walker);
                if (opt.stream && tcount >= 2)
                    EditorGUILayout.HelpBox("Каждый тайл ляжет в свою сцену (" + tcount * tcount + " сцен), в главной сцене останется лёгкий дальний план всей карты и загрузчик: в игре подгружаются только тайлы вокруг игрока, дальние выгружаются. Так можно пройти карту из края в край, не держа её в памяти целиком. Сцены сами добавятся в Build Settings.", MessageType.Info);
                EditorGUILayout.HelpBox("Конвейер рендера: " + KAssets.Pipeline() + ". Ассеты лягут в " + KAssets.Root + "/" + KartografImporter.Slug(w.name ?? "karta") + "; повторный импорт того же экспорта их обновит.", MessageType.None);

                EditorGUILayout.Space(6);
                if (GUILayout.Button("Импортировать", GUILayout.Height(34)))
                {
                    EditorPrefs.SetString(PrefPath, path);
                    try { result = KartografImporter.Import(path, opt); error = null; }
                    catch (Exception e) { error = "Импорт не удался: " + e.Message; Debug.LogException(e); }
                    GUIUtility.ExitGUI();
                }
            }
            if (result != null) EditorGUILayout.HelpBox(result, MessageType.Info);
            EditorGUILayout.EndScrollView();
        }

        static int Len(Array a) { return a == null ? 0 : a.Length; }
        static string DirOf(string p) { try { return string.IsNullOrEmpty(p) ? "" : (Directory.Exists(p) ? p : Path.GetDirectoryName(p)); } catch (Exception) { return ""; } }
    }
}
