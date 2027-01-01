/* ================= Sets of visibility: which layers, folders and objects a view shows, under a name ================= */
// To take a set is a way of looking and changes nothing in the map. To keep one is an edit: it goes into the project, and
// the hidden objects get ids in the same step, so the set finds them again after any change.

const ALL_CONTENT = null;
const NATURE_LAYERS = ['natureOn', 'waterOn', 'vegOn', 'cliffsOn', 'canyonsOn', 'signsOn', 'namesOn'];
const BUILT_LAYERS = ['showStruct', 'townsOn', 'roadsOn', 'plotsOn', 'signsOn', 'namesOn'];
/** The sets that every map has. @type {{name: string, layers: ?string[]}[]} null: everything */
const BUILT_IN_SETS = [
  {name: 'Всё на карте', layers: ALL_CONTENT},
  {name: 'Только природа', layers: NATURE_LAYERS},
  {name: 'Только построенное', layers: BUILT_LAYERS},
  {name: 'Области и регионы', layers: ['zonesOn', 'regionsOn', 'namesOn']},
  {name: 'Рельеф без объектов', layers: []},
];
/** The layers that a set decides about; the grid, the contours and other aids stay as they are. */
const setLayers = (viewId) => layersOf(viewId).filter(({isOnFirst, isAid}) => isOnFirst && !isAid);
const sightSetById = (id) => active.sightSets.find((set) => set.id === id) || null;

/** Puts a state of visibility into a view, and into the linked one. */
function showBySet({layers, folders = [], records = []}, viewId = layerView()) {
  const documentRecords = new Set(Object.values(objectLists()).flat());
  const ids = new Set(allFolders().map(({id}) => id));
  changeLayers(() => {
    for (const id of viewsMeant(viewId)) {
      const sight = layerSights[id];
      sight.isolations = [];
      sight.reveals = sight.reveals.filter(({tool: inHand}) => inHand !== 'select');
      for (const layer of setLayers(id))
        if (layer.id in layers) sight.own[layer.id] = layers[layer.id];
      // what is hidden in other documents of the project stays so
      for (const record of sight.hiddenRecords)
        if (documentRecords.has(record)) sight.hiddenRecords.delete(record);
      for (const folder of sight.hiddenFolders)
        if (ids.has(folder)) sight.hiddenFolders.delete(folder);
      for (const record of records) sight.hiddenRecords.add(record);
      for (const folder of folders) if (ids.has(folder)) sight.hiddenFolders.add(folder);
    }
  });
}
function useBuiltInSet({layers: shown}) {
  const all = LAYERS.map(({id}) => [id, !shown || shown.includes(id)]);
  showBySet({layers: Object.fromEntries(all)});
}
function useSightSet({layers, folders, objects}) {
  const uids = new Set(objects);
  const records = Object.values(objectLists())
    .flat()
    .filter(({uid}) => uid && uids.has(uid));
  showBySet({layers, folders, records});
}

/** Whether a view shows exactly what a set says. */
function isSetShown(set, viewId = layerView()) {
  const {own, isolations} = layerSights[viewId];
  const {refs, folders} = hiddenApart(viewId);
  const alike = (some, others) =>
    some.length === others.length && some.every((one) => others.includes(one));
  return (
    !isolations.length &&
    setLayers(viewId).every(({id}) => !(id in set.layers) || set.layers[id] === own[id]) &&
    alike(
      folders.map(({id}) => id),
      set.folders.filter((id) => folderById(id)),
    ) &&
    refs.every(({record}) => record.uid && set.objects.includes(record.uid)) &&
    refs.length === presentUids(set.objects)
  );
}
function presentUids(uids) {
  const wanted = new Set(uids);
  return Object.values(objectLists())
    .flat()
    .filter(({uid}) => wanted.has(uid)).length;
}

/** What the view shows now, as a set. It gives ids to the hidden objects, so it is called inside a step. */
function takeSightSet(name, id = newStructureId()) {
  const viewId = layerView();
  const {refs, folders} = hiddenApart(viewId);
  const layers = setLayers(viewId).map((layer) => [layer.id, isLayerChosen(layer.id, viewId)]);
  return {
    ...{id, name, layers: Object.fromEntries(layers)},
    folders: folders.map((folder) => folder.id),
    objects: refs.map(({record}) => giveUid(record)),
  };
}

/** One step for a change of the list of sets. */
function changeSightSets(change) {
  pushUndo();
  active.sightSets = change(active.sightSets);
  saveActive();
  syncLayers();
  syncRibbon();
  scheduleSave();
}

async function saveSightSet() {
  if (!mayEdit()) return;
  if (active.sightSets.length >= MAX_SIGHT_SETS) {
    toast(`Наборов уже ${MAX_SIGHT_SETS}, больше нельзя`);
    return;
  }
  const doc = active;
  const name = await askName({
    ...{title: 'Набор показа', value: `${tr('Набор')} ${active.sightSets.length + 1}`},
    ...{goText: 'Сохранить', maxLength: MAX_STRUCTURE_NAME},
  });
  if (!name || active !== doc || !mayEdit()) return;
  changeSightSets((sets) => [...sets, takeSightSet(name)]);
  toast('Набор показа сохранён');
}
async function renameSightSet(id) {
  const set = sightSetById(id);
  if (!set || !mayEdit()) return;
  const doc = active;
  const name = await askName({
    ...{title: 'Название набора', value: set.name, goText: 'Переименовать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (!name || active !== doc || !sightSetById(id) || !mayEdit()) return;
  changeSightSets((sets) => sets.map((one) => (one.id === id ? {...one, name} : one)));
}
function updateSightSet(id) {
  const set = sightSetById(id);
  if (!set || !mayEdit()) return;
  changeSightSets((sets) => sets.map((one) => (one.id === id ? takeSightSet(one.name, id) : one)));
  toast('Набор показа обновлён');
}
function deleteSightSet(id) {
  if (!sightSetById(id) || !mayEdit()) return;
  changeSightSets((sets) => sets.filter((one) => one.id !== id));
}

/* ---------- the menu ---------- */

/** What can be done with each of the person's own sets. @returns {MenuItem[]} */
const ownSetItems = () =>
  active.sightSets.flatMap(({id, name}, k) => [
    ...(k ? [''] : []),
    {label: 'Заменить нынешним показом', subject: name, run: () => updateSightSet(id)},
    {label: 'Переименовать', subject: name, run: () => renameSightSet(id)},
    {label: 'Удалить', subject: name, run: () => deleteSightSet(id)},
  ]);

/** @returns {MenuItem[]} */
function sightSetItems() {
  const guard = editBlock()?.reason;
  return [
    'Готовые наборы',
    ...BUILT_IN_SETS.map((set) => ({label: set.name, run: () => useBuiltInSet(set)})),
    'Свои наборы',
    ...active.sightSets.map((set) => ({
      ...{label: set.name, isUserText: true, isChecked: isSetShown(set)},
      run: () => useSightSet(set),
    })),
    {label: 'Сохранить показ как набор…', blocked: guard, run: saveSightSet},
    {
      label: 'Изменить свои наборы…',
      blocked: guard || (active.sightSets.length ? '' : 'Своих наборов пока нет'),
      run: () => openMenu($('sightSets'), ownSetItems()),
    },
  ];
}
$('sightSets').onclick = () => toggleMenu($('sightSets'), sightSetItems());

addCommands([
  {
    id: 'sightSets',
    group: 'display',
    name: 'Наборы показа',
    desc: 'Показать готовый или свой набор слоёв, папок и объектов, сохранить нынешний показ под названием.',
    spaces: ['map', 'scene'],
    keepsPause: true,
    run() {
      openStructure('mapOpts');
      toggleMenu($('sightSets'), sightSetItems());
    },
    block: blockAwayFromHome,
  },
]);
