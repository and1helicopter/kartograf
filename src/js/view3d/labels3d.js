/* ================= 3D view: size and order of the names of places ================= */
// Names and markers keep their size on the screen. The size depends on the lens, the zoom and the pane, so it is set
// anew before every picture.
const NAME_PLATE = {share: 0.026, least: 18, most: 24}; // height: a share of the picture, limits in CSS px
const NAME_GAP_PX = 2; // between two plates
const NAME_REACH = [0, Infinity, 420, 200]; // the farthest camera that shows a name, by its importance
const NAMES_FROM_ORBIT = 110; // nearer the pictures of the places speak for themselves
const PLAN_TILT = 0.35; // radians from straight down: relief that rises over a label does not hide its place

/** World units that look like one unit at a distance of 1 through the lens; parallel rays show the size at `orbit.r`. */
const spriteUnit3D = () => (isParallel3D() ? orbit.r : 1);

const isSeenFromAbove = () => !WALK.isOn && orbit.phi < PLAN_TILT;

/**
 * Where a sprite of constant size stands in the picture, CSS px from its middle. The matrices of the camera must be new.
 * @param {THREE.Sprite} sprite
 * @param {number} width CSS px
 * @param {number} height CSS px
 * @returns {{left: number, low: number, width: number, height: number}|null} null: behind the camera
 */
function spriteBox3D(sprite, width, height) {
  const at = sprite.position.clone().applyMatrix4(T3.camera.matrixWorldInverse);
  if (at.z >= 0 && !isParallel3D()) return null;
  const pixel = pixelAt3D(-at.z);
  return {
    left: at.x / pixel - sprite.center.x * width,
    low: at.y / pixel - sprite.center.y * height,
    width,
    height,
  };
}

/**
 * The name of a selected place stands right over its mark, at any distance; the others stand over their pins and models.
 * @param {number} height of the plate, CSS px
 */
function lowerPlaceName3D(sprite, isMarked, height) {
  const {userData, position, center} = sprite;
  const {anchor, rise} = userData;
  if (isMarked) position.y = anchorHeight(anchor.p);
  else if (userData.isLowered) position.y = anchor.y + rise;
  userData.isLowered = isMarked;
  center.y = isMarked ? -(MARK_PX / 2 + NAME_GAP_PX) / height : 0;
}

/**
 * The same rules as on the 2D map decide which plates are seen: see `layoutNames`. Selected places come first and have no
 * farthest or nearest distance; the pin of a hidden name stays.
 */
function layoutPlaceNames3D() {
  const {camera, renderer, poiGroup} = T3;
  if (!poiGroup.visible) return;
  const {share, least, most} = NAME_PLATE;
  const paneHeight = renderer.domElement.height / renderer.getPixelRatio();
  const line = clamp(paneHeight * share, least, most);
  camera.updateMatrixWorld();
  const areShown = !WALK.isOn && orbit.r > NAMES_FROM_ORBIT;
  const items = [];
  for (const sprite of poiGroup.children) {
    const {tier, rank, pin, aspect, tall, anchor, list} = sprite.userData;
    if (!tier) continue;
    const away = camera.position.distanceTo(sprite.position);
    const isMarked = areMarksShown3D() && markedSigns3D.has(anchor.record || anchor.p);
    const height = line * tall;
    // an object is small: its name comes with its size on the screen and not with the distance
    const isInReach = list === 'placed' ? !WALK.isOn : areShown && away < NAME_REACH[tier];
    const isNear = isInReach && hasRoomForName3D(sprite.userData, away, height);
    if (pin) pin.visible = isNear && !isMarked;
    sprite.visible = false;
    if (!isNear && !isMarked) continue;
    lowerPlaceName3D(sprite, isMarked, height);
    sprite.material.depthTest = !isMarked && !isSeenFromAbove() && !isSeenThrough('namesOn');
    const spots = (scale, lift = 0) =>
      plateSpots3D(sprite, {width: height * aspect, height}, scale, lift);
    items.push({
      ...{sprite, away, isMarked, rank, height, spots},
      leads: pin && ((scale) => [1.3, 2.6].flatMap((lines) => spots(scale, lines * line))),
    });
  }
  const rules = namingRules();
  const {placed} = layoutNames(items, {...rules, gap: Math.max(rules.gap, NAME_GAP_PX)});
  for (const {item, scale, lift} of placed) showPlate3D(item, scale, lift);
}
/** @param {number} lift px above the usual place @returns {NameSpot[]} empty: behind the camera */
function plateSpots3D(sprite, {width, height}, scale, lift) {
  const box = spriteBox3D(sprite, width * scale, height * scale);
  if (!box) return [];
  const bottom = -box.low - lift;
  return [{lift, box: [box.left, bottom - box.height, box.left + box.width, bottom]}];
}
function showPlate3D({sprite, height, away}, scale, lift) {
  const {aspect, pin, anchor, rise} = sprite.userData;
  const size = height * scale * pixelAt3D(1);
  sprite.visible = true;
  sprite.scale.set(size * aspect, size, 1);
  if (lift) sprite.center.y -= lift / (height * scale);
  if (!pin) return;
  // the pin is the leader of a plate that had to go higher
  const tall = lift ? rise + lift * pixelAt3D(away) : PIN_HEIGHT;
  pin.scale.y = tall / PIN_HEIGHT;
  pin.position.y = anchor.y + tall / 2;
}

/** Brings everything of constant size up to date; called before a picture is drawn. */
function layoutLabels3D() {
  layoutMarks3D();
  layoutSceneSnap();
  layoutGuides3D();
  layoutRanges3D();
  layoutPlaceNames3D();
  for (const {userData, scale} of T3.caverns?.children || [])
    if (userData.size) scale.setScalar(userData.size * spriteUnit3D());
}
