/* ================= The card of a guideline in «Свойства»: its name, numbers, group and actions ================= */
// The one editor of a guideline. The list of «Сетка и привязки» only finds, selects, hides and locks.

/** A direction as on a compass: an endless line has two of them, the first one is told. */
function azimuthText([[ax, ay], [bx, by]]) {
  const angle = (Math.atan2(bx - ax, ay - by) * 180) / Math.PI;
  const turn = ((angle % 180) + 180) % 180;
  return `${Number(turn.toFixed(1)) % 180}°`.replace('.', lang() === 'ru' ? ',' : '.');
}
/** @param {Guideline} guide @returns {string[][]} */
function guideFacts(guide) {
  const {type, pts, h} = guide;
  const metres = (cells) => fmtLen(cells * mppNow());
  if (LINE_GUIDES.includes(type)) return [['Азимут', azimuthText(pts)]];
  if (type === 'contour')
    return [
      ['Длина', fmtLen(lineLength(guidePath(guide)))],
      ['Площадь', areaText(outlineArea(pts))],
    ];
  if (type === 'level') return [['Высота', levelText(h)]];
  if (type === 'point') return [['Над морем', `${heightAtPlace(pts[0])} м`]];
  const circle = guideCircle(guide);
  return circle
    ? [
        ['Радиус', metres(circle.radius)],
        ['Длина', metres(circle.radius * Math.abs(circle.way))],
      ]
    : [['Длина', fmtLen(lineLength(guidePath(guide)))]];
}

function guideButton({id = '', text, className = 'btn', run}) {
  const button = document.createElement('button');
  Object.assign(button, {className, id, textContent: text, onclick: run});
  return button;
}
function levelField({id, h}) {
  const field = document.createElement('label');
  field.className = 'field';
  const title = document.createElement('span');
  title.textContent = 'Высота уровня, м';
  const input = document.createElement('input');
  Object.assign(input, {type: 'number', id: 'guideHeight', min: -H_MAX, max: H_MAX, step: 'any'});
  input.value = h;
  input.onchange = () => {
    const typed = input.value === '' ? NaN : Number(input.value);
    const isSet = Number.isFinite(typed) && changeGuide(id, {h: clamp(typed, -H_MAX, H_MAX)});
    if (!isSet) input.value = guideById(id)?.h ?? h;
  };
  field.append(title, input);
  return field;
}

const NEW_GROUP = '#new'; // no id of a group: those have letters and digits only
/** The one editor of the membership. */
function groupField(guide) {
  const field = document.createElement('div');
  field.className = 'field guidegroupfield';
  const title = document.createElement('label');
  Object.assign(title, {htmlFor: 'guideGroup', textContent: 'Группа'});
  const select = document.createElement('select');
  select.id = 'guideGroup';
  const own = groupOfGuide(guide)?.id || '';
  const options = active.guideGroups.map(({id, name, isLocked}) => {
    const option = new Option(name, id);
    option.dataset.noi18n = '';
    option.disabled = !!isLocked && id !== own;
    return option;
  });
  select.append(new Option('Без группы', ''), ...options, new Option('Новая группа…', NEW_GROUP));
  select.value = own;
  const reason = guideBlock(guide)?.reason || '';
  Object.assign(select, {disabled: !!reason, title: reason});
  if (!reason && own) select.title = select.selectedOptions[0].text; // a long name is cut in the field
  select.onchange = () => {
    const wanted = select.value;
    select.value = own; // until the change is made: it may be refused or cancelled
    if (wanted === NEW_GROUP) askNewGuideGroup(guide.id);
    else putGuideInGroup(guide.id, wanted);
  };
  field.append(title, select);
  return field;
}

/** The buttons of a guideline. What its group does is said on the button and is changed at the group. */
function guideActions(guide) {
  const {id, isLocked} = guide;
  const group = groupOfGuide(guide);
  const isHidden = isGuideHidden(id);
  const lock = guideButton({
    id: 'guideLock',
    text: isLocked ? 'Разблокировать' : 'Заблокировать',
    run: () => lockGuide(id, !isLocked),
  });
  const hide = guideButton({
    id: 'guideHide',
    text: isHidden ? 'Показать' : 'Скрыть',
    run: () => showGuide(id, isHidden),
  });
  if (group?.isLocked) Object.assign(lock, {disabled: true, title: GIVEN_LOCK});
  if (group && isGuideGroupHidden(group.id))
    Object.assign(hide, {disabled: true, title: GIVEN_HIDING});
  const drop = guideButton({
    ...{id: 'guideDrop', text: 'Удалить построение', className: 'btn danger'},
    run: () => deleteGuideFromCard(id),
  });
  const actions = document.createElement('div');
  actions.className = 'props-actions';
  actions.append(lock, hide, drop);
  return actions;
}
/** The card goes with the guideline, so the focus goes on to its neighbour in the list, or to the map. */
function deleteGuideFromCard(id) {
  const at = guideRowIndex({guide: id});
  deleteGuide(id);
  if (!guideById(id)) focusGuideRowAt(at);
}

/** @param {Guideline} guide */
function fillGuideCard(guide) {
  const {type} = guide;
  const body = $('selectionBody');
  const focused = body.contains(document.activeElement) ? document.activeElement.id : '';
  const actions = guideActions(guide);
  const note = document.createElement('p');
  note.className = 'hint';
  note.textContent =
    type === 'level'
      ? 'Плоскость уровня видна только в 3D: там она пересекает землю, и к этой линии привязывается начало мазка.'
      : 'Построение помогает чертить и не попадает в игру. В 3D оно лежит на земле.';
  // a field that is being typed in stays the same element
  if (type === 'level' && focused === 'guideHeight') {
    body.lastElementChild.replaceWith(note);
    body.querySelector('.guidegroupfield').replaceWith(groupField(guide));
    body.querySelector('.props-actions').replaceWith(actions);
    return;
  }
  const fields = type === 'level' ? [levelField(guide)] : [];
  body.replaceChildren(...fields, groupField(guide), actions, note);
  if (focused) body.querySelector(`#${CSS.escape(focused)}:not(:disabled)`)?.focus();
}

let guideNameStep = null; // one step of undo for one visit of the name field
/** @returns {boolean} whether the guideline could take the name */
function renameGuide({id}, name) {
  const guide = guideById(id);
  if (!guide || !mayChangeGuide(guide)) return false;
  guideNameStep = keepStep(guideNameStep);
  const given = name.trim() ? name : tr(GUIDE_TYPES[guide.type].name);
  active.guides = active.guides.map((one) => (one.id === id ? {...one, name: given} : one));
  needsDraw = true;
  syncGuideList();
  scheduleSave();
  return true;
}
