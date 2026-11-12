# Картограф — заметки для работы с кодом

Редактор карт для игровых миров в одной HTML-странице (vanilla JS, без фреймворков) плюс импортёр для Unity (C#). Пользователь пишет по-русски; отвечать по-русски.

## Сборка и проверка

- `npm run build` → `dist/kartograf.html` (публикуется в Claude как артефакт) и `dist/index.html` (standalone).
- `npm run dev` → http://localhost:5173, сборка на каждый запрос, автоперезагрузка.
- `npm run i18n` → должно быть «every interface string has an English translation».
- `npm test` → Playwright-сценарии из `tests/cases/`; `node tests/run.js <case…>` — выборочно; `--all` — с долгими экспортами.
- `npm run unity` → `dist/Kartograf_Unity_Importer.unitypackage`.

После изменения кода: `npm run build` (проверяет синтаксис и показывает файл:строку ошибки), затем тесты тех частей, что затронуты. После изменения отрисовки или экспорта — посмотреть скриншоты в `tests/out/`.

## Как устроен код

- `src/index.html` — шаблон: строка `@include <путь>` заменяется файлом из `src/`. Порядок `@include js/…` = порядок кода.
- Все `src/js/*.js` склеиваются внутрь одной функции `(() => { 'use strict'; … })()`. Это не модули: общая область видимости, без import/export. Объявления `function` поднимаются на весь скрипт; `const`/`let` верхнего уровня доступны только после выполнения своего файла.
- Каждый файл начинается заголовком `/* ================= Название ================= */`.
- `/*@inline:assets/файл*/''` — сборка подставляет data:-URL файла (так вшита карта «Колец»).
- Словарь перевода вставляется между `/*I18N-DATA-BEGIN*/` и `/*I18N-DATA-END*/` в `src/js/03-i18n.js` — в исходниках этот блок пустой, не заполнять руками.
- Карта: квадратная сетка `N×N`, `elev` (Float32Array, метры), `biome` (Uint8Array, индекс в `BIOMES`); `mppNow()` — метров на пиксель. Документы `docs.world` и `docs.regions[]`; переключение — `saveActive()` и `activate(doc)` (`src/js/20-regions.js`).
- После изменения рельефа: `markDirty(x0, y0, x1, y1)`, `scheduleSave()`; перед изменением — `pushUndo()`.
- Хуки для тестов: `window.__kartograf` в `src/js/39-boot.js` (setTool, setTab, setStyle, setLang, peakAt, dabAt, buildExport, styleFiles, screenOf, elevAt, openGuide, openSettings…). Новым функциям, которые стоит проверять в тестах, добавляйте хук туда.

## Интерфейс и перевод

- Тексты интерфейса пишутся по-русски прямо в коде (строки, шаблоны, разметка). Английский — через словарь `tools/i18n/en.tsv` (`русский<TAB>English`, плейсхолдеры `{0}`, `{1}` для частей шаблона). Новые строки — в конец файла.
- В рантайме переводится то, что попало в DOM и на canvas (`tr`, `trAny`, MutationObserver). Числа с единицами (`км`, `м`, `°`) переводятся сами.
- `data-noi18n` — не переводить (пользовательские названия). `/*I18N-SKIP-BEGIN*/…/*I18N-SKIP-END*/` — двуязычные блоки (гайд `GUIDE`, `STYLE_PRESETS`), извлечение строк их пропускает.
- Новый инструмент: запись в `TOOLS`, иконка и панель — в `src/js/21-tools-ui.js`, обработчик в `23-pointer.js`, клавиша в `24-keyboard.js`, раздел гайда на обоих языках в `34-guide.js` (`GUIDE_FOR`), строки в `en.tsv`.
- Язык хранится в `localStorage['kartograf.lang']` (по умолчанию `ru`), свои стили — в `localStorage['kartograf.styles']`, карта — в IndexedDB `kartograf`.

## Ограничения страницы (она публикуется артефактом в Claude)

- Внешние скрипты — только three.js r128 с cdnjs (`https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js`), шрифты — Google Fonts. Остальное — внутри страницы.
- Сохранение файлов: `offerFile(name, data)` — в Claude через `window.claude.use('downloads')`, вне Claude — обычной загрузкой браузера.
- Итоговая страница должна оставаться одним файлом до 16 МБ (сейчас ≈ 0,7 МБ).

## Стиль кода

- Комментарии по-английски: что делает код и почему, без истории правок.
- Компактный стиль, как в существующих файлах: отступ 2 пробела, `const`/`let`, стрелочные функции, точки с запятой ставятся.
- Без новых зависимостей в рантайме. В `devDependencies` — только инструменты сборки и тестов.

## Unity

- `unity/Assets/Kartograf/Editor` — импортёр (`KartografWindow` — окно Tools → Картограф, `KartografImporter` — разбор архива и сборка сцены, `KartografStyle` — стиль из `engine/style/style.json`, `KartografAssets` — меши и материалы, `KartografIO`, `KartografData` — формат).
- `Runtime/` — `KartografStreamer` (тайлы), `KartografWalker` (игрок), `KartografPixelate`.
- `Shaders/` — `Kartograf/Toon` (URP, обводка по UV3), `Kartograf/SkyGradient`.
- Каждому файлу и папке нужен `.meta` с уникальным guid, иначе `pack-unity.js` их пропустит.
- Формат экспорта (`engine/world.json`, тайлы высот, маски биомов, `engine/style/`) описан в README, который Картограф кладёт в архив: функции `readme`/`readmeEn` в `src/js/30-ground-textures.js` (там же `buildExport`). Меняя формат, правьте обе стороны и README.
