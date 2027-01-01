/* ================= Plants in 3D: families of shapes ================= */
// A style can draw the same wood with other crowns: rounded, faceted or made of blocks. Trunks, limbs, heights and places
// are those of the natural shapes, made with the same throws of dice; only what carries the leaves is another solid.
// Solids mark their corners with 2 where twigs have 1, and keep their tone in the first number of the texture place.
const SOLID_LEAF = 2;
const CONE_TIERS = 5;

/** What a family makes of a mass of leaves and of a tier of a conifer. */
const PLANT_FAMILIES = {
  rounded: {mass: (sketch, mass) => addBall(sketch, mass, {splits: 1, isSmooth: true}), sides: 11},
  faceted: {mass: (sketch, mass) => addBall(sketch, mass, {splits: 0, isSmooth: false}), sides: 6},
  blocky: {mass: addBlockMass, sides: 4},
};

/** One triangle of a solid. @param {number[][]} normals one for each corner */
function solidTriangle({lists}, corners, normals, tone, shade) {
  corners.forEach((p, k) => {
    lists.position.push(...p);
    lists.normal.push(...normals[k]);
    lists.uv.push(tone, 0);
    lists.leaf.push(SOLID_LEAF, shade);
  });
}
/** A triangle with the normal of its own plane, turned away from a point inside. */
function facetFrom(sketch, inside, corners, tone, shade) {
  const [a, b, c] = corners;
  let normal = unit3(cross3(minus3(b, a), minus3(c, a)));
  const away = minus3(a, inside);
  if (normal[0] * away[0] + normal[1] * away[1] + normal[2] * away[2] < 0)
    normal = scaled3(normal, -1);
  solidTriangle(sketch, corners, [normal, normal, normal], tone, shade);
}

const GOLDEN = (1 + Math.sqrt(5)) / 2;
const BALL_CORNERS = [
  ...[-1, 1].flatMap((a) => [-GOLDEN, GOLDEN].map((b) => [a, b, 0])),
  ...[-1, 1].flatMap((a) => [-GOLDEN, GOLDEN].map((b) => [0, a, b])),
  ...[-1, 1].flatMap((a) => [-GOLDEN, GOLDEN].map((b) => [b, 0, a])),
].map(unit3);

/** The faces of a ball of 20 triangles, or of 80: all sets of corners that lie next to each other. */
function ballFaces(splits) {
  const edge = 1.06; // length of an edge on a ball of radius one, and a little more
  const isNear = (a, b) => Math.hypot(...minus3(a, b)) < edge;
  const faces = [];
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      for (let k = j + 1; k < 12; k++) {
        const [a, b, c] = [i, j, k].map((n) => BALL_CORNERS[n]);
        if (isNear(a, b) && isNear(b, c) && isNear(a, c)) faces.push([a, b, c]);
      }
  if (!splits) return faces;
  const between = (p, q) => unit3(p.map((v, axis) => v + q[axis]));
  return faces.flatMap(([a, b, c]) => {
    const [ab, bc, ca] = [between(a, b), between(b, c), between(c, a)];
    return [
      [a, ab, ca],
      [ab, b, bc],
      [ca, bc, c],
      [ab, bc, ca],
    ];
  });
}
const BALLS = [0, 1].map(ballFaces);

const solidShade = (up) => clamp(0.68 + 0.32 * up, 0.35, 1);

/** A crown of one piece, a little uneven. */
function addBall(sketch, {at, size, heart}, {splits, isSmooth}) {
  const uneven = (way) =>
    1.05 + 0.09 * Math.sin(way[0] * 5 + at[0] * 3) + 0.08 * Math.sin(way[2] * 4.3 + at[1] * 2);
  BALLS[splits].forEach((face, number) => {
    const corners = face.map((way) =>
      way.map((v, axis) => at[axis] + v * size[axis] * uneven(way)),
    );
    const up = (face[0][1] + face[1][1] + face[2][1]) / 3;
    if (!isSmooth) {
      facetFrom(sketch, at, corners, 0.5 + 0.1 * ((number * 7) % 3), solidShade(up));
      return;
    }
    // lit as a part of the whole crown, not as a ball of its own
    const normals = corners.map((p, k) =>
      unit3(unit3(minus3(p, heart)).map((v, axis) => v * 0.6 + face[k][axis])),
    );
    solidTriangle(sketch, corners, normals, 0.5 + 0.14 * up, solidShade(up));
  });
}

/** @param {number[]} low @param {number[]} high corners of a box */
function addBlock(sketch, low, high, tone) {
  const middle = low.map((v, axis) => (v + high[axis]) / 2);
  const corner = (bits) => [0, 1, 2].map((axis) => (bits[axis] ? high : low)[axis]);
  for (let axis = 0; axis < 3; axis++)
    for (const side of [0, 1]) {
      const at = (u, v) => {
        const bits = [0, 0, 0];
        bits[axis] = side;
        bits[(axis + 1) % 3] = u;
        bits[(axis + 2) % 3] = v;
        return corner(bits);
      };
      const up = axis === 1 ? side * 2 - 1 : 0;
      facetFrom(sketch, middle, [at(0, 0), at(1, 0), at(1, 1)], tone, solidShade(up));
      facetFrom(sketch, middle, [at(0, 0), at(1, 1), at(0, 1)], tone, solidShade(up));
    }
}
function addBlockMass(sketch, {at, size}) {
  const step = Math.min(0.6, size[1] * 0.6),
    onGrid = (v) => Math.round(v / step) * step;
  const middle = at.map(onGrid),
    half = size.map((v) => Math.max(step * 0.5, onGrid(v * 0.86)));
  const low = middle.map((v, axis) => v - half[axis]),
    high = middle.map((v, axis) => v + half[axis]);
  addBlock(sketch, low, high, 0.5 + 0.1 * (Math.abs(Math.round(middle[0] / step)) % 3));
}

/** The tiers of a conifer where its branches are. */
function addTiers(sketch, {height}, sides) {
  const isBlocky = sides === 4;
  for (let tier = 0; tier < CONE_TIERS; tier++) {
    const t = tier / CONE_TIERS,
      reach = (3.5 * (1 - t) ** 0.85 + 0.32) * 0.92,
      low = height * (0.13 + 0.84 * t ** 0.92) - 0.5,
      top = Math.min(height, low + (height * 1.55) / CONE_TIERS);
    const tone = 0.5 + 0.05 * (tier % 3);
    if (isBlocky) {
      const wide = reach * 0.78;
      addBlock(sketch, [-wide, low, -wide], [wide, lerp(low, top, 0.66), wide], tone);
      continue;
    }
    const ring = Array.from({length: sides}, (_, k) => {
      const [x, , z] = turnedBy(((k + 0.5 * (tier % 2)) / sides) * Math.PI * 2, reach);
      return [x, low, z];
    });
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % sides],
        peak = [0, top, 0],
        under = [0, low + 0.4, 0];
      const outward = (p) => unit3([p[0], reach * 0.55, p[2]]);
      if (sides > 8)
        solidTriangle(
          sketch,
          [a, b, peak],
          [outward(a), outward(b), outward([a[0] + b[0], 0, a[2] + b[2]])],
          tone,
          0.72 + 0.28 * t,
        );
      else facetFrom(sketch, [0, low, 0], [a, b, peak], tone, 0.72 + 0.28 * t);
      solidTriangle(sketch, [a, b, under], Array(3).fill([0, -1, 0]), tone, 0.4);
    });
  }
}

/** A sketch whose twigs are solids of a family; everything that grows calls it like the natural one. */
function solidSketch(familyId) {
  const sketch = plantSketch(),
    family = PLANT_FAMILIES[familyId],
    masses = [];
  /** Twigs are not drawn, but for the fronds of a palm: those are plates. */
  sketch.card = (centre, across, along, light, twig, shade) => {
    if (twig !== 2) return;
    const at = (s, t) => centre.map((v, axis) => v + across[axis] * s * 0.8 + along[axis] * t);
    const normals = [light, light, light];
    solidTriangle(sketch, [at(-1, -1), at(1, -1), at(1, 1)], normals, 0.56, shade);
    solidTriangle(sketch, [at(-1, -1), at(1, 1), at(-1, 1)], normals, 0.56, shade);
  };
  sketch.mass = (mass) => {
    // one that lies inside another would never be seen
    const isHidden = masses.some(
      ({at, size}) => Math.hypot(...minus3(at, mass.at)) + mass.size[0] * 0.55 < size[0],
    );
    if (isHidden) return;
    masses.push(mass);
    family.mass(sketch, mass);
  };
  return sketch;
}

/** @returns {ReturnType<typeof plantSketch>} a plant of a species in a family of shapes */
function sketchPlant(spec, random, familyId) {
  if (!PLANT_FAMILIES[familyId]) {
    const sketch = plantSketch();
    spec.build(sketch, random, spec);
    return sketch;
  }
  const sketch = solidSketch(familyId);
  spec.build(sketch, random, spec);
  if (spec.id === 'conifer') addTiers(sketch, spec, PLANT_FAMILIES[familyId].sides);
  return sketch;
}
