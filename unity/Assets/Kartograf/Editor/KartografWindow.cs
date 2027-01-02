// Картограф → Unity: the import window (Tools → Картограф → Импорт террейна).
// The main choices come first: quality, the world's scale, the style of the archive and what to build.
// Tiles, density, caps and the rest sit under «Дополнительно».
using System;
using System.IO;
using UnityEditor;
using UnityEngine;

namespace Kartograf.UnityImport
{
    /// <summary>Russian or English for the window and the messages about a chosen export. The system language decides
    /// the first time; the RU / EN switch in the window overrides it and is remembered.</summary>
    public static class KL
    {
        const string Pref = "Kartograf.Lang";
        static int mode = -1; // 0 — Russian, 1 — English
        public static bool En
        {
            get
            {
                if (mode < 0) { string p = EditorPrefs.GetString(Pref, ""); mode = p == "en" ? 1 : p == "ru" ? 0 : (Application.systemLanguage == SystemLanguage.Russian ? 0 : 1); }
                return mode == 1;
            }
            set { mode = value ? 1 : 0; EditorPrefs.SetString(Pref, value ? "en" : "ru"); }
        }
        public static string T(string ru, string en) { return En ? en : ru; }
        /// <summary>A label with the hint shown when the pointer rests on the control.</summary>
        public static GUIContent G(string ru, string en, string tipRu, string tipEn) { return new GUIContent(En ? en : ru, En ? tipEn : tipRu); }
    }

    public sealed class KartografWindow : EditorWindow
    {
        const string PrefPath = "Kartograf.LastExport";
        string path = "", error, result;
        KExport info; int[] tileChoices; string[] tileLabels; int tileIdx, alphaIdx, qualityIdx = 1, styleIdx;
        string[] styleLabels = { "" }; string[] styleFiles = { null };
        static readonly int[] AlphaChoices = { 0, 512, 1024, 2048 };
        static string[] AlphaLabels { get { return KL.En ? new[] { "Auto (as the heights, up to 1024)", "512 — faster", "1024", "2048 — sharper, heavier" } : new[] { "Авто (как высоты, до 1024)", "512 — быстрее", "1024", "2048 — чётче, тяжелее" }; } }
        readonly KImportOptions opt = new KImportOptions();
        float worldScale = 1f; bool advanced;
        bool treesByHand, alphaByHand;   // a value set by hand is not replaced when «Качество» changes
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

        static string NoStyle { get { return KL.T("реализм (в экспорте нет стиля)", "realism (the export has no style)"); } }

        void Inspect()
        {
            info = null; error = null; result = null;
            if (string.IsNullOrEmpty(path)) return;
            try
            {
                info = KExport.Open(path);
                int M = info.world.heightmap.resolution; var tl = info.Tiles;
                opt.grass = true; // always available; a coarse map only gets a note
                BuildStyles();
                if (tl != null) { tileChoices = new int[0]; tileLabels = new[] { KL.T("Из экспорта: ", "From the export: ") + tl.count + "×" + tl.count + KL.T(" по ", " of ") + tl.resolution + "²" }; tileIdx = 0; return; }
                tileChoices = KExport.TileChoices(M); tileLabels = new string[tileChoices.Length + 1]; tileLabels[0] = KL.T("Авто (", "Auto (") + info.AutoTiles() + "×" + info.AutoTiles() + ")";
                for (int i = 0; i < tileChoices.Length; i++)
                {
                    int t = tileChoices[i];
                    tileLabels[i + 1] = t + "×" + t + KL.T(" — по ", " — ") + Km(info.world.world.width_m / t) + ", " + ((M - 1) / t + 1) + "²";
                }
                tileIdx = 0;
            }
            catch (Exception e) { error = e.Message; info = null; }
        }

        // the styles the archive carries: the one in use and the library (older exports have only the one)
        void BuildStyles()
        {
            var list = info.world.styles;
            if (list != null && list.Length > 0)
            {
                styleLabels = new string[list.Length]; styleFiles = new string[list.Length]; styleIdx = 0;
                for (int i = 0; i < list.Length; i++)
                {
                    styleLabels[i] = (string.IsNullOrEmpty(list[i].name) ? list[i].id : list[i].name) + (list[i].active ? KL.T(" (в экспорте)", " (in the export)") : "");
                    styleFiles[i] = list[i].file;
                    if (list[i].active) styleIdx = i;
                }
            }
            else if (info.world.style != null && !string.IsNullOrEmpty(info.world.style.file))
            {
                styleLabels = new[] { info.world.style.name ?? info.world.style.id }; styleFiles = new[] { info.world.style.file }; styleIdx = 0;
            }
            else { styleLabels = new[] { NoStyle }; styleFiles = new string[] { null }; styleIdx = 0; }
        }

        static string Km(float m) { return m >= 1000 ? (m / 1000f).ToString(m >= 10000 ? "0" : "0.#") + KL.T(" км", " km") : Mathf.RoundToInt(m) + KL.T(" м", " m"); }

        void OnGUI()
        {
            scroll = EditorGUILayout.BeginScrollView(scroll);
            EditorGUILayout.Space(4);
            using (new EditorGUILayout.HorizontalScope())
            {
                EditorGUILayout.LabelField("Картограф → Unity", EditorStyles.boldLabel);
                // the language of the window; the labels built for the open export follow it at once
                int lang = GUILayout.Toolbar(KL.En ? 1 : 0, new[] { "RU", "EN" }, GUILayout.Width(84));
                if ((lang == 1) != KL.En) { KL.En = lang == 1; Inspect(); }
            }
            EditorGUILayout.HelpBox(KL.T(
                "Выберите ZIP, который Картограф сохранил кнопкой «Экспорт» (первая галочка в группе «Для движка» должна быть включена), или распакованную папку. Архив больше 1,8 ГБ сначала распакуйте и выберите папку. Импорт соберёт сцену: террейн, слои земли по биомам, деревья, кусты, траву, воду, озёра, метки, размещённые объекты и мосты дорог.",
                "Choose the ZIP that Kartograf saved with «Export» (the first checkbox of the «For a game engine» group must be on), or the unpacked folder. Unpack an archive larger than 1.8 GB first and choose the folder. The import builds a scene: terrain, ground layers by biome, trees, bushes, grass, water, lakes, markers, placed objects and road bridges."), MessageType.None);
            using (new EditorGUILayout.HorizontalScope())
            {
                // the field is applied on Enter or when it loses the focus: the export is read once, not on every key
                string typed = EditorGUILayout.DelayedTextField(path);
                if (typed != path) { path = typed; Inspect(); }
                if (GUILayout.Button("ZIP…", GUILayout.Width(52)))
                {
                    var p = EditorUtility.OpenFilePanel(KL.T("Экспорт Картографа", "Kartograf export"), DirOf(path), "zip");
                    if (!string.IsNullOrEmpty(p)) { path = p; Inspect(); }
                }
                if (GUILayout.Button(KL.T("Папка…", "Folder…"), GUILayout.Width(62)))
                {
                    var p = EditorUtility.OpenFolderPanel(KL.T("Распакованный экспорт Картографа", "Unpacked Kartograf export"), DirOf(path), "");
                    if (!string.IsNullOrEmpty(p)) { path = p; Inspect(); }
                }
            }
            if (error != null) EditorGUILayout.HelpBox(error, MessageType.Error);

            if (info != null)
            {
                var w = info.world; var hm = w.heightmap; var tl = info.Tiles;
                string m = KL.T(" м", " m"), perPoint = KL.T(" м на точку", " m per point");
                EditorGUILayout.Space(6);
                EditorGUILayout.LabelField(w.name, EditorStyles.boldLabel);
                if (info.version > KExport.Known)
                    EditorGUILayout.HelpBox(KL.T("Этот экспорт сделан более новым Картографом, чем импортёр (формат " + info.version + ", импортёр знает " + KExport.Known + "). Часть данных может не прочитаться: возьмите свежий импортёр из окна «Экспорт» Картографа.",
                        "This export was made by a newer Kartograf than the importer (format " + info.version + ", the importer knows " + KExport.Known + "). Some data may not be read: take a fresh importer from the «Export» window of Kartograf."), MessageType.Warning);
                else if (info.version < KExport.Known)
                    EditorGUILayout.HelpBox(KL.T("Экспорт старого формата: чего в нём нет (стиль, растительность по биомам, озёра), импортёр возьмёт из своих встроенных значений.",
                        "An export in an older format: what it lacks (style, vegetation per biome, lakes) the importer takes from its built-in values."), MessageType.Info);
                EditorGUILayout.LabelField(KL.T("Размер", "Size"), Km(w.world.width_m * worldScale) + " × " + Km((w.world.depth_m > 0 ? w.world.depth_m : w.world.width_m) * worldScale));
                EditorGUILayout.LabelField(KL.T("Высоты", "Heights"), Mathf.RoundToInt(hm.min_height_m * worldScale) + " … " + Mathf.RoundToInt(hm.max_height_m * worldScale) + m);
                EditorGUILayout.LabelField(KL.T("Карта высот", "Heightmap"), tl != null ? tl.grid + " × " + tl.grid + KL.T(" в ", " in ") + tl.count * tl.count + KL.T(" тайлах, ", " tiles, ") + info.MetresPerPixel.ToString("0.##") + perPoint : hm.resolution + " × " + hm.resolution + ", " + info.MetresPerPixel.ToString("0.##") + perPoint);
                EditorGUILayout.LabelField(KL.T("Объекты", "Objects"), KL.T("мест ", "places ") + Len(w.pois) + KL.T(" · рек ", " · rivers ") + Len(w.rivers) + KL.T(" · дорог ", " · roads ") + Len(w.roads) + KL.T(" · озёр ", " · lakes ") + Len(w.lakes) + (Len(w.towns) > 0 ? KL.T(" · городов ", " · towns ") + Len(w.towns) : "") + (KObjectsBuilder.HasData(w) ? KL.T(" · размещённых ", " · placed ") + w.objects.placed + KL.T(" · мостов ", " · bridges ") + w.objects.bridges : "") + (KPlants.HasData(w) ? KL.T(" · растений рощ ", " · plants of groves ") + w.plants.count : ""));

                EditorGUILayout.Space(8);
                EditorGUILayout.LabelField(KL.T("Качество и мир", "Quality and world"), EditorStyles.boldLabel);
                EditorGUI.BeginChangeCheck();
                qualityIdx = EditorGUILayout.Popup(KL.G("Качество", "Quality", "Точность рельефа, дальность деталей, предел числа деревьев и разрешение текстур земли. Выше — красивее и тяжелее.", "Terrain accuracy, detail distance, the cap on trees and the resolution of ground textures. Higher looks better and costs more."), qualityIdx, KL.En ? KQuality.NamesEn : KQuality.Names);
                if (EditorGUI.EndChangeCheck())
                {
                    // the quality brings its own tree cap and texture size, but not over a value set by hand
                    if (!alphaByHand) { alphaIdx = Array.IndexOf(AlphaChoices, KQuality.AlphaRes[qualityIdx]); if (alphaIdx < 0) alphaIdx = 0; }
                    if (!treesByHand) opt.maxTrees = KQuality.MaxTrees[qualityIdx];
                }
                opt.quality = qualityIdx;
                worldScale = EditorGUILayout.Slider(KL.G("Масштаб мира", "World scale", "Растягивает или сжимает мир целиком: размер и высоты меняются вместе. 1 — как в Картографе.", "Stretches or shrinks the whole world: size and heights change together. 1 is as in Kartograf."), worldScale, 0.1f, 10f);
                EditorGUILayout.LabelField("   ", "×" + worldScale.ToString("0.##") + KL.T(": размер и высоты мира меняются вместе, карта та же; деревья и трава остаются по своим гектарам, а рощи с точными местами растягиваются вместе с миром", ": size and heights change together, the map is the same; trees and grass keep their numbers per hectare, and groves with exact places stretch with the world"));
                opt.worldScale = worldScale;
                styleIdx = EditorGUILayout.Popup(KL.G("Стиль", "Style", "Вид мира: текстуры земли, деревья и постройки, вода, небо, свет. Стили приезжают в архиве из Картографа.", "The look of the world: ground textures, trees and buildings, water, sky, light. Styles come in the archive from Kartograf."), styleIdx, styleLabels);
                opt.styleFile = styleIdx < styleFiles.Length ? styleFiles[styleIdx] : null;
                if (opt.styleFile != null && KAssets.Pipeline() != Pipe.URP)
                    EditorGUILayout.HelpBox(KL.T("Стиль полностью работает только на URP. На этом конвейере (" + KAssets.Pipeline() + ") не будет мультяшного шейдера с обводкой и постобработки стиля: останутся текстуры земли, цвета, небо и свет.",
                        "The style works in full only on URP. On this pipeline (" + KAssets.Pipeline() + ") there is no toon shader with an outline and no style post-processing: ground textures, colours, sky and light stay."), MessageType.Info);

                EditorGUILayout.Space(8);
                EditorGUILayout.LabelField(KL.T("Что строить", "What to build"), EditorStyles.boldLabel);
                opt.trees = EditorGUILayout.Toggle(KL.G("Деревья", "Trees", "Деревья по биомам и зонам растительности из Картографа.", "Trees by biome and by the vegetation zones from Kartograf."), opt.trees);
                using (new EditorGUI.DisabledScope(!opt.trees))
                {
                    opt.bushes = EditorGUILayout.Toggle(KL.G("   Кусты", "   Bushes", "Кусты между деревьями и в рощах. В архивах до 0.0.0.20 — маленькие лиственные деревья.", "Shrubs between the trees and in groves. Archives made before 0.0.0.20 get small broadleaf trees."), opt.bushes);
                }
                opt.grass = EditorGUILayout.Toggle(KL.G("Трава", "Grass", "Детальный слой травы на террейне.", "The detail layer of grass on the terrain."), opt.grass);
                if (info.MetresPerPixel > 8f) EditorGUILayout.HelpBox(KL.T("Карта грубее 8 м на точку: трава выйдет крупными пятнами.", "The map is coarser than 8 m per point: grass comes out in large patches."), MessageType.None);
                if (KAssets.Pipeline() == Pipe.HDRP && opt.grass) EditorGUILayout.HelpBox(KL.T("На HDRP трава не строится: детальный слой этого конвейера не поддерживается.", "On HDRP grass is not built: the detail layer of this pipeline is not supported."), MessageType.Info);
                opt.sea = EditorGUILayout.Toggle(KL.G("Море", "Sea", "Плоскость воды на уровне моря.", "A water plane at sea level."), opt.sea);
                opt.rivers = EditorGUILayout.Toggle(KL.G("Вода в реках", "River water", "Полосы воды по руслам рек.", "Strips of water along the river channels."), opt.rivers);
                if (Len(w.lakes) > 0) opt.lakes = EditorGUILayout.Toggle(KL.G("Озёра", "Lakes", "Поверхность воды каждого озера на его уровне.", "The water surface of every lake at its level."), opt.lakes);
                opt.markers = EditorGUILayout.Toggle(KL.G("Метки мест", "Place markers", "Столбики с подписями там, где в Картографе стоят объекты.", "Posts with labels where Kartograf has objects."), opt.markers);
                if (Len(w.towns) > 0) opt.towns = EditorGUILayout.Toggle(KL.G("Здания городов", "Town buildings", "Дома, мосты, городские стены и башни.", "Buildings, bridges, city walls and towers."), opt.towns);
                opt.objects = EditorGUILayout.Toggle(KL.G("Объекты и мосты дорог", "Objects and road bridges", "Размещённые объекты со срезами и проёмами и мосты дорог, с коллизией. Деревья на них не ставятся.", "Placed objects with their cuts and openings and road bridges, with collision. No trees are put on them."), opt.objects);
                opt.walker = EditorGUILayout.Toggle(KL.G("Игрок для прогулки", "Walker", "Персонаж с камерой: Play, затем WASD, мышь, Shift — бег, F — полёт.", "A character with a camera: Play, then WASD, mouse, Shift to run, F to fly."), opt.walker);

                EditorGUILayout.Space(6);
                advanced = EditorGUILayout.Foldout(advanced, KL.T("Дополнительно", "More"));
                if (advanced)
                {
                    using (new EditorGUI.DisabledScope(tl != null)) tileIdx = EditorGUILayout.Popup(KL.G("Тайлы", "Tiles", "На сколько кусков по стороне резать террейн. «Авто» подбирает по размеру мира.", "How many pieces per side the terrain is cut into. «Auto» picks by the size of the world."), tileIdx, tileLabels);
                    opt.tiles = tileIdx == 0 || tileChoices.Length == 0 ? 0 : tileChoices[tileIdx - 1];
                    opt.treeDensity = EditorGUILayout.Slider(KL.G("Густота деревьев", "Tree density", "Множитель к числу деревьев на гектар из Картографа. В рощах с точными местами значение ниже 1 прореживает деревья генератора, посаженные вручную остаются, а значение выше 1 ничего не добавляет.", "A multiplier on the trees per hectare from Kartograf. In groves with exact places a value below 1 thins the generated trees and keeps those put by hand, and a value above 1 adds nothing."), opt.treeDensity, 0.1f, 2f);
                    EditorGUI.BeginChangeCheck();
                    opt.maxTrees = EditorGUILayout.IntSlider(KL.G("Деревьев не больше", "Trees at most", "Предел числа деревьев на всю карту: лишние прореживаются равномерно.", "The cap on trees for the whole map: the excess is thinned evenly."), opt.maxTrees, 5000, 500000);
                    if (EditorGUI.EndChangeCheck()) treesByHand = true;
                    EditorGUI.BeginChangeCheck();
                    alphaIdx = EditorGUILayout.Popup(KL.G("Текстуры земли на тайл", "Ground textures per tile", "Разрешение карты смешивания слоёв земли на одном тайле.", "The resolution of the ground layer blend map of one tile."), alphaIdx, AlphaLabels); opt.alphaRes = AlphaChoices[alphaIdx];
                    if (EditorGUI.EndChangeCheck()) alphaByHand = true;
                    opt.newScene = EditorGUILayout.Toggle(KL.G("В новую сцену", "Into a new scene", "Собрать карту в своей сцене. Без галочки объекты добавятся в открытую сцену.", "Build the map in a scene of its own. Unticked, the objects are added to the open scene."), opt.newScene);
                    int tcount = tl != null ? tl.count : (opt.tiles > 0 ? opt.tiles : info.AutoTiles());
                    using (new EditorGUI.DisabledScope(tcount < 2)) opt.stream = EditorGUILayout.Toggle(tcount < 2 ? KL.T("Стриминг (нужно 2×2 тайла и больше)", "Streaming (needs 2×2 tiles or more)") : KL.T("Стриминг тайлов", "Stream tiles"), opt.stream);
                    if (opt.stream && tcount >= 2)
                        EditorGUILayout.HelpBox(KL.T("Каждый тайл ляжет в свою сцену (" + tcount * tcount + " сцен), в главной сцене останется лёгкий дальний план всей карты и загрузчик: в игре подгружаются только тайлы вокруг игрока, дальние выгружаются. Так можно пройти карту из края в край, не держа её в памяти целиком. Сцены сами добавятся в Build Settings.",
                            "Every tile goes into its own scene (" + tcount * tcount + " scenes); the main scene keeps a light far view of the whole map and the loader: in the game only the tiles around the player are loaded, distant ones are unloaded. The map can be crossed from edge to edge without holding all of it in memory. The scenes are added to Build Settings."), MessageType.Info);
                }
                EditorGUILayout.HelpBox(KL.T("Конвейер рендера: ", "Render pipeline: ") + KAssets.Pipeline() + KL.T(". Ассеты лягут в ", ". Assets go to ") + KAssets.Root + "/" + KartografImporter.FolderName(w) + KL.T("; повторный импорт той же карты их обновит. Для объектов и мостов каждый импорт заводит свою папку Objects_…, для дорог и деревьев — Roads_trees_…; прежние остаются.", "; importing the same map again updates them. Every import makes folders of its own: Objects_… for objects and bridges, Roads_trees_… for roads and trees. The earlier ones stay."), MessageType.None);

                EditorGUILayout.Space(6);
                if (GUILayout.Button(KL.T("Импортировать", "Import"), GUILayout.Height(34)))
                {
                    EditorPrefs.SetString(PrefPath, path);
                    try { result = KartografImporter.Import(path, opt); error = null; }
                    catch (Exception e) { error = KL.T("Импорт не удался: ", "The import failed: ") + e.Message; Debug.LogException(e); }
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
