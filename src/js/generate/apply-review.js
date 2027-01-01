/* ================= «Применить»: the accepted part of a proposal goes onto the map as one step ================= */

/** What the accepted items do to each other: said before anything is applied. @returns {string[]} */
function applyNotes(items) {
  const has = (category, test = () => true) =>
    items.some((item) => item.category === category && test(item));
  const notes = [];
  const isNewRiver = ({record}) => !!record;
  if (has('rivers', isNewRiver) && !has('relief'))
    notes.push('Реки без нового рельефа: русла врежутся в нынешнюю землю.');
  if (has('relief') && !has('rivers', isNewRiver) && sourceOf('relief')?.rivers.length)
    notes.push('Рельеф без новых рек: в нём останутся сухие русла.');
  if (has('rivers', ({old}) => !!old))
    notes.push('Заменённые и удалённые реки оставят старые русла в рельефе.');
  if (has('biomes') && !has('relief'))
    notes.push('Биомы без нового рельефа лягут только на нынешнюю сушу.');
  if (has('relief') && (towns.length || plots.length || cliffs.length || canyons.length))
    notes.push(
      'Поселения, участки, обрывы и каньоны останутся на своих местах: проверьте их на новом рельефе.',
    );
  return notes;
}

const changesHeights = (items) =>
  items.some(
    ({category, record, proposal}) =>
      category === 'relief' ||
      category === 'plots' ||
      (category === 'rivers' && record) ||
      (proposal?.bed && mppNow() <= 12),
  );

/** @returns {?Block} why nothing can be applied now */
function applyBlock() {
  const busy = editBlock();
  if (busy) return busy;
  if (isReviewStale())
    return {
      reason:
        'Карта изменилась после расчёта. Сопоставьте вариант с ней ещё раз или посчитайте заново',
      fixLabel: 'Сопоставить заново',
      fix: reviewAgain,
    };
  const items = acceptedItems();
  if (!items.length) return {reason: 'Ни одно изменение не принято'};
  const lists = items.filter(({record, old}) => record || old);
  const layers = lists.map(({category, record, old}) =>
    layerOfRecord(genCategory(category).list, old || record),
  );
  const locks = layersBlock(layers);
  if (locks) return locks;
  if (!changesHeights(items)) return null;
  return heightsBlock() || terrainLayerBlock('height');
}

/** The one place where a proposal changes the map. Nothing waits inside, so nothing can come in between. */
function applyReview() {
  if (isGestureOpen()) {
    toast('Сначала закончите начатое движение на карте');
    return;
  }
  genSession().review = null; // the locks may have changed since it was shown
  const block = applyBlock();
  if (block) {
    showBlock(null, block);
    return;
  }
  const {weights} = openReview();
  const items = acceptedItems();
  const untouched = {
    relief: untouchedBlocks(active, 'relief'),
    biomes: untouchedBlocks(active, 'biomes'),
  };
  pushUndo({name: 'Генерация: принятые изменения', isOnGround: true});
  applyGround(items, weights);
  const placed = applyRecords(items);
  applyProposals(items);
  saveActive();
  active.genBaseline = nextBaseline({items, placed, untouched, weights});
  linkPlaced(placed);
  finishApply(items, placed);
}

function applyGround(items, weights) {
  const variantOf = (category) => items.find((item) => item.category === category)?.variant;
  const [relief, biomes] = [variantOf('relief'), variantOf('biomes')];
  const {side} = weights;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (relief) {
        const weight = weightAt(weights.relief, side, x, y);
        if (weight > 0) {
          const height = clamp(relief.H[i] + relief.sea, -H_MAX, H_MAX);
          elev[i] += (height - elev[i]) * weight;
        }
      }
      if (!biomes || weightAt(weights.biomes, side, x, y) <= 0.5) continue;
      // the biomes of a variant know only its own coast
      if (relief || elev[i] > seaLevel()) biome[i] = biomes.B[i];
    }
}

/** Fields of a line that were made for its earlier points. */
const LINE_LEFTOVERS = ['ctrl', 'locked', 'widths', 'falls', 'holes'];
function takeRecordShape(old, record) {
  for (const field of LINE_LEFTOVERS) delete old[field];
  return Object.assign(old, structuredClone(record));
}

/** @returns {{list: string, record: object, item: GenItem}[]} the records that now stand on the map */
function applyRecords(items) {
  const placed = [];
  const isReliefNew = items.find(({category}) => category === 'relief')?.variant;
  const gone = new Set(items.filter(({change}) => change === 'removed').map(({old}) => old));
  if (gone.size) {
    const left = (records) => records.filter((record) => !gone.has(record));
    [rivers, roads, pois, zones] = [rivers, roads, pois, zones].map(left);
  }
  const lists = {rivers, roads, pois, zones};
  for (const item of items) {
    const {record, old, proposal, category, variant} = item;
    if (!record || proposal) continue;
    const {list} = genCategory(category);
    const standing = old ? takeRecordShape(old, record) : structuredClone(record);
    if (!old) lists[list].push(standing);
    giveUid(standing);
    // the relief of the same variant already has the bed of this river
    if (category === 'rivers' && (!variant || variant !== isReliefNew)) carveRiver(standing);
    placed.push({list, record: standing, item});
  }
  return placed;
}

function applyProposals(items) {
  const taken = items.filter(({proposal}) => proposal).map(({proposal}) => proposal);
  if (taken.length) placeProposals(taken);
}

/* ---------- what is from the generator now ---------- */

/** Blocks that were manual stay manual; a block counts as generated when the variant has filled all of it. */
function nextPrints({now, before, known, weights, side, isApplied}) {
  const prints = new Uint16Array(now.length);
  const cells = Math.max(1, Math.floor(side / BASE_BLOCKS));
  for (let block = 0; block < prints.length; block++) {
    const [bx, by] = [block % BASE_BLOCKS, Math.floor(block / BASE_BLOCKS)];
    let isFilled = isApplied;
    for (let y = 0; isFilled && y < cells; y++)
      for (let x = 0; isFilled && x < cells; x++) {
        const at = (by * cells + y) * side + bx * cells + x;
        if (weights[at] <= 0) isFilled = false;
      }
    // a bed cut by an accepted river into ground that was untouched is the work of the generator too
    prints[block] = isFilled || before[block] ? now[block] : known[block];
  }
  return prints;
}

function nextBaseline({items, placed, untouched, weights}) {
  const earlier = baselineOf();
  const isApplied = (category) => items.some((item) => item.category === category);
  const partOf = (category, cells, isHeights) => {
    const text = earlier?.[isHeights ? 'ground' : 'biomes'] || '';
    return packPrints(
      nextPrints({
        now: blockPrints(cells, N, isHeights),
        before: untouched[category],
        known: unpackPrints(text),
        weights: weights[category] || [],
        side: weights.side,
        isApplied: isApplied(category),
      }),
    );
  };
  const records = {};
  for (const {list} of GEN_CATEGORIES) {
    if (!list) continue;
    const prints = {...earlier?.records[list]};
    for (const one of placed)
      if (one.list === list) prints[one.record.uid] = recordPrint(one.record);
    const standing = new Set(active[list].map(({uid}) => uid));
    const kept = Object.entries(prints).filter(([uid]) => standing.has(uid));
    if (kept.length) records[list] = Object.fromEntries(kept);
  }
  return [
    {
      ...{id: earlier?.id || newStructureId(), n: N, records},
      ground: partOf('relief', elev, true),
      biomes: partOf('biomes', biome, false),
    },
  ];
}

/** The elements of the sketch learn which records came from them. Their lines do not change. */
function linkPlaced(placed) {
  if (!sketch) return;
  const byElement = new Map();
  for (const {list, record, item} of placed) {
    if (!item.sketchId) continue;
    const key = `${item.sketchId}:${list}`;
    if (!byElement.has(key)) byElement.set(key, []);
    byElement.get(key).push(record.uid);
  }
  for (const {list, element} of sketchRefs()) {
    const fresh = byElement.get(`${element.id}:${linkListOf({list, element})}`);
    if (!fresh) continue;
    const records = new Set(active[linkListOf({list, element})].map(({uid}) => uid));
    const standing = (element.links || []).filter((uid) => records.has(uid));
    element.links = [...new Set([...standing, ...fresh])].slice(0, MAX_SKETCH_LINKS);
  }
}

function finishApply(items, placed) {
  const session = genSession();
  const sent = new Set(items.filter(({transfer}) => transfer).map(({transfer}) => transfer));
  session.transfers = session.transfers.filter((transfer) => !sent.has(transfer));
  // the rest of the variant was compared with the earlier map: this step is known, so it can be looked at further
  const print = mapPrint();
  for (const variant of usedVariants()) variant.mapPrint = print;
  Object.assign(session, {items: new Map(), categories: {}, allow: {}, review: null});
  selectedPoi = -1;
  buildFields();
  rebuildLakes();
  resetBase();
  syncDocUI();
  revealRecords(placed.map(({list, record}) => ({list, record})));
  updUndo();
  scheduleSave();
  if (isSceneShown() && T3) build3D(true);
  reviewChanged();
  toast(`${tr('Применено изменений')}: ${items.length}. ${tr('Отменить можно одним шагом')}`);
}
