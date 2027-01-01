/* ================= Signs: built-in, made of layers, and which object has which ================= */
// A sign is a list of layers: shapes, signs of places and pictures. A flag or a coat of arms is such a list too. Pictures
// are kept once for the project, by the hash of their content; the document and the steps of its history hold only the hash.

/**
 * @typedef {object} SignLayer
 * @property {string} shape of SIGN_SHAPES, `place:castle` for a built-in sign, or `picture`
 * @property {string} [colour] @property {string} [line] colour of the outline, none without it
 * @property {number} x @property {number} y −1…1 from the middle
 * @property {number} size 1 fills the sign @property {number} turn degrees
 * @property {string} [picture] hash of the content
 * @typedef {{id: string, name: string, layers: SignLayer[]}} Sign
 *
 * @typedef {object} SignRule which objects get a sign by themselves; the first fitting rule wins
 * @property {string} id @property {string} type `list` or `list:type` @property {string} sign id of a sign, `place:…` or ''
 * @property {''|'map'|'scene'} view @property {number[]} [zoom] per cent of the 2D map
 * @property {{key: string, test: string, value: string}} [prop]
 */

const MAX_SIGNS = 200;
const MAX_SIGN_LAYERS = 24;
const MAX_SIGN_RULES = 60;
const PLACE_SIGN = 'place:';

/** Outlines in a square from −1 to 1. @type {Record<string, {name: string, draw: (c: CanvasRenderingContext2D) => void}>} */
const SIGN_SHAPES = {
  circle: {name: 'Круг', draw: (c) => c.arc(0, 0, 1, 0, Math.PI * 2)},
  square: {name: 'Квадрат', draw: (c) => c.rect(-1, -1, 2, 2)},
  shield: {
    name: 'Щит',
    draw(c) {
      c.moveTo(-0.85, -1);
      c.lineTo(0.85, -1);
      c.lineTo(0.85, 0.05);
      c.quadraticCurveTo(0.8, 0.7, 0, 1);
      c.quadraticCurveTo(-0.8, 0.7, -0.85, 0.05);
      c.closePath();
    },
  },
  diamond: {name: 'Ромб', draw: (c) => signOutline(c, [0, -1, 1, 0, 0, 1, -1, 0])},
  triangle: {name: 'Треугольник', draw: (c) => signOutline(c, [0, -1, 1, 0.9, -1, 0.9])},
  star: {
    name: 'Звезда',
    draw: (c) =>
      signOutline(
        c,
        Array.from({length: 10}, (_, k) => {
          const radius = k % 2 ? 0.42 : 1;
          const angle = -Math.PI / 2 + (k * Math.PI) / 5;
          return [Math.cos(angle) * radius, Math.sin(angle) * radius];
        }).flat(),
      ),
  },
  cross: {
    name: 'Крест',
    draw(c) {
      c.rect(-0.25, -1, 0.5, 2);
      c.rect(-1, -0.25, 2, 0.5);
    },
  },
  beam: {name: 'Полоса', draw: (c) => c.rect(-1, -0.28, 2, 0.56)},
  half: {name: 'Половина', draw: (c) => c.rect(-1, -1, 1, 2)},
  crescent: {
    name: 'Полумесяц',
    draw(c) {
      c.arc(0, 0, 1, 0.9, Math.PI * 2 - 0.9);
      c.arc(0.42, 0, 0.8, Math.PI * 2 - 1.35, 1.35, true);
      c.closePath();
    },
  },
  banner: {
    name: 'Полотнище',
    draw: (c) => signOutline(c, [-1, -0.7, 1, -0.7, 0.7, 0, 1, 0.7, -1, 0.7]),
  },
  cloth: {name: 'Флаг', draw: (c) => c.rect(-1, -0.66, 2, 1.32)},
  pole: {name: 'Древко', draw: (c) => c.rect(-0.07, -1, 0.14, 2)},
  ring: {
    name: 'Кольцо',
    draw(c) {
      c.arc(0, 0, 1, 0, Math.PI * 2);
      c.moveTo(0.68, 0);
      c.arc(0, 0, 0.68, 0, Math.PI * 2, true);
    },
  },
};
function signOutline(c, flat) {
  for (let k = 0; k < flat.length; k += 2) c.lineTo(flat[k], flat[k + 1]);
  c.closePath();
}

/** Where a new sign starts from. */
const SIGN_STARTS = {
  plain: {
    name: 'Знак на круге',
    layers: [
      ['circle', '#1b282c', 1],
      ['star', '#ffffff', 0.6],
    ],
  },
  arms: {
    name: 'Герб',
    layers: [
      ...[
        ['shield', '#8f2f2a', 1, '#f0d9a0'],
        ['beam', '#f0d9a0', 0.84],
      ],
      [`${PLACE_SIGN}castle`, '#24313a', 0.42],
    ],
  },
  flag: {
    name: 'Флаг',
    layers: [
      ['pole', '#4a3626', 1, '', -0.86],
      ['cloth', '#2e6fb3', 0.9, '#1b282c', 0.1, -0.35],
      ['star', '#ffffff', 0.36, '', 0.1, -0.35],
    ],
  },
};
const layersOfStart = (id) =>
  SIGN_STARTS[id].layers.map(([shape, colour, size, line = '', x = 0, y = 0]) => ({
    ...{shape, colour, size, x, y, turn: 0},
    ...(line && {line}),
  }));

/* ---------- what the map has ---------- */

const signsOf = (doc = active) => doc?.appearance?.signs || [];
const signRules = (doc = active) => doc?.appearance?.signRules || [];
const signById = (id) => signsOf().find((sign) => sign.id === id) || null;
const placeSignName = (id) =>
  tr(POI_TYPES.find((type) => type.id === id.slice(PLACE_SIGN.length))?.name || 'Знак');

/** Who has given an object its sign. @returns {{id: string, from: 'own'|'rule'|'type'}} an empty id: it has none */
function signOfRecord(list, record, viewId = 'map') {
  if (record.ownSign) return {id: record.ownSign, from: 'own'};
  const rule = signRules().find((one) => isSignRuleFor(one, list, record, viewId));
  if (rule) return {id: rule.sign, from: 'rule'};
  const isPlace = list === 'pois' && record.type !== 'label';
  return {id: isPlace ? PLACE_SIGN + record.type : '', from: 'type'};
}
function isSignRuleFor({type, view: ofView, zoom, prop}, list, record, viewId) {
  if (!isOfType(type, list, record)) return false;
  if (ofView && ofView !== viewId) return false;
  if (zoom && viewId === 'map' && !shareInRange(cam.zoom * 100, zoom, 0)) return false;
  return !prop || keepsProp(prop, record);
}
/** Signs that the map names and does not have. @returns {string[]} */
const lostSigns = () => {
  const isLost = (id) => id && !id.startsWith(PLACE_SIGN) && !signById(id);
  const named = [
    ...activeRefs().map(({record}) => record.ownSign),
    ...signRules().map(({sign}) => sign),
  ];
  return [...new Set(named.filter(isLost))];
};

/** A region begins with the local look of its part of the world. The style of the world is shared and is not copied. */
function copyLocalLook(world, region) {
  const isThere = ({kind, id}) =>
    kind === 'area' ? region.zones.some(({uid}) => uid === id) : kind !== 'mask'; // masks stay in the world
  const {signs, signRules: bySign} = world.appearance;
  const rules = lookRules(world).filter(({scope}) => isThere(scope));
  setAppearance(structuredClone({rules, signs, signRules: bySign}), region);
}
/** Objects carried from the other map keep their own signs: the ones that are missing here come along. */
function bringSigns(doc, other) {
  const known = new Set(signsOf(doc).map(({id}) => id));
  const named = new Set(NAMED_LISTS.flatMap((list) => doc[list].map(({ownSign}) => ownSign)));
  const missing = signsOf(other).filter(({id}) => named.has(id) && !known.has(id));
  const room = MAX_SIGNS - known.size;
  if (missing.length && room > 0)
    setAppearance({signs: [...signsOf(doc), ...structuredClone(missing.slice(0, room))]}, doc);
}

/* ---------- pictures ---------- */

/** Everything that the session has seen; nothing leaves it, or undo would lose a picture. @type {Map<string, string>} */
const signPictures = new Map();
/** @type {Map<string, {image: HTMLImageElement, isReady: boolean}>} */
const signImages = new Map();

function keepSignPicture(url) {
  const hash = `${url.length.toString(36)}-${textHash(url)}`;
  signPictures.set(hash, url);
  return hash;
}
/** @returns {?HTMLImageElement} null while it is being decoded or when it is missing */
function signImage(hash) {
  const url = signPictures.get(hash);
  if (!url) return null;
  if (!signImages.has(hash)) {
    const entry = {image: new Image(), isReady: false};
    signImages.set(hash, entry);
    entry.image.onload = () => {
      entry.isReady = true;
      namesChanged();
      renderResources();
    };
    entry.image.src = url;
  }
  const {image, isReady} = signImages.get(hash);
  return isReady ? image : null;
}

const MAX_SIGN_BYTES = 200000; // a picture of SIGN_SIDE pixels
const isSignPicture = (url) =>
  typeof url === 'string' &&
  url.length <= MAX_SIGN_BYTES &&
  /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(url);
/** Pictures of a stored project or of the library. @returns {Record<string, string>} */
function readSignPictures(raw) {
  if (!isPlainRecord(raw)) return null;
  const good = Object.entries(raw).filter(([, url]) => isSignPicture(url));
  for (const [hash, url] of good) signPictures.set(hash, url);
  return Object.fromEntries(good);
}
const picturesIn = (layers) => layers.map(({picture}) => picture).filter(Boolean);
/**
 * The pictures that go into a saved project: those of its maps and of the steps that undo can still reach.
 * @returns {Record<string, string>}
 */
function signPicturesToSave() {
  const needed = new Set(
    projectDocs().flatMap((doc) => signsOf(doc).flatMap(({layers}) => picturesIn(layers))),
  );
  for (const doc of projectDocs())
    if (histories.has(doc))
      for (const {patch, snapshot} of allSteps(historyOf(doc))) {
        const text = (patch || snapshot)?.objects?.appearance;
        if (!text) continue;
        for (const [, hash] of text.matchAll(/"picture":"([^"]+)"/g)) needed.add(hash);
      }
  return Object.fromEntries(
    [...needed]
      .filter((hash) => signPictures.has(hash))
      .map((hash) => [hash, signPictures.get(hash)]),
  );
}

/* ---------- drawing ---------- */

/** @typedef {{size: number, plate: string, plateColour: string, ink: string}} SignLook */
/** @param {?Ref} ref @returns {SignLook} */
const signLook = (ref) => ({
  size: lookValue(ref, 'signs.size'),
  plate: lookValue(ref, 'signs.plate'),
  plateColour: lookValue(ref, 'signs.plateColour'),
  ink: lookValue(ref, 'signs.ink'),
});
const SIGN_HALF = 6; // px: half of a built-in sign on the map
const PLATE_SHAPES = {round: 'circle', square: 'square', shield: 'shield'};
/** Half of the height of a sign with its plate, px. */
function signReach(id, {size, plate}) {
  if (!id) return 0;
  const isBuiltIn = id.startsWith(PLACE_SIGN);
  return SIGN_HALF * size * (isBuiltIn ? (PLATE_SHAPES[plate] ? 1.9 : 1) : 2);
}

/**
 * @param {CanvasRenderingContext2D} c @param {string} id @param {number[]} at @param {SignLook} look
 * @param {{isMarked?: boolean, scale?: number}} [options]
 */
function paintSign(c, id, at, look, {isMarked = false, scale = 1} = {}) {
  const half = SIGN_HALF * look.size * scale;
  c.save();
  c.setLineDash([]);
  if (id.startsWith(PLACE_SIGN))
    paintPlaceSign(c, id.slice(PLACE_SIGN.length), at, half, look, isMarked);
  else {
    const sign = signById(id);
    if (sign) paintSignLayers(c, sign.layers, at, half * 2, isMarked);
    else paintLostSign(c, at, half);
  }
  c.restore();
}
function paintPlaceSign(c, type, [x, y], half, {plate, plateColour, ink}, isMarked) {
  const colour = isMarked ? MAPCOL.sel : ink;
  if (PLATE_SHAPES[plate]) {
    const reach = half * 1.9;
    c.save();
    c.translate(x, y);
    c.scale(reach, reach);
    c.beginPath();
    SIGN_SHAPES[PLATE_SHAPES[plate]].draw(c);
    c.fillStyle = plateColour;
    c.fill();
    c.lineWidth = 1.5 / reach;
    c.strokeStyle = isMarked ? MAPCOL.sel : 'rgba(255,255,255,.8)';
    c.stroke();
    c.restore();
  }
  poiGlyph(c, type, x, y, half);
  if (!PLATE_SHAPES[plate]) {
    c.lineWidth = 3.5;
    c.strokeStyle = 'rgba(255,255,255,.9)';
    c.stroke();
  }
  if (!NOFILL.has(type)) {
    c.fillStyle = colour;
    c.fill();
  }
  c.lineWidth = 1.5;
  c.strokeStyle = colour;
  c.stroke();
}
function paintLostSign(c, [x, y], half) {
  c.setLineDash([2, 2]);
  c.lineWidth = 2;
  c.strokeStyle = '#d21f9b';
  c.fillStyle = 'rgba(255,255,255,.85)';
  c.beginPath();
  c.rect(x - half, y - half, half * 2, half * 2);
  c.fill();
  c.stroke();
  c.fillStyle = '#d21f9b';
  c.font = `700 ${Math.round(half * 1.7)}px ${NARROW_FACE}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('?', x, y + 1);
}
/** @param {SignLayer[]} layers the lowest first @param {number} half px */
function paintSignLayers(c, layers, [x, y], half, isMarked = false) {
  for (const layer of layers) {
    c.save();
    c.translate(x + layer.x * half, y + layer.y * half);
    c.rotate((layer.turn * Math.PI) / 180);
    paintSignLayer(c, layer, half * layer.size);
    c.restore();
  }
  if (!isMarked) return;
  c.lineWidth = 2;
  c.strokeStyle = MAPCOL.sel;
  c.strokeRect(x - half - 3, y - half - 3, half * 2 + 6, half * 2 + 6);
}
function paintSignLayer(c, {shape, colour, line, picture}, half) {
  if (shape === 'picture') {
    const image = signImage(picture);
    if (image) c.drawImage(image, -half, -half, half * 2, half * 2);
    else if (!signPictures.has(picture)) paintLostSign(c, [0, 0], half);
    return;
  }
  if (shape.startsWith(PLACE_SIGN)) {
    const type = shape.slice(PLACE_SIGN.length);
    poiGlyph(c, type, 0, 0, half);
    c.fillStyle = c.strokeStyle = colour;
    if (!NOFILL.has(type)) c.fill();
    c.lineWidth = Math.max(1, half * 0.12);
    c.stroke();
    return;
  }
  c.scale(half, half);
  c.beginPath();
  SIGN_SHAPES[shape].draw(c);
  c.fillStyle = colour;
  c.fill('evenodd');
  if (!line) return;
  c.lineWidth = Math.min(0.2, 1.4 / Math.max(half, 1));
  c.strokeStyle = line;
  c.stroke();
}
/** A sign in the middle of a canvas, for lists. */
function signPreview(canvas, id) {
  const look = {...signLook(null), size: 1};
  const scale = Math.min(canvas.width, canvas.height) / (id.startsWith(PLACE_SIGN) ? 30 : 34);
  paintSign(canvas.getContext('2d'), id, [canvas.width / 2, canvas.height / 2], look, {scale});
}

/* ---------- reading ---------- */

const isHash = (text) => typeof text === 'string' && /^[\w-]{3,40}$/.test(text);
const isLayerShape = (shape) =>
  isAmong(SIGN_SHAPES, shape) ||
  shape === 'picture' ||
  (typeof shape === 'string' &&
    shape.startsWith(PLACE_SIGN) &&
    POI_TYPES.some(({id}) => id === shape.slice(PLACE_SIGN.length)));
/** @returns {?SignLayer} */
function readSignLayer(raw) {
  if (!isPlainRecord(raw) || !isLayerShape(raw.shape)) return null;
  if (raw.shape === 'picture' && !isHash(raw.picture)) return null;
  const number = (value, least, most, usual) =>
    Number.isFinite(value) ? clamp(value, least, most) : usual;
  return {
    shape: raw.shape,
    ...(raw.shape === 'picture'
      ? {picture: raw.picture}
      : {colour: isColour(raw.colour) ? raw.colour : '#1b282c'}),
    ...(isColour(raw.line) && {line: raw.line}),
    ...{x: number(raw.x, -1, 1, 0), y: number(raw.y, -1, 1, 0)},
    ...{size: number(raw.size, 0.05, 2, 1), turn: number(raw.turn, -180, 180, 0)},
  };
}
function readSignLayers(raw) {
  return (Array.isArray(raw) ? raw : [])
    .slice(0, MAX_SIGN_LAYERS)
    .map(readSignLayer)
    .filter(Boolean);
}
/** @returns {?Sign} */
function readSign(raw) {
  if (!isPlainRecord(raw) || !isStructureId(raw.id)) return null;
  const layers = readSignLayers(raw.layers);
  return layers.length ? {id: raw.id, name: cutText(raw.name, 80), layers} : null;
}
/** @returns {?SignRule} */
function readSignRule(raw) {
  if (!isPlainRecord(raw) || !isStructureId(raw.id) || typeof raw.type !== 'string') return null;
  if (!NAMED_LISTS.includes(raw.type.split(':')[0]) || typeof raw.sign !== 'string') return null;
  const rule = {
    ...{id: raw.id, type: raw.type.slice(0, 60), sign: raw.sign.slice(0, 60)},
    view: ['map', 'scene'].includes(raw.view) ? raw.view : '',
  };
  if (isRange(raw.zoom)) rule.zoom = raw.zoom.map(Number);
  const {prop} = raw;
  if (isPlainRecord(prop) && PROP_TESTS[prop.test] && typeof prop.key === 'string')
    rule.prop = {
      ...{key: prop.key.slice(0, 40), test: prop.test},
      value: String(prop.value ?? '').slice(0, 80),
    };
  return rule;
}
const isSignId = (id) =>
  typeof id === 'string' && (id.startsWith(PLACE_SIGN) ? isLayerShape(id) : isStructureId(id));
