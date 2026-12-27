/* ================= The project as a file ================= */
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
