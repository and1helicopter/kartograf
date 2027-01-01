/* ================= Changes of objects that the active view does not show ================= */
// A selection outlives the hiding of its layer, so an action may reach objects that nobody sees. The first attempt then
// changes nothing: it uncovers what it can, says how many there are, and offers the action once more. What the filter of
// the list leaves out is another matter: such objects are seen on the map.
//
// Some layers do not exist in the 3D view, so their objects stay unseen after that and only the answer protects them. An
// answer is good for the very action that was asked about, and only while its note is open.

/**
 * @typedef {object} UnseenAction
 * @property {string} action 'delete', 'type', 'field' or another change of objects
 * @property {string} [value] the new value, or the field that is written in
 * @property {string} [label] of the button in the note; without it the person does the same again
 * @property {() => void} [run]
 * @property {string} [numbers] what else follows from the action, told first
 * @property {boolean} [isAlwaysAsked] the person has not seen these numbers yet: it is asked about seen objects as well
 */
/**
 * @typedef {object} AskedChange
 * @property {string} what the action with its value
 * @property {object} context what it was asked about; when any of it is another one, the answer is worth nothing
 * @property {?Step} step the newest step then
 * @property {number} at when it was asked, ms
 */
/** @type {?AskedChange} the question whose note is open */
let askedChange = null;
/** @type {?AskedChange} the one that the button of its note has just answered; for the length of that action */
let grantedChange = null;
/** @type {?AskedChange} the field that has been confirmed: typing goes on there without more questions */
let confirmedField = null;

function unseenRefs(refs) {
  const isShown = recordSight(layerView());
  return refs.filter(({list, record}) => !isShown(list, record));
}

/** What an answer depends on. @param {Ref[]} refs */
function contextOf(refs) {
  const isShown = recordSight(layerView());
  const recordsOf = (part) => part.map(({record}) => record);
  return {
    refs,
    place: [active, space, tool],
    records: recordsOf(refs),
    selected: recordsOf(selectedRefs()),
    locked: recordsOf(splitLocked(refs).locked),
    shown: recordsOf(refs.filter(({list, record}) => isShown(list, record))),
  };
}
const isSameContext = (one, other) =>
  ['place', 'records', 'selected', 'locked', 'shown'].every(
    (key) =>
      one[key].length === other[key].length && one[key].every((it, k) => it === other[key][k]),
  );
const isContextNow = ({context}) => isSameContext(context, contextOf(context.refs));
const isStillAsked = (asked) => asked.step === newestStep() && isContextNow(asked);
const actionKey = ({action, value = ''}) => `${action}:${value}`;

/** Whether the person has been asked about exactly this. @param {Ref[]} refs @param {UnseenAction} action */
const isAskedAbout = (asked, refs, action) =>
  !!asked &&
  asked.what === actionKey(action) &&
  asked.step === newestStep() &&
  isSameContext(asked.context, contextOf(refs));

/** Called when the selection, the view, the tool or the layers may be other ones. */
function dropStaleChange() {
  if (confirmedField && !isContextNow(confirmedField)) confirmedField = null;
  if (askedChange && !isStillAsked(askedChange)) hideBlock(); // the note takes its question along
}

/** Whether something of an object is within the picture of the active view. @param {Ref} ref */
function isInFrame({list, record}) {
  const isScene = layerView() === 'scene';
  if (isScene && (!T3 || !built)) return false;
  const {left, top, right, bottom} = (
    isScene ? T3.renderer.domElement : cv
  ).getBoundingClientRect();
  const places = recordOutline(list, record)
    .map(([x, y]) => {
      if (isScene) return screenPoint3D(x, y);
      const [sx, sy] = toScreen(x, y);
      return [left + sx, top + sy];
    })
    .filter(Boolean);
  if (!places.length) return false;
  const [xs, ys] = [0, 1].map((k) => places.map((place) => place[k]));
  return arrayMin(xs) < right && arrayMax(xs) > left && arrayMin(ys) < bottom && arrayMax(ys) > top;
}

/**
 * What the note says after the layers have been uncovered. It claims only what is known: a layer that is shown says
 * nothing about where the camera looks.
 * @param {Ref[]} refs @param {Ref[]} unseen @param {Ref[]} single those of them that were hidden apart from their layer
 */
function unseenText(refs, unseen, single) {
  const viewId = layerView();
  const without = unseenRefs(unseen);
  const uncovered = unseen.filter((ref) => !without.includes(ref));
  const countOf = (part) => {
    const names = [...new Set(part.map(layerOfRef))].map(
      (id) => `«${layerName(layerById(id), viewId)}»`,
    );
    return `${part.length} из ${refs.length}, ${names.join(', ')}`;
  };
  const outside = uncovered.filter((ref) => !isInFrame(ref)).length;
  const areSeveral = new Set(uncovered.map(layerOfRef)).size > 1;
  let told = areSeveral ? 'Слои временно включены' : 'Слой временно включён';
  if (uncovered.some((ref) => single.includes(ref))) told = 'Они временно показаны';
  return [
    uncovered.length && `Было скрыто: ${countOf(uncovered)}. ${told}`,
    outside && `Вне кадра: ${outside}`,
    without.length && `В этом виде не показывается: ${countOf(without)}`,
    'Ничего не изменено',
  ]
    .filter(Boolean)
    .join('. ');
}

/**
 * Asked before a step of undo is made.
 * @param {Ref[]} refs what the change would reach
 * @param {UnseenAction} action
 * @returns {boolean} whether it may go on now
 */
function mayChangeUnseen(refs, action) {
  const unseen = unseenRefs(refs);
  if (!unseen.length && !action.isAlwaysAsked) return true;
  if ([askedChange, grantedChange].some((asked) => isAskedAbout(asked, refs, action))) return true;
  const viewId = layerView();
  const single = unseen.filter((ref) => isLayerShown(layerOfRef(ref), viewId));
  revealRecords(unseen);
  const text =
    [action.numbers, unseenText(refs, unseen, single)].filter(Boolean).join('. ') +
    (action.run ? '' : '. Повторите действие');
  const asked = {
    what: actionKey(action),
    context: contextOf(refs),
    step: newestStep(),
    at: performance.now(),
  };
  showBlock(null, {
    reason: text,
    ...(action.run && {fixLabel: action.label, fix: () => runAnswered(asked, action.run)}),
    onEnd() {
      if (askedChange === asked) askedChange = null;
    },
  });
  askedChange = asked;
  askedKey = heldKey;
  hasPressAsked = true;
  return false;
}

/** The button of a note. The note is gone already, and its question with it. */
function runAnswered(asked, run) {
  if (!isStillAsked(asked)) {
    toast('Карта или выделение уже другие, поэтому ничего не изменено');
    return;
  }
  grantedChange = asked;
  try {
    run();
  } finally {
    grantedChange = null;
  }
}

/* ---------- a held key and a double click are one wish ---------- */

const DOUBLE_CLICK_MS = 500;
/** The key itself, not its letter: Shift may be let go while the key is still down. */
const physicalKey = ({code, key}) => code || key;
let heldKey = '';
let askedKey = ''; // it has only brought up the question; its repeats do nothing until it is released
window.addEventListener(
  'keydown',
  (e) => {
    heldKey = physicalKey(e);
    if (!e.repeat && askedKey === heldKey) askedKey = '';
  },
  true,
);
window.addEventListener(
  'keyup',
  (e) => {
    const released = physicalKey(e);
    if (heldKey === released) heldKey = '';
    if (askedKey === released) askedKey = '';
  },
  true,
);

// The browser counts the clicks of a double one, so a press that begins anew is always a decision of its own.
let hasPressAsked = false; // one of the clicks that are being counted has brought up a question
let isAskedPress = false; // the press that is going on now follows such a click
function countPress({detail}) {
  if (detail < 2) hasPressAsked = false;
  isAskedPress = hasPressAsked;
}
const endPress = () => setTimeout(() => (isAskedPress = false)); // after the events that the release itself makes
window.addEventListener('mousedown', countPress, true);
window.addEventListener('click', countPress, true);
window.addEventListener('mouseup', endPress, true);
window.addEventListener('click', endPress, true);

/** Whether an event only goes on with a press that has done its work. */
function isSamePress(e) {
  const {type, key, repeat, target} = e;
  if (type === 'keydown') {
    const isButton = !!target.closest('button');
    return repeat && (askedKey === physicalKey(e) || (isButton && key === 'Enter'));
  }
  return isAskedPress && !target.closest('select'); // a choice from an open list is a decision
}
/** The second click of a double one, also when the first one has asked nothing: such a button deletes. */
const isDoubleClick = ({type, detail, target}) =>
  type === 'click' && detail > 1 && !!target.closest('button');

/* ---------- the settings of the selected thing ---------- */

const ASKING_CONTROLS =
  '#dropSelected, #sharedType, #poiDel, #townDrop, #cardArrange input, #cardArrange button'; // their actions ask by themselves
const HARMLESS_KEYS = ['Tab', 'Escape', 'F6', 'Shift', 'Control', 'Alt', 'Meta'];
let isJustAsked = false; // the other events of the same attempt are not a new one

function refuseEvent(e) {
  e.preventDefault();
  e.stopPropagation();
}

/** The same field once more, while its question is open, confirms it. @returns {boolean} whether it may be written in */
function isFieldConfirmed(refs, action, {type}) {
  const what = actionKey(action);
  if (confirmedField?.what === what && isSameContext(confirmedField.context, contextOf(refs)))
    return true;
  if (!isAskedAbout(askedChange, refs, action)) return false;
  const isPointer = ['pointerdown', 'click'].includes(type);
  if (isPointer && performance.now() - askedChange.at < DOUBLE_CLICK_MS) return false;
  confirmedField = askedChange;
  hideBlock();
  return true;
}

/** Leaving the field ends its confirmation; another window in front does not. */
$('selectionPane').addEventListener('focusout', ({target}) => {
  if (document.activeElement !== target) confirmedField = null;
});

/** The first touch of a setting of a hidden object only shows the object. @param {Event} e of a control in «Свойства» */
function guardUnseen(e) {
  const {target, type, key} = e;
  if (!isHome() || !target.closest('#selectionPane') || !isEditingControl(target)) return;
  if (target.closest(ASKING_CONTROLS)) {
    if (isSamePress(e) || isDoubleClick(e)) refuseEvent(e);
    return;
  }
  if (type === 'keydown' && (e.ctrlKey || e.metaKey || HARMLESS_KEYS.includes(key))) return;
  const isInput = ['input', 'change'].includes(type);
  if (isJustAsked || isSamePress(e)) {
    refuseEvent(e);
    if (isInput && !isJustAsked) restoreSelectionFields();
    return;
  }
  const refs = target.id === 'cardName' ? renameTargets() : selectedRefs();
  const control = target.closest(FOCUSABLE_FIELD);
  const action = {action: 'field', value: control.id || control.name || control.className};
  if (!unseenRefs(refs).length || isFieldConfirmed(refs, action, e)) return;
  refuseEvent(e);
  if (type === 'pointerdown') return; // the click that follows is the attempt
  mayChangeUnseen(refs, action);
  isJustAsked = true;
  setTimeout(() => (isJustAsked = false));
  if (isInput) restoreSelectionFields();
}

/** Puts what the objects have back into the fields. */
function restoreSelectionFields() {
  $('cardName').value = nameOf(selection());
  renderToolBody();
}
