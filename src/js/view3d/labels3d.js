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

const areNamesTouching = (a, b) =>
  a.left < b.left + b.width + NAME_GAP_PX &&
  b.left < a.left + a.width + NAME_GAP_PX &&
  a.low < b.low + b.height + NAME_GAP_PX &&
  b.low < a.low + a.height + NAME_GAP_PX;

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
 * Of names that would cover each other the more important one is shown, then the nearer one; its pin stays. Selected
 * places come first and have no farthest or nearest distance.
 */
function layoutPlaceNames3D() {
  const {camera, renderer, poiGroup} = T3;
  if (!poiGroup.visible) return;
  const {share, least, most} = NAME_PLATE;
  const paneHeight = renderer.domElement.height / renderer.getPixelRatio();
  const height = clamp(paneHeight * share, least, most);
  const size = height * pixelAt3D(1);
  camera.updateMatrixWorld();
  const areShown = !WALK.isOn && orbit.r > NAMES_FROM_ORBIT;
  const names = poiGroup.children
    .filter((object) => object.userData.tier)
    .map((sprite) => ({
      sprite,
      away: camera.position.distanceTo(sprite.position),
      isMarked: areMarksShown3D() && markedSigns3D.has(sprite.userData.anchor.p),
    }));
  names.sort(
    (a, b) =>
      b.isMarked - a.isMarked || a.sprite.userData.rank - b.sprite.userData.rank || a.away - b.away,
  );
  const taken = [];
  for (const {sprite, away, isMarked} of names) {
    const {tier, pin, aspect} = sprite.userData;
    const isNear = areShown && away < NAME_REACH[tier];
    if (pin) pin.visible = isNear && !isMarked;
    sprite.visible = isNear || isMarked;
    if (!sprite.visible) continue;
    lowerPlaceName3D(sprite, isMarked, height);
    sprite.scale.set(size * aspect, size, 1);
    sprite.material.depthTest = !isMarked && !isSeenFromAbove() && !isSeenThrough('namesOn');
    const box = spriteBox3D(sprite, height * aspect, height);
    sprite.visible = !!box && !taken.some((other) => areNamesTouching(box, other));
    if (sprite.visible) taken.push(box);
  }
}

/** Brings everything of constant size up to date; called before a picture is drawn. */
function layoutLabels3D() {
  layoutMarks3D();
  layoutSceneSnap();
  layoutGuides3D();
  layoutRanges3D();
  layoutPlaceNames3D();
  for (const {userData, scale} of T3.caverns?.children || [])
    if (userData.station) scale.setScalar(userData.size * spriteUnit3D());
}
