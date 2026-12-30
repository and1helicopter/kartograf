/* ================= 3D projection: a perspective lens or parallel rays ================= */
// Both cameras stand at the same place for the same numbers of `orbit`: the middle of the picture and its width at the
// centre of turning are equal, so a change of the projection keeps what is looked at. A walk always has the perspective.
const LENS_FOV = 42;
const SQUARE_TILT = 0.002; // a plan is seen straight from above; at zero the camera would not know where north is

/** The lens of a walk and of the perspective view. */
function newLenses3D(THREE) {
  const wide = new THREE.PerspectiveCamera(LENS_FOV, 1, 0.8, 20000);
  const parallel = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  parallel.aspect = 1; // like the perspective one: who frames the picture asks both the same way
  return {wide, parallel};
}

const isParallel3D = () => !!T3?.camera.isOrthographicCamera;
const isParallelChosen = () => cameraOptions.projection === 'parallel';

/** The camera that the view is drawn with now. */
function chooseLens3D() {
  if (T3) T3.camera = isParallelChosen() && !WALK.isOn ? T3.lenses.parallel : T3.lenses.wide;
}

/** @param {'perspective'|'parallel'} projection of the 3D view */
function setProjection(projection) {
  if (cameraOptions.projection === projection) return;
  setCameraOptions({projection});
  if (!T3 || WALK.isOn) return;
  chooseLens3D();
  if (hasGround3D()) applyOrbit();
  refreshGrid3D();
}

/**
 * Frames the parallel picture. The camera stands among the relief there, so the depth begins behind it: as far as the
 * land under the edges of the picture and the highest mountain reach along the line of sight.
 */
function fitParallel3D(camera) {
  const {r, phi} = orbit;
  const half = r * Math.tan((LENS_FOV * Math.PI) / 360);
  const {high, low, upm} = built;
  const relief = (Math.max(high, 0) - Math.min(low, 0) + AMP_RISE * mppNow()) * upm * vExag();
  const reach = (half * Math.sin(phi) + 2 * relief) / Math.cos(phi) + half;
  Object.assign(camera, {
    top: half,
    bottom: -half,
    right: half * camera.aspect,
    left: -half * camera.aspect,
    near: r - reach,
    far: r + reach,
  });
}

/** World units in a CSS pixel at a distance from the camera; parallel rays have the same at every distance. */
function pixelAt3D(distance) {
  const {camera, renderer} = T3;
  const height = renderer.domElement.height / renderer.getPixelRatio();
  if (isParallel3D()) return (camera.top - camera.bottom) / height;
  return (2 * distance * Math.tan((camera.fov * Math.PI) / 360)) / height;
}

/** A ray through a point of the picture that meets everything that is drawn there. @param {{x: number, y: number}} ndc */
function rayThrough3D(ndc) {
  const {THREE, camera} = T3;
  const caster = new THREE.Raycaster();
  camera.updateMatrixWorld();
  caster.setFromCamera(ndc, camera);
  if (isParallel3D()) caster.ray.origin.addScaledVector(caster.ray.direction, camera.near);
  return caster;
}
