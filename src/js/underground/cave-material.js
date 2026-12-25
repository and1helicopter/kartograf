/* ================= Tunnels: the rock inside ================= */
// The same rock as on the slope outside, on three planes, with rubble on the floor. Daylight comes
// from the openings only; deep inside it is dark but for the lamp of whoever walks there.
const TUNNEL_GLSL = `
uniform sampler2D uRock, uStones, uNoise;
uniform vec3 uRockColour;
uniform vec4 uLamp;
uniform mat3 normalMatrix;
varying vec3 vGround, vTubeNormal;
centroid varying vec2 vAbove; // height above the ground in radii, the radius
varying vec4 vLight;
vec3 tunnelNormal;
float tunnelDay, tunnelSun, tunnelLamp;

vec3 paintTunnel() {
  vec3 way = fromEye(), dx = dFdx(way), dy = dFdy(way), normal = normalize(vTubeNormal);
  if (!gl_FrontFacing) normal = -normal;
  float away = length(vViewPosition) * uMetres;
  float level = max(0.0, log2(max(away * uFootprint, 0.002) * 130.0 / 3.0) * 0.5);
  vec3 side = pow(abs(normal), vec3(4.0));
  side /= side.x + side.y + side.z;
  vec4 x = groundOctaves(uRock, 1, way.zy, dx.zy, dy.zy, level, 1500.0),
    y = groundOctaves(uRock, 0, way.xz + 41.0, dx.xz, dy.xz, level, 1500.0),
    z = groundOctaves(uRock, 2, way.xy + 17.0, dx.xy, dy.xy, level, 1500.0);
  vec3 push = side.x * vec3(0.0, x.y, x.x) + side.y * vec3(y.x, 0.0, y.y) + side.z * vec3(z.x, z.y, 0.0);
  float soft = mix(0.32, 1.0, smoothstep(1.1, 2.8, level)); // softer from close by
  push *= soft;
  float tone = dot(side, vec3(x.z, y.z, z.z)), high = dot(side, vec3(x.w, y.w, z.w));
  float wide = texture2D(uNoise, vGround.xz / 61.0 + vGround.y / 47.0).b - 0.5,
    damp = texture2D(uNoise, vGround.zx / 190.0 - vGround.y / 83.0).b - 0.5;
  vec3 colour = uRockColour * mix(vec3(0.94, 0.98, 1.04), vec3(1.16, 1.06, 0.92), clamp(0.5 + 2.0 * wide, 0.0, 1.0));
  colour *= (1.0 + 0.6 * tone) * (1.0 + 0.3 * high);
  colour *= 1.0 - 0.35 * smoothstep(-0.05, 0.2, damp) * (1.0 - vLight.w);
  // rubble and dust on the floor
  float ground = smoothstep(0.72, 0.93, normal.y + 0.35 * wide);
  if (ground > 0.01) {
    vec4 stones = groundOctaves(uStones, 0, way.xz, dx.xz, dy.xz, level, 60.0);
    colour = mix(colour, uRockColour * vec3(1.0, 0.92, 0.80) * (0.95 + mix(0.8, 1.4, soft) * stones.z), ground);
    push = mix(push, vec3(stones.x, 0.0, stones.y) * mix(0.18, 0.6, soft), ground);
  }
  tunnelNormal = normalize(normal - (push - dot(push, normal) * normal));
  // hollows of the wall get less of any light
  float hollow = clamp(1.0 + 1.3 * high, 0.45, 1.2);
  float facing = 0.5 + 0.5 * dot(normalize(mix(normal, tunnelNormal, 0.65)), normalize(vLight.xyz + vec3(0.0, 0.25, 0.0)));
  float outside = smoothstep(-0.9, 0.0, vAbove.x);
  tunnelDay = hollow * mix(vLight.w * facing * facing * 1.5, 1.3, 0.8 * outside); // in the cutting the sky fills the shadows
  tunnelSun = smoothstep(-0.8, -0.1, vAbove.x);
  vec3 toLamp = uLamp.xyz - vGround;
  float reach = dot(toLamp, toLamp);
  tunnelLamp = 2.0 * uLamp.w * hollow * (0.25 + 0.75 * max(0.0, dot(tunnelNormal, normalize(toLamp + 0.001)))) / (1.0 + reach / 150.0);
  return max(colour, vec3(0.004));
}
`;

function tunnelMaterial3D(THREE) {
  const tiles = groundTextures3D(THREE),
    material = new THREE.MeshStandardMaterial({side: THREE.DoubleSide, roughness: 0.94});
  boreLamp.value ||= new THREE.Vector4(0, 0, 0, 0);
  const uniforms = {
    ...AIR,
    uFootprint: groundSwitches.uFootprint,
    uPhase: octavePhases,
    uLamp: boreLamp,
    uRock: {value: tiles.rock},
    uStones: {value: tiles.stones},
    uNoise: {value: tiles.wave},
    uRockColour: {value: lin(THREE, STYLE.palette.rock)},
    uBase: {value: built.baseH},
  };
  material.userData.isRich = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      `attribute vec2 above;
       attribute vec4 light;
       uniform float uMetres, uBase;
       varying vec3 vGround, vTubeNormal;
       centroid varying vec2 vAbove;
       varying vec4 vLight;
      ` +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vGround = vec3(modelMatrix * vec4(transformed, 1.0)) * uMetres;
         vGround.y = (transformed.y + modelMatrix[3].y / modelMatrix[1].y) * uMetres + uBase;
         vTubeNormal = normal;
         vAbove = above;
         vLight = light;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `${AIR_GLSL}
         ${OCTAVES_GLSL}
         ${TUNNEL_GLSL}
         void main() {
           // the edge of the floor is broken rock, and stands out less than the rim above
           float floorPart = smoothstep(0.85, 0.97, normalize(vTubeNormal).y),
             ragged = texture2D(uNoise, vGround.xz / (vAbove.y * 1.7)).b;
           if (vAbove.x > ${BORE_LIP} * mix(1.0, 0.6 + 0.4 * ragged, floorPart)) discard;`,
      )
      .replace('#include <map_fragment>', 'diffuseColor.rgb = paintTunnel();')
      .replace(
        '#include <normal_fragment_maps>',
        'normal = normalize(normalMatrix * tunnelNormal);',
      )
      .replace(
        'vec3 outgoingLight =',
        `reflectedLight.directDiffuse *= tunnelSun;
         reflectedLight.directSpecular *= tunnelSun;
         reflectedLight.indirectDiffuse *= 1.5 * tunnelDay;
         reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * tunnelLamp;
         vec3 outgoingLight =`,
      )
      .replace(
        '#include <tonemapping_fragment>',
        `vec3 standing = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition;
         gl_FragColor.rgb = mix(gl_FragColor.rgb, throughAir(gl_FragColor.rgb, standing), vLight.w);
         #include <tonemapping_fragment>`,
      );
  };
  return material;
}
