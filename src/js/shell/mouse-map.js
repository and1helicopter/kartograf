/* ================= Mouse map: which button moves the camera, what turns a brush round ================= */
// Every surface asks `pressAction` what a press means, and every hint asks here how the camera is moved now, so a scheme
// or an own assignment changes both at once.
const MOUSE_KEY = 'kartograf.mouse';
const MOUSE_BUTTONS = ['left', 'middle', 'right']; // in the order of `event.button`
const MOUSE_MODIFIERS = {shift: 'shiftKey', ctrl: 'ctrlKey', alt: 'altKey'};
const WHEEL_STEPS = {fine: 0.5, normal: 1, coarse: 2};
const WHEEL_2D = 0.0015; // zoom of a pixel of the wheel, as a power of e
const WHEEL_3D = 0.0012;

/** The camera actions of each surface. The caves turn the camera of the 3D view. */
const MOUSE_ACTIONS = {
  map: ['pan'],
  scene: ['orbit', 'pan'],
  sketch: ['pan'],
  atlas: ['pan'],
};
/** The first assignment of an action is the one that the hints name. */
const flatScheme = (...buttons) => ({
  pan: buttons.flatMap((button) => [
    {button, modifier: ''},
    {button, modifier: 'shift'},
  ]),
});
const MOUSE_SCHEMES = {
  middle: {
    name: 'Средняя кнопка',
    map: flatScheme('middle'),
    sketch: flatScheme('middle'),
    atlas: flatScheme('middle'),
    scene: {
      orbit: [{button: 'middle', modifier: ''}],
      pan: [
        {button: 'middle', modifier: 'shift'},
        {button: 'right', modifier: ''},
        {button: 'right', modifier: 'shift'},
        {button: 'left', modifier: 'shift'},
      ],
    },
  },
  right: {
    name: 'Правая кнопка',
    map: flatScheme('right', 'middle'),
    sketch: flatScheme('right', 'middle'),
    atlas: flatScheme('right', 'middle'),
    scene: {
      orbit: [
        {button: 'right', modifier: ''},
        {button: 'middle', modifier: ''},
      ],
      pan: [
        {button: 'right', modifier: 'shift'},
        {button: 'middle', modifier: 'shift'},
        {button: 'left', modifier: 'shift'},
      ],
    },
  },
};

/* ---------- reading ---------- */

/** The plain left button belongs to the tools and is never given to the camera. */
const isMouseChoice = (choice) =>
  !!choice &&
  MOUSE_BUTTONS.includes(choice.button) &&
  ['', ...Object.keys(MOUSE_MODIFIERS)].includes(choice.modifier) &&
  !(choice.button === 'left' && !choice.modifier);

function readOwnMouse(raw) {
  const own = {};
  for (const [context, actions] of Object.entries(MOUSE_ACTIONS)) {
    own[context] = {};
    for (const action of actions) {
      const choice = asObject(asObject(raw)[context])[action];
      if (choice === null)
        own[context][action] = null; // taken away by another assignment
      else if (isMouseChoice(choice)) {
        const {button, modifier} = choice;
        own[context][action] = {button, modifier};
      }
    }
  }
  return own;
}

function readMouseOptions(raw) {
  const {scheme, own, reverse, isWheelFlipped, wheelStep} = asObject(raw);
  return {
    scheme: pickOne(scheme, Object.keys(MOUSE_SCHEMES), 'middle'),
    own: readOwnMouse(own),
    reverse: pickOne(reverse, Object.keys(MOUSE_MODIFIERS), 'alt'),
    isWheelFlipped: pickFlag(isWheelFlipped, false),
    wheelStep: pickOne(wheelStep, Object.keys(WHEEL_STEPS), 'normal'),
  };
}

function loadMouseOptions() {
  try {
    return readMouseOptions(JSON.parse(storedText(MOUSE_KEY)));
  } catch {
    return readMouseOptions(null); // broken text: the standard scheme
  }
}
const mouseOptions = loadMouseOptions();

function setMouseOptions(changes) {
  Object.assign(mouseOptions, changes);
  try {
    localStorage.setItem(MOUSE_KEY, JSON.stringify(mouseOptions));
  } catch {
    // storage is optional: the scheme then lasts until the page closes
  }
  syncRibbon();
}

/* ---------- asking ---------- */

const isSameChoice = (a, b) => a.button === b.button && a.modifier === b.modifier;

/** @returns {{button: string, modifier: string}[]} what performs a camera action now, the main one first */
function mouseChoices(context, action) {
  const own = mouseOptions.own[context];
  if (own[action]) return [own[action]];
  if (own[action] === null) return [];
  // an own assignment of another action takes its combination away from the scheme
  const taken = Object.values(own).filter(Boolean);
  return MOUSE_SCHEMES[mouseOptions.scheme][context][action].filter(
    (choice) => !taken.some((other) => isSameChoice(other, choice)),
  );
}

const modifierOf = (e) =>
  e.shiftKey ? 'shift' : e.altKey ? 'alt' : e.ctrlKey || e.metaKey ? 'ctrl' : '';

/**
 * What a press does on a surface.
 * @param {PointerEvent} e
 * @param {'map'|'scene'|'caves'|'sketch'|'atlas'} surface
 * @returns {'pan'|'orbit'|'tool'|'none'} a press of the right button without a camera action still opens the menu
 */
function pressAction(e, surface) {
  const context = surface === 'caves' ? 'scene' : surface;
  if (e.pointerType === 'touch') return 'tool';
  const button = MOUSE_BUTTONS[e.button];
  if (button === 'left' && spaceDown && context !== 'scene') return 'pan';
  const modifier = modifierOf(e);
  for (const wanted of button === 'left' ? [modifier] : [modifier, ''])
    for (const action of MOUSE_ACTIONS[context])
      if (mouseChoices(context, action).some((it) => isSameChoice(it, {button, modifier: wanted})))
        return action;
  return button === 'left' ? 'tool' : 'none';
}

/** Whether the brush works the other way round now. AltGr types a letter and is not Alt. */
function isReversed(e) {
  if (e.getModifierState?.('AltGraph')) return false;
  return e[MOUSE_MODIFIERS[mouseOptions.reverse]] || e.ctrlKey;
}

/** The part of a zoom that a turn of the wheel makes, as a power of e: above zero is closer. */
function wheelZoom(e, rate) {
  const lines = e.deltaMode === 1 ? 16 : 1;
  const direction = mouseOptions.isWheelFlipped ? 1 : -1;
  return e.deltaY * lines * direction * rate * WHEEL_STEPS[mouseOptions.wheelStep];
}

/* ---------- words for the hints ---------- */

const BUTTON_NAMES = {left: 'левая кнопка', middle: 'средняя кнопка', right: 'правая кнопка'};
const MODIFIER_NAMES = {shift: 'Shift', ctrl: 'Ctrl', alt: 'Alt'};

/** «Shift + средняя кнопка»; empty when nothing performs the action. */
function mouseChoiceName(choice) {
  if (!choice) return '';
  const name = tr(BUTTON_NAMES[choice.button]);
  return choice.modifier ? `${MODIFIER_NAMES[choice.modifier]} + ${name}` : name;
}
const mouseName = (context, action) => mouseChoiceName(mouseChoices(context, action)[0]);
const reverseName = () => MODIFIER_NAMES[mouseOptions.reverse];

/** «средняя кнопка — сдвинуть, колёсико — масштаб», in the language of the page. */
function cameraHint(context) {
  const words = {pan: 'сдвинуть', orbit: 'вращать'};
  const moves = MOUSE_ACTIONS[context]
    .map((action) => [mouseName(context, action), tr(words[action])])
    .filter(([name]) => name)
    .map(([name, word]) => `${name} — ${word}`);
  return [...moves, `${tr('колёсико')} — ${tr('масштаб')}`].join(', ');
}

/* ---------- a brush turned round while the key is down ---------- */

const REVERSE_KEYS = {alt: 'Alt', ctrl: 'Control', shift: 'Shift'};

/** The direction of a stroke follows the key: it turns back when the key goes up. */
function followReverse(e) {
  if (stroke) stroke.sign = strokeSign(isReversed(e));
}

/** The browser would take Alt for its own menu and the focus with it. */
function keepAlt(e) {
  if (e.key !== 'Alt' || isTextField(e.target)) return;
  const isCycling = isHome() && armedTool() === 'select'; // the wheel with Alt
  if (stroke || isCycling || BRUSH_TOOLS.includes(armedTool())) e.preventDefault();
}
for (const type of ['keydown', 'keyup'])
  window.addEventListener(
    type,
    (e) => {
      keepAlt(e);
      if (e.key === REVERSE_KEYS[mouseOptions.reverse] || e.key === 'Control') followReverse(e);
    },
    true,
  );

/* ---------- losing the window or the pointer ---------- */

/** Ends whatever a press has begun: a stroke stays as one finished step, nothing else is done. */
function stopPress() {
  dropMarquee();
  if (objectDrag) endObjectDrag();
  orbit.press = null;
  orbit.isFraming = orbit.isSpent = false;
  menuPress = null;
  heldPress = null; // its release may never come
  if (stroke?.is3D) end3DStroke();
  else if (stroke || panning || poiDrag || regionDrag) {
    regionDrag = null; // a square that was not let go opens no dialog
    endPointer();
  }
  orbit.ptrs.clear();
}

/** Another window has the keys now, or the one that had them closes: nothing that was held is let go here. */
function loseWindow() {
  stopPress();
  spaceDown = false;
  isSpaceHeld = false;
  holdSnapping(false);
  WALK.keys.clear();
  WALKING.drag = null;
  stopWipe();
  holdPast(false);
}
window.addEventListener('blur', ({target}) => target === window && loseWindow());
