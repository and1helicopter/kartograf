/* ================= Appearance: drawn kinds of ground in the natural 3D look ================= */
// The natural ground decides for every pixel where rock, sand, snow and soil lie. The drawn kinds keep these decisions
// and replace what is painted there: strokes, facets, blocks of pixels or flat tones. Borders, heights and water stay
// where they are, so the same world is only drawn in another way.
const GROUND_LOOK_GLSL = `
uniform vec4 uGroundLook; // kind, size of the pattern, bumps, steps of light
uniform vec3 uSnow;
struct Soils { float rock, sand, snow, wood; };
vec2 cellDiceOf(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
// a pattern keeps the size of a few pixels from afar: its cells double with the distance
float cellSize(float base, float away) {
  float least = away * uFootprint * 7.0;
  return base * exp2(max(0.0, ceil(log2(max(least, 0.001) / base))));
}
// the colour of the map without its grain, with the large soils over it
vec3 plainGround(vec2 metres, Soils soils) {
  vec2 at = metres / (uMetres * 1000.0) + 0.5;
  vec3 colour = pow(softly(map, vec2(at.x, 1.0 - at.y), uMapSide).rgb, vec3(2.2)) * 0.72;
  colour *= 1.0 - 0.38 * soils.wood;
  colour = mix(colour, uRockColour, soils.rock);
  colour = mix(colour, uSandColour, soils.sand);
  return mix(colour, uSnow, soils.snow);
}
vec3 normalAt(vec2 metres, float size, vec3 normal, float isKnown) {
  vec2 at = metres / (uMetres * 1000.0) + 0.5;
  float level = log2(max(1.0, size / (uMetres * 1000.0) * float(textureSize(uNormals, 0).x)));
  vec2 lean = (textureLod(uNormals, at, level).xy * 255.0 - 128.0) / 127.0;
  return normalize(mix(normal, vec3(lean.x, sqrt(max(0.02, 1.0 - dot(lean, lean))), lean.y), isKnown));
}
vec3 drawnGround(vec3 metres, float away, float isKnown, Soils soils, inout vec3 normal, inout vec3 push) {
  float kind = uGroundLook.x, scale = uGroundLook.y;
  if (kind < 1.5) {
    // strokes of a wide brush along the slope, in two sizes
    vec2 down = length(normal.xz) > 0.02 ? normalize(normal.xz) : vec2(0.8, 0.6), across = vec2(-down.y, down.x);
    float size = cellSize(3.0 * scale, away * 0.25);
    vec2 way = vec2(dot(metres.xz, down) * 0.22, dot(metres.xz, across)) / size;
    float wide = texture2D(uNoise, way * 0.11).b - 0.5, thin = texture2D(uNoise, way * 0.37 + 0.4).b - 0.5;
    vec3 colour = plainGround(metres.xz + (wide * down + thin * across) * size * 2.0, soils);
    colour *= 1.0 + 0.55 * wide + 0.3 * thin;
    push *= 0.4;
    return mix(colour, colour * vec3(1.1, 1.0, 0.84), smoothstep(-0.1, 0.25, wide));
  }
  if (kind < 2.5) {
    // large triangles, each with one colour and one slope
    float size = cellSize(6.0 * scale, away);
    vec2 cell = floor(metres.xz / size), part = metres.xz / size - cell;
    vec2 middle = (cell + (part.x + part.y < 1.0 ? 0.333 : 0.667)) * size;
    normal = normalAt(middle, size, normal, isKnown);
    push = vec3(0.0);
    return plainGround(middle, soils) * (0.94 + 0.12 * cellDiceOf(cell + step(1.0, part.x + part.y) * 0.5).x);
  }
  if (kind < 3.5) {
    // square texels, each of four tones of its soil
    float size = cellSize(0.5 * scale, away);
    vec2 cell = floor(metres.xz / size);
    float luck = cellDiceOf(mod(cell, 4096.0)).x;
    normal = normalAt((cell + 0.5) * size, size * 4.0, normal, isKnown);
    push = vec3(0.0);
    Soils hard = Soils(step(0.25 + 0.5 * luck, soils.rock), step(0.25 + 0.5 * luck, soils.sand), step(0.25 + 0.5 * luck, soils.snow), soils.wood);
    return plainGround((cell + 0.5) * size, hard) * (0.82 + 0.12 * floor(luck * 4.0));
  }
  // one flat tone with a darker patch, and a few short marks close by
  float patch_ = texture2D(uNoise, metres.xz / (90.0 * scale)).b - 0.5;
  float edge = max(fwidth(patch_), 0.004);
  vec3 colour = plainGround(metres.xz, soils) * mix(0.88, 1.04, smoothstep(-edge, edge, patch_));
  float size = cellSize(2.4 * scale, away * 0.3);
  vec2 cell = floor(metres.xz / size), part = fract(metres.xz / size) - 0.5, luck = cellDiceOf(mod(cell, 4096.0));
  float mark = (1.0 - smoothstep(0.02, 0.05, abs(part.y + 0.3 * (luck.x - 0.5)))) * (1.0 - smoothstep(0.1, 0.22, abs(part.x)));
  push *= 0.12;
  return colour * (1.0 - 0.22 * mark * step(0.72, luck.y) * (1.0 - soils.snow));
}
`;
