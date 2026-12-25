/* ================= 3D view: scale bar and spacing in texts ================= */
const SCALE_WIDTH_PX = 130; // the longest bar

/** Metres between points for a sentence: «8,2 м», in English with a dot. */
function fmtSpacing(m) {
  const text = m >= 10 ? String(Math.round(m)) : String(+m.toFixed(1));
  return `${lang() === 'ru' ? text.replace('.', ',') : text} м`;
}

/** The longest round length (1, 2 or 5 and zeros) that is not above a limit. */
function roundLength(limit) {
  const ten = 10 ** Math.floor(Math.log10(limit));
  return [5, 2, 1].map((k) => k * ten).find((length) => length <= limit * (1 + 1e-9)) ?? ten;
}

// A view flatter than this shows near and far places side by side, for which one bar would mislead.
const SCALE_FLATTEST = Math.sin((9 * Math.PI) / 180);

/** The bar shows true metres on the first surface, also a tunnel wall, in the middle of the picture. */
function updateScale3D() {
  const bar = $('scale3d');
  bar.hidden = view !== '3d' || !built || WALK.isOn;
  if (bar.hidden) return;
  const {camera, renderer} = T3,
    height = renderer.domElement.height / renderer.getPixelRatio(),
    ray = rayInMetres(0, 0),
    distance = -ray.way[1] > SCALE_FLATTEST ? rayDistance(ray) : Infinity;
  bar.hidden = !Number.isFinite(distance);
  if (bar.hidden) return;
  const pixels = height / (2 * distance * Math.tan((camera.fov * Math.PI) / 360)); // per metre
  const length = roundLength(SCALE_WIDTH_PX / pixels);
  $('scale3dBar').style.width = `${(length * pixels).toFixed(2)}px`;
  const text = length >= 1000 ? `${length / 1000} км` : `${+length.toPrecision(2)} м`;
  if ($('scale3dText').textContent !== text) $('scale3dText').textContent = text;
}
