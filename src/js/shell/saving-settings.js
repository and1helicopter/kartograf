/* ================= Settings, section «Сохранение и история» ================= */
const SAVING_FIELDS = {
  steps: {
    label: 'Сохранять последних шагов',
    note: 'На каждую карту, вместе с проектом. 0 — не сохранять. Версии и ветки с именем сохраняются всегда.',
  },
  interval: {label: 'Полная копия раз в столько минут', note: '0 — не делать.'},
  copies: {label: 'Автоматических копий, не больше'},
  days: {label: 'Хранить копии, дней'},
  size: {label: 'Место для копий, МБ', note: 'Самая новая копия остаётся всегда.'},
};

function savingField(key) {
  const {label, note} = SAVING_FIELDS[key];
  const {from, to} = SAVING_NUMBERS[key];
  const field = document.createElement('div');
  field.className = 'field';
  const id = `saving-${key}`;
  field.innerHTML = `<label for="${id}">${label}</label><input type="number" id="${id}" min="${from}" max="${to}" step="1">`;
  if (note) field.append(cardText(note));
  const input = field.querySelector('input');
  input.value = savingOptions[key];
  input.onchange = () => {
    const value = input.value.trim() === '' ? SAVING_NUMBERS[key].usual : +input.value;
    setSavingOptions({[key]: value});
    input.value = savingOptions[key];
  };
  return field;
}

function savingGroup(title, ...parts) {
  const heading = document.createElement('h4');
  heading.textContent = title;
  return [heading, ...parts];
}
function savingGrid(...keys) {
  const grid = document.createElement('div');
  grid.className = 'grid2';
  grid.append(...keys.map(savingField));
  return grid;
}

function startupField() {
  const field = document.createElement('div');
  field.className = 'field';
  field.innerHTML =
    '<label for="startupChoice">При запуске</label><select id="startupChoice"></select>';
  const select = field.querySelector('select');
  for (const [value, text] of Object.entries(STARTUP_CHOICES)) select.add(new Option(text, value));
  select.value = readStartup();
  select.onchange = () => setStartup(select.value);
  return field;
}

function sessionBoxes() {
  return Object.entries(SESSION_PARTS).map(([part, text]) =>
    markedInput('checkbox', `session-${part}`, document.createTextNode(text), {
      isChecked: savingOptions.session[part],
      onChange: ({target}) =>
        setSavingOptions({session: {...savingOptions.session, [part]: target.checked}}),
    }),
  );
}

function renderSavingSettings() {
  $('setSaving').replaceChildren(
    startupField(),
    ...savingGroup('История в проекте', savingField('steps')),
    ...savingGroup('Копии для восстановления', savingGrid('interval', 'copies', 'days', 'size')),
    ...savingGroup(
      'Возвращать вместе с картой',
      cardText('После перезапуска и при открытии копии.'),
      ...sessionBoxes(),
    ),
  );
}
