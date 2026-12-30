/* ================= 3D view: frame time and automatic detail ================= */
// There is no quality setting. While the picture moves, the time between frames is measured; when it
// does not fit the budget, first there are fewer plants, then the pixel ratio goes down, at last the
// chunks get coarser. When frames have been in time for a while, the next better step gets another
// try.
const FRAME_BUDGET_MS = 16.7;
const FRAME_SAMPLES = 60;
const FRAME_LIMIT_MS = 33; // for all but a few frames once everything is loaded
const LOADING_PATIENCE = 2.4; // times the budget: building new ground takes time on any graphics card
const PATIENCE_MS = 10000;
const PATIENCE_LIMIT_MS = 160000;
const TRIAL_MS = 30000; // a step that lasted so long is not on trial any more
const BUDGET = {
  steps: [{ratio: 1, error: 1, plants: 1}],
  step: 0,
  times: [], // of the last FRAME_SAMPLES frames
  last: 0,
  isResting: true, // the last tick of the page drew nothing
  tryAfter: 0, // earliest time to go back to a better step
  patience: PATIENCE_MS, // before that, doubled when a better step turned out too slow once more
  tried: -1, // the better step that is on trial
  trialEnd: 0,
};

const detailStep3D = () => BUDGET.steps[BUDGET.step];

function startBudget3D(renderer) {
  // the view may stand in a second window, on another screen
  const page = renderer.domElement.ownerDocument.defaultView || window;
  const best = Math.min(page.devicePixelRatio || 1, 2),
    gl = renderer.getContext(),
    info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '',
    isSoftware = /swiftshader|llvmpipe|software|basic render/i.test(name);
  const ratios = [...new Set([best, Math.max(1, best * 0.75), 1])];
  BUDGET.steps = [
    {ratio: best, error: 1, plants: 1},
    {ratio: best, error: 1, plants: 0.7},
    ...ratios.map((ratio) => ({ratio, error: 1, plants: 0.45})),
    {ratio: 0.85, error: 1.4, plants: 0.35},
    {ratio: 0.7, error: 1.4, plants: 0.3},
    {ratio: 0.7, error: 2, plants: 0.2},
  ];
  BUDGET.isSoftware = isSoftware;
  BUDGET.step = isSoftware ? BUDGET.steps.length - 1 : 0;
  renderer.setPixelRatio(isSoftware ? best : detailStep3D().ratio);
}

function setDetailStep3D(step) {
  BUDGET.step = step;
  BUDGET.times = [];
  CHUNKS.needsVisit = true;
  const {renderer} = T3,
    {ratio, plants} = detailStep3D();
  plantSwitches.uReach.value = plants;
  const near = PLANT_NEAR_M * Math.sqrt(plants);
  plantSwitches.uNear.value?.set(near * 0.8, near);
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  need3D = true;
}

/** Called for every tick of the page that has nothing to draw. */
function restFrame3D() {
  BUDGET.isResting = true;
}

/** Called for every drawn frame. */
function measureFrame3D(now) {
  const time = now - BUDGET.last,
    {isResting} = BUDGET;
  BUDGET.last = now;
  BUDGET.isResting = false;
  // the picture stood still before it, or the page was in the background
  if (isResting || time > 400) return;
  BUDGET.times.push(time);
  if (BUDGET.times.length < FRAME_SAMPLES || BUDGET.isSoftware) {
    if (BUDGET.times.length > FRAME_SAMPLES) BUDGET.times.shift();
    return;
  }
  // spikes of loading are not the fault of the graphics card: judge by the better frames
  const sorted = [...BUDGET.times].sort((a, b) => a - b),
    usual = sorted[Math.floor(FRAME_SAMPLES / 4)],
    slow = sorted[Math.floor(FRAME_SAMPLES * 0.9)];
  const isLoading = !isRefined3D() || !!growing,
    limit = FRAME_BUDGET_MS * (isLoading ? LOADING_PATIENCE : 1.3);
  const isLate = usual > limit || (!isLoading && slow > FRAME_LIMIT_MS);
  if (BUDGET.tried >= 0 && now > BUDGET.trialEnd)
    Object.assign(BUDGET, {tried: -1, patience: PATIENCE_MS});
  if (isLate && BUDGET.step < BUDGET.steps.length - 1) {
    if (BUDGET.tried >= 0) BUDGET.patience = Math.min(PATIENCE_LIMIT_MS, 2 * BUDGET.patience);
    Object.assign(BUDGET, {tried: -1, tryAfter: now + BUDGET.patience});
    setDetailStep3D(BUDGET.step + 1);
  } else if (
    usual < FRAME_BUDGET_MS * 1.05 &&
    slow < FRAME_LIMIT_MS * 0.8 &&
    BUDGET.step > 0 &&
    now > BUDGET.tryAfter
  ) {
    Object.assign(BUDGET, {tried: BUDGET.step - 1, trialEnd: now + TRIAL_MS});
    setDetailStep3D(BUDGET.step - 1);
  } else BUDGET.times.shift();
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
