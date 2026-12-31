/* ================= Choices of «Сохранение и история»: saved steps, copies for recovery, what a session remembers ================= */
const SAVING_KEY = 'kartograf.saving';
/** `usual` is what a new browser starts with. Steps and minutes may be 0, which turns them off. */
const SAVING_NUMBERS = {
  steps: {usual: 10, from: 0, to: 100},
  interval: {usual: 10, from: 0, to: 240}, // minutes between automatic copies
  copies: {usual: 10, from: 1, to: 100},
  days: {usual: 30, from: 1, to: 3650},
  size: {usual: 500, from: 50, to: 10000}, // MB
};
const SESSION_PARTS = {
  drafts: 'Начатые линии',
  tools: 'Инструменты и их значения',
  cameras: 'Камеры',
  view: 'Открытые виды, показ и замки слоёв',
  selection: 'Выбранное',
};

/** @returns {{steps: number, interval: number, copies: number, days: number, size: number, session: object}} */
function readSavingOptions(raw) {
  const given = asObject(raw);
  const numbers = Object.entries(SAVING_NUMBERS).map(([key, {usual, from, to}]) => [
    key,
    Number.isFinite(given[key]) ? clamp(Math.round(given[key]), from, to) : usual,
  ]);
  const session = Object.keys(SESSION_PARTS).map((part) => [
    part,
    pickFlag(asObject(given.session)[part], true),
  ]);
  return {...Object.fromEntries(numbers), session: Object.fromEntries(session)};
}

function loadSavingOptions() {
  try {
    return readSavingOptions(JSON.parse(localStorage.getItem(SAVING_KEY)));
  } catch {
    return readSavingOptions(null); // storage is optional, and a broken text means the usual choices
  }
}
const savingOptions = loadSavingOptions();

function setSavingOptions(changes) {
  Object.assign(savingOptions, readSavingOptions({...savingOptions, ...changes}));
  try {
    localStorage.setItem(SAVING_KEY, JSON.stringify(savingOptions));
  } catch {
    toast('Браузер не даёт запомнить настройку');
  }
}
