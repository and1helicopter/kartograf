/* ================= Settings, section «Прогулка»: how the walker moves and what is written over the picture ================= */
// The walker is the person's own, like the mouse: nothing of it is kept in the map.
const WALK_KEY = 'kartograf.walk';
const WALK_PASSAGES = {solid: 'С препятствиями', free: 'Свободно, сквозь стены'};
/** Limits of the numbers and their usual values. A slope of 90° is no limit at all. */
const WALK_RANGES = {
  eye: {from: 0.5, to: 10, step: 0.1, usual: 1.7},
  walkSpeed: {from: 1, to: 60, step: 1, usual: 5},
  flySpeed: {from: 5, to: 3000, step: 5, usual: 120},
  step: {from: 0.1, to: 2, step: 0.1, usual: 0.5},
  slope: {from: 10, to: 90, step: 5, usual: 90},
};
/** What stands over the picture, each can be hidden alone. */
const WALK_MARKS = {
  speed: 'Скорость',
  height: 'Высота над морем',
  place: 'Место',
  aim: 'До точки под прицелом',
  cross: 'Пересечь карту',
  dot: 'Прицел',
  keys: 'Подсказки клавиш',
};

function readWalkOptions(raw) {
  const {passage, marks, ...numbers} = asObject(raw);
  const options = {passage: pickOne(passage, Object.keys(WALK_PASSAGES), 'solid'), marks: {}};
  for (const [name, {from, to, usual}] of Object.entries(WALK_RANGES))
    options[name] = Number.isFinite(numbers[name]) ? clamp(numbers[name], from, to) : usual;
  for (const id of Object.keys(WALK_MARKS)) options.marks[id] = pickFlag(asObject(marks)[id], true);
  return options;
}

function loadWalkOptions() {
  try {
    return readWalkOptions(JSON.parse(storedText(WALK_KEY)));
  } catch {
    return readWalkOptions(null); // broken text: the usual walker
  }
}
const walkOptions = loadWalkOptions();

function saveWalkOptions() {
  try {
    localStorage.setItem(WALK_KEY, JSON.stringify(walkOptions));
  } catch {
    // storage is optional: the choices then last until the page closes
  }
}

/** The walker takes the speeds over; the other numbers are read at every step. */
function applyWalkOptions() {
  WALK.walkSpeed = walkOptions.walkSpeed;
  WALK.flySpeed = walkOptions.flySpeed;
  if (WALK.isOn) WALK.eye = walkOptions.eye;
  WALKING.hudAt = 0;
  syncWalkMarks();
}

function setWalkOptions(changes) {
  Object.assign(walkOptions, changes);
  saveWalkOptions();
  applyWalkOptions();
}

/** The wheel has changed a speed: it is the new setting. */
function keepWalkSpeeds() {
  const {walkSpeed, flySpeed} = WALK;
  Object.assign(walkOptions, {walkSpeed, flySpeed});
  saveWalkOptions();
}

/* ---------- the section ---------- */

const walkNumberText = {
  eye: (value) => `${walkNumber(value, 1)} м`,
  walkSpeed: (value) => `${walkNumber(value, Number.isInteger(value) ? 0 : 1)} м/с`,
  flySpeed: (value) => `${Math.round(value)} м/с`,
  step: (value) => `${walkNumber(value, 1)} м`,
  slope: (value) => (value === 90 ? 'любой' : `до ${value}°`),
};

function walkSlider(name, label, title = '') {
  const {from, to, step} = WALK_RANGES[name];
  const row = document.createElement('label');
  row.className = 'field walkslider';
  row.title = title;
  const caption = document.createElement('span');
  caption.textContent = label;
  const text = document.createElement('output');
  text.textContent = walkNumberText[name](walkOptions[name]);
  const input = document.createElement('input');
  Object.assign(input, {type: 'range', id: `walk-${name}`, min: from, max: to, step});
  input.value = walkOptions[name];
  input.style.setProperty('--filled', `${((walkOptions[name] - from) / (to - from)) * 100}%`);
  input.oninput = () => {
    setWalkOptions({[name]: input.valueAsNumber});
    text.textContent = walkNumberText[name](walkOptions[name]);
    syncWalkLimits();
  };
  row.append(caption, text, input);
  return row;
}

/** Without walls nothing holds the walker: there is neither a slope nor a step to limit. */
function syncWalkLimits() {
  const isSolid = walkOptions.passage === 'solid';
  $('walk-slope').disabled = !isSolid;
  $('walk-step').disabled = !isSolid;
}

const isUsualWalker = () => JSON.stringify(walkOptions) === JSON.stringify(readWalkOptions(null));

function renderWalkSettings() {
  const passages = Object.entries(WALK_PASSAGES);
  const reset = document.createElement('button');
  reset.className = 'btn small';
  reset.id = 'walkReset';
  reset.textContent = 'Вернуть обычные значения';
  reset.onclick = () => {
    setWalkOptions(readWalkOptions(null));
    setCameraOptions({walkReturn: 'before', areWalkMarksShown: true});
    renderWalkSettings();
  };
  const returns = Object.entries(WALK_RETURNS);
  $('setWalk').replaceChildren(
    heading('Движение'),
    gridOf([
      mouseField('walk-passage', 'Стены и постройки', passages, walkOptions.passage, (passage) => {
        setWalkOptions({passage});
        syncWalkLimits();
      }),
      mouseField('walk-return', 'После прогулки', returns, cameraOptions.walkReturn, (walkReturn) =>
        setCameraOptions({walkReturn}),
      ),
      walkSlider('eye', 'Высота глаз'),
      walkSlider(
        'walkSpeed',
        'Скорость шага',
        'Во время прогулки её меняет колёсико. Shift — в 6 раз быстрее.',
      ),
      walkSlider(
        'flySpeed',
        'Скорость полёта',
        'Во время полёта её меняет колёсико. Shift — в 4 раза быстрее.',
      ),
      walkSlider(
        'slope',
        'Предел подъёма',
        'Круче этого склон не пускает вверх. Вниз можно всегда.',
      ),
      walkSlider(
        'step',
        'Высота ступени',
        'На такую высоту можно шагнуть без прыжка: на стену, постройку, мост или уступ склона.',
      ),
    ]),
    mouseHint(
      '«Высота ступени» действует у построек, стен и мостов и на склоне с пределом подъёма. В свободном режиме стены и склоны не держат, поэтому предел и ступень выключены. Полёт включает и выключает клавиша F.',
    ),
    heading('Поверх вида'),
    checkRow(
      'walk-marks',
      'Показывать подсказки и показатели',
      cameraOptions.areWalkMarksShown,
      (isOn) => {
        setCameraOptions({areWalkMarksShown: isOn});
        syncWalkMarks();
      },
    ),
    gridOf(
      Object.entries(WALK_MARKS).map(([id, label]) =>
        checkRow(`walk-mark-${id}`, label, walkOptions.marks[id], (isOn) =>
          setWalkOptions({marks: {...walkOptions.marks, [id]: isOn}}),
        ),
      ),
    ),
    mouseHint(
      'Клавиша H во время прогулки прячет и возвращает всё сразу, P открывает эти настройки.',
    ),
    reset,
  );
  syncWalkLimits();
  trTree($('setWalk'));
}

/** The settings need the pointer; the walk waits for the dialog to close. */
function openWalkSettings() {
  freePointer();
  WALK.keys.clear();
  openSettings('setWalk');
}

applyWalkOptions();
