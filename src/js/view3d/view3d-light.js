/* ================= 3D light: sun, sky, haze and the shade of the relief ================= */
// The natural look has one sun, that of the style of the world. The sky, the haze over distance, the reflections on the
// water and the light on the ground all follow from it, so they agree with each other.

/** Uniforms that all natural materials share. The second part is the style, see appearance/scene-style.js. */
const AIR = {
  uSun: {value: null}, // unit vector
  uMetres: {value: 1}, // per world unit
  uStretch: {value: 1}, // vertical scale of the view
  uTime: {value: 0},
  uSeaLevel: {value: 0}, // m
  uSkyHigh: {value: null},
  uSkyLow: {value: null},
  uSunTint: {value: null},
  uHazeTint: {value: null},
  uHaze: {value: 1}, // as dense as usual
  uGrade: {value: null}, // saturation, contrast
  uSunLight: {value: null},
  uSkyLight: {value: null},
  uGroundLight: {value: null},
  uShadow: {value: 1}, // how dark a shadow is, 0..1
  uLeaf: {value: null}, // a colour for each of PLANT_KINDS
  uPlantLook: {value: null}, // steps of light or 0, outline, shape
  uFresh: {value: null}, // grass
  uDried: {value: null},
  uGroundLook: {value: null}, // kind of GROUND_LOOKS, size of its pattern, bumps, steps of light or 0
  uSnow: {value: null},
  uWaterLook: {value: null}, // kind of WATER_LOOKS, opacity, height of the waves
  uShallow: {value: null},
  uDeepTint: {value: null},
  uFoamTint: {value: null},
  uSkinLook: {value: null}, // kind of SKIN_LOOKS, steps of light or 0, outline
};

// Haze lies low, so that a high camera sees the ground clearly and only the horizon pale.
const AIR_GLSL = `
uniform vec3 uSun, uSkyHigh, uSkyLow, uSunTint, uHazeTint, uSunLight, uSkyLight, uGroundLight;
uniform float uMetres, uStretch, uTime, uHaze, uShadow;
uniform vec2 uGrade;
// saturation and contrast of the style, around a middle grey
vec3 graded(vec3 colour) {
  float grey = dot(colour, vec3(0.3, 0.6, 0.1));
  colour = max(vec3(0.0), mix(vec3(grey), colour, uGrade.x));
  return uGrade.y == 1.0 ? colour : 0.18 * pow(colour / 0.18, vec3(uGrade.y));
}
// light in a few flat tones, as it is drawn by hand
float steppedLight(float light, float steps) {
  if (steps < 1.5) return light;
  float scaled = clamp(light, 0.0, 1.0) * steps + 0.35;
  return (floor(scaled) - 1.0 + smoothstep(0.0, max(fwidth(scaled), 0.02), fract(scaled))) / steps;
}
// the same for what three.js has lit
vec3 steppedSun(vec3 lit, vec3 colour, float steps) {
  if (steps < 1.5) return lit;
  float light = lit.g / max(0.0001, colour.g * uSunLight.g);
  return lit * steppedLight(light, steps) / max(light, 0.001);
}
vec3 skyColour(vec3 ray) {
  float up = max(ray.y, 0.0), sun = max(dot(ray, uSun), 0.0);
  vec3 sky = mix(uSkyLow, uSkyHigh, pow(up, 0.5));
  sky = mix(sky, vec3(0.90, 0.80, 0.68) * uSunTint, 0.5 * pow(sun, 6.0) * exp(-3.5 * up));
  return sky + vec3(1.0, 0.80, 0.55) * uSunTint * (0.16 * pow(sun, 24.0) + 0.3 * pow(sun, 220.0));
}
vec3 hazeColour(vec3 ray) {
  return graded(skyColour(normalize(vec3(ray.x, 0.03, ray.z))) * 0.93 * uHazeTint);
}
// where the way to a point below the water enters it
vec3 waterEntry(vec3 point, float level) {
  float above = cameraPosition.y - level;
  if (above <= 0.0 || point.y >= level) return point;
  return cameraPosition + (point - cameraPosition) * above / (cameraPosition.y - point.y);
}
vec3 throughAir(vec3 colour, vec3 point) {
  vec3 way = point - cameraPosition;
  float units = length(way), top = cameraPosition.y * uMetres / 2300.0, rise = way.y * uMetres / 2300.0;
  rise = abs(rise) < 0.001 ? 0.001 : rise;
  float mean = (1.0 - exp(-rise)) / rise;
  float depth = units * uMetres / 85000.0 * uHaze * exp(-max(top, 0.0)) * min(mean, 200.0);
  vec3 left = exp(-depth * vec3(0.75, 1.0, 1.35));
  return mix(hazeColour(way / units), graded(colour), left);
}
`;

// Shadows of a style that are not black: what three.js reads from its shadow map is lifted.
const PALE_SHADOW_GLSL = `
#ifdef USE_SHADOWMAP
float paleShadow(sampler2D map, vec2 size, float bias, float radius, vec4 at) {
  return mix(1.0 - uShadow, 1.0, getShadow(map, size, bias, radius, at));
}
#define getShadow paleShadow
#endif
`;

const SKY_FRAGMENT = `
${AIR_GLSL}
uniform sampler2D uNoise;
varying vec3 vRay;
void main() {
  vec3 ray = normalize(vRay);
  vec3 colour = skyColour(ray);
  float sun = dot(ray, uSun);
  // thin high clouds
  if (ray.y > 0.01) {
    vec2 at = ray.xz / (ray.y + 0.12);
    float form = texture2D(uNoise, at * vec2(0.055, 0.11)).b * 0.6
      + texture2D(uNoise, at * vec2(0.19, 0.31) + 0.3).b * 0.4;
    float cloud = smoothstep(0.5, 0.78, form) * smoothstep(0.02, 0.2, ray.y) * 0.55;
    colour = mix(colour, (vec3(0.93, 0.93, 0.94) + 0.25 * pow(max(sun, 0.0), 8.0)) * mix(vec3(1.0), uSunTint, 0.5), cloud);
  }
  colour += vec3(1.0, 0.92, 0.78) * uSunTint * 14.0 * smoothstep(0.99988, 0.99995, sun);
  colour = graded(colour);
  colour = mix(colour, hazeColour(ray), smoothstep(0.05, -0.02, ray.y));
  colour *= 1.0 - 0.35 * smoothstep(0.0, -0.8, ray.y);
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

function addSky3D(THREE) {
  if (T3.sky) return;
  // one triangle over the whole picture, behind everything
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  const material = new THREE.ShaderMaterial({
    uniforms: {...AIR, uNoise: {value: groundTextures3D(THREE).wave}},
    vertexShader: `
varying vec3 vRay;
void main() {
  vec4 eye = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vRay = transpose(mat3(viewMatrix)) * eye.xyz;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`,
    fragmentShader: SKY_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  });
  T3.sky = new THREE.Mesh(geometry, material);
  T3.sky.frustumCulled = false;
  T3.sky.renderOrder = -1000;
  T3.scene.add(T3.sky);
}

/**
 * The rich picture needs WebGL 2 and a graphics card. Without them, when the processor would draw it
 * for seconds, the ground keeps its simple material.
 */
// while the GLB is built: its colours follow the style alone, whatever the 3D view shows and whether it was opened
let isModelLook = false;
function withModelLook(work) {
  isModelLook = true;
  try {
    return work();
  } finally {
    isModelLook = false;
  }
}
const hasRichLook3D = () =>
  isModelLook || (v3.look === 'natural' && T3.renderer.capabilities.isWebGL2 && !BUDGET.isSoftware);

/** Lets the materials of a group fade into the air with distance. */
function hazeObjects3D(root) {
  if (!hasRichLook3D()) return;
  root.traverse(({material}) => {
    if (!material?.isMeshStandardMaterial || material.userData.isHazy) return;
    material.userData.isHazy = true;
    hazeMaterial3D(material);
    material.needsUpdate = true;
  });
}

function hazeMaterial3D(material) {
  const previous = material.onBeforeCompile,
    key = previous.toString() + '-haze';
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, AIR);
    shader.fragmentShader =
      AIR_GLSL +
      shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        `gl_FragColor.rgb = throughAir(gl_FragColor.rgb,
           cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition);
         #include <tonemapping_fragment>`,
      );
  };
  material.customProgramCacheKey = () => key;
}

/* ---------- shade of the relief ---------- */

/**
 * Sunlight and open sky for every cell of a square height grid. Runs in a worker too, so it uses
 * nothing from outside.
 * @param {{heights: Float32Array, side: number, cell: number, sun: number[], sea: number}} grid cell, heights and sea level
 *   in metres, sun: vector towards it with x and z along the grid
 * @returns {Uint8Array} per cell: sun, open sky, height around the sea level, hollow..ridge
 */
function shadeRelief({heights, side, cell, sun, sea}) {
  const out = new Uint8Array(side * side * 4),
    [sunX, sunY, sunZ] = sun;
  // The shadow of a ridge is a height that falls along the light. It is carried from column to
  // column; reading it between two rows softens its edge with distance, as the size of the sun does.
  // It goes along the axis that the light follows more closely: the other step is never longer than a cell.
  const isAcross = Math.abs(sunZ) > Math.abs(sunX),
    [main, aside] = isAcross ? [sunZ, sunX] : [sunX, sunZ],
    [stepMain, stepAside] = isAcross ? [side, 1] : [1, side],
    shift = -aside / Math.abs(main),
    drop = (cell * sunY) / Math.abs(main),
    soft = cell * 0.5;
  let before = new Float32Array(side).fill(-1e9),
    now = new Float32Array(side);
  for (let k = 0; k < side; k++) {
    const x = main < 0 ? k : side - 1 - k;
    for (let y = 0; y < side; y++) {
      const at = Math.min(side - 1, Math.max(0, y - shift)),
        low = Math.min(side - 2, Math.floor(at)),
        index = y * stepAside + x * stepMain,
        height = heights[index];
      const shadow = before[low] + (before[low + 1] - before[low]) * (at - low) - drop,
        t = Math.min(1, Math.max(0, (shadow - height) / soft));
      now[y] = Math.max(height, shadow);
      out[index * 4] = 255 * (1 - t * t * (3 - 2 * t));
    }
    [before, now] = [now, before];
  }
  const rays = [];
  for (let k = 0; k < 8; k++)
    for (const reach of [1.5, 4, 10, 26])
      rays.push([
        Math.round(Math.cos((k * Math.PI) / 4 + 0.2) * reach),
        Math.round(Math.sin((k * Math.PI) / 4 + 0.2) * reach),
      ]);
  const lengths = rays.map(([dx, dy]) => Math.hypot(dx, dy) * cell);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const at = y * side + x,
        height = heights[at];
      let hidden = 0,
        around = 0;
      for (let k = 0; k < 32; k += 4) {
        let steep = 0;
        for (let r = k; r < k + 4; r++) {
          const px = Math.min(side - 1, Math.max(0, x + rays[r][0])),
            py = Math.min(side - 1, Math.max(0, y + rays[r][1]));
          const rise = heights[py * side + px] - height;
          if (r === k) around += rise;
          const slope = rise / lengths[r];
          if (slope > steep) steep = slope;
        }
        hidden += steep / Math.sqrt(1 + steep * steep);
      }
      out[at * 4 + 1] = 255 * (1 - hidden / 8);
      out[at * 4 + 2] = Math.min(255, Math.max(0, ((height - sea + 40) / 80) * 255));
      out[at * 4 + 3] = Math.min(255, Math.max(0, 128 - (around / 8 / cell) * 300));
    }
  return out;
}

/** Shades a grid in a worker of its own. Resolves with null where workers are not allowed. */
function shadeReliefAside(grid) {
  return new Promise((resolve) => {
    let worker, url;
    const finish = (texels) => {
      worker?.terminate();
      if (url) URL.revokeObjectURL(url);
      resolve(texels);
    };
    try {
      const source = `${shadeRelief}\nonmessage = (e) => { const out = shadeRelief(e.data); postMessage(out, [out.buffer]); };`;
      url = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
      worker = new Worker(url);
      worker.onmessage = (e) => finish(e.data);
      worker.onerror = (e) => {
        e.preventDefault();
        finish(null); // the coarse shade made on the page stays
      };
      worker.postMessage(grid, [grid.heights.buffer]);
    } catch {
      finish(null); // sandboxed page: no blob workers
    }
  });
}
