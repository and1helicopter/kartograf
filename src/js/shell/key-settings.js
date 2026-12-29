/* ================= Settings, section «Сочетания клавиш» ================= */
const KEY_CONTEXTS = [
  {name: 'Карта', spaces: ['map', 'scene', 'caves']},
  {name: 'Эскиз', spaces: ['sketch']},
  {name: 'Схема', spaces: ['atlas']},
];
let keyCapture = null; // {command, button}: the next combination pressed goes to this command

/** Commands listed under a context; those that work everywhere stand in a list of their own. */
function commandsOfContext({spaces}) {
  return [...COMMANDS.values()].filter(
    (command) => !command.isPlanned && command.spaces?.some((name) => spaces.includes(name)),
  );
}
const commonCommands = () =>
  [...COMMANDS.values()].filter((command) => !command.isPlanned && !command.spaces);

const isOwnKey = ({id}) => Object.hasOwn(ownKeys, id);

function stopCapture() {
  if (!keyCapture) return;
  keyCapture = null;
  renderKeySettings();
}

function keyRow(command) {
  const row = document.createElement('div');
  row.className = 'keyrow';
  row.dataset.key = command.id;
  row.innerHTML =
    '<span class="keyname"></span><button class="btn small keybutton"></button><button class="btn small" data-reset>Сбросить</button>';
  row.querySelector('.keyname').textContent = command.fullName || command.name;
  const button = row.querySelector('.keybutton');
  const keys = keysOf(command).join(', ');
  button.textContent = keys || 'Назначить';
  if (keys) button.dataset.noi18n = '';
  button.setAttribute('aria-label', `${command.name}: ${keys || 'клавиша не назначена'}`);
  button.onclick = () => {
    keyCapture = {command, button};
    delete button.dataset.noi18n;
    button.textContent = 'Нажмите клавиши…';
    button.classList.add('capturing');
    $('keyNote').hidden = true;
  };
  button.onblur = () => keyCapture?.button === button && stopCapture();
  const reset = row.querySelector('[data-reset]');
  reset.hidden = !isOwnKey(command);
  reset.onclick = async () => {
    if (await isTakingAgreed(command, command.keys || [])) resetKeys(command);
    renderKeySettings();
  };
  return row;
}

function keyList(name, commands) {
  const box = document.createElement('details');
  box.className = 'more keylist';
  box.open = true;
  const title = document.createElement('summary');
  title.textContent = name;
  const body = document.createElement('div');
  body.className = 'morebody';
  body.append(...commands.map(keyRow));
  box.append(title, body);
  return box;
}

function renderKeySettings() {
  const at = document.activeElement?.closest?.('.keyrow')?.dataset.key;
  const {scrollTop} = $('setModal').querySelector('.dlgbody');
  const head = document.createElement('div');
  head.className = 'row wrap';
  head.innerHTML = '<button class="btn small" id="keysReset">Сбросить все</button>';
  head.firstElementChild.disabled = !Object.keys(ownKeys).length;
  head.firstElementChild.onclick = () => {
    resetKeys();
    renderKeySettings();
  };
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent =
    'Щёлкните по сочетанию и нажмите новое. Esc, Enter, пробел, Delete, Tab и F6 закреплены.';
  const note = document.createElement('p');
  note.id = 'keyNote';
  note.className = 'notice';
  note.setAttribute('role', 'status');
  note.hidden = true;
  $('setKeys').replaceChildren(
    hint,
    head,
    note,
    ...KEY_CONTEXTS.map((context) => keyList(context.name, commandsOfContext(context))),
    keyList('Везде', commonCommands()),
  );
  $('setModal').querySelector('.dlgbody').scrollTop = scrollTop;
  if (at) $('setKeys').querySelector(`[data-key="${at}"] .keybutton`)?.focus({preventScroll: true});
}

/**
 * Asks before a command takes combinations from others, naming everyone who loses one.
 * @returns {Promise<boolean>} true as well when nobody has them
 */
async function isTakingAgreed(command, combos) {
  const conflicts = keyConflicts(command, combos);
  if (!conflicts.length) return true;
  const taken = conflicts.map(({combo, other}) => `${combo} — «${tr(other.name)}»`).join(', ');
  return askBox(
    'Клавиша занята',
    `Занято: ${taken}. Отдать команде «${tr(command.name)}»? Названные команды останутся без этих клавиш.`,
    'Переназначить',
  );
}

/** Gives the pressed combination to the command; one that is taken is given only after a yes. */
async function captureKey(combo) {
  const {command} = keyCapture;
  const refusal = comboRefusal(combo);
  if (refusal) {
    $('keyNote').textContent = refusal;
    $('keyNote').hidden = false;
    return;
  }
  keyCapture = null;
  if (await isTakingAgreed(command, [combo])) assignKey(command, combo);
  renderKeySettings();
  $('setKeys').querySelector(`[data-key="${command.id}"] .keybutton`)?.focus();
}

// before every other listener: the pressed keys are being recorded, not used
window.addEventListener(
  'keydown',
  (e) => {
    if (!keyCapture) return;
    if (e.key === 'Tab') return; // leaves the button and with it the recording
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape') stopCapture();
    else if (comboOf(e)) captureKey(comboOf(e));
  },
  true,
);

loadOwnKeys();
