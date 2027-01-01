/* ================= Tunnels seen through the ground ================= */
// The same tube as a translucent shape over the picture, its path as a line and, in the workspace
// of the caves, the stations as markers of constant size.
const XRAY_MARK = 0.021; // size of a marker on the screen
const XRAY_STEP = 0.35; // how much too wide or thin a tube may be, as a logarithm

const XRAY_FRAGMENT = `
uniform vec3 uColour;
varying vec3 vNormal3, vWay;
void main() {
  float facing = abs(dot(normalize(vNormal3), normalize(vWay)));
  // light from above, dark at the edges: reads as a round tube
  float lit = 0.5 + 0.5 * dot(normalize(vNormal3), vec3(-0.25, -0.86, -0.43));
  float edge = smoothstep(0.35, 0.0, facing);
  vec3 colour = uColour * (0.22 + 0.95 * lit * lit) * (1.0 - 0.7 * edge) + 0.25 * pow(facing, 12.0) * lit;
  gl_FragColor = vec4(colour, 0.72 + 0.25 * edge);
  #include <encodings_fragment>
}`;

function xrayMaterial3D(THREE, colour) {
  return new THREE.ShaderMaterial({
    uniforms: {uColour: {value: new THREE.Color(colour)}},
    vertexShader: `
varying vec3 vNormal3, vWay;
void main() {
  vec4 eye = modelViewMatrix * vec4(position, 1.0);
  vNormal3 = normalMatrix * normal;
  vWay = -eye.xyz;
  gl_Position = projectionMatrix * eye;
}`,
    fragmentShader: XRAY_FRAGMENT,
    side: THREE.BackSide, // the faces look inwards: this is the outside of the tube
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
}

const narrowest = (c) => Math.min(...c.points.map((p) => p.radius || c.radius));
// A thin tube is drawn wider than it is, to be found on a wide map.
const xrayRadius = (c) =>
  Math.max(
    narrowest(c),
    (Math.min(orbit.r, 400) * (space === 'caves' ? 0.0045 : 0.003)) / built.upm,
  );

/** The smooth tube of a route and its path, kept until the route or the ground changes. */
function xrayShape(solid) {
  const {THREE} = T3,
    {upm, baseH} = built,
    radius = xrayRadius(solid.route);
  if (solid.xray && Math.abs(Math.log(solid.xray.radius / radius)) < XRAY_STEP) return solid.xray;
  solid.xray?.geometry.dispose();
  const bore =
      radius > narrowest(solid.route) ? boreOf(boreRoute(solid.route, radius)) : solid.bore,
    {position, index, origin} = boreTube({
      rings: bore.rings.map((ring) => ({...ring, isSmooth: true})),
    });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(
      position.map((v) => v * upm),
      3,
    ),
  );
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  solid.xray = {
    radius,
    geometry,
    at: new THREE.Vector3(origin[0] * upm, (origin[1] - baseH) * upm, origin[2] * upm),
    path: bore.rings.map(
      ({at}) => new THREE.Vector3(at[0] * upm, (at[1] - baseH) * upm, at[2] * upm),
    ),
  };
  return solid.xray;
}

/** Whether the camera has come so much nearer or gone so far that thin tubes need another width. */
const isXrayStale = () =>
  (isLayerShown('xray', 'scene') || space === 'caves') &&
  !WALK.isOn &&
  [...BORES.solids.values()].some(
    ({route, xray: drawn}) =>
      drawn && Math.abs(Math.log(drawn.radius / xrayRadius(route))) >= XRAY_STEP,
  );

function addXray3D(group, solid, isSelected) {
  const {THREE} = T3,
    colour = isSelected ? 0xffa531 : 0x4fd6ea,
    {geometry, at, path} = xrayShape(solid);
  const tube = new THREE.Mesh(geometry, xrayMaterial3D(THREE, colour));
  tube.position.copy(at);
  tube.userData.isKept = true; // its geometry, see xrayShape
  tube.renderOrder = 6;
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(path),
    new THREE.LineBasicMaterial({
      color: isSelected ? 0xfff0d0 : 0xeafcff,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
      toneMapped: false,
    }),
  );
  line.renderOrder = 7;
  group.add(tube, line);
}

/** A handle for a station: a dot of constant size, with a dashed line up to the ground. */
function addStation3D(group, c, i, j) {
  const {THREE} = T3,
    {upm, baseH} = built,
    p = c.points[j],
    height = stationHeight3D(p);
  const at = new THREE.Vector3(p.x - 500, (height - baseH) * upm, p.y - 500),
    isSelected = i === caveIndex && j === station;
  const colour = isSelected ? 0xffffff : i === caveIndex ? 0xffc15e : 0x8fe9f5;
  const overlay = {transparent: true, depthTest: false, depthWrite: false, toneMapped: false};
  if (p.depth > 0) {
    const guide = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([at, at.clone().setY(at.y + p.depth * upm)]),
      new THREE.LineDashedMaterial({color: 0xffffff, dashSize: 2, gapSize: 1, ...overlay}),
    );
    guide.computeLineDistances();
    guide.renderOrder = 7;
    group.add(guide);
  }
  const mark = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: stationDot3D(THREE),
      color: colour,
      sizeAttenuation: false,
      ...overlay,
    }),
  );
  mark.position.copy(at);
  mark.renderOrder = 8;
  // the size on the screen, see layoutLabels3D()
  mark.userData = {station: [i, j], size: isSelected ? XRAY_MARK * 1.35 : XRAY_MARK};
  group.add(mark);
}

function stationDot3D(THREE) {
  const side = 64,
    canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const g = canvas.getContext('2d');
  g.beginPath();
  g.arc(side / 2, side / 2, side * 0.38, 0, 2 * Math.PI);
  g.fillStyle = '#fff';
  g.fill();
  g.lineWidth = side * 0.1;
  g.strokeStyle = '#1c1610';
  g.stroke();
  return new THREE.CanvasTexture(canvas);
}
