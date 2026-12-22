/* ================= 3D view: frame time and automatic detail ================= */
// There is no quality setting. While the picture moves, the time between frames is measured; when it
// does not fit the budget, first the pixel ratio goes down, then the chunks get coarser. When frames
// have been in time for a while, the next better step gets another try.
const FRAME_BUDGET_MS = 16.7;
const FRAME_SAMPLES = 60;
const BUDGET = {
  steps: [{ratio: 1, error: 1}],
  step: 0,
  times: [], // of the last FRAME_SAMPLES frames
  last: 0,
  tryAfter: 0, // earliest time to go back to a better step
  patience: 10000, // ms, grows when a better step turned out too slow
};

const detailStep3D = () => BUDGET.steps[BUDGET.step];

function startBudget3D(renderer) {
  const best = Math.min(window.devicePixelRatio || 1, 2),
    gl = renderer.getContext(),
    info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '',
    isSoftware = /swiftshader|llvmpipe|software|basic render/i.test(name);
  const ratios = [...new Set([best, Math.max(1, best * 0.75), 1])];
  BUDGET.steps = [
    ...ratios.map((ratio) => ({ratio, error: 1})),
    {ratio: 1, error: 1.4},
    {ratio: 1, error: 2},
  ];
  BUDGET.isSoftware = isSoftware;
  BUDGET.step = isSoftware ? BUDGET.steps.length - 1 : 0;
  renderer.setPixelRatio(detailStep3D().ratio);
}

function setDetailStep3D(step) {
  BUDGET.step = step;
  BUDGET.times = [];
  CHUNKS.needsVisit = true;
  const {renderer} = T3,
    {ratio} = detailStep3D();
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  need3D = true;
}

/** Called for every drawn frame. */
function measureFrame3D(now) {
  const time = now - BUDGET.last;
  BUDGET.last = now;
  // a gap means that the picture stood still
  if (time > 400) return;
  BUDGET.times.push(time);
  if (BUDGET.times.length < FRAME_SAMPLES || BUDGET.isSoftware) {
    if (BUDGET.times.length > FRAME_SAMPLES) BUDGET.times.shift();
    return;
  }
  const {median} = frameStats();
  if (median > FRAME_BUDGET_MS * 1.3 && BUDGET.step < BUDGET.steps.length - 1) {
    BUDGET.tryAfter = now + BUDGET.patience;
    BUDGET.patience *= 2;
    setDetailStep3D(BUDGET.step + 1);
  } else if (median < FRAME_BUDGET_MS * 1.05 && BUDGET.step > 0 && now > BUDGET.tryAfter)
    setDetailStep3D(BUDGET.step - 1);
  else BUDGET.times.shift();
}

/** Times of the last frames in ms, and what the last one drew. */
function frameStats() {
  const sorted = [...BUDGET.times].sort((a, b) => a - b),
    at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
  const {render} = T3.renderer.info;
  return {
    frames: sorted.length,
    median: at(0.5),
    p95: at(0.95),
    triangles: render.triangles,
    calls: render.calls,
    step: BUDGET.step,
  };
}
