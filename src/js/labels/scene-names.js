/* ================= Names and signs of the 3D view ================= */
// A place has one plate that always faces the camera: its sign, its name or both. layoutPlaceNames3D() sets the size and
// decides which plates are seen; the plate is painted here with the same look as on the 2D map.

const PLATE_LINE = 60; // px of the canvas: the height of a plate with one line of the usual size
const PLATE_PAD = {side: 18, top: 8};
const PLATE_SIGN = 40; // px of the canvas
const PIN_HEIGHT = 16; // units of the scene

const arePlaceMarksShown = () =>
  isLayerShown('namesOn', 'scene') || isLayerShown('signsOn', 'scene');

/** @param {Ref} ref @param {object} [own] changes of the usual look @returns {?HTMLCanvasElement} null: nothing to show */
function platePicture(ref, own) {
  const {list, record} = ref;
  const sign = isLayerShown('signsOn', 'scene') ? signOfRecord(list, record, 'scene').id : '';
  const text = isLayerShown('namesOn', 'scene') ? writtenName(list, record) : '';
  if (!sign && !text) return null;
  const look = nameLook(ref, 'scene', own);
  const {short} = record.naming || {};
  const lines = text ? linesOfName(look.isShort && short ? short : text, look) : [];
  // pictures of signs may still be on their way, so only plates without one are kept
  const key = JSON.stringify([lines, look]);
  const kept = knownPlates.get(record);
  if (!sign && kept?.key === key) return kept.canvas;
  const canvas = paintPlate(ref, {sign, text, look, lines});
  if (!sign) knownPlates.set(record, {key, canvas});
  return canvas;
}
/** @type {WeakMap<object, {key: string, canvas: HTMLCanvasElement}>} plates are wanted again after every edit of the ground */
const knownPlates = new WeakMap();
function paintPlate(ref, {sign, text, look, lines}) {
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  const size = text ? sizeOfName(c, lines, look) : {width: 0, height: 0};
  const signScale = Math.min(2, signLook(ref).size);
  const signSide = sign ? PLATE_SIGN * signScale : 0;
  const gap = sign && text ? 14 : 0;
  canvas.width = Math.ceil(size.width + signSide + gap + PLATE_PAD.side * 2);
  canvas.height = Math.ceil(Math.max(PLATE_LINE, size.height + PLATE_PAD.top, signSide + 16));
  const middle = canvas.height / 2;
  if (look.back) {
    c.fillStyle = look.back;
    c.beginPath();
    c.roundRect(0, 0, canvas.width, canvas.height, 12);
    c.fill();
  }
  if (sign) paintPlateSign(c, sign, [PLATE_PAD.side + signSide / 2, middle], ref, look);
  if (text) {
    const x = PLATE_PAD.side + signSide + gap + size.width / 2;
    writeName(c, lines, {...look, back: '', turn: 0}, {at: [x, middle + 2]});
  }
  return canvas;
}
/** A built-in sign without a plate of its own is painted in the colour of the name: the plate under it is dark. */
function paintPlateSign(c, sign, at, ref, {colour}) {
  const look = signLook(ref);
  const isBare = sign.startsWith(PLACE_SIGN) && !PLATE_SHAPES[look.plate];
  const scale = PLATE_SIGN / 2 / (SIGN_HALF * (isBare ? 1.2 : 1.95));
  if (!isBare) {
    paintSign(c, sign, at, look, {scale});
    return;
  }
  poiGlyph(c, sign.slice(PLACE_SIGN.length), ...at, SIGN_HALF * look.size * scale);
  c.fillStyle = c.strokeStyle = colour;
  c.lineWidth = 4;
  if (!NOFILL.has(ref.record.type)) c.fill();
  c.stroke();
}

/** @returns {THREE.Object3D[]} what was added */
function addPoiLabel3D(anchor, {x, z, labelY, pinned}) {
  const {p, y} = anchor;
  const canvas = platePicture({list: 'pois', record: p});
  if (!canvas) return [];
  const pin = pinned ? pinUnderPlate([x, y, z]) : null;
  const ref = {list: 'pois', record: p};
  const sprite = plateSprite(ref, canvas, [x, labelY, z]);
  const tier = POI_TIER[p.type] || 3;
  Object.assign(sprite.userData, {tier, pin, anchor, rise: labelY - y});
  return pin ? [pin, sprite] : [sprite];
}
function pinUnderPlate([x, y, z]) {
  const {THREE} = T3;
  const pin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.45, PIN_HEIGHT, 6),
    new THREE.MeshBasicMaterial({color: '#24313a', toneMapped: false}),
  );
  pin.position.set(x, y + PIN_HEIGHT / 2, z);
  T3.poiGroup.add(pin);
  return pin;
}
/** A plate keeps its size on the screen at any distance: layoutPlaceNames3D() sets it. */
function plateSprite(ref, canvas, place) {
  const {THREE} = T3;
  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      ...{map: tex, depthTest: true, depthWrite: false, transparent: true},
      ...{toneMapped: false, sizeAttenuation: false},
    }),
  );
  sprite.material.rotation = (-lookValue(ref, 'labels.turn') * Math.PI) / 180;
  sprite.center.set(0.5, 0);
  sprite.position.set(...place);
  sprite.renderOrder = 10;
  sprite.visible = false; // until the layout has found room for it
  sprite.userData = {
    rank: Number(lookValue(ref, 'labels.rank')) || rankOfName(ref.list, ref.record),
    ...{aspect: canvas.width / canvas.height, tall: canvas.height / PLATE_LINE},
  };
  T3.poiGroup.add(sprite);
  return sprite;
}

/* ---------- everything else that has a name ---------- */

const MAX_SCENE_NAMES = 300; // plates besides those of places; the more important ones come first
const NAME_LIFT = 4; // units of the scene over the ground, the water or the roof
const SCENE_NAME_COLOURS = {
  rivers: '#bfe3f2',
  lakes: '#bfe3f2',
  zones: '#f3dcb0',
  vegZones: '#d5e8c2',
  biomes: '#d5e8c2',
};

/**
 * What the 3D view may name now, by the same layers and hidden objects as it shows.
 * @returns {(Ref & {span: number})[]} `span`: how wide the object is, in cells
 */
function sceneNameRefs() {
  const {auto} = namingRules();
  const refsOf = (list, records) => records.map((record) => ({list, record}));
  const shown = (list) => refsOf(list, shownRecords(list, 'scene'));
  const texts = new Set(pois.filter(({type}) => type === 'label').map(({name}) => name));
  // the 3D view has no layers of areas, so their names have a switch of their own
  const areas = ['zones', 'vegZones'].flatMap((list) => refsOf(list, recordsLeftIn(list, 'scene')));
  return [
    ...shown('towns').filter(({record}) => record.outline && isTownUnmarked(record)),
    ...shown('lakes'),
    ...shown('rivers').filter(({record}) => !texts.has(record.name)),
    ...(auto.includes('areas3D') ? areas : []),
    ...(auto.includes('biomes3D') && isLayerShown('namesOn', 'scene')
      ? refsOf('biomes', biomesToName())
      : []),
    ...shown('plots'),
    ...shown('placed').filter(({record}) => placedTone(record) !== 'gone'),
  ]
    .filter(
      ({list, record}) =>
        list === 'biomes' ||
        signOfRecord(list, record, 'scene').id ||
        (record.name && (list !== 'zones' || ruleValue(record, 'name'))),
    )
    .map((ref) => ({...ref, span: spanOfNamed(ref)}));
}
/** How wide an object is, in cells: a name needs about as much room as on the 2D map. */
function spanOfNamed({list, record}) {
  if (list === 'biomes') return record.width;
  if (list === 'placed') {
    const [west, north, east, south] = shapeOfPlaced(record).box;
    return (Math.max(east - west, south - north) * record.scale) / mppNow();
  }
  const [xs, ys] = [0, 1].map((axis) => recordOutline(list, record).map((point) => point[axis]));
  const wide = arrayMax(xs) - arrayMin(xs);
  return list === 'rivers' ? Math.max(wide, arrayMax(ys) - arrayMin(ys)) : wide;
}
/** Height in the scene of what a name stands on. */
function baseOfName3D({list, record}, place) {
  if (list === 'placed')
    return (shownBaseOf(record) + shapeOfPlaced(record).height * record.scale) * built.upm;
  const ground = anchorHeight(place);
  if (list !== 'lakes' || !Number.isFinite(record.level)) return ground;
  return Math.max(ground, (record.level - built.baseH) * built.upm * vExag());
}

/** What the plates were made of, and since when the map may have other ones. */
const sceneNames = {key: '', revision: -1, seen: -1, since: 0};
const SCENE_NAMES_WAIT_MS = 300; // after the last edit, so that typing does not make them at every letter
function sceneNamesKey(refs) {
  const parts = refs.map(({list, record, span}) => [
    ...[list, writtenName(list, record), placeOfRecord(list, record), span],
    ...[
      record.level,
      record.lift,
      record.base,
      record.ownLook,
      record.ownSign,
      record.naming?.short,
    ],
  ]);
  return JSON.stringify(parts);
}
/** Names of other objects follow an edit that does not put the places anew. Called every frame, mostly for nothing. */
function followSceneNames3D(now) {
  if (sceneNames.revision === editRevision || stroke || built?.doc !== active) return;
  if (sceneNames.seen !== editRevision) {
    sceneNames.seen = editRevision;
    sceneNames.since = now;
    return;
  }
  if (now - sceneNames.since < SCENE_NAMES_WAIT_MS) return;
  sceneNames.revision = editRevision;
  const refs = sceneNameRefs();
  if (sceneNamesKey(refs) === sceneNames.key) return;
  for (const {objects} of T3.nameAnchors || [])
    for (const plate of objects) {
      T3.poiGroup.remove(plate);
      disposeMaterial3D(plate.material);
    }
  placeSceneNames3D(refs);
  fadeAnchors3D(T3.nameAnchors);
  clipOverlay3D(T3.poiGroup);
  need3D = true;
}
/** Names of settlements without a mark, of water, areas, biomes, plots and objects. */
function placeSceneNames3D(refs = sceneNameRefs()) {
  sceneNames.key = sceneNamesKey(refs);
  sceneNames.revision = editRevision;
  T3.nameAnchors = refs
    .map((ref) => ({ref, rank: rankOfName(ref.list, ref.record), span: ref.span}))
    .sort((a, b) => a.rank - b.rank || b.span - a.span)
    .slice(0, MAX_SCENE_NAMES)
    .map(addSceneName3D)
    .filter(Boolean);
}
function addSceneName3D({ref, rank, span}) {
  const {list, record} = ref;
  const [x, y] = placeOfRecord(list, record);
  const [east, south] = [x, y].map((v) => (v / N - 0.5) * 1000);
  const {left, right, north, south: low} = built;
  if (built.window && (east < left || east > right || south < north || south > low)) return null;
  const colour = SCENE_NAME_COLOURS[list];
  const canvas = platePicture(ref, colour && {colour});
  if (!canvas) return null;
  const place = {x, y};
  const heightOf = () => baseOfName3D(ref, place);
  const base = heightOf();
  const sprite = plateSprite(ref, canvas, [east, base + NAME_LIFT, south]);
  const anchor = {p: place, record, y: base, heightOf, objects: [sprite]};
  Object.assign(sprite.userData, {
    ...{tier: Math.min(Math.floor(rank), 3), anchor, rise: NAME_LIFT},
    ...{list, span: (span / N) * 1000},
  });
  return anchor;
}
/** Whether an object is large enough on the screen for its name, as on the 2D map. Places have no size. */
function hasRoomForName3D({list, span, aspect}, away, height) {
  if (!list || list === 'towns') return true;
  const pixels = span / pixelAt3D(away);
  return pixels >= (list === 'placed' ? PLACED_NAME_PX : height * aspect);
}
i18nHooks.push(() => (sceneNames.revision = -1)); // names of biomes are words of the page
