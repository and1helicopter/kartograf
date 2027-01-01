/* ================= Key map: which combination runs which command ================= */
const KEYS_KEY = 'kartograf.keys';
const ALL_SPACES = ['map', 'scene', 'caves', 'sketch', 'atlas'];
const FIXED_KEYS = ['Escape', 'Enter', ' ', 'Delete', 'Backspace', 'Tab', 'F6'];
const MODIFIER_KEYS = [
  'Control',
  'Shift',
  'Alt',
  'Meta',
  'AltGraph',
  'CapsLock',
  'Dead',
  'Process',
];
const COMBO = /^(Ctrl\+)?(Alt\+)?(Shift\+)?(\S|F\d{1,2}|Arrow\w+|Home|End|PageUp|PageDown|Insert)$/;
const MAX_KEYS = 3; // of one command
let ownKeys = {}; // command id → combinations chosen by the person; filled by loadOwnKeys

/** The letter of the pressed key. A Latin layout gives it as typed; on any other layout (Russian, Greek…) the
 * physical key is taken instead, so the shortcuts work without switching the layout. */
function keyLetter({key = '', code = ''}) {
  if (/^[a-z]$/i.test(key)) return key.toLowerCase();
  const physical = /^Key([A-Z])$/.exec(code);
  return (physical ? physical[1] : key).toLowerCase();
}

function keyBracket({key = '', code}) {
  if (key === '[' || key === ']') return key;
  if (/^[a-z]$/i.test(key)) return '';
  return {BracketLeft: '[', BracketRight: ']'}[code] || '';
}

function keyName(e) {
  const bracket = keyBracket(e);
  if (bracket) return bracket;
  const letter = keyLetter(e);
  if (/^[a-z]$/.test(letter)) return letter.toUpperCase();
  if (['+', '='].includes(e.key)) return '+';
  if (e.key === '-' || e.key === '/') return e.key; // «/» may be on a digit (German Shift+7)
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code || '');
  if (digit) return digit[1];
  // the key right of the full stop, whatever the layout types with it
  if (e.code === 'Slash') return '/';
  return e.key.length === 1 ? e.key.toUpperCase() : e.key;
}

/** @returns {string} «Ctrl+Shift+Z»; empty for a modifier alone */
function comboOf(e) {
  if (!e.key || MODIFIER_KEYS.includes(e.key)) return '';
  const name = keyName(e);
  // «+» itself needs Shift, and on some layouts «/» does
  const isShifted = e.shiftKey && !['+', '-'].includes(name) && e.key !== '/';
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', isShifted && 'Shift', name]
    .filter(Boolean)
    .join('+');
}

/* ---------- which keys a command has ---------- */

/** @param {Command} command */
const keysOf = ({id, keys = []}) => (Object.hasOwn(ownKeys, id) ? ownKeys[id] : keys);
const shownKey = (command) => keysOf(command)[0] || '';
const spacesOf = ({spaces = ALL_SPACES}) => spaces;

/** The command that a combination runs in the open view. */
function commandForCombo(combo) {
  for (const command of COMMANDS.values())
    if (spacesOf(command).includes(space) && keysOf(command).includes(combo)) return command;
  return null;
}

function commandForKey(e) {
  const combo = comboOf(e);
  if (!combo) return null;
  // a letter typed with Shift is still that letter, unless the pair has a command of its own
  return commandForCombo(combo) || commandForCombo(combo.replace(/^Shift\+(?=[A-Z]$)/, ''));
}

/**
 * Everything that other commands would lose if this one took the combinations: one combination can belong to several
 * commands, each in its own view.
 * @param {Command} command
 * @param {string[]} combos
 * @returns {{combo: string, other: Command}[]}
 */
function keyConflicts(command, combos) {
  const isNeighbour = (other) =>
    other !== command && spacesOf(other).some((name) => spacesOf(command).includes(name));
  const neighbours = [...COMMANDS.values()].filter(isNeighbour);
  return combos.flatMap((combo) =>
    neighbours.filter((other) => keysOf(other).includes(combo)).map((other) => ({combo, other})),
  );
}

/** What the key that holds snapping back types alone in the Russian and the Latin layout. */
/*I18N-SKIP-BEGIN*/
const SNAP_HOLD_COMBOS = ['Ё', '`', '~', 'Shift+Ё', 'Shift+~'];
/*I18N-SKIP-END*/

/** @returns {string} why the combination cannot be assigned; empty when it can */
function comboRefusal(combo) {
  const isFixed =
    combo === 'Space' || FIXED_KEYS.some((key) => combo.split(/\+(?=.)/).at(-1) === key);
  if (isFixed) return 'Esc, Enter, пробел, Delete, Tab и F6 нельзя переназначить';
  if (SNAP_HOLD_COMBOS.includes(combo))
    return 'Клавишу Ё (`) удерживают, чтобы ставить точки без привязки';
  return COMBO.test(combo) ? '' : 'Эту клавишу назначить нельзя';
}

/** Whether a combination that was given earlier stays: a new key of the program does not take it away. */
const isKeptCombo = (combo) => !comboRefusal(combo) || SNAP_HOLD_COMBOS.includes(combo);

/* ---------- remembering ---------- */

function loadOwnKeys() {
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(KEYS_KEY));
  } catch {
    // no storage or broken text: the default keys
  }
  const read = {};
  if (raw && typeof raw === 'object')
    for (const [id, keys] of Object.entries(raw)) {
      if (!COMMANDS.has(id) || !Array.isArray(keys)) continue;
      const isGood = (key) => typeof key === 'string' && isKeptCombo(key);
      read[id] = keys.filter(isGood).slice(0, MAX_KEYS);
    }
  ownKeys = read;
}

function saveOwnKeys() {
  try {
    if (Object.keys(ownKeys).length) localStorage.setItem(KEYS_KEY, JSON.stringify(ownKeys));
    else localStorage.removeItem(KEYS_KEY);
  } catch {
    // storage is optional: the keys then last until the page closes
  }
  syncRibbon();
}

function setKeys(command, keys) {
  if (command.keepKey) {
    command.keepKey(keys);
    return;
  }
  if (String(keys) === String(command.keys || [])) delete ownKeys[command.id];
  else ownKeys[command.id] = keys;
}

/** Takes the combinations away from everyone who has them where this command works. */
function freeKeys(command, combos) {
  for (const {combo, other} of keyConflicts(command, combos)) {
    const left = keysOf(other).filter((key) => key !== combo);
    setKeys(other, left);
  }
}

/**
 * A key of a saved view belongs to the document, and a view that is only for looking keeps it. The whole change is
 * refused then, also when the key would only be taken away for another command: half of it would leave two with one key.
 * @param {Command} command
 * @param {string[]} combos that it would get
 * @returns {string} why not; empty when nothing is in the way
 */
function keysRefusal(command, combos) {
  const touched = [command, ...keyConflicts(command, combos).map(({other}) => other)];
  return touched.map((one) => one.keyRefusal?.() || '').find(Boolean) || '';
}

/** Gives the combination to the command as its first one; whoever had it loses it. */
function assignKey(command, combo) {
  if (keysRefusal(command, [combo])) return;
  freeKeys(command, [combo]);
  setKeys(command, [
    combo,
    ...keysOf(command)
      .slice(1)
      .filter((key) => key !== combo),
  ]);
  saveOwnKeys();
}

/**
 * Back to the default keys: of one command, or of all without an argument. The keys of the saved views are not among
 * the settings, so the reset of all leaves them as they are.
 */
function resetKeys(command) {
  if (!command) ownKeys = {};
  else {
    if (keysRefusal(command, command.keys || [])) return;
    freeKeys(command, command.keys || []);
    delete ownKeys[command.id];
  }
  saveOwnKeys();
}
