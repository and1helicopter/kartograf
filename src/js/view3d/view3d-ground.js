/* ================= 3D ground: the natural material ================= */
// The colour of the map (one texel per map pixel) says only what grows where. Rock, scree, snow,
// sand and wet ground are decided here for every pixel of the picture, from the slope, the height
// and the curvature of the fine relief and from noise, so borders are irregular at any distance.
const GROUND_MASK_SIDE = 1024; // widest texture of what the map says besides its colour

const OCTAVE_COUNT = 12;
const octaveSize = (n) => 3 * 4 ** n; // metres of one tile
const octaveTurn = (n) => n * 2.4 + 0.5;
const WOOD_COLOUR = [0.019, 0.031, 0.0066]; // of a closed wood from above, as its trees look
const wrapped = (v) => v - Math.floor(v);
// where the camera stands in each tile: on planes seen from above, along x and along z
const octavePhases = {value: null};

const OCTAVES_GLSL = `
uniform float uFootprint;
uniform vec2 uPhase[${3 * OCTAVE_COUNT}];
// Metres from the camera, exact where numbers of a whole map would jump by millimetres.
vec3 fromEye() {
  vec3 way = -(transpose(mat3(viewMatrix)) * vViewPosition) * uMetres;
  return vec3(way.x, way.y / uStretch, way.z);
}
// A surface texture at the sizes that suit the distance: tiles of 3, 12, 48 m and so on, each four
// times the last. Coming closer brings in the next smaller one, so detail never ends and never
// stretches. Forms of tiles above the
// widest size (m) get flatter. The place is given from the camera. Returns the gradient, the tone and the height, both around zero.
vec4 groundOctaves(sampler2D map, int plane, vec2 at, vec2 dx, vec2 dy, float level, float widest) {
  float first = floor(level), part = level - first;
  vec4 sum = vec4(0.0);
  for (int k = 0; k < 3; k++) {
    float n = min(first + float(k), ${OCTAVE_COUNT - 1}.0), size = 3.0 * exp2(2.0 * n), turn = n * 2.4 + 0.5;
    float weight = k == 0 ? 1.0 - part : k == 1 ? 1.0 : part;
    if (weight < 0.02) continue;
    mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) ;
    vec4 texel = textureGrad(map, uPhase[plane * ${OCTAVE_COUNT} + int(n)] + spin * at / size + n * 0.37, spin * dx / size, spin * dy / size) - 0.5;
    texel.xy = texel.xy * spin * 8.0 / (1.0 + size / widest);
    sum += weight * texel;
  }
  return sum * vec4(0.6, 0.6, 0.75, 0.75);
}
`;

const GROUND_GLSL = `
uniform sampler2D uNormals, uReady, uShade, uMask, uRock, uStones, uTurf, uGrass, uCrowns, uNoise;
uniform highp sampler2D uLakes;
uniform vec3 uWoodColour;
uniform float uReadyTiles; // of the texture with the normals, along one side of the map
uniform vec4 uChanged; // the part of the map whose normals are out of date, 0..1
uniform vec3 uRockColour, uSandColour, uBedColour, uDeep;
uniform float uMapSide, uSnowLine, uHasWater;
uniform mat3 normalMatrix;
uniform vec2 uFineReach, uWood;
varying vec3 vGround; // metres: east, up, south
varying vec3 vMeshNormal;
varying float vFine;
vec3 groundNormal;
float groundSun, groundSky, groundRough, groundFill, waterDepth;

// B-spline over the texels: no diamonds between map pixels
vec4 softly(sampler2D map, vec2 at, float side) {
  vec2 p = at * side - 0.5, f = fract(p), i = p - f;
  vec2 a = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, d = f * f * f / 6.0,
    b = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), c = 1.0 - a - b - d;
  vec2 low = a + b, high = c + d, u = (i - 0.5 + b / low) / side, v = (i + 1.5 + d / high) / side;
  return (textureLod(map, vec2(u.x, u.y), 0.0) * low.x + textureLod(map, vec2(v.x, u.y), 0.0) * high.x) * low.y
    + (textureLod(map, vec2(u.x, v.y), 0.0) * low.x + textureLod(map, vec2(v.x, v.y), 0.0) * high.x) * high.y;
}

// Noise around zero that does not come back in rows: two tilings of unlike size and direction, where a
// third and wider one chooses. From where its tiles are a few pixels wide it gives way to its mean.
float loose(vec2 at, float size, float foot) {
  float share = 1.0 - smoothstep(0.03, 0.12, foot / size);
  if (share <= 0.0) return 0.0;
  const mat2 aside = mat2(0.788, 0.616, -0.616, 0.788), across = mat2(-0.454, 0.891, -0.891, -0.454);
  float one = texture2D(uNoise, at / size + 0.3).b, two = texture2D(uNoise, aside * at / (size * 1.37)).b,
    choice = texture2D(uNoise, across * at / (size * 3.83)).b;
  return share * (mix(one, two, smoothstep(0.42, 0.58, choice)) - 0.5);
}

// level of the lake at a place, and how far inside its shore the place lies
vec2 lakeAt(vec2 at) {
  ivec2 side = textureSize(uLakes, 0), last = side - 1;
  if (side.x < 2) return vec2(-1e5);
  vec2 spot = at * vec2(side) - 0.5, base = floor(spot), part = spot - base;
  ivec2 i = ivec2(base);
  vec2 a = texelFetch(uLakes, clamp(i, ivec2(0), last), 0).rg, b = texelFetch(uLakes, clamp(i + ivec2(1, 0), ivec2(0), last), 0).rg,
    c = texelFetch(uLakes, clamp(i + ivec2(0, 1), ivec2(0), last), 0).rg, d = texelFetch(uLakes, clamp(i + 1, ivec2(0), last), 0).rg;
  return vec2(max(max(a.r, b.r), max(c.r, d.r)), mix(mix(a.g, b.g, part.x), mix(c.g, d.g, part.x), part.y));
}

uniform float uSeaLevel;
${GROUND_LOOK_GLSL}
vec3 paintGround(vec3 metres, vec3 meshNormal) {
  vec2 at = metres.xz / (uMetres * 1000.0) + 0.5;
  vec3 way = fromEye(), dx = dFdx(way), dy = dFdy(way);
  float away = length(vViewPosition) * uMetres;
  float level = max(0.0, log2(max(away * uFootprint, 0.002) * 130.0 / 3.0) * 0.5);

  // the shape of the ground
  vec2 packed = texture2D(uNormals, at).xy;
  vec2 old = smoothstep(-1.0, 0.0, (at - uChanged.xy) * uMapSide) * smoothstep(-1.0, 0.0, (uChanged.zw - at) * uMapSide);
  ivec2 tile = ivec2(clamp(at, 0.0, 0.99999) * uReadyTiles);
  float isKnown = texelFetch(uReady, tile, 0).r * (1.0 - old.x * old.y);
  vec2 lean = (packed * 255.0 - 128.0) / 127.0;
  vec3 fine = vec3(lean.x, sqrt(max(0.02, 1.0 - dot(lean, lean))), lean.y);
  float near = vFine * (1.0 - smoothstep(uFineReach.x, uFineReach.y, away / uMetres));
  vec3 normal = normalize(mix(meshNormal, fine, isKnown * (1.0 - near)));
  vec4 shade = texture2D(uShade, at);
  groundSun = mix(1.0 - uShadow, 1.0, shade.r);
  groundSky = shade.g;
  float ridge = shade.a * 2.0 - 1.0, height = metres.y, rise = height - uSeaLevel;

  float foot = away * uFootprint; // metres in one pixel
  vec3 wide = vec3(loose(metres.xz, 9100.0, foot), loose(metres.zx, 2300.0, foot), loose(metres.xz, 610.0, foot));
  float patchy = loose(metres.zx, 131.0, foot), grain = texture2D(uNoise, metres.xz / 23.0).b - 0.5;
  float slope = degrees(acos(clamp(normal.y, 0.0, 1.0)));
  // the lie of the land around: a gully in a rock face is not a meadow, however flat its floor is
  vec2 broad = textureLod(uNormals, at, 4.0).xy * 255.0 - 128.0, broader = textureLod(uNormals, at, 5.3).xy * 255.0 - 128.0;
  float steep = isKnown * degrees(asin(min(0.98, max(length(broad), length(broader)) / 127.0)));
  float barren = smoothstep(11.0, 27.0, steep + 9.0 * wide.z + 6.0 * patchy);

  // what the map says, with frayed borders
  vec2 frayed = at + (vec2(wide.y + 0.6 * wide.z + 0.3 * patchy, wide.z - 0.6 * wide.y - 0.3 * grain)) * 2.6 / uMapSide;
  vec3 cover = softly(map, vec2(frayed.x, 1.0 - frayed.y), uMapSide).rgb;
  cover = pow(cover, vec3(2.2));
  // the colours of the map are livelier than plants are
  float green = max(0.0, cover.g - max(cover.r, cover.b));
  cover = mix(vec3(dot(cover, vec3(0.3, 0.6, 0.1))), cover, 0.8) * mix(vec3(1.0), vec3(0.86, 0.56, 0.36), min(1.0, green * 7.0));
  vec4 mask = softly(uMask, frayed, min(uMapSide, ${GROUND_MASK_SIDE}.0));

  // nothing that grows is as bright as the colours of a map; under old snow lies gravel
  cover /= 1.0 + 1.6 * dot(cover, vec3(0.3, 0.6, 0.1));
  cover = mix(cover, uRockColour * 1.1, 0.9 * mask.r);

  // water above this ground
  waterDepth = -1e5;
  if (uHasWater > 0.5) {
    vec2 lake = lakeAt(at);
    waterDepth = max(-rise, lake.y > 0.0 ? (lake.x - height) * smoothstep(0.0, 6.0, lake.y) : -1e5);
  }

  // turf and soil
  vec4 turf = groundOctaves(uTurf, 0, way.xz, dx.xz, dy.xz, level, 25.0);
  vec3 colour = cover * (1.0 + 1.1 * turf.z + 0.5 * wide.z + 0.35 * patchy);
  float dry = smoothstep(-0.12, 0.28, wide.y + 0.7 * wide.z + 0.5 * ridge - 0.5 * mask.a + 0.4 * patchy);
  colour = mix(colour, colour * vec3(1.25, 1.05, 0.72), 0.6 * dry * (1.0 - mask.r));
  colour = mix(colour, colour * vec3(0.78, 0.86, 0.74), smoothstep(0.05, 0.5, -ridge + 0.5 * wide.z));
  // at the feet of a walker the turf is made of blades
  float desert = smoothstep(0.35, 0.65, mask.b + 0.5 * wide.z + 0.3 * patchy) * (1.0 - barren);
  float lawn = (1.0 - smoothstep(0.004, 0.022, foot)) * (1.0 - desert);
  vec2 bump = turf.xy * mix(0.2, 0.04, lawn);
  float bladed = 1.0;
  if (lawn > 0.01) {
    mat2 spin = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
    vec2 spot = uPhase[0] + spin * way.xz / 3.0, spotX = spin * dx.xz / 3.0, spotY = spin * dy.xz / 3.0;
    vec4 blades = textureGrad(uGrass, spot * 2.0, spotX * 2.0, spotY * 2.0) - 0.5,
      others = textureGrad(uGrass, spot.yx * 3.0 + 0.3, spotX.yx * 3.0, spotY.yx * 3.0) - 0.5;
    float tone = mix(blades.z, others.z, smoothstep(-0.1, 0.1, turf.z));
    bladed = 1.0 + lawn * (1.9 * tone + 0.1);
    colour *= bladed;
    bump += lawn * 0.5 * mix(blades.xy * spin, (others.yx * spin), smoothstep(-0.1, 0.1, turf.z));
  }
  float fleck = 0.0, wood = 0.0;
  // a wood: its floor under the trees that are drawn, farther away the crowns from above
  if (mask.g > 0.02) {
    float forest = smoothstep(0.25, 0.75, mask.g + 1.2 * wide.z + 0.8 * patchy) * (1.0 - smoothstep(34.0, 44.0, slope)) * (1.0 - barren);
    float roof = forest * smoothstep(uWood.x, uWood.y, away);
    wood = forest;
    if (roof < 0.99) {
      // needles, old leaves and moss in the shade; the shadow map darkens only what is near
      float moss = smoothstep(-0.12, 0.2, patchy + 0.7 * grain + 0.5 * turf.z);
      vec3 floorColour = mix(vec3(0.085, 0.060, 0.036), cover * vec3(0.72, 0.80, 0.62), 0.25 + 0.65 * moss) * (1.0 + 1.3 * turf.z);
      floorColour *= mix(1.0, 0.62, smoothstep(25.0, 60.0, away));
      colour = mix(colour, floorColour * mix(1.0, bladed, 0.4 + 0.6 * moss), forest);
      // spots of sun that find a way through the crowns, drawn out along the light
      vec2 along = normalize(uSun.xz), spot = vec2(dot(metres.xz, along) * 0.45, dot(metres.xz, vec2(-along.y, along.x)));
      float gap = texture2D(uNoise, spot / 5.2).b + 0.7 * patchy + 0.5 * grain;
      fleck = forest * (1.0 - roof) * groundSun * smoothstep(0.60, 0.70, gap);
    }
    if (roof > 0.01) {
      // crowns have one size, whatever the distance: they blur into a tone instead of growing
      vec2 crownAt = metres.xz / 105.0, crownX = dx.xz / 105.0, crownY = dy.xz / 105.0;
      mat2 spin = mat2(0.8, 0.6, -0.6, 0.8);
      vec4 crowns = textureGrad(uCrowns, crownAt, crownX, crownY) - 0.5,
        others = textureGrad(uCrowns, spin * crownAt * 1.17 + 0.31, spin * crownX * 1.17, spin * crownY * 1.17) - 0.5;
      crowns = mix(crowns, vec4(others.xy * spin, others.zw), smoothstep(-0.05, 0.05, patchy + 0.5 * wide.z));
      vec3 leaves = mix(uWoodColour, cover * 0.25, 0.2) * (1.0 + 0.5 * wide.z + 0.35 * patchy);
      // where single crowns are smaller than a pixel, groups of them still show, and shade between them
      float groups = smoothstep(0.6, 3.0, foot) * (1.0 - smoothstep(10.0, 40.0, foot));
      vec4 group = vec4(0.0);
      if (groups > 0.0) {
        const mat2 aside = mat2(0.454, 0.891, -0.891, 0.454);
        vec4 one = textureGrad(uCrowns, spin * crownAt * 0.27 + 0.7, spin * crownX * 0.27, spin * crownY * 0.27) - 0.5,
          two = textureGrad(uCrowns, aside * crownAt * 0.19, aside * crownX * 0.19, aside * crownY * 0.19) - 0.5;
        group = mix(vec4(one.xy * spin, one.zw), vec4(two.xy * aside, two.zw), smoothstep(-0.06, 0.06, wide.z));
      }
      colour = mix(colour, leaves * max(0.12, 1.0 + 2.6 * crowns.z + 2.4 * groups * group.z - 0.16 * smoothstep(0.6, 3.0, foot)), roof);
      crowns.xy += groups * group.xy;
      bump = mix(bump, crowns.xy * 2.6, roof);
    }
  }
  vec3 push = vec3(bump.x, 0.0, bump.y);
  if (barren > 0.01) {
    // thin grass between rubble, less of it the higher
    float grown = clamp(0.62 + 1.1 * patchy + 0.9 * wide.z + 0.5 * turf.z - 0.5 * smoothstep(-2200.0, -300.0, height - uSnowLine), 0.0, 1.0);
    vec3 soil = uRockColour * vec3(0.92, 0.88, 0.80) * (0.88 + 1.3 * turf.z + 0.5 * grain + 0.4 * patchy);
    colour = mix(colour, mix(soil, colour * 0.6 + soil * 0.4, grown), barren);
  }
  groundRough = 0.96;

  // sand at the sea and in deserts
  float shore = uHasWater * (1.0 - smoothstep(1.0, 4.0, rise + 6.0 * wide.z + 2.0 * patchy)) * (1.0 - smoothstep(7.0, 15.0, slope - 60.0 * (1.0 - smoothstep(0.5, 2.5, rise))));
  float sand = max(shore, 0.0);
  vec4 stones = vec4(0.0);
  float uneven = 20.0 * wide.z + 5.0 * patchy + 6.0 * turf.z;
  float alpine = smoothstep(-1900.0, -200.0, height - uSnowLine);
  float scree = smoothstep(22.0, 40.0, slope + uneven * 0.8 - 5.0 * ridge + 8.0 * alpine) * (0.7 + 0.3 * alpine);
  float bare = smoothstep(35.0, 47.0, slope + uneven + 6.0 * ridge + 7.0 * alpine - 5.0);
  // no soil on a facet that is steep by itself, whatever the lie of the land
  bare = max(bare, smoothstep(40.0, 50.0, degrees(acos(clamp(meshNormal.y, 0.0, 1.0))) + 0.6 * uneven));
  // around the mouth of a tunnel the rock lies open
  float mouth = 1.0 - smoothstep(1.45, 2.1, boreEdge + 0.6 * grain);
  bare = max(bare, mouth);
  if (sand > 0.01) {
    vec3 beach = uSandColour * (0.86 + 0.5 * turf.z + 0.3 * grain);
    colour = mix(colour, beach, sand);
    push *= 1.0 - 0.75 * sand;
  }
  if (desert > 0.01) {
    // sand blown into ripples a hand apart, some gravel between them
    float across = dot(metres.xz, vec2(0.83, 0.56)) + 0.25 * turf.z + 1.6 * grain + 9.0 * patchy;
    float ripples = (1.0 - smoothstep(0.02, 0.09, foot)) * (0.55 + 0.45 * smoothstep(-0.1, 0.1, grain));
    float swell = across * 6.2832 / 0.42;
    colour = mix(colour, cover * vec3(0.92, 0.84, 0.72) * (1.0 + 0.3 * turf.z + 0.5 * wide.z + 0.4 * patchy + 0.10 * ripples * sin(swell)), desert);
    push = mix(push, 0.25 * push + vec3(0.83, 0.0, 0.56) * (0.22 * ripples * cos(swell)), desert);
  }
  if (scree > 0.01 && bare < 0.99) {
    stones = groundOctaves(uStones, 0, way.xz, dx.xz, dy.xz, level, 60.0);
    vec3 rubble = mix(uRockColour * 1.12, vec3(0.24, 0.19, 0.13), clamp(0.35 + 1.6 * wide.z - ridge - 0.4 * alpine, 0.0, 0.7));
    colour = mix(colour, rubble * (1.0 + 1.5 * stones.z), scree);
    push = mix(push, vec3(stones.x, 0.0, stones.y) * 0.5, scree);
  }
  float close = 1.0 - smoothstep(1.1, 2.8, level); // cracks seen from nearby are lit by the sky
  groundFill = 1.0 + 0.9 * close * bare + 3.5 * fleck;
  groundSky = max(groundSky, 0.42 * close); // eyes get used to a deep gorge
  if (bare > 0.01) {
    // rock on three planes; the two steep ones dominate
    vec3 side = pow(abs(normal), vec3(4.0));
    side.y *= 0.7;
    side /= side.x + side.y + side.z;
    vec3 lift = vec3(0.0);
    float tone = 0.0, high = 0.0;
    if (side.x > 0.04) {
      vec4 t = groundOctaves(uRock, 1, way.zy, dx.zy, dy.zy, level, 1500.0);
      lift += side.x * vec3(0.0, t.y, t.x); tone += side.x * t.z; high += side.x * t.w;
    }
    if (side.z > 0.04) {
      vec4 t = groundOctaves(uRock, 2, way.xy + 17.0, dx.xy, dy.xy, level, 1500.0);
      lift += side.z * vec3(t.x, t.y, 0.0); tone += side.z * t.z; high += side.z * t.w;
    }
    if (side.y > 0.04) {
      vec4 t = groundOctaves(uRock, 0, way.xz + 41.0, dx.xz, dy.xz, level, 1500.0);
      lift += side.y * vec3(t.x, 0.0, t.y); tone += side.y * t.z; high += side.y * t.w;
    }
    // beds of harder and softer rock, tilted and bent
    vec2 bed = vec2((metres.x - metres.z) * 0.06, metres.y + 0.16 * metres.x - 0.10 * metres.z + 160.0 * wide.y + 30.0 * wide.z);
    vec2 bedX = vec2((dx.x - dx.z) * 0.06, dx.y + 0.16 * dx.x - 0.10 * dx.z),
      bedY = vec2((dy.x - dy.z) * 0.06, dy.y + 0.16 * dy.x - 0.10 * dy.z);
    vec4 thick = textureGrad(uNoise, bed / 420.0, bedX / 420.0, bedY / 420.0) - 0.5,
      thin = textureGrad(uNoise, bed / 67.0, bedX / 67.0, bedY / 67.0) - 0.5;
    float layers = (0.35 * thick.b + 0.6 * thin.b) * clamp(0.6 + 3.0 * wide.z, 0.15, 1.0);
    lift.y += 1.6 * thin.g;
    vec3 stone = uRockColour * mix(vec3(0.96, 1.03, 1.12), vec3(1.30, 1.20, 1.08), clamp(0.5 + 2.2 * wide.x + 0.8 * thick.b, 0.0, 1.0));
    stone = mix(stone, vec3(dot(stone, vec3(0.33))) * vec3(1.04, 1.02, 1.0), 0.55 * alpine);
    stone *= (1.0 - 0.16 * close) * (1.0 + mix(1.05, 0.5, close) * tone) * (1.0 + mix(1.0, 0.7, close) * layers) * (1.0 + 0.35 * ridge);
    // lichen and grass on ledges
    float ledge = smoothstep(0.15, 0.5, high + 0.6 * patchy + 0.5 * wide.z + 0.9 * (normal.y - 0.62));
    stone = mix(stone, cover * 0.8, (0.8 - 0.75 * alpine) * ledge * (1.0 - mask.r));
    colour = mix(colour, stone, bare);
    push = mix(push, lift * mix(1.05, 0.21, close), bare);
    groundRough = mix(groundRough, 0.86, bare);
  }

  // snow where it is cold, not where it would slide off
  float cold = 0.75 * mask.r + 0.45 * smoothstep(-500.0, 900.0, height - uSnowLine);
  float firm = max(slope, degrees(acos(fine.y)) * isKnown); // no snow on single facets of a wall
  float snow = smoothstep(0.42, 0.58, cold + 0.55 * wide.z + 0.3 * patchy - 1.3 * clamp(ridge, -0.3, 0.3) + 0.12 * grain + 0.18 * normal.z)
    * smoothstep(0.1, 0.35, cold)
    * (1.0 - smoothstep(40.0, 52.0, firm + 18.0 * wide.z + 12.0 * patchy + 14.0 * ridge + 1.5 * length(push)));
  snow *= 1.0 - mouth;
  if (snow > 0.01) {
    colour = mix(colour, uSnow * (1.0 + 0.10 * turf.z), snow);
    push = mix(push, vec3(turf.x, 0.0, turf.y) * mix(0.14, 0.03, lawn), snow);
    groundRough = mix(groundRough, 0.62, snow);
  }
  push *= uGroundLook.z;
  if (uGroundLook.x > 0.5) {
    Soils soils = Soils(max(bare, 0.75 * max(scree, 0.6 * barren)), sand, snow, wood);
    colour = drawnGround(metres, away, isKnown, soils, normal, push);
    groundFill = 1.0 + 1.6 * fleck;
  }
  // wet ground at rivers and at the waterline
  float wet = max(smoothstep(0.35, 0.9, mask.a + 0.5 * patchy) * 0.6, 1.0 - smoothstep(0.1, 0.9, -waterDepth + 0.6 * grain));
  colour *= 1.0 - 0.45 * wet * (1.0 - snow);
  groundRough = mix(groundRough, 0.8, wet * (1.0 - snow));

  colour *= 1.0 - 0.45 * (1.0 - smoothstep(0.97, 1.18, boreEdge)) - 0.3 * mouth; // the edge itself is worn and shaded

  if (waterDepth > 0.0) {
    float deep = smoothstep(0.0, 6.0, waterDepth);
    vec3 bottom = uBedColour * (0.8 + 0.9 * turf.z + 0.8 * wide.z + 0.5 * patchy);
    colour = mix(mix(colour, bottom, smoothstep(0.0, 1.5, waterDepth)), bottom, deep);
    push *= 1.0 - deep;
    normal = normalize(mix(normal, vec3(0.0, 1.0, 0.0), 0.35 + 0.65 * smoothstep(0.0, 25.0, waterDepth)));
    groundSky = 1.0;
    groundSun = mix(groundSun, 1.0, smoothstep(0.0, 60.0, waterDepth));
  }
  groundNormal = normalize(normal - (push - dot(push, normal) * normal));
  return max(colour, vec3(0.004));
}

// Light on its way through the water: down with the sun and up to the eye.
vec3 throughWater(vec3 colour, vec3 point) {
  if (waterDepth <= 0.0) return colour;
  float look = abs(normalize(cameraPosition - point).y);
  float path = waterDepth * (1.15 + 1.0 / sqrt(1.0 - (1.0 - look * look) / 1.77));
  vec2 inside = abs(vGround.xz / (uMetres * 1000.0));
  path += 90.0 * smoothstep(0.485, 0.5, max(inside.x, inside.y)); // meets the open sea around the map
  vec3 left = exp(-path * vec3(0.30, 0.062, 0.050));
  vec3 murky = exp(-path * vec3(0.20, 0.022, 0.012));
  return colour * left + (uDeep + vec3(0.0, 0.055, 0.060) * murky) * (1.0 - left);
}
`;

const woodColour = () =>
  saturated(times(WOOD_COLOUR, colourShift('palette.mixed')), STYLE.trees.sat);

/** How far the crowns of so many trees a hectare close over the ground, 0..255. */
const woodShare = (perHa) => Math.round(255 * smooth((perHa - 15) / 110));

/** What the mask is made of besides the biomes: the rivers and the plants of the zones. */
const maskSources = (side) => ({
  water: boxBlur(Float32Array.from(rasterLines(recordsLeftIn('rivers', 'scene'), side)), side, 1),
  woods: BIOMES.map(({id}) => woodShare(vegOfBiome(id).perHa)),
  zoneWoods: vegZones.map(({perHa}) => woodShare(perHa)),
  zoneNumbers: vegZones.length ? rasterAreas(vegZones, side) : null,
});

/**
 * @param {Uint8Array} data of the whole mask
 * @param {MapPatch} patch in texels of the mask
 * @returns {number[]} heights of the snow in the patch
 */
function paintGroundMask(data, side, {x0, y0, x1, y1}, {water, woods, zoneWoods, zoneNumbers}) {
  const heights = [];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = Math.floor((y * N) / side) * N + Math.floor((x * N) / side),
        at = (y * side + x) * 4,
        id = bioIdx[i] || 0;
      if (id === 1 && elev[i] > seaLevel()) heights.push(elev[i]);
      data[at] = id === 1 ? 255 : 0;
      data[at + 1] = zoneNumbers?.[y * side + x]
        ? zoneWoods[zoneNumbers[y * side + x] - 1]
        : woods[id] || 0;
      data[at + 2] = id === 8 ? 255 : 0;
      data[at + 3] = clamp(water[y * side + x] + (id === 11 ? 130 : 0), 0, 255);
    }
  return heights;
}

/** What the map says about its pixels besides their colour: snow, forest, desert, wet ground. */
function groundMask3D(THREE) {
  const side = Math.min(N, GROUND_MASK_SIDE),
    data = new Uint8Array(side * side * 4);
  bioSync();
  const heights = paintGroundMask(
    data,
    side,
    {x0: 0, y0: 0, x1: side, y1: side},
    maskSources(side),
  );
  const texture = new THREE.DataTexture(data, side, side, THREE.RGBAFormat);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  // a few low glacier tongues do not make the snow line
  heights.sort((a, b) => a - b);
  return {texture, snowLine: heights[Math.floor(heights.length * 0.1)] ?? 1e6};
}

const LAKE_MAP_SIDE = 1024; // widest texture of the lakes; an outline is exact at any side
const LAKE_EDGE = 3; // texels on both sides of a shore that know their distance from it

/**
 * The lakes as numbers for the ground: per texel the level, also a little outside, and the metres to
 * the outline, positive inside.
 */
function lakeLevels3D(THREE) {
  const shown = recordsLeftIn('lakes', 'scene');
  const side = shown.length ? Math.min(N, LAKE_MAP_SIDE) : 1,
    texel = (meta.km * 1000) / side,
    data = new Float32Array(side * side * 2);
  for (let k = 0; k < data.length; k += 2) {
    data[k] = -1e5;
    data[k + 1] = -LAKE_EDGE * texel;
  }
  for (const {pts, level} of shown)
    drawLake(
      data,
      side,
      pts.map((p) => p.map((v) => (v / N) * side - 0.5)),
      {level, texel},
    );
  const texture = new THREE.DataTexture(data, side, side, THREE.RGFormat, THREE.FloatType);
  texture.internalFormat = 'RG32F'; // three.js does not know it
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  // the page does not need its copy once it is on the graphics card
  texture.onUpdate = () => (texture.image = {data: null, width: side, height: side});
  return texture;
}

/** Writes one lake, its outline in texels. */
function drawLake(data, side, outline, {level, texel}) {
  const set = (x, y, metres) => {
    if (x < 0 || y < 0 || x >= side || y >= side) return;
    const at = (y * side + x) * 2;
    data[at] = Math.max(data[at], level);
    data[at + 1] = Math.max(data[at + 1], metres);
  };
  const near = new Map(); // texel → distance to the outline
  outline.forEach((a, k) => {
    const b = outline[(k + 1) % outline.length],
      [x0, x1, y0, y1] = [0, 1].flatMap((axis) => [
        Math.max(0, Math.ceil(Math.min(a[axis], b[axis]) - LAKE_EDGE)),
        Math.min(side - 1, Math.floor(Math.max(a[axis], b[axis]) + LAKE_EDGE)),
      ]);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const away = segmentDistance(a, b, x, y),
          at = y * side + x;
        if (away < Math.min(LAKE_EDGE, near.get(at) ?? Infinity)) near.set(at, away);
      }
  });
  // row by row, between the crossings of the outline
  const rows = outline.map((p) => p[1]),
    last = Math.min(side - 1, Math.floor(rows.reduce((v, y) => Math.max(v, y), -1)));
  const inside = new Set();
  for (
    let y = Math.max(0, Math.ceil(rows.reduce((v, r) => Math.min(v, r), side)));
    y <= last;
    y++
  ) {
    const cuts = [];
    outline.forEach(([ax, ay], k) => {
      const [bx, by] = outline[(k + 1) % outline.length];
      if (ay <= y !== by <= y) cuts.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    });
    cuts.sort((p, q) => p - q);
    for (let k = 1; k < cuts.length; k += 2)
      for (let x = Math.max(0, Math.ceil(cuts[k - 1])); x <= cuts[k] && x < side; x++) {
        const at = y * side + x;
        if (near.has(at)) inside.add(at);
        else set(x, y, LAKE_EDGE * texel);
      }
  }
  for (const [at, away] of near)
    set(at % side, Math.floor(at / side), (inside.has(at) ? 1 : -1) * away * texel);
}

/** Tells the surface textures where the camera is, worked out with all digits. */
function placeOctaves() {
  const {camera, THREE} = T3,
    {x, y, z} = camera.position;
  octavePhases.value ||= Array.from({length: 3 * OCTAVE_COUNT}, () => new THREE.Vector2());
  const east = x * meta.km,
    up = (y / vExag()) * meta.km + built.baseH,
    south = z * meta.km;
  [
    [east, south],
    [south, up],
    [east, up],
  ].forEach(([a, b], plane) => {
    for (let n = 0; n < OCTAVE_COUNT; n++) {
      const c = Math.cos(octaveTurn(n)),
        s = Math.sin(octaveTurn(n)),
        size = octaveSize(n);
      octavePhases.value[plane * OCTAVE_COUNT + n].set(
        wrapped((c * a - s * b) / size),
        wrapped((s * a + c * b) / size),
      );
    }
  });
}

const groundSwitches = {
  uPhase: octavePhases,
  uHasWater: {value: 1}, // whether the water is shown
  uFootprint: {value: 0.001}, // metres per pixel at a distance of one metre
  uWood: {value: null}, // metres between which the crowns from above replace the floor of a wood
  uFineReach: {value: null}, // world units between which the finest level takes over from the mesh
};

/** Whether the ground can have the natural material; what kind of ground it draws is a matter of the style. */
const hasNaturalGround3D = () => hasRichLook3D() && !built.window;

/** @param {THREE.MeshStandardMaterial} material with the colours of the map as its texture */
function addNaturalGround3D(material, THREE) {
  const tiles = groundTextures3D(THREE),
    mask = groundMask3D(THREE),
    lakeMap = lakeLevels3D(THREE);
  material.userData.groundMask = mask.texture; // a stroke changes it, see view3d-stroke-colour.js
  groundSwitches.uFineReach.value ||= new THREE.Vector2(30, 60);
  groundSwitches.uWood.value ||= new THREE.Vector2(-2, -1);
  material.addEventListener('dispose', () => {
    mask.texture.dispose();
    lakeMap.dispose();
  });
  const uniforms = {
    ...AIR,
    ...reliefUniforms,
    ...groundSwitches,
    uMask: {value: mask.texture},
    uLakes: {value: lakeMap},
    uRock: {value: tiles.rock},
    uStones: {value: tiles.stones},
    uTurf: {value: tiles.turf},
    uGrass: {value: tiles.grass},
    uCrowns: {value: tiles.crowns},
    uNoise: {value: tiles.wave},
    // as the trees look from above: some broadleaf ones among conifers
    uWoodColour: {value: new THREE.Vector3(...woodColour())},
    uRockColour: {value: lin(THREE, STYLE.palette.rock)},
    uSandColour: {
      value: lin(THREE, STYLE.palette.sand)
        .lerp(lin(THREE, STYLE.palette.seabed), 0.5)
        .multiplyScalar(0.85),
    },
    uBedColour: {value: lin(THREE, STYLE.palette.seabed)},
    uDeep: {value: deepWater3D(THREE)},
    uMapSide: {value: material.map.image.width},
    uSnowLine: {value: mask.snowLine},
    uBase: {value: built.baseH},
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      'attribute vec4 fine;\nuniform float uMetres, uBase;\nvarying vec3 vGround, vMeshNormal;\nvarying float vFine;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vec4 standing = modelMatrix * vec4(transformed, 1.0);
         vGround = vec3(standing.x * uMetres, transformed.y * uMetres + uBase, standing.z * uMetres);
         vMeshNormal = normal;
         vFine = fine.w;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `${AIR_GLSL}
         ${OCTAVES_GLSL}
         ${GROUND_GLSL}
         ${PALE_SHADOW_GLSL}
         void main() {`,
      )
      .replace(
        '#include <map_fragment>',
        'diffuseColor.rgb = paintGround(vGround, normalize(vMeshNormal));',
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = groundRough;')
      .replace(
        '#include <normal_fragment_maps>',
        'normal = normalize(normalMatrix * groundNormal);',
      )
      .replace(
        'vec3 outgoingLight =',
        `reflectedLight.directDiffuse = steppedSun(reflectedLight.directDiffuse * groundSun, diffuseColor.rgb, uGroundLook.w);
         reflectedLight.directSpecular *= groundSun * step(waterDepth, 0.0) * mix(1.0, 0.35, smoothstep(0.86, 0.95, groundRough)); // plants do not shine
         // light thrown back by the ground around shapes the side away from the sun
         reflectedLight.indirectDiffuse *= groundSky * groundFill * (1.05 - 0.8 * dot(groundNormal, normalize(vec3(uSun.x, 0.0, uSun.z))));
         vec3 outgoingLight =`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `vec3 standing = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
         gl_FragColor.rgb = throughWater(gl_FragColor.rgb, standing);
         if (waterDepth > 0.0) standing = waterEntry(standing, standing.y + waterDepth * uStretch / uMetres);
         gl_FragColor.rgb = throughAir(gl_FragColor.rgb, standing);
         #include <tonemapping_fragment>`,
      );
  };
}
