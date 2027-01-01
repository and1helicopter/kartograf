/* ================= Export: what the archive will contain ================= */
/** Rows of the summary: a name and the file or folder of the archive that holds it. */
function exportContents() {
  const isOn = (id) => $(id).checked;
  const rows = [];
  if (isOn('exEngine')) {
    if (isOn('exHi')) {
      const {tileRes, tiles} = exportLattice();
      rows.push([`Тайлы высот: ${tiles * tiles} × ${tileRes}²`, 'heightmap_tiles/']);
    } else {
      rows.push([
        `Карта высот ${$('exRes').value} × ${$('exRes').value}`,
        `heightmap_${$('exRes').value}.r16`,
      ]);
    }
    rows.push(['Маски биомов, скал, воды и дорог', '*_mask.png']);
    rows.push(['Реки, дороги и объекты в метрах', 'world.json']);
    rows.push([`Стиль «${tr(styleName(STYLE))}»`, 'style/']);
    if (isOn('exImporter')) rows.push(['Импортёр для Unity', UNITY_PKG_NAME]);
    if (isOn('exRegions') && !isRegion() && exportedRegions().length) {
      rows.push([`Регионов: ${exportedRegions().length}`, 'regions/']);
    }
  }
  if (isOn('exGlb')) rows.push(['3D-модель рельефа', 'terrain_preview.glb']);
  if (isOn('exTD') && !isRegion()) rows.push(['Набор для Terrain Diffusion', 'terrain_diffusion/']);
  if (isOn('exMU')) rows.push(['Рельеф для Magna Urbis', 'magna_urbis/']);
  if (isOn('exProject')) rows.push(['Файл проекта', '.kartograf.json']);
  return rows;
}

function exportFacts() {
  const size = fmtLen(meta.km * 1000);
  const facts = [['Размер карты', `${size} × ${size}`]];
  if ($('exEngine').checked) facts.push(['Точка высот', $('exPx').value]);
  const {objects, regions} = countExcluded();
  if (objects) facts.push(['Не выгружается объектов', String(objects)]);
  if (regions && ($('exRegions').checked || !exportedRegions().length))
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
}
$('exportModal').addEventListener('change', syncExportSummary);
i18nHooks.push(() => {
  if ($('exportModal').hidden) return;
  updateExportInfo();
  syncExportSummary();
});
