/* ================= How far «Выбор» reaches in the 3D view: behind the hills and to which distance ================= */
// By default it takes only what is seen at any distance. Both options last until the page closes and hold for a click, the
// wheel with Alt, the menu, the frame and the lasso.

/** @type {{isThrough: boolean, from: ?number, to: ?number}} the distances are metres from the camera; null: no limit */
const sceneReach = {isThrough: false, from: null, to: null};
const REACH_POINT_PX = 7; // around the pointer, for what stands behind a hill
const REACH_POINTS_ASKED = 24; // points of an object that are asked whether they are seen

const isReachChanged = () =>
  sceneReach.isThrough || sceneReach.from != null || sceneReach.to != null;

/** Metres from the camera to a place of the map, above the ground that is shown. */
const distance3D = (place) => worldPoint3D(...place).distanceTo(T3.camera.position) / built.upm;

function isInReach(place) {
  const {from, to} = sceneReach;
  if (from == null && to == null) return true;
  const distance = distance3D(place);
  return distance >= (from ?? 0) && distance <= (to ?? Infinity);
}

/** Whether at least one point of an object stands within the distances and is not covered by the ground. */
function isReached3D(places, points) {
  const step = Math.max(1, Math.ceil(places.length / REACH_POINTS_ASKED));
  return places.some(
    (place, k) =>
      k % step === 0 &&
      points[k] &&
      isInReach(place) &&
      (sceneReach.isThrough || isUncovered3D(place, points[k])),
  );
}

/** What stands on the line of sight, hills or not, the nearest first. @returns {Ref[]} */
function refsThrough([x, y]) {
  const reach = REACH_POINT_PX;
  const around = [
    [x - reach, y - reach],
    [x + reach, y - reach],
    [x + reach, y + reach],
    [x - reach, y + reach],
  ];
  const nearest = ({list, record}) =>
    Math.min(...recordOutline(list, record).filter(isInReach).map(distance3D));
  return refsInFrame(around, true, 'scene')
    .map((ref) => ({ref, distance: nearest(ref)}))
    .sort((a, b) => a.distance - b.distance)
    .map(({ref}) => ref);
}

/** All objects under a point of the window in the active view, the upper or the nearest one first. @returns {Ref[]} */
function refsUnder(at) {
  if (space !== 'scene') {
    const place = placeAt(...at);
    return place ? refsAt(...place) : [];
  }
  if (sceneReach.isThrough) return refsThrough(at);
  const place = terrainHit3D(...at);
  const found = place && isInReach(place) ? withSceneReach(() => refsAt(...place)) : [];
  // a wall stands above the ground that is seen behind it
  const record = placedUnder3D(at);
  const isMet = record && recordSight('scene')('placed', record);
  if (!isMet) return found;
  return [{list: 'placed', record}, ...found.filter((ref) => ref.record !== record)];
}

/* ---------- the options in «Свойства» ---------- */

const reachField = (id) => {
  const value = parseFloat($(id).value);
  return Number.isFinite(value) && value > 0 ? value : null;
};

function changeReach() {
  Object.assign(sceneReach, {
    isThrough: $('reachThrough').checked,
    from: reachField('reachFrom'),
    to: reachField('reachTo'),
  });
  syncStatus();
  syncReach();
}

/** The distances mean little without one that is known: the middle of the view gives it. */
function syncReach() {
  const isScene = space === 'scene' && !!built && !!T3?.camera;
  setHidden($('sceneReach'), !isScene);
  if (!isScene) return;
  const {from, to} = sceneReach;
  const isEmpty = from != null && to != null && from > to;
  $('reachTo').setCustomValidity(isEmpty ? tr('«До» меньше, чем «От»') : '');
  const box = T3.renderer.domElement.getBoundingClientRect();
  const middle = terrainHit3D((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  const known = middle ? `До середины вида — ${fmtLen(distance3D(middle))}` : '';
  setText($('reachNote'), isEmpty ? '«До» меньше, чем «От»' : known);
}

for (const id of ['reachThrough', 'reachFrom', 'reachTo']) $(id).onchange = changeReach;
for (const type of ['pointerenter', 'focusin']) $('sceneReach').addEventListener(type, syncReach);
