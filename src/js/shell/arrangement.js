/* ================= Arrangement: the strips at their edges, the arranging mode, the size of the window ================= */
const STRIPS = {
  groups: {box: $('groupStrip'), name: 'Полоса групп'},
  tools: {box: $('toolStrip'), name: 'Полоса инструментов'},
};
const PLACE_NAMES = {
  top: 'Сверху',
  bottom: 'Снизу',
  left: 'Слева',
  right: 'Справа',
  float: 'Плавающая',
};
const EDGES = {top: 'edgeTop', bottom: 'edgeBottom', left: 'edgeLeft', right: 'edgeRight'};
const EDGE_REACH = 70; // px from an edge of the frame where a dragged strip lands
let isArranging = false;

/* ---------- strips ---------- */

/** The group strip is the outer one: it comes first at the top and on the left, last at the bottom and on the right. */
function placeStrips() {
  for (const name of ['groups', 'tools']) {
    const {box} = STRIPS[name];
    const {place, x, y} = frameLayout.strips[name];
    const parent = place === 'float' ? $('stage') : $(EDGES[place]);
    const isFirst = name === 'groups' && ['top', 'left'].includes(place);
    if (box.parentElement !== parent) {
      if (isFirst) parent.prepend(box);
      else parent.append(box);
    }
    box.dataset.place = place;
    box.style.translate = place === 'float' ? `${x}px ${y}px` : '';
  }
  const {groups, tools} = STRIPS;
  const parent = groups.box.parentElement;
  const isOuterLast = ['bottom', 'right'].includes(groups.box.dataset.place);
  if (parent === tools.box.parentElement && parent !== $('stage'))
    parent.append(...(isOuterLast ? [tools.box, groups.box] : [groups.box, tools.box]));
  keepStripsInside();
}

/** A floating strip stays reachable in a small window; the saved place does not change. */
function keepStripsInside() {
  const stage = $('stage').getBoundingClientRect();
  for (const [name, {box}] of Object.entries(STRIPS)) {
    const {place, x, y} = frameLayout.strips[name];
    if (place !== 'float') continue;
    const left = clamp(x, 0, Math.max(0, stage.width - box.offsetWidth));
    const top = clamp(y, 0, Math.max(0, stage.height - box.offsetHeight));
    box.style.translate = `${left}px ${top}px`;
  }
}

function setStrip(name, changes) {
  Object.assign(frameLayout.strips[name], changes);
  saveLayout();
  applyLayout();
}

/* ---------- options and the size of the window ---------- */

function applyOptions() {
  const {options} = frameLayout;
  studio.dataset.density = options.density;
  studio.classList.toggle('iconsonly', !options.hasLabels);
  for (const [name, value] of Object.entries({
    '--icon-group': options.groupIcon,
    '--icon-tool': options.toolIcon,
    '--fs-menu': options.fontMenu,
    '--fs-tool': options.fontTool,
    '--fs-panel': options.fontPanel,
    '--fs-props': options.fontProps,
  }))
    studio.style.setProperty(name, `${value}px`);
}

function applyWindow() {
  const fitted = fitLayout(frameLayout, window.innerWidth);
  studio.classList.toggle('shorthead', !fitted.hasHeadTexts);
  studio.classList.toggle('shortbrand', !fitted.hasBrandName);
  $('menuBar').hidden = !fitted.hasMenuBar;
  $('menuAll').hidden = fitted.hasMenuBar;
}

/** Puts the whole frame in line with the layout. */
function applyLayout() {
  applyOptions();
  applyWindow();
  placeStrips();
  syncRibbon();
  keepStripsInside();
}

/**
 * Takes another layout: a named one, or the standard one. It says where things stand, which groups are shown and what is
 * pinned. The look and the other options are the person's own and stay; those saved in a named layout are not used.
 */
function useLayout(layout) {
  peekPanel = '';
  const {options} = frameLayout;
  frameLayout = {...readLayout(structuredClone(layout)), options};
  saveLayout();
  applyLayout();
  syncBare();
}

window.addEventListener('resize', () => {
  applyWindow();
  syncRibbon();
  keepStripsInside();
});
document.fonts?.ready.then(() => active && fitStrips());

/* ---------- the arranging mode ---------- */

function syncArranging() {
  studio.classList.toggle('arranging', isArranging);
  $('arrangeBar').hidden = !isArranging;
  for (const {box} of Object.values(STRIPS))
    box.querySelector('.striphandle').hidden = !isArranging;
  fitStrips();
}

function startArranging() {
  closeModals();
  leaveWalk();
  isArranging = true;
  syncArranging();
  STRIPS.groups.box.querySelector('.striphandle').focus();
}

function stopArranging() {
  closePopover();
  isArranging = false;
  syncArranging();
  cv.focus({preventScroll: true});
}
$('arrangeDone').onclick = stopArranging;
$('arrangeReset').onclick = () => useLayout(defaultLayout());

/** Where a strip would land under the pointer: the nearest edge of the frame, or the map. */
function stripPlaceAt({x, y}) {
  const frame = $('frame').getBoundingClientRect();
  const distances = {
    top: y - frame.top,
    bottom: frame.bottom - y,
    left: x - frame.left,
    right: frame.right - x,
  };
  const nearest = Object.keys(distances).sort((a, b) => distances[a] - distances[b])[0];
  return distances[nearest] < EDGE_REACH ? nearest : 'float';
}

function bindStrip(name) {
  const {box} = STRIPS[name];
  const handle = box.querySelector('.striphandle');
  let isDragged = false;
  box.addEventListener('pointerdown', (e) => {
    if (!isArranging || e.button) return;
    isDragged = false;
    const from = box.getBoundingClientRect();
    trackDrag(
      e,
      (at) => {
        isDragged = true;
        $('frame').dataset.land = stripPlaceAt(at);
        box.style.opacity = 0.6;
      },
      (at) => {
        box.style.opacity = '';
        delete $('frame').dataset.land;
        if (!at) return;
        const stage = $('stage').getBoundingClientRect();
        const place = stripPlaceAt(at);
        const x = Math.max(0, Math.round(from.left + at.dx - stage.left));
        const y = Math.max(0, Math.round(from.top + at.dy - stage.top));
        setStrip(name, place === 'float' ? {place, x, y} : {place});
      },
    );
  });
  handle.onclick = (e) => {
    // the click that ends a drag; one from the keyboard has no `detail`
    if (isDragged && e.detail) return;
    toggleMenu(
      handle,
      STRIP_PLACES.map((place) => ({
        label: PLACE_NAMES[place],
        isChecked: frameLayout.strips[name].place === place,
        run() {
          setStrip(name, {place});
          handle.focus();
        },
      })),
    );
  };
}
bindStrip('groups');
bindStrip('tools');

/* ---------- the stage ---------- */

/** The room for a fitted map or a framed object. */
function stageFree() {
  const {width, height} = $('stage').getBoundingClientRect();
  return {width, height};
}

/** Follows the size of the stage: an untouched map is fitted, a moved one keeps its zoom and its centre. */
function watchStage() {
  let last = $('stage').getBoundingClientRect();
  new ResizeObserver(() => {
    const now = $('stage').getBoundingClientRect();
    if (camMoved) {
      cam.x += (now.width - last.width) / 2;
      cam.y += (now.height - last.height) / 2;
    } else fit();
    last = now;
    needsDraw = true;
    for (const id of PANEL_IDS) if (frameLayout.panels[id].place === 'float') placeFloating(id);
    keepStripsInside();
  }).observe($('stage'));
}
