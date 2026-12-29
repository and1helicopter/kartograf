/* ================= Settings, section «Интерфейс»: the look of the frame and the layouts with names ================= */
const PIXELS = (values) => values.map((value) => [value, `${value} px`]);
/** Choices of the section: the name of the option, its label and its answers. */
const OPTION_FIELDS = [
  [
    'density',
    'Плотность',
    [
      ['compact', 'Компактная'],
      ['normal', 'Обычная'],
    ],
  ],
  [
    'icons',
    'Значки',
    [
      ['colour', 'Цветные'],
      ['line', 'Контурные'],
    ],
  ],
  ['groupIcon', 'Значки групп', PIXELS(OPTION_CHOICES.groupIcon)],
  ['toolIcon', 'Значки инструментов', PIXELS(OPTION_CHOICES.toolIcon)],
  ['fontMenu', 'Шрифт меню', PIXELS(OPTION_CHOICES.fontMenu)],
  ['fontTool', 'Шрифт инструментов', PIXELS(OPTION_CHOICES.fontTool)],
  ['fontPanel', 'Шрифт заголовков панелей', PIXELS(OPTION_CHOICES.fontPanel)],
  ['fontProps', 'Шрифт свойств', PIXELS(OPTION_CHOICES.fontProps)],
];

function setOption(name, value) {
  frameLayout.options[name] = value;
  saveLayout();
  applyLayout();
}

function choiceField([name, label, answers]) {
  const field = document.createElement('div');
  field.className = 'field';
  const id = `opt-${name}`;
  field.innerHTML = `<label for="${id}">${label}</label><select id="${id}"></select>`;
  const select = field.querySelector('select');
  for (const [value, text] of answers) select.add(new Option(text, value));
  select.value = String(frameLayout.options[name]);
  select.onchange = () => {
    const [value] = answers.find(([answer]) => String(answer) === select.value);
    setOption(name, value);
  };
  return field;
}

function checkRow(id, label, isOn, change) {
  const row = document.createElement('label');
  row.className = 'check';
  row.innerHTML = `<input type="checkbox" id="${id}"> ${label}`;
  const input = row.firstElementChild;
  input.checked = isOn;
  input.onchange = () => change(input.checked);
  return row;
}

function heading(text) {
  const title = document.createElement('h4');
  title.textContent = text;
  return title;
}

function gridOf(children) {
  const grid = document.createElement('div');
  grid.className = 'grid2';
  grid.append(...children);
  return grid;
}

const withItem = (list, item, isIn) =>
  isIn ? [...new Set([...list, item])] : list.filter((other) => other !== item);

/* ---------- groups, unavailable commands, Tab ---------- */

const GROUP_SETS = {map: '', sketch: 'Эскиз', atlas: 'Схема'};

function groupChecks() {
  return GROUPS.map(({id, name, kind}) => {
    const label = GROUP_SETS[kind] ? `${GROUP_SETS[kind]}: ${name}` : name;
    return checkRow(`show-${id}`, label, !frameLayout.hiddenGroups.includes(id), (isShown) => {
      frameLayout.hiddenGroups = withItem(frameLayout.hiddenGroups, id, !isShown);
      saveLayout();
      applyLayout();
    });
  });
}

function bareChecks() {
  return Object.entries(BARE_PARTS).map(([part, name]) =>
    checkRow(`bare-${part}`, name, frameLayout.options.bareKeeps.includes(part), (isKept) => {
      setOption('bareKeeps', withItem(frameLayout.options.bareKeeps, part, isKept));
      syncBare();
    }),
  );
}

/* ---------- layouts with names ---------- */

function saveNamedLayout(name) {
  const layout = structuredClone(frameLayout);
  const known = namedLayouts.find((item) => item.name === name);
  if (known) known.layout = layout;
  else if (namedLayouts.length < MAX_NAMED_LAYOUTS) namedLayouts.push({name, layout});
  else {
    toast('Раскладок уже 20. Удалите ненужную');
    return;
  }
  saveLayout();
}

function layoutRow(item) {
  const row = document.createElement('div');
  row.className = 'row layoutrow';
  row.innerHTML =
    '<input class="w-grow" maxlength="40" data-noi18n aria-label="Название раскладки"><button class="btn small" data-use>Применить</button><button class="btn small danger" data-drop>Удалить</button>';
  const input = row.firstElementChild;
  input.value = item.name;
  input.onchange = () => {
    const name = readLayoutName(input.value);
    if (name && !namedLayouts.some((other) => other !== item && other.name === name))
      item.name = name;
    input.value = item.name; // an empty or a taken name is not accepted
    saveLayout();
  };
  row.querySelector('[data-use]').onclick = () => {
    useLayout(item.layout);
    renderInterfaceSettings();
    toast('Раскладка применена');
  };
  row.querySelector('[data-drop]').onclick = () => {
    namedLayouts = namedLayouts.filter((other) => other !== item);
    saveLayout();
    renderInterfaceSettings();
    $('layoutName').focus();
  };
  return row;
}

function layoutForm() {
  const form = document.createElement('div');
  form.className = 'row';
  form.innerHTML =
    '<input class="w-grow" id="layoutName" maxlength="40" placeholder="Название новой раскладки" aria-label="Название новой раскладки"><button class="btn" id="layoutSave">Сохранить текущую</button>';
  const input = form.firstElementChild;
  const save = () => {
    const name = readLayoutName(input.value);
    if (!name) {
      input.focus();
      return;
    }
    saveNamedLayout(name);
    renderInterfaceSettings();
  };
  form.lastElementChild.onclick = save;
  input.onkeydown = (e) => e.key === 'Enter' && save();
  return form;
}

function layoutButtons() {
  const row = document.createElement('div');
  row.className = 'row wrap';
  row.innerHTML =
    '<button class="btn" id="setArrange">Настроить расположение</button><button class="btn" id="layoutReset">Стандартная раскладка</button>';
  row.firstElementChild.onclick = startArranging;
  row.lastElementChild.onclick = () => {
    useLayout(defaultLayout());
    renderInterfaceSettings();
  };
  return row;
}

/** Fills the section; every choice acts at once. */
function renderInterfaceSettings() {
  const {hasLabels, showsUnavailable} = frameLayout.options;
  $('setFrame').replaceChildren(
    heading('Раскладки'),
    ...namedLayouts.map(layoutRow),
    layoutForm(),
    layoutButtons(),
    heading('Вид'),
    gridOf(OPTION_FIELDS.map(choiceField)),
    checkRow('opt-hasLabels', 'Подписи под значками', hasLabels, (isOn) =>
      setOption('hasLabels', isOn),
    ),
    checkRow('opt-showsUnavailable', 'Показывать недоступные команды', showsUnavailable, (isOn) =>
      setOption('showsUnavailable', isOn),
    ),
    heading('Группы инструментов'),
    gridOf(groupChecks()),
    heading('Что оставить на экране по клавише Tab'),
    gridOf(bareChecks()),
  );
}
