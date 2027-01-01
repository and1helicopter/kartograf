/* ================= Saved selections: objects under a name, and sets put together from other sets ================= */
// A plain set names its objects. A made one names two other sets, so it follows them when they change.

const PICK_SET_WORDS = {
  union: 'Всё из обоих',
  common: 'Только общие',
  minus: 'Первое без второго',
};
let arePickSetsOpen = false;
/** What the next made set will be. */
const pickSetDraft = {kind: 'union', first: '', second: ''};

const pickSetById = (id) => active.pickSets.find((set) => set.id === id) || null;
/** Placed objects are born with an id, the others get one when something has to name them. */
const keyOfRef = ({record}) => record.id || record.uid || '';
const giveRefKey = ({record}) => record.id || giveUid(record);

/** @param {?object} set @param {Set<string>} [seen] sets on the way here: one that leads to itself is empty @returns {Set<string>} */
function keysOfPickSet(set, seen = new Set()) {
  if (!set || seen.has(set.id)) return new Set();
  if (!set.kind) return new Set(set.objects);
  const inside = new Set([...seen, set.id]);
  const [first, second] = set.of.map((id) => keysOfPickSet(pickSetById(id), inside));
  if (set.kind === 'union') return new Set([...first, ...second]);
  const isShared = set.kind === 'common';
  return new Set([...first].filter((key) => second.has(key) === isShared));
}
/** @returns {Map<string, Ref>} every object that a set may name */
function refsByKey() {
  const known = new Map();
  for (const [list, records] of Object.entries(objectLists()))
    for (const record of records) {
      const key = keyOfRef({record});
      if (key) known.set(key, {list, record});
    }
  return known;
}
const refsOfPickSet = (set, known = refsByKey()) =>
  [...keysOfPickSet(set)].map((key) => known.get(key)).filter(Boolean);

/* ---------- changes ---------- */

/** One step for a change of the list. */
function changePickSets(change) {
  pushUndo();
  active.pickSets = change(active.pickSets);
  saveActive();
  renderToolBody();
  syncRibbon();
  scheduleSave();
}
function mayAddPickSet() {
  if (!mayEdit()) return false;
  const isFull = active.pickSets.length >= MAX_PICK_SETS;
  if (isFull) showBlock(null, {reason: ID_LISTS.pickSets.over});
  return !isFull;
}
/** @returns {Promise<?string>} a free name, or null when the person has changed their mind or the map is another one */
async function askPickSetName(title, value, own = '') {
  const doc = active;
  const name = await askName({
    ...{title, value, goText: 'Сохранить', maxLength: MAX_STRUCTURE_NAME},
  });
  if (!name || active !== doc || !mayEdit()) return null;
  if (name !== own && active.pickSets.some((set) => set.name === name)) {
    showBlock(null, {reason: 'Выделение с таким названием уже есть'});
    return null;
  }
  return name;
}
const nextPickSetName = () =>
  freeStructureWord(
    tr('Выделение'),
    active.pickSets.map(({name}) => name),
  );

async function savePickSet() {
  const refs = selectedRefs();
  if (!refs.length || !mayAddPickSet()) return;
  const name = await askPickSetName('Сохранить выделение', nextPickSetName());
  if (!name) return;
  const present = presentRefs(refs);
  changePickSets((sets) => [
    ...sets,
    {id: newStructureId(), name, objects: present.map(giveRefKey)},
  ]);
  toast('Выделение сохранено');
}
async function makePickSet() {
  const {kind, first, second} = pickSetDraft;
  if (!pickSetById(first) || !pickSetById(second) || first === second) {
    showBlock(null, {reason: 'Выберите два разных выделения'});
    return;
  }
  if (!mayAddPickSet()) return;
  const name = await askPickSetName('Составить выделение', nextPickSetName());
  if (!name || !pickSetById(first) || !pickSetById(second)) return;
  changePickSets((sets) => [...sets, {id: newStructureId(), name, kind, of: [first, second]}]);
}
function updatePickSet({id}) {
  const refs = presentRefs(selectedRefs());
  if (!refs.length || !mayEdit()) return;
  changePickSets((sets) =>
    sets.map((set) => (set.id === id ? {...set, objects: refs.map(giveRefKey)} : set)),
  );
  toast('Выделение обновлено');
}
async function renamePickSet({id, name: own}) {
  if (!mayEdit()) return;
  const name = await askPickSetName('Название выделения', own, own);
  if (name) changePickSets((sets) => sets.map((set) => (set.id === id ? {...set, name} : set)));
}
function dropPickSet({id}) {
  const user = active.pickSets.find(({of}) => of?.includes(id));
  if (user) {
    showBlock(null, {reason: 'Из этого выделения составлено другое. Сначала удалите то'});
    return;
  }
  if (mayEdit()) changePickSets((sets) => sets.filter((set) => set.id !== id));
}

/* ---------- the panel ---------- */

function openPickSets() {
  if (arePickSetsShown() && propsTab === 'tool') {
    closePickSets();
    return;
  }
  arePickSetsOpen = true;
  propsTab = 'tool';
  openProps();
  renderToolBody();
}
function closePickSets() {
  arePickSetsOpen = false;
  renderToolBody();
}
function arePickSetsShown() {
  return arePickSetsOpen && isHome();
}

const madeOfText = ({kind, of}) => {
  const [first, second] = of.map((id) => pickSetById(id)?.name || '—');
  return `${tr(PICK_SET_WORDS[kind])}: ${first}, ${second}`;
};
function pickSetRow(set, k, known) {
  const refs = refsOfPickSet(set, known);
  const row = makeElement('div', 'objectrow');
  const empty = refs.length ? '' : 'Объектов из этого выделения на карте нет';
  const text = makeElement('div', '');
  text.append(userText('b', '', `${set.name}: ${refs.length}`));
  if (set.kind) text.append(document.createElement('br'), userText('small', '', madeOfText(set)));
  const select = (mode) => () => changeSelection(refs, mode);
  row.append(
    text,
    cardButton(`pickSetGo${k}`, 'Выделить', select(''), {blocked: empty}),
    buttonRow(
      cardButton(`pickSetAdd${k}`, 'Добавить к выделенным', select('add'), {blocked: empty}),
      !set.kind &&
        cardButton(`pickSetTake${k}`, 'Заменить нынешними', () => updatePickSet(set), {
          blocked: selectedRefs().length ? '' : 'Сначала выделите объекты',
        }),
      cardButton(`pickSetName${k}`, 'Переименовать', () => renamePickSet(set)),
      cardButton(`pickSetDrop${k}`, 'Удалить', () => dropPickSet(set)),
    ),
  );
  return row;
}
function pickSetMaker() {
  const field = (key, label) => {
    const select = document.createElement('select');
    select.add(areaOption('', 'Выберите'));
    for (const {id, name} of active.pickSets) select.add(areaOption(id, name, true));
    select.value = pickSetById(pickSetDraft[key]) ? pickSetDraft[key] : '';
    select.onchange = () => (pickSetDraft[key] = select.value);
    return labelledField(`pickSet-${key}`, label, select);
  };
  return objectSection('pickSetMaker', 'Составить из двух', () => [
    field('first', 'Первое'),
    choiceRow(
      ...['pickSetKind', 'Как', Object.entries(PICK_SET_WORDS), pickSetDraft.kind],
      (kind) => (pickSetDraft.kind = kind),
    ),
    field('second', 'Второе'),
    hintLine('Составное выделение следует за обоими: если они изменятся, изменится и оно.'),
    buttonRow(cardButton('pickSetMake', 'Составить', makePickSet)),
  ]);
}
/** Fills the card; called with every change of «Свойства». */
function renderPickSets() {
  const card = $('pickSetCard');
  card.hidden = !arePickSetsShown();
  if (card.hidden) return;
  const known = refsByKey();
  const title = makeElement('div', 'cardtitle');
  title.append(
    makeElement('h2', '', 'Сохранённые выделения'),
    cardButton('pickSetsClose', 'Закрыть', closePickSets),
  );
  const count = selectedRefs().length;
  const parts = [
    title,
    buttonRow(
      cardButton('pickSetSave', `Сохранить выделенное: ${count}`, savePickSet, {
        blocked: count ? '' : 'Сначала выделите объекты',
      }),
    ),
    !active.pickSets.length &&
      hintLine('Выделите объекты и сохраните их под названием, чтобы потом выделить снова.'),
    ...active.pickSets.map((set, k) => pickSetRow(set, k, known)),
    active.pickSets.length > 1 && pickSetMaker(),
  ];
  putKeepingFocus(card, parts.filter(Boolean));
}
