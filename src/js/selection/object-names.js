/* ================= Words for the objects of the map: their kinds and names ================= */
/** Kinds of objects in the order of the tree. @type {Record<string, {many: string, one: string, icon: string}>} */
const OBJECT_KINDS = {
  pois: {many: 'Значки и места', one: 'Объект', icon: 'poi'},
  towns: {many: 'Поселения', one: 'Поселение', icon: 'town'},
  rivers: {many: 'Реки', one: 'Река', icon: 'river'},
  lakes: {many: 'Озёра', one: 'Озеро', icon: 'lake'},
  roads: {many: 'Дороги', one: 'Дорога', icon: 'road'},
  plots: {many: 'Участки', one: 'Участок', icon: 'plot'},
  zones: {many: 'Области', one: 'Область', icon: 'zone'},
  vegZones: {many: 'Зоны растительности', one: 'Зона растительности', icon: 'veg'},
  cliffs: {many: 'Обрывы и склоны', one: 'Обрыв', icon: 'cliff'},
  canyons: {many: 'Каньоны и долины', one: 'Каньон', icon: 'canyon'},
  placed: {many: 'Размещённые объекты', one: 'Размещённый объект', icon: 'modelHouse'},
};
/** Kinds whose records have a name of their own; the others are told by their number. */
const NAMED_LISTS = ['pois', 'towns', 'rivers', 'lakes', 'plots', 'zones', 'vegZones', 'placed'];

/** What a name stands for: words of the page are translated, a name typed by a person is not. */
const recordName = (list, record, index = objectLists()[list].indexOf(record)) =>
  record.name || `${tr(recordKind(list, record))} ${index + 1}`;
/** The kind of a record in one word; cliffs and canyons have soft variants. */
function recordKind(list, {form}) {
  const tool = {cliffs: 'cliff', canyons: 'canyon'}[list];
  return tool ? landformName(tool, form) : OBJECT_KINDS[list].one;
}

/** The kind in one word more: «Замок», «Лес». */
function recordType(list, record) {
  if (list === 'pois') return POI_TYPES.find(({id}) => id === record.type)?.name || 'Объект';
  if (list === 'plots') return PLOT_TYPES.find(({id}) => id === record.type)?.name || 'Участок';
  if (list === 'zones') return ZONE_TYPES.find(({id}) => id === record.type)?.name || 'Область';
  if (list === 'placed') return placedKind(record);
  return recordKind(list, record);
}
