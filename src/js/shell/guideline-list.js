/* ================= The list of guidelines and their groups in «Сетка и привязки» ================= */
// Groups come first, each with its members under it, then the guidelines without a group. The list finds, selects,
// hides and locks; a name, a number and the group of a guideline are changed in its card.

const GIVEN_HIDING = 'Скрыта вся группа. Показать её можно у самой группы';
const GIVEN_LOCK = 'Заблокирована вся группа. Снять блокировку можно у самой группы';

/**
 * A button that is on or off. What a group gives to its members cannot be changed at a member.
 * @param {{className: string, icon: string, isOn: boolean, title: string, given?: string, run: () => void}} how
 */
function guideSwitch({className, icon, isOn, title, given = '', run}) {
  const button = iconButton(className, icon, given || title);
  button.setAttribute('aria-pressed', String(isOn));
  Object.assign(button, {tabIndex: 0, disabled: !!given, onclick: run});
  return button;
}

/** @param {Guideline} guide @param {?GuideGroup} group */
function guideRow(guide, group) {
  const {id, name, type, isLocked} = guide;
  const row = document.createElement('div');
  row.className = 'guiderow';
  row.dataset.guide = id;
  const isHidden = isGuideHidden(id);
  const isGroupHidden = !!group && isGuideGroupHidden(group.id);
  row.classList.toggle('unseen', isHidden || isGroupHidden);
  const choose = document.createElement('button');
  choose.className = 'plain guidename';
  choose.setAttribute('aria-pressed', String(guideInHand() === guide));
  const title = document.createElement('span');
  title.dataset.noi18n = '';
  title.textContent = name;
  const kind = document.createElement('small');
  kind.textContent = GUIDE_TYPES[type].name;
  choose.append(title, kind);
  choose.title = 'Щелчок выбирает, двойной щелчок показывает на карте';
  // the first click may put another row here, so the second one is counted and not waited for as a double click
  choose.onclick = ({detail}) => (detail > 1 ? goToGuide(id) : pickGuide(id));
  const eye = guideSwitch({
    ...{className: 'guideeye', icon: 'eye', isOn: !isHidden && !isGroupHidden},
    title: isHidden ? 'Показать' : 'Скрыть',
    given: isGroupHidden ? GIVEN_HIDING : '',
    run: () => showGuide(id, isHidden),
  });
  const lock = guideSwitch({
    ...{className: 'guidelock', icon: 'lock', isOn: isGuideLocked(guide)},
    title: isLocked ? 'Разблокировать' : 'Заблокировать',
    given: group?.isLocked ? GIVEN_LOCK : '',
    run: () => lockGuide(id, !isLocked),
  });
  row.append(choose, eye, lock);
  return row;
}

/** @param {GuideGroup} group @param {number} k its place among the groups */
function guideGroupBox(group, k) {
  const members = guidesInGroup(group);
  const {id, name, isLocked} = group;
  const isHidden = isGuideGroupHidden(id);
  const row = document.createElement('div');
  row.className = 'guiderow guidegroup';
  row.dataset.guideGroup = id;
  row.classList.toggle('unseen', isHidden);
  const label = document.createElement('div');
  label.className = 'guidename';
  const title = document.createElement('span');
  Object.assign(title, {id: `guideGroupName${k}`, textContent: name});
  title.dataset.noi18n = '';
  const count = document.createElement('small');
  count.textContent = `Группа · ${members.length}`;
  label.append(title, count);
  const eye = guideSwitch({
    ...{className: 'guideeye', icon: 'eye', isOn: !isHidden},
    title: isHidden ? 'Показать группу' : 'Скрыть группу',
    run: () => showGuideGroup(id, isHidden),
  });
  const lock = guideSwitch({
    ...{className: 'guidelock', icon: 'lock', isOn: !!isLocked},
    title: isLocked ? 'Разблокировать группу' : 'Заблокировать группу',
    run: () => lockGuideGroup(id, !isLocked),
  });
  const menu = iconButton('guidemenu', 'dots', 'Действия с группой');
  menu.tabIndex = 0;
  menu.setAttribute('aria-haspopup', 'menu');
  menu.onclick = () => toggleMenu(menu, guideGroupItems(id));
  row.append(label, eye, lock, menu);
  const box = document.createElement('div');
  box.className = 'guidegroupbox';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-labelledby', title.id);
  box.append(row, ...members.map((guide) => guideRow(guide, group)));
  return box;
}

const guideListParts = () => [
  ...active.guideGroups.map(guideGroupBox),
  ...active.guides.filter((guide) => !groupOfGuide(guide)).map((guide) => guideRow(guide, null)),
];

/* ---------- the focus ---------- */

const guideRows = () => [...$('guideList').querySelectorAll('.guiderow')];
/** @param {{guide?: string, group?: string}} of an id of a guideline or of a group @returns {number} -1: not there */
const guideRowIndex = ({guide = '', group = ''}) =>
  guideRows().findIndex(({dataset}) =>
    guide ? dataset.guide === guide : dataset.guideGroup === group,
  );
/** Goes to a button of a row, or to the first one that can be used. */
const focusInRow = (row, button) =>
  (row.querySelector(`${button}:not(:disabled)`) || row.querySelector('button')).focus();
function focusGuideRow(of, button) {
  const row = guideRows()[guideRowIndex(of)];
  if (row) focusInRow(row, button);
}
/** After a row has gone: the one in its place, the last one, or the button that draws new ones. */
function focusGuideRowAt(at, button = '.guidename') {
  const row = guideRows().at(Math.min(at, guideRows().length - 1));
  if (!$('guideDraw').getClientRects().length) focusMap();
  else if (row && at >= 0) focusInRow(row, `button${button}`);
  else $('guideDraw').focus();
}

/* ---------- following the document ---------- */

let shownGuideList = [];
/** The list follows the document, the view and the selection; the control in use keeps the focus. */
function syncGuideList() {
  const {guides, guideGroups} = active;
  const {hiddenGuides, hiddenGuideGroups} = layerSights[layerView()];
  const sights = [[...hiddenGuides].join(), [...hiddenGuideGroups].join()];
  const now = [active, guides, guideGroups, guideInHand(), ...sights, lang()];
  setHidden($('guidesEmpty'), guides.length + guideGroups.length > 0);
  if (areAlike(now, shownGuideList)) return;
  shownGuideList = now;
  const focused = document.activeElement?.closest?.('#guideList .guiderow');
  const at = focused ? guideRows().indexOf(focused) : -1;
  const button = focused && `.${document.activeElement.classList[1]}`;
  $('guideList').replaceChildren(...guideListParts());
  if (!focused) return;
  const {guide, guideGroup} = focused.dataset;
  const next = guideRowIndex({guide, group: guideGroup});
  focusGuideRowAt(next < 0 ? at : next, button);
}
i18nHooks.push(() => active && syncGuideList());
$('guideDraw').onclick = () => runCommand('drafting');
$('guideGroupNew').onclick = () => askNewGuideGroup();
