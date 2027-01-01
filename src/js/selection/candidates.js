/* ================= Several objects at one place: the list «Что здесь» and the wheel with Alt ================= */
const SVG_NS = 'http://www.w3.org/2000/svg';
const CYCLE_STEP_PX = 60; // of the wheel: a touchpad sends many small turns
const CYCLE_PAUSE_MS = 400; // small turns further apart than this do not add up
const CYCLE_TAG_MS = 1800;

const viewPane = (viewId) => $(viewId === 'scene' ? 'sceneBody' : 'mapBody');

/* ---------- the outline of the one that is pointed at ---------- */

const candidateMark = document.createElementNS(SVG_NS, 'svg');
candidateMark.classList.add('candidatemark');
candidateMark.setAttribute('aria-hidden', 'true');
/** @type {?{ref: Ref, view: string}} */
let shownCandidate = null;

/** The outline on the screen as a path; a part behind the camera is left out. */
function candidatePath(list, points) {
  if (list === 'pois') {
    const [x, y] = points[0] || [-100, -100];
    return `M${x - 14} ${y}a14 14 0 1 0 28 0a14 14 0 1 0-28 0`;
  }
  let isBroken = true;
  const steps = points.map((point) => {
    if (!point) {
      isBroken = true;
      return '';
    }
    const step = `${isBroken ? 'M' : 'L'}${point.join(' ')}`;
    isBroken = false;
    return step;
  });
  return steps.join('') + (isClosedList(list) && points.every(Boolean) ? 'Z' : '');
}

/** Drawn over the view in every frame while it is shown: the camera may move under an open menu. */
function drawCandidate() {
  if (!shownCandidate) return;
  const {ref, view: viewId} = shownCandidate;
  const {left, top} = viewPane(viewId).getBoundingClientRect();
  const project = viewId === 'scene' ? (place) => screenPoint3D(...place) : flatScreenPoint();
  const points = recordOutline(ref.list, ref.record)
    .map(project)
    .map((point) => point && [point[0] - left, point[1] - top]);
  const path = candidatePath(ref.list, points);
  for (const line of candidateMark.children) setAttribute(line, 'd', path);
  requestAnimationFrame(drawCandidate);
}

/** @param {?Ref} ref none takes the outline away */
function pointAtCandidate(ref) {
  const isRunning = !!shownCandidate;
  shownCandidate = ref && {ref, view: space};
  if (!ref) {
    candidateMark.remove();
    return;
  }
  if (!candidateMark.children.length)
    candidateMark.append(...[0, 1].map(() => document.createElementNS(SVG_NS, 'path')));
  viewPane(space).append(candidateMark);
  if (!isRunning) drawCandidate();
}

/* ---------- the list ---------- */

/** «Замок «Нордхейм»», or «Река 3» for one without a name. @returns {{label: string, subject?: string}} */
function candidateName({list, record}) {
  if (record.name)
    return {label: tr(recordType(list, record)), subject: record.name, isUserText: true};
  return {label: recordName(list, record), isUserText: true}; // it is translated already
}

function candidateItem(ref) {
  return {
    ...candidateName(ref),
    isChecked: isRefSelected(ref),
    point: () => pointAtCandidate(ref),
    run() {
      takeSubject(ref);
      revealRecords([ref]);
    },
  };
}

/** The item of the menu of the map that opens the list; none for a single object. @returns {MenuItem[]} */
function candidatesItem(refs, at) {
  if (refs.length < 2) return [];
  const openList = () =>
    openMenu(mapSurface(), [tr('Что здесь'), ...refs.map(candidateItem)], {
      at,
      label: 'Что здесь',
      onClose: () => pointAtCandidate(null),
    });
  return [{label: `Что здесь: ${refs.length}…`, run: openList}];
}

/* ---------- the wheel with Alt ---------- */

const candidateTag = document.createElement('div');
candidateTag.className = 'candidatetag';
candidateTag.setAttribute('role', 'status');
/** @type {{x: number, y: number, turned: number, time: number}} the turns that have not made a step yet */
let cycle = {x: 0, y: 0, turned: 0, time: 0};
let candidateTagTimer = 0;

function hideCandidateTag() {
  clearTimeout(candidateTagTimer);
  candidateTag.remove();
}

function showCandidateTag(refs, index, [x, y]) {
  const pane = viewPane(space);
  const {left, top, width} = pane.getBoundingClientRect();
  const {label, subject} = candidateName(refs[index]);
  const name = document.createElement('span');
  name.dataset.noi18n = '';
  name.textContent = subject ? `${label} «${subject}»` : label;
  const count = document.createElement('b');
  count.textContent = `${index + 1} из ${refs.length}`;
  candidateTag.replaceChildren(count, name);
  const isRight = x - left > width / 2;
  candidateTag.style.left = isRight ? '' : `${x - left + 16}px`;
  candidateTag.style.right = isRight ? `${width - (x - left) + 16}px` : '';
  candidateTag.style.top = `${y - top + 16}px`;
  pane.append(candidateTag);
  clearTimeout(candidateTagTimer);
  candidateTagTimer = setTimeout(hideCandidateTag, CYCLE_TAG_MS);
}

/** @returns {number} -1, 0 or 1: a step is made when the wheel has turned far enough at one place */
function cycleStep({clientX: x, clientY: y, deltaY, deltaMode, timeStamp}) {
  const isGoingOn =
    timeStamp - cycle.time < CYCLE_PAUSE_MS &&
    Math.hypot(cycle.x - x, cycle.y - y) <= CLICK_SLOP &&
    Math.sign(cycle.turned) !== -Math.sign(deltaY);
  const turned = (isGoingOn ? cycle.turned : 0) + deltaY * (deltaMode === 1 ? 16 : 1);
  const isStep = Math.abs(turned) >= Math.min(CYCLE_STEP_PX, deltaMode === 1 ? 16 : CYCLE_STEP_PX);
  cycle = {x, y, turned: isStep ? 0 : turned, time: timeStamp};
  return isStep ? Math.sign(turned) : 0;
}

const isPressHeld = () => !!(panning || stroke || marquee || orbit.ptrs.size);

/**
 * With «Выбор» the wheel with Alt goes through the objects under the pointer; over an empty place it stays with the zoom.
 * @param {WheelEvent} e
 * @param {'map'|'scene'} viewId the view under the pointer
 * @returns {boolean} whether the turn has been used
 */
function cycleCandidates(e, viewId) {
  if (!e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || !isHome()) return false;
  if (isProjectBusy() || isPressHeld() || isWalkMoving()) return false;
  if (space !== viewId && !(isPairShown() && activateView(viewId))) return false;
  if (armedTool() !== 'select') return false;
  const at = [e.clientX, e.clientY];
  const refs = refsUnder(at);
  if (!refs.length) return false;
  const step = cycleStep(e);
  if (!step) return true;
  const chosen = selectedRefs();
  const from = chosen.length === 1 ? refs.findIndex((ref) => isSameRef(ref, chosen[0])) : -1;
  const next = from < 0 ? (step > 0 ? 0 : refs.length - 1) : from + step;
  const index = (next + refs.length) % refs.length;
  pointedPlace = null;
  takeSubject(refs[index]);
  showCandidateTag(refs, index, at);
  return true;
}
window.addEventListener('pointerdown', hideCandidateTag, true);
