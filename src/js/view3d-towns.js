/* ================= 3D settlement geometry for scenes and GLB ================= */
/**
 * Buildings, streets and walls of towns as one merged mesh: prisms standing on the lowest ground under their footprint.
 * @param {{at: function, baseH: number, upm: number, width: number, vertical: number, list?: object[], step?: number}} place
 *   at: height of the ground under map pixels; step: map pixels between its samples, when walls have to reach
 *   down to every hollow between their corners and streets have to follow the ground
 */
function townMeshes(THREE, {at, baseH, upm, width, vertical, list = towns, step = 0}) {
  const pos = [],
    col = [],
    cl = new THREE.Color();
  const X = (px) => (px / N - 0.5) * width,
    gy = (x, y) => (Math.max(at(x, y), 0) - baseH) * upm * vertical;
  const prism = (pts, height, hex, floors = 0, roof = 'flat') => {
    if (pts.length < 3) return;
    let base = Infinity,
      area = 0;
    for (let k = 0; k < pts.length; k++) {
      base = Math.min(base, gy(pts[k][0], pts[k][1]));
      const a = pts[k],
        b = pts[(k + 1) % pts.length];
      area += a[0] * b[1] - b[0] * a[1];
      const spans = step ? Math.min(64, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)) : 0;
      for (let s = 1; s < spans; s++)
        base = Math.min(base, gy(lerp(a[0], b[0], s / spans), lerp(a[1], b[1], s / spans)));
    }
    const pitched = pts.length === 4 && ['gable', 'hip', 'thatch-round', 'dome'].includes(roof);
    const rise = pitched ? Math.min(3.4, height * 0.34) * upm : 0;
    const top = Math.max(...pts.map((p) => gy(...p))) + height * upm - rise,
      ccw = area > 0;
    cl.set(pitched ? STYLE.buildings.walls : hex).convertSRGBToLinear();
    const wr = cl.r * 0.87,
      wg = cl.g * 0.85,
      wb = cl.b * 0.82;
    base -= 0.4 * upm;
    const P = pts.map((p) => [X(p[0]), X(p[1])]);
    for (let k = 0; k < P.length; k++) {
      const a = P[k],
        b = P[(k + 1) % P.length];
      const [p0, p1] = ccw ? [b, a] : [a, b];
      pos.push(
        p0[0],
        base,
        p0[1],
        p1[0],
        base,
        p1[1],
        p1[0],
        top,
        p1[1],
        p0[0],
        base,
        p0[1],
        p1[0],
        top,
        p1[1],
        p0[0],
        top,
        p0[1],
      );
      for (let q = 0; q < 6; q++) col.push(wr, wg, wb);
      if (pitched && floors) facadePanels(a, b, top, floors, !k, upm, pos, col);
    }
    cl.set(hex).convertSRGBToLinear();
    if (pitched) {
      const [a, b, c, d] = P.map(([x, z]) => [x, top, z]);
      const ridge = (p, q) => [(p[0] + q[0]) / 2, top + rise, (p[2] + q[2]) / 2];
      const left = ridge(a, d),
        right = ridge(b, c),
        inset = roof === 'gable' ? 0 : roof === 'hip' ? 0.24 : 0.48;
      const e = left.map((v, k) => lerp(v, right[k], inset)),
        f = right.map((v, k) => lerp(v, left[k], inset));
      for (const face of [
        [a, e, f],
        [a, f, b],
        [b, f, c],
        [c, f, e],
        [c, e, d],
        [d, e, a],
      ]) {
        for (const p of ccw ? face : face.reverse()) {
          pos.push(...p);
          col.push(cl.r, cl.g, cl.b);
        }
      }
      return;
    }
    const tri = THREE.ShapeUtils.triangulateShape(
      P.map((p) => new THREE.Vector2(p[0], p[1])),
      [],
    );
    for (const t of tri)
      for (const q of ccw ? [t[0], t[2], t[1]] : t) {
        pos.push(P[q][0], top, P[q][1]);
        col.push(cl.r, cl.g, cl.b);
      }
  };
  const details = towns.reduce((n, t) => n + t.buildings.length, 0) <= 1800;
  for (const t of list) {
    for (const b of t.buildings) prism(b.pts, b.h, roofColor(b), details ? b.storeys : 0, b.roof);
    drawBridgeDecks(t, X, gy, upm, pos, col);
    const mpp = mppNow();
    for (const st of t.streets)
      if (!st.bridge) {
        cl.set(STYLE.palette.road).convertSRGBToLinear().lerp(lin(THREE, '#eed4a9'), 0.55);
        for (let k = 1; k < st.pts.length; k++) {
          const a = st.pts[k - 1],
            b = st.pts[k],
            dx = b[0] - a[0],
            dy = b[1] - a[1],
            len = Math.hypot(dx, dy);
          if (!len) continue;
          const f = st.width / (2 * mpp * len);
          const corner = (p, side, extend) => {
            const x = p[0] + (extend * dx - side * dy) * f,
              y = p[1] + (extend * dy + side * dx) * f;
            return [X(x), gy(x, y) + 0.12 * upm, X(y)];
          };
          const pieces = step ? clamp(Math.ceil((2 * len) / step), 4, 64) : 1;
          let [p, q] = [corner(a, -1, -1), corner(a, 1, -1)];
          for (let piece = 1; piece <= pieces; piece++) {
            const isLast = piece === pieces,
              t = piece / pieces;
            const end = isLast ? b : [lerp(a[0], b[0], t), lerp(a[1], b[1], t)],
              r = corner(end, 1, isLast ? 1 : 0),
              s = corner(end, -1, isLast ? 1 : 0);
            for (const v of [p, q, r, p, r, s]) {
              pos.push(...v);
              col.push(cl.r, cl.g, cl.b);
            }
            [p, q] = [s, r];
          }
        }
      }
    for (const w of t.walls) {
      const half = (w.thick || 2.5) / mpp;
      const n2 = w.pts.length - (w.closed ? 0 : 1);
      for (let k = 0; k < n2; k++) {
        const a = w.pts[k],
          b = w.pts[(k + 1) % w.pts.length];
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          L = Math.hypot(dx, dy) || 1,
          ox = (-dy / L) * half,
          oy = (dx / L) * half;
        prism(
          [
            [a[0] + ox, a[1] + oy],
            [b[0] + ox, b[1] + oy],
            [b[0] - ox, b[1] - oy],
            [a[0] - ox, a[1] - oy],
          ],
          9,
          '#8a7a66',
        );
      }
      const tr = 4 / mpp;
      for (const tw of w.towers) {
        const r = tr * (tw[2] || 1),
          q = [];
        for (let j = 0; j < (w.square ? 4 : 8); j++) {
          const a = ((j + 0.5) / (w.square ? 4 : 8)) * Math.PI * 2;
          q.push([tw[0] + Math.cos(a) * r, tw[1] + Math.sin(a) * r]);
        }
        prism(q, 13, '#7d6d5a');
      }
    }
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
