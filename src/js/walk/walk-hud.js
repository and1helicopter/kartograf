/* ================= Walk mode: what is written over the picture ================= */
const HUD_PAUSE_MS = 100;

const walkNumber = (value, digits) => {
  const text = value.toFixed(digits);
  return lang() === 'ru' ? text.replace('.', ',') : text;
};

function fmtDistance(m) {
  if (!Number.isFinite(m)) return 'небо';
  if (m >= 1000) return `${walkNumber(m / 1000, m < 1e5 ? 2 : 0)} км`;
  return `${walkNumber(m, m < 100 ? 1 : 0)} м`;
}

function fmtCrossing(seconds) {
  const s = Math.round(seconds);
  if (s < 60) return `${s} с`;
  if (s < 3600) return `${Math.floor(s / 60)} мин ${s % 60} с`;
  const minutes = Math.round(s / 60);
  return `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`;
}

/** The numbers of the HUD: speed m/s, altitude m, position and width km, aim m, crossing s. */
function walkValues() {
  const speed = walkPace(),
    half = walkHalf();
  return {
    speed,
    altitude: toAltitude(WALK.y),
    east: (WALK.x + half) / 1000,
    south: (WALK.z + half) / 1000,
    aim: aimDistance(rayInMetres(0, 0)),
    crossing: (meta.km * 1000) / speed,
  };
}

/** Kilometres, counted from the origin of the coordinate grid while it is shown. */
function walkPlaceText({east, south}) {
  if (!isLayerShown('gridOn', 'scene')) return `${walkNumber(east, 2)} · ${walkNumber(south, 2)}`;
  const {x, y} = mapGridPoint(east * 1000, south * 1000);
  const signed = (km) => {
    const text = walkNumber(Math.abs(km), 2);
    return km < 0 && /[1-9]/.test(text) ? `−${text}` : text;
  };
  return `${signed(x / 1000)} · ${signed(y / 1000)}`;
}

const WALK_KEYS = 'WASD — идти, Shift — бегом, пробел — прыжок';
const FLY_KEYS = 'WASD — лететь, Shift — быстрее, пробел и C — выше и ниже';

/** Everything over the picture is put away together, or each mark alone. */
function syncWalkMarks() {
  const hud = $('walkHud');
  hud.classList.toggle('plainhud', !cameraOptions.areWalkMarksShown);
  const {marks} = walkOptions;
  for (const mark of hud.querySelectorAll('[data-mark]'))
    setHidden(mark, !marks[mark.dataset.mark]);
  const hasNumbers = ['speed', 'height', 'place', 'aim', 'cross'].some((id) => marks[id]);
  setHidden(hud.querySelector('.walkdata'), !hasNumbers);
}

function toggleWalkMarks() {
  setCameraOptions({areWalkMarksShown: !cameraOptions.areWalkMarksShown});
  syncWalkMarks();
}

function updateWalkHud(now) {
  if (now < WALKING.hudAt) return;
  WALKING.hudAt = now + HUD_PAUSE_MS;
  const {speed, altitude, aim, crossing, ...place} = walkValues(),
    {isFlying} = WALK;
  const write = (id, text) => {
    const shown = tr(text);
    if ($(id).textContent !== shown) $(id).textContent = shown;
  };
  write('walkMode', isFlying ? 'Полёт' : isRunning() ? 'Бег' : 'Шаг');
  const digits = speed < 10 && !Number.isInteger(speed) ? 1 : 0;
  write('walkSpeed', `${walkNumber(speed, digits)} м/с · ${Math.round(speed * 3.6)} км/ч`);
  write('walkHeight', `${Math.round(altitude - seaLevel())} м`);
  write('walkPlace', walkPlaceText(place));
  write('walkAim', fmtDistance(aim));
  write('walkCross', fmtCrossing(crossing));
  write(
    'walkStretch',
    `Высоты растянуты в ${walkNumber(vExag(), Number.isInteger(vExag()) ? 0 : 1)} раза`,
  );
  $('walkStretch').hidden = vExag() === 1;
  const look = document.pointerLockElement ? 'мышь — осмотреться' : 'мышь с кнопкой — осмотреться';
  const lines = [
    isFlying ? FLY_KEYS : WALK_KEYS,
    isFlying ? 'F — идти пешком' : 'F — взлететь',
    look,
    'колёсико — скорость',
    'E — править на месте',
    'H — спрятать подсказки',
    'P — настройки',
    'Esc — вернуться',
  ];
  write('walkKeys', lines.map(tr).join(' · '));
}
