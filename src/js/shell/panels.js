/* ================= Panels: where they stand, and what «Свойства» and «Структура» show ================= */
const PANEL_NAMES = {
  props: 'Свойства',
  structure: 'Структура',
  areas: 'Области',
  aids: 'Сетка и привязки',
  looks: 'Анализ и наложения',
  compare: 'Сравнение',
  history: 'История и версии',
  generation: 'Генерация',
  nodes: 'Узлы рецепта',
  appearance: 'Оформление',
  resources: 'Библиотека ресурсов',
};
/** Of several panels on one side. */
const SIDE_ORDER = [
  ...['structure', 'areas', 'props', 'aids', 'looks', 'compare', 'history', 'generation', 'nodes'],
  ...['appearance', 'resources'],
];
const HEAD_HEIGHT = 34; // of a panel: at least this much stays in the stage
const DOCK_REACH = 24; // px from the edge of the stage where a dragged panel docks
const PANEL_MARGIN = 12;
let peekPanel = ''; // the auto-hidden panel that is out over the map now
let structurePane = 'mapOpts';

const panelBox = (id) => $(id);
const SIDE_BOXES = {left: $('sideLeft'), right: $('sideRight'), between: $('sideBetween')};

/** Whether «Свойства» have room between the two views, with enough left for both of them. */
function hasRoomBetween() {
  if (shownArrangement() !== 'columns' || window.innerWidth < FIT_WIDTH.panels) return false;
  return $('panes').offsetWidth - frameLayout.panels.props.width >= COLUMN_MIN * 2;
}

/** The panels as this window and the open views can show them; without room between the views a panel goes right. */
function fittedPanels() {
  const {panels} = fitLayout(frameLayout, window.innerWidth);
  for (const panel of Object.values(panels))
    if (panel.place === 'between' && (panel.isTab || !hasRoomBetween())) panel.place = 'right';
  return panels;
}
const sideOf = (id) => fittedPanels()[id].place;
/** Panels share only the left and the right side. */
const sideModeOf = (side) => frameLayout.sides[side] || {mode: 'stack', active: 'props'};
/** The bars of the views stay free under a floating panel or strip. */
const barsHeight = () => (isPairShown() ? PANE_BARS.map.offsetHeight || 28 : 0);

function setPanel(id, changes) {
  Object.assign(frameLayout.panels[id], changes);
  saveLayout();
  syncPanels();
}

/* ---------- what is inside «Свойства» and «Структура» ---------- */

/** @returns {'tool'|'selection'|''} the tab to show; empty when there is nothing to set */
function shownPropsTab() {
  const hasSelection = !!subjectOf(selection());
  if (hasSelection && (propsTab === 'selection' || !hasToolSettings())) return 'selection';
  return hasToolSettings() ? 'tool' : '';
}

const FRAME_HINTS = {
  rect: 'Слева направо — только целиком внутри, справа налево — всё, чего она коснётся',
  lasso: 'Обведите объекты одним движением',
};
function syncFrameRow() {
  setAttribute($('frameToggle'), 'aria-pressed', String(isRectOn()));
  setAttribute($('lassoToggle'), 'aria-pressed', String(isLassoOn()));
  setText($('frameHint'), FRAME_HINTS[isLassoOn() ? 'lasso' : 'rect']);
  setHidden($('lassoTouching'), !isLassoOn());
  if (!$('frameRow').hidden) syncReach();
}

/** «Рамка» and «Лассо» have options of their own, with or without a selection. */
const hasFrameOptions = () => isFraming && isHome() && armedTool() === 'select';

function syncPropsContent() {
  const chosen = selection();
  const hasSelection = !!subjectOf(chosen);
  const shown = shownPropsTab();
  setHidden($('propsTabs'), !(hasSelection && hasToolSettings()));
  setHidden($('toolPane'), shown !== 'tool');
  setHidden($('selectionPane'), shown !== 'selection');
  setHidden($('propsEmpty'), !!shown || hasFrameOptions());
  setHidden($('toolHelp'), shown === 'selection');
  setHidden($('frameRow'), !isHome() || armedTool() !== 'select');
  syncFrameRow();
  setAttribute($('toolTab'), 'aria-selected', String(shown === 'tool'));
  setAttribute($('selectionTab'), 'aria-selected', String(shown === 'selection'));
  setText($('toolTitle'), shown === 'selection' ? selectionTitleText(chosen) : toolTitleText());
}

/** The lists of layers and objects may stand in the panel together. */
const isPaneOpen = (pane) =>
  structurePane === pane ||
  (layerListLook.isTogether && !isAlonePane(pane) && !isAlonePane(structurePane));
/** «Области» and «Рельеф» have the panel for themselves. */
const isAlonePane = (pane) => pane === 'places' || pane === 'terrainPane';

/** Whether both lists are open now: «Области» stand alone in the panel, whatever the option says. */
const areListsTogether = () => isPaneOpen('mapOpts') && isPaneOpen('objects');

function syncStructureContent() {
  setAttribute($('togetherBtn'), 'aria-pressed', String(areListsTogether()));
  for (const [tab, pane] of [
    ['layersTab', 'mapOpts'],
    ['objectsTab', 'objects'],
    ['areasTab', 'places'],
    ['terrainTab', 'terrainPane'],
  ]) {
    setHidden($(pane), !isPaneOpen(pane));
    setAttribute($(tab), 'aria-selected', String(isPaneOpen(pane)));
  }
}

/** Tabs of one panel: the arrows go between them. */
function bindTabs(list, choose) {
  const tabs = [...list.children];
  for (const tab of tabs) tab.onclick = () => choose(tab);
  list.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const next = tabs[(tabs.indexOf(document.activeElement) + 1) % tabs.length];
    next.click();
    next.focus();
  });
}
bindTabs($('propsTabs'), (tab) => {
  propsTab = tab === $('toolTab') ? 'tool' : 'selection';
  syncPanels();
});
bindTabs($('structureTabs'), (tab) => {
  structurePane = tab.getAttribute('aria-controls');
  syncRibbon();
});

/* ---------- where the panels stand ---------- */

/** A floating «Свойства» with nothing to show is out of the way; a docked one stays, so the map does not jump. */
function isPanelShown(id, fitted = fittedPanels()) {
  const {isOpen, isTab, place} = fitted[id];
  if (!isOpen) return false;
  if (isTab) return peekPanel === id;
  return id !== 'props' || place !== 'float' || !!shownPropsTab() || hasFrameOptions();
}

const dockedOn = (side, fitted) =>
  SIDE_ORDER.filter((id) => fitted[id].isOpen && !fitted[id].isTab && fitted[id].place === side);

/** The panel in front on a side where they lie on top of each other as tabs; empty where each has its own place. */
function frontOfSide(side, fitted) {
  const ids = dockedOn(side, fitted);
  const {mode, active: chosen} = sideModeOf(side);
  if (mode !== 'tabs' || ids.length < 2) return '';
  return ids.includes(chosen) ? chosen : ids[0];
}

/** Whether the content of a panel is really seen: not folded, not behind another tab. A sliding panel is never folded. */
function isPanelInSight(id) {
  const fitted = fittedPanels();
  if (!isPanelShown(id, fitted)) return false;
  const {isTab, place} = fitted[id];
  if (isTab) return true;
  const front = frontOfSide(place, fitted);
  return !frameLayout.panels[id].isFolded && (!front || front === id);
}

function moveTo(parent, element) {
  if (element.parentElement !== parent) parent.append(element);
}

/** Keeps a floating panel inside the stage: the place is limited for the window and not saved. */
function placeFloating(id) {
  const {x, y, width} = frameLayout.panels[id];
  const stage = $('stage').getBoundingClientRect();
  const free = barsHeight();
  const left = clamp(x ?? stage.width - width - PANEL_MARGIN, 0, Math.max(0, stage.width - width));
  const top = clamp(y ?? free + PANEL_MARGIN, free, Math.max(free, stage.height - HEAD_HEIGHT));
  const {style} = panelBox(id);
  style.left = `${left}px`;
  style.top = `${top}px`;
  style.maxHeight = `${Math.max(HEAD_HEIGHT, stage.height - top - PANEL_MARGIN / 2)}px`;
}

function placePanel(id, fitted) {
  const box = panelBox(id);
  const {place, isTab} = fitted[id];
  const {width, isFolded} = frameLayout.panels[id];
  const isFloating = place === 'float';
  if (isFloating || isTab) moveTo($('stage'), box);
  box.dataset.place = place;
  box.classList.toggle('floatingpanel', isFloating);
  box.classList.toggle('peek', isTab);
  box.classList.toggle('folded', isFolded && !isTab);
  box.style.width = `${width}px`;
  const fold = box.querySelector('[data-panel-fold]');
  setHidden(fold, isTab);
  setAttribute(fold, 'aria-expanded', String(!isFolded));
  setAttribute(fold, 'title', tr(isFolded ? 'Развернуть' : 'Свернуть'));
  if (isFloating) placeFloating(id);
  else Object.assign(box.style, {left: '', top: '', maxHeight: ''});
}

/** The row of tabs of a side whose panels lie on top of each other. */
function fillSideTabs(side, ids) {
  const row = document.createElement('div');
  row.className = 'paneltabs sidetabs';
  row.setAttribute('role', 'tablist');
  for (const id of ids) {
    const tab = document.createElement('button');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', id);
    tab.dataset.sideTab = id;
    tab.textContent = PANEL_NAMES[id];
    row.append(tab);
  }
  bindTabs(row, (tab) => {
    frameLayout.sides[side].active = tab.dataset.sideTab;
    saveLayout();
    syncPanels();
  });
  return row;
}

function syncSide(side, fitted) {
  const box = SIDE_BOXES[side];
  const ids = dockedOn(side, fitted);
  const {mode} = sideModeOf(side);
  if (side === 'between') setHidden(box, !ids.length);
  const shown = frontOfSide(side, fitted);
  const hasTabs = !!shown;
  box.dataset.mode = ids.length > 1 ? mode : 'stack';
  let tabs = box.querySelector('.sidetabs');
  const shownTabs = tabs && [...tabs.children].map((tab) => tab.dataset.sideTab);
  if (tabs && (!hasTabs || String(shownTabs) !== String(ids))) {
    tabs.remove();
    tabs = null;
  }
  if (hasTabs && !tabs) {
    tabs = fillSideTabs(side, ids);
    box.prepend(tabs);
  }
  if (hasTabs)
    for (const tab of tabs.children)
      setAttribute(tab, 'aria-selected', String(tab.dataset.sideTab === shown));
  for (const id of ids) {
    moveTo(box, panelBox(id));
    setHidden(panelBox(id), hasTabs && id !== shown);
  }
  const standing = [...box.querySelectorAll('.panel')].map(({id}) => id);
  if (String(standing) !== String(ids)) box.append(...ids.map(panelBox));
}

/** An auto-hidden panel leaves a tab at its edge: hovering or focusing it brings the panel out. */
function syncEdgeTabs(fitted) {
  for (const side of ['left', 'right']) {
    const box = $(side === 'left' ? 'tabsLeft' : 'tabsRight');
    const ids = SIDE_ORDER.filter(
      (id) => fitted[id].isOpen && fitted[id].isTab && fitted[id].place === side,
    );
    setHidden(box, !ids.length);
    if (box.dataset.shown !== String(ids)) {
      box.dataset.shown = String(ids);
      box.replaceChildren(...ids.map(edgeTab));
    }
    for (const tab of box.children)
      setAttribute(tab, 'aria-expanded', String(tab.dataset.edgeTab === peekPanel));
  }
}

function edgeTab(id) {
  const tab = document.createElement('button');
  tab.className = 'edgetab';
  tab.dataset.edgeTab = id;
  tab.textContent = PANEL_NAMES[id];
  tab.setAttribute('aria-controls', id);
  tab.onpointerenter = () => showPeek(id);
  tab.onfocus = () => showPeek(id);
  tab.onclick = () => showPeek(id);
  tab.onpointerleave = leavePeek;
  return tab;
}

/**
 * A panel that is moved to another part of the page would lose the focus and the scroll of its lists.
 * @param {() => void} move
 */
function keepingPlace(move) {
  const at = document.activeElement;
  const note = focusNotes.get(at);
  const scrolled = [...document.querySelectorAll('.panelbody, #mapOpts, .treelist, .steplist')]
    .filter(({scrollTop}) => scrollTop)
    .map((box) => [box, box.scrollTop]);
  move();
  for (const [box, top] of scrolled) if (box.scrollTop !== top) box.scrollTop = top;
  if (document.activeElement === at || !at.isConnected || !at.offsetParent) return;
  at.focus({preventScroll: true});
  if (note) focusNotes.set(at, note);
}

/** The trees and the bar over the view that tell where the person is. */
function followAreas() {
  renderAreas();
  syncCrumbs();
}

const NOTES_ROOM = 160; // px: in less than this the buttons of the path would not fit
const KEYS_ROOM = 234; // px: a key of the colours with its margins
/**
 * An auto-hidden panel lies over the edge of a view. While it is out, the path and the notes of the view stand between it
 * and a floating panel, the keys of the colours and the names of the compared maps too; the map does not move.
 */
function placeNotesBesidePeek(fitted) {
  const shown = PANEL_IDS.filter((id) => fitted[id].isTab || fitted[id].place === 'float')
    .map((id) => panelBox(id))
    .filter((box) => peekPanel && !box.hidden)
    .map((box) => box.getBoundingClientRect());
  for (const notes of Object.values(LAYER_NOTES)) {
    const pane = notes.parentElement.getBoundingClientRect();
    let [from, to] = [pane.left, pane.right];
    for (const {left, right, top} of shown) {
      const isBeside = right <= from || left >= to || top > pane.top + HEAD_HEIGHT * 2;
      if (isBeside || notes.ownerDocument !== document) continue;
      if (left + right < pane.left + pane.right) from = right;
      else to = left;
    }
    const hasRoom = to - from >= NOTES_ROOM;
    notes.classList.toggle('besidepanel', hasRoom && (from > pane.left || to < pane.right));
    notes.style.left = hasRoom && from > pane.left ? `${from - pane.left + PANEL_MARGIN}px` : '';
    notes.style.right = hasRoom && to < pane.right ? `${pane.right - to + PANEL_MARGIN}px` : '';
    const {parentElement: body} = notes;
    body.style.setProperty('--peek-left', `${from - pane.left}px`);
    body.style.setProperty('--peek-right', `${pane.right - to}px`);
    const isKeyBeside = from > pane.left && to - from >= KEYS_ROOM;
    body.querySelector('.lookkeys').style.left = isKeyBeside
      ? `${from - pane.left + PANEL_MARGIN}px`
      : '';
  }
}

/** Brings the panels in line with the layout, the window and what there is to show. */
function syncPanels() {
  if (!active) return; // the page is still starting
  syncPropsContent();
  syncStructureContent();
  const fitted = fittedPanels();
  if (peekPanel && !(fitted[peekPanel].isOpen && fitted[peekPanel].isTab)) peekPanel = '';
  keepingPlace(() => {
    for (const id of PANEL_IDS) {
      placePanel(id, fitted);
      setHidden(panelBox(id), !isPanelShown(id, fitted));
    }
    syncSide('left', fitted);
    syncSide('right', fitted);
    syncSide('between', fitted);
  });
  syncEdgeTabs(fitted);
  renderTree();
  followAreas();
  followLayerTab();
  renderTerrain();
  syncLooksPanel();
  syncCompare();
  renderHistorySoon();
  renderGeneration();
  syncWorldLegend();
  needsDraw = true; // proposals are drawn while their panel is open
  placeNotesBesidePeek(fitted);
  setAttribute($('propsBtn'), 'aria-pressed', String(isPanelShown('props', fitted)));
}

/* ---------- an auto-hidden panel comes out and goes back ---------- */

const PEEK_DELAY = 250;
let peekTimer = 0;

function showPeek(id) {
  clearTimeout(peekTimer);
  if (peekPanel === id) return;
  peekPanel = id;
  syncPanels();
}

function hidePeek() {
  clearTimeout(peekTimer);
  if (!peekPanel) return;
  peekPanel = '';
  syncPanels();
}

function isPeekHeld() {
  const box = panelBox(peekPanel);
  if (box.matches(':hover') || document.querySelector('.edgetab:hover')) return true;
  if (document.querySelector('.stagenotes > :hover')) return true; // the path beside it would move under the pointer
  if (openPopover && box.contains(openPopover.button)) return true;
  const at = document.activeElement;
  // a click leaves the focus on a control; the keyboard, typing and a focus that was given back hold the panel
  const isHeld = isTextField(at) || focusNotes.get(at) !== 'click';
  return isHeld && (box.contains(at) || at.dataset.edgeTab === peekPanel);
}

function leavePeek() {
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => {
    if (!peekPanel) return;
    if (isPeekHeld()) return leavePeek();
    hidePeek();
  }, PEEK_DELAY);
}

/* ---------- opening and closing ---------- */

function openPanel(id) {
  frameLayout.panels[id].isOpen = true;
  const {place, isAuto} = frameLayout.panels[id];
  if (frameLayout.sides[place]) frameLayout.sides[place].active = id;
  // a sliding panel comes out unfolded anyway: how it stands at the side stays as the person has left it
  if (fittedPanels()[id].isTab || isAuto) showPeek(id);
  else frameLayout.panels[id].isFolded = false;
  saveLayout();
  syncRibbon();
}
const openProps = () => openPanel('props');

function closePanel(id) {
  const from = document.activeElement;
  if (peekPanel === id) peekPanel = '';
  setPanel(id, {isOpen: false});
  syncRibbon();
  if (id === 'props') passFocus($('propsBtn'), from);
  else if (id === 'areas' && isStructureShown('places')) passFocus(areaSurfaceOf('tab').list, from);
  else focusMap();
}

/** @param {'mapOpts'|'objects'|'places'|'terrainPane'} pane */
function openStructure(pane) {
  structurePane = pane;
  openPanel('structure');
  if (peekPanel === 'structure')
    $('structureTabs').querySelector(`[aria-controls="${pane}"]`).focus();
}
const isStructureShown = (pane) => isPanelShown('structure') && isPaneOpen(pane);

$('frameToggle').onclick = () => runCommand('marquee');
$('lassoToggle').onclick = () => runCommand('lasso');
$('propsBtn').onclick = () => {
  if (isPanelShown('props')) closePanel('props');
  else if (!frameLayout.panels.props.isOpen || shownPropsTab() || hasFrameOptions()) openProps();
  else toast($('propsEmpty').textContent);
};

/* ---------- the title: menu, folding, moving ---------- */

function placeItems(id) {
  const {place} = frameLayout.panels[id];
  const places = [
    ['float', 'Плавающая'],
    ['left', 'Слева'],
    ['right', 'Справа'],
  ];
  if (id === 'props') places.push(['between', 'Между видами']);
  return places.map(([target, label]) => ({
    label,
    isChecked: place === target,
    blocked:
      target === 'between' && !hasRoomBetween()
        ? 'Нужны два вида колонками и место между ними'
        : '',
    run: () => setPanel(id, {place: target, isAuto: false}),
  }));
}

function sideItems(id) {
  const side = sideOf(id);
  const isShared = PANEL_IDS.some(
    (other) => other !== id && frameLayout.panels[other].isOpen && sideOf(other) === side,
  );
  if (!frameLayout.sides[side] || !isShared) return [];
  const modes = [
    ['stack', 'Одна под другой'],
    ['row', 'Рядом друг с другом'],
    ['tabs', 'Вкладками'],
  ].map(([mode, label]) => ({
    label,
    isChecked: frameLayout.sides[side].mode === mode,
    run() {
      Object.assign(frameLayout.sides[side], {mode, active: id});
      setPanel(id, {});
    },
  }));
  return ['Панели на одной стороне', ...modes];
}

function panelItems(id) {
  const {place, isAuto, isFolded, width} = frameLayout.panels[id];
  const resize = (step) => () => resizePanel(id, width + step);
  const items = ['Место панели', ...placeItems(id), ...sideItems(id), ''];
  if (place !== 'float')
    items.push({
      label: 'Скрывать автоматически',
      isChecked: isAuto,
      isToggle: true,
      run: () => setPanel(id, {isAuto: !isAuto}),
    });
  return [
    ...items,
    {label: 'Шире', blocked: width >= widestPanel(id) ? 'Шире нельзя' : '', run: resize(40)},
    {label: 'Уже', blocked: width <= PANEL_WIDTH.min ? 'Уже нельзя' : '', run: resize(-40)},
    '',
    {
      label: isFolded ? 'Развернуть' : 'Свернуть',
      run: () => setPanel(id, {isFolded: !isFolded}),
    },
    {label: 'Закрыть панель', run: () => closePanel(id)},
  ];
}

/** Panels that share a column share its width. Without saving: an edge is dragged through many widths. */
function setPanelWidth(id, width) {
  const value = Math.round(clamp(width, PANEL_WIDTH.min, widestPanel(id)));
  const side = sideOf(id);
  const isColumn = side !== 'float' && sideModeOf(side).mode !== 'row';
  for (const other of PANEL_IDS)
    if (other === id || (isColumn && sideOf(other) === side))
      frameLayout.panels[other].width = Math.min(value, widestPanel(other));
  syncPanels();
}
function resizePanel(id, width) {
  setPanelWidth(id, width);
  saveLayout();
}

/** The edge between a panel and the map: dragged, or moved with the arrows. */
function bindSplitter(id) {
  const splitter = document.createElement('div');
  splitter.className = 'splitter';
  splitter.tabIndex = 0;
  splitter.setAttribute('role', 'separator');
  splitter.setAttribute('aria-orientation', 'vertical');
  splitter.setAttribute('aria-label', 'Ширина панели');
  panelBox(id).append(splitter);
  const direction = () => (sideOf(id) === 'right' ? -1 : 1);
  splitter.onkeydown = (e) => {
    const step = {ArrowLeft: -20, ArrowRight: 20}[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    resizePanel(id, frameLayout.panels[id].width + step * direction());
  };
  splitter.onpointerdown = (e) => {
    e.preventDefault();
    const {width} = frameLayout.panels[id];
    trackDrag(e, ({dx}) => setPanelWidth(id, width + dx * direction()), saveLayout);
  };
}

/**
 * Follows a press until it is released. `move` starts after the pointer has really moved. The window listens, not the
 * pressed element: a panel leaves its side in the middle of a drag, and an element that is moved in the page loses
 * the pointer. Nothing else gets the events meanwhile.
 * @param {PointerEvent} start
 * @param {(at: {x: number, y: number, dx: number, dy: number}) => void} move
 * @param {(at: ?object) => void} [end] gets the last place, or null when nothing was dragged
 */
function trackDrag(start, move, end) {
  let last = null;
  // a text selected on the way would be dragged by the browser at the next press, and take the pointer away
  const keepPointer = (e) => e.preventDefault();
  const onMove = (e) => {
    if (e.pointerId !== start.pointerId) return;
    e.stopPropagation();
    const at = {x: e.clientX, y: e.clientY, dx: e.clientX - start.clientX};
    at.dy = e.clientY - start.clientY;
    if (!last && Math.hypot(at.dx, at.dy) <= CLICK_SLOP) return;
    last = at;
    move(at);
  };
  const onEnd = (e) => {
    if (e.pointerId !== start.pointerId) return;
    e.stopPropagation();
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onEnd, true);
    window.removeEventListener('pointercancel', onEnd, true);
    window.removeEventListener('selectstart', keepPointer, true);
    window.removeEventListener('dragstart', keepPointer, true);
    end?.(e.type === 'pointerup' ? last : null);
  };
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onEnd, true);
  window.addEventListener('pointercancel', onEnd, true);
  window.addEventListener('selectstart', keepPointer, true);
  window.addEventListener('dragstart', keepPointer, true);
}

/** The side of the stage a dragged panel would dock to, if the pointer is at one. */
function dockAt({x}) {
  const stage = $('stage').getBoundingClientRect();
  if (x < stage.left + DOCK_REACH) return 'left';
  return x > stage.right - DOCK_REACH ? 'right' : '';
}

function bindTitle(id) {
  const box = panelBox(id);
  const head = box.querySelector('.panelhead');
  head.onpointerdown = (e) => {
    if (e.button || e.target.closest('button') || box.classList.contains('peek')) return;
    const from = box.getBoundingClientRect();
    trackDrag(
      e,
      (at) => {
        const stage = $('stage').getBoundingClientRect();
        Object.assign(frameLayout.panels[id], {
          place: 'float',
          x: Math.max(0, Math.round(from.left + at.dx - stage.left)),
          y: Math.max(0, Math.round(from.top + at.dy - stage.top)),
        });
        syncPanels();
        $('stage').dataset.dock = dockAt(at);
      },
      (at) => {
        delete $('stage').dataset.dock;
        const side = at && dockAt(at);
        if (side) setPanel(id, {place: side});
        else saveLayout();
      },
    );
  };
  head.ondblclick = (e) => {
    if (!e.target.closest('button')) setPanel(id, {isFolded: !frameLayout.panels[id].isFolded});
  };
  const menuButton = box.querySelector('[data-panel-menu]');
  menuButton.onclick = () => toggleMenu(menuButton, panelItems(id));
  box.querySelector('[data-panel-fold]').onclick = () =>
    setPanel(id, {isFolded: !frameLayout.panels[id].isFolded});
  box.querySelector('[data-panel-close]').onclick = () => closePanel(id);
  box.addEventListener('pointerleave', () => peekPanel === id && leavePeek());
  box.addEventListener('focusout', () => peekPanel === id && leavePeek());
}
for (const id of PANEL_IDS) {
  bindTitle(id);
  bindSplitter(id);
}
