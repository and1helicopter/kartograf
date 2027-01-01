/* ================= Commands: one entry for the strips, pins, menus, keys and search ================= */
/**
 * @typedef {object} Command
 * @property {string} id a tool keeps its id from TOOLS
 * @property {string} name
 * @property {string} [desc] one line on what it does
 * @property {string} [group] its home among GROUPS; a command without a group stands in no strip
 * @property {string} [icon] its picture, when not the one with its own id
 * @property {string[]} [keys] combinations that run it by default; the first one is shown
 * @property {string[]} [spaces] the open views in which its keys work; all of them when missing
 * @property {boolean} [isLarge] two rows high in its strip; one in a group
 * @property {string} [isInside] the command whose panel holds this one: it has keys and is found, but stands in no strip
 * @property {string} [words] other words that the search finds it by
 * @property {boolean} [isPlanned] in the approved catalogue, not made yet
 * @property {string} [plan] with `isPlanned`: what it is waiting for, when that can be said
 * @property {boolean} [keepsPause] looking around and saving do not take the tool up again
 * @property {() => void} [run]
 * @property {() => boolean} [isOn] pressed: the tool in hand, the mode or the view that is open
 * @property {() => ?Block} [block] why it cannot run now
 *
 * @typedef {object} Block
 * @property {string} reason
 * @property {string} [fixLabel] name of the button that leads to where the command works
 * @property {() => void} [fix]
 * @property {() => void} [onEnd] called when the note goes, whatever the reason; before `fix` when its button is pressed
 */

/** The groups of the strip in their order; `kind` tells which open view they belong to. */
const GROUPS = [
  {id: 'edit', name: 'Правка', kind: 'map'},
  {id: 'relief', name: 'Рельеф', kind: 'map'},
  {id: 'water', name: 'Вода', kind: 'map'},
  {id: 'nature', name: 'Природа', kind: 'map'},
  {id: 'caves', name: 'Пещеры', kind: 'map'},
  {id: 'objects', name: 'Объекты', kind: 'map'},
  {id: 'towns', name: 'Поселения', kind: 'map'},
  {id: 'roads', name: 'Пути', kind: 'map'},
  {id: 'areas', name: 'Области', kind: 'map'},
  {id: 'display', name: 'Отображение', kind: 'map'},
  {id: 'instruments', name: 'Инструменты', kind: 'map'},
  {id: 'generate', name: 'Генерация', kind: 'map'},
  {id: 'skLand', name: 'Суша и вода', kind: 'sketch'},
  {id: 'skForms', name: 'Формы', kind: 'sketch'},
  {id: 'skLines', name: 'Реки и дороги', kind: 'sketch'},
  {id: 'skMarks', name: 'Метки и правка', kind: 'sketch'},
  {id: 'signs', name: 'Знаки', kind: 'atlas'},
  {id: 'paper', name: 'Оформление', kind: 'atlas'},
];
const groupById = (id) => GROUPS.find((group) => group.id === id);

/** Which set of groups the open view has: the map, the 3D view and the caves share one. */
const frameKind = () => (space === 'sketch' || space === 'atlas' ? space : 'map');

const TOOL_LABELS = {
  veg: 'Растения',
  sk_gorge: 'Ущелье',
  hand: 'Сдвиг',
};
/** @param {{id: string, name: string, short?: string}} t an entry of TOOLS */
const toolLabel = (t) =>
  t.id === 'raise' && brush.isLowering ? 'Опустить' : TOOL_LABELS[t.id] || t.short || t.name;
const toolById = (id) => TOOLS.find((t) => t.id === id);

/** @type {Map<string, Command>} filled by command-list.js */
const COMMANDS = new Map();

/** @param {Command[]} commands */
function addCommands(commands) {
  for (const command of commands) {
    if (COMMANDS.has(command.id)) throw new Error(`two commands have the id ${command.id}`);
    COMMANDS.set(command.id, command);
  }
}

const isCommandOn = (command) => !!command.isOn?.();
const PLANNED_BLOCK = {reason: 'Ещё не сделано'};

const planOf = ({plan}) => (plan ? {reason: plan} : PLANNED_BLOCK);

/** @returns {?Block} null when the command can run now */
const blockOf = (command) => (command.isPlanned ? planOf(command) : command.block?.() || null);

/** The commands of a group: the large one first, those that are not made yet last. */
function groupCommands(groupId) {
  const rank = ({isLarge, isPlanned}) => (isLarge ? 0 : isPlanned ? 2 : 1);
  return [...COMMANDS.values()]
    .filter((command) => command.group === groupId && !command.isInside)
    .sort((a, b) => rank(a) - rank(b));
}

/** The group where the armed tool is at home. */
function homeGroup() {
  if (space === 'atlas') return 'signs';
  if (space === 'caves') return 'caves';
  return COMMANDS.get(armedTool())?.group || GROUPS.find(({kind}) => kind === frameKind()).id;
}

/**
 * Runs a command, or tells why it cannot run.
 * @param {string} id
 * @param {{keepsGroup?: boolean}} [options] a pinned command leaves the open group as it is; from anywhere else its
 *   home group opens when the command was a tool
 */
function runCommand(id, {keepsGroup = false} = {}) {
  const command = COMMANDS.get(id);
  const block = blockOf(command);
  if (block) {
    showBlock(command, block);
    return;
  }
  hideBlock();
  if (!command.keepsPause) endPause();
  command.run();
  // «Слои» from the menu or the search leaves the tool in hand, so its group stays too
  if (!keepsGroup && command.group === homeGroup()) showGroup(command.group);
  syncRibbon();
}

/* ---------- a command that cannot run now ---------- */

const BLOCK_NOTE_MS = 7000;
let blockTimer = 0;
let endBlock = null; // `onEnd` of the note that is open

function hideBlock() {
  clearTimeout(blockTimer);
  $('blocked').hidden = true;
  const end = endBlock;
  endBlock = null;
  end?.();
}

/**
 * Says why a command does not run and offers the way to where it does.
 * @param {?Command} command null for a press on the map: the fix then only opens the way
 * @param {Block} block
 */
function showBlock(command, {reason, fixLabel, fix, onEnd = null}) {
  hideBlock(); // the note that it replaces is over
  endBlock = onEnd;
  placeNotes();
  if ($('toast').textContent === tr(reason)) $('toast').hidden = true; // one reason is told in one place
  $('blockedText').textContent = reason;
  $('blockedFix').hidden = !fix;
  if (fix) {
    $('blockedFix').textContent = fixLabel;
    $('blockedFix').onclick = ({detail}) => {
      if (detail > 1) return; // the first click of a double one may have put this note in the place of another
      hideBlock();
      fix();
      if (command && !blockOf(command)) runCommand(command.id);
    };
  }
  $('blocked').hidden = false;
  blockTimer = setTimeout(hideBlock, BLOCK_NOTE_MS);
}
$('blockedFix').addEventListener('keydown', (e) => {
  if (e.repeat && e.key === 'Enter') e.preventDefault(); // the same for a held key
});
$('blockedClose').onclick = hideBlock;
