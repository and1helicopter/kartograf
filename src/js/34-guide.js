/* ================= Guide ================= */
/*I18N-SKIP-BEGIN*/const GUIDE = {
ru: [
['start', 'Быстрый старт', `
<p>Картограф — редактор игровых карт: рисуете рельеф, реки, биомы и постройки, а получаете готовый мир для движка — карту высот, маски, описание объектов и импорт в Unity, по которому можно пройти из края в край.</p>
<ol>
<li><b>Начните карту.</b> «Новая карта» → выберите основу: материк, архипелаг, эскиз от руки, свою картинку или готовый пример. Укажите ширину мира в километрах.</li>
<li><b>Выберите стиль игры.</b> ⚙ «Настройки» → «Стиль карты»: реализм, рисованный, low-poly, пиксель, аниме 90-х или свой. Стиль можно сменить в любой момент.</li>
<li><b>Лепите рельеф</b> во вкладке «Природа»: «Рельеф» (B) задаёт тип местности, «Поднять / опустить» (R) — горы и низины, «Эрозия» (W) — овраги и долины.</li>
<li><b>Проведите реки</b> (V) от гор к морю, добавьте притоки и дельты.</li>
<li><b>Раскрасьте биомы</b> (G) и отметьте зоны (Z).</li>
<li><b>Поставьте постройки</b> во вкладке «Структуры»: участки (P), дороги (D), города и объекты (O).</li>
<li><b>Экспорт</b> → «Собрать .zip» → в Unity: Tools → Картограф → выбрать архив.</li>
</ol>
<p class="tip">Любое действие отменяется <kbd>Ctrl</kbd>+<kbd>Z</kbd>. Работа сохраняется в браузере сама; файл проекта — кнопка «Сохранить проект».</p>`],
['screen', 'Экран, навигация, отмена', `
<ul>
<li><b>Верхняя полоса</b> — название карты, вид карты (Карта, Рельеф, Высоты, Биомы, 3D), отмена и повтор, «Новая карта», «Открыть», «Сохранить проект», «Экспорт», а также ⚙ настройки и ? этот гайд.</li>
<li><b>Слева</b> — инструменты текущей вкладки. Буква на кнопке — горячая клавиша.</li>
<li><b>Справа</b> — вкладки «Природа» и «Структуры», настройки выбранного инструмента, «Под курсором» (высота, уклон, биом, река, климат точки), параметры мира и список регионов.</li>
<li><b>Масштаб</b> — колёсико мыши или кнопки +/− справа внизу, ⤢ — вписать карту. <b>Сдвиг</b> — пробел + мышь, средняя кнопка или инструмент «Сдвиг карты» (H).</li>
<li><b>Удалить</b> (E) — щелчок по реке, обрыву, зоне, дороге, участку или объекту убирает его. Изменённый ими рельеф остаётся — его возвращает <kbd>Ctrl</kbd>+<kbd>Z</kbd>.</li>
</ul>`],
['newmap', 'Новая карта', `
<ul>
<li><b>Материк, Архипелаг, Равнина, Океан</b> — быстрые основы, которые затем правятся кистями.</li>
<li><b>Эскиз от руки</b> — набросать сушу, хребты, долины, реки и подписи, а модель построится сама (см. «Эскиз от руки»). «Эскиз: Грузия» — готовый пример эскиза.</li>
<li><b>Из картинки</b> — цветная карта (синее — вода, жёлтое — пустыня, зелёное — луга и леса, серое и белое — горы) или карта высот (светлее — выше). Картинка остаётся подложкой: кнопка ◩ справа внизу.</li>
<li><b>Детальный остров</b> и <b>мир «Кольца»</b> — готовые примеры.</li>
<li><b>Сетка рисования</b> — сколько точек по стороне: 512 быстро, 4096 для огромных миров. Сетку можно удвоить позже кнопкой «Сетка ×2». <b>Ширина мира</b> задаёт размер пикселя, <b>сид</b> — вариант случайного рельефа.</li>
</ul>`],
['sketch', 'Эскиз от руки', `
<p>Три шага над инструментами: <b>1 · Эскиз</b> → <b>2 · Карта точек</b> → <b>3 · Модель</b>.</p>
<ul>
<li><b>Суша</b> (L) — обведите материк и острова одним движением, контур замкнётся сам. <b>Вода</b> (W) — вырезать заливы и внутренние моря.</li>
<li><b>Хребет</b> (G), <b>Долина</b> (V), <b>Ущелье, каньон</b> (K) — линии с высотой и подписью. <b>Метка</b> (M) — лес, пустыня, болото, снега, озеро, город; для областей протяните, чтобы задать размер.</li>
<li><b>Река</b> (R), <b>Дорога</b> (D), <b>Ластик</b> (E).</li>
<li>На карте точек видно, как генератор понял эскиз; там же ползунки: изрезанность берега, высота и ширина гор, днища долин, густота рек.</li>
<li>«Построить модель» выращивает рельеф реками: хребты с отрогами, долины с ровными днищами, сеть рек. Кнопка «✎ Вернуться к эскизу» возвращает к рисунку; пересборка заменяет рельеф.</li>
</ul>`],
['relief', 'Рельеф: кисти', `
<p>Кисти работают на вкладке «Природа». У всех есть <b>Размер</b> и <b>Сила</b>; правая кнопка или <kbd>Alt</kbd> делает обратное действие.</p>
<ul>
<li><b>Рельеф</b> (B) — плавно приводит высоту к типу местности: глубокое море, мелководье, низина, равнина, холмы, плато, горы, высокие горы.</li>
<li><b>Поднять / опустить</b> (R) — зажмите кнопку на месте, и гора растёт, пока держите; ведите — получится хребет. С «Естественной формой» появляются отроги, седловины и долины.</li>
<li><b>Вершина</b> (Y) — одна высокая гора щелчком: <b>рог</b> как Маттерхорн, <b>пирамида</b> как Тетнульди, <b>двуглавая</b> как Ушба, <b>вулкан</b> как Эльбрус или Казбек. Есть образцы с настоящими высотами; задаются высота, крутизна граней, ширина подножия, число граней, поворот, скалистость и граница снегов. Вершина вырастает из рельефа вокруг, крутые грани остаются скальными, пологие места выше границы снегов — под ледниками. Для гор выше 4 км в кисти «Рельеф» есть тип «Высочайшие вершины».</li>
<li><b>Выровнять до высоты</b> (F) — плато, полки на склоне, площадки под города. <kbd>Alt</kbd>+щелчок берёт высоту точки. Режимы: поднять и срезать, только поднять, только срезать.</li>
<li><b>Сгладить</b> (S) и <b>Неровность</b> (U) — убрать швы или добавить мелкие неровности.</li>
<li><b>Эрозия</b> (W) — капли дождя прорезают овраги и откладывают осадок; «Размыть всю карту» и «Прорезать речные долины» работают по всей карте.</li>
<li><b>Террасы</b> (T) — уступы на склоне: скальные ступени, поля-террасы.</li>
<li><b>Доводка эрозией после правки</b> — когда отпускаете кнопку, по изменённому месту проходит дождь и сглаживает следы кисти.</li>
</ul>`],
['cliffs', 'Обрывы и каньоны', `
<ul>
<li><b>Обрыв</b> (C) — нарисуйте кромку щелчками или ведя мышью, двойной щелчок или <kbd>Enter</kbd> — построить. Штрихи на линии смотрят вниз. «Поднять верх» поднимает площадку над обрывом, «Опустить низ» проваливает землю под ним. «Склон» — ширина стены, «Полки» — сколько твёрдых пластов.</li>
<li><b>Каньон</b> (K) — линия сама сглаживается в плавные повороты. Начните или закончите у существующего каньона или реки — появится кружок, и получится развилка: боковой каньон, дно которого сойдёт ровно к дну главного. «Уступы» 0 — отвесная кромка над осыпью, 2 и больше — чередование скал и полок, как в Юте. По дну можно пустить реку.</li>
</ul>`],
['water', 'Реки и дельты', `
<ul>
<li><b>Река</b> (V) — ставьте точки или ведите мышью; линия сглаживается без изломов. Направление течения определяется по высоте, так что рисовать можно с любого конца.</li>
<li><b>Развилки.</b> Подведите начало или конец к существующей реке — появится кружок с подписью «приток» или «рукав». Так строится сеть: главная река, притоки, притоки притоков. Галочка «по ширине главной реки» сама подбирает ширину.</li>
<li><b>Тип</b> — ручей, горная, спокойная, судоходная или «Авто» по ширине и уклону. <b>Извилистость</b> — от «как нарисовано» до меандров на равнине. «Врезать русло» прорезает русло в рельефе.</li>
<li><b>Дельта</b> — число устьев, <b>Веер</b> — насколько дельта выдвинется в воду. Река у моря или озера намоет веер низкой земли и разойдётся на протоки. Кнопка «Дельта у последней реки» добавит дельту к уже нарисованной реке.</li>
<li>Двойной щелчок или <kbd>Enter</kbd> — закончить реку, <kbd>Esc</kbd> — отменить черновик.</li>
</ul>`],
['biomes', 'Биомы и зоны', `
<ul>
<li><b>Биом</b> (G) — кисть климата и растительности: ледник, тундра, тайга, леса, степь, пустыня, саванна, джунгли, болото, луга. «Авто» стирает нарисованное — биом вычисляется по широте, высоте и влажности. «Переход» (в параметрах мира) — ширина плавной границы между биомами.</li>
<li><b>Зона</b> (Z) — обведите область с названием: климатический пояс или будущий игровой регион. Можно покрасить биом зоны внутри контура. В экспорте — маска zones_mask.png и контуры в world.json.</li>
</ul>`],
['struct', 'Структуры: участки, дороги, объекты', `
<ul>
<li><b>Участок</b> (P) — площадка под квартал, крепость, деревню, поле, карьер. Рельеф под ним выравнивается, вокруг — откос или подпорная стена.</li>
<li><b>Дорога</b> (D) — линия; полотно может врезаться в склон (выемки и насыпи).</li>
<li><b>Объект</b> (O) — город, деревня, замок, храм, руины, порт, башня, лагерь, а также кольца, арки, парящие острова, оазисы, пещеры, вершины. Щелчок ставит, перетаскивание двигает, параметры — справа.</li>
<li><b>Предложения генератора</b> — шаблоны и эскиз сами размечают места для построек. Они показаны пунктиром во вкладке «Структуры»: «Добавить всё» или по одному.</li>
<li>«Открыть» принимает и JSON города из Magna Urbis — город встанет на карту со зданиями, улицами и стенами.</li>
</ul>`],
['regions', 'Регионы', `
<p>Регион — детальная карта участка мира, 1–2 м на пиксель. Инструмент <b>Регион</b> (M): протяните квадрат по карте мира, задайте сетку и детализацию — откроется участок с перенесёнными рельефом, биомами, реками и объектами. Здесь удобно рисовать обрывы, террасы и кварталы. «← Мир» возвращает к карте мира; список регионов — справа внизу. Хорошие размеры: 1–4 км для города с окрестностями, 5–10 км для долины.</p>`],
['views', 'Виды карты и подсказки', `
<ul>
<li><b>Карта</b> — высоты цветом и тени со стилем; <b>Рельеф</b> — природные цвета стиля; <b>Высоты</b> — шкала высот (пояса, плавная или серая, как в экспорте); <b>Биомы</b> — где какой биом; <b>3D</b> — объёмный вид: левая кнопка вращает, правая сдвигает, колёсико приближает.</li>
<li><b>Горизонтали</b> с шагом от 5 до 500 м и подписями; <b>Детально</b> — при сильном приближении показывает мелкий рельеф и эрозию, как в экспорте тайлами.</li>
<li><b>Ровные места</b> — зелёным уклон до 6° (сёла, поля, города), жёлтым 6–12° (строить на террасах).</li>
</ul>`],
['styles', 'Стили игры', `
<p>Стиль — под какую игру делается карта. Он меняет вид карты в редакторе и то, что получает движок: цвета и текстуры земли, деревья и постройки, воду, небо, свет и постобработку. Стиль хранится в проекте, выбирается в ⚙ «Настройках».</p>
<ul>
<li><b>Реализм</b> — природные цвета, мягкий свет, подробные текстуры.</li>
<li><b>Рисованный (hand-painted)</b> — мягкие мазки, сочные цвета.</li>
<li><b>Low-poly / флэт</b> — грани вместо мелочей, плоские заливки.</li>
<li><b>Пиксель / ретро</b> — крупные пиксели, ограниченная палитра, ступенчатый свет.</li>
<li><b>Аниме 90-х (cel)</b> — целлулоидная заливка с резкой границей тени, тушь по контуру, рисованные фоны, тёплый пыльный свет.</li>
</ul>
<p><b>Свой стиль.</b> «Настроить стиль» открывает все параметры: свет на карте (плавный, ступенчатый, грани), постеризацию, пиксель, тушь и пену у берега, цвета каждого биома и воды, вид и разрешение текстур земли, деревья и постройки, небо, солнце, дымку и постобработку. Настроенный стиль сохраняется в списке; «Сохранить стиль в файл» даёт .json, которым можно поделиться, а «Загрузить стиль» добавляет чужой. В файле стиля достаточно указать <code>base</code> — встроенный стиль-основу — и только те параметры, которые меняются.</p>`],
['export', 'Экспорт', `
<ul>
<li><b>Для движка</b> — карта высот (RAW 16 бит и PNG 16 бит), маски биомов, скал, участков, рек и дорог, природная покраска, описание мира world.json и стиль (style.json с текстурами земли под стиль).</li>
<li><b>Вся карта в высоком разрешении</b> — бесшовные тайлы для стриминга с детализацией и эрозией: так карту можно пройти из края в край без потери качества.</li>
<li><b>3D-модель</b> terrain_preview.glb — быстро посмотреть в Blender, Godot или Unity.</li>
<li><b>Terrain Diffusion</b> — климатические TIFF и скрипты для нейросетевого рельефа. <b>Magna Urbis</b> — рельеф для генератора городов.</li>
<li><b>Файл проекта</b> в архиве — чтобы продолжить работу. В архиве всегда есть README с описанием файлов.</li>
</ul>`],
['unity', 'Unity: импорт и прогулка', `
<ol>
<li>Один раз установите импортёр: дважды щёлкните <code>Kartograf_Unity_Importer.unitypackage</code> при открытом Unity и нажмите Import.</li>
<li>Tools → Картограф → выберите .zip экспорта или папку с ним.</li>
<li>Для больших карт оставьте «Стриминг тайлов»: каждый тайл — своя сцена, в игре грузятся только тайлы рядом с игроком, а на горизонте остаётся лёгкий дальний план.</li>
<li>«Игрок для прогулки» добавит персонажа: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> — ходьба, <kbd>Shift</kbd> — бег, <kbd>F</kbd> — полёт, колёсико — скорость.</li>
</ol>
<p>Импортёр берёт из экспорта стиль: текстуры земли, вид деревьев и построек, воду, небо, солнце, дымку и постобработку.</p>`],
['keys', 'Горячие клавиши', `
<table class="keys">
<tr><td><kbd>B</kbd></td><td>Рельеф</td><td><kbd>R</kbd></td><td>Поднять / опустить</td></tr>
<tr><td><kbd>Y</kbd></td><td>Вершина</td><td><kbd>F</kbd></td><td>Выровнять до высоты</td></tr>
<tr><td><kbd>S</kbd></td><td>Сгладить</td><td></td><td></td></tr>
<tr><td><kbd>U</kbd></td><td>Неровность</td><td><kbd>W</kbd></td><td>Эрозия</td></tr>
<tr><td><kbd>T</kbd></td><td>Террасы</td><td><kbd>C</kbd></td><td>Обрыв</td></tr>
<tr><td><kbd>K</kbd></td><td>Каньон</td><td><kbd>G</kbd></td><td>Биом</td></tr>
<tr><td><kbd>V</kbd></td><td>Река</td><td><kbd>Z</kbd></td><td>Зона</td></tr>
<tr><td><kbd>P</kbd></td><td>Участок</td><td><kbd>D</kbd></td><td>Дорога</td></tr>
<tr><td><kbd>O</kbd></td><td>Объект</td><td><kbd>E</kbd></td><td>Удалить</td></tr>
<tr><td><kbd>M</kbd></td><td>Регион</td><td><kbd>H</kbd></td><td>Сдвиг карты</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd></td><td>Отменить</td><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd></td><td>Повторить</td></tr>
<tr><td><kbd>Enter</kbd></td><td>Закончить линию</td><td><kbd>Esc</kbd></td><td>Отменить черновик, закрыть окно</td></tr>
<tr><td>Пробел + мышь</td><td>Сдвиг карты</td><td><kbd>F1</kbd></td><td>Этот гайд</td></tr>
</table>
<p class="tip">В эскизе свои клавиши: L суша, W вода, G хребет, V долина, K ущелье, M метка, R река, D дорога, E ластик.</p>`],
['save', 'Сохранение и настройки', `
<ul>
<li>Работа сохраняется в браузере автоматически и откроется при следующем запуске.</li>
<li>«Сохранить проект» — файл .kartograf.json с миром, всеми регионами и стилем. «Открыть» загружает его обратно.</li>
<li>⚙ <b>Настройки</b>: язык интерфейса (русский или английский) и стиль карты. Язык запоминается в этом браузере.</li>
</ul>`],
],

en: [
['start', 'Quick start', `
<p>Kartograf is a game map editor: you draw the relief, rivers, biomes and buildings and get a ready world for an engine — a heightmap, masks, an object description and a Unity import you can walk across from edge to edge.</p>
<ol>
<li><b>Start a map.</b> «New map» → pick a starting point: continent, archipelago, hand sketch, your own image or a ready example. Set the world width in kilometres.</li>
<li><b>Pick the game style.</b> ⚙ «Settings» → «Map style»: realism, hand-painted, low-poly, pixel, 90s anime or your own. The style can be changed at any time.</li>
<li><b>Sculpt the relief</b> in the «Nature» tab: «Relief» (B) sets the terrain type, «Raise / lower» (R) makes mountains and lowlands, «Erosion» (W) carves gullies and valleys.</li>
<li><b>Draw rivers</b> (V) from the mountains to the sea, add tributaries and deltas.</li>
<li><b>Paint biomes</b> (G) and mark zones (Z).</li>
<li><b>Place buildings</b> in the «Structures» tab: plots (P), roads (D), towns and objects (O).</li>
<li><b>Export</b> → «Build .zip» → in Unity: Tools → Kartograf → pick the archive.</li>
</ol>
<p class="tip">Every action is undone with <kbd>Ctrl</kbd>+<kbd>Z</kbd>. Work is saved in the browser by itself; for a project file use «Save project».</p>`],
['screen', 'Screen, navigation, undo', `
<ul>
<li><b>Top strip</b> — the map name, map view (Map, Relief, Heights, Biomes, 3D), undo and redo, «New map», «Open», «Save project», «Export», plus ⚙ settings and ? this guide.</li>
<li><b>Left</b> — the tools of the current tab. The letter on a button is its hotkey.</li>
<li><b>Right</b> — the «Nature» and «Structures» tabs, the settings of the selected tool, «Under the cursor» (height, slope, biome, river, climate of the point), world parameters and the list of regions.</li>
<li><b>Zoom</b> — the mouse wheel or the +/− buttons at the bottom right, ⤢ fits the map. <b>Pan</b> — Space + mouse, the middle button or the «Pan the map» tool (H).</li>
<li><b>Delete</b> (E) — a click on a river, cliff, zone, road, plot or object removes it. The relief they changed stays — <kbd>Ctrl</kbd>+<kbd>Z</kbd> brings it back.</li>
</ul>`],
['newmap', 'New map', `
<ul>
<li><b>Continent, Archipelago, Plain, Ocean</b> — quick starting points to be edited with brushes.</li>
<li><b>Hand sketch</b> — sketch land, ridges, valleys, rivers and labels, and the model builds itself (see «Hand sketch»). «Sketch: Georgia» is a ready sample sketch.</li>
<li><b>From an image</b> — a colour map (blue is water, yellow is desert, green is meadows and forests, grey and white are mountains) or a heightmap (lighter is higher). The image stays as an underlay: the ◩ button at the bottom right.</li>
<li><b>Detailed island</b> and the <b>«Rings» world</b> — ready examples.</li>
<li><b>Drawing grid</b> — points per side: 512 is fast, 4096 is for huge worlds. The grid can be doubled later with «Grid ×2». <b>World width</b> sets the pixel size, the <b>seed</b> picks a variant of the random relief.</li>
</ul>`],
['sketch', 'Hand sketch', `
<p>Three steps above the tools: <b>1 · Sketch</b> → <b>2 · Point map</b> → <b>3 · Model</b>.</p>
<ul>
<li><b>Land</b> (L) — outline the continent and islands in one stroke, the outline closes itself. <b>Water</b> (W) — cut out bays and inland seas.</li>
<li><b>Ridge</b> (G), <b>Valley</b> (V), <b>Gorge, canyon</b> (K) — lines with a height and a label. <b>Marker</b> (M) — forest, desert, swamp, snow, lake, town; for areas, drag to set the size.</li>
<li><b>River</b> (R), <b>Road</b> (D), <b>Eraser</b> (E).</li>
<li>The point map shows how the generator understood the sketch; it also has sliders: coast raggedness, mountain height and width, valley floors, river density.</li>
<li>«Build the model» grows the relief with rivers: ridges with spurs, flat-floored valleys, a river network. «✎ Back to the sketch» returns to the drawing; rebuilding replaces the relief.</li>
</ul>`],
['relief', 'Relief: brushes', `
<p>Brushes live in the «Nature» tab. All of them have <b>Size</b> and <b>Strength</b>; the right button or <kbd>Alt</kbd> does the opposite.</p>
<ul>
<li><b>Relief</b> (B) — gradually brings the height to a terrain type: deep sea, shallows, lowland, plain, hills, plateau, mountains, high mountains.</li>
<li><b>Raise / lower</b> (R) — hold the button in place and the mountain grows while you hold; drag to get a ridge. With «Natural shape» you get spurs, saddles and valleys.</li>
<li><b>Peak</b> (Y) — one high mountain with a click: a <b>horn</b> like the Matterhorn, a <b>pyramid</b> like Tetnuldi, a <b>twin</b> summit like Ushba, a <b>volcano</b> like Elbrus or Kazbek. There are samples with the real heights; you set the height, face steepness, base width, number of faces, rotation, how rocky it is and the snow line. The peak rises from the relief around it, steep faces stay rock, gentle ground above the snow line is under glaciers. For mountains above 4 km the «Relief» brush has the «Highest peaks» type.</li>
<li><b>Flatten to height</b> (F) — plateaus, shelves on a slope, pads for towns. <kbd>Alt</kbd>+click picks the height of a point. Modes: raise and cut, raise only, cut only.</li>
<li><b>Smooth</b> (S) and <b>Roughness</b> (U) — remove seams or add small bumps.</li>
<li><b>Erosion</b> (W) — raindrops cut gullies and drop sediment; «Erode the whole map» and «Carve river valleys» work on the whole map.</li>
<li><b>Terraces</b> (T) — steps on a slope: rock steps, terraced fields.</li>
<li><b>Erosion touch-up after an edit</b> — when you release the button, rain passes over the edited spot and smooths the brush marks.</li>
</ul>`],
['cliffs', 'Cliffs and canyons', `
<ul>
<li><b>Cliff</b> (C) — draw the edge with clicks or by dragging, double-click or <kbd>Enter</kbd> builds it. The ticks on the line point down. «Raise the top» lifts the ground above the cliff, «Lower the bottom» drops the ground below it. «Slope» is the width of the wall, «Ledges» — how many hard beds there are.</li>
<li><b>Canyon</b> (K) — the line smooths itself into gentle bends. Start or end at an existing canyon or river — a ring appears and you get a fork: a side canyon whose floor meets the main floor exactly. «Benches» 0 — a sheer rim above scree, 2 and more — alternating cliffs and ledges, as in Utah. A river can run along the floor.</li>
</ul>`],
['water', 'Rivers and deltas', `
<ul>
<li><b>River</b> (V) — place points or drag; the line smooths out with no kinks. The flow direction is found from the heights, so you can draw from either end.</li>
<li><b>Forks.</b> Bring the start or the end to an existing river — a ring labelled «tributary» or «branch» appears. That is how a network is built: the main river, tributaries, tributaries of tributaries. The «sized by the main river» checkbox picks the width by itself.</li>
<li><b>Type</b> — stream, mountain, calm, navigable or «Auto» by width and gradient. <b>Meandering</b> — from «as drawn» to meanders on the plain. «Carve the channel» cuts the channel into the relief.</li>
<li><b>Delta</b> — the number of mouths, <b>Fan</b> — how far the delta pushes into the water. A river at a sea or lake builds a fan of low land and splits into channels. «Delta at the last river» adds a delta to a river already drawn.</li>
<li>Double-click or <kbd>Enter</kbd> finishes a river, <kbd>Esc</kbd> cancels the draft.</li>
</ul>`],
['biomes', 'Biomes and zones', `
<ul>
<li><b>Biome</b> (G) — a brush of climate and vegetation: glacier, tundra, taiga, forests, steppe, desert, savanna, rainforest, swamp, meadows. «Auto» erases what was painted — the biome then comes from latitude, height and moisture. «Transition» (in the world parameters) is the width of the soft border between biomes.</li>
<li><b>Zone</b> (Z) — outline an area with a name: a climate belt or a future game region. The zone's biome can be painted inside the outline. In the export — the zones_mask.png mask and outlines in world.json.</li>
</ul>`],
['struct', 'Structures: plots, roads, objects', `
<ul>
<li><b>Plot</b> (P) — a pad for a quarter, fortress, village, field or quarry. The ground under it is levelled, with an embankment or a retaining wall around it.</li>
<li><b>Road</b> (D) — a line; the roadbed can cut into the slope (cuts and fills).</li>
<li><b>Object</b> (O) — city, village, castle, temple, ruins, port, tower, camp, as well as rings, arches, floating islands, oases, caves, peaks. A click places one, dragging moves it, its parameters are on the right.</li>
<li><b>Generator proposals</b> — templates and sketches mark out places for buildings by themselves. They are shown dashed in the «Structures» tab: «Add all» or one by one.</li>
<li>«Open» also takes a town JSON from Magna Urbis — the town lands on the map with its buildings, streets and walls.</li>
</ul>`],
['regions', 'Regions', `
<p>A region is a detailed map of a part of the world, 1–2 m per pixel. The <b>Region</b> tool (M): drag a square on the world map, set the grid and the detail — an area opens with the relief, biomes, rivers and objects carried over. It is the place for cliffs, terraces and town quarters. «← World» goes back to the world map; the list of regions is at the bottom right. Good sizes: 1–4 km for a town with its surroundings, 5–10 km for a valley.</p>`],
['views', 'Map views and map aids', `
<ul>
<li><b>Map</b> — heights in colour with shading in the style; <b>Relief</b> — the style's natural colours; <b>Heights</b> — a height scale (bands, smooth or grey as in the export); <b>Biomes</b> — where each biome is; <b>3D</b> — a 3D view: the left button rotates, the right one pans, the wheel zooms.</li>
<li><b>Contours</b> with an interval from 5 to 500 m and labels; <b>Detailed</b> — when zoomed in close, shows the fine relief and erosion as in the tiled export.</li>
<li><b>Flat ground</b> — green for slopes up to 6° (villages, fields, towns), yellow for 6–12° (build on terraces).</li>
</ul>`],
['styles', 'Game styles', `
<p>A style is the kind of game the map is made for. It changes how the map looks in the editor and what the engine gets: ground colours and textures, trees and buildings, water, sky, light and post-processing. The style is stored in the project and chosen in ⚙ «Settings».</p>
<ul>
<li><b>Realism</b> — natural colours, soft light, detailed textures.</li>
<li><b>Hand-painted</b> — soft brush strokes, rich colours.</li>
<li><b>Low-poly / flat</b> — facets instead of detail, flat fills.</li>
<li><b>Pixel / retro</b> — chunky pixels, a limited palette, stepped light.</li>
<li><b>90s anime (cel)</b> — cel shading with a hard shadow edge, ink outlines, painted backdrops, warm dusty light.</li>
</ul>
<p><b>Your own style.</b> «Customise style» opens every parameter: map light (smooth, stepped, facets), posterization, pixel size, ink and foam at the shore, the colour of each biome and of the water, the kind and resolution of ground textures, trees and buildings, sky, sun, haze and post-processing. A customised style is kept in the list; «Save style to a file» gives a .json to share, and «Load a style» adds someone else's. A style file only needs <code>base</code> — the built-in style it starts from — and the parameters it changes.</p>`],
['export', 'Export', `
<ul>
<li><b>For a game engine</b> — the heightmap (16-bit RAW and 16-bit PNG), biome, rock, plot, river and road masks, the natural colouring, the world description world.json and the style (style.json with ground textures made for the style).</li>
<li><b>The whole map in high resolution</b> — seamless tiles for streaming with detail and erosion: the map can be crossed from edge to edge with no loss of quality.</li>
<li><b>3D model</b> terrain_preview.glb — a quick look in Blender, Godot or Unity.</li>
<li><b>Terrain Diffusion</b> — climate TIFFs and scripts for neural relief. <b>Magna Urbis</b> — relief for the city generator.</li>
<li><b>The project file</b> in the archive — to carry on working. The archive always has a README describing the files.</li>
</ul>`],
['unity', 'Unity: import and walk', `
<ol>
<li>Install the importer once: double-click <code>Kartograf_Unity_Importer.unitypackage</code> with Unity open and press Import.</li>
<li>Tools → Kartograf → pick the export .zip or its folder.</li>
<li>For large maps keep «Stream tiles»: every tile is its own scene, in the game only the tiles near the player are loaded, and a light far view stays on the horizon.</li>
<li>«Walker» adds a character: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> — walk, <kbd>Shift</kbd> — run, <kbd>F</kbd> — fly, wheel — speed.</li>
</ol>
<p>The importer takes the style from the export: ground textures, the look of trees and buildings, water, sky, sun, haze and post-processing.</p>`],
['keys', 'Hotkeys', `
<table class="keys">
<tr><td><kbd>B</kbd></td><td>Relief</td><td><kbd>R</kbd></td><td>Raise / lower</td></tr>
<tr><td><kbd>Y</kbd></td><td>Peak</td><td><kbd>F</kbd></td><td>Flatten to height</td></tr>
<tr><td><kbd>S</kbd></td><td>Smooth</td><td></td><td></td></tr>
<tr><td><kbd>U</kbd></td><td>Roughness</td><td><kbd>W</kbd></td><td>Erosion</td></tr>
<tr><td><kbd>T</kbd></td><td>Terraces</td><td><kbd>C</kbd></td><td>Cliff</td></tr>
<tr><td><kbd>K</kbd></td><td>Canyon</td><td><kbd>G</kbd></td><td>Biome</td></tr>
<tr><td><kbd>V</kbd></td><td>River</td><td><kbd>Z</kbd></td><td>Zone</td></tr>
<tr><td><kbd>P</kbd></td><td>Plot</td><td><kbd>D</kbd></td><td>Road</td></tr>
<tr><td><kbd>O</kbd></td><td>Object</td><td><kbd>E</kbd></td><td>Delete</td></tr>
<tr><td><kbd>M</kbd></td><td>Region</td><td><kbd>H</kbd></td><td>Pan the map</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd></td><td>Undo</td><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd></td><td>Redo</td></tr>
<tr><td><kbd>Enter</kbd></td><td>Finish a line</td><td><kbd>Esc</kbd></td><td>Cancel a draft, close a window</td></tr>
<tr><td>Space + mouse</td><td>Pan the map</td><td><kbd>F1</kbd></td><td>This guide</td></tr>
</table>
<p class="tip">The sketch has keys of its own: L land, W water, G ridge, V valley, K gorge, M marker, R river, D road, E eraser.</p>`],
['save', 'Saving and settings', `
<ul>
<li>Work is saved in the browser automatically and opens again next time.</li>
<li>«Save project» — a .kartograf.json file with the world, all regions and the style. «Open» loads it back.</li>
<li>⚙ <b>Settings</b>: the interface language (Russian or English) and the map style. The language is remembered in this browser.</li>
</ul>`],
],

};
/*I18N-SKIP-END*/
// which part of the guide explains a tool
const GUIDE_FOR = {peak: 'relief', terrain: 'relief', raise: 'relief', flatten: 'relief', smooth: 'relief', rough: 'relief', erode: 'relief', terrace: 'relief', cliff: 'cliffs', canyon: 'cliffs',
  biome: 'biomes', zone: 'biomes', river: 'water', plot: 'struct', road: 'struct', poi: 'struct', erase: 'screen', hand: 'screen', region: 'regions'};
let guideSec = 'start';
function renderGuide(){
  const secs = GUIDE[lang()] || GUIDE.ru, nav = $('guideNav'), txt = $('guideText'); nav.innerHTML = '';
  for (const [id, title] of secs) { const b = document.createElement('button'); b.textContent = title; b.setAttribute('aria-current', String(id === guideSec)); b.onclick = () => { guideSec = id; renderGuide(); txt.scrollTop = 0; }; nav.appendChild(b); }
  const s = secs.find(q => q[0] === guideSec) || secs[0]; txt.innerHTML = '<h4>' + s[1] + '</h4>' + s[2];
  $('guideTitle').textContent = lang() === 'en' ? 'Guide' : 'Гайд';
}
function openGuide(sec){ if (sec) guideSec = sec; else if (tool && tool.startsWith('sk_')) guideSec = 'sketch'; renderGuide(); openModal('guideModal'); }
$('helpBtn').onclick = () => openGuide();
$('toolHelp').onclick = () => openGuide(tool.startsWith('sk_') ? 'sketch' : GUIDE_FOR[tool] || 'start');
i18nHooks.push(() => { if (!$('guideModal').hidden) renderGuide(); if (!$('setModal').hidden) { styleCards(); if (!$('stEditor').hidden) styleEditor(); } $('setLang').value = lang(); });

let newTpl = 'continent';
$('tplOpts').querySelectorAll('.opt').forEach(b => b.onclick = () => { newTpl = b.dataset.tpl; $('tplOpts').querySelectorAll('.opt').forEach(x => x.setAttribute('aria-pressed', String(x === b))); $('imgFields').hidden = newTpl !== 'image'; $('newGrid').hidden = newTpl === 'island' || newTpl === 'rings' || newTpl === 'georgia'; });
$('imgMode').onchange = () => { const hm = $('imgMode').value === 'height'; document.querySelectorAll('.hmOnly').forEach(el => el.hidden = !hm); $('imgHint').hidden = hm; };
$('newBtn').onclick = () => { $('newName').value = tr('Новый мир'); $('newKm').value = docs.world ? docs.world.km : 40; openModal('newModal'); };
$('newCreate').onclick = async () => {
  if (newTpl === 'island') { closeModals(); await runIslandDemo(); return; }
  if (newTpl === 'rings') { closeModals(); await runRingsWorld(); return; }
  if (newTpl === 'georgia') { closeModals(); newGeorgiaSketch(); return; }
  if (newTpl === 'sketch') { closeModals(); newSketchWorld(+$('newSize').value, clamp(+$('newKm').value || 40, 0.5, 5000), clamp(+$('newSeed').value || 1, 1, 999999), $('newName').value || 'Новый мир'); return; }
  if (newTpl === 'image' && $('imgMode').value === 'color') { const f = $('imgFile').files[0]; if (!f) { toast('Выберите картинку'); return; } closeModals(); await runColorImage(f, +$('newSize').value, clamp(+$('newKm').value || 40, 0.5, 5000), clamp(+$('newSeed').value || 1, 1, 999999), $('newName').value || 'Новый мир'); return; }
  const size = +$('newSize').value; const seed = clamp(+$('newSeed').value || 1, 1, 999999);
  const W = newDoc('world'); Object.assign(W, {name: $('newName').value || 'Новый мир', N: size, km: clamp(+$('newKm').value || 40, 0.5, 5000), seed, latN: 55, latS: 40});
  active = null; mirror(W);
  if (newTpl === 'image') { const f = $('imgFile').files[0]; if (!f) { toast('Выберите картинку'); return; } try { await createFromImage(f, size, +$('imgMin').value, +$('imgMax').value); } catch { toast('Не удалось прочитать картинку'); return; } }
  else generate(newTpl, seed);
  rivers = []; roads = []; pois = []; cliffs = []; canyons = []; plots = []; zones = []; towns = []; proposals = []; sketch = null; saveActive();
  docs.world = W; docs.regions = []; active = null; activate(W); $('banner').hidden = true; closeModals(); scheduleSave(); toast('Карта создана');
};
async function createFromImage(file, size, hmin, hmax){
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
    const c = document.createElement('canvas'); c.width = size; c.height = size; const g = c.getContext('2d'); g.drawImage(img, 0, 0, size, size); const d = g.getImageData(0, 0, size, size).data;
    N = size; elev = new Float32Array(N * N); biome = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) { const v = (d[i*4] * 0.299 + d[i*4+1] * 0.587 + d[i*4+2] * 0.114) / 255; elev[i] = lerp(hmin, hmax, v); }
  } finally { URL.revokeObjectURL(url); }
}
$('regCreate').onclick = () => {
  if (!pendingRect) return; const rect = pendingRect;
  const name = $('regName').value || `Регион ${docs.regions.length + 1}`; const size = +$('regSize').value; const amp = clamp(+$('regDetail').value || 0, 0, 200);
  const doErode = $('regErode').checked;
  closeModals(); $('regCreate').disabled = true; toast(size > 1024 ? 'Создаю регион 2048×2048 — это займёт несколько секунд…' : 'Создаю регион…');
  setTimeout(async () => {
    try {
      createRegion(rect, name, size, amp);
      if (doErode) { setTool('erode'); await erodeAll(); undoStack.length = 0; updUndo(); }
      toast('Регион создан');
    } finally { $('regCreate').disabled = false; }
  }, 40);
};
const fmtMB = (b) => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' ГБ' : Math.max(1, Math.round(b / 1048576)) + ' МБ';
const fmtTime = (s) => s < 90 ? Math.max(5, Math.round(s / 5) * 5) + ' с' : s < 5400 ? Math.round(s / 60) + ' мин' : (s / 3600).toFixed(1) + ' ч';
let AMP_RATE = 1.6e6; // fine cells per second per worker, measured on the last run
function hiResOptions(){
  const S = meta.km * 1000, R = +$('exTile').value, m0 = mppNow(), sel = $('exTiles'), keep = +sel.value || 0, opts = [];
  for (let T = 1; T <= 24; T++) { const G = T * (R - 1) + 1, mo = S / (G - 1); if (mo < 0.25 || G > 40000) break; if (mo > m0 * 1.01 && T > 1) continue; opts.push([T, mo]); }
  if (!opts.length) opts.push([1, S / (R - 1)]);
  const target = clamp(m0 / 16, 2, 8), fits = opts.filter(([T]) => { const G = T * (R - 1) + 1; return G * G * 2 * 0.62 < 6.5e8 || T === 1; });
  const best = (fits.length ? fits : opts).reduce((a, b) => Math.abs(Math.log(b[1] / target)) < Math.abs(Math.log(a[1] / target)) ? b : a);
  sel.innerHTML = opts.map(([T, mo]) => `<option value="${T}">${T} × ${T} — ${fmtLen(mo)} на точку</option>`).join('');
  sel.value = String(opts.some(o => o[0] === keep) ? keep : best[0]);
}
function updateHiInfo(){
  const on = $('exHi').checked; $('exHiBox').hidden = !on; $('exRes').disabled = on; if (!on) return;
  const S = meta.km * 1000, R = +$('exTile').value, T = +$('exTiles').value, G = T * (R - 1) + 1, mo = S / (G - 1);
  const workers = AMP.ok === false ? 1 : clamp((navigator.hardwareConcurrency || 4) - 1, 1, 8), bytes = G * G * 2 * 0.62 + 40e6, secs = G * G * 1.42 / (AMP_RATE * workers) + G * G / 6e7;
  $('exHiInfo').textContent = `Итог ${G.toLocaleString('ru')} × ${G.toLocaleString('ru')} точек, ${fmtLen(mo)} на точку (в ${(mppNow() / mo).toFixed(1)} раза подробнее карты), ${T * T} ${plural(T * T, 'тайл', 'тайла', 'тайлов')} ${R}². Архив ≈ ${fmtMB(bytes)}, сборка ≈ ${fmtTime(secs)}.` +
    (bytes > 1.8e9 ? ' Архив больше 1,8 ГБ: распакуйте его и укажите импортёру папку.' : '') + ' Детали и эрозия видны в редакторе при сильном приближении — так же они лягут в экспорт.';
  $('exPx').value = fmtLen(mo);
}
let exHiUser = null;
$('exHi').onchange = () => { exHiUser = $('exHi').checked; updateHiInfo(); }; $('exTile').onchange = () => { hiResOptions(); updateHiInfo(); }; $('exTiles').onchange = updateHiInfo;
['exDet', 'exEro'].forEach(id => $(id).oninput = () => { const v = +$(id).value; $(id + '-o').textContent = '×' + v.toFixed(1); AMPSET[id === 'exDet' ? 'detail' : 'erosion'] = v; DP.ver = -1; needsDraw = true; });
function updateExportInfo(){
  const M = +$('exRes').value; const model = +$('exModel').value; const cells = clamp(+$('exCells').value || 2, 2, 512);
  $('exPx').value = fmtLen(meta.km * 1000 / (M - 1)); updateHiInfo();
  const px = cells * 256; $('exTDInfo').textContent = `Ячейка ≈ ${TD_CELL_KM[model]} км. На выходе ≈ ${px}×${px} px по ${model} м (≈ ${(px * model / 1000).toFixed(0)} км). Для вашего мира реалистично ${tdCellsAuto(model)} ячеек.`;
}
$('exportBtn').onclick = () => {
  $('exStyle').textContent = `Стиль карты: ${styleName(STYLE)} — текстуры земли, деревья, постройки, вода и небо в движке будут в этом стиле. Сменить — ⚙ Настройки.`;
  const reg = isRegion(); $('tdSet').hidden = reg; $('tdRegionNote').hidden = !reg; $('expTitle').textContent = reg ? `Экспорт региона «${meta.name}»` : 'Экспорт мира';
  if (reg) { const want = N >= 2048 ? '2049' : N >= 1024 ? '1025' : '513'; $('exRes').value = want; }
  if (exHiUser === null) $('exHi').checked = !reg && N >= 512;
  $('exCells').value = tdCellsAuto(+$('exModel').value); hiResOptions(); updateExportInfo(); $('exProgress').textContent = ''; openModal('exportModal');
};
['exRes', 'exCells'].forEach(id => $(id).addEventListener('input', updateExportInfo));
$('exModel').onchange = () => { $('exCells').value = tdCellsAuto(+$('exModel').value); updateExportInfo(); };
function parseSnr(s){ const p = s.split(',').map(x => +x.trim()); if (p.length !== 5 || p.some(v => !isFinite(v) || v <= 0)) return null; return p.join(','); }
$('exGo').onclick = async () => {
  const opt = {engine: $('exEngine').checked, glb: $('exGlb').checked, td: $('exTD').checked && !isRegion(), project: $('exProject').checked, mu: $('exMU').checked, res: +$('exRes').value, model: +$('exModel').value, cells: clamp(+$('exCells').value || 2, 2, 512), snr: parseSnr($('exSnr').value),
    hires: $('exEngine').checked && $('exHi').checked, tileRes: +$('exTile').value, tiles: +$('exTiles').value};
  if (!opt.engine && !opt.glb && !opt.td && !opt.project && !opt.mu) { $('exProgress').textContent = 'Отметьте хотя бы один пункт.'; return; }
  if (opt.td && !opt.snr) { $('exProgress').textContent = 'Строгость: нужно 5 положительных чисел через запятую.'; return; }
  $('exGo').disabled = true; exportCancel = false; $('exStop').hidden = !opt.hires;
  try { const out = await buildExport(opt, (msg) => $('exProgress').textContent = msg); $('exProgress').textContent = `Готово: ${out.names.length} файлов, ${fmtMB(out.blob.size)}.`; await offerFile(out.filename, out.blob); }
  catch (e) { $('exProgress').textContent = exportCancel ? 'Сборка остановлена.' : 'Ошибка экспорта: ' + (e && e.message || e); }
  finally { $('exGo').disabled = false; $('exStop').hidden = true; }
};
let exportCancel = false;
$('exStop').onclick = () => { exportCancel = true; ampCancel(() => true); $('exProgress').textContent = 'Останавливаю…'; };
$('saveBtn').onclick = async () => { await offerFile(`${slug(docs.world.name)}.kartograf.json`, JSON.stringify(serializeProject())); };
$('openBtn').onclick = () => $('openFile').click(); $('openBtn').title = 'Открыть проект Картографа или город из Magna Urbis (JSON)';
$('openFile').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try {
  const data = JSON.parse(await f.text());
  if (data && data.format === 'magna-urbis-world') { const r = importMagnaUrbis(data); setTab('struct'); if (!showStruct) $('showStruct').click(); toast(`Город из Magna Urbis: ${r.buildings} зданий${r.scaled ? ` — карта города ${fmtLen(r.size)} не совпала с этой, поставил в центр в натуральную величину` : ''}`); return; }
  loadProject(data); $('banner').hidden = true; scheduleSave(); toast('Проект открыт'); } catch (err) { toast(err && err.message ? err.message : 'Не удалось открыть файл'); } };

