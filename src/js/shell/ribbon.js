/* ================= Group strip and tool strip ================= */
// The strips follow the state of the page: the open view, the armed tool, the pins. A button only names a command.
const openGroups = {map: 'edit', sketch: 'skLand', atlas: 'signs'}; // the group shown for each set of groups
const openGroupId = () => openGroups[frameKind()];

/** The groups of the open view, without those that were hidden in the settings. */
const shownGroups = () =>
  GROUPS.filter(({id, kind}) => kind === frameKind() && !frameLayout.hiddenGroups.includes(id));

function showGroup(id) {
  const group = groupById(id);
  if (!group || frameLayout.hiddenGroups.includes(id)) return;
  openGroups[group.kind] = id;
  syncRibbon();
}

/** A press on a group: a new one only opens and holds the tool, the open one gives the tool back. */
function pressGroup(id) {
  if (id !== openGroupId()) {
    openGroups[frameKind()] = id;
    pauseDrawing();
    syncRibbon();
  } else if (isDrawingPaused()) {
    resumeDrawing();
  }
}

/* ---------- texts and pictures ---------- */

/** The tooltip of a command: what it does or why it cannot, with the key that runs it. */
function commandHint(command) {
  const key = shownKey(command);
  const block = blockOf(command);
  const text = [command.desc || command.name, block?.reason].filter(Boolean).map(tr).join('\n');
  return key && !block ? `${text} (${key})` : text;
}

function groupButton({id, name}) {
  const button = document.createElement('button');
  button.className = 'group';
  button.dataset.group = id;
  button.innerHTML = `<span class="cmdicon">${ribbonIcon(id)}</span><span class="n">${name}</span>`;
  button.onclick = () => pressGroup(id);
  return button;
}

function commandButton(command, {isPin = false} = {}) {
  const button = document.createElement('button');
  button.className = 'cmd';
  button.classList.toggle('large', !!command.isLarge && !isPin);
  button.dataset.command = command.id;
  if (command.isTool) button.dataset.tool = command.id;
  if (isPin) button.dataset.pin = '';
  button.innerHTML = `<span class="cmdicon">${ribbonIcon(command.icon || command.id)}</span><span class="n">${command.name.replace('…', '')}</span>`;
  button.setAttribute('aria-label', command.fullName || command.name.replace('…', ''));
  button.onclick = () => runCommand(command.id, {keepsGroup: isPin});
  return button;
}

/* ---------- filling ---------- */

// the buttons stay the same elements while the list does not change: focus and scroll survive every change of state
function fillStrip(box, key, make) {
  if (box.dataset.shown === key) return;
  box.dataset.shown = key;
  box.replaceChildren(...make());
  trTree(box); // at once: the strip is measured before the page's own translator gets to the new names
  box.scrollTo(0, 0);
}

function stripPart(className, buttons, label) {
  const part = document.createElement('div');
  part.className = className;
  part.setAttribute('role', 'group');
  part.setAttribute('aria-label', label);
  part.append(...buttons);
  return part;
}

function shownCommands(groupId) {
  const {showsUnavailable} = frameLayout.options;
  return groupCommands(groupId).filter((command) => showsUnavailable || !blockOf(command));
}

function pinnedCommands() {
  const {showsUnavailable} = frameLayout.options;
  const pins = frameLayout.pins.map((id) => COMMANDS.get(id));
  return pins.filter((command) => showsUnavailable || !blockOf(command));
}

function fillStrips() {
  const {icons} = frameLayout.options;
  const groups = shownGroups();
  fillStrip($('groupList'), `${icons}:${groups.map(({id}) => id)}`, () => groups.map(groupButton));
  if (groups.length && !groups.some(({id}) => id === openGroupId()))
    openGroups[frameKind()] = groups[0].id;
  const commands = groups.length ? shownCommands(openGroupId()) : [];
  const pins = pinnedCommands();
  const key = `${icons}:${openGroupId()}:${pins.map(({id}) => id)}:${commands.map(({id}) => id)}`;
  fillStrip($('toolList'), key, () => {
    const own = commands.map((command) => commandButton(command));
    const parts = [stripPart('cmds', own, groupById(openGroupId()).name)];
    if (openGroupId() === 'instruments') parts.push(gridStepField());
    if (pins.length) {
      const pinned = pins.map((command) => commandButton(command, {isPin: true}));
      parts.unshift(stripPart('cmds pins', pinned, 'Закреплённые'));
    }
    return parts;
  });
}

function setAttribute(element, name, value) {
  if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

/** Shows the state of a command on its button. */
function syncCommandButton(button) {
  const command = COMMANDS.get(button.dataset.command);
  if (command.isOn) setAttribute(button, 'aria-pressed', String(isCommandOn(command)));
  setAttribute(button, 'aria-disabled', String(!!blockOf(command)));
  setAttribute(button, 'title', commandHint(command));
}

function syncGroupButton(button) {
  const {group} = button.dataset;
  const isOpen = group === openGroupId();
  const isHome = canPause() && group === homeGroup();
  setAttribute(button, 'aria-expanded', String(isOpen));
  button.classList.toggle('home', isHome && !isOpen);
  const {name} = groupById(group);
  const note = isHome && !isOpen ? 'здесь выбранный инструмент' : '';
  setAttribute(button, 'title', [name, note].filter(Boolean).map(tr).join(': '));
}

/** Everything that shows the tool, the view and what can be done now follows them. */
function syncRibbon() {
  if (!active) return; // the page is still starting
  fillStrips();
  for (const button of $('toolList').querySelectorAll('.cmd')) syncCommandButton(button);
  for (const button of $('groupList').children) syncGroupButton(button);
  $('skSteps').hidden = !inSketch();
  syncHeader();
  syncStatus();
  syncToolPanel();
  syncPanels();
  fitStrips();
}

/* ---------- when there is no room: labels go first, then the strip scrolls ---------- */

const isLying = (strip) => ['top', 'bottom', 'float'].includes(strip.dataset.place);

function isOverflowing(strip) {
  const body = strip.querySelector('.stripbody');
  return isLying(strip)
    ? body.scrollWidth > body.clientWidth + 1
    : body.scrollHeight > body.clientHeight + 1;
}

function syncStripEnds(strip) {
  const body = strip.querySelector('.stripbody');
  const isLong = isOverflowing(strip);
  const [at, room] = isLying(strip)
    ? [body.scrollLeft, body.scrollWidth - body.clientWidth]
    : [body.scrollTop, body.scrollHeight - body.clientHeight];
  for (const end of strip.querySelectorAll('.stripend')) {
    end.hidden = !isLong;
    end.disabled = end.dataset.scroll === '-1' ? at < 1 : at > room - 1;
  }
}

let revealedGroup = ''; // the open group and the width of the strip when it was last scrolled into view

/** The open group stands whole between the arrows; after that the strip is scrolled only by hand. */
function revealOpenGroup() {
  const strip = $('groupStrip');
  const body = $('groupList');
  const state = `${openGroupId()}:${body.dataset.shown}:${lang()}:${body.clientWidth}:${body.clientHeight}`;
  const button = body.querySelector('[aria-expanded="true"]');
  if (state === revealedGroup || !button) return;
  revealedGroup = state;
  const [box, room] = [button.getBoundingClientRect(), body.getBoundingClientRect()];
  if (isLying(strip))
    body.scrollLeft += Math.max(0, box.right - room.right) - Math.max(0, room.left - box.left);
  else body.scrollTop += Math.max(0, box.bottom - room.bottom) - Math.max(0, room.top - box.top);
}

function fitStrips() {
  for (const strip of [$('groupStrip'), $('toolStrip')]) {
    const body = strip.querySelector('.stripbody');
    const {scrollLeft, scrollTop} = body; // measuring without the arrows cuts the way to scroll short
    strip.classList.remove('tight');
    for (const end of strip.querySelectorAll('.stripend')) end.hidden = true;
    if (isLying(strip) && isOverflowing(strip)) strip.classList.add('tight');
    syncStripEnds(strip);
    Object.assign(body, {scrollLeft, scrollTop});
    syncStripEnds(strip);
  }
  revealOpenGroup();
}

for (const strip of [$('groupStrip'), $('toolStrip')]) {
  const body = strip.querySelector('.stripbody');
  const step = (direction) => {
    const size = (isLying(strip) ? body.clientWidth : body.clientHeight) * 0.7;
    if (isLying(strip)) body.scrollLeft += direction * size;
    else body.scrollTop += direction * size;
  };
  for (const end of strip.querySelectorAll('.stripend'))
    end.onclick = () => step(+end.dataset.scroll);
  body.addEventListener('scroll', () => syncStripEnds(strip));
  body.addEventListener(
    'wheel',
    (e) => {
      if (!isOverflowing(strip) || !isLying(strip) || e.deltaX) return;
      e.preventDefault();
      body.scrollLeft += e.deltaY;
    },
    {passive: false},
  );
}

/* ---------- the context menu of a command: pins ---------- */

function setPinned(id, isPinned) {
  const from = document.activeElement;
  const others = frameLayout.pins.filter((pin) => pin !== id);
  frameLayout.pins = isPinned ? [...others, id] : others;
  saveLayout();
  syncRibbon();
  // the strip has been built again: the focus goes to the new button of the same command
  const button = $('toolList').querySelector(`[data-command="${id}"]`);
  if (button) passFocus(button, from);
}

/** @param {HTMLElement} target a button of a strip or an item of a menu that stands for a command */
function openCommandMenu(target, at) {
  const {command: id} = target.dataset;
  const isPinned = frameLayout.pins.includes(id);
  // a menu gives its place up to this one, so the focus will return to the button of the menu
  const owner = openPopover?.panel.contains(target) ? openPopover.button : target;
  openMenu(
    owner,
    [{label: isPinned ? 'Открепить' : 'Закрепить', run: () => setPinned(id, !isPinned)}],
    {at, label: COMMANDS.get(id).name},
  );
}

document.addEventListener('contextmenu', (e) => {
  const target = e.target.closest('[data-command]');
  // the menu key also sends this event after its press, when the focus is already in the menu
  if (target || e.target.closest('.popover')) e.preventDefault();
  if (target) openCommandMenu(target, e.button === 2 && [e.clientX, e.clientY]);
});
document.addEventListener('keydown', (e) => {
  const target = e.target.closest?.('[data-command]');
  if (!target || !(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) return;
  e.preventDefault();
  openCommandMenu(target);
});

/* ---------- the keyboard inside a strip ---------- */

// Tab goes through the strips; the arrows go along them, like in the menus
function moveInStrip(e) {
  if (!(e.key in ARROWS) && !['Home', 'End'].includes(e.key)) return;
  const items = [...e.currentTarget.querySelectorAll('.group, .cmd')].filter((b) => b.offsetParent);
  if (!items.includes(document.activeElement)) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Home') items[0].focus();
  else if (e.key === 'End') items.at(-1).focus();
  else itemInDirection(document.activeElement, ARROWS[e.key], items)?.focus();
}
$('groupStrip').addEventListener('keydown', moveInStrip);
$('toolStrip').addEventListener('keydown', moveInStrip);

// Enter and Space press a button, or open a folded block, that the keyboard has reached. After a click of the mouse
// they belong to the map again: Space moves it and Enter finishes a line, and neither may press the button once more.
function keepOwnKeys(e) {
  if (isArranging || !['Enter', ' '].includes(e.key)) return;
  if (!e.target.matches('button, summary')) return;
  // an open menu is in work, however it was opened
  const isOwn = !!e.target.closest('.popover') || !isClicked(e.target);
  if (!isOwn) e.preventDefault();
  else if (e.type === 'keydown') e.stopPropagation();
}
// the dialogs are outside and keep the usual keys
studio.addEventListener('keydown', keepOwnKeys);
studio.addEventListener('keyup', keepOwnKeys); // some browsers press a button when Space goes up

// the hints are written in the language of the page and have no Russian source to go back to
i18nHooks.push(() => syncRibbon());
