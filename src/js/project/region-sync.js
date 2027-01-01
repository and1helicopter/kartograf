/* ================= Link of a region: writing a confirmed transfer, breaking the link, and what the lists tell of it ================= */
// A transfer begins only from a fresh comparison, after a copy for «Восстановление», and goes into both documents in one
// turn of the page. Whatever goes wrong before that turn leaves both as they were.

const sidesOf = ({comparison: {world, region}}) => Object.entries({world, region});

/* ---------- whether it may be done ---------- */

/** @returns {{list: string, record: object, doc: object}[]} records that the transfer would change or take away */
function recordsToChange(work) {
  const found = [];
  const docOf = Object.fromEntries(sidesOf(work));
  for (const [kind, orders] of decideAll(work)) {
    if (LINK_GROUND.includes(kind)) continue;
    for (const {list, move, ...pair} of orders) {
      const side = move === MOVES.toRegion ? 'region' : 'world';
      if (move)
        found.push({list, record: pair[side], from: pair[otherSide(side)], doc: docOf[side]});
    }
  }
  return found;
}
/** A lock holds for the transfer as a whole: a part of it would leave the two maps halfway. */
function transferLocks(work) {
  const isLocked = ({list, record, from, doc}) =>
    isLayerLocked(layerOfRecord(list, record || from)) ||
    (!!record && hasRecordFlag(record, 'isLocked', doc));
  return recordsToChange(work).filter(isLocked).length;
}

/** @returns {string} why the two maps cannot be changed now; empty when they can */
function transferBlock(work) {
  for (const [, doc] of sidesOf(work)) {
    const reason = heightsBlock(doc)?.reason;
    if (reason) return reason;
  }
  if (editBlock()) return editBlock().reason;
  if (isGestureOpen()) return 'Сначала закончите правку на карте';
  const locked = transferLocks(work);
  return locked
    ? `Перенос меняет заблокированные объекты: ${locked}. Снимите блокировку в «Структуре» или сделайте этот вид данных местным`
    : '';
}

const areValuesEqual = (one, other) => one.every((value, k) => value === other[k]);
/** @returns {boolean} whether both maps and the link are still what the person has looked at */
function isComparisonFresh({comparison, link}) {
  const {region, world, moment, texts, ground, grid} = comparison;
  const isHere = docs.world === world && isDocOpen(region) && region.link === link;
  if (!isHere || !isStillAt(moment)) return false;
  const now = surveyRegion(region);
  if (!now || !isLinkFitting({grid}, now.grid)) return false;
  if ([world, region].some((doc, k) => recordTexts(doc) !== texts[k])) return false;
  return ['world', 'region'].every(
    (side) =>
      areValuesEqual(ground[side].heights, now.ground[side].heights) &&
      areValuesEqual(ground[side].biomes, now.ground[side].biomes),
  );
}

/* ---------- writing ---------- */

/** The name of the step says which map the change came from or went to. */
function stepNameFor(side, {world, region}) {
  const other = side === 'world' ? region : world;
  const name = side === 'world' ? 'Связь с регионом:' : 'Связь с миром:';
  return {name, of: [{text: docName(other), isUser: true}]};
}

const isDocChanged = ({elev: heights, biome: biomes, lists}) =>
  !!heights || !!biomes || lists.size > 0;
function writeDoc(doc, {elev: heights, biome: biomes, lists}) {
  if (heights) doc.elev.set(heights);
  if (biomes) doc.biome.set(biomes);
  for (const [list, records] of lists) doc[list] = records;
}

/**
 * Writes the result into the documents: one step in each that changes. It runs in one turn. After a failure both
 * documents are as they were before anything is drawn again, for the drawing itself may be what has failed.
 * @param {LinkWork} work @param {TransferResult} result
 */
function writeTransfer(work, {changes, link}) {
  saveActive();
  const {region} = work.comparison;
  const changed = sidesOf(work).filter(([side]) => isDocChanged(changes[side]));
  const before = changed.map(([, doc]) => [doc, historyOf(doc).at]);
  const isOpenChanged = before.some(([doc]) => doc === active);
  const write = () => {
    for (const [side, doc] of changed) {
      startStep(doc, {...stepNameFor(side, work.comparison), isOnGround: true});
      writeDoc(doc, changes[side]);
      bringSigns(doc, side === 'world' ? region : work.comparison.world);
      absorbTerrain(doc);
    }
    region.link = link;
  };
  const takeBack = () => {
    region.link = work.link;
    for (const [doc, step] of before) if (historyOf(doc).at !== step) dropNewestStep(doc);
  };
  try {
    // the open map is also in the globals and on the screen
    if (isOpenChanged) changeByHistory(write, sameRecord);
    else write();
  } catch (error) {
    takeBack();
    if (isOpenChanged) showTakenBack();
    throw error;
  }
}

/** The open map again as its document has it, after a transfer that was taken back. */
function showTakenBack() {
  try {
    showRestored(sameRecord);
  } catch (error) {
    console.error(error); // both documents are right already; only the picture may be older until the next drawing
    mirror(active); // or the next save would take the lists of the failed transfer from the globals
  }
}

/** Brings the page in line with what has been written. */
function showTransfer() {
  scheduleSave(); // first: whatever fails to be drawn below, the changed project has to be saved
  worldAround.world = null; // the picture of the world is older than its ground
  tellOverage();
  updUndo();
  linkStatusChanged();
}

/**
 * @param {LinkWork} work
 * @param {() => boolean} isWanted whether the dialog still waits for the answer
 * @returns {Promise<'done'|'undrawn'|'stale'|'noCopy'|'left'|'failed'|'blocked'>} only the first two have
 *   changed anything; «undrawn»: both maps are changed, and a part of the page may still show them as before
 */
async function applyTransfer(work, isWanted) {
  if (!isComparisonFresh(work)) return 'stale';
  if (transferBlock(work)) return 'blocked';
  try {
    await keepCopy('before', {reason: 'Связь региона с миром'});
  } catch {
    return isWanted() ? 'noCopy' : 'left'; // without a copy nothing is carried over
  }
  if (!isWanted()) return 'left';
  // a task, another tab or a key may have done something while the copy was being written
  if (!isComparisonFresh(work)) return 'stale';
  if (transferBlock(work)) return 'blocked';
  try {
    writeTransfer(work, workOutTransfer(work));
  } catch (error) {
    console.error(error);
    return 'failed';
  }
  let isShown = true;
  try {
    showTransfer();
  } catch (error) {
    console.error(error);
    isShown = false;
  }
  pruneCopies().catch(() => {}); // the copy itself is stored; the extra ones go next time
  return isShown ? 'done' : 'undrawn';
}

/** The region keeps everything it has. No step is made: the link is no part of the map. */
function breakLink(region) {
  region.link = null;
  scheduleSave(false);
  linkStatusChanged();
}

/* ---------- what the lists tell ---------- */

/**
 * @typedef {object} LinkStatus of one region
 * @property {number} world changes of one side, in cells and objects @property {number} region
 * @property {number} conflicts
 * @property {boolean} isOutdated the grid is another one than when it was linked
 * @property {Set<object>} linked records of both maps @property {Set<object>} disputed those in a conflict
 */

const LINK_STATUS_MS = 700; // after the last edit: the comparison reads both maps whole
const NO_RECORDS = new Set();
/** @type {{world: ?object, key: string, byRegion: Map<object, LinkStatus>, timer: number}} */
const linkStatuses = {world: null, key: '', byRegion: new Map(), timer: 0};
const linkedRegions = () => docs.regions.filter(({link}) => link);

function measureLink(region) {
  const {link} = region;
  const survey = surveyRegion(region);
  const status = {world: 0, region: 0, conflicts: 0, linked: new Set(), disputed: new Set()};
  if (!survey || !isLinkFitting(link, survey.grid)) return {...status, isOutdated: true};
  for (const change of linkChanges(survey, link).values()) {
    status.world += change.world;
    status.region += change.region;
    status.conflicts += change.conflicts.reduce((sum, {places}) => sum + places, 0);
    for (const {entry, state, world, region: theirs} of change.items || [])
      for (const record of [world, theirs].filter(Boolean)) {
        if (entry?.world && entry.region) status.linked.add(record);
        if (state === LINK_STATES.conflict) status.disputed.add(record);
      }
  }
  return {...status, isOutdated: false};
}

/** Measures the links again a moment after the last edit, and only while there is a list to show them in. */
function measureLinksSoon() {
  const regions = linkedRegions();
  const {world, revision, steps} = projectMoment();
  const key = [revision, ...[...steps.values()].map(({id}) => id), regions.length].join();
  if (linkStatuses.world === world && linkStatuses.key === key) return;
  Object.assign(linkStatuses, {world, key});
  clearTimeout(linkStatuses.timer);
  if (!regions.length) {
    linkStatuses.byRegion = new Map();
    return;
  }
  linkStatuses.timer = setTimeout(() => {
    if (docs.world !== world) return;
    if (isGestureOpen() || projectTask()) {
      linkStatuses.key = ''; // the next drawing of a list asks again
      measureLinksSoon();
      return;
    }
    linkStatuses.byRegion = new Map(linkedRegions().map((region) => [region, measureLink(region)]));
    renderAreas();
    renderTree();
  }, LINK_STATUS_MS);
}
/** After a link was made or broken: what is known of it is no longer true. */
function linkStatusChanged() {
  linkStatuses.key = '';
  linkStatuses.byRegion = new Map();
  renderAreas();
  renderTree();
}

/** @returns {?LinkStatus} null for a region without a link and until it has been measured */
function linkStatusOf(region) {
  measureLinksSoon();
  return (region.link && linkStatuses.byRegion.get(region)) || null;
}

/** The signs of a region in «Области». @returns {[string, string][]} the glyph and its words */
function regionLinkSigns(region) {
  if (!region.link) return [];
  const status = linkStatusOf(region);
  if (status?.conflicts) return [['conflict', `Связан с миром, конфликтов: ${status.conflicts}`]];
  if (status?.isOutdated) return [['link', 'Связан с миром, но сетка с тех пор изменилась']];
  if (status && (status.world || status.region))
    return [['link', 'Связан с миром, есть непереданные изменения']];
  return [['link', 'Связан с миром']];
}

/** Records of the open map that are linked, or that are in a conflict. @param {'linked'|'disputed'} part */
function linkedRecords(part) {
  if (!linkedRegions().length) return NO_RECORDS;
  const regions = isRegion() ? [active] : linkedRegions();
  const sets = regions.map((region) => linkStatusOf(region)?.[part]).filter(Boolean);
  return sets.length === 1 ? sets[0] : new Set(sets.flatMap((set) => [...set]));
}
/** @returns {(record: object) => [string, string][]} made once for a whole list */
function recordLinkSigns() {
  const [linked, disputed] = [linkedRecords('linked'), linkedRecords('disputed')];
  const text = isRegion() ? 'Связан с миром' : 'Связан с регионом';
  return (record) => {
    if (disputed.has(record)) return [['conflict', 'Конфликт: изменён в обеих картах']];
    return linked.has(record) ? [['link', text]] : [];
  };
}
