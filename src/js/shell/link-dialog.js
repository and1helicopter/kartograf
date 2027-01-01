/* ================= Dialog «Связать с миром»: comparing, choosing, confirming, and breaking the link ================= */
// Until it is confirmed the dialog only reads. What is chosen in it lives here, so leaving it in any way changes nothing.

/** @type {?(LinkWork & {isRunning: boolean, problem: string})} while the dialog is open */
let linkWork = null;

/* ---------- comparing ---------- */

/** What is chosen before the person has chosen anything: no transfer, and no answer to what has to be asked. */
function planFor(found, {link, changes}) {
  const {kind, count} = found;
  const isLinked = changes.has(kind);
  const answer = isLinked || !count ? '' : link ? 'local' : '';
  return {
    ...{isLinked: isLinked || (!link && !count), answer},
    sides: {world: 'later', region: 'later'},
    conflicts: new Map(),
  };
}

/** @returns {LinkWork} a new comparison with nothing chosen */
function beginLinkWork(region) {
  const found = compareRegion(region);
  const {link} = region;
  const isFitting = link && isLinkFitting(link, found.grid);
  const changes = isFitting ? linkChanges(found, link) : new Map();
  const comparison = {...found, kinds: withoutLinked(found.kinds, changes)};
  const work = {comparison, link, changes, isOutdated: !!link && !isFitting};
  const known = {link: isFitting ? link : null, changes};
  const plans = comparison.kinds.map((one) => [one.kind, planFor(one, known)]);
  return {...work, plans: new Map(plans), isRunning: false, problem: ''};
}

const hasChanges = ({world, region, agreed, conflicts}) =>
  !!(world || region || agreed || conflicts.length);
/** @returns {{kind: string, count: number}[]} kinds that differ and have not been linked */
const newDifferences = ({comparison, changes}) =>
  comparison.kinds.filter(({kind, count}) => count && !changes.has(kind));
const openConflicts = ({changes, plans}) =>
  [...changes.values()].flatMap(({kind, conflicts}) => {
    const {isLinked, conflicts: answers} = plans.get(kind);
    return isLinked ? conflicts.filter(({id}) => !answers.get(id)) : [];
  });

/* ---------- whether it can be confirmed ---------- */

/** Whether confirming would do anything to a link that holds already. */
function isAnythingChosen({changes, plans}) {
  return [...plans].some(([kind, {isLinked, sides, conflicts}]) => {
    const change = changes.get(kind);
    if (isLinked !== !!change) return true;
    if (!isLinked) return false;
    if (change.agreed) return true; // the link can take it in, and only when the person asks for it
    const isSideChosen = ['world', 'region'].some(
      (side) => change[side] && sides[side] !== 'later',
    );
    return isSideChosen || [...conflicts.values()].some(Boolean);
  });
}

/** @returns {string} why the link cannot be made now; empty when it can */
function linkGoReason() {
  const {plans, isRunning, problem} = linkWork;
  if (isRunning) return 'Записываю копию перед переносом…';
  if (problem) return problem;
  const left = newDifferences(linkWork).filter(({kind}) => !plans.get(kind).answer).length;
  const disputed = openConflicts(linkWork).length;
  if (left) return `Выберите, что делать с отличиями. Осталось: ${left + disputed}`;
  if (disputed) return `Решите, что делать с конфликтами. Осталось: ${disputed}`;
  if (![...plans.values()].some(({isLinked}) => isLinked))
    return linkWork.link
      ? 'Ни один вид данных не связан. Чтобы убрать связь совсем, нажмите «Разорвать связь»'
      : 'Ни один вид данных не связан. Свяжите хотя бы один';
  const {link, isOutdated} = linkWork;
  if (link && !isOutdated && !isAnythingChosen(linkWork)) return 'Ничего не выбрано для переноса';
  return transferBlock(linkWork);
}
const LINK_READY =
  'Сначала в «Восстановление» ляжет копия проекта. В каждой изменённой карте появится один шаг, и отменить его можно отдельно.';

function syncLinkGo() {
  const reason = linkGoReason();
  setText($('linkReason'), reason || LINK_READY);
  showLinkEffects(linkWork);
  setAttribute($('linkGo'), 'aria-disabled', String(!!reason));
  $('linkKinds').inert = linkWork.isRunning;
  setHidden($('linkBreak'), !linkWork.link);
  $('linkBreak').disabled = linkWork.isRunning;
}

/* ---------- drawing ---------- */

function linkOriginText({link, isOutdated, changes}) {
  if (isOutdated)
    return 'Карты связаны, но сетка мира или место региона с тех пор изменились, и прежнее состояние к ним не подходит. Видно только, чем карты отличаются сейчас. Выберите заново, что связать.';
  if (!link)
    return 'Общей точки отсчёта нет: в проекте не записано, какой была эта местность, когда регион создали. Поэтому видно только, чем две карты отличаются сейчас, а не какую из них меняли.';
  return [...changes.values()].some(hasChanges)
    ? 'Карты связаны. Показано, что изменилось в каждой с прошлой связи. Ничего не переносится, пока вы не подтвердите.'
    : 'Карты связаны. С прошлой связи ни одна не изменилась.';
}

/** @returns {HTMLElement[]} a row for each kind that asks for something, and one for all the others */
function linkRows() {
  const {comparison, changes, plans, link, isOutdated} = linkWork;
  const controlOf = (kind) => ({
    plan: plans.get(kind),
    choose(change, {isRedrawn = false} = {}) {
      const plan = Object.assign(plans.get(kind), change);
      linkWork.problem = '';
      if (isRedrawn) {
        renderLinkRows();
        $('linkKinds').querySelector(`[name="linked-${kind}"]`)?.focus();
      }
      syncLinkGo();
      return plan;
    },
  });
  const rows = [];
  const quiet = [];
  for (const found of comparison.kinds) {
    const {kind, count} = found;
    const change = changes.get(kind);
    const control = controlOf(kind);
    if (change && hasChanges(change)) rows.push(linkedKindRow(change, comparison, control));
    else if (!change && count) rows.push(newKindRow(found, comparison, control));
    else quiet.push([kind, control.plan, control.choose]);
  }
  const title =
    link && !isOutdated
      ? 'Без изменений. Отмеченное связано:'
      : 'Без отличий. Отмеченное будет связано:';
  if (quiet.length) rows.push(quietKindsRow(title, quiet));
  return rows;
}
const renderLinkRows = () => $('linkKinds').replaceChildren(...linkRows());

function renderLinkDialog() {
  const {comparison, changes, link, isOutdated} = linkWork;
  const {region, world} = comparison;
  const isLinked = !!link && !isOutdated;
  setText($('linkTitle'), isLinked ? 'Связь региона с миром' : 'Связать регион с миром');
  setText($('linkGo'), isLinked ? 'Синхронизировать' : 'Связать');
  $('linkPlace').replaceChildren(
    labelElement([
      {text: 'Регион'},
      userPiece(docName(region)),
      {text: 'и его место в мире'},
      userPiece(docName(world)),
    ]),
  );
  setText($('linkOrigin'), linkOriginText(linkWork));
  renderLinkRows();
  const marks = isLinked ? marksOfChanges(changes, comparison) : marksOfDifferences(comparison);
  drawRegionDifference($('linkPicture'), comparison, marks);
  $('linkLegend').replaceChildren(
    ...(isLinked ? changesLegend(changes, comparison) : linkLegend(comparison)),
  );
  $('linkMethod').replaceChildren(...linkMethod(comparison, changes));
  syncLinkGo();
}

/* ---------- opening and leaving ---------- */

/** Compares a region with the world and shows the result. Neither map changes. */
function openRegionLink(region) {
  const reason = regionLinkBlock(region)?.reason;
  if (reason) {
    showBlock(null, {reason});
    return;
  }
  linkWork = beginLinkWork(region);
  setHidden($('linkStale'), true);
  renderLinkDialog();
  openModal('linkModal', $('linkKinds').querySelector('input') || $('linkCancel'));
}
/** Called when the dialogs close: the grids of both maps are not kept. */
function forgetLinkWork() {
  linkWork = null;
}

/* ---------- confirming ---------- */

/** One of the maps has changed since it was compared: what was chosen was chosen for another state. */
function compareLinkAgain() {
  const {region} = linkWork.comparison;
  if (!isDocOpen(region) || regionLinkBlock(region)) {
    closeModals();
    toast('Региона или мира больше нет в проекте: связывать нечего');
    return;
  }
  linkWork = beginLinkWork(region);
  renderLinkDialog();
  setHidden($('linkStale'), false);
  $('linkStale').focus();
}

function goToOpenChoice() {
  const open = [...$('linkKinds').querySelectorAll('[role="radiogroup"]')];
  open
    .find((box) => !box.querySelector(':checked'))
    ?.querySelector('input')
    .focus();
}

const LINK_SUCCESSES = {
  done: 'Карты связаны. Дальше они меняются независимо, пока вы не откроете связь снова',
  undrawn:
    'Карты связаны, но показать их заново не удалось. Сохраните проект и откройте его снова: перенос в нём уже есть',
};
const LINK_FAILURES = {
  noCopy:
    'Браузер не дал записать копию проекта, поэтому ничего не перенесено: обе карты прежние. Освободите место и попробуйте ещё раз',
  failed: 'Перенести не удалось, обе карты прежние. Сохраните проект и попробуйте ещё раз',
};
async function confirmLink() {
  if (linkWork.isRunning) return;
  linkWork.problem = '';
  if (!isComparisonFresh(linkWork)) {
    compareLinkAgain();
    return;
  }
  if (linkGoReason()) {
    syncLinkGo();
    goToOpenChoice();
    return;
  }
  const work = linkWork;
  work.isRunning = true;
  setHidden($('linkStale'), true);
  syncLinkGo();
  let result = 'failed';
  try {
    result = await applyTransfer(work, () => linkWork === work);
  } catch (error) {
    console.error(error); // nothing has been written: after that `applyTransfer` does not fail any more
  } finally {
    work.isRunning = false; // also of a dialog that has been left meanwhile
  }
  if (LINK_SUCCESSES[result]) toast(LINK_SUCCESSES[result]);
  if (linkWork !== work) return;
  if (LINK_SUCCESSES[result]) closeModals();
  else if (result === 'stale') compareLinkAgain();
  else {
    work.problem = LINK_FAILURES[result] || '';
    syncLinkGo();
  }
}
$('linkGo').onclick = confirmLink;

async function askBreakLink() {
  const work = linkWork;
  const {region} = work.comparison;
  const isSure = await askBox(
    'Разорвать связь с миром?',
    'Регион и мир останутся такими, как сейчас, и станут независимыми.',
    'Разорвать связь',
    'Связь не входит в историю шагов. Если связать карты снова, придётся заново решить, что делать с отличиями.',
  );
  if (!isSure || linkWork !== work || !isDocOpen(region)) return;
  if (!mayEditProject()) return;
  breakLink(region);
  closeModals();
  toast('Связь разорвана. Содержимое карт не изменилось');
}
$('linkBreak').onclick = askBreakLink;
i18nHooks.push(() => linkWork && renderLinkDialog());

/* ---------- the command ---------- */

/** The region that the command means: the one pointed at in «Области», or else the open one. */
function regionInHand() {
  const {current} = areaTree;
  if (docs.regions.includes(current)) return current;
  return isRegion() ? active : null;
}
/** @returns {?Block} */
function regionLinkBlock(region) {
  const inAreas = {fixLabel: 'Открыть «Области»', fix: () => openStructure('places')};
  if (!docs.regions.length) return {reason: 'В проекте нет регионов: связывать с миром нечего'};
  if (!region) return {reason: 'Выберите регион в «Структура → Области»', ...inAreas};
  const reason = regionCompareBlock(region);
  return reason ? {reason} : null;
}

addCommands([
  {
    id: 'linkRegion',
    icon: 'region',
    name: 'Связать с миром…',
    fullName: 'Связать регион с миром…',
    words: 'синхронизация синхронизировать отличия сравнить вложенная карта конфликт',
    desc: 'Сравнить регион с его местом в мире и выбрать, что с чем связать. До подтверждения обе карты не меняются.',
    keepsPause: true,
    run: () => openRegionLink(regionInHand()),
    block: () => regionLinkBlock(regionInHand()),
  },
]);
