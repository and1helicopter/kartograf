/* ================= Heights of the world: changing the catalogue, the favourites and the sets ================= */
// Like the sets of operations they belong to the project and make no step of undo. So what cannot be taken back asks first.

const worldHeights = () => docs.world?.heights || USUAL_HEIGHTS;
const heightSets = () => docs.world?.heightSets || [];
const pinnedHeights = () => worldHeights().pinned.map(heightById).filter(Boolean);

function heightsChanged() {
  scheduleSave(false);
  renderToolBody();
  renderHeightCatalogue();
  needsDraw = true;
}
/** @param {Partial<WorldHeights>} changes @returns {boolean} */
function putHeights(changes) {
  if (!mayEditProject()) return false;
  const next = {...worldHeights(), ...changes};
  docs.world.heights = {items: next.items, pinned: readPins(next.pinned, next.items)};
  heightsChanged();
  return true;
}

/** @returns {?string} the id of the new height */
function addHeight(metres) {
  const {items} = worldHeights();
  if (items.length >= MAX_HEIGHTS) {
    toast(`Высот в каталоге не больше ${MAX_HEIGHTS}`);
    return null;
  }
  const own = items.filter(({isBuiltIn}) => !isBuiltIn);
  const item = {
    ...{id: newStructureId(), name: freeTerrainName(tr('Своя высота'), own)},
    ...{kind: 'abs', value: clamp(Math.round(metres), -H_MAX, H_MAX)},
  };
  return putHeights({items: [...items, item]}) ? item.id : null;
}
/** @param {Partial<HeightItem>} changes */
function changeHeight(id, changes) {
  const items = worldHeights().items.map((item) => (item.id === id ? {...item, ...changes} : item));
  return putHeights({items});
}
/** The other kind keeps the metres of the map: 300 m with the sea at 50 m become +250 m from it. */
function changeHeightKind(id, kind) {
  const item = heightById(id);
  if (!item || item.kind === kind) return;
  const metres = heightMetres(item);
  changeHeight(id, {kind, value: kind === 'sea' ? metres - seaLevel() : metres});
}
const isHeightReset = ({id, name, kind, value}) => {
  const base = baseHeight(id);
  return !!base && base.name === name && base.kind === kind && base.value === value;
};
const resetHeight = (id) => changeHeight(id, baseHeight(id));

async function deleteHeight(id) {
  const item = heightById(id);
  if (!item || item.isBuiltIn) return;
  const {world} = docs;
  const text = `«${item.name}» исчезнет из каталога этого мира. Карта не изменится. Отменить удаление нельзя.`;
  if (!(await askBox('Удалить высоту?', text, 'Удалить')) || docs.world !== world) return;
  if (brush.terrain === id) Object.assign(brush, {terrain: '', typedHeight: heightMetres(item)});
  const {items, pinned} = worldHeights();
  putHeights({
    items: items.filter((one) => one.id !== id),
    pinned: pinned.filter((one) => one !== id),
  });
}
/** Puts a height into the place of another favourite; there are always six. */
function pinHeight(id, place) {
  const {pinned} = worldHeights();
  if (!pinned.includes(id)) putHeights({pinned: pinned.map((old, k) => (k === place ? id : old))});
}

/* ---------- sets ---------- */

const heightSetById = (id) => heightSets().find((set) => set.id === id) || null;
function putHeightSets(list) {
  docs.world.heightSets = list;
  heightsChanged();
}
const askHeightSetName = (value, goText) =>
  askName({title: 'Название набора высот', value, goText, maxLength: MAX_STRUCTURE_NAME});

/** @returns {Promise<?string>} the id of the new set */
async function saveHeightSet() {
  if (!mayEditProject()) return null;
  if (heightSets().length >= MAX_HEIGHT_SETS) {
    toast(`Наборов высот не больше ${MAX_HEIGHT_SETS}`);
    return null;
  }
  const {world} = docs;
  const {items, pinned} = worldHeights();
  const name = await askHeightSetName(freeTerrainName(tr('Набор'), heightSets()), 'Сохранить');
  if (!name || docs.world !== world || !mayEditProject()) return null;
  const set = {id: newStructureId(), name, items, pinned};
  putHeightSets([...heightSets(), set]);
  return set.id;
}
function useHeightSet(id) {
  const set = heightSetById(id);
  if (set && putHeights({items: set.items, pinned: set.pinned}))
    toast(`Набор «${set.name}» применён. Карта не изменилась`);
}
async function renameHeightSet(id) {
  const set = heightSetById(id);
  const {world} = docs;
  const name = set && (await askHeightSetName(set.name, 'Переименовать'));
  if (!name || docs.world !== world || !mayEditProject()) return;
  putHeightSets(heightSets().map((one) => (one.id === id ? {...one, name} : one)));
}
async function replaceHeightSet(id) {
  const set = heightSetById(id);
  if (!set) return;
  const {world} = docs;
  const {items, pinned} = worldHeights();
  const text = `Набор «${set.name}» получит нынешние высоты и избранное. Отменить это нельзя.`;
  if (!(await askBox('Заменить набор высот?', text, 'Заменить'))) return;
  if (docs.world !== world || !mayEditProject()) return;
  putHeightSets(heightSets().map((one) => (one.id === id ? {...one, items, pinned} : one)));
}
async function deleteHeightSet(id) {
  const set = heightSetById(id);
  if (!set) return;
  const {world} = docs;
  const text = `«${set.name}» исчезнет из проекта. Высоты в каталоге останутся. Отменить удаление нельзя.`;
  if (!(await askBox('Удалить набор высот?', text, 'Удалить'))) return;
  if (docs.world !== world || !mayEditProject()) return;
  putHeightSets(heightSets().filter((one) => one.id !== id));
}
