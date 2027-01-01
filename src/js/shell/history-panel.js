/* ================= Panel «История и версии»: the timeline, its branches and the limits ================= */
const HISTORY_PANES = {
  stepsTab: 'historySteps',
  versionsTab: 'historyVersions',
  scenariosTab: 'historyScenarios',
};
const MAX_BRANCH_NAME = 40;
let historyPane = 'historySteps';
let renamedBranch = null; // the branch whose name is being typed
let isHistoryDue = false; // the list is drawn again in the next frame

const isHistoryShown = () => isPanelShown('history');

/** @returns {string} why the history cannot be changed now; empty when it can */
function historyBlock() {
  if (inSketch()) return 'В эскизе свой список шагов';
  if (stroke) return 'Сначала закончите мазок';
  return '';
}

/** Navigation is allowed in a view for looking, like undo in the header. */
function openStep(step) {
  const reason = historyBlock();
  if (reason) showBlock(null, {reason});
  else goToStep(step);
}

function mayChangeHistory() {
  const reason = historyBlock();
  if (reason) showBlock(null, {reason});
  return !reason && mayEdit();
}

/* ---------- pieces of a row ---------- */

const localeName = () => (lang() === 'en' ? 'en-GB' : 'ru-RU');
const localNumber = (value) => value.toLocaleString(localeName());
const historyTime = (at) =>
  new Date(at).toLocaleTimeString(localeName(), {hour: '2-digit', minute: '2-digit'});

/** A name in pieces: only the words of the page are translated. */
function labelElement(pieces) {
  const label = document.createElement('span');
  label.className = 'steplabel';
  for (const {text, isUser} of pieces) {
    const part = document.createElement('span');
    part.textContent = text;
    if (isUser) part.dataset.noi18n = '';
    label.append(part, ' ');
  }
  return label;
}

function smallNote(text, isUntranslated = false) {
  const note = document.createElement('small');
  note.textContent = text;
  if (isUntranslated) note.dataset.noi18n = '';
  return note;
}

const branchLabel = ({name, isMain}) =>
  name ? [{text: name, isUser: !isMain}] : [{text: 'Прежнее продолжение'}];

function dotsButton(title, items) {
  const button = document.createElement('button');
  button.className = 'panebtn';
  button.innerHTML = studioIcon('dots');
  button.title = title;
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.onclick = () => toggleMenu(button, items());
  return button;
}

/** Arrows go along a list; right and left go between a row and its menu, so Tab passes the list in one stop. */
function bindRowKeys(list) {
  list.addEventListener('keydown', (e) => {
    const row = e.target.closest('li');
    if (!row || e.target.matches('input')) return;
    const rows = [...list.children];
    const step = {ArrowUp: -1, ArrowDown: 1}[e.key];
    const edge = {Home: rows[0], End: rows.at(-1)}[e.key];
    let next = null;
    if (step) next = rows[rows.indexOf(row) + step]?.querySelector('button');
    else if (edge) next = edge.querySelector('button');
    else if (e.key === 'ArrowRight') next = row.querySelector('.panebtn');
    else if (e.key === 'ArrowLeft') next = row.querySelector('button');
    else return;
    e.preventDefault();
    e.stopPropagation();
    next?.focus();
  });
  list.addEventListener('contextmenu', (e) => {
    const menu = e.target.closest('li')?.querySelector('.panebtn');
    if (!menu) return;
    e.preventDefault();
    menu.click();
  });
}

/* ---------- the timeline ---------- */

function stepItems(step) {
  const isGone = excludedSteps(historyOf()).has(step.id);
  const isAhead = !isOnWay(newestStep(), step);
  let blocked = historyBlock() || editBlock()?.reason || '';
  if (isGone) blocked ||= 'Этот шаг уже исключён';
  if (isAhead) blocked ||= 'Шаг впереди: сначала перейдите к нему';
  return [
    {
      label: 'Перейти к шагу',
      blocked: step === newestStep() ? 'Карта сейчас на этом шаге' : historyBlock(),
      run: () => openStep(step),
    },
    {
      label: 'Сравнить с открытой картой',
      blocked: step === newestStep() ? 'Карта сейчас на этом шаге' : compareBlock(),
      run: () => openCompare({step}),
    },
    {label: 'Исключить…', blocked, run: () => previewExclusion(step)},
  ];
}

function stepRow(step, {isAhead, isGone}) {
  const row = document.createElement('li');
  const isRoot = !step.parent;
  const isCurrent = step === newestStep();
  row.dataset.step = step.id;
  row.classList.toggle('ahead', isAhead);
  row.classList.toggle('gone', isGone);
  const open = document.createElement('button');
  open.className = 'steprow';
  open.tabIndex = isCurrent ? 0 : -1;
  if (isCurrent) open.setAttribute('aria-current', 'step');
  open.append(labelElement(isRoot ? [{text: 'Начало'}] : stepLabel(active, step)));
  if (isGone) open.append(smallNote('исключён'));
  open.append(smallNote(historyTime(step.at), true));
  open.onclick = () => openStep(step);
  row.append(open);
  if (!isRoot) {
    const menu = dotsButton('Действия с шагом', () => stepItems(step));
    menu.tabIndex = -1;
    row.append(menu);
  }
  return row;
}

/** A continuation that leaves the open way at a step. */
function forkRow(branch, count) {
  const row = document.createElement('li');
  row.className = 'fork';
  const open = document.createElement('button');
  open.className = 'steprow';
  open.tabIndex = -1;
  open.dataset.fork = branch.id;
  open.append(labelElement(branchLabel(branch)), smallNote(`шагов: ${count}`));
  open.title = 'Открыть ветку';
  open.onclick = () => openStep(branch.tip);
  row.append(open);
  return row;
}

/** The newest step is on top; a continuation stands right above the step that it leaves. */
function timelineRows(history) {
  const way = [history.root, ...stepsTo(history.open.tip)];
  const gone = excludedSteps(history);
  const forks = history.branches
    .filter((branch) => branch !== history.open)
    .map((branch) => ({branch, from: commonStep(history.open.tip, branch.tip)}));
  const depth = stepDepth(history.at);
  return way
    .flatMap((step, k) => [
      stepRow(step, {isAhead: k > depth, isGone: gone.has(step.id)}),
      ...forks
        .filter(({from, branch}) => from === step && branch.tip !== step)
        .map(({branch}) => forkRow(branch, stepDepth(branch.tip) - k)),
    ])
    .reverse();
}

/** The sketch has a list of its own; phase 7 joins it to the timeline of the project. */
function sketchRows() {
  const [back, ahead] = [skUndoStack.length, skRedoStack.length];
  const go = (steps) => {
    for (let k = 0; k < Math.abs(steps); k++) skUndoStep(Math.sign(steps));
  };
  return Array.from({length: back + ahead + 1}, (_, k) => {
    const row = document.createElement('li');
    const open = document.createElement('button');
    open.className = 'steprow';
    row.dataset.step = `sketch${k}`;
    row.classList.toggle('ahead', k > back);
    open.tabIndex = k === back ? 0 : -1;
    if (k === back) open.setAttribute('aria-current', 'step');
    open.append(labelElement([{text: k ? `Шаг эскиза ${k}` : 'Начало'}]));
    open.onclick = () => go(k - back);
    row.append(open);
    return row;
  }).reverse();
}

/* ---------- branches ---------- */

function branchItems(branch) {
  const history = historyOf();
  const isOpen = branch === history.open;
  const locked = historyBlock() || editBlock()?.reason || '';
  const own = isOpen ? 'Это открытая ветка' : '';
  return [
    {
      label: 'Открыть',
      blocked: newestStep() === branch.tip ? own : historyBlock(),
      run: () => openStep(branch.tip),
    },
    {
      label: 'Переименовать',
      run() {
        renamedBranch = branch;
        renderHistory();
      },
    },
    '',
    {label: 'Сравнить', blocked: own || compareBlock(), run: () => openCompare({step: branch.tip})},
    {label: 'Объединить…', blocked: own || locked, run: () => previewMerge(branch)},
    '',
    {label: 'Удалить…', blocked: own, run: () => deleteBranch(branch)},
  ];
}

async function deleteBranch(branch) {
  const history = historyOf();
  const name = labelText(branchLabel(branch));
  const text = `Шаги, которые есть только в ветке «${name}», пропадут. Открытая карта не изменится.`;
  if (!(await askBox('Удалить ветку?', text, 'Удалить'))) return;
  if (branch === history.open) return; // it has been opened while the question stood
  history.branches = history.branches.filter((one) => one !== branch);
  closeHistoryCard();
  updUndo();
  if (branch.name) scheduleSave(false);
}

function branchNameField(branch) {
  const field = document.createElement('input');
  field.value = branch.name;
  field.maxLength = MAX_BRANCH_NAME;
  field.setAttribute('aria-label', 'Название ветки');
  const finish = (isKept) => {
    if (renamedBranch !== branch) return; // the field loses the focus once more when it is taken away
    renamedBranch = null;
    const name = field.value.trim();
    if (isKept && name && name !== branch.name) {
      Object.assign(branch, {name, isMain: false});
      scheduleSave(false); // a branch with a name is saved with the project
    }
    renderHistory();
    $('branchList').querySelector(`[data-branch="${branch.id}"] button`)?.focus();
  };
  field.onblur = () => finish(true);
  field.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    finish(e.key === 'Enter');
  };
  return field;
}

function branchRow(branch, history) {
  const row = document.createElement('li');
  row.dataset.branch = branch.id;
  if (renamedBranch === branch) {
    row.append(branchNameField(branch));
    return row;
  }
  const isOpen = branch === history.open;
  const from = commonStep(history.open.tip, branch.tip);
  const open = document.createElement('button');
  open.className = 'steprow branchrow';
  open.tabIndex = isOpen ? 0 : -1;
  if (isOpen) open.setAttribute('aria-current', 'true');
  const about = document.createElement('span');
  about.className = 'about';
  const count = stepDepth(branch.tip) - (isOpen ? 0 : stepDepth(from));
  about.append(smallNote(isOpen ? `открыта, шагов: ${count}` : `шагов: ${count}`));
  about.append(smallNote(historyTime(branch.tip.at), true));
  if (!isOpen) {
    const start = labelElement([
      {text: 'после:'},
      ...(from.parent ? stepLabel(active, from) : [{text: 'Начало'}]),
    ]);
    about.append(start);
  }
  open.append(labelElement(branchLabel(branch)), about);
  open.onclick = () => openStep(branch.tip);
  const menu = dotsButton('Действия с веткой', () => branchItems(branch));
  menu.tabIndex = -1;
  row.append(open, menu);
  return row;
}

/* ---------- drawing the panel ---------- */

/** Why the history takes more than the limits allow, and what can be done about it. */
function overageElement({branches}) {
  if (!branches.length)
    return labelElement([
      {text: 'История больше предела:'},
      {text: `последние шаги, до ${leastDepth(N)}, хранятся всегда.`},
    ]);
  return labelElement([
    {text: 'История больше предела: её держат ветки с именем, они сами не удаляются:'},
    {text: `${branches.map(({name}) => `«${name}»`).join(', ')}.`, isUser: true},
    {text: 'Удалите лишние или поднимите предел.'},
  ]);
}

/** Said once, when a named branch begins to hold the history over its limits; the panel tells the rest. */
function tellOverage() {
  const history = historyOf();
  const isHeld = !!historyOverage(active)?.branches.length;
  if (isHeld && !history.isHeld)
    toast('История больше предела: её держат ветки с именем. Подробности — «История и версии»');
  history.isHeld = isHeld;
}

function syncLimits() {
  const used = Math.round((projectHistoryBytes() / MEGABYTE) * 10) / 10;
  const overage = historyOverage(active);
  setHidden($('historyOver'), !overage);
  $('historyOver').replaceChildren(...(overage ? [overageElement(overage)] : []));
  setText($('historyUsed'), `Занято ${localNumber(used)} МБ из ${historyLimits.memory} МБ`);
  if ($('historyMemory') !== document.activeElement)
    $('historyMemory').value = historyLimits.memory;
  if ($('historyDepth') !== document.activeElement)
    $('historyDepth').value = historyLimits.steps || '';
  setText($('historyLeast'), `На этой карте всегда хранится не меньше ${leastDepth(N)} шагов.`);
}

function syncHistoryTabs() {
  for (const [tab, pane] of Object.entries(HISTORY_PANES)) {
    setHidden($(pane), historyPane !== pane);
    setAttribute($(tab), 'aria-selected', String(historyPane === pane));
  }
}

/** The place of the focus in a list, so that it survives a new drawing of the list. */
function focusedRow() {
  const at = document.activeElement;
  const row = at?.closest?.('#stepList li, #branchList li');
  if (!row) return null;
  return {
    list: row.parentElement,
    step: row.dataset.step,
    branch: row.dataset.branch,
    isMenu: at.matches('.panebtn'),
    isCurrent: at.hasAttribute('aria-current'),
  };
}
function focusRow({list, step, branch, isMenu, isCurrent}) {
  const row = list.querySelector(step ? `[data-step="${step}"]` : `[data-branch="${branch}"]`);
  const current = list.querySelector('[aria-current]');
  const target = row?.querySelector(isMenu ? '.panebtn' : 'button');
  ((isCurrent && current) || target || current)?.focus({preventScroll: true});
}

function renderHistory() {
  if (!active || !isHistoryShown()) return;
  const isSketch = inSketch();
  const history = historyOf();
  const focused = focusedRow();
  syncHistoryTabs();
  renderVersions();
  syncCompare();
  if (isSketch) closeHistoryCard();
  setHidden($('historySketch'), !isSketch);
  setHidden($('branchPart'), isSketch);
  $('stepList').replaceChildren(...(isSketch ? sketchRows() : timelineRows(history)));
  $('branchList').replaceChildren(
    ...(isSketch ? [] : history.branches.map((branch) => branchRow(branch, history))),
  );
  syncLimits();
  const field = $('branchList').querySelector('input');
  if (field) {
    field.focus({preventScroll: true});
    field.select();
  } else if (focused) focusRow(focused);
}

/** Several changes in one frame draw the list once; a stroke is named when it is finished. */
function renderHistorySoon() {
  if (isHistoryDue) return;
  isHistoryDue = true;
  requestAnimationFrame(() => {
    isHistoryDue = false;
    if (!stroke) renderHistory();
  });
}

/** An edit or a move through the history: a preview made for another state of the map is not true any more. */
function noteHistoryEdit() {
  if (closeHistoryCard()) toast('Карта изменилась, предпросмотр закрыт');
  noteComparedEdit();
  renderHistorySoon();
}

/** Another document opens: its history has nothing to do with the preview or the name being typed. */
function leaveHistory() {
  renamedBranch = null;
  endComparison('Открыта другая карта, сравнение закончено');
  if (closeHistoryCard()) toast('Открыта другая карта, предпросмотр закрыт');
}

/** The current step is in sight when the panel opens. */
function openHistory() {
  openPanel('history');
  renderHistory();
  const current = $('stepList').querySelector('[aria-current]');
  current?.scrollIntoView({block: 'nearest'});
  (historyPane === 'historySteps' ? current : $('historyTabs').querySelector('button'))?.focus({
    preventScroll: true,
  });
}

bindTabs($('historyTabs'), (tab) => {
  historyPane = HISTORY_PANES[tab.id];
  renderHistory();
});
bindRowKeys($('stepList'));
bindRowKeys($('branchList'));
$('historyMemory').onchange = () => {
  setHistoryLimits({memory: +$('historyMemory').value});
  syncLimits();
};
$('historyDepth').onchange = () => {
  const steps = Math.round(+$('historyDepth').value) || 0;
  setHistoryLimits({steps: steps ? clamp(steps, leastDepth(N), MAX_STEP_LIMIT) : 0});
  $('historyDepth').value = historyLimits.steps || '';
};
