/* ================= «Свойства» of the sketch: what is selected, the categories and the picture underneath ================= */

/**
 * Makes an element of the page. Texts go in as texts, so a name typed by a person is safe here.
 * @param {string} tag
 * @param {object} [props] properties of the element; `data` and `aria` are objects of attributes
 * @param {...(Node|string)} children
 */
function buildPart(tag, {data = {}, aria = {}, ...props} = {}, ...children) {
  const element = Object.assign(document.createElement(tag), props);
  Object.assign(element.dataset, data);
  for (const [name, value] of Object.entries(aria)) element.setAttribute(`aria-${name}`, value);
  element.append(...children.filter((child) => child !== null && child !== undefined));
  return element;
}
/** A button whose reason is told instead of a silent grey one. */
function partButton(text, run, {className = 'btn small', block = '', title = ''} = {}) {
  const button = buildPart('button', {className, textContent: text, title: block || title});
  if (block) button.setAttribute('aria-disabled', 'true');
  button.onclick = () => (block ? showBlock(null, {reason: block}) : run());
  return button;
}
function partCheck(text, isOn, change) {
  const box = buildPart('input', {type: 'checkbox', checked: isOn});
  box.onchange = () => change(box.checked);
  return buildPart('label', {className: 'check'}, box, buildPart('span', {textContent: text}));
}
/** @param {[string, string, string?][]} options value, name and why it cannot be chosen */
function partSelect(name, value, options, change, {hasUserText = false} = {}) {
  const select = buildPart('select', {aria: {label: name}});
  for (const [id, text, block] of options) {
    const option = new Option(block ? `${tr(text)} — ${tr('недоступно')}` : text, id);
    option.disabled = !!block;
    if (block) option.title = block;
    if (hasUserText && id) option.dataset.noi18n = '';
    select.append(option);
  }
  select.value = value;
  select.onchange = () => change(select.value);
  return select;
}
function partSection(title, ...children) {
  return buildPart(
    'section',
    {className: 'skpart', aria: {label: title}},
    buildPart('h3', {textContent: title}),
    ...children,
  );
}
const partHint = (text) => buildPart('p', {className: 'hint', textContent: text});
const namePart = (text, tag = 'span') => buildPart(tag, {textContent: text, data: {noi18n: ''}});

/* ---------- names ---------- */

const LINE_KIND_NAMES = {
  ridge: 'Хребет',
  river: 'Река',
  road: 'Дорога',
  valley: 'Долина',
  gorge: 'Ущелье',
};
function sketchKindName(list, element) {
  if (list === 'land') return element.cut ? 'Вода' : 'Суша';
  if (list === 'notes') return 'Заметка';
  return list === 'marks' ? skKind(element.kind).name : LINE_KIND_NAMES[element.kind];
}
/** The kind and the name that the person has given. */
function sketchElementTitle({list, element}) {
  const title = buildPart('b', {}, buildPart('span', {textContent: sketchKindName(list, element)}));
  if (element.label) title.append(' ', namePart(`«${element.label}»`));
  return title;
}

/* ---------- what is selected ---------- */

function pickedSection() {
  if (!skPicks.length)
    return partSection(
      'Выделение',
      partHint('Щёлкните по элементу или обведите рамкой. Shift добавляет.'),
    );
  const [ref] = skPicks;
  const isOne = skPicks.length === 1;
  const title = isOne
    ? sketchElementTitle(ref)
    : buildPart('b', {textContent: `Выбрано элементов: ${skPicks.length}`});
  const parts = [title];
  if (isOne) parts.push(...ownFields(ref));
  if (skPicks.some(({list}) => list !== 'notes')) parts.push(degreeField());
  const actions = buildPart('div', {className: 'props-actions'});
  if (nodedRef()) {
    parts.push(
      partHint(
        'Тяните точки линии. Двойной щелчок по линии добавляет точку, Delete удаляет выбранную.',
      ),
    );
    actions.append(partButton('Разрезать в точке', splitSketchLine, {block: splitBlock()}));
  }
  actions.append(partButton('Удалить', removePickedElements, {className: 'btn small danger'}));
  return partSection('Выделение', ...parts, actions);
}
function removePickedElements() {
  pickedNode = -1;
  deleteSketchPicks();
}

/** The name or the text of one element. A whole visit to the field is one step. */
function ownFields(ref) {
  const {list, element} = ref;
  if (list === 'land') return [];
  const field = list === 'notes' ? 'text' : 'label';
  const isNote = field === 'text';
  const input = buildPart(isNote ? 'textarea' : 'input', {
    id: isNote ? 'skNoteText' : 'skPickLabel',
    value: element[field] || '',
    maxLength: isNote ? MAX_SKETCH_TEXT : 40,
  });
  if (isNote) input.rows = 3;
  let isHeld = false;
  input.oninput = () => {
    if (!isHeld && !mayChangeElements([ref])) {
      input.value = element[field] || '';
      return;
    }
    if (!isHeld) skPush();
    isHeld = true;
    element[field] = input.value;
    skChanged(true);
    scheduleSave(false);
  };
  input.onblur = () => (isHeld = false);
  const label = buildPart('label', {
    htmlFor: input.id,
    textContent: isNote ? 'Текст заметки' : 'Подпись',
  });
  const parts = [buildPart('div', {className: 'field'}, label, input)];
  if (isNote) parts.push(partHint('Заметку видите только вы: генератор её не читает.'));
  return parts;
}

function degreeField() {
  const refs = skPicks.filter(({list}) => list !== 'notes');
  const degrees = new Set(refs.map(({list, element}) => degreeOf(list, element)));
  const blockFor = (degree) => {
    const blocks = refs.map(({list, element}) => degreeBlock(list, element, degree));
    return blocks.every(Boolean) ? blocks[0] : '';
  };
  const options = Object.entries(DEGREE_NAMES).map(([id, name]) => [id, name, blockFor(id)]);
  if (degrees.size > 1) options.unshift(['', 'Разное']);
  const select = partSelect(
    'Следовать эскизу',
    degrees.size > 1 ? '' : [...degrees][0],
    options,
    (degree) => degree && setDegree(refs, degree),
  );
  select.id = 'skDegree';
  const reasons = Object.keys(DEGREE_NAMES)
    .map((degree) => [degree, blockFor(degree)])
    .filter(([, block]) => block)
    .map(([degree, block]) => partHint(`${tr(DEGREE_NAMES[degree])}: ${tr(block)}`));
  return buildPart(
    'div',
    {className: 'field'},
    buildPart('label', {htmlFor: 'skDegree', textContent: 'Следовать эскизу'}),
    select,
    ...reasons,
  );
}

/* ---------- categories ---------- */

function layersSection() {
  const rows = SKETCH_LAYERS.map(({id, name}) => {
    const {isHidden, isLocked} = sketchLayerState(id);
    const count = sketchRefs().filter(
      ({list, element}) => sketchLayerOf(list, element) === id,
    ).length;
    const toggle = (flag, isOn, icon, text) => {
      const button = buildPart('button', {
        className: 'plain',
        title: `${tr(text)}: ${tr(name)}`,
        innerHTML: studioIcon(icon),
        aria: {pressed: String(isOn), label: `${tr(text)}: ${tr(name)}`},
      });
      button.onclick = () => setSketchLayer(id, flag, !isOn);
      return button;
    };
    return buildPart(
      'li',
      {className: isHidden ? 'dimmed' : ''},
      buildPart('span', {textContent: name}),
      buildPart('span', {className: 'num', textContent: String(count), data: {noi18n: ''}}),
      toggle('isHidden', !!isHidden, isHidden ? 'hiddeneye' : 'eye', 'Скрыть'),
      toggle('isLocked', !!isLocked, 'lock', 'Закрыть от правок'),
    );
  });
  return partSection(
    'Категории эскиза',
    buildPart('ul', {className: 'sklayers'}, ...rows),
    partHint('Скрытую категорию не видно, и генератор её не читает. Закрытую нельзя изменить.'),
  );
}

/** Called at the end of `renderSketchBody`: the sections below the settings of the tool. */
function appendSketchSections(body) {
  if (tool === 'sk_select') body.prepend(pickedSection());
  if (tool === 'sk_curve') body.append(curveSection());
  body.append(layersSection(), underlaySection(), sketchLinksSection());
}

function curveSection() {
  const count = skCurve?.pts.length || 0;
  return buildPart(
    'div',
    {className: 'props-actions'},
    partButton('Завершить линию', finishSketchCurve, {
      className: 'btn small primary',
      block: count ? '' : 'Сначала поставьте точки на листе',
    }),
    partButton('Отменить линию', releaseSketch, {block: count ? '' : 'Линия ещё не начата'}),
  );
}
