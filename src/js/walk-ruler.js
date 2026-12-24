/* ================= Walk mode: a levelling pole of 3 m to judge the scale by ================= */
const RULER_AHEAD_M = 5; // of the place where the walk starts
const RULER_HEIGHT_M = 3;
const RULER_WIDTH_M = 0.2;
const RULER_PIXELS = [128, 2048]; // of the picture on one side
const RULER_COLOURS = {red: '#c3271d', white: '#f1efe8', black: '#1b1b1b'};

/** One side of the pole: bands of 1 m, a tick every 10 cm and a figure under each metre. */
function rulerTexture(THREE) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = RULER_PIXELS;
  const g = canvas.getContext('2d');
  // from here on in metres, up from the foot
  g.setTransform(
    canvas.width / RULER_WIDTH_M,
    0,
    0,
    -canvas.height / RULER_HEIGHT_M,
    0,
    canvas.height,
  );
  for (let metre = 0; metre < RULER_HEIGHT_M; metre++) {
    const isRed = metre % 2 === 0;
    g.fillStyle = isRed ? RULER_COLOURS.red : RULER_COLOURS.white;
    g.fillRect(0, metre, RULER_WIDTH_M, 1);
    g.fillStyle = isRed ? RULER_COLOURS.white : RULER_COLOURS.black;
    for (let tick = 1; tick < 10; tick++)
      g.fillRect(0, metre + tick / 10 - 0.005, tick === 5 ? 0.1 : 0.045, 0.01);
    drawRulerFigure(g, String(metre + 1), metre + 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.encoding = THREE.sRGBEncoding;
  texture.anisotropy = 4;
  return texture;
}

/** Writes a figure whose top is at a height, in metres. */
function drawRulerFigure(g, text, top) {
  const height = 0.24,
    width = 0.13,
    size = 100;
  g.save();
  g.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`;
  const box = g.measureText(text),
    inkWidth = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
  // a narrow figure such as 1 is not stretched to the full width
  const scaleY = height / box.actualBoundingBoxAscent,
    scaleX = Math.min(width / inkWidth, scaleY);
  g.translate(RULER_WIDTH_M - 0.01 - inkWidth * scaleX, top - height);
  g.scale(scaleX, -scaleY);
  g.fillText(text, box.actualBoundingBoxLeft, 0);
  g.restore();
}

/** The pole, 3 units high, its foot at the origin. */
function rulerMesh(THREE) {
  const geometry = new THREE.BoxGeometry(RULER_WIDTH_M, RULER_HEIGHT_M, RULER_WIDTH_M);
  geometry.translate(0, RULER_HEIGHT_M / 2, 0);
  // both ends take the plain colour beside the figures
  const {uv} = geometry.attributes;
  for (let k = 8; k < 16; k++) uv.setXY(k, 0.9, 0.85);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({map: rulerTexture(THREE), roughness: 0.7}),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Puts the pole ahead of the walker, turned so that two of its sides are seen. */
function placeRuler() {
  dropRuler();
  const {THREE, scene} = T3,
    yaw = (WALK.yaw * Math.PI) / 180,
    half = walkHalf();
  // straight ahead, or beside it where a house stands
  const place = [0, 0.4, -0.4, 0.8, -0.8, 1.4, -1.4].map((turn) => [
    clamp(WALK.x + Math.sin(yaw + turn) * RULER_AHEAD_M, -half, half),
    clamp(WALK.z - Math.cos(yaw + turn) * RULER_AHEAD_M, -half, half),
  ]);
  const [x, z] =
    place.find(([px, pz]) => !isBlocked(WALK.solids, px, toShown(groundAtM(px, pz)), pz)) ||
    place[0];
  const mesh = rulerMesh(THREE);
  mesh.rotation.y = -yaw + 0.3;
  mesh.scale.setScalar(built.upm); // true metres at any vertical scale
  WALKING.ruler = {mesh, x, z};
  scene.add(mesh);
  standRuler();
}

/** Keeps the pole on the ground that gets finer, or on the floor of the tunnel it stands in. */
function standRuler() {
  const {ruler} = WALKING;
  if (!ruler) return;
  const {mesh, x, z} = ruler,
    {upm} = built,
    around = {bores: nearBores(x, z, 5), solids: nearSolids(x, z, 5)};
  ruler.floor ??= WALK.isInside ? toAltitude(WALK.y) : groundAtM(x, z);
  ruler.isOnDeck ??= !!placeOnDeck(x, z, WALK.y); // beside a walker who starts on a bridge
  const room = walkRoom(x, ruler.floor, z, around);
  if (room.isInside) ruler.isInside = true;
  if (ruler.isInside) ruler.floor = floorAfterDigging(around.bores, x, ruler.floor, z);
  else ruler.floor = walkRoom(x, room.ground, z, around).floor;
  const deck = ruler.isOnDeck && placeOnDeck(x, z);
  if (deck) ruler.floor = toAltitude(deck.level);
  mesh.position.set(x * upm, toShown(ruler.floor) * upm, z * upm);
}

function dropRuler() {
  const {ruler} = WALKING;
  if (!ruler) return;
  WALKING.ruler = null;
  T3.scene.remove(ruler.mesh);
  ruler.mesh.geometry.dispose();
  disposeMaterial3D(ruler.mesh.material);
}
