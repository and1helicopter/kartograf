/* ================= Export: what the archive will contain ================= */
/** Rows of the summary: a name and the file or folder of the archive that holds it. */
function exportContents() {
  const opt = exportOptionsNow();
  const state = territoryState();
  const rows = opt.engine || opt.glb ? packageRows(opt, state) : [];
  if (opt.engine && opt.importer) rows.push(['Импортёр для Unity', UNITY_PKG_NAME]);
  if (opt.td) rows.push(['Набор для Terrain Diffusion', 'terrain_diffusion/']);
  if (opt.mu && opt.packages !== 'separate') rows.push(['Рельеф для Magna Urbis', 'magna_urbis/']);
  if (opt.project) rows.push(['Файл проекта', '.kartograf.json']);
  return rows;
}
const hasObjectsToBuild = (maps) =>
  maps.some(
    ({lists: {placed, roads, vegZones: groves}}) =>
      placed.length ||
      roadBridges(roads).length ||
      groves.some((zone) => groveOf(zone)?.rules.fill),
  );
/** Whether some grove goes plant by plant or has plants put by hand. */
const hasPlantsToGrow = (maps) =>
  maps.some(
    ({lists: {vegZones: groves}, doc}) =>
      groves.some((zone) => handPlants(zone).length) ||
      grovesInPlace(groves, doc, {engine: true, target: 'unity'}).some((zone) => groveOf(zone)),
  );
/** What one package holds and where several of them lie. */
function packageRows(opt, state) {
  const rows = [];
  const isSeparate = opt.packages === 'separate';
  if (isSeparate) {
    const count = state.regions.length || state.shapes.length;
    rows.push([`Отдельных пакетов: ${count}`, 'regions/']);
  }
  if (opt.engine) {
    if (opt.hires) {
      const {tileRes, tiles} = exportLattice();
      rows.push([`Тайлы высот: ${tiles * tiles} × ${tileRes}²`, 'heightmap_tiles/']);
    } else if (isSeparate) rows.push(['Карта высот каждого пакета', 'heightmap_*.r16']);
    else rows.push([`Карта высот ${opt.res} × ${opt.res}`, `heightmap_${opt.res}.r16`]);
    rows.push(['Маски биомов, скал, воды и дорог', '*_mask.png']);
    rows.push(['Реки, дороги и объекты в метрах', 'world.json']);
    const maps = isInObjectsFile(opt) ? packedMaps(opt, state) : [];
    if (hasObjectsToBuild(maps)) rows.push(['Размещённые объекты и мосты дорог', OBJECTS_FILE]);
    if (hasPlantsToGrow(maps)) rows.push(['Растения рощ на своих местах', PLANTS_FILE]);
    rows.push([`Стиль «${tr(styleName(STYLE))}»`, 'style/']);
    if (opt.regions) rows.push([`Регионов: ${exportedRegions().length}`, 'regions/']);
  }
  if (opt.glb) rows.push(['3D-модель рельефа', 'terrain_preview.glb']);
  return rows;
}

const TERRITORY_FACTS = {
  open: () => 'Открытый регион',
  world: () => 'Весь мир',
  areas: ({shapes}) => `${tr('Области')}: ${shapes.length}`,
  regions: ({regions}) => `${tr('Регионы')}: ${regions.length}`,
  outline: () => 'Свой контур',
};
function exportFacts() {
  const state = territoryState();
  const opt = exportOptionsNow();
  const isOne = opt.packages !== 'separate';
  const facts = [['Территория', state.block || TERRITORY_FACTS[state.kind](state)]];
  if (isOne && !state.block) {
    const size = fmtLen(packageSideM(state));
    facts.push([isPartOfWorld(state) ? 'Квадрат вокруг неё' : 'Размер карты', `${size} × ${size}`]);
    if (opt.engine) facts.push(['Точка высот', $('exPx').value]);
  }
  facts.push(['Пакет', packageModeFact(opt)]);
  const {objects, regions} = countExcluded();
  if (objects) facts.push(['Не выгружается объектов', String(objects)]);
  if (regions && (opt.regions || !exportedRegions().length))
    facts.push(['Не выгружается регионов', String(regions)]);
  return facts;
}

function syncExportSummary() {
  const facts = exportFacts().flatMap(([name, value]) => {
    const term = document.createElement('dt');
    const data = document.createElement('dd');
    term.textContent = name;
    data.textContent = value;
    return [term, data];
  });
  $('exFacts').replaceChildren(...facts);
  const rows = exportContents().map(([name, file]) => {
    const row = document.createElement('li');
    const place = document.createElement('code');
    row.textContent = name;
    place.textContent = file;
    row.append(place);
    return row;
  });
  if (!rows.length) {
    const row = document.createElement('li');
    row.textContent = 'Отметьте хотя бы один пункт.';
    rows.push(row);
  }
  $('exContents').replaceChildren(...rows);
  setHidden($('exExcluded'), !countExcluded().objects);
  syncOmittedNotice();
  syncExportParts();
  syncCheckSummary();
}
$('exportModal').addEventListener('change', () => {
  updateExportInfo();
  syncExportSummary();
});
i18nHooks.push(() => {
  if ($('exportModal').hidden) return;
  updateExportInfo();
  syncExportSummary();
});
