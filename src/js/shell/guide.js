/* ================= Guide ================= */
/*I18N-SKIP-BEGIN*/ const GUIDE = {
  ru: [
    [
      'start',
      'Быстрый старт',
      `
<p>Картограф — редактор игровых карт: рисуете рельеф, реки, биомы и постройки, а получаете готовый мир для движка — карту высот, маски, описание объектов и импорт в Unity, по которому можно пройти из края в край.</p>
<ol>
<li><b>Начните карту.</b> «Новая карта» → выберите основу: материк, архипелаг, эскиз от руки, свою картинку или готовый пример. Укажите ширину мира в километрах.</li>
<li><b>Посмотрите на экран.</b> Слева выберите раздел, затем инструмент и его настройки. Справа переключайте слои карты. Наведите на инструмент — подсказка скажет, что он делает. Карта открывается с инструментом «Выбор»: щелчки ничего не меняют, пока вы сами не возьмёте кисть.</li>
<li><b>Лепите рельеф</b> во вкладке «Рельеф»: «Местность» (B) задаёт тип местности, «Поднять / опустить» (R) — горы и низины, «Эрозия» (W) — овраги и долины.</li>
<li><b>Проведите реки</b> (V) от гор к морю, добавьте притоки и дельты.</li>
<li><b>Раскрасьте биомы</b> (G) и отметьте зоны (Z).</li>
<li><b>Поставьте постройки</b> во вкладке «Объекты»: участки (P), дороги (D), города и объекты (O).</li>
<li><b>Экспорт</b> → «Собрать .zip» → в Unity: Tools → Картограф → выбрать архив.</li>
<li><b>Стиль игры</b> — по желанию: ⚙ «Настройки» → «Стиль карты» (реализм, рисованный, low-poly, пиксель, аниме 90-х или свой). Его можно сменить в любой момент.</li>
</ol>
<p class="tip">Правки карты отменяются <kbd>Ctrl</kbd>+<kbd>Z</kbd>. У мира и у каждого региона своя история отмены. Не отменяются новая карта и «Сетка ×2» — о них редактор сначала спросит. Работа сохраняется в браузере сама — об этом говорит метка внизу экрана; файл проекта скачивает кнопка с дискетой или <kbd>Ctrl</kbd>+<kbd>S</kbd>.</p>`,
    ],
    [
      'screen',
      'Экран, навигация, отмена',
      `
<ul>
<li><b>Верхняя полоса</b> переключает режимы одного проекта клавишами 1–5 или щелчком. Нажмите стрелку у названия, чтобы изменить ширину мира, сетку и климат. Справа находятся создание, открытие, сохранение и экспорт.</li>
<li><b>Слева</b> выберите раздел и инструмент. Внизу находятся кнопки панели, справки и настроек. Справа на карте можно выбрать вид и включить дополнительные слои.</li>
<li><b>Эскиз</b> позволяет обводить мир поверх подложки. Построение модели заменяет рельеф. В режиме «Схема» разместите знаки, подписи и маршруты и скачайте PNG. В режиме «Пещеры» щёлкайте по поверхности для прокладки туннеля. У каждой точки своя глубина, у маршрута общий радиус. Enter завершает маршрут.</li>
<li><b>Долгие операции</b> (эрозия всей карты, готовые примеры, модель по эскизу) показывают ход в середине карты. «Остановить» прерывает их, и карта остаётся как была.</li>
<li><b>Масштаб</b> — колёсико мыши или кнопки +/− справа внизу, ⤢ — вписать карту. <b>Сдвиг</b> — пробел + мышь, средняя кнопка или перетаскивание с инструментом «Выбор».</li>
<li><b>Выбор</b> (H или <kbd>Esc</kbd>) — щелчок по поселению или объекту открывает его настройки, карта остаётся на месте. Рядом с кнопками отмены видно, какая кисть взята.</li>
<li><b>Удалить</b> (E) — щелчок по реке, обрыву, каньону (его линия видна пунктиром), озеру, зоне, дороге, участку или объекту убирает его. Изменённый ими рельеф остаётся — его возвращает <kbd>Ctrl</kbd>+<kbd>Z</kbd>.</li>
<li><b>Списки нарисованного.</b> В настройках реки, дороги, обрыва, каньона, участка, озера и зоны внизу есть список уже нарисованного. Наведите на строку — объект подсветится на карте; ✕ удаляет его. У участков, озёр и зон там же меняется название.</li>
</ul>`,
    ],
    [
      'newmap',
      'Новая карта',
      `
<ul>
<li><b>Материк, Архипелаг, Равнина, Океан</b> — быстрые основы, которые затем правятся кистями.</li>
<li><b>Эскиз от руки</b> — набросать сушу, хребты, долины, реки и подписи, а модель построится сама (см. «Эскиз от руки»). «Эскиз: Грузия» — готовый пример эскиза.</li>
<li><b>Из картинки</b> — цветная карта (синее — вода, жёлтое — пустыня, зелёное — луга и леса, серое и белое — горы) или карта высот (светлее — выше). Картинка остаётся подложкой: кнопка ◩ справа внизу.</li>
<li><b>Детальный остров</b> и <b>мир «Кольца»</b> — готовые примеры.</li>
<li><b>Название</b> и <b>ширина мира</b> — на виду; ширина задаёт размер пикселя. Под «Дополнительно» — <b>сетка рисования</b> (сколько точек по стороне: 512 быстро, 4096 для огромных миров; её можно удвоить позже кнопкой «Сетка ×2») и <b>сид</b> — вариант случайного рельефа.</li>
</ul>`,
    ],
    [
      'sketch',
      'Эскиз от руки',
      `
<p>Три шага над инструментами: <b>1 · Эскиз</b> → <b>2 · Карта точек</b> → <b>3 · Модель</b>.</p>
<ul>
<li><b>Суша</b> (L) — обведите материк и острова одним движением, контур замкнётся сам. <b>Вода</b> (W) — вырезать заливы и внутренние моря.</li>
<li><b>Хребет</b> (G), <b>Долина</b> (V), <b>Ущелье, каньон</b> (K) — линии с высотой и подписью. <b>Метка</b> (M) — лес, пустыня, болото, снега, озеро, город; для областей протяните, чтобы задать размер.</li>
<li><b>Река</b> (R), <b>Дорога</b> (D), <b>Ластик</b> (E).</li>
<li>На карте точек видно, как генератор понял эскиз; там же ползунки: изрезанность берега, высота и ширина гор, днища долин, густота рек.</li>
<li>«Построить модель» выращивает рельеф реками: хребты с отрогами, долины с ровными днищами, сеть рек. Кнопка «✎ Вернуться к эскизу» возвращает к рисунку; пересборка заменяет рельеф.</li>
</ul>`,
    ],
    [
      'relief',
      'Рельеф: кисти',
      `
<p>Кисти работают на вкладке «Рельеф». У всех есть <b>Размер</b> и <b>Сила</b>; правая кнопка или <kbd>Alt</kbd> делает обратное действие.</p>
<ul>
<li><b>Местность</b> (B) — плавно приводит высоту к типу местности: глубокое море, мелководье, низина, равнина, холмы, плато, горы, высокие горы.</li>
<li><b>Поднять / опустить</b> (R) — зажмите кнопку на месте, и гора растёт, пока держите; ведите — получится хребет. С «Естественной формой» появляются отроги, седловины и долины.</li>
<li><b>Вершина</b> (Y) — одна высокая гора щелчком: <b>рог</b> как Маттерхорн, <b>пирамида</b> как Тетнульди, <b>двуглавая</b> как Ушба, <b>вулкан</b> как Эльбрус или Казбек. Есть образцы с настоящими высотами; задаются высота, крутизна граней, ширина подножия, число граней, поворот, скалистость и граница снегов. Вершина вырастает из рельефа вокруг, крутые грани остаются скальными, пологие места выше границы снегов — под ледниками. Для гор выше 4 км в кисти «Рельеф» есть тип «Высочайшие вершины».</li>
<li><b>Выровнять до высоты</b> (F) — плато, полки на склоне, площадки под города. <kbd>Alt</kbd>+щелчок берёт высоту точки. Режимы: поднять и срезать, только поднять, только срезать.</li>
<li><b>Сгладить</b> (S) и <b>Неровность</b> (U) — убрать швы или добавить мелкие неровности.</li>
<li><b>Эрозия</b> (W) — капли дождя прорезают овраги и откладывают осадок; «Размыть всю карту» и «Прорезать речные долины» работают по всей карте.</li>
<li><b>Террасы</b> (T) — уступы на склоне: скальные ступени, поля-террасы.</li>
<li><b>Скала</b> (J), <b>Хребет</b> (X) — кисти с резким рельефом: скала даёт острые выступы, хребет — вытянутые гребни. </li>
<li><b>После мазка</b> — блок в панели каждой кисти рельефа. <b>Авто-эрозия</b>: когда отпускаете кнопку, по изменённому месту проходит дождь и сглаживает следы кисти. Осыпь со склона может поднять точку выше высоты, выбранной в «Местности»; чтобы получить её точно, выключите авто-эрозию. Доводка остаётся внутри правки: соседний рельеф не меняется. <b>Ручной режим</b>: мазки кладут высоту как нарисовано, без пересчёта и эрозии, так скалы и утёсы остаются как сделаны; пока он включён, на карте горит метка «Ручной режим». Пересборка из эскиза при этом спрашивает подтверждение, потому что сотрёт правки.</li>
<li><b>В 3D</b> кисти работают при включённой галочке «Править рельеф в 3D»; с <kbd>Ctrl</kbd> кисть опускает вместо того, чтобы поднимать.</li>
</ul>`,
    ],
    [
      'cliffs',
      'Обрывы и каньоны',
      `
<ul>
<li><b>Обрыв</b> (C) — нарисуйте кромку щелчками или ведя мышью, двойной щелчок или <kbd>Enter</kbd> — построить. Штрихи на линии смотрят вниз. «Поднять верх» поднимает площадку над обрывом, «Опустить низ» проваливает землю под ним. «Склон» — ширина стены, «Полки» — сколько твёрдых пластов.</li>
<li><b>Каньон</b> (K) — линия сама сглаживается в плавные повороты. Начните или закончите у существующего каньона или реки — появится кружок, и получится развилка: боковой каньон, дно которого сойдёт ровно к дну главного. «Уступы» 0 — отвесная кромка над осыпью, 2 и больше — чередование скал и полок, как в Юте. По дну можно пустить реку.</li>
</ul>`,
    ],
    [
      'water',
      'Реки, водопады и озёра',
      `
<p><b>Сток (Q).</b> Щёлкните по склону, чтобы провести реку от истока к ближайшему руслу, озеру, морю или краю карты. «Рассчитать по рельефу» создаёт сеть по площади водосборов. Сначала проверьте её без врезания. Повторный расчёт сохраняет заданные вручную истоки, линии и старые углубления.</p>
<p><b>Водопад (L).</b> Щёлкните на крутом перепаде реки или найдите водопады сразу на всей карте. Поиск заменяет предыдущий выбор. Нажмите на высоту, чтобы приблизить место, или на 3D для осмотра. В списках рек и водопадов можно поменять ширину всего русла в метрах. Расчёт новой сети сбросит ширину автоматически созданных рек.</p>
<p><b>Заполнить впадину щелчком.</b> В инструменте озера включите этот режим и укажите дно котловины. Вода поднимется до заданной глубины или ближайшей седловины. В режиме «Влажность почвы» яркие бирюзовые полосы показывают сырые берега.</p>
<ul>
<li><b>Озеро</b> (N) — обведите участок: он весь становится озером на высоте своей самой низкой точки. Земля внутри уходит под воду, вокруг срезается пологими берегами («Крутизна берегов» — в тонкой настройке). С галочкой «Не менять рельеф» вода заливает только низину участка, а уровень готового озера меняется в списке озёр.</li>
<li><b>Река</b> (V) — ставьте точки или ведите мышью; линия сглаживается без изломов. Направление течения определяется по высоте, так что рисовать можно с любого конца.</li>
<li><b>Развилки.</b> Подведите начало или конец к существующей реке — появится кружок с подписью «приток» или «рукав». Так строится сеть: главная река, притоки, притоки притоков. Галочка «по ширине главной реки» сама подбирает ширину.</li>
<li><b>Тип</b> — ручей, горная, спокойная, судоходная или «Авто» по ширине и уклону. <b>Извилистость</b> — от «как нарисовано» до меандров на равнине. «Врезать русло» прорезает русло в рельефе.</li>
<li><b>Дельта</b> — число устьев, <b>Веер</b> — насколько дельта выдвинется в воду. Река у моря или озера намоет веер низкой земли и разойдётся на протоки. Кнопка «Дельта у последней реки» добавит дельту к уже нарисованной реке.</li>
<li>Двойной щелчок или <kbd>Enter</kbd> — закончить реку, <kbd>Esc</kbd> — отменить черновик.</li>
</ul>`,
    ],
    [
      'biomes',
      'Биомы и зоны',
      `
<p><b>Материалы.</b> Выберите стиль, затем материал биома. Сравните образцы цвета и нормалей. «К кисти» переключает на выбранный биом. Изменения стиля распространяются на весь проект.</p>
<ul>
<li><b>Биом</b> (G) — кисть климата и растительности: ледник, тундра, тайга, леса, степь, пустыня, саванна, джунгли, болото, луга. «Авто» стирает нарисованное — биом вычисляется по широте, высоте и влажности. «Переход» (в параметрах мира) — ширина плавной границы между биомами.</li>
<li><b>Зона</b> (Z) — обведите область с названием: климатический пояс или будущий игровой регион. Можно покрасить биом зоны внутри контура. В экспорте — маска zones_mask.png и контуры в world.json.</li>
</ul>`,
    ],
    [
      'struct',
      'Структуры: участки, дороги, объекты',
      `
<p><b>Поселение (I).</b> Щёлкните по участку, значку города или свободному месту. В списке планов выберите поселение, задайте плотность и направление улиц. «Применить» обновляет план, «Вариант» даёт новую раскладку в той же границе. Кнопки внизу панели показывают город на карте и в 3D и сохраняют план в PNG. Число жителей оценено по этажам жилых домов.</p>
<ul>
<li><b>Участок</b> (P) — площадка под квартал, крепость, деревню, поле, карьер. Рельеф под ним выравнивается, вокруг — откос или подпорная стена.</li>
<li><b>Дорога</b> (D) — линия; полотно может врезаться в склон (выемки и насыпи).</li>
<li><b>Объект</b> (O) — город, деревня, замок, храм, руины, порт, башня, лагерь, а также кольца, арки, парящие острова, оазисы, пещеры, вершины. Щелчок ставит, перетаскивание двигает, параметры — справа.</li>
<li><b>Предложения генератора</b> — шаблоны и эскиз сами размечают места для построек. Они показаны пунктиром во вкладке «Объекты»: «Добавить всё» или по одному.</li>
<li>«Открыть» принимает и JSON города из Magna Urbis — город встанет на карту со зданиями, улицами и стенами.</li>
</ul>`,
    ],
    [
      'regions',
      'Регионы',
      `
<p>Регион — детальная карта участка мира, 1–2 м на пиксель. Инструмент <b>Регион</b> (M): протяните квадрат по карте мира, задайте сетку и детализацию — откроется участок с перенесёнными рельефом, биомами, реками и объектами. Здесь удобно рисовать обрывы, террасы и кварталы. «← Мир» возвращает к карте мира. В регион переносятся также обрывы, каньоны и участки. Регион — отдельная копия: более поздние правки мира в него не попадают. Из региона можно сразу открыть другой, а удалённый регион возвращает кнопка «Вернуть» в списке. Список регионов — справа внизу. Хорошие размеры: 1–4 км для города с окрестностями, 5–10 км для долины.</p>`,
    ],
    [
      'views',
      'Виды карты и подсказки',
      `
<ul>
<li>Для работы с рельефом выберите <b>2D-карту</b> — плоская карта сверху, и <b>3D</b> — объёмный вид: левая кнопка вращает, правая сдвигает, колёсико приближает.</li>
<li>Режим плоской карты выбирается на самой карте, в панели справа вверху: <b>Обычный</b> — высоты цветом и тени со стилем; <b>Рельеф</b> — природные цвета стиля; <b>Высоты</b> — шкала высот (пояса, плавная или серая, как в экспорте); <b>Биомы</b> — где какой биом.</li>
<li>Выбранный режим запоминается: после 3D кнопка «2D-карта» возвращает к нему, и он же открывается при следующем запуске. В эскизе доступен только режим «Обычный».</li>
<li><b>Горизонтали</b> с шагом от 5 до 500 м и подписями; <b>Детально</b> — при сильном приближении показывает мелкий рельеф и эрозию, как в экспорте тайлами.</li>
<li><b>Ровные места</b> — зелёным уклон до 6° (сёла, поля, города), жёлтым 6–12° (строить на террасах).</li>
</ul>
<p><b>Координатная сетка.</b> Включается в слоях карты, в панели 3D-вида или клавишами <kbd>Shift</kbd>+<kbd>G</kbd> — сразу на карте, в 3D, в пещерах и пешком. Красная ось — x, на восток, зелёная — y, синяя в 3D — высота от уровня моря. Положительная половина оси сплошная, отрицательная — пунктиром. Тонкие линии делят ячейку на 4 или 5 частей, шаг подбирается по масштабу. В 3D сетка лежит на рельефе и на воде.</p>
<p>В ⚙ «Настройках» задаются шаг в метрах, единицы подписей, что показывать (оси, сетку или всё вместе) и начало координат. По умолчанию это центр карты: x растёт на восток, y — на север, к западу и к югу числа отрицательные. От северо-западного угла y растёт на юг. Пока сетка включена, «Точка» внизу экрана и «Место» пешком считают так же, как она; без сетки и в экспорте отсчёт всегда от северо-западного угла. На картинки, в экспорт и в проект сетка не попадает.</p>
<p><b>Спуститься на карту.</b> Кнопка в панели 3D-вида. Нажмите её и щёлкните по земле: вы окажетесь там в полный рост, глаза на высоте 1,7 м, все расстояния настоящие. Второе нажатие или <kbd>Enter</kbd> спускает в центр вида. Перед вами стоит мерная рейка высотой 3 м: красные и белые полосы по метру, деления через 10 см, цифра стоит под своим метром. По ней удобно судить о размерах. Внизу слева видны скорость, высота над морем, место, расстояние до точки под прицелом и время, за которое вы пересечёте карту. В туннель можно войти через портал, внутри зажигается фонарь. Дома и стены вас останавливают, по мосту можно пройти, и под ним тоже; деревья не мешают. Щелчок по морю начинает полёт над водой.</p>
<p><b>Что растёт и стоит на земле.</b> В 3D-виде вблизи видны деревья, кусты и трава. Их вид и густота берутся из биомов и зон растительности карты, рост настоящий: деревья от 4 до 35 м. На воде, дорогах, улицах, у домов, у порталов и на скалах ничего не растёт. На одном и том же месте всегда стоят одни и те же деревья. У домов есть цоколь до самой земли, городские стены идут по склону ступенями, дороги и улицы лежат на рельефе, мосты соединяют берега. Растения и материалы видны только здесь: в экспорт и в 3D-модель они не попадают. Если компьютер не успевает, сначала редеет растительность, рельеф рядом с вами остаётся подробным.</p>`,
    ],
    [
      'styles',
      'Стили игры',
      `
<p>Стиль — под какую игру делается карта. Он меняет вид карты в редакторе и то, что получает движок: цвета и текстуры земли, деревья и постройки, воду, небо, свет и постобработку. Стиль хранится в проекте, выбирается в ⚙ «Настройках».</p>
<ul>
<li><b>Реализм</b> — природные цвета, мягкий свет, подробные текстуры.</li>
<li><b>Рисованный (hand-painted)</b> — мягкие мазки, сочные цвета.</li>
<li><b>Low-poly / флэт</b> — грани вместо мелочей, плоские заливки.</li>
<li><b>Пиксель / ретро</b> — крупные пиксели, ограниченная палитра, ступенчатый свет.</li>
<li><b>Аниме 90-х (cel)</b> — целлулоидная заливка с резкой границей тени, тушь по контуру, рисованные фоны, тёплый пыльный свет.</li>
</ul>
<p><b>Свой стиль.</b> «Настроить стиль» открывает все параметры: свет на карте (плавный, ступенчатый, грани), постеризацию, пиксель, тушь и пену у берега, цвета каждого биома и воды, вид и разрешение текстур земли, деревья и постройки, небо, солнце, дымку и постобработку. Настроенный стиль сохраняется в списке; «Сохранить стиль в файл» даёт .json, которым можно поделиться, а «Загрузить стиль» добавляет чужой. В файле стиля достаточно указать <code>base</code> — встроенный стиль-основу — и только те параметры, которые меняются.</p>`,
    ],
    [
      'export',
      'Экспорт',
      `
<ul>
<li>Сверху — то, что нужно для Unity; остальное сложено под «Дополнительно» и «Настроить тайлы».</li>
<li><b>Для движка</b> — карта высот (RAW 16 бит и PNG 16 бит), маски биомов, скал, участков, рек и дорог, природная покраска, описание мира world.json и стиль (style.json с текстурами земли под стиль).</li>
<li><b>Вся карта в высоком разрешении</b> — бесшовные тайлы для стриминга с детализацией и эрозией: так карту можно пройти из края в край без потери качества.</li>
<li><b>3D-модель</b> terrain_preview.glb — быстро посмотреть в Blender, Godot или Unity.</li>
<li><b>Terrain Diffusion</b> — климатические TIFF и скрипты для нейросетевого рельефа. <b>Magna Urbis</b> — рельеф для генератора городов.</li>
<li><b>Файл проекта</b> в архиве — чтобы продолжить работу: «Открыть» принимает и сам архив. В архиве всегда есть README с описанием файлов.</li>
<li><b>Все регионы</b> — галочка под «Дополнительно» кладёт каждый регион в свою папку <code>regions/…</code> того же архива. Импортёру Unity такую папку указывают кнопкой «Папка…».</li>
<li><b>Карта картинкой (PNG)</b> — открытый вид карты в её пикселях, с реками и дорогами.</li>
</ul>`,
    ],
    [
      'unity',
      'Unity: импорт и прогулка',
      `
<ol>
<li>Один раз установите импортёр. Файл <code>Kartograf_Unity_Importer.unitypackage</code> лежит в архиве экспорта (галочка «Положить в архив импортёр для Unity»), отдельно его сохраняет кнопка «Скачать импортёр Unity» в окне «Экспорт». При открытом проекте Unity дважды щёлкните файл и нажмите Import.</li>
<li>Tools → Картограф → выберите .zip экспорта или папку с ним.</li>
<li>Для больших карт оставьте «Стриминг тайлов»: каждый тайл — своя сцена, в игре грузятся только тайлы рядом с игроком, а на горизонте остаётся лёгкий дальний план.</li>
<li>«Игрок для прогулки» добавит персонажа: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> — ходьба, <kbd>Shift</kbd> — бег, <kbd>F</kbd> — полёт, колёсико — скорость.</li>
</ol>
<p>Импортёр берёт из экспорта стиль: текстуры земли, вид деревьев и построек, воду, небо, солнце, дымку и постобработку.</p>`,
    ],
    [
      'keys',
      'Горячие клавиши',
      `
<table class="keys">
<tr><td><kbd>B</kbd></td><td>Рельеф</td><td><kbd>R</kbd></td><td>Поднять / опустить</td></tr>
<tr><td><kbd>Y</kbd></td><td>Вершина</td><td><kbd>F</kbd></td><td>Выровнять до высоты</td></tr>
<tr><td><kbd>S</kbd></td><td>Сгладить</td><td><kbd>J</kbd></td><td>Скала</td></tr>
<tr><td><kbd>X</kbd></td><td>Хребет</td><td><kbd>N</kbd></td><td>Озеро</td></tr>
<tr><td><kbd>A</kbd></td><td>Растительность</td><td><kbd>[</kbd> <kbd>]</kbd></td><td>Размер кисти меньше / больше</td></tr>
<tr><td><kbd>U</kbd></td><td>Неровность</td><td><kbd>W</kbd></td><td>Эрозия</td></tr>
<tr><td><kbd>T</kbd></td><td>Террасы</td><td><kbd>C</kbd></td><td>Обрыв</td></tr>
<tr><td><kbd>K</kbd></td><td>Каньон</td><td><kbd>G</kbd></td><td>Биом</td></tr>
<tr><td><kbd>V</kbd></td><td>Река</td><td><kbd>Z</kbd></td><td>Зона</td></tr>
<tr><td><kbd>P</kbd></td><td>Участок</td><td><kbd>D</kbd></td><td>Дорога</td></tr>
<tr><td><kbd>O</kbd></td><td>Объект</td><td><kbd>E</kbd></td><td>Удалить</td></tr>
<tr><td><kbd>M</kbd></td><td>Регион</td><td><kbd>H</kbd> или <kbd>Esc</kbd></td><td>Выбор</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd></td><td>Отменить</td><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>, <kbd>Ctrl</kbd>+<kbd>Y</kbd></td><td>Повторить</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>S</kbd></td><td>Скачать проект файлом</td><td><kbd>Delete</kbd></td><td>Удалить выбранный объект</td></tr>
<tr><td><kbd>Alt</kbd>, <kbd>Ctrl</kbd> или правая кнопка</td><td>Кисть наоборот: опустить вместо поднять (в 3D — <kbd>Ctrl</kbd>)</td><td>Средняя кнопка</td><td>Сдвиг карты</td></tr>
<tr><td><kbd>Enter</kbd></td><td>Закончить линию</td><td><kbd>Esc</kbd></td><td>Отменить черновик, закрыть окно</td></tr>
<tr><td>Пробел + мышь</td><td>Сдвиг карты</td><td><kbd>F1</kbd></td><td>Этот гайд</td></tr>
<tr><td><kbd>+</kbd> <kbd>−</kbd></td><td>Приблизить, отдалить</td><td><kbd>0</kbd></td><td>Вписать карту в экран</td></tr>
<tr><td>Два пальца на сенсорном экране</td><td>Масштаб и сдвиг</td><td><kbd>Shift</kbd>+<kbd>G</kbd></td><td>Координатная сетка, также в 3D и пешком</td></tr>
</table>
<h4>Пешком и в полёте</h4>
<table class="keys">
<tr><td><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></td><td>Идти или лететь</td><td>Мышь</td><td>Осмотреться</td></tr>
<tr><td><kbd>Shift</kbd></td><td>Бегом, в полёте — быстрее</td><td>Колёсико</td><td>Скорость</td></tr>
<tr><td><kbd>F</kbd></td><td>Взлететь или пойти пешком</td><td>Пробел</td><td>Прыжок, в полёте — выше</td></tr>
<tr><td><kbd>C</kbd></td><td>В полёте — ниже</td><td><kbd>Esc</kbd></td><td>Вернуться к виду сверху</td></tr>
</table>
<p class="tip">В эскизе свои клавиши: L суша, W вода, G хребет, V долина, K ущелье, M метка, R река, D дорога, E ластик.</p>
<p class="tip">Клавиши работают на любой раскладке, в том числе на русской: переключать язык ввода не нужно.</p>`,
    ],
    [
      'save',
      'Сохранение и настройки',
      `
<ul>
<li>Работа сохраняется в браузере автоматически и откроется при следующем запуске. Метка внизу экрана показывает состояние: «Сохраняю в браузере…», «Сохранено в браузере» или «Не сохранено в браузере». В последнем случае браузер не дал записать карту — скачайте проект файлом.</li>
<li>«Новая карта», готовые примеры и «Открыть» заменяют текущую карту вместе с регионами. Если в ней есть правки, которых нет в файле проекта, редактор сначала спросит. Заменённая карта остаётся в браузере: «Новая карта» → «Прошлые карты» (хранится пять последних; открытая карта при этом сама уходит в список).</li>
<li>«Скачать проект файлом» (<kbd>Ctrl</kbd>+<kbd>S</kbd>) — файл .kartograf.json с миром, всеми регионами и стилем. «Открыть» загружает его обратно — из файла проекта или прямо из архива экспорта.</li>
<li>⚙ <b>Настройки</b>: язык интерфейса (русский или английский), оформление интерфейса (цвета, шрифты и форма кнопок на выбор; светлое, тёмное или как в системе) и стиль карты. Язык и оформление запоминаются в этом браузере.</li>
</ul>`,
    ],
  ],

  en: [
    [
      'start',
      'Quick start',
      `
<p>Kartograf is a game map editor: you draw the relief, rivers, biomes and buildings and get a ready world for an engine — a heightmap, masks, an object description and a Unity import you can walk across from edge to edge.</p>
<ol>
<li><b>Start a map.</b> «New map» → pick a starting point: continent, archipelago, hand sketch, your own image or a ready example. Set the world width in kilometres.</li>
<li><b>Look at the screen.</b> Choose a tool and adjust its settings on the left. Switch layers on the right. Rest the pointer on a tool — the tooltip says what it does. The map opens with the «Select» tool: clicks change nothing until you pick a brush yourself.</li>
<li><b>Sculpt the relief</b> in the «Relief» tab: «Terrain» (B) sets the terrain type, «Raise / lower» (R) makes mountains and lowlands, «Erosion» (W) carves gullies and valleys.</li>
<li><b>Draw rivers</b> (V) from the mountains to the sea, add tributaries and deltas.</li>
<li><b>Paint biomes</b> (G) and mark zones (Z).</li>
<li><b>Place buildings</b> in the «Objects» tab: plots (P), roads (D), towns and objects (O).</li>
<li><b>Export</b> → «Build .zip» → in Unity: Tools → Картограф → pick the archive.</li>
<li><b>Game style</b> — optional: ⚙ «Settings» → «Map style» (realism, hand-painted, low-poly, pixel, 90s anime or your own). It can be changed at any time.</li>
</ol>
<p class="tip">Map edits are undone with <kbd>Ctrl</kbd>+<kbd>Z</kbd>. The world and every region have their own undo history. A new map and «Grid ×2» are not undone — the editor asks before them. Work is saved in the browser by itself — the mark at the bottom of the screen says so; the disk button or <kbd>Ctrl</kbd>+<kbd>S</kbd> downloads a project file.</p>`,
    ],
    [
      'screen',
      'Screen, navigation, undo',
      `
<ul>
<li><b>Top bar.</b> Click a mode or use keys 1–5 to switch views of the same project. Open the arrow next to the name to adjust world size, grid and climate. Create, open, save and export are on the right.</li>
<li><b>Left panel.</b> Choose a category, then a tool. Panel, help and settings buttons are at the bottom. Use the floating layers panel on the map to choose the base and overlays.</li>
<li><b>Sketch</b> lets you trace the world. Building the model replaces terrain. Use Diagram to place symbols, labels and routes and download a PNG. In Caves click on the surface to add tunnel points with individual depths and a shared radius. Enter finishes the route.</li>
<li><b>Long jobs</b> (erosion of the whole map, the ready examples, the model from a sketch) show their progress in the middle of the map. «Stop» breaks them off, and the map stays as it was.</li>
<li><b>Zoom</b> — the mouse wheel or the +/− buttons at the bottom right, ⤢ fits the map. <b>Pan</b> — Space + mouse, the middle button or a drag with the «Select» tool.</li>
<li><b>Select</b> (H or <kbd>Esc</kbd>) — click a settlement or an object to open its settings; the map stays where it is. The armed brush is named beside the undo buttons.</li>
<li><b>Delete</b> (E) — a click on a river, cliff, canyon (its line shows dashed), lake, zone, road, plot or object removes it. The relief they changed stays — <kbd>Ctrl</kbd>+<kbd>Z</kbd> brings it back.</li>
<li><b>Lists of what is drawn.</b> The settings of the river, road, cliff, canyon, plot, lake and zone tools end with a list of what is already drawn. Rest the pointer on a row — the object is marked on the map; ✕ deletes it. Plots, lakes and zones are renamed there too.</li>
</ul>`,
    ],
    [
      'newmap',
      'New map',
      `
<ul>
<li><b>Continent, Archipelago, Plain, Ocean</b> — quick starting points to be edited with brushes.</li>
<li><b>Hand sketch</b> — sketch land, ridges, valleys, rivers and labels, and the model builds itself (see «Hand sketch»). «Sketch: Georgia» is a ready sample sketch.</li>
<li><b>From an image</b> — a colour map (blue is water, yellow is desert, green is meadows and forests, grey and white are mountains) or a heightmap (lighter is higher). The image stays as an underlay: the ◩ button at the bottom right.</li>
<li><b>Detailed island</b> and the <b>«Rings» world</b> — ready examples.</li>
<li><b>Name</b> and <b>world width</b> are in view; the width sets the pixel size. Under «More» are the <b>drawing grid</b> (points per side: 512 is fast, 4096 is for huge worlds; it can be doubled later with «Grid ×2») and the <b>seed</b>, which picks a variant of the random relief.</li>
</ul>`,
    ],
    [
      'sketch',
      'Hand sketch',
      `
<p>Three steps above the tools: <b>1 · Sketch</b> → <b>2 · Point map</b> → <b>3 · Model</b>.</p>
<ul>
<li><b>Land</b> (L) — outline the continent and islands in one stroke, the outline closes itself. <b>Water</b> (W) — cut out bays and inland seas.</li>
<li><b>Ridge</b> (G), <b>Valley</b> (V), <b>Gorge, canyon</b> (K) — lines with a height and a label. <b>Marker</b> (M) — forest, desert, swamp, snow, lake, town; for areas, drag to set the size.</li>
<li><b>River</b> (R), <b>Road</b> (D), <b>Eraser</b> (E).</li>
<li>The point map shows how the generator understood the sketch; it also has sliders: coast raggedness, mountain height and width, valley floors, river density.</li>
<li>«Build the model» grows the relief with rivers: ridges with spurs, flat-floored valleys, a river network. «✎ Back to the sketch» returns to the drawing; rebuilding replaces the relief.</li>
</ul>`,
    ],
    [
      'relief',
      'Relief: brushes',
      `
<p>Brushes live in the «Relief» tab. All of them have <b>Size</b> and <b>Strength</b>; the right button or <kbd>Alt</kbd> does the opposite.</p>
<ul>
<li><b>Terrain</b> (B) — gradually brings the height to a terrain type: deep sea, shallows, lowland, plain, hills, plateau, mountains, high mountains.</li>
<li><b>Raise / lower</b> (R) — hold the button in place and the mountain grows while you hold; drag to get a ridge. With «Natural shape» you get spurs, saddles and valleys.</li>
<li><b>Peak</b> (Y) — one high mountain with a click: a <b>horn</b> like the Matterhorn, a <b>pyramid</b> like Tetnuldi, a <b>twin</b> summit like Ushba, a <b>volcano</b> like Elbrus or Kazbek. There are samples with the real heights; you set the height, face steepness, base width, number of faces, rotation, how rocky it is and the snow line. The peak rises from the relief around it, steep faces stay rock, gentle ground above the snow line is under glaciers. For mountains above 4 km the «Relief» brush has the «Highest peaks» type.</li>
<li><b>Flatten to height</b> (F) — plateaus, shelves on a slope, pads for towns. <kbd>Alt</kbd>+click picks the height of a point. Modes: raise and cut, raise only, cut only.</li>
<li><b>Smooth</b> (S) and <b>Roughness</b> (U) — remove seams or add small bumps.</li>
<li><b>Erosion</b> (W) — raindrops cut gullies and drop sediment; «Erode the whole map» and «Carve river valleys» work on the whole map.</li>
<li><b>Terraces</b> (T) — steps on a slope: rock steps, terraced fields.</li>
<li><b>Rock</b> (J), <b>Ridge</b> (X) — sharp relief: rock gives angular outcrops, ridge gives long crests. </li>
<li><b>After the stroke</b> — a block in the panel of every relief brush. <b>Auto-erosion</b>: when you release the button, rain passes over the edited spot and smooths the brush marks. Scree from a slope can lift a point above the height chosen in «Terrain»; turn auto-erosion off to get it exactly. The touch-up stays inside the edit: neighbouring relief does not change. <b>Manual mode</b>: strokes set heights as drawn, with no recalculation and no erosion, so rock and cliffs stay as made; while it is on, the map shows the «Manual mode» mark. Rebuilding from the sketch asks first, because it would erase these edits.</li>
<li><b>In 3D</b> the brushes work when «Edit the relief in 3D» is ticked; with <kbd>Ctrl</kbd> the brush lowers instead of raising.</li>
</ul>`,
    ],
    [
      'cliffs',
      'Cliffs and canyons',
      `
<ul>
<li><b>Cliff</b> (C) — draw the edge with clicks or by dragging, double-click or <kbd>Enter</kbd> builds it. The ticks on the line point down. «Raise the top» lifts the ground above the cliff, «Lower the bottom» drops the ground below it. «Slope» is the width of the wall, «Ledges» — how many hard beds there are.</li>
<li><b>Canyon</b> (K) — the line smooths itself into gentle bends. Start or end at an existing canyon or river — a ring appears and you get a fork: a side canyon whose floor meets the main floor exactly. «Benches» 0 — a sheer rim above scree, 2 and more — alternating cliffs and ledges, as in Utah. A river can run along the floor.</li>
</ul>`,
    ],
    [
      'water',
      'Rivers, waterfalls and lakes',
      `
<p><b>Runoff (Q).</b> Click a spring or create a network from drainage areas. Try this with carving off first. Rebuilding preserves drawn channels, springs and old terrain cuts. Use Waterfall (L) on a steep reach or recalculate falls across the map. Select a drop to zoom or inspect it in 3D. Edit the channel width in metres in either the river or waterfall list. Rebuilding the network resets widths for generated reaches.</p>
<p><b>Lake (N).</b> Enable one-click filling and pick a closed depression. The water rises to the spill point or your depth limit. The soil wetness overlay marks wet banks in turquoise.</p>
<ul>
<li><b>Lake</b> (N) — outline an area: all of it becomes a lake at the height of its lowest point. The ground inside goes under water, and around it the ground is cut back to gentle banks («Bank steepness» is in the fine settings). With «Leave the relief alone» the water covers only the low ground of the area, and the level of a finished lake is changed in the list of lakes.</li>
<li><b>River</b> (V) — place points or drag; the line smooths out with no kinks. The flow direction is found from the heights, so you can draw from either end.</li>
<li><b>Forks.</b> Bring the start or the end to an existing river — a ring labelled «tributary» or «branch» appears. That is how a network is built: the main river, tributaries, tributaries of tributaries. The «sized by the main river» checkbox picks the width by itself.</li>
<li><b>Type</b> — stream, mountain, calm, navigable or «Auto» by width and gradient. <b>Meandering</b> — from «as drawn» to meanders on the plain. «Carve the channel» cuts the channel into the relief.</li>
<li><b>Delta</b> — the number of mouths, <b>Fan</b> — how far the delta pushes into the water. A river at a sea or lake builds a fan of low land and splits into channels. «Delta at the last river» adds a delta to a river already drawn.</li>
<li>Double-click or <kbd>Enter</kbd> finishes a river, <kbd>Esc</kbd> cancels the draft.</li>
</ul>`,
    ],
    [
      'biomes',
      'Biomes and zones',
      `
<p><b>Materials.</b> Pick a style and a ground layer. Preview the colour and normals and switch to the biome brush with Paint. Style changes affect the whole project.</p>
<ul>
<li><b>Biome</b> (G) — a brush of climate and vegetation: glacier, tundra, taiga, forests, steppe, desert, savanna, rainforest, swamp, meadows. «Auto» erases what was painted — the biome then comes from latitude, height and moisture. «Transition» (in the world parameters) is the width of the soft border between biomes.</li>
<li><b>Zone</b> (Z) — outline an area with a name: a climate belt or a future game region. The zone's biome can be painted inside the outline. In the export — the zones_mask.png mask and outlines in world.json.</li>
</ul>`,
    ],
    [
      'struct',
      'Structures: plots, roads, objects',
      `
<p><b>Settlement (I).</b> Click a plot, town marker or free land. Choose a plan, density and street direction. Apply updates the plan. Variation generates another layout inside the same boundary. The buttons at the bottom of the panel show the town on the map and in 3D and save the plan as a PNG. Resident counts are estimates based on residential storeys.</p>
<ul>
<li><b>Plot</b> (P) — a pad for a quarter, fortress, village, field or quarry. The ground under it is levelled, with an embankment or a retaining wall around it.</li>
<li><b>Road</b> (D) — a line; the roadbed can cut into the slope (cuts and fills).</li>
<li><b>Object</b> (O) — city, village, castle, temple, ruins, port, tower, camp, as well as rings, arches, floating islands, oases, caves, peaks. A click places one, dragging moves it, its parameters are on the right.</li>
<li><b>Generator proposals</b> — templates and sketches mark out places for buildings by themselves. They are shown dashed in the «Objects» tab: «Add all» or one by one.</li>
<li>«Open» also takes a town JSON from Magna Urbis — the town lands on the map with its buildings, streets and walls.</li>
</ul>`,
    ],
    [
      'regions',
      'Regions',
      `
<p>A region is a detailed map of a part of the world, 1–2 m per pixel. The <b>Region</b> tool (M): drag a square on the world map, set the grid and the detail — an area opens with the relief, biomes, rivers and objects carried over. It is the place for cliffs, terraces and town quarters. «← World» goes back to the world map. Cliffs, canyons and plots are carried into a region too. A region is a separate copy: later edits to the world do not reach it. One region can be opened straight from another, and «Bring back» in the list restores a deleted region. The list of regions is at the bottom right. Good sizes: 1–4 km for a town with its surroundings, 5–10 km for a valley.</p>`,
    ],
    [
      'views',
      'Map views and map aids',
      `
<ul>
<li>For terrain choose <b>2D map</b> — the flat map from above, and <b>3D</b> — a 3D view: the left button rotates, the right one pans, the wheel zooms.</li>
<li>The mode of the flat map is chosen on the map itself, in the panel at the top right: <b>Normal</b> — heights in colour with shading in the style; <b>Relief</b> — the style's natural colours; <b>Heights</b> — a height scale (bands, smooth or grey as in the export); <b>Biomes</b> — where each biome is.</li>
<li>The chosen mode is remembered: after 3D the «2D map» button brings it back, and it opens again on the next start. In a sketch only the «Normal» mode is available.</li>
<li><b>Contours</b> with an interval from 5 to 500 m and labels; <b>Detailed</b> — when zoomed in close, shows the fine relief and erosion as in the tiled export.</li>
<li><b>Flat ground</b> — green for slopes up to 6° (villages, fields, towns), yellow for 6–12° (build on terraces).</li>
</ul>
<p><b>Coordinate grid.</b> Turn it on in the map layers, in the panel of the 3D view or with <kbd>Shift</kbd>+<kbd>G</kbd> — at once on the map, in 3D, in the caves and on foot. The red axis is x, to the east, the green one is y, the blue one in 3D is the height from sea level. The positive half of an axis is solid, the negative one dotted. Thin lines divide a cell into 4 or 5 parts, and the step follows the zoom. In 3D the grid lies on the relief and on the water.</p>
<p>⚙ «Settings» hold the step in metres, the units of the labels, what to show (axes, grid or both) and the origin. By default it is the centre of the map: x grows to the east and y to the north, west and south are negative. From the north-west corner y grows to the south. While the grid is on, the point at the bottom of the screen and the position on foot count the way it does; without the grid and in the export everything counts from the north-west corner. The grid never gets into pictures, the export or the project.</p>
<p><b>Go down to the map.</b> A button in the panel of the 3D view. Press it and click on the ground: you stand there at full height, your eyes 1.7 m above the ground, all distances are true. A second press or <kbd>Enter</kbd> takes you to the middle of the view. A measuring pole 3 m high stands in front of you to judge the size by: red and white bands of one metre, a tick every 10 cm, and each figure ends at its metre. At the bottom left are the speed, the height above the sea, the place, the distance to the point under the crosshair and the time it takes to cross the map. You can walk into a tunnel through its portal; a lamp lights up inside. Houses and walls stop you, bridges carry you, and you can pass under them; trees are not in the way. A click on the sea starts a flight above the water.</p>
<p><b>What grows and stands on the ground.</b> Close up the 3D view shows trees, bushes and grass. Their kind and density come from the biomes and vegetation zones of the map, their size is true: trees are 4 to 35 m tall. Nothing grows in water, on roads and streets, beside houses, at portals and on rock faces. The same place always has the same trees. Houses have a plinth down to the ground, town walls climb a slope in steps, roads and streets lie on the relief, bridges join both banks. Plants and materials are seen only here: they do not go into the export or the 3D model. If the computer cannot keep up, the vegetation thins out first and the relief near you stays detailed.</p>`,
    ],
    [
      'styles',
      'Game styles',
      `
<p>A style is the kind of game the map is made for. It changes how the map looks in the editor and what the engine gets: ground colours and textures, trees and buildings, water, sky, light and post-processing. The style is stored in the project and chosen in ⚙ «Settings».</p>
<ul>
<li><b>Realism</b> — natural colours, soft light, detailed textures.</li>
<li><b>Hand-painted</b> — soft brush strokes, rich colours.</li>
<li><b>Low-poly / flat</b> — facets instead of detail, flat fills.</li>
<li><b>Pixel / retro</b> — chunky pixels, a limited palette, stepped light.</li>
<li><b>90s anime (cel)</b> — cel shading with a hard shadow edge, ink outlines, painted backdrops, warm dusty light.</li>
</ul>
<p><b>Your own style.</b> «Customise style» opens every parameter: map light (smooth, stepped, facets), posterization, pixel size, ink and foam at the shore, the colour of each biome and of the water, the kind and resolution of ground textures, trees and buildings, sky, sun, haze and post-processing. A customised style is kept in the list; «Save style to a file» gives a .json to share, and «Load a style» adds someone else's. A style file only needs <code>base</code> — the built-in style it starts from — and the parameters it changes.</p>`,
    ],
    [
      'export',
      'Export',
      `
<ul>
<li>What Unity needs is on top; the rest is folded under «More» and «Tile settings».</li>
<li><b>For a game engine</b> — the heightmap (16-bit RAW and 16-bit PNG), biome, rock, plot, river and road masks, the natural colouring, the world description world.json and the style (style.json with ground textures made for the style).</li>
<li><b>The whole map in high resolution</b> — seamless tiles for streaming with detail and erosion: the map can be crossed from edge to edge with no loss of quality.</li>
<li><b>3D model</b> terrain_preview.glb — a quick look in Blender, Godot or Unity.</li>
<li><b>Terrain Diffusion</b> — climate TIFFs and scripts for neural relief. <b>Magna Urbis</b> — relief for the city generator.</li>
<li><b>The project file</b> in the archive — to carry on working: «Open» takes the archive itself as well. The archive always has a README describing the files.</li>
<li><b>All regions</b> — a checkbox under «More» puts every region into its own folder <code>regions/…</code> of the same archive. Point the Unity importer at such a folder with «Папка…».</li>
<li><b>Map as a picture (PNG)</b> — the open view of the map in its pixels, with rivers and roads.</li>
</ul>`,
    ],
    [
      'unity',
      'Unity: import and walk',
      `
<ol>
<li>Install the importer once. The file <code>Kartograf_Unity_Importer.unitypackage</code> is in the export archive (the «Put the Unity importer into the archive» checkbox), and the «Save the Unity importer» button in the «Export» window saves it on its own. With the Unity project open, double-click the file and press Import.</li>
<li>Tools → Картограф → Импорт террейна… (the importer menu is in Russian) → pick the export .zip or its folder.</li>
<li>For large maps keep «Stream tiles»: every tile is its own scene, in the game only the tiles near the player are loaded, and a light far view stays on the horizon.</li>
<li>«Walker» adds a character: <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> — walk, <kbd>Shift</kbd> — run, <kbd>F</kbd> — fly, wheel — speed.</li>
</ol>
<p>The importer takes the style from the export: ground textures, the look of trees and buildings, water, sky, sun, haze and post-processing.</p>`,
    ],
    [
      'keys',
      'Hotkeys',
      `
<table class="keys">
<tr><td><kbd>B</kbd></td><td>Relief</td><td><kbd>R</kbd></td><td>Raise / lower</td></tr>
<tr><td><kbd>Y</kbd></td><td>Peak</td><td><kbd>F</kbd></td><td>Flatten to height</td></tr>
<tr><td><kbd>S</kbd></td><td>Smooth</td><td><kbd>J</kbd></td><td>Rock</td></tr>
<tr><td><kbd>X</kbd></td><td>Ridge</td><td><kbd>N</kbd></td><td>Lake</td></tr>
<tr><td><kbd>A</kbd></td><td>Vegetation</td><td><kbd>[</kbd> <kbd>]</kbd></td><td>Brush size down / up</td></tr>
<tr><td><kbd>U</kbd></td><td>Roughness</td><td><kbd>W</kbd></td><td>Erosion</td></tr>
<tr><td><kbd>T</kbd></td><td>Terraces</td><td><kbd>C</kbd></td><td>Cliff</td></tr>
<tr><td><kbd>K</kbd></td><td>Canyon</td><td><kbd>G</kbd></td><td>Biome</td></tr>
<tr><td><kbd>V</kbd></td><td>River</td><td><kbd>Z</kbd></td><td>Zone</td></tr>
<tr><td><kbd>P</kbd></td><td>Plot</td><td><kbd>D</kbd></td><td>Road</td></tr>
<tr><td><kbd>O</kbd></td><td>Object</td><td><kbd>E</kbd></td><td>Delete</td></tr>
<tr><td><kbd>M</kbd></td><td>Region</td><td><kbd>H</kbd> or <kbd>Esc</kbd></td><td>Select</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd></td><td>Undo</td><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>, <kbd>Ctrl</kbd>+<kbd>Y</kbd></td><td>Redo</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>S</kbd></td><td>Save the project to a file</td><td><kbd>Delete</kbd></td><td>Delete the selected object</td></tr>
<tr><td><kbd>Alt</kbd>, <kbd>Ctrl</kbd> or the right button</td><td>Reverse the brush: lower instead of raise (in 3D — <kbd>Ctrl</kbd>)</td><td>Middle button</td><td>Pan the map</td></tr>
<tr><td><kbd>Enter</kbd></td><td>Finish a line</td><td><kbd>Esc</kbd></td><td>Cancel a draft, close a window</td></tr>
<tr><td>Space + mouse</td><td>Pan the map</td><td><kbd>F1</kbd></td><td>This guide</td></tr>
<tr><td><kbd>+</kbd> <kbd>−</kbd></td><td>Zoom in, zoom out</td><td><kbd>0</kbd></td><td>Fit the map to the screen</td></tr>
<tr><td>Two fingers on a touch screen</td><td>Zoom and pan</td><td><kbd>Shift</kbd>+<kbd>G</kbd></td><td>Coordinate grid, also in 3D and on foot</td></tr>
</table>
<h4>On foot and in flight</h4>
<table class="keys">
<tr><td><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></td><td>Walk or fly</td><td>Mouse</td><td>Look around</td></tr>
<tr><td><kbd>Shift</kbd></td><td>Run, fly faster</td><td>Wheel</td><td>Speed</td></tr>
<tr><td><kbd>F</kbd></td><td>Take off or go on foot</td><td>Space</td><td>Jump, higher in flight</td></tr>
<tr><td><kbd>C</kbd></td><td>Lower in flight</td><td><kbd>Esc</kbd></td><td>Back to the view from above</td></tr>
</table>
<p class="tip">The sketch has keys of its own: L land, W water, G ridge, V valley, K gorge, M marker, R river, D road, E eraser.</p>
<p class="tip">The keys work on any keyboard layout, Russian included: there is no need to switch the input language.</p>`,
    ],
    [
      'save',
      'Saving and settings',
      `
<ul>
<li>Work is saved in the browser automatically and opens again next time. The mark in the status bar shows the state: «Saving in the browser…», «Saved in the browser» or «Not saved in the browser». The last one means the browser refused to store the map — download the project as a file.</li>
<li>«New map», the ready examples and «Open» replace the current map together with its regions. If it has edits that are in no project file, the editor asks first. The replaced map stays in the browser: «New map» → «Earlier maps» (the last five are kept; the open map then goes into the list itself).</li>
<li>«Download the project as a file» (<kbd>Ctrl</kbd>+<kbd>S</kbd>) — a .kartograf.json file with the world, all regions and the style. «Open» loads it back — from a project file or straight from an export archive.</li>
<li>⚙ <b>Settings</b>: the interface language (Russian or English), the look of the interface (a choice of colours, fonts and button shapes; light, dark or as in the system) and the map style. The language and the look are remembered in this browser.</li>
</ul>`,
    ],
  ],
};
/*I18N-SKIP-END*/
// which part of the guide explains a tool
const GUIDE_FOR = {
  town: 'struct',
  runoff: 'water',
  falls: 'water',
  materials: 'biomes',
  peak: 'relief',
  terrain: 'relief',
  raise: 'relief',
  rock: 'relief',
  ridge: 'relief',
  flatten: 'relief',
  smooth: 'relief',
  rough: 'relief',
  erode: 'relief',
  terrace: 'relief',
  cliff: 'cliffs',
  canyon: 'cliffs',
  biome: 'biomes',
  zone: 'biomes',
  river: 'water',
  lake: 'water',
  veg: 'biomes',
  plot: 'struct',
  road: 'struct',
  poi: 'struct',
  erase: 'screen',
  hand: 'screen',
  region: 'regions',
};
let guideSec = 'start';
function renderGuide() {
  const secs = GUIDE[lang()] || GUIDE.ru,
    nav = $('guideNav'),
    txt = $('guideText');
  nav.innerHTML = '';
  for (const [id, title] of secs) {
    const b = document.createElement('button');
    b.textContent = title;
    b.setAttribute('aria-current', String(id === guideSec));
    b.onclick = () => {
      guideSec = id;
      renderGuide();
      txt.scrollTop = 0;
    };
    nav.appendChild(b);
  }
  const s = secs.find((q) => q[0] === guideSec) || secs[0];
  txt.innerHTML = '<h4>' + s[1] + '</h4>' + s[2];
  $('guideTitle').textContent = lang() === 'en' ? 'Guide' : 'Гайд';
}
function openGuide(sec) {
  if (!sec && ['atlas', 'caves'].includes(space)) sec = 'screen';
  if (sec) guideSec = sec;
  else if (tool && tool.startsWith('sk_')) guideSec = 'sketch';
  renderGuide();
  openModal('guideModal');
}
$('helpBtn').onclick = () => openGuide();
$('toolHelp').onclick = () =>
  openGuide(tool.startsWith('sk_') ? 'sketch' : GUIDE_FOR[tool] || 'start');
i18nHooks.push(() => {
  if (!$('guideModal').hidden) renderGuide();
  if (!$('setModal').hidden) {
    styleCards();
    if (!$('stEditor').hidden) styleEditor();
  }
  $('setLang').value = lang();
});

let newTpl = 'continent';
$('tplOpts')
  .querySelectorAll('.opt')
  .forEach(
    (b) =>
      (b.onclick = () => {
        newTpl = b.dataset.tpl;
        $('tplOpts')
          .querySelectorAll('.opt')
          .forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        $('imgFields').hidden = newTpl !== 'image';
        $('newGrid').hidden = newTpl === 'island' || newTpl === 'rings' || newTpl === 'georgia';
      }),
  );
$('imgMode').onchange = () => {
  const hm = $('imgMode').value === 'height';
  document.querySelectorAll('.hmOnly').forEach((el) => (el.hidden = !hm));
  $('imgHint').hidden = hm;
};
$('newBtn').onclick = () => {
  $('newName').value = tr('Новый мир');
  $('newKm').value = docs.world ? docs.world.km : 40;
  $('prevRow').hidden = true;
  openModal('newModal');
  renderKept();
};
// the maps replaced earlier and kept in this browser: open one (the current map takes its place) or drop it
async function renderKept() {
  const list = await keptList(),
    box = $('keptList');
  box.innerHTML = '';
  $('prevRow').hidden = !list.length;
  for (const e of list) {
    const el = document.createElement('div');
    el.className = 'reg';
    el.innerHTML =
      '<b data-noi18n></b><button class="btn small" data-kopen>Открыть</button><button class="btn small danger" data-kdel aria-label="Удалить из списка">✕</button><small data-noi18n></small>';
    el.querySelector('b').textContent = e.name;
    el.querySelector('small').textContent =
      new Date(e.at).toLocaleString(lang() === 'en' ? 'en-GB' : 'ru-RU', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }) + (e.N ? ` · ${e.N}²` : '');
    el.querySelector('[data-kopen]').onclick = async () => {
      closeModals();
      await openKept(e.key);
    };
    el.querySelector('[data-kdel]').onclick = async () => {
      await dropKept(e.key);
      renderKept();
    };
    box.appendChild(el);
  }
}
$('newCreate').onclick = async () => {
  const size = +$('newSize').value,
    km = clamp(+$('newKm').value || 40, 0.5, 5000),
    seed = clamp(+$('newSeed').value || 1, 1, 999999),
    name = $('newName').value || 'Новый мир';
  const img = newTpl === 'image' ? $('imgFile').files[0] : null;
  if (newTpl === 'image' && !img) {
    toast('Выберите картинку');
    return;
  }
  // a height map is read before anything is replaced, so a picture that fails to load leaves the open map as it was
  let hm = null;
  if (img && $('imgMode').value === 'height') {
    try {
      hm = await heightsFromImage(img, size, +$('imgMin').value, +$('imgMax').value);
    } catch {
      toast('Не удалось прочитать картинку');
      return;
    }
  }
  if (!(await replaceOk())) return;
  if (newTpl === 'island') {
    closeModals();
    await runIslandDemo();
    return;
  }
  if (newTpl === 'rings') {
    closeModals();
    await runRingsWorld();
    return;
  }
  if (newTpl === 'georgia') {
    closeModals();
    newGeorgiaSketch();
    return;
  }
  if (newTpl === 'sketch') {
    closeModals();
    newSketchWorld(size, km, seed, name);
    return;
  }
  if (img && !hm) {
    closeModals();
    await runColorImage(img, size, km, seed, name);
    return;
  }
  const W = newDoc('world');
  Object.assign(W, {name, N: size, km, seed, latN: 55, latS: 40});
  active = null;
  mirror(W);
  if (hm) {
    elev = hm;
    biome = new Uint8Array(N * N);
  } else generate(newTpl, seed);
  rivers = [];
  roads = [];
  pois = [];
  cliffs = [];
  canyons = [];
  plots = [];
  zones = [];
  towns = [];
  proposals = [];
  sketch = null;
  saveActive();
  docs.world = W;
  docs.regions = [];
  active = null;
  activate(W);
  $('banner').hidden = true;
  closeModals();
  scheduleSave();
  toast('Карта создана');
};
async function heightsFromImage(file, size, hmin, hmax) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = url;
    });
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, size, size);
    const d = g.getImageData(0, 0, size, size).data;
    const out = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) {
      const v = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
      out[i] = lerp(hmin, hmax, v);
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
$('regCreate').onclick = () => {
  if (!pendingRect) return;
  const rect = pendingRect;
  const name = $('regName').value || `Регион ${docs.regions.length + 1}`;
  const size = +$('regSize').value;
  const amp = clamp(+$('regDetail').value || 0, 0, 200);
  const doErode = $('regErode').checked;
  closeModals();
  $('regCreate').disabled = true;
  toast(size > 1024 ? 'Создаю регион 2048×2048 — это займёт несколько секунд…' : 'Создаю регион…');
  setTimeout(async () => {
    try {
      createRegion(rect, name, size, amp);
      if (doErode) {
        await erodeAll();
        undoStack.length = 0;
        updUndo();
      }
      toast('Регион создан');
    } finally {
      $('regCreate').disabled = false;
    }
  }, 40);
};
const fmtMB = (b) =>
  b >= 1073741824
    ? (b / 1073741824).toFixed(1) + ' ГБ'
    : Math.max(1, Math.round(b / 1048576)) + ' МБ';
const fmtTime = (s) =>
  s < 90
    ? Math.max(5, Math.round(s / 5) * 5) + ' с'
    : s < 5400
      ? Math.round(s / 60) + ' мин'
      : (s / 3600).toFixed(1) + ' ч';
// eslint-disable-next-line prefer-const -- assigned in ground-textures.js, which shares this scope
let AMP_RATE = 1.6e6; // fine cells per second per worker, measured on the last run
/** Tile counts per side that the hi-res export offers for the open map, with their metres per point. */
function exportTileChoices(tileRes) {
  const size = meta.km * 1000,
    choices = [];
  for (let tiles = 1; tiles <= 24; tiles++) {
    const G = tiles * (tileRes - 1) + 1,
      mOut = size / (G - 1);
    if (mOut < 0.25 || G > 40000) break;
    // coarser than the map itself: pointless, unless nothing else is left
    if (mOut > mppNow() * 1.01 && tiles > 1) continue;
    choices.push({tiles, G, mOut});
  }
  return choices.length ? choices : [{tiles: 1, G: tileRes, mOut: size / (tileRes - 1)}];
}
/**
 * The grid of the hi-res export of the open map: what the dialog shows, or its default before the first opening.
 * Dialog, export and 3D all take it from here.
 * @returns {{tileRes: number, tiles: number, G: number, mOut: number}}
 */
function exportLattice() {
  const tileRes = +$('exTile').value,
    chosen = +$('exTiles').value,
    choices = exportTileChoices(tileRes);
  const kept = choices.find((c) => c.tiles === chosen);
  if (kept) return {tileRes, ...kept};
  // near a sixteenth of a map cell, within 2..8 m, in an archive of reasonable size
  const target = clamp(mppNow() / 16, 2, 8),
    fits = choices.filter((c) => c.G * c.G * 2 * 0.62 < 6.5e8 || c.tiles === 1),
    miss = (c) => Math.abs(Math.log(c.mOut / target));
  const best = (fits.length ? fits : choices).reduce((a, b) => (miss(b) < miss(a) ? b : a));
  return {tileRes, ...best};
}
function hiResOptions() {
  const {tileRes, tiles} = exportLattice();
  $('exTiles').innerHTML = exportTileChoices(tileRes)
    .map(
      (c) =>
        `<option value="${c.tiles}">${c.tiles} × ${c.tiles} — ${fmtLen(c.mOut)} на точку</option>`,
    )
    .join('');
  $('exTiles').value = String(tiles);
}
function updateHiInfo() {
  const on = $('exHi').checked;
  $('exHiBox').hidden = !on;
  $('exRes').disabled = on;
  if (!on) return;
  const {tileRes: R, tiles: T, G, mOut: mo} = exportLattice(),
    fineCells = G * G + ampLevelCells(mo);
  const workers = AMP.ok === false ? 1 : clamp((navigator.hardwareConcurrency || 4) - 1, 1, 8),
    bytes = G * G * 2 * 0.62 + 40e6,
    secs = (fineCells * 1.42) / (AMP_RATE * workers) + (G * G) / 6e7;
  $('exHiInfo').textContent =
    `Итог ${G.toLocaleString('ru')} × ${G.toLocaleString('ru')} точек, ${fmtLen(mo)} на точку (в ${(mppNow() / mo).toFixed(1)} раза подробнее карты), ${T * T} ${plural(T * T, 'тайл', 'тайла', 'тайлов')} ${R}². Архив ≈ ${fmtMB(bytes)}, сборка ≈ ${fmtTime(secs)}.` +
    (bytes > 1.8e9 ? ' Архив больше 1,8 ГБ: распакуйте его и укажите импортёру папку.' : '') +
    ' Детали и эрозия видны в редакторе при сильном приближении — так же они лягут в экспорт.';
  $('exPx').value = fmtLen(mo);
}
/** Says so when the export does not carry the relief that the 3D view shows. */
function updateReliefNotice() {
  const {mOut} = exportLattice(),
    isPlain = !$('exHi').checked,
    hasRegions = !isRegion() && docs.regions.length > 0 && $('exRegions').checked;
  $('exRelief').hidden = !$('exEngine').checked || (!isPlain && !hasRegions);
  $('exReliefOn').hidden = !isPlain || $('exHi').disabled;
  if ($('exRelief').hidden) return;
  const shown = `3D показывает рельеф ${fmtSpacing(mOut)} на точку.`,
    plain = fmtSpacing((meta.km * 1000) / (+$('exRes').value - 1));
  const regionStep = () => {
    const steps = docs.regions.map((region) => {
      const place = {isRegion: true, gridN: region.N};
      return (region.km * 1000) / (exportTargetResolution($('exTarget').value, place) - 1);
    });
    return fmtSpacing(Math.max(...steps));
  };
  const carried = isPlain
    ? `Этот экспорт — ${plain} на точку, сглаженный.`
    : `Регионы в этом архиве — до ${regionStep()} на точку, сглаженные.`;
  $('exReliefText').textContent = `${tr(shown)} ${tr(carried)}`;
}
let exHiUser = null;
$('exHi').onchange = () => {
  exHiUser = $('exHi').checked;
  updateHiInfo();
  updateReliefNotice();
};
$('exReliefOn').onclick = () => $('exHi').click();
$('exRegions').addEventListener('change', updateReliefNotice);
$('exEngine').addEventListener('change', updateReliefNotice);
$('exTile').onchange = () => {
  hiResOptions();
  updateHiInfo();
  updateReliefNotice();
};
$('exTiles').onchange = () => {
  updateHiInfo();
  updateReliefNotice();
};
['exDet', 'exEro'].forEach(
  (id) =>
    ($(id).oninput = () => {
      const v = +$(id).value;
      $(id + '-o').textContent = '×' + v.toFixed(1);
      AMPSET[id === 'exDet' ? 'detail' : 'erosion'] = v;
      dpStop();
      DP.first = null;
      DP.ver = -1;
      needsDraw = true;
    }),
);
function updateExportInfo() {
  const M = +$('exRes').value;
  const model = +$('exModel').value;
  const cells = clamp(+$('exCells').value || 2, 2, 512);
  $('exPx').value = fmtLen((meta.km * 1000) / (M - 1));
  updateHiInfo();
  updateReliefNotice();
  const px = cells * 256;
  $('exTDInfo').textContent =
    `Ячейка ≈ ${TD_CELL_KM[model]} км. На выходе ≈ ${px}×${px} px по ${model} м (≈ ${((px * model) / 1000).toFixed(0)} км). Для вашего мира реалистично ${tdCellsAuto(model)} ячеек.`;
}
$('exportBtn').onclick = () => {
  $('exStyle').textContent =
    `Стиль карты: ${styleName(STYLE)} — текстуры земли, деревья, постройки, вода и небо в движке будут в этом стиле. Сменить — ⚙ Настройки.`;
  const reg = isRegion();
  $('tdSet').hidden = reg;
  $('tdRegionNote').hidden = !reg;
  $('exRegionsRow').hidden = reg || !docs.regions.length;
  $('expTitle').textContent = reg ? `Экспорт региона «${meta.name}»` : 'Экспорт мира';
  if (reg) {
    const want = N >= 2048 ? '2049' : N >= 1024 ? '1025' : '513';
    $('exRes').value = want;
  }
  if (exHiUser === null) $('exHi').checked = !reg && N >= 512;
  $('exCells').value = tdCellsAuto(+$('exModel').value);
  hiResOptions();
  updateExportInfo();
  $('exProgress').textContent = '';
  openModal('exportModal');
};
['exRes', 'exCells'].forEach((id) => $(id).addEventListener('input', updateExportInfo));
$('exModel').onchange = () => {
  $('exCells').value = tdCellsAuto(+$('exModel').value);
  updateExportInfo();
};
function parseSnr(s) {
  const p = s.split(',').map((x) => +x.trim());
  if (p.length !== 5 || p.some((v) => !isFinite(v) || v <= 0)) return null;
  return p.join(',');
}
$('exGo').onclick = async () => {
  const opt = {
    engine: $('exEngine').checked,
    glb: $('exGlb').checked,
    td: $('exTD').checked && !isRegion(),
    project: $('exProject').checked,
    mu: $('exMU').checked,
    res: +$('exRes').value,
    model: +$('exModel').value,
    cells: clamp(+$('exCells').value || 2, 2, 512),
    snr: parseSnr($('exSnr').value),
    hires: $('exEngine').checked && $('exHi').checked,
    tileRes: +$('exTile').value,
    tiles: +$('exTiles').value,
    regions: $('exRegions').checked && !isRegion() && $('exEngine').checked,
    importer: $('exImporter').checked,
  };
  opt.target = $('exTarget').value;
  if (!opt.engine && !opt.glb && !opt.td && !opt.project && !opt.mu) {
    $('exProgress').textContent = 'Отметьте хотя бы один пункт.';
    return;
  }
  if (opt.td && !opt.snr) {
    $('exProgress').textContent = 'Строгость: нужно 5 положительных чисел через запятую.';
    return;
  }
  const locked = ['exGo', 'exDet', 'exEro']; // the relief must not change under the export
  locked.forEach((id) => {
    $(id).disabled = true;
  });
  exportCancel = false;
  $('exStop').hidden = !opt.hires;
  try {
    const out = await buildExport(opt, (msg) => ($('exProgress').textContent = msg));
    $('exProgress').textContent = `Готово: ${out.names.length} файлов, ${fmtMB(out.blob.size)}.`;
    await offerFile(out.filename, out.blob);
  } catch (e) {
    $('exProgress').textContent = exportCancel
      ? 'Сборка остановлена.'
      : `Ошибка экспорта: ${e?.message || e}`;
  } finally {
    locked.forEach((id) => {
      $(id).disabled = false;
    });
    $('exStop').hidden = true;
  }
};
let exportCancel = false;
$('exImpGet').onclick = () =>
  offerFile(UNITY_PKG_NAME, new Blob([unityPackage()], {type: 'application/octet-stream'}));
$('exPng').onclick = async () => {
  if (space === 'atlas') {
    printAtlas();
    return;
  }
  $('exPng').disabled = true;
  try {
    await offerFile(`${slug(meta.name)}_${view === '3d' ? 'map' : view}.png`, await mapPicture());
  } finally {
    $('exPng').disabled = false;
  }
};
// Terrain Diffusion strictness: five sliders write the comma-separated value its scripts take
{
  const names = ['Рельеф', 'Температура', 'Сезонность температуры', 'Осадки', 'Сезонность осадков'],
    vals = $('exSnr').value.split(',').map(Number);
  const rows = names.map((nm, k) =>
    sliderRow(
      nm,
      'exSnr' + k,
      0.2,
      3,
      0.1,
      vals[k],
      (v) => v.toFixed(1),
      (v) => {
        vals[k] = v;
        $('exSnr').value = vals.map((x) => x.toFixed(1)).join(',');
      },
    ),
  );
  $('exSnrRows').innerHTML = rows.map((r) => r.html).join('');
  rows.forEach((r) => r.bind());
}
$('exStop').onclick = () => {
  exportCancel = true;
  // the export works at priority 0; the preview and 3D go on, also with tiles that it shared
  ampCancel((job) => job.priority === 0, true);
  $('exProgress').textContent = 'Останавливаю…';
};
async function saveProject() {
  const ok = await offerFile(
    `${slug(docs.world.name)}.kartograf.json`,
    JSON.stringify(serializeProject()),
  );
  if (ok) {
    fileDirty = false;
    autosave();
  } // the browser copy remembers that a file holds these edits
  return ok;
}
$('saveBtn').onclick = saveProject;
$('saveBtn').title = 'Скачать проект файлом (Ctrl+S)';
$('openBtn').onclick = () => $('openFile').click();
$('openBtn').title =
  'Открыть проект Картографа (файл .kartograf.json или архив экспорта) или город из Magna Urbis';
$('openFile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    // an export archive is opened as well: the project file is taken out of it
    const head = new Uint8Array(await f.slice(0, 2).arrayBuffer()),
      data =
        head[0] === 0x50 && head[1] === 0x4b ? await projectFromZip(f) : JSON.parse(await f.text());
    if (data && data.format === 'magna-urbis-world') {
      const r = importMagnaUrbis(data);
      setTab('struct');
      if (!showStruct) $('showStruct').click();
      toast(
        `Город из Magna Urbis: ${r.buildings} зданий${r.scaled ? ` — карта города ${fmtLen(r.size)} не совпала с этой, поставил в центр в натуральную величину` : ''}`,
      );
      return;
    }
    const p = parseProject(data); // a wrong or damaged file fails here, before the open map is touched
    if (!(await replaceOk())) return;
    openProject(p);
    $('banner').hidden = true;
    scheduleSave();
    fileDirty = false;
    toast('Проект открыт');
  } catch (err) {
    toast(err && err.message ? err.message : 'Не удалось открыть файл');
  }
};
