/* ================= Plants in 3D: shapes of the species ================= */
// Trees are built from tapered stems and from cards with a picture of a twig. The picture holds no
// colour, only tone and cover, so one set serves all species. Sizes are metres of a plant of scale 1;
// crown: half its width and where it begins, as a share of the height, for the crosshair.
const PLANT_KINDS = [
  {
    id: 'conifer',
    height: 21,
    build: buildConifer,
    twig: 1,
    leaf: [0.021, 0.04, 0.02],
    crown: [2.9, 0.12],
  },
  {
    id: 'broadleaf',
    height: 17,
    build: buildBroadleaf,
    twig: 0,
    leaf: [0.04, 0.064, 0.018],
    crown: [4.7, 0.36],
  },
  {
    id: 'palm',
    height: 13,
    build: buildPalm,
    twig: 2,
    leaf: [0.055, 0.084, 0.024],
    crown: [3.2, 0.7],
  },
  {
    id: 'acacia',
    height: 9,
    build: buildAcacia,
    twig: 3,
    leaf: [0.062, 0.076, 0.03],
    crown: [4, 0.72],
  },
  {
    id: 'shrub',
    height: 1.7,
    build: buildShrub,
    twig: 3,
    leaf: [0.044, 0.062, 0.022],
    crown: [0.8, 0.1],
  },
];
const SHRUB_KIND = 4;
const PLANT_VARIANTS = 3; // shapes per species; each plant is stretched and leans in its own way too
const TWIG_SIDE = 512; // texels of one picture; they stand in a grid of 2×2

/** Collects the vertices of one plant. */
function plantSketch() {
  const lists = {position: [], normal: [], uv: [], leaf: []};
  const corner = (p, n, u, v, leaf) => {
    lists.position.push(...p);
    lists.normal.push(...n);
    lists.uv.push(u, v);
    lists.leaf.push(leaf[0], leaf[1]);
  };
  return {
    lists,
    /** A tube along points {at, r}; leaf 0 marks bark. */
    stem(points, sides, shade = 1) {
      const rings = points.map(({at, r}, j) => {
        const before = points[Math.max(0, j - 1)].at,
          after = points[Math.min(points.length - 1, j + 1)].at,
          way = unit3(minus3(after, before));
        const across = unit3(cross3(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])),
          along = cross3(across, way);
        return Array.from({length: sides + 1}, (_, k) => {
          const angle = (k / sides) * Math.PI * 2,
            n = across.map((v, axis) => v * Math.cos(angle) + along[axis] * Math.sin(angle));
          return {p: at.map((v, axis) => v + n[axis] * r), n, u: k / sides, v: at[1]};
        });
      });
      for (let j = 1; j < points.length; j++)
        for (let k = 0; k < sides; k++) {
          const [a, b, c, d] = [rings[j - 1][k], rings[j - 1][k + 1], rings[j][k], rings[j][k + 1]];
          for (const q of [a, c, b, b, c, d]) corner(q.p, q.n, q.u, q.v * 0.25, [0, shade]);
        }
    },
    /** A picture of a twig between two half axes; `light` is the normal it is lit by. */
    card(centre, across, along, light, twig, shade) {
      const at = (s, t) => centre.map((v, axis) => v + across[axis] * s + along[axis] * t);
      const u0 = (twig % 2) * 0.5,
        v0 = (twig >> 1) * 0.5;
      for (const [s, t] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ])
        corner(at(s, t), light, u0 + (s + 1) * 0.25, v0 + (t + 1) * 0.25, [1, shade]);
    },
  };
}

const scaled3 = (v, k) => v.map((x) => x * k);
const turnedBy = (angle, length = 1) => [Math.cos(angle) * length, 0, Math.sin(angle) * length];

function randomWay(random) {
  const y = random() * 2 - 1,
    angle = random() * Math.PI * 2,
    flat = Math.sqrt(1 - y * y);
  return [Math.cos(angle) * flat, y, Math.sin(angle) * flat];
}

/** Twigs over the surface of a rounded mass of leaves. */
function leafMass(sketch, random, {at, size, count, card, twig, heart, flatness = 0}) {
  sketch.mass?.({at, size, heart}); // a family of solid crowns, see plant-families.js
  for (let k = 0; k < count; k++) {
    const way = randomWay(random);
    if (way[1] < -0.7) way[1] *= 0.6; // less grows on the underside
    const depth = 0.55 + 0.5 * Math.sqrt(random()),
      centre = at.map((v, axis) => v + way[axis] * size[axis] * depth);
    // facing outwards, tilted by chance: neither a sphere nor a heap
    const wild = randomWay(random),
      face = unit3(way.map((v, axis) => v * 0.8 + wild[axis] + (axis === 1 ? flatness : 0)));
    const across = unit3(cross3(face, randomWay(random))),
      along = cross3(face, across),
      half = card * (0.75 + 0.5 * random());
    const out = unit3(centre.map((v, axis) => v - heart[axis])),
      light = unit3(out.map((v, axis) => v * 0.75 + way[axis] * 0.5 + wild[axis] * 0.18));
    const shade = clamp(0.45 + 0.65 * (depth - 0.5) + 0.3 * light[1], 0.3, 1);
    sketch.card(centre, scaled3(across, half), scaled3(along, half), light, twig, shade);
  }
}

/** A stem from one point to another, bent by chance. */
function limb(sketch, random, from, to, r0, r1, sides = 4) {
  const bend = Math.hypot(...minus3(to, from)) * 0.09,
    middle = from.map((v, axis) => lerp(v, to[axis], 0.5) + (random() - 0.5) * 2 * bend);
  sketch.stem(
    [
      {at: from, r: r0},
      {at: middle, r: (r0 + r1) / 2},
      {at: to, r: r1},
    ],
    sides,
    0.5,
  );
}

const LIMBS = 11; // of a broadleaf tree

/** The trunk goes on into the crown; the limbs leave it one above the other and end in leaves. */
function buildBroadleaf(sketch, random, {height, twig}) {
  const lean = turnedBy(random() * 6.3, 0.3 + 0.5 * random()),
    sway = turnedBy(random() * 6.3, 0.22),
    top = height * 0.8;
  const trunkAt = (y) => {
    const t = Math.max(0, y / top),
      bend = Math.sin(t * 5);
    return [lean[0] * t * t + sway[0] * bend, y, lean[2] * t * t + sway[2] * bend];
  };
  const trunkRadius = (y) => 0.03 + 0.16 * (1 - y / top) ** 0.8;
  const trunk = [-0.8, 0.02, 0.5].map((y, k) => ({at: trunkAt(y), r: [0.36, 0.26, 0.2][k]}));
  for (let k = 1; k <= 6; k++) {
    const y = (top * k) / 6;
    trunk.push({at: trunkAt(y), r: trunkRadius(y)});
  }
  sketch.stem(trunk, 8);
  const heart = trunkAt(height * 0.52);
  const leaves = (at, width, count) =>
    leafMass(sketch, random, {
      at,
      size: [width, width * 0.78, width],
      count,
      card: 0.66,
      twig,
      heart,
    });
  const turn = random() * 6.3;
  for (let k = 0; k < LIMBS; k++) {
    const t = k / (LIMBS - 1),
      from = height * (0.27 + 0.42 * t + 0.05 * (random() - 0.5)),
      length = height * lerp(0.32, 0.17, t) * (0.75 + 0.45 * random());
    growLimb(sketch, random, {
      from: trunkAt(from),
      angle: turn + k * 2.4 + 0.5 * random(),
      rise: lerp(0.2, 0.75, t) + 0.3 * random(),
      length,
      radius: trunkRadius(from) * 0.5,
      leaves,
    });
  }
  leaves(trunkAt(height * 0.8), 1.7, 26);
  leaves(trunkAt(height * 0.9), 1.2, 16);
}

/** A curved limb that turns upwards, with a fork, and leaves around its outer half. */
function growLimb(sketch, random, {from, angle, rise, length, radius, leaves}) {
  const points = [{at: from, r: radius}],
    steps = 4,
    curl = (random() - 0.5) * 0.5;
  for (let k = 1; k <= steps; k++) {
    const slope = rise + 0.16 * k + 0.25 * (random() - 0.5),
      way = turnedBy(angle + curl * k, (Math.cos(slope) * length) / steps);
    way[1] = (Math.sin(slope) * length) / steps;
    const {at} = points.at(-1);
    points.push({at: at.map((v, axis) => v + way[axis]), r: lerp(radius, 0.014, k / steps)});
  }
  sketch.stem(points, 5, 0.75);
  leaves(points[4].at, 1.25 + 0.45 * random(), 24);
  leaves(points[3].at, 1.1 + 0.4 * random(), 15);
  const side = random() < 0.5 ? -1 : 1,
    fork = points[2],
    reach = length * (0.3 + 0.15 * random()),
    way = turnedBy(angle + side * 0.95, reach);
  way[1] = reach * (0.25 + 0.5 * random());
  const tip = fork.at.map((v, axis) => v + way[axis]);
  limb(sketch, random, fork.at, tip, fork.r * 0.7, 0.012);
  leaves(tip, 1.1 + 0.4 * random(), 17);
}

function buildConifer(sketch, random, {height, twig}) {
  sketch.stem(
    [
      {at: [0, -0.8, 0], r: 0.3},
      {at: [0, 0.5, 0], r: 0.19},
      {at: [0, height * 0.5, 0], r: 0.12},
      {at: [0, height * 0.97, 0], r: 0.03},
    ],
    6,
  );
  const levels = 19;
  for (let level = 0; level < levels; level++) {
    const t = level / (levels - 1),
      y = height * (0.13 + 0.84 * t ** 0.92);
    const reach = (3.5 * (1 - t) ** 0.85 + 0.32) * (0.85 + 0.3 * random()),
      count = t > 0.85 ? 4 : 6,
      turn = random() * 6;
    for (let k = 0; k < count; k++) {
      const angle = turn + ((k + 0.5 * random()) * Math.PI * 2) / count,
        length = reach * (0.8 + 0.35 * random()),
        droop = lerp(0.42, -0.35, t) + 0.15 * (random() - 0.5);
      const out = turnedBy(angle, length / 2);
      out[1] = (-droop * length) / 2;
      const centre = [out[0], y + out[1], out[2]],
        aside = turnedBy(angle + Math.PI / 2, length * 0.36 + 0.12);
      const light = unit3([out[0], 0.42 * length, out[2]]),
        shade = 0.62 + 0.38 * t;
      // one flat spray and one hanging from it: a branch has a body from every side
      sketch.card(centre, aside, out, light, twig, shade);
      const hang = [aside[0] * 0.35, -length * 0.2 - 0.12, aside[2] * 0.35];
      sketch.card([centre[0], centre[1] - 0.12, centre[2]], hang, out, light, twig, shade * 0.8);
    }
  }
}

function buildPalm(sketch, random, {height, twig}) {
  const lean = turnedBy(random() * 6, 1.4 + random()),
    crown = height * 0.8,
    points = [];
  for (let k = 0; k <= 7; k++) {
    const t = k / 7;
    points.push({
      at: [lean[0] * t * t, lerp(-0.6, crown, t), lean[2] * t * t],
      r: k ? 0.17 : 0.3,
    });
  }
  sketch.stem(points, 7);
  const hub = points[7].at,
    fronds = 19;
  for (let k = 0; k < fronds; k++) {
    const angle = k * 2.4 + random() * 0.3,
      rise = 0.95 - (1.25 * k) / fronds,
      length = 3.8 + random();
    let from = hub.slice();
    // three pieces along the frond, each falling more than the one before
    for (let piece = 0; piece < 3; piece++) {
      const way = turnedBy(angle, length / 3);
      way[1] = (rise - piece * 0.75) * (length / 3);
      const to = from.map((v, axis) => v + way[axis]),
        side = turnedBy(angle + Math.PI / 2, [0.75, 0.85, 0.5][piece]);
      for (const sign of [-1, 1]) {
        const half = scaled3(side, sign / 2),
          centre = from.map((v, axis) => (v + to[axis]) / 2 + half[axis]);
        centre[1] -= 0.16;
        const along = scaled3(way, 0.52),
          across = [half[0], half[1] - 0.17, half[2]],
          light = unit3([way[0] * 0.3, 1, way[2] * 0.3]);
        sketch.card(centre, across, along, light, twig, 0.7 + 0.3 * random());
      }
      from = to;
    }
  }
}

function buildAcacia(sketch, random, {height, twig}) {
  const fork = [0.2, height * 0.24, 0.1],
    heart = [0, height * 0.45, 0];
  sketch.stem(
    [
      {at: [0, -0.6, 0], r: 0.34},
      {at: fork, r: 0.23},
    ],
    6,
  );
  const turn = random() * 6;
  for (let k = 0; k < 7; k++) {
    const isMiddle = k === 6,
      at = isMiddle ? [0.3, 0, 0.2] : turnedBy(turn + k * 1.05 + 0.4 * random(), 2.4 + random());
    at[1] = height * (isMiddle ? 0.9 : 0.78 + 0.08 * random());
    limb(sketch, random, fork, at, 0.13, 0.04);
    const width = 1.9 + 0.5 * random();
    const size = [width, 0.5, width];
    leafMass(sketch, random, {at, size, count: 24, card: 0.8, twig, heart, flatness: 1.2});
  }
}

function buildShrub(sketch, random, {height, twig}) {
  const heart = [0, height * 0.25, 0];
  for (let k = 0; k < 4; k++) {
    const at = turnedBy(k * 1.6 + random(), 0.25 + 0.4 * random());
    at[1] = height * (0.4 + 0.25 * random());
    limb(sketch, random, [0, -0.2, 0], at, 0.035, 0.012, 3);
    const size = [0.62, height * 0.32, 0.62];
    leafMass(sketch, random, {at, size, count: 13, card: 0.42, twig, heart});
  }
}

/** @returns {{geometry: THREE.BufferGeometry, reach: number, height: number}} one variant */
function plantShape(THREE, kind, variant, family) {
  const random = seeded(kind * 97 + variant * 31 + 11),
    sketch = sketchPlant(PLANT_KINDS[kind], random, family);
  const geometry = new THREE.BufferGeometry();
  for (const [name, list] of Object.entries(sketch.lists))
    geometry.setAttribute(
      name,
      new THREE.Float32BufferAttribute(list, name === 'uv' || name === 'leaf' ? 2 : 3),
    );
  let reach = 0,
    height = 0;
  const {position} = sketch.lists;
  for (let k = 0; k < position.length; k += 3) {
    reach = Math.max(reach, Math.hypot(position[k], position[k + 2]));
    height = Math.max(height, position[k + 1]);
  }
  return {geometry, reach, height};
}

/* ---------- pictures of twigs ---------- */

function drawLeaf(g, x, y, angle, length, width, tone) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  const shade = Math.round(tone * 255);
  g.fillStyle = `rgb(${shade},${shade},${shade})`;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(length * 0.45, -width, length, 0);
  g.quadraticCurveTo(length * 0.45, width, 0, 0);
  g.fill();
  g.restore();
}

/** Leaves of a crown seen from outside: the later ones lie on top and are lighter. */
function drawLeaves(g, random, {count, length, width}) {
  const half = TWIG_SIDE / 2;
  for (let k = 0; k < count; k++) {
    const angle = random() * Math.PI * 2,
      away = half * 0.8 * Math.sqrt(random()),
      ragged = 0.75 + 0.25 * Math.sin(angle * 5 + 1.7) * Math.sin(angle * 3);
    const x = half + Math.cos(angle) * away * ragged,
      y = half + Math.sin(angle) * away * ragged;
    const tone = 0.34 + 0.45 * (k / count) + 0.2 * (random() - 0.5);
    drawLeaf(g, x, y, random() * 6.3, length * (0.7 + 0.6 * random()), width, tone);
  }
}

/** A branch of a conifer from below (the trunk) to the top. */
function drawNeedles(g, random) {
  const S = TWIG_SIDE;
  const spray = (x0, y0, angle, length, tone) => {
    const count = Math.round(length / 3);
    for (let k = 0; k < count; k++) {
      const t = k / count,
        x = x0 + Math.cos(angle) * length * t,
        y = y0 + Math.sin(angle) * length * t;
      for (const side of [-1, 1]) {
        const lean = angle + side * (0.75 + 0.3 * random());
        drawLeaf(g, x, y, lean, 25 * (1 - 0.5 * t), 2.6, tone + 0.18 * (random() - 0.5));
      }
    }
  };
  for (let k = 0; k < 24; k++) {
    const t = k / 24,
      y = S * (0.97 - 0.86 * t),
      length = S * 0.46 * (1 - t) ** 0.7 * (0.75 + 0.35 * random());
    for (const side of [-1, 1])
      spray(S / 2, y, -Math.PI / 2 + side * (1.05 + 0.25 * random()), length, 0.42 + 0.25 * t);
  }
  spray(S / 2, S * 0.97, -Math.PI / 2, S * 0.92, 0.7);
}

/** Half a palm frond: long leaflets from the rib at the left. */
function drawFrond(g, random) {
  const S = TWIG_SIDE;
  for (let k = 0; k < 64; k++) {
    const y = S * (0.01 + (0.97 * k) / 64);
    const length = S * (0.82 + 0.15 * random());
    drawLeaf(g, 0, y, -0.25 + 0.12 * random(), length, 7, 0.42 + 0.4 * random());
  }
}

/** The four pictures: tone in red, cover in alpha. */
function twigTexture(THREE) {
  const side = TWIG_SIDE * 2,
    canvas = document.createElement('canvas'),
    random = seeded(2024);
  canvas.width = canvas.height = side;
  const g = canvas.getContext('2d');
  const pictures = [
    () => drawLeaves(g, random, {count: 400, length: 44, width: 12}),
    () => drawNeedles(g, random),
    () => drawFrond(g, random),
    () => drawLeaves(g, random, {count: 800, length: 22, width: 6}),
  ];
  pictures.forEach((draw, k) => {
    g.save();
    // rows of a texture go upwards, those of a canvas down
    g.translate((k % 2) * TWIG_SIDE, (k >> 1 ? 0 : 1) * TWIG_SIDE);
    g.beginPath();
    g.rect(2, 2, TWIG_SIDE - 4, TWIG_SIDE - 4);
    g.clip();
    draw();
    g.restore();
  });
  const {data} = g.getImageData(0, 0, side, side);
  // clear texels must not darken the edges of leaves
  for (let k = 0; k < data.length; k += 4) if (data[k + 3] < 8) data[k] = 130;
  const texture = new THREE.DataTexture(data, side, side, THREE.RGBAFormat);
  texture.flipY = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
