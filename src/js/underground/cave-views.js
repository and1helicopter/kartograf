/* ================= Quick views of the caves: X-ray, a cut at a height, a vertical section, one route, a look from inside ================= */
// All of it is only how the workspace shows the map: nothing of it is stored and nothing changes.

const CAVE_VIEWS = {
  xray: 'Рентген',
  height: 'Срез по высоте',
  section: 'Вертикальный разрез',
};
/** `height`: metres, null until the first cut; `angle` in degrees from the north, `shift` in parts of the map */
const caveView = {mode: 'xray', height: null, angle: 0, shift: 0, isAlone: false};

const isCaveShown = (i) => !caveView.isAlone || caveIndex < 0 || i === caveIndex;
const isCaveCut = () => space === 'caves' && !WALK.isOn && caveView.mode !== 'xray';

/** @returns {{across: number[], along: number[], at: number}} the plane in metres from the centre of the map */
function sectionPlane() {
  const turn = (caveView.angle * Math.PI) / 180;
  return {
    across: [Math.cos(turn), Math.sin(turn)],
    along: [Math.sin(turn), -Math.cos(turn)],
    at: caveView.shift * meta.km * 1000,
  };
}
/** Called before every picture of the scene. What lies over the cut or before the section is not drawn. */
function cutSceneForCaves() {
  const {THREE, renderer} = T3;
  if (!isCaveCut() || !built) {
    if (renderer.clippingPlanes.length) renderer.clippingPlanes = [];
    return;
  }
  const plane = new THREE.Plane();
  if (caveView.mode === 'height') {
    const level = (heightOfCut() - built.baseH) * built.upm * vExag();
    plane.set(new THREE.Vector3(0, -1, 0), level);
  } else {
    const {across, at} = sectionPlane();
    plane.set(new THREE.Vector3(-across[0], 0, -across[1]), at / meta.km);
  }
  renderer.clippingPlanes = [plane];
}
const heightOfCut = () => caveView.height ?? Math.round((built.low + built.high) / 2);

function setCaveView(changes) {
  Object.assign(caveView, changes);
  need3D = true;
  drawCaves3D();
  renderCavePanel();
}

/* ---------- the panel ---------- */

function caveViewControls() {
  const box = makeElement('div', 'stack');
  const modes = Object.entries(CAVE_VIEWS).map(([mode, name]) =>
    cardButton(`caveView-${mode}`, name, () => setCaveView({mode}), {isOn: caveView.mode === mode}),
  );
  const alone = makeElement('label', 'check');
  const tick = document.createElement('input');
  Object.assign(tick, {type: 'checkbox', id: 'caveAlone', checked: caveView.isAlone});
  tick.onchange = () => setCaveView({isAlone: tick.checked});
  alone.append(tick, ' Только выбранный маршрут');
  box.append(makeElement('h3', '', 'Вид'), buttonRow(...modes), alone);
  if (caveView.mode === 'height' && built) {
    const lowest = active.caves.flatMap((c) => c.points.map(caveHeight));
    const least = Math.floor(Math.min(built.low, ...lowest));
    const range = {least, most: Math.ceil(built.high), step: 1};
    box.append(...cutSlider('caveCut', 'Высота среза, м', heightOfCut(), range, 'height'));
  }
  if (caveView.mode === 'section') {
    const canvas = document.createElement('canvas');
    Object.assign(canvas, {id: 'caveSection', width: 500, height: 190});
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Разрез рельефа и туннелей');
    const turns = {least: 0, most: 359, step: 1};
    const shifts = {least: -50, most: 50, step: 0.1};
    box.append(
      ...cutSlider('caveAngle', 'Поворот плоскости, °', caveView.angle, turns, 'angle'),
      ...cutSlider('caveShift', 'Сдвиг плоскости, %', caveView.shift * 100, shifts, 'shift'),
      canvas,
      hintLine('Зелёная линия — рельеф, жёлтые контуры — туннели, голубая — уровень моря.'),
    );
    drawCaveSection(canvas);
  }
  return box;
}
/** A slider and a number for one value of the view; both work while they move. */
function cutSlider(id, name, value, {least, most, step}, key) {
  const inputs = ['range', 'number'].map((type) => {
    const input = document.createElement('input');
    Object.assign(input, {type, min: least, max: most, step});
    input.value = +value.toFixed(1);
    return input;
  });
  const [slider, number] = inputs;
  for (const input of inputs)
    input.oninput = () => {
      const next = parseFloat(input.value);
      if (!Number.isFinite(next)) return;
      (input === slider ? number : slider).value = next;
      caveView[key] = clamp(next, least, most) / (key === 'shift' ? 100 : 1);
      need3D = true;
      if ($('caveSection')) drawCaveSection($('caveSection'));
    };
  slider.setAttribute('aria-label', name);
  return [labelledField(id, name, number), slider];
}

/* ---------- the section in the panel ---------- */

/** Where the plane cuts the wall of a tube. @returns {number[][][]} pieces of two points: metres along the plane, height */
function sectionOfTube({position, index, origin}, {across, along, at}) {
  const pieces = [];
  const place = (i) => {
    const x = position[i * 3] + origin[0];
    const z = position[i * 3 + 2] + origin[2];
    return {
      away: x * across[0] + z * across[1] - at,
      way: x * along[0] + z * along[1],
      height: position[i * 3 + 1] + origin[1],
    };
  };
  for (let k = 0; k < index.length; k += 3) {
    const corners = [place(index[k]), place(index[k + 1]), place(index[k + 2])];
    const cuts = [];
    corners.forEach((one, i) => {
      const other = corners[(i + 1) % 3];
      if (one.away < 0 === other.away < 0) return;
      const t = one.away / (one.away - other.away);
      cuts.push([lerp(one.way, other.way, t), lerp(one.height, other.height, t)]);
    });
    if (cuts.length === 2) pieces.push(cuts);
  }
  return pieces;
}
/** The ground over the plane from one edge of the map to the other. @returns {number[][]} */
function sectionOfGround({across, along, at}) {
  const half = meta.km * 500;
  const line = [];
  const steps = 600;
  for (let k = 0; k <= steps; k++) {
    const way = (k / steps - 0.5) * 2 * half * Math.SQRT2;
    const x = across[0] * at + along[0] * way;
    const z = across[1] * at + along[1] * way;
    if (Math.abs(x) < half && Math.abs(z) < half) line.push([way, boreGround(x, z)]);
  }
  return line;
}
function drawCaveSection(canvas) {
  const g = canvas.getContext('2d');
  const {width, height} = canvas;
  g.clearRect(0, 0, width, height);
  const plane = sectionPlane();
  const ground = built ? sectionOfGround(plane) : [];
  if (ground.length < 2) return;
  const tubes = active.caves.flatMap((c, i) => {
    const solid = isCaveShown(i) && BORES.solids.get(boreKey(c));
    return solid ? sectionOfTube(solid.shape, plane) : [];
  });
  const heights = [...ground.map(([, h]) => h), ...tubes.map(([[, h]]) => h)];
  const low = heights.reduce((a, b) => Math.min(a, b));
  const high = heights.reduce((a, b) => Math.max(a, b));
  const [from, to] = [ground[0][0], ground.at(-1)[0]];
  const X = (way) => 6 + ((way - from) / (to - from)) * (width - 12);
  const Y = (h) => height - 22 - ((h - low) / Math.max(1, high - low)) * (height - 34);
  const line = (points, colour, thick) => {
    g.beginPath();
    points.forEach(([way, h], k) => (k ? g.lineTo(X(way), Y(h)) : g.moveTo(X(way), Y(h))));
    g.strokeStyle = colour;
    g.lineWidth = thick;
    g.stroke();
  };
  const sea = seaLevel();
  if (sea > low && sea < high)
    line(
      [from, to].map((way) => [way, sea]),
      '#4aa3df',
      1,
    );
  line(ground, '#7fc79d', 2.5);
  for (const piece of tubes) line(piece, '#f9ce86', 2);
  g.fillStyle = '#b9c6c2';
  g.font = '13px sans-serif';
  g.fillText(
    `${Math.round(low)}…${Math.round(high)} ${tr('м')} · ${fmtLen(to - from)}`,
    6,
    height - 5,
  );
}

/* ---------- from inside ---------- */

/** Starts a walk on the floor of a tunnel at one of its points. */
function lookFromInside(c, p) {
  const [x, height, z] = boreRoute({...c, points: [p]}).points[0];
  startWalk((p.x * N) / 1000, (p.y * N) / 1000, height);
  if (!WALK.isOn) return;
  Object.assign(WALK, {x, z});
  lookUpBores();
  const bores = [...BORES.solids.values()].map(({bore}) => bore);
  const inside = boreAround(bores, x, height, z);
  if (!inside) {
    toast('У этой точки нет места внутри: прогулка начата на поверхности');
    return;
  }
  const standing = {isFlying: false, isHovering: false, isStanding: true, isInside: true};
  Object.assign(WALK, standing, {y: toShown(inside.floor)});
  applyOrbit();
}
