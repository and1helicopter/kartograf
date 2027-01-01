/* ================= Sets of terrain operations: kept with the project, used on any of its maps, carried in files ================= */
// A set is only a recipe: which operations, with which numbers, in which order. It has no masks, because they belong to
// one map, and no step of undo, like the saved views. All sets of a project lie in the document of the world.

const OP_SET_FORMAT = 'kartograf-operations/1';
const OP_SET_FILE_LIMIT = 1048576; // bytes: a full list of sets is far below it

const opSets = () => docs.world?.operationSets || [];
const opSetById = (id) => opSets().find((set) => set.id === id) || null;
function putOpSets(list) {
  docs.world.operationSets = list;
  scheduleSave(false);
  renderTerrainSoon();
}
const settingsOfOps = (ops) =>
  ops.map(({op, params, strength, line}) => ({
    ...{op, params: {...params}, strength},
    ...(line && {line: structuredClone(line)}),
  }));
function hasSetRoom(count = 1) {
  if (opSets().length + count <= MAX_OP_SETS) return true;
  toast(`Наборов операций не больше ${MAX_OP_SETS}`);
  return false;
}

/** Keeps the operations of a layer as a new set. */
async function saveOpSet(layerId) {
  const ops = opsOf(terrainLayerById(layerId) || {});
  if (!ops.length || !mayEditProject() || !hasSetRoom()) return;
  const {world} = docs;
  const settings = settingsOfOps(ops); // as they are at the press, whatever happens while the name is typed
  const name = await askName({
    ...{title: 'Название набора операций', goText: 'Сохранить', maxLength: MAX_STRUCTURE_NAME},
    value: freeTerrainName(tr('Набор'), opSets()),
  });
  if (!name || docs.world !== world || !mayEditProject() || !hasSetRoom()) return;
  putOpSets([...opSets(), {id: newStructureId(), name, ops: settings}]);
  toast('Набор операций сохранён в проекте');
}
/** @param {Partial<OpSet>} changes */
function changeOpSet(id, changes) {
  if (!opSetById(id) || !mayEditProject()) return;
  putOpSets(opSets().map((set) => (set.id === id ? {...set, ...changes} : set)));
}
async function renameOpSet(id) {
  const set = opSetById(id);
  if (!set) return;
  const {world} = docs;
  const name = await askName({
    ...{title: 'Название набора операций', value: set.name, goText: 'Переименовать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (name && docs.world === world) changeOpSet(id, {name});
}
/** Puts the operations of a layer in place of the ones that a set has. */
async function updateOpSet(id, layerId) {
  const set = opSetById(id);
  const ops = opsOf(terrainLayerById(layerId) || {});
  if (!set || !ops.length) return;
  const settings = settingsOfOps(ops);
  const {world} = docs;
  const isSure = await askBox(
    'Заменить операции в наборе?',
    `Набор «${set.name}» получит операции выбранного слоя. Слои, где он уже применён, не изменятся. Отменить это нельзя.`,
    'Заменить',
  );
  if (isSure && docs.world === world) changeOpSet(id, {ops: settings});
}
async function deleteOpSet(id) {
  const set = opSetById(id);
  if (!set) return;
  const {world} = docs;
  const isSure = await askBox(
    'Удалить набор операций?',
    `«${set.name}» исчезнет из проекта. Карта не изменится. Отменить удаление нельзя.`,
    'Удалить',
  );
  if (!isSure || docs.world !== world || !mayEditProject()) return;
  putOpSets(opSets().filter((one) => one.id !== id));
}

/** Adds the operations of a set to a layer, after the ones that it has. */
function useOpSet(id, layerId) {
  const set = opSetById(id);
  if (!set) return;
  const first = addLayerOps(layerId, set.ops);
  if (first) chooseLayerOp(first);
}
function useOpSetAsLayer(id) {
  const set = opSetById(id);
  const layerId = set && addOpsLayer(set.ops, set.name);
  if (layerId) chooseTerrainRow('height', layerId);
}

/* ---------- files ---------- */

/** @param {OpSet[]} sets */
function exportOpSets(sets) {
  if (!sets.length) return;
  const list = sets.map(({name, ops}) => ({name, ops}));
  const text = JSON.stringify({format: OP_SET_FORMAT, sets: list}, null, 2);
  const name = sets.length === 1 ? sets[0].name : active.name;
  offerFile(`${slug(name)}.operations.json`, text);
}
/** @returns {{good: OpSet[], lost: number}} throws when the file is something else */
function readOpSetFile(text) {
  const {format, sets} = asObject(JSON.parse(text));
  if (format !== OP_SET_FORMAT || !Array.isArray(sets))
    throw new Error(tr('это не файл наборов операций'));
  const read = sets
    .slice(0, MAX_OP_SETS)
    .map((raw) => readOpSet({...asObject(raw), id: newStructureId()}));
  const good = read.filter(Boolean);
  return {good, lost: sets.length - good.length};
}
async function importOpSets(file) {
  const {world} = docs;
  try {
    if (file.size > OP_SET_FILE_LIMIT) throw new Error(tr('файл слишком большой'));
    const {good, lost} = readOpSetFile(await file.text());
    if (!good.length) throw new Error(tr('в файле нет ни одного годного набора'));
    if (docs.world !== world || !mayEditProject() || !hasSetRoom(good.length)) return;
    putOpSets([...opSets(), ...good]);
    toast(
      lost
        ? `Добавлено наборов: ${good.length}. Повреждённые пропущены: ${lost}`
        : `Добавлено наборов: ${good.length}`,
    );
  } catch (error) {
    toast(`${tr('Не удалось прочитать наборы')}: ${error.message}`);
  }
}
$('opSetFile').onchange = ({target}) => {
  const [file] = target.files;
  target.value = '';
  if (file) importOpSets(file);
};
