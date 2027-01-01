/* ================= Header: menus, view switch, modes ================= */
const MENUS = [
  {
    id: 'file',
    name: 'Файл',
    commands: [
      ...['startPage', 'newWorld', 'openFile', 'recent', 'projectLibrary', ''],
      ...['save', 'saveAs', 'saveCopy', 'snapshot', 'keptMaps', ''],
      ...['mapPicture', 'export', 'packProject', 'importData', '', 'closeProject'],
    ],
  },
  {
    id: 'projectMenu',
    name: 'Проект',
    commands: [
      ...['project', '', 'layers', 'objectTree', 'places', 'hierarchy', ''],
      ...['toWorld', 'placeBack', 'surroundings'],
    ],
  },
  {
    id: 'settings',
    name: 'Настройки',
    commands: [
      'setGeneral',
      'setInterface',
      'setControls',
      'setWalking',
      'setShortcuts',
      ...['mapStyle', 'appearance'],
      'set3d',
      'setSaving',
      '',
      'arrange',
    ],
  },
  {id: 'help', name: 'Справка', commands: ['toolGuide', 'guide', 'guideKeysPage']},
];
const MODES = [
  {space: 'map', name: 'Карта', command: 'view2d', open: returnToMap},
  {space: 'sketch', name: 'Эскиз', command: 'sketch'},
  {space: 'atlas', name: 'Схема', command: 'atlas'},
];
// the sketch and the diagram are modes; the 2D map, the 3D view and the caves are the map
const openMode = () => MODES.find(({space: target}) => target === frameKind());

/**
 * @typedef {object} MenuItem
 * @property {string} label
 * @property {string} [key] shown on the right
 * @property {boolean} [isChecked] a choice of one: the item shows whether it is the chosen one
 * @property {boolean} [isToggle] with `isChecked`: switched on its own, not one of several
 * @property {?string} [blocked] why the item cannot be used now
 * @property {boolean} [isUserText] a name typed by a person: shown as it is, not translated
 * @property {string} [subject] a name typed by a person that follows the label
 * @property {string} [note] a line under the label: what the choice would do
 * @property {string} [command] the id of the command it stands for
 * @property {() => void} [point] called when the item gets the pointer or the focus
 * @property {() => void} run
 */

/** @param {MenuItem|string} item a string is a title inside the menu, an empty one a line */
function menuRow(item) {
  if (typeof item === 'string') {
    const line = document.createElement(item ? 'h3' : 'hr');
    line.textContent = item;
    return line;
  }
  const row = document.createElement('button');
  row.className = 'menuitem';
  const isChoice = item.isChecked !== undefined;
  const choiceRole = item.isToggle ? 'menuitemcheckbox' : 'menuitemradio';
  row.setAttribute('role', isChoice ? choiceRole : 'menuitem');
  if (isChoice) row.setAttribute('aria-checked', String(item.isChecked));
  if (item.command) row.dataset.command = item.command;
  row.setAttribute('aria-disabled', String(!!item.blocked));
  if (item.blocked) row.title = item.blocked;
  const label = document.createElement('span');
  label.textContent = item.label;
  if (item.isUserText) label.dataset.noi18n = '';
  row.append(label);
  if (item.subject) {
    const subject = document.createElement('span');
    subject.className = 'menusubject';
    subject.dataset.noi18n = '';
    subject.textContent = `«${item.subject}»`;
    row.append(subject);
  }
  if (item.key) {
    const key = document.createElement('kbd');
    key.textContent = item.key;
    key.dataset.noi18n = '';
    row.append(key);
  }
  if (item.note) {
    const note = document.createElement('small');
    note.textContent = item.note;
    row.append(note);
  }
  if (item.point) row.onfocus = row.onpointerenter = item.point;
  row.onclick = () => {
    closePopover(true);
    item.run();
  };
  return row;
}

/** Opens a menu at a button, or at a place of the page for a right click. */
function openMenu(button, items, {at, label, isWide = false, onClose} = {}) {
  const menu = $('menuPopover');
  menu.replaceChildren(...items.map(menuRow));
  menu.classList.toggle('wide', isWide);
  menu.setAttribute('aria-label', label || button.title || button.textContent.trim());
  showPopover(menu, button, {
    at,
    isColumn: true,
    onClose,
    focus: isWide ? null : menu.querySelector('[aria-checked="true"]'),
  });
}

/** A second press on the button of an open menu closes it. */
function toggleMenu(button, items) {
  if (isPopoverOpen($('menuPopover')) && openPopover.button === button) closePopover(true);
  else openMenu(button, items);
}

function commandItem(id) {
  if (!id) return '';
  const command = COMMANDS.get(id);
  return {
    command: id,
    label: command.name,
    key: shownKey(command),
    blocked: blockOf(command)?.reason,
    run: () => runCommand(id),
  };
}
const menuItems = ({commands}) => commands.map(commandItem);

/** Left and right go to the neighbour menu, as in any row of menus. */
function moveAlongMenus(e) {
  const step = {ArrowLeft: -1, ArrowRight: 1}[e.key];
  const buttons = [...$('menuBar').children];
  const at = buttons.indexOf(openPopover ? openPopover.button : document.activeElement);
  if (!step || at < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const next = buttons.at((at + step) % buttons.length);
  if (openPopover) {
    openPopover.isNavigated = true;
    next.click();
  } else next.focus();
}

for (const menu of MENUS) {
  const button = document.createElement('button');
  button.className = 'headbtn';
  button.dataset.menu = menu.id;
  button.textContent = menu.name;
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.onclick = () => toggleMenu(button, menuItems(menu));
  button.onpointerenter = () => {
    const isNeighbourOpen = openPopover && $('menuBar').contains(openPopover.button);
    if (!isNeighbourOpen || openPopover.button === button) return;
    openPopover.isNavigated = false;
    focusNotes.set(button, 'click'); // the mouse has chosen this menu
    button.click();
  };
  button.onkeydown = (e) => {
    if (e.key === 'ArrowDown') button.click();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  $('menuBar').append(button);
}
$('menuBar').addEventListener('keydown', moveAlongMenus);
$('menuPopover').addEventListener('keydown', moveAlongMenus);

$('menuAll').onclick = () =>
  toggleMenu(
    $('menuAll'),
    MENUS.flatMap((menu) => [menu.name, ...menuItems(menu)]),
  );

$('modesBtn').onclick = () =>
  toggleMenu(
    $('modesBtn'),
    MODES.map(({name, command, space: target, open}) => ({
      command,
      label: name,
      isChecked: openMode().space === target,
      blocked: blockOf(COMMANDS.get(command))?.reason,
      run() {
        if (openMode().space === target) return;
        if (open) open();
        else runCommand(command);
      },
    })),
  );

for (const [id, command] of [
  ['saveBtn', 'save'],
  ['undoBtn', 'undo'],
  ['redoBtn', 'redo'],
  ['backWorld', 'toWorld'],
  ['v2d', 'view2d'],
  ['v3d', 'view3d'],
  ['vPair', 'pairView'],
  ['exportBtn', 'export'],
  ['zIn', 'zoomIn'],
  ['zOut', 'zoomOut'],
  ['zFit', 'zoomFit'],
])
  $(id).onclick = () => runCommand(command);
$('searchBtn').onclick = () => runCommand('search');

/** Buttons of the header that stand for a command show its state and its key. */
function syncHeader() {
  for (const [id, name] of [
    ['v2d', 'view2d'],
    ['v3d', 'view3d'],
    ['vPair', 'pairView'],
  ]) {
    const command = COMMANDS.get(name);
    setAttribute($(id), 'aria-pressed', String(isCommandOn(command)));
    setAttribute($(id), 'aria-disabled', String(!!blockOf(command)));
    setAttribute($(id), 'title', commandHint(command));
  }
  for (const [id, name] of [
    ['saveBtn', 'save'],
    ['undoBtn', 'undo'],
    ['redoBtn', 'redo'],
  ]) {
    const command = COMMANDS.get(name);
    const key = shownKey(command);
    setAttribute($(id), 'title', tr(command.name) + (key ? ` (${key})` : ''));
  }
  setHidden($('hudZoom'), view === '3d'); // the scale of a 3D picture is not one number
  const mode = openMode();
  setText($('modesName'), mode.space === 'map' ? 'Режимы' : mode.name);
  $('modesBtn').classList.toggle('on', mode.space !== 'map');
  setText($('searchBtn').querySelector('.n'), shownKey(COMMANDS.get('search')));
}
