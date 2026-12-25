/* ================= 3D ground: tiling surface textures ================= */
// The graphics card draws the small forms itself: rock with blocks and cracks, stones, turf, grass and a
// soft noise. All tile without a seam and hold the gradient of a height in red and green, a tone in
// blue and the height in alpha. They have no size of their own: see groundOctaves.
const GROUND_TILE_GLSL = `
uvec2 mixed(ivec2 cell, int period, int seed) {
  uvec2 v = uvec2((cell % period + period) % period) * 1664525u + uint(seed) * 1013904223u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u;
  v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u;
  return v;
}
vec2 dice(ivec2 cell, int period, int seed) { return vec2(mixed(cell, period, seed)) / 4294967295.0; }
float value(vec2 at, int period, int seed) {
  vec2 p = at * float(period), f = fract(p), s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(floor(p));
  return mix(mix(dice(c, period, seed).x, dice(c + ivec2(1, 0), period, seed).x, s.x),
    mix(dice(c + ivec2(0, 1), period, seed).x, dice(c + ivec2(1, 1), period, seed).x, s.x), s.y);
}
float cloudy(vec2 at, int period, int count, int seed) {
  float sum = 0.0, part = 0.5, all = 0.0;
  for (int k = 0; k < count; k++) {
    sum += part * value(at, period, seed + k); all += part; part *= 0.5; period *= 2;
  }
  return sum / all;
}
float ridged(vec2 at, int period, int count, int seed) {
  float sum = 0.0, part = 0.5, all = 0.0;
  for (int k = 0; k < count; k++) {
    float v = 1.0 - abs(2.0 * value(at, period, seed + k) - 1.0);
    sum += part * v * v; all += part; part *= 0.5; period *= 2;
  }
  return sum / all;
}
// distance to the border of the cell, a number of the cell and the way to its centre
vec4 cells(vec2 at, int period, int seed) {
  vec2 p = at * float(period), f = fract(p), near = vec2(0.0);
  ivec2 c = ivec2(floor(p)), own = c;
  float best = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 r = vec2(i, j) + dice(c + ivec2(i, j), period, seed) - f;
    if (dot(r, r) < best) { best = dot(r, r); near = r; own = c + ivec2(i, j); }
  }
  float edge = 9.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 r = vec2(i, j) + dice(c + ivec2(i, j), period, seed) - f;
    if (dot(r - near, r - near) > 1e-5) edge = min(edge, dot(0.5 * (r + near), normalize(r - near)));
  }
  return vec4(edge, dice(own, period, seed + 9).x, near);
}
float tilted(vec4 cell, float turn) {
  float a = 6.2832 * fract(cell.y * 7.31 + turn);
  return dot(cell.zw, vec2(cos(a), sin(a)));
}
// height and tone
vec2 rock(vec2 at) {
  vec2 bent = at + 0.05 * (vec2(cloudy(at, 5, 4, 3), cloudy(at, 5, 4, 23)) - 0.5);
  vec4 big = cells(bent, 4, 1), mid = cells(bent + 0.02 * value(at, 19, 8), 11, 5),
    small = cells(bent, 29, 7);
  float rough = ridged(bent, 6, 6, 31), fine = cloudy(at, 24, 4, 41);
  float gap = smoothstep(0.0, 0.05, big.x) * 0.5 + 0.5, slit = smoothstep(0.0, 0.07, mid.x),
    chip = smoothstep(0.0, 0.1, small.x);
  float height = 0.30 * tilted(big, 0.1) + 0.17 * tilted(mid, 0.6) + 0.045 * tilted(small, 0.3)
    + 0.42 * rough + 0.10 * fine + 0.10 * gap + 0.05 * slit * big.y + 0.015 * chip;
  float tone = 0.5 + 0.26 * (big.y - 0.5) + 0.22 * (mid.y - 0.5) + 0.12 * (small.y - 0.5)
    + 0.55 * (cloudy(bent, 4, 6, 61) - 0.5) + 0.35 * (rough - 0.45)
    - 0.22 * (1.0 - gap) - 0.16 * (1.0 - slit) * big.y - 0.05 * (1.0 - chip);
  return vec2(height * 0.8, tone);
}
vec2 stones(vec2 at) {
  vec2 bent = at + 0.012 * (vec2(cloudy(at, 13, 3, 3), cloudy(at, 13, 3, 23)) - 0.5);
  float height = 0.12 * cloudy(at, 6, 5, 11), tone = 0.40 + 0.4 * (cloudy(at, 5, 5, 71) - 0.5);
  for (int k = 0; k < 3; k++) {
    int period = k == 0 ? 53 : k == 1 ? 27 : 12;
    vec4 stone = cells(bent + float(k) * 0.137, period, 3 + k * 8);
    float size = k == 0 ? 1.0 : step(k == 1 ? 0.45 : 0.78, stone.y),
      dome = smoothstep(0.02, 0.30, stone.x) * size / float(period);
    float top = dome * 3.4 + dome * tilted(stone, 0.2) * 1.8;
    if (dome > 0.0 && top + float(k) * 0.02 > height - 0.05) tone = mix(tone,
      0.36 + 0.36 * fract(stone.y * 9.7) + 0.08 * smoothstep(0.0, 0.3, stone.x), smoothstep(0.0, 0.1, stone.x) * size);
    height = max(height, top + 0.1 * float(k > 0) * size * 0.3 + 0.05);
  }
  return vec2(height * 1.4, tone + 0.12 * (cloudy(at, 60, 2, 5) - 0.5));
}
vec2 turf(vec2 at) {
  float tuft = cells(at + 0.02 * cloudy(at, 12, 3, 4), 34, 3).x, wide = cloudy(at, 5, 6, 13),
    blade = cloudy(at, 90, 3, 27);
  float height = 0.16 * wide + 0.05 * smoothstep(0.0, 0.5, tuft) + 0.035 * blade;
  return vec2(height * 1.6,
    0.5 + 0.7 * (wide - 0.5) + 0.30 * (blade - 0.5) + 0.22 * (smoothstep(0.0, 0.4, tuft) - 0.6));
}
// blades lying over each other, seen from above; the upper ones are lighter
vec2 grass(vec2 at) {
  float height = 0.0, tone = 0.12 + 0.2 * cloudy(at, 30, 3, 19), swirl = 6.2832 * cloudy(at, 3, 2, 91);
  for (int k = 0; k < 5; k++) {
    const int period = 40;
    vec2 p = at * float(period) + float(k) * 0.37;
    ivec2 c = ivec2(floor(p));
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      ivec2 cell = c + ivec2(i, j);
      vec2 luck = dice(cell, period, 5 + k * 3), kind = dice(cell, period, 6 + k * 3);
      float angle = swirl + 3.6 * (kind.x - 0.5), reach = 1.0 + 0.9 * kind.y;
      vec2 way = vec2(cos(angle), sin(angle)), from = p - vec2(cell) - luck;
      float along = dot(from, way) / reach, aside = dot(from, vec2(-way.y, way.x)) - 0.25 * (kind.x - 0.5) * along * along;
      float width = 0.13 * (1.0 - along * along), over = 1.0 - smoothstep(0.6 * width, width, abs(aside));
      if (along < 0.0 || along > 1.0) continue;
      float top = (0.35 * float(k) + along + 0.4 * luck.x) * 0.012;
      if (top * over <= height) continue;
      height = top * over;
      tone = mix(tone, 0.26 + 0.09 * float(k) + 0.22 * along + 0.24 * (luck.y - 0.5), over);
    }
  }
  return vec2(height, tone);
}
// a closed wood from above: round crowns of several sizes, dark between them
vec2 crowns(vec2 at) {
  vec2 bent = at + 0.016 * (vec2(cloudy(at, 22, 3, 3), cloudy(at, 22, 3, 23)) - 0.5);
  float height = 0.0, tone = 0.2;
  for (int k = 0; k < 2; k++) {
    int period = k == 0 ? 15 : 11;
    vec4 crown = cells(bent + float(k) * 0.373, period, 3 + k * 8);
    float size = 0.55 + 0.25 * crown.y, away = length(crown.zw) / size,
      dome = sqrt(max(0.0, 1.0 - away * away)) * size, top = (dome + 0.5 * crown.y) / float(period);
    if (dome <= 0.0 || top <= height) continue;
    height = top;
    tone = 0.30 + 0.45 * dome + 0.30 * (crown.y - 0.5);
  }
  float leaves = cloudy(at, 70, 3, 5) - 0.5;
  return vec2(height * 0.8 + 0.012 * leaves, tone + 0.5 * leaves);
}
vec2 wave(vec2 at) {
  float form = cloudy(at + 0.04 * cloudy(at, 6, 3, 2), 5, 7, 5);
  float swell = ridged(at + 0.05 * cloudy(at, 4, 3, 9), 9, 4, 77);
  return vec2(0.20 * cloudy(at, 9, 4, 50) + 0.06 * swell, form);
}
`;

// the second pass: gradient of the drawn heights
const GROUND_SLOPE_GLSL = `
uniform sampler2D uForm;
uniform float uTexel;
void main() {
  vec4 here = texture(uForm, vAt);
  vec2 slope = vec2(texture(uForm, vAt + vec2(uTexel, 0.0)).x - texture(uForm, vAt - vec2(uTexel, 0.0)).x,
    texture(uForm, vAt + vec2(0.0, uTexel)).x - texture(uForm, vAt - vec2(0.0, uTexel)).x) / (2.0 * uTexel);
  drawn = vec4(clamp(slope * 0.125 + 0.5, 0.0, 1.0), here.yx);
}`;

const GROUND_TILES = {rock: 1024, stones: 512, turf: 512, grass: 1024, crowns: 512, wave: 512}; // texels a side
let groundTiles = null; // made once per page
let groundPrograms = null; // name → program, until they are used

// These programs are heavy. All are handed over before the first is needed, so that the browser
// compiles them side by side, and none is asked for its state, which would wait for it.
function startGroundPrograms() {
  const gl = T3.renderer.getContext();
  const shader = (type, source) => {
    const made = gl.createShader(type);
    gl.shaderSource(
      made,
      `#version 300 es\nprecision highp float;\nprecision highp int;\n${source}`,
    );
    gl.compileShader(made);
    return made;
  };
  const program = (fragment) => {
    const made = gl.createProgram();
    // one triangle over the whole target
    gl.attachShader(
      made,
      shader(
        gl.VERTEX_SHADER,
        `out vec2 vAt;
         void main() {
           vAt = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0;
           gl_Position = vec4(vAt * 2.0 - 1.0, 0.0, 1.0);
         }`,
      ),
    );
    gl.attachShader(made, shader(gl.FRAGMENT_SHADER, `in vec2 vAt;\nout vec4 drawn;\n${fragment}`));
    gl.linkProgram(made);
    return made;
  };
  groundPrograms = {slope: program(GROUND_SLOPE_GLSL)};
  for (const name of Object.keys(GROUND_TILES))
    groundPrograms[name] = program(
      `${GROUND_TILE_GLSL}\nvoid main() { drawn = vec4(${name}(vAt), 0.0, 1.0); }`,
    );
}

/** @returns {{rock: THREE.Texture, stones: THREE.Texture, turf: THREE.Texture, grass: THREE.Texture, crowns: THREE.Texture, wave: THREE.Texture}} */
function groundTextures3D(THREE) {
  if (groundTiles) return groundTiles;
  if (!groundPrograms) startGroundPrograms();
  const {renderer} = T3,
    gl = renderer.getContext(),
    empty = gl.createVertexArray();
  const draw = (program, target) => {
    renderer.setRenderTarget(target);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(program);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const bind = (target) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, renderer.properties.get(target.texture).__webglTexture);
  };
  const wrap = {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false};
  // eight bits are too few to take a gradient from
  const type = renderer.extensions.get('EXT_color_buffer_float')
    ? THREE.HalfFloatType
    : THREE.UnsignedByteType;
  const {slope} = groundPrograms;
  groundTiles = {};
  for (const [name, side] of Object.entries(GROUND_TILES)) {
    const form = new THREE.WebGLRenderTarget(side, side, {...wrap, type});
    const target = new THREE.WebGLRenderTarget(side, side, {
      ...wrap,
      minFilter: THREE.LinearMipmapLinearFilter,
      generateMipmaps: true,
      anisotropy: 4,
    });
    draw(groundPrograms[name], form);
    renderer.setRenderTarget(target);
    bind(form);
    gl.useProgram(slope);
    gl.uniform1f(gl.getUniformLocation(slope, 'uTexel'), 1 / side);
    draw(slope, target);
    bind(target);
    gl.generateMipmap(gl.TEXTURE_2D);
    renderer.state.reset();
    form.dispose();
    groundTiles[name] = target.texture;
  }
  for (const program of Object.values(groundPrograms)) gl.deleteProgram(program);
  groundPrograms = null;
  gl.deleteVertexArray(empty);
  renderer.setRenderTarget(null);
  return groundTiles;
}
