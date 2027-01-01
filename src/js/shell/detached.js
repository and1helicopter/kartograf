/* ================= Detached view: one of the two views in a browser window of its own ================= */
// The pane itself moves there with its canvas and its listeners, so it is the same view and not a copy. Keys pressed in
// that window reach the same commands; Tab, F6 and the keys of the browser stay with it.
let awayView = ''; // 'map' or 'scene' while it stands in the other window
let awayWindow = null;
let awayFollower = null; // copies the theme and the language of the page
let isAwayUsed = false; // the last press or key came from the other window
for (const type of ['pointerdown', 'keydown'])
  window.addEventListener(type, (e) => e.isTrusted && (isAwayUsed = false), true);

/** Notes stand in the window that is being used, over the view there. */
function placeNotes() {
  const isAway = isAwayUsed && !!awayWindow;
  moveTo(isAway ? PANE_BOXES[awayView] : $('stage'), $('blocked'));
  moveTo(isAway ? PANE_BOXES[awayView].parentElement : document.body, $('toast'));
}

/** A dialog stands in the main window: asked for from the other one, it must not wait unseen behind it. */
function bringPageForward() {
  if (isAwayUsed && awayWindow) window.focus();
}

/** @returns {?Window} null when the browser refuses */
function openAwayWindow() {
  try {
    const page = window.open('', '_blank', 'popup,width=960,height=680');
    if (!page?.document) return null;
    page.document.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body>');
    page.document.close();
    return page;
  } catch {
    return null; // a sandboxed page may not open windows
  }
}

function copyAttributes(from, to) {
  for (const {name} of [...to.attributes]) if (!from.hasAttribute(name)) to.removeAttribute(name);
  for (const {name, value} of from.attributes)
    if (to.getAttribute(name) !== value) to.setAttribute(name, value);
}

/** The window looks like the page: the same styles, theme, sizes and language. */
function dressAwayWindow() {
  const page = awayWindow.document;
  for (const style of document.querySelectorAll('style, link[rel="stylesheet"]'))
    page.head.append(page.importNode(style, true));
  const root = page.createElement('div');
  page.body.append(root);
  const follow = () => {
    copyAttributes(document.documentElement, page.documentElement);
    copyAttributes(document.body, page.body);
    copyAttributes(studio, root);
    root.classList.add('awayroot');
  };
  follow();
  awayFollower = new MutationObserver(follow);
  for (const part of [document.documentElement, document.body, studio])
    awayFollower.observe(part, {attributes: true});
  return root;
}

const LOCAL_KEYS = ['Tab', 'F5', 'F6', 'F11', 'F12'];

/** Hands a key over to the page, as if the map there had it. */
function passKey(e) {
  if (openPopover || LOCAL_KEYS.includes(e.key) || isTextField(e.target)) return;
  if ([' ', 'Enter'].includes(e.key) && e.target.matches('button, [tabindex="0"]')) return;
  const {key, code, location, repeat, ctrlKey, shiftKey, altKey, metaKey} = e;
  const modifiers = {ctrlKey, shiftKey, altKey, metaKey};
  modifiers.modifierAltGraph = e.getModifierState('AltGraph'); // it types a letter and is not Alt
  const init = {key, code, location, repeat, ...modifiers};
  const copy = new KeyboardEvent(e.type, {...init, bubbles: true, cancelable: true});
  if (!document.body.dispatchEvent(copy)) e.preventDefault();
}

function listenAwayWindow() {
  awayWindow.addEventListener('pointerdown', () => (isAwayUsed = true), true);
  awayWindow.addEventListener('pointerdown', hideCandidateTag, true);
  awayWindow.addEventListener('keydown', () => (isAwayUsed = true), true);
  awayWindow.addEventListener('keydown', passKey);
  awayWindow.addEventListener('keyup', passKey);
  awayWindow.addEventListener('blur', loseWindow);
  awayWindow.addEventListener('resize', fitPanes);
  awayWindow.addEventListener('pagehide', () => returnView());
  // a pressed button would keep Space and Enter for itself
  awayWindow.addEventListener('click', ({detail, target}) => {
    if (detail && !openPopover && target.closest('button')) focusMap();
  });
  bindPopoverWindow(awayWindow);
}

function detachView(id) {
  if (!needPair() || awayView === id) return;
  returnView();
  const page = openAwayWindow();
  if (!page) {
    floatView(id);
    toast('Браузер не дал открыть второе окно. Вид показан плавающим поверх другого.');
    return;
  }
  awayView = id;
  awayWindow = page;
  viewWindows.push(page);
  const root = dressAwayWindow();
  const box = PANE_BOXES[id];
  box.classList.remove('panefloat');
  box.removeAttribute('style');
  root.append(box);
  i18nObserve(page.document.documentElement);
  listenAwayWindow();
  moveSurface(id);
  syncRibbon();
  syncPanes();
}

/** The view comes back with its camera, tool and unfinished line: by its button, or when the window closes. */
function returnView() {
  if (!awayView) return;
  const id = awayView;
  const page = awayWindow;
  closePopover();
  isAwayUsed = false;
  placeNotes(); // the window takes away what is left in it
  awayFollower.disconnect();
  awayView = '';
  awayWindow = null;
  if (id === 'map') $('paneDivider').before(PANE_BOXES.map);
  else $('panes').append(PANE_BOXES.scene);
  viewWindows.splice(viewWindows.indexOf(page), 1);
  moveSurface(id);
  page.close();
  syncRibbon();
  syncPanes();
}
window.addEventListener('pagehide', () => awayWindow?.close());

/** Another window may be on a screen with another pixel ratio. */
function moveSurface(id) {
  loseWindow();
  if (id === 'map') needsDraw = true;
  else if (T3) {
    startBudget3D(T3.renderer);
    need3D = true;
  }
}

function syncAwayWindow() {
  if (!awayWindow) return;
  const title = `${meta.name} — ${tr(VIEW_NAMES[awayView])}`;
  if (awayWindow.document.title !== title) awayWindow.document.title = title;
}
