/* ================= Panel «Оформление»: the style of the world and its parts ================= */
// The only place where the look of the map is edited. Menus, settings and tools lead here, already at the right part.

const LOOK_TABS = [
  {id: 'style', name: 'Стиль мира', fill: stylePart},
  {id: 'values', name: 'Свойства', fill: valuesPart},
  {id: 'rules', name: 'Правила', fill: lookRulesPart},
  {id: 'names', name: 'Названия и знаки', fill: namesPart},
];
let lookTab = 'style';
const openLookParts = new Set(['pins', 'placing']);
let isAppearanceDue = false;
let isAppearancePressed = false;

const isAppearanceShown = () => isPanelShown('appearance');

/** The style, its parts or the rules have changed: the panel and what refers to them follow. */
function appearanceChanged() {
  needsDraw = true;
  need3D = true;
  renderAppearance();
}
/** Draws the panel once for all the changes of a frame, and not under a pressed pointer. */
function renderAppearance() {
  if (isAppearanceDue) return;
  isAppearanceDue = true;
  requestAnimationFrame(() => {
    isAppearanceDue = false;
    if (active && !isAppearancePressed && isAppearanceShown()) fillAppearance();
  });
}
$('appearance').addEventListener('pointerdown', () => (isAppearancePressed = true));
for (const end of ['pointerup', 'pointercancel'])
  window.addEventListener(end, () => {
    if (!isAppearancePressed) return;
    // the click comes after this event
    setTimeout(() => {
      isAppearancePressed = false;
      renderAppearance();
    });
  });

/** @param {string} [tab] id of one of LOOK_TABS */
function openAppearance(tab = lookTab) {
  if (tab !== lookTab) endStyleTrial(); // a slider or a card of the tab that is left
  lookTab = tab;
  needsDraw = true;
  openPanel('appearance');
  renderAppearance();
}

function fillAppearance() {
  const tabs = buildPart('div', {className: 'seg small looktabs', role: 'group'});
  tabs.setAttribute('aria-label', 'Разделы оформления');
  for (const {id, name} of LOOK_TABS) {
    const button = buildPart('button', {textContent: name, aria: {pressed: id === lookTab}});
    button.onclick = () => openAppearance(id);
    tabs.append(button);
  }
  const {fill} = LOOK_TABS.find(({id}) => id === lookTab);
  refillBox($('appearanceBody'), [...(LOOK_TABS.length > 1 ? [tabs] : []), ...fill()]);
}

/** A part that folds; what is folded is not made. */
function lookPart(id, title, fill) {
  const isOpen = openLookParts.has(id);
  const summary = buildPart('summary', {textContent: title});
  const part = buildPart('details', {className: 'more genpart', open: isOpen}, summary);
  if (isOpen) part.append(buildPart('div', {className: 'stack'}, ...fill()));
  summary.onclick = (e) => {
    e.preventDefault();
    if (!openLookParts.delete(id)) openLookParts.add(id);
    renderAppearance();
  };
  return part;
}

/** Buttons that keep a palette or a rule in the library, and take one out of it. */
const paletteKeepers = () => [
  ...(lookPalette.colours.length
    ? [
        partButton('Палитру в библиотеку', () =>
          putThing('palette', {name: lookPalette.name, payload: {colours: lookPalette.colours}}),
        ),
      ]
    : []),
  partButton('Палитры из библиотеки', () => openLibrary('palette')),
];
const ruleKeepers = (rule) => [
  partButton('Вид в библиотеку', () =>
    putThing('look', {name: rule.name, payload: {values: valuesOfRule(rule)}}),
  ),
  partButton('Вид из библиотеки', () => {
    lookScope = {...rule.scope};
    openLibrary('look');
  }),
];
