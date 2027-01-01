/* ================= The frame round a name on the 2D map, and its small bar ================= */
// Shown while «Название на карте» is open in «Свойства» for one object. Every change is written once, when the pointer is
// let go; until then only the frame moves. The buttons of the bar do the same without a drag.

const NAME_TURN_STEP = 5; // degrees
const NAME_SIZE_STEP = 1.1;
const nameFrame = buildPart('div', {className: 'nameframe', hidden: true});
const nameBar = buildPart('div', {className: 'namebar', role: 'toolbar', hidden: true});
/** @type {?{ref: Ref, name: PlacedName}} */
let framedName = null;

/** The name that the card is about, when it stands on the map. */
function nameInCard() {
  if (space !== 'map' || !isHome() || !moreOpen.nameLook || inSketch()) return null;
  const refs = selectedRefs().filter(({list}) => NAMED_LISTS.includes(list));
  const record = refs.length === 1 ? refs[0].record : pois[selectedPoi];
  const name = record && flatNames.placed.find(({item}) => item.ref.record === record);
  return name ? {ref: name.item.ref, name} : null;
}
/** Called after every picture of the 2D map. */
function followNameFrame() {
  if (nameDrag) return;
  framedName = nameInCard();
  nameFrame.hidden = nameBar.hidden = !framedName;
  if (!framedName) return;
  const pane = viewPane('map');
  if (nameFrame.parentElement !== pane) pane.append(nameFrame, nameBar);
  const [left, top, right, bottom] = framedName.name.box;
  const style = {left: left - 4, top: top - 4, width: right - left + 8, height: bottom - top + 8};
  for (const [key, value] of Object.entries(style)) nameFrame.style[key] = `${value.toFixed(1)}px`;
  nameFrame.style.transform = '';
  nameBar.style.left = `${clamp(left, 4, Math.max(4, mapWidthPx() - 230)).toFixed(1)}px`;
  nameBar.style.top = `${(bottom + 44 > mapHeightPx() ? top - 44 : bottom + 12).toFixed(1)}px`;
}

/* ---------- changes ---------- */

const nameValue = (key) => lookValue(framedName.ref, `labels.${key}`);
const putNameValue = (key, value) =>
  framedName && setOwnLook([framedName.ref], {[`labels.${key}`]: value});
const sizeName = (factor) =>
  putNameValue('size', +clamp(nameValue('size') * factor, 0.5, 3).toFixed(2));
const turnName = (degrees) => {
  const turn = Math.round(nameValue('turn') + degrees);
  putNameValue('turn', ((((turn + 180) % 360) + 360) % 360) - 180);
};
/** Where the middle of the name is now, as metres from its object. */
function pinName(shift = [0, 0]) {
  const {ref, name} = framedName;
  const pin = name.at.map((v, axis) =>
    Math.round(((v + shift[axis] - name.item.anchor[axis]) / cam.zoom) * mppNow()),
  );
  const isIgnored = namingRules().mode === 'auto';
  if (setNaming([ref], {pin, side: undefined}, 'Закрепить название').length && isIgnored)
    toast('Закрепление действует, когда размещение названий смешанное или ручное');
}
function barButton(text, title, run) {
  const button = buildPart('button', {className: 'btn small icon', textContent: text, title});
  button.setAttribute('aria-label', title);
  button.onclick = () => framedName && run();
  return button;
}
nameBar.setAttribute('aria-label', 'Название на карте');
nameBar.append(
  barButton('A−', 'Меньше', () => sizeName(1 / NAME_SIZE_STEP)),
  barButton('A+', 'Больше', () => sizeName(NAME_SIZE_STEP)),
  barButton('↺', 'Повернуть влево', () => turnName(-NAME_TURN_STEP)),
  barButton('↻', 'Повернуть вправо', () => turnName(NAME_TURN_STEP)),
  barButton('⚲', 'Закрепить или открепить место', () =>
    framedName.ref.record.naming?.pin ? setNaming([framedName.ref], {pin: undefined}) : pinName(),
  ),
  barButton('×', 'Вернуть обычный вид', () =>
    setOwnLook([framedName.ref], {'labels.size': undefined, 'labels.turn': undefined}),
  ),
);

/* ---------- dragging ---------- */

/** @type {?{kind: string, from: number[], middle: number[], shift: number[], factor: number, turn: number}} */
let nameDrag = null;
const NAME_GRIPS = {size: 'Размер: тяните', turn: 'Поворот: тяните'};
for (const [kind, title] of Object.entries(NAME_GRIPS))
  nameFrame.append(buildPart('i', {className: 'namegrip', title, data: {kind}}));

nameFrame.addEventListener('pointerdown', (e) => {
  if (e.button || !framedName) return;
  e.preventDefault();
  e.stopPropagation();
  nameFrame.setPointerCapture(e.pointerId);
  const {left, top, width, height} = nameFrame.getBoundingClientRect();
  nameDrag = {
    ...{kind: e.target.dataset.kind || 'move', from: [e.clientX, e.clientY]},
    ...{middle: [left + width / 2, top + height / 2], shift: [0, 0], factor: 1, turn: 0},
  };
});
nameFrame.addEventListener('pointermove', (e) => {
  if (!nameDrag) return;
  const {kind, from, middle} = nameDrag;
  const to = [e.clientX, e.clientY];
  const arm = (point) => [point[0] - middle[0], point[1] - middle[1]];
  const [before, now] = [arm(from), arm(to)];
  if (kind === 'move') {
    nameDrag.shift = [to[0] - from[0], to[1] - from[1]];
    nameFrame.style.transform = `translate(${nameDrag.shift[0]}px, ${nameDrag.shift[1]}px)`;
  } else if (kind === 'size') {
    nameDrag.factor = clamp(Math.hypot(...now) / (Math.hypot(...before) || 1), 0.2, 6);
    nameFrame.style.transform = `scale(${nameDrag.factor})`;
  } else {
    const turn = Math.atan2(now[1], now[0]) - Math.atan2(before[1], before[0]);
    nameDrag.turn = (turn * 180) / Math.PI;
    nameFrame.style.transform = `rotate(${nameDrag.turn}deg)`;
  }
});
function endNameDrag(isTaken) {
  if (!nameDrag) return;
  const {kind, shift, factor, turn} = nameDrag;
  nameDrag = null;
  nameFrame.style.transform = '';
  needsDraw = true;
  if (!isTaken || !framedName) return;
  if (kind === 'move' && Math.hypot(...shift) > CLICK_SLOP) pinName(shift);
  if (kind === 'size' && Math.abs(factor - 1) > 0.02) sizeName(factor);
  if (kind === 'turn' && Math.abs(turn) >= 1) turnName(turn);
}
nameFrame.addEventListener('pointerup', () => endNameDrag(true));
nameFrame.addEventListener('pointercancel', () => endNameDrag(false));
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || !nameDrag) return;
    e.stopPropagation();
    endNameDrag(false);
  },
  true,
);
