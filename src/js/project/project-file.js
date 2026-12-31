/* ================= Opening a project: a file with its handle, a file of the usual input, an archive ================= */
/**
 * «Открыть…»: where the browser gives a handle, the file becomes the place of the project.
 * @param {?object} [broken] the link whose file the person looks for
 * @returns {Promise<boolean>} whether a project was opened; the usual input of a file does not tell
 */
async function openProjectFile(broken = null) {
  if (!hasPicker('open')) {
    $('openFile').click();
    return false;
  }
  try {
    const {handle, isRefused} = await pickFromDisk('open', {multiple: false});
    if (isRefused) $('openFile').click();
    if (!handle) return false;
    const place = {kind: 'file', name: handle.name, handle};
    place.key = await keyOfPlace(place);
    return await readProjectFile(await handle.getFile(), place, broken);
  } catch (error) {
    toast(OPEN_PROBLEMS[causeOfFailure(error)]);
    return false;
  }
}
$('openFile').onchange = async ({target}) => {
  const [file] = target.files;
  target.value = '';
  if (file) await readProjectFile(file);
};

/** An export archive is opened as well: the project file is taken out of it. */
async function contentsOfFile(file) {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const isArchive = head[0] === 0x50 && head[1] === 0x4b;
  return {isArchive, data: isArchive ? await projectFromZip(file) : JSON.parse(await file.text())};
}

/**
 * @param {File} file
 * @param {SavePlace} [from] where a handle has come from
 * @param {?object} [broken] see `openProjectFile`
 * @returns {Promise<boolean>} whether a project was opened
 */
async function readProjectFile(file, from, broken) {
  try {
    const {data, isArchive} = await contentsOfFile(file);
    if (data?.format === 'magna-urbis-world') {
      importTown(data);
      return false;
    }
    const project = parseProject(data); // a wrong or damaged file fails here, before the open map is touched
    const isOld = data.format === 'kartograf/1';
    if (!(await replaceOk(isOld ? {prepare: oldProjectKeeper(project)} : {}))) return false;
    closeModals();
    const problem = openProject(project);
    $('banner').hidden = true;
    // only a file of today's format may be written over
    const place = from && !isArchive && !isOld ? {...from, stamp: fileStamp(file)} : null;
    projectIsOpen(place, place ? file.lastModified : 0, broken);
    if (isNewerHistory(project.history) && !isArchive)
      protectOriginal({place, name: file.name, stamp: fileStamp(file)});
    toast(problem || 'Проект открыт');
    return true;
  } catch (error) {
    toast(error?.message || 'Не удалось открыть файл');
    return false;
  }
}

/** The project that has just been opened is the same as at its place: nothing to save yet. */
function projectIsOpen(place, savedAt, broken = null) {
  scheduleSave();
  fileDirty = false;
  if (place) place.key ||= newStorageId(); // a link of an earlier build has none
  projectState().place = place;
  noteAsWritten(savedAt);
  syncSaveMarks();
  if (place) rememberRecent(place, aboutProject(), broken);
}

/**
 * A file of the first format is converted by opening it. The values that the file holds go to «Восстановление» first,
 * as the oldest record that this page can read.
 * @returns {() => Promise<boolean>} whether to go on; the copy is made once, however often it is asked for
 */
function oldProjectKeeper({world}) {
  let isDone = false;
  return async () => {
    isDone ||= await keepOldProject(world);
    return isDone;
  };
}
async function keepOldProject(world) {
  const {N: size, elev: heights, biome: biomes, rivers: water, roads: ways, pois: places} = world;
  const {name, km, latN, latS, seed} = world;
  const record = {
    ...{v: 1, N: size, elev: heights, biome: biomes, rivers: water, roads: ways, pois: places},
    world: {name, km, latN, latS, seed},
  };
  const about = {
    ...{id: newStorageId(), kind: 'old', reason: '', name, at: Date.now(), N: size, regions: 0},
    ...{docId: '', picture: docPicture(world), versions: []},
    size: recordSize({world, regions: []}),
  };
  try {
    await withRoom(() => putWithData('copies', about, record));
    return true;
  } catch {
    return askBox(
      'Копию старого проекта сделать не удалось',
      'Этот проект записан в первом формате и при открытии преобразуется. Браузер не дал сохранить его прежний вид: нет места или хранение запрещено. Сам файл не изменится.',
      'Открыть без копии',
    );
  }
}

function importTown(data) {
  const block = editBlock(); // asked only now: a task may have begun while the file was read
  if (block) {
    toast(block.reason); // a dialog may cover the map
    return;
  }
  const {buildings, scaled: isScaled, size} = importMagnaUrbis(data);
  setTab('struct');
  revealLayers(['townsOn', 'showStruct', 'roadsOn']);
  const misfit = isScaled
    ? ` — карта города ${fmtLen(size)} не совпала с этой, поставил в центр в натуральную величину`
    : '';
  toast(`Город из Magna Urbis: ${buildings} зданий${misfit}`);
}
