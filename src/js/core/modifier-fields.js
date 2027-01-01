/* ================= Terrain operations (modifiers): what they are, their records and how they are read ================= */
// An operation is a stored request like «smooth by 300 m». It lies inside a layer of heights, or in a layer that holds
// nothing else, and never changes what the layer has drawn. What it has added to the heights the last time is kept as
// tiles under its own id, so the finished map is always put together without calculating anything.

/** The mode of a layer that has only operations and acts wherever its mask lets it. */
const OPS_MODE = 'ops';
const isOpsLayer = (layer) => layer?.mode === OPS_MODE;
const MAX_LAYER_OPS = 16;
const MAX_OP_SETS = 60;
const MAX_MASK_PRINT = 24;

/**
 * @typedef {object} OpParam a number, or one of `choices`
 * @property {string} name
 * @property {number} [least]
 * @property {number} [most]
 * @property {boolean} [isWhole]
 * @property {Record<string, string>} [choices]
 * @property {number|string} usual
 *
 * @typedef {object} TerrainOp one operation in a layer
 * @property {string} id also the owner of its tiles
 * @property {string} op of TERRAIN_OPS
 * @property {Record<string, number|string>} params
 * @property {number} strength 0..1
 * @property {{u: number, v: number, h: number, w: number}[]} [line] only of an operation along a line: places as parts of
 *   the side of the map, metres of height or depth, metres of influence to each side
 * @property {string} [mask] id
 * @property {boolean} [isHidden] left out of the finished map
 * @property {boolean} [isFrozen] keeps its result whatever changes under it
 * @property {boolean} [isStale] the kept result belongs to other parameters or to another ground
 */

const MAX_LINE_POINTS = 60;
const MAX_LINE_REACH = 200000; // m
const FALLOFFS = {round: 'Плавный', sharp: 'Острый гребень', flat: 'Плоский верх или дно'};
const LINE_PARAMS = {
  falloff: {name: 'Спад к краю', choices: FALLOFFS, usual: 'round'},
  rough: {name: 'Неровность', least: 0, most: 1, usual: 0.3},
  seed: {name: 'Вариант', least: 1, most: 9999, isWhole: true, usual: 1},
};
const SEED_PARAM = {name: 'Вариант', least: 1, most: 9999, isWhole: true, usual: 1};
/** `isLine`: the operation works along a line of its own. */
/** @type {Record<string, {name: string, hint: string, isLine?: boolean, params: Record<string, OpParam>}>} */
const TERRAIN_OPS = {
  smooth: {
    name: 'Сглаживание',
    hint: 'Убирает мелкие неровности. Радиус меньше клетки карты считается как одна клетка.',
    params: {radius: {name: 'Радиус, м', least: 1, most: 100000, usual: 300}},
  },
  terrace: {
    name: 'Террасы',
    hint: 'Делит склоны на ступени.',
    params: {
      step: {name: 'Высота ступени, м', least: 0.5, most: 2000, usual: 50},
      riser: {name: 'Доля откоса', least: 0.02, most: 1, usual: 0.22},
    },
  },
  noise: {
    name: 'Неровности',
    hint: 'Добавляет холмы и впадины. Один и тот же вариант всегда даёт один и тот же рисунок.',
    params: {
      amplitude: {name: 'Размах, м', least: 0, most: 3000, usual: 40},
      size: {name: 'Размер холмов, м', least: 1, most: 500000, usual: 2000},
      seed: SEED_PARAM,
    },
  },
  raise: {
    name: 'Поднять или опустить',
    hint: 'Сдвигает высоты. Отрицательное число опускает.',
    params: {metres: {name: 'На сколько, м', least: -5000, most: 5000, usual: 50}},
  },
  level: {
    name: 'Выровнять по высоте',
    hint: 'Приводит землю к одной высоте.',
    params: {
      height: {name: 'Высота, м', least: -H_MAX, most: H_MAX, usual: 100},
      way: {
        name: 'Что менять',
        choices: {both: 'Всё', up: 'Только ниже', down: 'Только выше'},
        usual: 'both',
      },
    },
  },
  rain: {
    name: 'Дождевая эрозия',
    hint: 'Дождь размывает склоны и уносит землю вниз. На большой карте считается долго.',
    params: {
      amount: {name: 'Сколько дождя', least: 0.05, most: 3, usual: 1},
      depth: {name: 'Глубина промоин', least: 0, most: 1, usual: 0.5},
      talus: {name: 'Осыпи', choices: {yes: 'Есть', no: 'Нет'}, usual: 'yes'},
      seed: SEED_PARAM,
    },
  },
  scree: {
    name: 'Осыпи',
    hint: 'Склоны круче заданного угла осыпаются.',
    params: {
      angle: {name: 'Угол склона, °', least: 5, most: 80, usual: 40},
      passes: {name: 'Повторов', least: 1, most: 40, isWhole: true, usual: 6},
    },
  },
  valleys: {
    name: 'Речные долины',
    hint: 'Реки прорезают долины по всей карте, мелкие детали остаются.',
    params: {power: {name: 'Сила рек', least: 0.05, most: 1, usual: 0.6}},
  },
  ridgeLine: {
    ...{name: 'Хребет по линии', isLine: true, params: LINE_PARAMS},
    hint: 'Поднимает землю вдоль линии. Высоту и ширину задают её точки.',
  },
  valleyLine: {
    ...{name: 'Долина по линии', isLine: true, params: LINE_PARAMS},
    hint: 'Опускает землю вдоль линии. Глубину и ширину задают её точки.',
  },
};

const usualParams = (op) =>
  Object.fromEntries(Object.entries(TERRAIN_OPS[op].params).map(([key, {usual}]) => [key, usual]));
/** @returns {number|string|null} null for what a parameter cannot be; a number is brought into its limits */
function readOpParam({least, most, isWhole, choices}, value) {
  if (choices) return Object.hasOwn(choices, value) ? value : null;
  if (!Number.isFinite(value)) return null;
  return clamp(isWhole ? Math.round(value) : value, least, most);
}

/** @returns {?{u: number, v: number, h: number, w: number}[]} */
function readOpLine(raw) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > MAX_LINE_POINTS * 4) return null;
  const points = raw.map((point) => {
    const {u, v, h, w} = asObject(point);
    const isGood = [u, v, h, w].every(Number.isFinite) && Math.abs(u) < 100 && Math.abs(v) < 100;
    return isGood && {u, v, h: clamp(h, 0, H_MAX), w: clamp(w, 1, MAX_LINE_REACH)};
  });
  return points.every(Boolean) ? points : null;
}

/** The part of an operation that a reusable set keeps too. @returns {?{op: string, params: object, strength: number}} */
function readOpSettings(raw) {
  const {op, params: rawParams, strength} = asObject(raw);
  if (typeof op !== 'string' || !Object.hasOwn(TERRAIN_OPS, op)) return null;
  if (!(strength >= 0 && strength <= 1)) return null;
  const given = asObject(rawParams);
  const params = {};
  for (const [key, param] of Object.entries(TERRAIN_OPS[op].params)) {
    params[key] = given[key] === undefined ? param.usual : readOpParam(param, given[key]);
    if (params[key] === null) return null;
  }
  if (!TERRAIN_OPS[op].isLine) return {op, params, strength};
  const line = readOpLine(asObject(raw).line);
  return line && {op, params, strength, line};
}
/** @returns {?TerrainOp} */
function readTerrainOp(raw) {
  const {id, mask, isHidden, isFrozen, isStale} = asObject(raw);
  const settings = readOpSettings(raw);
  if (!isTerrainId(id) || !settings) return null;
  return {
    ...{id, ...settings},
    ...(isTerrainId(mask) && {mask}),
    ...(isHidden === true && {isHidden}),
    ...(isFrozen === true && {isFrozen}),
    ...(isStale === true && {isStale}),
  };
}
/** @returns {?TerrainOp[]} null when one of them is damaged: its tiles would belong to nobody */
function readLayerOps(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_LAYER_OPS) return null;
  const ops = raw.map(readTerrainOp);
  return ops.every(Boolean) ? ops : null;
}

/**
 * @typedef {object} OpSet a reusable row of operations; it belongs to the project and makes no step of undo
 * @property {string} id
 * @property {string} name
 * @property {{op: string, params: object, strength: number}[]} ops
 */
/** @returns {?OpSet} */
function readOpSet(raw) {
  const {id, name, ops: rawOps} = asObject(raw);
  if (!isStructureId(id) || !isStructureWord(name) || !Array.isArray(rawOps)) return null;
  const ops = rawOps.slice(0, MAX_LAYER_OPS).map(readOpSettings);
  return ops.length && ops.every(Boolean) ? {id, name, ops} : null;
}
