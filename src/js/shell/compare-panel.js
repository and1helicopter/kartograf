/* ================= Panel «Сравнение»: with what, how, and what is different ================= */

/** What can be compared with the open map, under the values of the list. @returns {Map<string, MapRef>} */
function compareRefs() {
  const history = historyOf();
  const way = stepsTo(history.open.tip).reverse();
  const steps = [...way, history.root].filter((step) => step !== newestStep());
  const branches = history.branches.filter((branch) => branch !== history.open);
  return new Map([
    ...steps.map((step) => [`step:${step.id}`, {step}]),
    ...branches.map((branch) => [`branch:${branch.id}`, {step: branch.tip, branch}]),
    ...[...versionList()].sort(newestFirst).map((version) => [`version:${version.id}`, {version}]),
  ]);
}
const refName = ({step, version, branch}) => {
  if (version) return `${version.name} · ${storedDate(version.at)}`;
  if (branch) return labelText(branchLabel(branch));
  const name = step.parent ? labelText(stepLabel(active, step)) : tr('Начало');
  return `${name} · ${historyTime(step.at)}`;
};
const isSameMapRef = (one, other) => one.step === other.step && one.version === other.version;

function fillCompareList() {
  const groups = {step: [], branch: [], version: []};
  const refs = compareRefs();
  for (const [value, ref] of refs) {
    const option = new Option(refName(ref), value);
    option.dataset.noi18n = ''; // names of the person among the words of the page, already translated
    groups[value.split(':')[0]].push(option);
  }
  const titles = {step: 'Шаги', branch: 'Другие ветки', version: 'Версии'};
  const list = $('compareRef');
  const key = JSON.stringify([lang(), ...[...refs].map(([value, ref]) => [value, refName(ref)])]);
  if (list.dataset.shown !== key) {
    list.dataset.shown = key;
    const none = new Option('Не выбрано', '');
    const parts = Object.entries(groups).map(([kind, options]) => {
      const group = document.createElement('optgroup');
      group.label = titles[kind];
      group.append(...options);
      return group;
    });
    list.replaceChildren(none, ...parts.filter((group) => group.children.length));
  }
  const chosen = comparison && [...refs].find(([, ref]) => isSameMapRef(ref, comparison.ref));
  list.value = chosen ? chosen[0] : '';
  list.disabled = !refs.size;
  return refs.size;
}

/* ---------- what is different ---------- */

const differenceRow = (kind, name) => {
  const swatch = document.createElement('i');
  swatch.style.background = DIFFERENCE_COLOURS[kind] || MAPCOL.sel;
  const label = document.createElement('span');
  label.textContent = name;
  const row = document.createElement('span');
  row.className = 'differencerow';
  row.append(swatch, label);
  return row;
};
function mapShareText(count) {
  const share = (count / (N * N)) * 100;
  return share >= 0.1 ? localNumber(Math.round(share * 10) / 10) : 'меньше 0,1';
}

/** @returns {HTMLElement[]} */
function differenceBody({full, doc, difference}) {
  const {higher, lower, biomes, most, ops} = difference;
  const rows = [
    higher && differenceRow('higher', `Раньше было выше: ${mapShareText(higher)} % карты`),
    lower && differenceRow('lower', `Раньше было ниже: ${mapShareText(lower)} % карты`),
    biomes && differenceRow('biomes', `Был другой биом: ${mapShareText(biomes)} % карты`),
  ].filter(Boolean);
  const body = [];
  if (rows.length) body.push(cardList(rows));
  else body.push(cardText('Земля одинаковая.'));
  if (most) body.push(cardText(`Наибольшая разница высот: ${localNumber(Math.round(most))} м.`));
  if (ops.length) {
    body.push(differenceRow('objects', 'Объекты, если сравнить с картой сейчас:'));
    body.push(cardList(kindRows(ops)));
  } else body.push(cardText('Объекты одинаковые.'));
  if (full.hasOtherStyle)
    body.push(cardText('Стиль карты тоже был другим. Обе картины показаны в нынешнем стиле.'));
  if (full.km !== doc.km)
    body.push(cardText('Размер карты в километрах был другим: места сопоставлены по клеткам.'));
  body.push(cardText('Высоты хранятся с шагом 0,5 м: разница до 0,5 м не считается отличием.'));
  return body;
}

/* ---------- the panel ---------- */

const isComparePanelShown = () => isPanelShown('compare');

/**
 * Opens the one place where maps are compared.
 * @param {MapRef} [ref] the step before the last edit when it is left out
 */
function openCompare(ref) {
  const reason = compareBlock();
  if (reason) {
    showBlock(null, {reason});
    return;
  }
  if (!isFlatShown()) switchSpace('map');
  openPanel('compare');
  const wanted = ref || (newestStep().parent && {step: newestStep().parent});
  if (wanted) compareWith(wanted);
  syncCompare();
  $('compareRef').focus({preventScroll: true});
}
function closeCompare() {
  endComparison();
  if (frameLayout.panels.compare.isOpen) closePanel('compare');
}

/** The panel and what lies over the map follow what is compared, the views and the history. */
function syncCompare() {
  if (!active) return;
  // the panel has been closed in some other way, or another workspace is open
  const isOver = comparison && (!frameLayout.panels.compare.isOpen || !isHome());
  if (isOver) {
    endComparison(); // it comes back here
    return;
  }
  syncCompareStage();
  if (!isComparePanelShown()) return;
  const count = fillCompareList();
  setHidden($('compareNone'), count > 0);
  setHidden($('compareWork'), !comparison);
  setHidden($('compareEnded'), !comparisonNews || !!comparison);
  setText($('compareEnded'), comparisonNews);
  setHidden($('compareIdle'), !count || !!comparison);
  for (const button of $('compareWays').children)
    setAttribute(button, 'aria-pressed', String(button.dataset.way === compareLook.way));
  setHidden($('compareHold'), compareLook.way !== 'hold');
  setHidden($('compareWipeNote'), compareLook.way !== 'wipe');
  $('compareMarks').checked = compareLook.hasMarks;
  setHidden($('compareFlat'), !comparison || isFlatShown());
  setHidden($('compareCoarse'), !isDetailLeftOut());
  setHidden($('compareScene'), !comparison || !isFlatShown() || !isSceneShown());
  const box = $('compareSummary');
  if (box.comparison === comparison && box.dataset.lang === lang()) return;
  box.comparison = comparison;
  box.dataset.lang = lang();
  box.replaceChildren(...(comparison ? differenceBody(comparison) : []));
}

$('compareWays').append(
  ...Object.entries(COMPARE_WAYS).map(([way, name]) => {
    const button = document.createElement('button');
    button.dataset.way = way;
    button.textContent = name;
    button.onclick = () => {
      compareLook.way = way;
      compareLook.isHeld = false;
      syncCompare();
    };
    return button;
  }),
);
$('compareRef').onchange = ({target}) => {
  const ref = compareRefs().get(target.value);
  if (ref) compareWith(ref);
  else endComparison();
};
$('compareMarks').onchange = ({target}) => {
  compareLook.hasMarks = target.checked;
  needsDraw = true;
};
$('compareEnd').onclick = closeCompare;
$('compareOpenFlat').onclick = () => switchSpace('map');

const holdButton = $('compareHold');
holdButton.onpointerdown = (e) => {
  if (e.button) return;
  holdButton.setPointerCapture(e.pointerId);
  holdPast(true);
};
for (const end of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'])
  holdButton.addEventListener(end, () => holdPast(false));
holdButton.onkeydown = (e) => {
  if (![' ', 'Enter'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation(); // the map would take the key for moving it
  holdPast(true);
};
holdButton.onkeyup = (e) => {
  if ([' ', 'Enter'].includes(e.key)) holdPast(false);
};
window.addEventListener('blur', () => holdPast(false));

addCommands([
  {
    id: 'compareMap',
    group: 'display',
    name: 'Сравнить',
    fullName: 'Сравнить с прежней картой',
    words: 'история версия шаг было стало отличия разница шторка',
    desc: 'Посмотреть прежний шаг или версию рядом с открытой картой. Карта и история не меняются.',
    keepsPause: true,
    run: () => (isComparePanelShown() ? closeCompare() : openCompare()),
    isOn: isComparePanelShown,
    block: blockAwayFromHome,
  },
]);
