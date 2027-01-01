/* ================= Review of a proposal: what would change, what is protected, and what has been decided ================= */
// A review compares the shown variant with the map. An item decides before its category, a category before a rule; what
// nobody has decided is not applied. Protected things are only shown: neither a rule nor a button accepts them.

/**
 * @typedef {object} GenItem
 * @property {string} key names the item in the decisions
 * @property {string} category of GEN_CATEGORIES
 * @property {string} type of a record, for the rules
 * @property {'new'|'changed'|'removed'|'ground'} change
 * @property {?object} record what would come
 * @property {?object} old what stands there now
 * @property {string} guard why it is protected; empty when it is free
 * @property {string} [sketchId] the element it comes from
 * @property {object} [proposal] an older proposal of the document
 * @property {Variant} [variant] the one it comes from
 *
 * @typedef {object} GenReview
 * @property {GenItem[]} items
 * @property {{category: string, list: string, record: object, reason: string}[]} guarded records that stay because they
 *   are protected
 * @property {string} forState see `reviewKey`
 * @property {?{side: number, relief: Float32Array, biomes: Float32Array}} weights how much of the variant each place takes
 */

const WEIGHT_SIDE = 256;
const PROPOSAL_CATEGORIES = {poi: 'places', road: 'roads', plot: 'plots'};
const TEXT_MANUAL = 'Сделано или изменено вручную';
const TEXT_NO_BASELINE =
  'Генератор эту карту ещё не заполнял, поэтому она считается сделанной вручную';

/* ---------- where a variant may act ---------- */

const GEN_PLACES = {all: 'Вся карта', frame: 'То, что видно на 2D-карте'};
/** The outline of the part of the map that a variant is for; null for the whole map. */
function placeOutline({area, frame}) {
  if (area === 'all') return null;
  if (area === 'frame') return frame;
  return zones.find(({uid}) => uid === area)?.pts || [];
}
const shieldZones = () => {
  const ids = new Set(generationOf().shields);
  return zones.filter(({uid}) => ids.has(uid));
};

/** Takes what is on the screen of the 2D map for the place of the next variants. */
function visibleFrame() {
  const {width, height} = stageFree();
  const [[x0, y0], [x1, y1]] = [toMap(0, 0), toMap(width, height)];
  const [left, right, top, bottom] = [x0, x1, y0, y1].map((v) => clamp(v, 0, N));
  return [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
}

/** 1 inside, fading to 0 over `soft` cells from the nearest place that must not change. */
function weightsOf(variant, kind) {
  const side = Math.min(N, WEIGHT_SIDE);
  const k = N / side;
  const outline = placeOutline(variant);
  const shields = shieldZones();
  const isOpen = genSession().allow[kind];
  const untouched = isOpen ? null : untouchedBlocks(active, kind);
  const closed = new Uint8Array(side * side);
  let isAnyClosed = false;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const [px, py] = [(x + 0.5) * k, (y + 0.5) * k];
      const block =
        Math.floor((y * BASE_BLOCKS) / side) * BASE_BLOCKS + Math.floor((x * BASE_BLOCKS) / side);
      const isClosed =
        (untouched && !untouched[block]) ||
        (outline && !pointInPoly(px, py, outline)) ||
        shields.some(({pts}) => pointInPoly(px, py, pts));
      if (!isClosed) continue;
      closed[y * side + x] = 1;
      isAnyClosed = true;
    }
  const weights = new Float32Array(side * side).fill(1);
  if (!isAnyClosed) return weights;
  const distance = distanceField(closed, side);
  const soft = Math.max(2, variant.soft * side);
  // the first cell beside a closed one stays shut: the weights are blended between the cells
  for (let i = 0; i < weights.length; i++)
    weights[i] = closed[i] ? 0 : smooth(clamp((distance[i] - 1.5) / soft, 0, 1));
  return weights;
}
/** The weight at a cell of the map, blended between the cells of the coarse grid. */
function weightAt(weights, side, x, y) {
  const k = side / N;
  const [sx, sy] = [x, y].map((v) => clamp((v + 0.5) * k - 0.5, 0, side - 1));
  const [x0, y0] = [Math.floor(sx), Math.floor(sy)];
  const [x1, y1] = [Math.min(side - 1, x0 + 1), Math.min(side - 1, y0 + 1)];
  const [fx, fy] = [sx - x0, sy - y0];
  const row = (at) => weights[at * side + x0] * (1 - fx) + weights[at * side + x1] * fx;
  return row(y0) * (1 - fy) + row(y1) * fy;
}

/* ---------- protection of records ---------- */

/** @returns {string} why a record must not be changed or removed; empty when it may */
function recordGuard(category, list, record) {
  if (isLayerLocked(layerOfRecord(list, record))) return 'Слой заблокирован';
  if (isRecordLocked(list, record)) return 'Объект или его папка заблокированы';
  if (isInShield(record)) return 'Лежит в защищённой области';
  if (genSession().allow[category]) return '';
  const baseline = baselineOf();
  if (!baseline) return TEXT_NO_BASELINE;
  return isRecordUntouched(baseline, list, record) ? '' : TEXT_MANUAL;
}
const isInShield = (record) =>
  shieldZones().some(
    (zone) =>
      zone !== record && shapeOfRecord(record).some(([x, y]) => pointInPoly(x, y, zone.pts)),
  );
/** Whether at least half of a record lies in the place of the variant. */
function isInPlace(variant, record) {
  const outline = placeOutline(variant);
  if (!outline) return true;
  const shape = shapeOfRecord(record);
  return shape.filter(([x, y]) => pointInPoly(x, y, outline)).length * 2 >= shape.length;
}

/* ---------- items ---------- */

const typeOfRecord = (category, {type, kind}) => (category === 'rivers' ? kind : type) || '';

function groundItems(variant, category, weights) {
  const isThere = variant.done.has(category) && (category === 'relief' ? variant.H : variant.B);
  if (!isThere) return [];
  const isFree = weights.some((weight) => weight > 0);
  const reason = baselineOf() ? 'Всё это место изменено вручную или защищено' : TEXT_NO_BASELINE;
  return [
    {
      ...{key: `${variant.id}:${category}`, category, type: '', change: 'ground', variant},
      ...{record: null, old: null, guard: isFree ? '' : reason},
    },
  ];
}

/** The record of the map that stands for the same element of the sketch. */
function counterpartOf(list, sketchId, taken) {
  const ids = sketchId && sketchRefs().find(({element}) => element.id === sketchId)?.element.links;
  if (!ids?.length) return null;
  return active[list].find((record) => ids.includes(record.uid) && !taken.has(record)) || null;
}

function recordItems(variant, {id: category, list}) {
  const source = variant[RUN_LISTS[category]];
  if (!source || !variant.done.has(category)) return {items: [], guarded: []};
  const [items, guarded, taken] = [[], [], new Set()];
  const now = new Map(active[list].map((record) => [recordPrint(record), record]));
  const keyOf = (part) => `${variant.id}:${category}:${part}`;
  const layerGuard = (record) =>
    isLayerLocked(layerOfRecord(list, record)) ? 'Слой заблокирован' : '';
  source.forEach((record, k) => {
    if (!isInPlace(variant, record)) return;
    const same = now.get(recordPrint(record));
    if (same) {
      taken.add(same);
      return;
    }
    const sketchId = variant.origins.get(record);
    const old = counterpartOf(list, sketchId, taken);
    if (old) taken.add(old);
    const shield = isInShield(record) ? 'Лежит в защищённой области' : '';
    items.push({
      ...{key: keyOf(k), category, type: typeOfRecord(category, record), variant, record, old},
      change: old ? 'changed' : 'new',
      guard: (old && recordGuard(category, list, old)) || layerGuard(record) || shield,
      ...(sketchId && {sketchId}),
    });
  });
  for (const record of active[list]) {
    if (taken.has(record) || !isInPlace(variant, record)) continue;
    const reason = recordGuard(category, list, record);
    if (reason) guarded.push({category, list, record, reason});
    else
      items.push({
        ...{key: keyOf(`-${record.uid || active[list].indexOf(record)}`), category, variant},
        ...{type: typeOfRecord(category, record), change: 'removed', record: null, old: record},
        guard: '',
      });
  }
  return {items, guarded};
}

/** The older proposals of the document and what was sent from the sketch stand in the same list. */
function otherItems() {
  const own = proposals.map((proposal) => {
    const category = PROPOSAL_CATEGORIES[proposal.kind];
    const {item} = proposal;
    const isLocked = isLayerLocked(layerOfRecord(`${proposal.kind}s`, item));
    return {
      ...{key: `old:${recordPrint(item)}`, category, type: item.type || '', change: 'new'},
      ...{record: item, old: null, proposal, guard: isLocked ? 'Слой заблокирован' : ''},
    };
  });
  const sent = genSession().transfers.map((transfer) => {
    const {category, list, record, sketchId, id, uid} = transfer;
    const old = (uid && active[list].find((one) => one.uid === uid)) || null;
    // it was asked for by hand, so only locks stand in its way
    const isLocked = isRecordLocked(list, old || record);
    return {
      ...{key: `sent:${id}`, category, type: typeOfRecord(category, record), record, old, sketchId},
      ...{change: old ? 'changed' : 'new', transfer},
      guard: isLocked ? 'Слой или объект заблокирован' : '',
    };
  });
  return [...own.filter(({category}) => category), ...sent];
}

/** Locks and edits change what is protected, so a review is made for one state of both. */
const reviewKey = () =>
  [active.id, N, editsMade, editRevision, [...layerLocks().edit].join()].join(':');

/** @returns {GenReview} of the open map; made anew when something it depends on has changed */
function openReview() {
  const session = genSession();
  if (session.review?.forState === reviewKey()) return session.review;
  saveActive();
  const [items, guarded] = [otherItems(), []];
  const weights = {side: Math.min(N, WEIGHT_SIDE)};
  for (const category of GEN_CATEGORIES) {
    const variant = sourceOf(category.id);
    if (!variant) continue;
    if (category.isGround) {
      weights[category.id] = weightsOf(variant, category.id);
      items.push(...groundItems(variant, category.id, weights[category.id]));
    } else {
      const found = recordItems(variant, category);
      items.push(...found.items);
      guarded.push(...found.guarded);
    }
  }
  session.review = {items, guarded, weights, forState: reviewKey()};
  return session.review;
}

/* ---------- decisions ---------- */

const ruleOf = ({category, type}) =>
  generationOf().rules.find(
    (rule) => rule.isOn && rule.category === category && (!rule.type || rule.type === type),
  ) || null;

/** @returns {{state: 'yes'|'no'|'none'|'guarded', by: 'item'|'category'|'rule'|'', rule: ?GenRule}} */
function decisionOf(item) {
  const {items, categories} = genSession();
  if (item.guard) return {state: 'guarded', by: '', rule: null};
  if (items.has(item.key)) return {state: items.get(item.key), by: 'item', rule: null};
  if (categories[item.category])
    return {state: categories[item.category], by: 'category', rule: null};
  const rule = ruleOf(item);
  return rule ? {state: 'yes', by: 'rule', rule} : {state: 'none', by: '', rule: null};
}
const acceptedItems = () => openReview().items.filter((item) => decisionOf(item).state === 'yes');

/** @param {GenItem[]} items @returns {{yes: number, no: number, none: number, guarded: number}} */
function countDecisions(items) {
  const counts = {yes: 0, no: 0, none: 0, guarded: 0};
  for (const item of items) counts[decisionOf(item).state]++;
  return counts;
}

/** The same press again takes a decision back. */
function decideItem(item, state) {
  const {items} = genSession();
  if (items.get(item.key) === state) items.delete(item.key);
  else items.set(item.key, state);
  decisionsChanged();
}
function decideCategory(category, state) {
  const session = genSession();
  const isSame = session.categories[category] === state;
  session.categories = {...session.categories, [category]: isSame ? '' : state};
  decisionsChanged();
}
/** The whole set is every category at once; decisions on single items stay. */
function decideWholeReview(state) {
  const session = genSession();
  session.categories = Object.fromEntries(
    GEN_CATEGORIES.map(({id}) => [id, state === 'none' ? '' : state]),
  );
  if (state === 'none') session.items.clear();
  decisionsChanged();
}
function setAllowed(category, isAllowed) {
  const session = genSession();
  session.allow = {...session.allow, [category]: isAllowed};
  session.review = null;
  reviewChanged();
}

/* ---------- a proposal out of date ---------- */

/** Whether the map has changed since a variant was counted. @returns {boolean} */
function isReviewStale() {
  const used = usedVariants();
  if (!used.length) return false; // proposals without a run are compared with the map every time
  const print = mapPrint();
  return used.some((variant) => variant.mapPrint !== print);
}
const usedVariants = () => [...new Set(GEN_CATEGORIES.map(({id}) => sourceOf(id)).filter(Boolean))];

/** Compares the same variants with the map as it is now. What was decided before is asked again. */
function reviewAgain() {
  const session = genSession();
  const isOtherGrid = usedVariants().some(({n}) => n !== N);
  if (isOtherGrid) {
    toast('Сетка карты изменилась: посчитайте вариант заново');
    return;
  }
  for (const variant of usedVariants()) variant.mapPrint = mapPrint();
  Object.assign(session, {review: null, items: new Map(), categories: {}});
  reviewChanged();
  toast('Вариант сопоставлен с нынешней картой. Решения нужно принять заново');
}

/* ---------- from the sketch ---------- */

/** An element becomes a proposal and nothing more: the map changes only by «Применить». */
function proposeFromSketch(ref) {
  const list = linkListOf(ref);
  const category = {rivers: 'rivers', roads: 'roads', pois: 'places', zones: 'zones'}[list];
  const [now] = recordsOfElement(ref);
  const session = genSession();
  ref.element.id ||= newStructureId();
  const transfer = {
    ...{id: newStructureId(), category, list, record: recordOfElement(ref)},
    ...{sketchId: ref.element.id, uid: now?.uid || ''},
  };
  session.transfers = [
    ...session.transfers.filter(({sketchId}) => sketchId !== ref.element.id),
    transfer,
  ];
  session.review = null;
  reviewChanged();
  openGeneration();
  toast('Предложение добавлено в «Генерацию». Карта не изменилась');
}
