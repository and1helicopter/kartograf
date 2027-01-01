/* ================= 3D view: marks of the selected places and settlements ================= */
// The names and the pins of small places disappear far away and close by. What is selected has to be found at any
// distance, so it has a ring of constant size on the screen, the same as on the 2D map. The ring is drawn over the relief:
// a hill in front of a place does not cover it, neither from above nor on foot.
// It belongs to the selection: objects of a hidden layer have none, and all others keep their limits.
const MARK_PX = 32; // of the whole picture
const MARK_DETAIL = 4; // pixels of the picture for each CSS px
const MARKS_LAYER = 1; // of the camera: a walk draws the marks by themselves

/** @type {{x: number, y: number, sign: ?object}[]} */
let markedPlaces3D = [];
let markedSigns3D = new Set(); // their names are shown too, see layoutPlaceNames3D

/** The signs and the settlements that are selected in the 3D view and that it shows. */
function placesToMark3D() {
  const isShown = recordSight('scene');
  return workOf('scene')
    .refs()
    .filter(({list, record}) => ['pois', 'towns'].includes(list) && isShown(list, record))
    .map(({list, record}) => {
      if (list === 'pois') return {x: record.x, y: record.y, sign: record};
      const {outline} = record;
      const isOwn = (p) => townMarker(p) && isShown('pois', p) && pointInPoly(p.x, p.y, outline);
      const sign = (outline && pois.find(isOwn)) || null;
      return {
        ...(sign ? {x: sign.x, y: sign.y} : townBounds(recordOutline(list, record))),
        sign: sign || record,
      };
    });
}

/** Called whenever the selection, the layers or the objects of the 3D view may be other ones. */
function followMarks3D() {
  if (!T3 || !isSceneShown()) return;
  const places = placesToMark3D();
  const isSame =
    places.length === markedPlaces3D.length &&
    places.every(({x, y, sign}, k) => {
      const old = markedPlaces3D[k];
      return x === old.x && y === old.y && sign === old.sign;
    });
  if (isSame) return;
  markedPlaces3D = places;
  markedSigns3D = new Set(places.map(({sign}) => sign));
  need3D = true;
}

const areMarksShown3D = () => space !== 'caves' && !isWalkMoving() && !gameViewHid;

function markPicture3D(colour) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = MARK_PX * MARK_DETAIL;
  const pen = canvas.getContext('2d');
  pen.scale(MARK_DETAIL, MARK_DETAIL);
  const middle = MARK_PX / 2;
  for (const [style, extra] of [
    ['rgba(20,20,20,.75)', 3],
    [colour, 0],
  ]) {
    pen.strokeStyle = pen.fillStyle = style;
    pen.lineWidth = 3.5 + extra;
    pen.beginPath();
    pen.arc(middle, middle, 12, 0, Math.PI * 2);
    pen.stroke();
    pen.beginPath();
    pen.arc(middle, middle, 3 + extra / 2, 0, Math.PI * 2);
    pen.fill();
  }
  return canvas;
}

function markMaterial3D() {
  const {THREE} = T3;
  const map = new THREE.CanvasTexture(markPicture3D(MAPCOL.sel));
  map.encoding = THREE.sRGBEncoding;
  return new THREE.SpriteMaterial({
    map,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
    fog: false,
    sizeAttenuation: false,
  });
}

/** The group of the marks with a picture in the colour of the present look. */
function marksGroup3D() {
  if (T3.marks && T3.marks.userData.colour !== MAPCOL.sel) {
    T3.scene.remove(T3.marks);
    disposeGroup(T3.marks);
    T3.marks = null;
  }
  if (!T3.marks) {
    T3.marks = new T3.THREE.Group();
    T3.marks.userData = {colour: MAPCOL.sel, material: markMaterial3D()};
    T3.scene.add(T3.marks);
  }
  return T3.marks;
}

/** Puts the marks on the ground as it is now; called before a picture is drawn. */
function layoutMarks3D() {
  if (!markedPlaces3D.length && !T3.marks?.children.length) return;
  const group = marksGroup3D();
  group.visible = areMarksShown3D();
  while (group.children.length > markedPlaces3D.length) group.remove(group.children.at(-1));
  const size = MARK_PX * pixelAt3D(1);
  markedPlaces3D.forEach((place, k) => {
    if (!group.children[k]) {
      const mark = new T3.THREE.Sprite(group.userData.material);
      mark.renderOrder = 11; // over the names
      mark.layers.enable(MARKS_LAYER);
      group.add(mark);
    }
    const mark = group.children[k];
    const [x, z] = [place.x, place.y].map((at) => (at / N - 0.5) * 1000);
    const {window: isPart, left, right, north, south} = built;
    mark.visible = !isPart || (x >= left && x <= right && z >= north && z <= south);
    mark.position.set(x, anchorHeight(place), z);
    mark.scale.set(size, size, 1);
  });
}
