/* ================= Card of the selected object ================= */
// Facts and actions of what is selected, beside it on the map. All other settings of the object are in the inspector.
const CARD_MARGIN = 12;
const CARD_TOP = 62; // under undo and redo
const LABEL_REACH = 130; // how far the name of an object reaches to the right of its sign, in pixels
let cardFor = null; // the object the card has chosen its side for

/** @returns {{town: ?object, object: ?object}} what is selected; a city marker gives both */
function selection() {
  if (space !== 'map' || !['select', 'poi', 'town'].includes(tool))
    return {town: null, object: null};
  return {town: selectedTown(), object: pois[selectedPoi] || null};
}

/** The cell of the map under an object. */
const cellAt = ({x, y}) => clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1);
/** The same height as in the footer, below zero under water. */
const heightText = (cell) => `${Math.round(elev[cell])} м`;

function cardFacts({town, object}) {
  if (town)
    return [
      ['Планировка', TOWN_LAYOUTS[town.options.layout] || '—'],
      ['Зданий', String(town.buildings.length)],
      ['Жителей', `≈ ${town.population}`],
      ['Над морем', heightText(cellAt(town))],
    ];
  const cell = cellAt(object);
  return [
    ['Над морем', heightText(cell)],
    ['Биом', elev[cell] < 0 ? 'вода' : BIOMES[resolvedBiome(cell)].name],
  ];
}

/** The part of the map the object takes, in pixels of the stage, with its label. */
function selectionBox({town, object}) {
  const points = town ? town.outline || [[town.x, town.y]] : [[object.x, object.y]];
  const places = points.map(([x, y]) => toScreen(x, y));
  if (object) places.push(toScreen(object.x, object.y));
  const xs = places.map(([x]) => x),
    ys = places.map(([, y]) => y);
  return {
    left: Math.min(...xs) - 16,
    right: Math.max(...xs) + LABEL_REACH,
    top: Math.min(...ys) - 24,
    bottom: Math.max(...ys) + 24,
  };
}

/** Left of the stage, or right when it would lie over the object. The side stays until another object is selected. */
function placeObjectCard() {
  const chosen = selection();
  const subject = chosen.town || chosen.object;
  const card = $('objectCard');
  if (!subject || card.hidden) return;
  if (cardFor === subject) return;
  cardFor = subject;
  const box = selectionBox(chosen);
  const isCovered =
    box.left < CARD_MARGIN + card.offsetWidth &&
    box.right > CARD_MARGIN &&
    box.top < CARD_TOP + card.offsetHeight &&
    box.bottom > CARD_TOP;
  card.classList.toggle('right', isCovered);
}

function syncObjectCard() {
  const chosen = selection();
  const subject = chosen.town || chosen.object;
  const card = $('objectCard');
  card.hidden = !subject || WALK.isOn;
  if (!subject) {
    cardFor = null;
    return;
  }
  const {town, object} = chosen;
  const type = object && POI_TYPES.find((t) => t.id === object.type);
  $('cardKind').textContent = town ? 'Поселение' : type?.name || 'Объект';
  if (document.activeElement !== $('cardName')) $('cardName').value = subject.name;
  $('cardFacts').replaceChildren(
    ...cardFacts(chosen).map(([name, value]) => {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      const fact = document.createElement('dd');
      term.textContent = name;
      fact.textContent = value;
      row.append(term, fact);
      return row;
    }),
  );
  $('townPng').hidden = !town;
  $('townFromPoi').hidden = !!town || !townMarker(object);
  placeObjectCard();
}

let isNameUndoKept = false; // one step of undo for one visit of the name field
$('cardName').onfocus = () => (isNameUndoKept = false);
$('cardName').oninput = () => {
  const {town, object} = selection();
  if (!town && !object) return;
  if (!isNameUndoKept) pushUndo();
  isNameUndoKept = true;
  for (const part of [town, object]) if (part) part.name = $('cardName').value;
  saveActive();
  needsDraw = true;
  scheduleSave();
};
$('cardName').onblur = () => {
  const {town, object} = selection();
  if ((town || object) && !$('cardName').value.trim()) {
    const name = town ? 'Город' : POI_TYPES.find((t) => t.id === object.type)?.name || 'Объект';
    $('cardName').value = tr(name);
    $('cardName').oninput();
  }
};
$('cardName').onkeydown = (e) => {
  if (['Enter', 'Escape'].includes(e.key)) $('cardName').blur();
};
$('cardClose').onclick = () => clearSelection();
$('cardEdit').onclick = () => openInspector(true, {isFocused: true});

/** The outline the camera shows: of the settlement, or a square around an object. */
function selectionOutline() {
  const {town, object} = selection();
  if (town?.outline) return town.outline;
  const {x, y} = object || town;
  const reach = Math.max(object?.d || 0, 400) / mppNow();
  return [
    [x - reach, y - reach],
    [x + reach, y - reach],
    [x + reach, y + reach],
    [x - reach, y + reach],
  ];
}
$('townFocus').onclick = () => {
  cardFor = null; // the object moves on the screen: the card chooses its side again
  frameFeature(selectionOutline());
  placeObjectCard();
};
$('townScene').onclick = () => inspectScene(selectionOutline());
$('townPng').onclick = async () => {
  const town = selectedTown();
  offerFile(`${slug(town.name)}.png`, await mapPicture(town));
};
$('townFromPoi').onclick = () => {
  const object = pois[selectedPoi];
  setTool('town');
  townClick(object.x, object.y);
};
