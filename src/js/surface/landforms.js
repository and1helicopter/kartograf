/* ================= Variants of «Склон» and «Долина», each with values of its own ================= */
// A steep and a soft form of one line tool share the fields of `brush`. The values of the form in hand lie there; the
// ones of the other form wait in `brush.formValues`, which is replaced and never changed, as the views copy `brush`.

/**
 * @type {Record<string, {field: string, label: string, names: Record<string, string>, soft: string,
 *   start: (mpp: number) => object, ranges: Record<string, Record<string, number[]>>}>}
 *   `soft`: the form that has no stored values at first; `ranges`: least, most and step of a slider
 */
const LANDFORMS = {
  cliff: {
    ...{field: 'slopeForm', label: 'Вид склона', soft: 'gentle'},
    names: {cliff: 'Обрыв', gentle: 'Пологий склон'},
    start: (mpp) => ({
      ...{
        cliffH: Math.round(clamp(mpp * 4, 15, 400)),
        cliffSlope: Math.round(clamp(mpp * 14, 60, 3000)),
      },
      ...{cliffReach: Math.round(clamp(mpp * 20, 100, 6000)), cliffJag: 0.25, cliffLedges: 0},
      cliffMode: 'raise',
    }),
    ranges: {
      cliff: {cH: [2, 1000, 1], cS: [0.5, 60, 0.5], cR: [5, 3000, 5]},
      gentle: {cH: [1, 1000, 1], cS: [20, 6000, 10], cR: [20, 20000, 20]},
    },
  },
  canyon: {
    ...{field: 'valleyForm', label: 'Вид долины', soft: 'river'},
    names: {canyon: 'Каньон', river: 'Речная долина'},
    start(mpp) {
      const top = Math.round(clamp(mpp * 24, 120, 9000) / 10) * 10;
      return {
        ...{canyonTop: top, canyonFloor: Math.round((top * 0.3) / 2) * 2, canyonSteps: 0},
        ...{canyonDepth: Math.round(clamp(mpp * 1.2, 8, 300)), canyonJag: 0.15, canyonRiver: true},
      };
    },
    ranges: {
      canyon: {kD: [5, 2000, 5], kT: [10, 8000, 10], kF: [2, 6000, 2]},
      river: {kD: [1, 800, 1], kT: [40, 30000, 20], kF: [4, 20000, 4]},
    },
  },
};
const formInHand = (kind) => brush[LANDFORMS[kind].field];
const isSoftForm = (kind) => formInHand(kind) === LANDFORMS[kind].soft;
const formRange = (kind, id) => LANDFORMS[kind].ranges[formInHand(kind)][id];

/** Takes another variant: the values of the one in hand stay with it. */
function chooseLandform(kind, form) {
  const {field, names, soft, start} = LANDFORMS[kind];
  const old = brush[field];
  if (form === old || !Object.hasOwn(names, form)) return;
  const {[field]: left, ...values} = pickValues(brush, kind);
  const own = brush.formValues[form] || (form === soft ? start(mppNow()) : {});
  brush.formValues = {...brush.formValues, [old]: values};
  Object.assign(brush, own, {[field]: form});
}
/** @returns {object} the variants of a stored brush, with the good ones of their values */
function readLandforms(raw) {
  const given = asObject(raw);
  const read = {formValues: {}};
  for (const [kind, {field, names}] of Object.entries(LANDFORMS)) {
    read[field] = Object.hasOwn(names, given[field]) ? given[field] : kind;
    for (const form of Object.keys(names)) {
      const values = asObject(given.formValues)[form];
      if (values) read.formValues[form] = readValues(values, pickValues(brush, kind));
    }
  }
  return read;
}
const landformName = (kind, form) => LANDFORMS[kind].names[form] || LANDFORMS[kind].names[kind];

/** The variants as a row of buttons in «Свойства». */
function landformButtons(kind) {
  const {label, names} = LANDFORMS[kind];
  const buttons = Object.entries(names).map(
    ([form, name]) =>
      `<button type="button" data-form="${form}" aria-pressed="${formInHand(kind) === form}">${name}</button>`,
  );
  return `<div class="seg" role="group" aria-label="${label}">${buttons.join('')}</div>`;
}
function bindLandforms(body, kind) {
  for (const button of body.querySelectorAll('[data-form]'))
    button.onclick = () => {
      chooseLandform(kind, button.dataset.form);
      renderToolBody();
      needsDraw = true;
    };
}
