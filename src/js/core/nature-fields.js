/* ================= Optional fields of a document: heights of the world and what belongs to nature ================= */
// All of them may be missing: the map then works as it did before they existed. A damaged one is dropped when the project
// opens, the person is told once and the map stays.

/** @type {Record<string, {read: (raw: any, doc: object) => any, name: string, isOfWorld?: boolean, save?: () => any}>} */
const NATURE_FIELDS = {
  heights: {read: readWorldHeights, name: 'высоты мира', isOfWorld: true},
  seaLevel: {read: readSeaLevel, name: 'уровень моря', isOfWorld: true},
  biomeEdges: {read: readBiomeEdges, name: 'границы биомов'},
  generation: {read: readGeneration, name: 'настройки генерации'},
  genBaseline: {read: readBaselines, name: 'отпечаток генерации'},
  appearance: {read: readAppearance, name: 'оформление'},
  signPictures: {
    ...{read: readSignPictures, name: 'картинки знаков', isOfWorld: true},
    save: signPicturesToSave, // what the session has seen and nobody needs is left out
  },
  objectLimits: {read: readObjectLimits, name: 'пороги проверки объектов'},
  exportCheck: {read: readExportCheck, name: 'проверка и профили экспорта', isOfWorld: true},
};

/** @type {WeakMap<object, string[]>} a document → the names of the fields that were dropped */
const damagedFields = new WeakMap();
function noteDamaged(doc, name) {
  damagedFields.set(doc, [...new Set([...(damagedFields.get(doc) || []), name])]);
}

/** Takes the optional fields of a stored document into the one that is being opened. */
function readNatureFields(doc, raw) {
  for (const [field, {read, name, isOfWorld}] of Object.entries(NATURE_FIELDS)) {
    delete doc[field];
    const given = raw[field];
    if (given === undefined || given === null || (isOfWorld && doc.kind !== 'world')) continue;
    const value = read(given, doc);
    if (value === null) noteDamaged(doc, name);
    else doc[field] = value;
  }
  doc.biomeEdges ||= []; // a step of undo compares it
  doc.genBaseline ||= [];
  doc.appearance ||= {};
  readOwnLooks(doc);
  // points of watercourses: see `cleanRiver`
  if ((doc.rivers || []).map(cleanRiver).some(Boolean)) noteDamaged(doc, 'точки русел');
  if ((doc.roads || []).map(cleanRoad).some(Boolean)) noteDamaged(doc, 'свойства дорог');
  return doc;
}
/** The optional fields that a document has, for a file, a record of the browser or a version. */
const natureFieldsOf = (doc) =>
  Object.fromEntries(
    Object.entries(NATURE_FIELDS)
      .filter(([, {isOfWorld}]) => !isOfWorld || doc.kind === 'world')
      .map(([field, {save}]) => [field, save ? save() : doc[field]])
      .filter(([, value]) => value !== undefined && value !== null)
      .filter(([, value]) => typeof value !== 'object' || Object.keys(value).length),
  );

/** @returns {string} empty when nothing was dropped */
function damagedFieldsText() {
  const names = new Set(projectDocs().flatMap((doc) => damagedFields.get(doc) || []));
  for (const doc of projectDocs()) damagedFields.delete(doc);
  return names.size
    ? `${tr('Повреждены и не открыты')}: ${[...names].map(tr).join(', ')}. ${tr('Карта на месте')}`
    : '';
}
