/* ================= Terrain colour and normal maps ================= */
/**
 * @typedef {{x0: number, y0: number, x1: number, y1: number}} MapPatch a rectangle of map pixels, the ends excluded
 */
const wholeMap = () => ({x0: 0, y0: 0, x1: N, y1: N});

function patchCanvas({x0, y0, x1, y1}) {
  const canvas = document.createElement('canvas');
  canvas.width = x1 - x0;
  canvas.height = y1 - y0;
  return canvas;
}

// Reproduce the normal map base independently of the user's current 2D mode.
function makeTextureCanvas() {
  bioSync();
  return texturePatch(wholeMap(), new ImageData(N, N));
}

/** @param {MapPatch} patch whole blocks of the facets and the large pixels @param {ImageData} img of the whole map */
function texturePatch(patch, img) {
  const {x0, y0, x1, y1} = patch;
  recolor(x0, y0, x1, y1, img.data, v3.picture, false);
  const hasStyle = SFX.on && ['map', 'relief'].includes(v3.picture);
  if (hasStyle && SFX.light === 2 && SFX.facet > 1) sfxFacetFill(x0, y0, x1, y1, img.data);
  if (hasStyle && SFX.pixel > 1) sfxPixelate(x0, y0, x1, y1, img.data);
  const tc = patchCanvas(patch);
  const tctx = tc.getContext('2d');
  tctx.putImageData(img, -x0, -y0, x0, y0, x1 - x0, y1 - y0);
  putBaseAnalysis(tctx, v3.picture, {x: -x0, y: -y0, size: N});
  putOverlays(tctx, 'scene', {x: -x0, y: -y0, size: N});
  const savedCtx = ctx,
    savedCam = {...cam};
  ctx = tctx;
  cam.zoom = 1;
  cam.x = -x0;
  cam.y = -y0;
  try {
    const mpp = mppNow();
    const shown = shownStructures3D();
    for (const pl of shown.plots)
      drawPlot(pl.pts, PLOT_TYPES.find((t) => t.id === pl.type) || PLOT_TYPES[0]);
    for (const t of shown.towns)
      for (const st of t.streets) {
        townPath(ctx, st.pts, false);
        ctx.strokeStyle = 'rgba(235,222,195,.95)';
        ctx.lineWidth = Math.max(0.6, (st.width / mpp) * cam.zoom);
        ctx.stroke();
      }
    for (const rd of shown.roads) drawLine(rd.pts, 'road', rd.width / mpp);
    for (const cl of shownRecords('cliffs', 'scene')) drawCliff(cl.pts, cl.side, false);
  } finally {
    ctx = savedCtx;
    Object.assign(cam, savedCam);
  }
  return tc;
}
// "Natural" look: ground colours without baked shading (the lights do the shading), a per-pixel normal map from
// the full-resolution heights, and a tiling detail texture that keeps the ground from looking flat up close.
const NAT_RGB = [
  [0, 0, 0],
  [232, 238, 242],
  [146, 148, 118],
  [50, 72, 50],
  [58, 82, 50],
  [64, 96, 48],
  [172, 156, 94],
  [128, 130, 80],
  [198, 182, 140],
  [176, 156, 90],
  [42, 86, 46],
  [76, 90, 64],
  [126, 132, 96],
  [112, 146, 66],
];
const FOREST = new Set([3, 4, 5, 10, 11]);
/** What people have built, as far as it is painted on the ground and shown. */
const shownStructures3D = () => ({
  plots: shownRecords('plots', 'scene'),
  roads: shownRecords('roads', 'scene'),
  towns: shownRecords('towns', 'scene'),
});
/**
 * @param {{plots: object[], roads: object[], towns: object[]}} structures
 * @param {object[]} [channels] rivers that are painted too
 * @param {boolean} [isCoverOnly] without rock, scree and shading: the 3D ground adds them itself
 */
function makeNaturalCanvas(structures, channels = [], isCoverOnly = false) {
  bioSync();
  const blurs = isCoverOnly ? null : groundBlurs();
  return naturalPatch(wholeMap(), {structures, channels, isCoverOnly, blurs});
}

/** The heights smoothed twice: gullies and crests are told by the difference from them. */
function groundBlurs() {
  const cs = mppNow();
  return [
    boxBlur(elev, N, Math.max(1, Math.round(5 / cs))),
    boxBlur(elev, N, Math.max(2, Math.round(45 / cs))),
  ];
}

/** @param {MapPatch} patch */
function naturalPatch(patch, {structures, channels, isCoverOnly, blurs}) {
  const canvas = patchCanvas(patch);
  const context = canvas.getContext('2d');
  context.putImageData(naturalPixels(patch, isCoverOnly, blurs), 0, 0);
  context.translate(-patch.x0, -patch.y0);
  paintNaturalLines(context, {structures, channels, isCoverOnly});
  return canvas;
}

/** @param {?Float32Array[]} blurs of `groundBlurs`, not needed for the cover alone */
function naturalPixels({x0, y0, x1, y1}, isCoverOnly, blurs) {
  const rockColor = hex(STYLE.palette.rock);
  const width = x1 - x0;
  const img = new ImageData(width, y1 - y0),
    d = img.data,
    cs = mppNow(),
    gn = gradNoise(meta.seed * 31 + 5);
  const fine = clamp(cs / 9, 0.02, 1),
    crown = 1 - smooth((cs - 6) / 10); // texture scales in pixels; crowns only on detailed maps
  // grain of one map pixel is only right where a pixel is small
  const mottle = isCoverOnly ? 1 - smooth((cs - 6) / 20) : 1;
  const sea = seaLevel();
  let BL = null,
    by0 = -1;
  for (let y = y0; y < y1; y++) {
    if (by0 < 0 || y >= by0 + 256) {
      by0 = y;
      BL = biomeBlendRect(x0, y, x1, Math.min(y1, y + 256), blendNat);
      tintGround(BL, [x0, y, x1, Math.min(y1, y + 256)]);
    }
    const yu = (y > 0 ? y - 1 : 0) * N,
      yd = (y < N - 1 ? y + 1 : N - 1) * N,
      yr = y * N;
    for (let x = x0; x < x1; x++) {
      const i = yr + x,
        h = elev[i] - sea;
      let r, g, b;
      const gx = (elev[yr + (x < N - 1 ? x + 1 : x)] - elev[yr + (x > 0 ? x - 1 : x)]) / (2 * cs),
        gy = (elev[yd + x] - elev[yu + x]) / (2 * cs);
      const slope = Math.atan(Math.hypot(gx, gy)) * 57.2958;
      const v1 = gn.fbm(x * fine + 0.5, y * fine + 0.5, 3),
        v2 = gn.fbm((x * cs) / 160 + 7.1, (y * cs) / 160 + 3.3, 3);
      if (h < 0) {
        const dep = -h,
          t1 = smooth(dep / 5),
          t2 = smooth((dep - 3) / 42);
        r = lerp(lerp(206, 64, t1), 18, t2);
        g = lerp(lerp(192, 160, t1), 58, t2);
        b = lerp(lerp(150, 160, t1), 94, t2);
        const m = 0.94 + 0.08 * v1;
        r *= m;
        g *= m;
        b *= m;
      } else {
        const bi = bioIdx[i],
          o4 = ((y - by0) * width + x - x0) * 4;
        r = BL[o4];
        g = BL[o4 + 1];
        b = BL[o4 + 2];
        const fr = BL[o4 + 3];
        if (r + g + b === 0) {
          const c = NAT_RGB[resolvedBiome(i)] || NAT_RGB[7];
          r = c[0];
          g = c[1];
          b = c[2];
        }
        // large patches drift a little warmer or greener
        r *= 1 + v2 * 0.1;
        g *= 1 + v2 * 0.05;
        b *= 1 - v2 * 0.04;
        const shadeOf = lerp(
          0.86 + 0.24 * (v1 * 0.5 + 0.5),
          0.62 + 0.55 * (v1 * 0.5 + 0.5) * crown + (1 - crown) * 0.28,
          fr,
        );
        const tex = lerp(0.97, shadeOf, mottle);
        r *= tex;
        g *= tex;
        b *= tex;
        if (bi === 8 && h < 0.7) {
          r *= 0.84;
          g *= 0.84;
          b *= 0.82;
        } // wet sand at the waterline
        // bare soil and scree on steep ground, rock on the steepest, with strata following the contours
        const scree = isCoverOnly ? 0 : smooth((slope - 25) / 12) * 0.5,
          rock = isCoverOnly ? 0 : smooth((slope - 36) / 12);
        if (scree > 0) {
          r = lerp(r, 128, scree);
          g = lerp(g, 112, scree);
          b = lerp(b, 88, scree);
        }
        if (rock > 0) {
          const st = 0.78 + 0.34 * (gn.n2(h / 2.6, (x * cs) / 300) * 0.5 + 0.5);
          r = lerp(r, rockColor[0] * st, rock);
          g = lerp(g, rockColor[1] * st, rock);
          b = lerp(b, rockColor[2] * st, rock);
        }
        // gullies a bit darker and lusher, crests lighter: makes the erosion pattern read from afar
        const cav = blurs ? clamp((blurs[0][i] - sea - h) / (cs * 1.2), -1, 1) : 0,
          ao = blurs ? clamp((h + sea - blurs[1][i]) / 28, -1, 1) : 0;
        const k = isCoverOnly
          ? 1
          : (1 - 0.13 * Math.max(0, cav) + 0.07 * Math.max(0, -cav)) * (1 + 0.09 * ao);
        const isHollow = cav > 0 && !isCoverOnly;
        r *= k * (isHollow ? 0.96 : 1);
        g *= k;
        b *= k * (isHollow ? 0.94 : 1);
      }
      const o = ((y - y0) * width + x - x0) * 4;
      d[o] = r;
      d[o + 1] = g;
      d[o + 2] = b;
      d[o + 3] = 255;
    }
  }
  return img;
}

/** Painted features on top, in ground colours instead of map symbols. */
function paintNaturalLines(g2, {structures, channels, isCoverOnly}) {
  const cs = mppNow();
  const px = (w) => Math.max(1, w / cs);
  g2.lineCap = 'round';
  g2.lineJoin = 'round';
  const path = (pts) => {
    g2.beginPath();
    pts.forEach((p, k) => (k ? g2.lineTo(p[0], p[1]) : g2.moveTo(p[0], p[1])));
  };
  for (const pl of structures.plots) {
    const fill =
      {
        field: 'rgba(196,174,92,.55)',
        village: 'rgba(158,138,108,.55)',
        square: 'rgba(170,150,120,.7)',
        fortress: 'rgba(150,146,138,.75)',
        quarry: 'rgba(160,156,150,.7)',
        district: 'rgba(158,138,118,.6)',
      }[pl.type] || 'rgba(160,146,120,.6)';
    path(pl.pts);
    g2.closePath();
    g2.fillStyle = fill;
    g2.fill();
    if (pl.type === 'field') {
      g2.save();
      g2.clip();
      g2.strokeStyle = 'rgba(120,110,60,.35)';
      g2.lineWidth = Math.max(0.6, 1.2 / cs);
      const [ax, ay] = pl.pts[0],
        [bx, by] = pl.pts[1];
      const L = Math.hypot(bx - ax, by - ay) || 1;
      const ux = (bx - ax) / L,
        uy = (by - ay) / L;
      for (let s = -80; s <= 80; s += Math.max(1.2, 3 / cs)) {
        g2.beginPath();
        g2.moveTo(ax - uy * s - ux * 200, ay + ux * s - uy * 200);
        g2.lineTo(ax - uy * s + ux * 200, ay + ux * s + uy * 200);
        g2.stroke();
      }
      g2.restore();
    }
  }
  for (const rd of structures.roads) {
    path(rd.pts); // also under its bridges: a pixel of this picture is wider than a deck
    // a road much narrower than a map pixel may only hint at itself
    g2.globalAlpha = isCoverOnly ? clamp((2 * rd.width) / cs, 0.35, 1) : 1;
    g2.strokeStyle = 'rgba(126,108,82,.75)';
    g2.lineWidth = px(rd.width + 2);
    g2.stroke();
    g2.strokeStyle = 'rgba(168,148,112,.95)';
    g2.lineWidth = px(rd.width);
    g2.stroke();
  }
  g2.globalAlpha = 1;
  for (const t of structures.towns)
    for (const st of t.streets.filter((s) => s.width >= cs)) {
      path(st.pts);
      g2.strokeStyle = 'rgba(176,156,122,.95)';
      g2.lineWidth = px(st.width);
      g2.stroke();
    }
  for (const rv of channels) {
    if (widestOf(rv) < cs * 0.6) continue;
    for (const [colour, more] of [
      ['rgba(72,84,70,.55)', 6],
      ['rgba(44,96,110,.95)', 0],
    ]) {
      const widths = widthsOf(rv)?.map((width) => px(width + more));
      if (widths) {
        traceRibbon(g2, rv.pts, widths);
        g2.fillStyle = colour;
        g2.fill();
        continue;
      }
      path(rv.pts);
      g2.strokeStyle = colour;
      g2.lineWidth = px(rv.width + more);
      g2.stroke();
    }
  }
}
function makeNormalCanvas() {
  const img = new ImageData(N, N);
  const spacing = (meta.km * 1000) / (N - 1);
  for (let y = 0; y < N; y++) {
    const north = y > 0 ? N : 0,
      south = y < N - 1 ? N : 0;
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const west = x > 0 ? 1 : 0,
        east = x < N - 1 ? 1 : 0;
      const nx = (elev[i - west] - elev[i + east]) / ((west + east) * spacing);
      const nz = (elev[i - north] - elev[i + south]) / (((north + south) / N) * spacing);
      const scale = 127.5 / Math.sqrt(nx * nx + 1 + nz * nz);
      img.data[4 * i] = nx * scale + 127.5;
      img.data[4 * i + 1] = scale + 127.5;
      img.data[4 * i + 2] = nz * scale + 127.5;
      img.data[4 * i + 3] = 255;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  canvas.getContext('2d').putImageData(img, 0, 0);
  return canvas;
}
let detailTex = null;
function getDetailTexture(THREE) {
  if (detailTex) return detailTex;
  const S = 256,
    c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const rnd = seeded(97);
  const grid = (p) => {
    const a = new Float32Array(p * p);
    for (let i = 0; i < a.length; i++) a[i] = rnd();
    return {p, a};
  };
  const G = [grid(8), grid(16), grid(32), grid(64), grid(128)];
  const samp = ({p, a}, u, v) => {
    const x = u * p,
      y = v * p,
      xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi;
    const x0 = xi % p,
      y0 = yi % p,
      x1 = (x0 + 1) % p,
      y1 = (y0 + 1) % p;
    const sx = fx * fx * (3 - 2 * fx),
      sy = fy * fy * (3 - 2 * fy);
    return lerp(
      lerp(a[y0 * p + x0], a[y0 * p + x1], sx),
      lerp(a[y1 * p + x0], a[y1 * p + x1], sx),
      sy,
    );
  };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S,
        v = y / S,
        o = (y * S + x) * 4;
      const a = samp(G[2], u, v) * 0.45 + samp(G[3], u, v) * 0.35 + samp(G[4], u, v) * 0.2,
        b = samp(G[0], u, v) * 0.55 + samp(G[1], u, v) * 0.45;
      img.data[o] = clamp((a - 0.5) * 2.1 + 0.5, 0, 1) * 255;
      img.data[o + 1] = clamp((b - 0.5) * 2.0 + 0.5, 0, 1) * 255;
      img.data[o + 2] = 128;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  detailTex = new THREE.CanvasTexture(c);
  detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping;
  detailTex.anisotropy = T3.renderer.capabilities.getMaxAnisotropy();
  return detailTex;
}

// Only a constrained GPU needs a crop. Keep global UVs for detail and portal masks.
function terrainTexture3D(THREE, source) {
  const limit = T3.renderer.capabilities.maxTextureSize;
  let canvas = source;
  if (N > limit) {
    canvas = document.createElement('canvas');
    const {x, y, cols, rows, window: selection} = built;
    canvas.width = selection ? cols : limit;
    canvas.height = selection ? rows : limit;
    canvas
      .getContext('2d')
      .drawImage(
        source,
        x,
        y,
        selection ? cols : N,
        selection ? rows : N,
        0,
        0,
        canvas.width,
        canvas.height,
      );
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = T3.renderer.capabilities.getMaxAnisotropy();
  return texture;
}

function cropTerrainShader3D(material, THREE) {
  const {x, y, cols, rows} = built;
  const transform = new THREE.Vector4(N / cols, N / rows, -x / cols, (y + rows - N) / rows);
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.uTerrainCrop = {value: transform};
    shader.fragmentShader = 'uniform vec4 uTerrainCrop;\n' + shader.fragmentShader;
    for (const chunk of ['map_fragment', 'normal_fragment_maps']) {
      const code = THREE.ShaderChunk[chunk].replaceAll(
        'vUv',
        '(vUv*uTerrainCrop.xy+uTerrainCrop.zw)',
      );
      shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, code);
    }
  };
  material.customProgramCacheKey = () => previous.toString() + '-crop';
}

// Transfer ownership to the next terrain before disposeGroup releases the old
// material. A cropped or reduced raster belongs only to its original footprint.
function takeTerrainTextures3D() {
  const previous = T3.terrainMaterial;
  if (!previous?.map || built?.doc !== active || N > T3.renderer.capabilities.maxTextureSize)
    return null;
  if (previous.map.image.width !== N || previous.isMeshBasicMaterial === (v3.look === 'natural'))
    return null;
  const textures = {map: previous.map, normalMap: previous.normalMap};
  previous.map = null;
  previous.normalMap = null;
  return textures;
}

/** @param {{map:THREE.Texture,normalMap?:THREE.Texture}|null} textures Reusable whole-map textures. */
function terrainMaterial3D(THREE, textures) {
  const natural = v3.look === 'natural';
  const map =
    textures?.map ??
    terrainTexture3D(
      THREE,
      natural
        ? makeNaturalCanvas(shownStructures3D(), [], hasNaturalGround3D())
        : makeTextureCanvas(),
    );
  map.encoding = THREE.sRGBEncoding;
  let material;
  if (natural) {
    material = new THREE.MeshStandardMaterial({map, roughness: 0.95});
    if (!built.window) textures?.normalMap?.dispose();
    // chunks bring normals of their finer relief; the raw mesh takes those of the full map
    if (hasNaturalGround3D()) {
      addNaturalGround3D(material, THREE);
      return material;
    }
    if (built.window) {
      material.normalMap = textures?.normalMap ?? terrainTexture3D(THREE, makeNormalCanvas());
      material.normalMapType = THREE.ObjectSpaceNormalMap;
    }
    addDetailLayer(material, THREE, built);
  } else {
    material = new THREE.MeshBasicMaterial({map, fog: false, toneMapped: false});
  }
  if (built.window && N > T3.renderer.capabilities.maxTextureSize)
    cropTerrainShader3D(material, THREE);
  return material;
}
