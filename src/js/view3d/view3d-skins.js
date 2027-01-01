/* ================= 3D buildings: plaster, stone, tiles and paving ================= */
// One material for everything people have built. A vertex says what it is made of and where it lies on
// its wall in metres; stones, tiles, windows and boards are worked out for every pixel.
const SKIN = {
  plain: 0,
  plaster: 1, // with windows where the wall has room for them
  masonry: 2,
  tiles: 3,
  thatch: 4,
  boards: 5,
  cobbles: 6,
  earth: 7,
};

const SKIN_GLSL = `
uniform sampler2D uNoise, uShade;
varying vec4 vSkin; // along the wall, up the wall, what it is made of, width of a bay with a window
varying vec3 vPlace;
float skinDice(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// stones in rows: height in metres and a number of the stone
vec2 stonesAt(vec2 at, vec2 size, float joint, float round_) {
  float row = floor(at.y / size.y), shift = 0.5 * mod(row, 2.0) + 0.3 * skinDice(vec2(row, 3.0));
  float along = at.x / size.x + shift, stone = floor(along);
  vec2 inside = vec2(fract(along), fract(at.y / size.y));
  // some stones are split in two
  float number = skinDice(vec2(stone, row));
  if (number > 0.72) { inside.x = fract(inside.x * 2.0); number = skinDice(vec2(stone + step(0.5, fract(along)) * 0.5, row + 9.0)); }
  vec2 edge = min(inside, 1.0 - inside) * size * vec2(number > 0.72 ? 0.5 : 1.0, 1.0);
  float rough = texture2D(uNoise, at * 0.9).b - 0.5;
  float body = smoothstep(0.0, round_, min(edge.x, edge.y) - joint * (0.8 + rough));
  return vec2(body * (0.75 + 0.5 * number) + 0.5 * rough * body, number);
}
// rounded stones of all shapes: how high, and a number of the stone
vec2 cobblesAt(vec2 at) {
  vec2 cell = floor(at), part = at - cell;
  float first = 9.0, second = 9.0, number = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 there = vec2(i, j), whole = cell + there;
    vec2 away = there + 0.5 + 0.55 * (vec2(skinDice(whole), skinDice(whole + 71.0)) - 0.5) - part;
    away = abs(away);
    float far = mix(length(away), max(away.x, away.y), 0.5);
    if (far < first) { second = first; first = far; number = skinDice(whole + 13.0); }
    else second = min(second, far);
  }
  return vec2(smoothstep(0.02, 0.32, second - first), number);
}
// height of the surface in metres and a tone around one
vec2 skinAt(vec2 at, float kind) {
  float cloud = texture2D(uNoise, at / 5.3).b - 0.5, grain = texture2D(uNoise, at / 0.7).b - 0.5;
  if (kind < 1.5) return vec2(0.004 * grain, 1.0 + 0.25 * cloud + 0.10 * grain);
  if (kind < 2.5) {
    vec2 stone = stonesAt(at, vec2(0.78, 0.38), 0.012, 0.045);
    return vec2(0.03 * stone.x, (0.62 + 0.38 * min(1.0, stone.x * 1.6)) * (0.80 + 0.42 * stone.y) * (1.0 + 0.5 * cloud));
  }
  if (kind < 3.5) {
    float row = floor(at.y / 0.34), column = at.x / 0.21 + 0.5 * mod(row, 2.0), up = fract(at.y / 0.34);
    float arch = 1.0 - pow(abs(fract(column) * 2.0 - 1.0), 2.0), number = skinDice(vec2(floor(column), row));
    return vec2(0.045 * arch - 0.03 * up, (0.55 + 0.5 * arch) * (0.78 + 0.45 * number) * (1.0 - 0.35 * smoothstep(0.82, 1.0, up)) * (1.0 + 0.6 * cloud));
  }
  if (kind < 4.5) {
    float straw = texture2D(uNoise, at * vec2(2.4, 0.22)).b - 0.5, layer = fract(at.y / 0.55);
    return vec2(0.06 * straw - 0.03 * layer, 1.0 + 1.1 * straw + 0.5 * cloud - 0.25 * smoothstep(0.85, 1.0, layer));
  }
  if (kind < 5.5) {
    float board = floor(at.y / 0.21), gap = abs(fract(at.y / 0.21) - 0.5) * 2.0;
    float vein = texture2D(uNoise, at * vec2(0.16, 2.1) + skinDice(vec2(board))).b - 0.5;
    return vec2(0.012 * (1.0 - smoothstep(0.8, 1.0, gap)), (0.78 + 0.35 * skinDice(vec2(board, 4.0)) + 0.8 * vein) * (1.0 - 0.6 * smoothstep(0.86, 1.0, gap)));
  }
  if (kind < 6.5) {
    vec2 stone = cobblesAt(at / 0.19);
    return vec2(0.03 * stone.x, (0.5 + 0.5 * stone.x) * (0.80 + 0.42 * stone.y) * (1.0 + 0.8 * cloud));
  }
  float stones = texture2D(uNoise, at / 1.7 + 0.3).b - 0.5;
  return vec2(0.03 * stones, 1.0 + 0.9 * cloud + 0.7 * stones + 0.4 * grain);
}
// a bay with a window: rgb and how much of it covers the wall
vec4 windowAt(vec2 at, float bay, float house, vec3 sky) {
  if (bay < 0.5) return vec4(0.0);
  vec2 cell = vec2(mod(at.x, bay) - bay * 0.5, mod(at.y, 3.2)); // y counts down from the eaves
  float aside = abs(cell.x), middle = abs(cell.y - 1.38);
  if (aside > 0.95 || middle > 0.78) return vec4(0.0);
  if (aside < 0.45 && middle < 0.66) {
    float bars = step(aside, 0.025) + step(abs(middle - 0.2), 0.02) + step(0.40, aside) + step(0.61, middle);
    vec3 glass = mix(vec3(0.015, 0.02, 0.026), sky, 0.10 + 0.15 * skinDice(floor(at / vec2(bay, 3.2)) + house));
    // the wall is thick: its edge shades the upper part of the window
    glass *= 0.4 + 0.6 * smoothstep(0.72, 1.0, cell.y);
    return vec4(mix(glass, vec3(0.20, 0.15, 0.10), min(1.0, bars)), 1.0);
  }
  if (aside > 0.5 && aside < 0.92 && middle < 0.68) {
    float slat = 0.7 + 0.3 * smoothstep(0.1, 0.5, fract(cell.y * 11.0));
    vec3 paint = house < 0.33 ? vec3(0.045, 0.085, 0.060) : house < 0.66 ? vec3(0.05, 0.075, 0.11) : vec3(0.13, 0.065, 0.035);
    return vec4(paint * slat, 1.0);
  }
  return aside < 0.52 && middle < 0.76 ? vec4(vec3(0.30, 0.27, 0.22), 1.0) : vec4(0.0);
}
uniform vec3 uSkinLook; // kind, steps of light, outline
vec3 skinSlope; // of the surface, along the picture
vec3 paintSkin(vec3 colour) {
  float kind = floor(vSkin.z + 0.5), house = fract(vSkin.z + 0.5);
  skinSlope = vec3(0.0);
  if (kind < 0.5) return colour;
  vec2 at = vSkin.xy, dx = dFdx(at), dy = dFdy(at);
  float foot = max(length(dx), length(dy)), fine = 1.0 - smoothstep(0.05, 0.22, foot);
  float drawn = uSkinLook.x;
  if (drawn > 2.5 && drawn < 3.5) at = (floor(at / 0.16) + 0.5) * 0.16; // square texels
  vec2 here = vec2(0.0, 1.0);
  if (fine > 0.0) {
    here = skinAt(at, kind);
    if (foot < 0.06) skinSlope = vec3(skinAt(at + dx, kind).x - here.x, skinAt(at + dy, kind).x - here.x, 1.0 - smoothstep(0.02, 0.06, foot));
  }
  if (drawn > 0.5) skinSlope.xy *= drawn < 1.5 ? 0.4 : 0.0;
  // a drawn surface has less of its stones, or none
  if (drawn > 0.5) here.y = mix(1.0, here.y, drawn < 1.5 ? 0.5 : drawn < 2.5 ? 0.0 : drawn < 3.5 ? 0.6 : 0.18);
  if (drawn > 2.5 && drawn < 3.5) here.y = floor(here.y * 5.0 + 0.5) / 5.0;
  float mean = kind < 1.5 || kind > 3.5 ? 1.0 : 0.86; // joints and gaps darken from afar as well
  float blotch = 1.0 + 0.35 * (texture2D(uNoise, at / 11.0).b - 0.5);
  if (drawn > 0.5 && drawn < 1.5) here.y *= 0.9 + 0.5 * (texture2D(uNoise, at * vec2(0.5, 0.06)).b - 0.3); // brush strokes
  if (drawn > 1.5) { mean = 1.0; blotch = 1.0; }
  colour *= mix(mean * blotch, here.y, fine);
  // ink under the eaves and along the rows of a roof
  if (uSkinLook.z > 0.0 && kind < 5.5) {
    float line = 0.05 * uSkinLook.z + foot;
    colour *= 1.0 - 0.8 * min(1.0, uSkinLook.z) * (1.0 - smoothstep(line * 0.5, line, abs(at.y))) * (1.0 - smoothstep(0.1, 0.5, foot));
  }
  if (kind < 1.5) {
    vec4 bay = windowAt(at, vSkin.w, house, 0.7 * uSkyLow);
    colour = mix(colour, bay.rgb, bay.a);
  }
  return colour;
}
// the surface leans as its height changes from pixel to pixel
vec3 leaned(vec3 normal, vec3 point) {
  vec3 x = dFdx(point), y = dFdy(point), a = cross(y, normal), b = cross(normal, x);
  float area = dot(x, a);
  vec3 lean = sign(area) * (skinSlope.x * a + skinSlope.y * b) / uMetres;
  return normalize(abs(area) * normal - lean * skinSlope.z);
}
`;

// All towns and roads share one material: a program that loses its last user is compiled again.
const SKINS = {material: null, key: ''};

function sharedSkin3D(THREE) {
  const key = builtKey();
  if (SKINS.key === key) return SKINS.material;
  SKINS.material?.dispose();
  SKINS.material = skinMaterial3D(THREE);
  SKINS.key = key;
  return SKINS.material;
}

/** @returns {THREE.MeshStandardMaterial} for a mesh of BuildSketch */
function skinMaterial3D(THREE) {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0,
    side: THREE.DoubleSide,
    shadowSide: THREE.BackSide, // else the sunny walls shade themselves in stripes
  });
  if (!hasRichLook3D()) return material;
  const uniforms = {
    ...AIR,
    uShade: reliefUniforms.uShade,
    uNoise: {value: groundTextures3D(THREE).wave},
  };
  const isWindow = !!built.window;
  material.userData.isHazy = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      'attribute vec4 skin;\nvarying vec4 vSkin;\nvarying vec3 vPlace;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vSkin = skin;
         vPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${AIR_GLSL}\n${SKIN_GLSL}\n${PALE_SHADOW_GLSL}\nvoid main() {`)
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb = paintSkin(diffuseColor.rgb);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        'if (skinSlope.z > 0.0) normal = leaned(normal, -vViewPosition);',
      )
      .replace(
        'vec3 outgoingLight =',
        `float mountain = ${isWindow ? '1.0' : 'texture2D(uShade, vPlace.xz * 0.001 + 0.5).r'};
         mountain = mix(1.0 - uShadow, 1.0, mountain);
         reflectedLight.directDiffuse = steppedSun(reflectedLight.directDiffuse * mountain, diffuseColor.rgb, uSkinLook.y);
         reflectedLight.directSpecular *= 0.3 * mountain;
         vec3 outgoingLight =`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        'gl_FragColor.rgb = throughAir(gl_FragColor.rgb, vPlace);\n#include <tonemapping_fragment>',
      );
  };
  material.customProgramCacheKey = () => `skin-${isWindow}`;
  return material;
}
