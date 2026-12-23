/* ================= Walk mode: a person of 1.8 m to judge the scale by ================= */
const FIGURE_AHEAD_M = 5; // of the place where the walk starts
const FIGURE_SIDES = 20;
const FIGURE_COLOURS = {
  skin: '#c98f6d',
  hair: '#2f211a',
  jacket: '#96412c',
  collar: '#7e2f1e',
  trousers: '#3b4350',
  shoes: '#2a2320',
  sole: '#8b8578',
  pack: '#4d5b3a',
  strap: '#2d3524',
  eyes: '#1c1512',
  lips: '#a05a4a',
};

// Limbs are stacks of level ellipses: [x, height, z, half width, half depth]. The person looks to +z.
const FIGURE_LIMBS = [
  [
    'sole',
    [
      [-0.11, 0, 0.055, 0.045, 0.135],
      [-0.11, 0.025, 0.055, 0.048, 0.14],
    ],
  ],
  [
    'shoes',
    [
      [-0.11, 0.025, 0.05, 0.046, 0.132],
      [-0.11, 0.06, 0.035, 0.046, 0.115],
      [-0.108, 0.1, -0.005, 0.045, 0.068],
      [-0.106, 0.15, -0.015, 0.047, 0.056],
    ],
  ],
  [
    'trousers',
    [
      [-0.106, 0.09, -0.012, 0.055, 0.066],
      [-0.105, 0.2, -0.015, 0.056, 0.065],
      [-0.103, 0.34, -0.02, 0.063, 0.073],
      [-0.1, 0.5, 0.0, 0.062, 0.068],
      [-0.097, 0.66, 0.004, 0.077, 0.085],
      [-0.09, 0.82, 0, 0.082, 0.092],
      [-0.075, 0.92, 0, 0.055, 0.06],
    ],
  ],
  // the other leg stands a little ahead
  [
    'sole',
    [
      [0.125, 0, 0.145, 0.045, 0.135],
      [0.125, 0.025, 0.145, 0.048, 0.14],
    ],
  ],
  [
    'shoes',
    [
      [0.125, 0.025, 0.14, 0.046, 0.132],
      [0.125, 0.06, 0.125, 0.046, 0.115],
      [0.122, 0.1, 0.085, 0.045, 0.068],
      [0.119, 0.15, 0.073, 0.047, 0.056],
    ],
  ],
  [
    'trousers',
    [
      [0.119, 0.09, 0.075, 0.055, 0.066],
      [0.117, 0.2, 0.065, 0.056, 0.065],
      [0.113, 0.34, 0.052, 0.063, 0.073],
      [0.108, 0.5, 0.06, 0.062, 0.068],
      [0.1, 0.66, 0.035, 0.077, 0.085],
      [0.09, 0.82, 0.01, 0.082, 0.092],
      [0.075, 0.92, 0, 0.055, 0.06],
    ],
  ],
  [
    'jacket',
    [
      [0, 0.83, 0, 0.178, 0.132],
      [0, 0.86, 0, 0.187, 0.142],
      [0, 0.96, 0, 0.176, 0.134],
      [0, 1.06, 0.004, 0.156, 0.116],
      [0, 1.18, 0.008, 0.17, 0.122],
      [0, 1.3, 0.004, 0.187, 0.124],
      [0, 1.39, -0.006, 0.193, 0.106],
      [0, 1.44, -0.012, 0.165, 0.086],
      [0, 1.475, -0.012, 0.105, 0.072],
      [0, 1.5, -0.008, 0.074, 0.067],
    ],
  ],
  [
    'collar',
    [
      [0, 1.47, -0.008, 0.082, 0.076],
      [0, 1.53, -0.004, 0.071, 0.072],
    ],
  ],
  [
    'skin',
    [
      [0, 1.48, 0, 0.052, 0.056],
      [0, 1.6, 0.008, 0.053, 0.058],
    ],
  ],
  [
    'skin',
    [
      [0, 1.565, 0.045, 0.026, 0.032],
      [0, 1.58, 0.033, 0.045, 0.058],
      [0, 1.61, 0.022, 0.06, 0.078],
      [0, 1.65, 0.018, 0.069, 0.087],
      [0, 1.69, 0.014, 0.073, 0.09],
      [0, 1.73, 0.008, 0.072, 0.089],
      [0, 1.77, 0, 0.056, 0.068],
      [0, 1.788, -0.004, 0.028, 0.034],
    ],
  ],
  [
    'skin',
    [
      [0, 1.635, 0.1, 0.014, 0.014],
      [0, 1.65, 0.106, 0.013, 0.015],
      [0, 1.69, 0.098, 0.008, 0.008],
    ],
  ],
  [
    'hair',
    [
      [0, 1.6, -0.03, 0.05, 0.05],
      [0, 1.63, -0.024, 0.07, 0.068],
      [0, 1.68, -0.018, 0.079, 0.078],
      [0, 1.72, -0.012, 0.08, 0.086],
      [0, 1.755, -0.004, 0.073, 0.092],
      [0, 1.785, -0.004, 0.052, 0.066],
      [0, 1.8, -0.006, 0.02, 0.026],
    ],
  ],
  [
    'lips',
    [
      [0, 1.612, 0.089, 0.02, 0.008],
      [0, 1.62, 0.092, 0.022, 0.008],
    ],
  ],
  ...[-1, 1].flatMap((side) => [
    [
      'skin',
      [
        [side * 0.07, 1.63, 0.004, 0.006, 0.012],
        [side * 0.077, 1.66, 0, 0.01, 0.019],
        [side * 0.079, 1.69, -0.004, 0.009, 0.018],
      ],
    ],
    [
      'eyes',
      [
        [side * 0.029, 1.679, 0.093, 0.011, 0.006],
        [side * 0.029, 1.689, 0.092, 0.011, 0.006],
      ],
    ],
    [
      'hair',
      [
        [side * 0.031, 1.706, 0.094, 0.018, 0.006],
        [side * 0.031, 1.713, 0.092, 0.015, 0.005],
      ],
    ],
    [
      'jacket',
      [
        [side * 0.225, 0.87, 0.075, 0.037, 0.038],
        [side * 0.24, 0.98, 0.04, 0.042, 0.043],
        [side * 0.25, 1.1, 0.0, 0.046, 0.05],
        [side * 0.24, 1.24, -0.008, 0.052, 0.058],
        [side * 0.215, 1.36, -0.01, 0.058, 0.064],
        [side * 0.18, 1.43, -0.01, 0.05, 0.055],
        [side * 0.15, 1.455, -0.01, 0.028, 0.03],
      ],
    ],
    [
      'skin',
      [
        [side * 0.21, 0.72, 0.1, 0.014, 0.022],
        [side * 0.214, 0.76, 0.1, 0.02, 0.038],
        [side * 0.218, 0.82, 0.092, 0.023, 0.042],
        [side * 0.223, 0.88, 0.076, 0.025, 0.029],
      ],
    ],
    [
      'strap',
      [
        [side * 0.115, 1.06, 0.09, 0.022, 0.036],
        [side * 0.115, 1.2, 0.101, 0.022, 0.032],
        [side * 0.113, 1.34, 0.085, 0.022, 0.036],
        [side * 0.105, 1.44, 0.03, 0.022, 0.056],
        [side * 0.1, 1.47, -0.03, 0.02, 0.05],
      ],
    ],
  ]),
  [
    'pack',
    [
      [0, 0.99, -0.19, 0.1, 0.05],
      [0, 1.01, -0.2, 0.14, 0.085],
      [0, 1.12, -0.21, 0.152, 0.1],
      [0, 1.3, -0.205, 0.148, 0.095],
      [0, 1.42, -0.19, 0.13, 0.08],
      [0, 1.47, -0.18, 0.08, 0.045],
    ],
  ],
];

const RING_STEPS = 4; // rings drawn for one of the table

/** More rings between those of the table, on a smooth curve through them. */
function smoothRings(rings) {
  if (rings.length < 3) return rings;
  const at = (k) => rings[clamp(k, 0, rings.length - 1)],
    curve = [];
  for (let k = 0; k < rings.length - 1; k++)
    for (let n = 0; n < RING_STEPS; n++) {
      const t = n / RING_STEPS,
        [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
      curve.push(
        b.map((v, i) => {
          const bend = 2 * a[i] - 5 * v + 4 * c[i] - d[i],
            twist = 3 * v - a[i] - 3 * c[i] + d[i];
          return v + 0.5 * t * (c[i] - a[i] + t * (bend + t * twist));
        }),
      );
    }
  return [...curve, rings.at(-1)];
}

/** The person, 1.8 units high, feet at the origin. */
function figureGeometry(THREE) {
  const position = [],
    colour = [],
    index = [];
  for (const [part, table] of FIGURE_LIMBS) {
    const {r, g, b} = lin(THREE, FIGURE_COLOURS[part]),
      rings = smoothRings(table),
      first = position.length / 3;
    const put = (x, y, z) => {
      position.push(x, y, z);
      colour.push(r, g, b);
    };
    for (const [x, y, z, w, d] of rings)
      for (let k = 0; k < FIGURE_SIDES; k++) {
        const angle = (2 * Math.PI * k) / FIGURE_SIDES;
        put(x + w * Math.cos(angle), y, z + d * Math.sin(angle));
      }
    for (const [x, y, z] of [rings[0], rings.at(-1)]) put(x, y, z);
    const last = first + (rings.length - 1) * FIGURE_SIDES,
      cap = first + rings.length * FIGURE_SIDES;
    for (let k = 0; k < FIGURE_SIDES; k++) {
      const next = (k + 1) % FIGURE_SIDES;
      for (let a = first; a < last; a += FIGURE_SIDES) {
        const b2 = a + FIGURE_SIDES;
        index.push(a + k, b2 + k, a + next, a + next, b2 + k, b2 + next);
      }
      index.push(cap, first + k, first + next, cap + 1, last + next, last + k);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Puts the person ahead of the walker, half turned to them. */
function placeFigure() {
  dropFigure();
  const {THREE, scene} = T3,
    yaw = (WALK.yaw * Math.PI) / 180,
    half = walkHalf();
  // straight ahead, or beside it where a house stands
  const place = [0, 0.4, -0.4, 0.8, -0.8, 1.4, -1.4].map((turn) => [
    clamp(WALK.x + Math.sin(yaw + turn) * FIGURE_AHEAD_M, -half, half),
    clamp(WALK.z - Math.cos(yaw + turn) * FIGURE_AHEAD_M, -half, half),
  ]);
  const [x, z] =
    place.find(([px, pz]) => !isBlocked(WALK.solids, px, toShown(groundAtM(px, pz)), pz)) ||
    place[0];
  const mesh = new THREE.Mesh(
    figureGeometry(THREE),
    new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.85}),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.rotation.y = -yaw + 0.65;
  mesh.scale.setScalar(built.upm); // true metres at any vertical scale
  WALKING.figure = {mesh, x, z};
  scene.add(mesh);
  standFigure();
}

/** Keeps the person on the ground that gets finer, or on the floor of the tunnel they stand in. */
function standFigure() {
  const {figure} = WALKING;
  if (!figure) return;
  const {mesh, x, z} = figure,
    {upm} = built,
    around = {bores: nearBores(x, z, 5), solids: nearSolids(x, z, 5)};
  figure.floor ??= WALK.isInside ? toAltitude(WALK.y) : groundAtM(x, z);
  figure.isOnDeck ??= !!placeOnDeck(x, z, WALK.y); // beside a walker who starts on a bridge
  const room = walkRoom(x, figure.floor, z, around);
  if (room.isInside) figure.isInside = true;
  if (figure.isInside) figure.floor = floorAfterDigging(around.bores, x, figure.floor, z);
  else figure.floor = walkRoom(x, room.ground, z, around).floor;
  const deck = figure.isOnDeck && placeOnDeck(x, z);
  if (deck) figure.floor = toAltitude(deck.level);
  mesh.position.set(x * upm, toShown(figure.floor) * upm, z * upm);
}

function dropFigure() {
  const {figure} = WALKING;
  if (!figure) return;
  WALKING.figure = null;
  T3.scene.remove(figure.mesh);
  figure.mesh.geometry.dispose();
  figure.mesh.material.dispose();
}
