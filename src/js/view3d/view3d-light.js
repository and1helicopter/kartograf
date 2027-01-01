/* ================= 3D light: sun, sky, haze and the shade of the relief ================= */
// The natural look has one fixed sun. The sky, the haze over distance, the reflections on the water
// and the light on the ground all follow from it, so they agree with each other.
const SUN_3D = [-760, 520, -540]; // towards the sun; the ground is shaded for this direction

/** Uniforms that all natural materials share. */
const AIR = {
  uSun: {value: null}, // unit vector
  uMetres: {value: 1}, // per world unit
  uStretch: {value: 1}, // vertical scale of the view
  uTime: {value: 0},
  uSeaLevel: {value: 0}, // m
};

// Haze lies low, so that a high camera sees the ground clearly and only the horizon pale.
const AIR_GLSL = `
uniform vec3 uSun;
uniform float uMetres, uStretch, uTime;
vec3 skyColour(vec3 ray) {
  float up = max(ray.y, 0.0), sun = max(dot(ray, uSun), 0.0);
  vec3 sky = mix(vec3(0.50, 0.66, 0.86), vec3(0.065, 0.19, 0.50), pow(up, 0.5));
  sky = mix(sky, vec3(0.90, 0.80, 0.68), 0.5 * pow(sun, 6.0) * exp(-3.5 * up));
  return sky + vec3(1.0, 0.80, 0.55) * (0.16 * pow(sun, 24.0) + 0.3 * pow(sun, 220.0));
}
vec3 hazeColour(vec3 ray) {
  return skyColour(normalize(vec3(ray.x, 0.03, ray.z))) * 0.93;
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
  float depth = units * uMetres / 85000.0 * exp(-max(top, 0.0)) * min(mean, 200.0);
  vec3 left = exp(-depth * vec3(0.75, 1.0, 1.35));
  return mix(hazeColour(way / units), colour, left);
}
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
    colour = mix(colour, vec3(0.93, 0.93, 0.94) + 0.25 * pow(max(sun, 0.0), 8.0), cloud);
  }
  colour += vec3(1.0, 0.92, 0.78) * 14.0 * smoothstep(0.99988, 0.99995, sun);
  colour = mix(colour, hazeColour(ray), smoothstep(0.05, -0.02, ray.y));
  colour *= 1.0 - 0.35 * smoothstep(0.0, -0.8, ray.y);
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}`;

function addSky3D(THREE) {
  if (T3.sky) return;
  AIR.uSun.value = new THREE.Vector3(...SUN_3D).normalize();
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
const hasRichLook3D = () =>
  v3.look === 'natural' && T3.renderer.capabilities.isWebGL2 && !BUDGET.isSoftware;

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
  const shift = -sunZ / Math.abs(sunX),
    drop = (cell * sunY) / Math.abs(sunX),
    soft = cell * 0.5;
  let before = new Float32Array(side).fill(-1e9),
    now = new Float32Array(side);
  for (let k = 0; k < side; k++) {
    const x = sunX < 0 ? k : side - 1 - k;
    for (let y = 0; y < side; y++) {
      const at = Math.min(side - 1, Math.max(0, y - shift)),
        low = Math.min(side - 2, Math.floor(at)),
        height = heights[y * side + x];
      const shadow = before[low] + (before[low + 1] - before[low]) * (at - low) - drop,
        t = Math.min(1, Math.max(0, (shadow - height) / soft));
      now[y] = Math.max(height, shadow);
      out[(y * side + x) * 4] = 255 * (1 - t * t * (3 - 2 * t));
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
