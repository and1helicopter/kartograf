/* ================= Link of a region: carrying the chosen differences over, without touching either map yet ================= */
// Everything is worked out on copies first. What is carried is the difference and not the surface, so the small relief
// of a region stays. Only when the whole result is ready are the two documents written, see region-sync.js.

const MOVES = {none: 0, toRegion: 1, toWorld: 2};
const MOVE_OF_TARGET = {region: MOVES.toRegion, world: MOVES.toWorld};
const otherSide = (side) => (side === 'world' ? 'region' : 'world');

/**
 * @typedef {object} KindPlan what the person has chosen for a kind of data
 * @property {boolean} isLinked whether it will be linked afterwards
 * @property {''|'local'|'world'|'region'} answer for a kind that has not been linked yet: whose state both get
 * @property {{world: string, region: string}} sides what to do with the changes of one side, see SIDE_ANSWERS
 * @property {Map<string, ''|'world'|'region'|'apart'>} conflicts by the id of a conflict
 *
 * @typedef {object} LinkWork
 * @property {RegionComparison} comparison
 * @property {?RegionLink} link the one that holds now; null for a first link
 * @property {Map<string, KindChanges>} changes since that link
 * @property {Map<string, KindPlan>} plans
 */

/* ---------- the decisions ---------- */

/** @returns {{move: number, isSettled: boolean}} what an answer means for a cell or an object in a state */
function decisionFor(state, plan, conflictAnswer) {
  const {same, agreed, conflict} = LINK_STATES;
  if (state === same || state === agreed) return {move: MOVES.none, isSettled: state === agreed};
  if (state === conflict) {
    const isCarried = conflictAnswer === 'world' || conflictAnswer === 'region';
    const move = isCarried ? MOVE_OF_TARGET[otherSide(conflictAnswer)] : MOVES.none;
    return {move, isSettled: !!conflictAnswer};
  }
  const side = state === LINK_STATES.world ? 'world' : 'region';
  const answer = plan.sides[side];
  const move = answer === 'carry' ? MOVE_OF_TARGET[otherSide(side)] : MOVES.none;
  return {move, isSettled: answer !== 'later'};
}
/** A kind that is linked for the first time has no states: one answer holds for every difference. */
const firstMove = ({answer}) =>
  answer === 'world' || answer === 'region' ? MOVE_OF_TARGET[otherSide(answer)] : MOVES.none;

/** @returns {{moves: Uint8Array, isSettled: Uint8Array}} for each cell of the grid */
function decideGround({comparison, changes, plans}, kind) {
  const {cells} = comparison.kinds.find((one) => one.kind === kind);
  const plan = plans.get(kind);
  const change = changes.get(kind);
  if (!change) {
    const move = firstMove(plan);
    return {moves: cells.map((isOther) => (isOther ? move : 0)), isSettled: cells.map(() => 1)};
  }
  const [moves, isSettled] = [new Uint8Array(cells.length), new Uint8Array(cells.length)];
  const put = (cell, {move, isSettled: isDone}) => {
    moves[cell] = move;
    isSettled[cell] = Number(isDone);
  };
  change.states.forEach((state, cell) => {
    if (state !== LINK_STATES.conflict) put(cell, decisionFor(state, plan));
  });
  for (const {id, cells: spot} of change.conflicts) {
    const decision = decisionFor(LINK_STATES.conflict, plan, plan.conflicts.get(id));
    for (const cell of spot) put(cell, decision);
  }
  return {moves, isSettled};
}

/**
 * @typedef {ObjectChange & {move: number, isSettled: boolean, carried: string[]}} ObjectOrder `carried`: the fields that
 *   the other record takes over
 */
/**
 * Without a common past an object that one map lacks was not deleted there: nobody knows. So it is only ever added to the
 * other map, and the link remembers that it is on one of them.
 */
function firstObjectMove(pair, plan) {
  const move = isPairDifferent(pair) ? firstMove(plan) : MOVES.none;
  const source = move === MOVES.toRegion ? pair.world : pair.region;
  return source ? move : MOVES.none;
}

/** @returns {ObjectOrder[]} for every object of a linked kind, also for those that stay as they are */
function decideObjects({comparison, changes, plans}, kind) {
  const plan = plans.get(kind);
  const change = changes.get(kind);
  if (!change) {
    const {pairs} = comparison.kinds.find((one) => one.kind === kind);
    return pairs.map((pair) => ({
      ...{entry: null, list: pair.list, world: pair.world, region: pair.region, isSettled: true},
      ...{move: firstObjectMove(pair, plan), carried: pair.fields},
    }));
  }
  const answers = new Map(change.conflicts.map(({id, item}) => [item, plan.conflicts.get(id)]));
  const {toWorld} = frameMoves(comparison.region);
  return change.items.map((item) => {
    const decision = decisionFor(item.state, plan, answers.get(item));
    const {world, region, fields} = item;
    let carried = [];
    if (decision.move && world && region)
      carried =
        item.state === LINK_STATES.conflict
          ? fieldsBetween(world, movedRecord(region, toWorld))
          : fields[decision.move === MOVES.toRegion ? 'world' : 'region'];
    return {...item, ...decision, carried};
  });
}

/**
 * @typedef {{list: string, record: object, side: string}} EffectObject `side`: the map that the record is on now
 * @typedef {{added: EffectObject[], changed: EffectObject[], removed: EffectObject[], kept: EffectObject[]}} SideEffects
 *   `kept`: only on this map, and staying there
 */
/**
 * What confirming would do to the objects of a kind, told from the very decisions that the transfer follows.
 * @returns {{region: SideEffects, world: SideEffects}} by the map that would change
 */
function objectEffects(work, kind) {
  const noEffects = () => ({added: [], changed: [], removed: [], kept: []});
  const effects = {region: noEffects(), world: noEffects()};
  const plan = work.plans.get(kind);
  if (!plan.isLinked || LINK_GROUND.includes(kind)) return effects;
  const firstTarget = work.changes.has(kind) ? MOVES.none : firstMove(plan);
  for (const {move, carried, list, ...pair} of decideObjects(work, kind)) {
    const target = (move || firstTarget) === MOVES.toRegion ? 'region' : 'world';
    const source = otherSide(target);
    const put = (effect, side) => effects[target][effect].push({list, record: pair[side], side});
    if (!move) {
      if (firstTarget && pair[target] && !pair[source]) put('kept', target);
    } else if (!pair[source]) {
      if (pair[target]) put('removed', target);
    } else if (!pair[target]) put('added', source);
    else if (carried.length) put('changed', target);
  }
  return effects;
}

/** @returns {Map<string, object>} kind → its decisions, for the kinds that will be linked */
function decideAll(work) {
  const linked = LINK_KINDS.filter((kind) => work.plans.get(kind).isLinked);
  return new Map(
    linked.map((kind) => [
      kind,
      LINK_GROUND.includes(kind) ? decideGround(work, kind) : decideObjects(work, kind),
    ]),
  );
}

/* ---------- the objects ---------- */

/** What the other map has to know about a copy: a lock or an exclusion that a folder gave there holds here as well. */
const KEPT_FLAGS = ['isLocked', 'isUnpickable', 'isExcluded'];

/** A record for the other map. Folders, favourites and the words of a person belong to the map that it comes from. */
function copyForOther(record, from, move) {
  const copy = structuredClone(objectFields(movedRecord(record, move)));
  if ('isOnSurface' in record)
    Object.assign(copy, {id: newStructureId()}, bakedSeries(record, from));
  for (const flag of KEPT_FLAGS) if (hasArrangedFlag(record, flag, from)) copy[flag] = true;
  return copy;
}
/** The same record with some fields of the other one; its folder, flags and id stay. */
function withFieldsOf(record, source, fields, move) {
  const moved = movedRecord(source, move);
  const copy = {...record};
  for (const field of fields) {
    if (moved[field] === undefined) delete copy[field];
    else copy[field] = structuredClone(moved[field]);
  }
  return copy;
}

/** The lists of a document while a transfer is worked out: the document itself keeps its own. */
function draftLists(doc) {
  const lists = new Map();
  const listOf = (list) => {
    if (!lists.has(list)) lists.set(list, [...doc[list]]);
    return lists.get(list);
  };
  return {
    lists,
    /** @param {?object} before null: a new one @param {?object} after null: it goes */
    replace(list, before, after) {
      if (before === after) return;
      const records = listOf(list);
      const at = before ? records.indexOf(before) : records.length;
      // an index of -1 would change the last record instead
      if (at < 0) throw new Error(`An object of «${list}» to change is not in its map`);
      if (after) records.splice(at, before ? 1 : 0, after);
      else records.splice(at, 1);
    },
  };
}

/** @returns {{world: ?object, region: ?object}} both records of an object as they will be */
function carriedPair({list, world, region, move, carried}, maps) {
  if (!move) return {world, region};
  const {toWorld, toRegion} = frameMoves(maps.region);
  const isRegion = move === MOVES.toRegion;
  const [source, target, from, way] = isRegion
    ? [world, region, maps.world, toRegion]
    : [region, world, maps.region, toWorld];
  let result = null;
  if (source && target) result = withFieldsOf(target, source, carried, way);
  else if (source) result = copyForOther(source, from, way);
  return {list, ...(isRegion ? {world, region: result} : {world: result, region})};
}

const usedUids = (doc) =>
  new Set(
    ARRANGED_LISTS.flatMap((list) => doc[list].map(({uid}) => uid)).filter(
      (uid) => uid !== undefined,
    ),
  );
/** Both records get one id. One that already has another keeps it: a set or a filter of its map may name it. */
function nameBoth({world, region}, used) {
  const isFree = (uid, side) => !!uid && !used[side].has(uid);
  const shared =
    world?.uid || (isFree(region?.uid, 'world') ? region.uid : null) || newStructureId();
  const named = (record, side) => {
    if (!record || record.uid) return record;
    const uid = isFree(shared, side) ? shared : newStructureId();
    used[side].add(uid);
    return {...record, uid};
  };
  return {world: named(world, 'world'), region: named(region, 'region')};
}

/* ---------- all of it ---------- */

/**
 * @typedef {object} TransferResult nothing of it is in the documents yet
 * @property {{world: DocChange, region: DocChange}} changes
 * @property {?RegionLink} link
 * @typedef {{elev: ?Float32Array, biome: ?Uint8Array, lists: Map<string, object[]>}} DocChange null: as before
 */

/** The ground of both maps with the chosen cells carried over. */
function carryGround(work, decisions) {
  const {comparison, changes} = work;
  const {world, region, grid} = comparison;
  const result = {world: {elev: null, biome: null}, region: {elev: null, biome: null}};
  for (const [side, doc] of Object.entries({world, region})) {
    const move = MOVE_OF_TARGET[side];
    const statesOf = (kind) =>
      changes.get(kind)?.states || comparison.kinds.find((one) => one.kind === kind).cells;
    const heights = decisions.get('heights');
    if (heights?.moves.includes(move)) {
      const shifts = shiftsToward(move, heights, comparison, changes.get('heights')?.was);
      const states = statesOf('heights');
      const kept = keptCells(states, heights.moves, move);
      featherShifts(shifts, grid, (cell) => !states[cell]);
      if (side === 'world') fadeAtFrame(shifts, grid, world);
      result[side].elev = shiftedHeights(doc, {grid, rect: region.rect, shifts, kept});
    }
    const biomes = decisions.get('biomes');
    if (biomes?.moves.includes(move)) {
      const {moves} = biomes;
      const kept = keptCells(statesOf('biomes'), moves, move);
      const carry = changes.has('biomes') ? carriedBiomes : biomesCarriedBySource;
      result[side].biome = carry(doc, {move, moves, kept}, comparison);
    }
  }
  return result;
}

/** The objects of both maps with the chosen ones carried over. @returns what the link has to remember of them as well */
function carryObjects(work, decisions) {
  const maps = {world: work.comparison.world, region: work.comparison.region};
  const drafts = {world: draftLists(maps.world), region: draftLists(maps.region)};
  const used = {world: usedUids(maps.world), region: usedUids(maps.region)};
  const linked = [];
  for (const [kind, orders] of decisions) {
    if (LINK_GROUND.includes(kind)) continue;
    for (const order of orders) {
      const {list, entry, isSettled, state} = order;
      const isWaiting = !isSettled && !!state; // told again next time, against what is remembered now
      if (isWaiting && !entry) continue;
      const isNamed = (side) => !isWaiting || !!entry[side];
      const before = {
        world: isNamed('world') ? order.world : null,
        region: isNamed('region') ? order.region : null,
      };
      const after = nameBoth(isWaiting ? before : carriedPair(order, maps), used);
      for (const side of ['world', 'region']) drafts[side].replace(list, before[side], after[side]);
      const sides = Object.fromEntries(
        ['world', 'region'].map((side) => {
          const record = after[side];
          if (isWaiting) return [side, entry[side] && {...entry[side], uid: record?.uid || entry[side].uid}]; // prettier-ignore
          return [side, record && {uid: record.uid, was: printsOf(record)}];
        }),
      );
      if (sides.world || sides.region) linked.push({list, ...sides});
    }
  }
  return {world: drafts.world.lists, region: drafts.region.lists, linked};
}

/** What the link remembers of the ground: the state after the transfer, and the old one where a change still waits. */
function packLinkGround(kind, {isSettled}, {before, after}, was) {
  const isHeights = kind === 'heights';
  const packed = ['world', 'region'].map((side) => {
    const [old, now] = [before[side][kind], after[side][kind]];
    const values = isHeights ? halvesOf(now) : now.slice();
    if (was)
      for (let cell = 0; cell < values.length; cell++) {
        if (isSettled[cell]) continue;
        // what the transfer itself has done here, at its soft edge, is no change of the person
        if (isHeights) values[cell] = was[side][cell] + Math.round((now[cell] - old[cell]) * 2);
        else if (now[cell] === old[cell] || isOtherBiome(old[cell], was[side][cell]))
          values[cell] = was[side][cell]; // also when new heights have changed the climate under a biome that waits
      }
    return [side, b64(isHeights ? bytesOf(values) : values)];
  });
  return Object.fromEntries(packed);
}

/** @param {LinkWork} work @returns {TransferResult} */
function workOutTransfer(work) {
  const {comparison, changes} = work;
  const {world, region, grid, ground} = comparison;
  const decisions = decideAll(work);
  const grounds = carryGround(work, decisions);
  const objects = carryObjects(work, decisions);
  const count = objects.linked.length;
  if (count > MAX_LINKED_OBJECTS) throw new Error(`Too many objects for a link: ${count}`);
  const afterOf = (doc, {elev: heights, biome: biomes}, lists) => {
    if (!heights && !biomes && !lists.has('lakes')) return null;
    const own = {elev: heights || doc.elev, biome: biomes || doc.biome};
    return groundOnGrid({...doc, ...own, ...Object.fromEntries(lists)}, grid, region.rect);
  };
  const after = {
    world: afterOf(world, grounds.world, objects.world) || ground.world,
    region: afterOf(region, grounds.region, objects.region) || ground.region,
  };
  const packed = (kind) =>
    decisions.has(kind)
      ? packLinkGround(kind, decisions.get(kind), {before: ground, after}, changes.get(kind)?.was)
      : null;
  const kinds = [...decisions.keys()];
  return {
    changes: {
      world: {...grounds.world, lists: objects.world},
      region: {...grounds.region, lists: objects.region},
    },
    link: kinds.length
      ? {kinds, grid, heights: packed('heights'), biomes: packed('biomes'), objects: objects.linked}
      : null,
  };
}
