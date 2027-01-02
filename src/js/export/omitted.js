/* ================= Export: what reaches the game, what only the model, and what nothing ================= */
// The engine files know old kinds of records only. The rows tell for every newer kind where it goes with the chosen target
// and composition, so that nobody takes the scene in the game for the whole one. They count what is in the package.

const noNumbers = (list, numberOf) => list.reduce((sum, one) => sum + numberOf(one), 0);
const cutsOfRecord = ({cuts = [], openings = []}) =>
  cuts.filter(({isEnabled}) => isEnabled).length + openings.length;

/** Whether the bore of a road tunnel is still among the caves: the two are independent once it is dug. */
function hasTunnelRoute({pts}, doc) {
  const reach = 2; // cells
  const ends = [pts[0], pts.at(-1)];
  return (doc.caves || []).some(({points}) =>
    ends.every(([x, y]) =>
      points.some(
        (point) => Math.hypot((point.x * doc.N) / 1000 - x, (point.y * doc.N) / 1000 - y) <= reach,
      ),
    ),
  );
}
const tunnelsOf = (roads) =>
  roads.flatMap(({spans = []}) => spans.filter(({kind}) => kind === 'tunnel'));

const GROVE_RULES_LOST = ['setback', 'fade', 'heightFrom', 'heightTo', 'slopeTo', 'clump', 'spacing', 'seed', 'fill']; // prettier-ignore
const OWN_ENGINE_WORK = 'Импортёр Unity 3D-модель не читает: в сцену это переносят из неё вручную';
const byHand = (target) =>
  target === 'unity'
    ? OWN_ENGINE_WORK
    : 'В world.json этого нет: модель добавляют в движок отдельно';

/**
 * @typedef {{engine: boolean, glb: boolean, hires: boolean, target: string}} GameOptions
 * @typedef {{name: string, count: (lists: object, doc: object) => number, goes: (opt: GameOptions) => string[], lacks: (opt: GameOptions) => string}} GameData
 * @type {Record<string, GameData>}
 */
const GAME_DATA = {
  placed: {
    name: 'Размещённые объекты',
    count: ({placed}) => placed.length,
    goes: ({glb}) => [glb && '3D-модель, узел placed'],
    lacks: ({target}) => byHand(target),
  },
  cuts: {
    name: 'Срезы и вырезы объектов',
    count: ({placed}) => noNumbers(placed, cutsOfRecord),
    goes: ({glb}) => [glb && '3D-модель, в форме тех же объектов'],
    lacks: ({target}) => byHand(target),
  },
  bridges: {
    name: 'Мосты дорог',
    count: ({roads}) => roadBridges(roads).length,
    goes: ({glb}) => [glb && '3D-модель, узел road_bridges'],
    lacks: ({target, hires}) =>
      target === 'unity'
        ? hires
          ? 'Импортёр Unity строит мосты только у поселений, а на тайлах рисует дорогу и под мостом'
          : 'Импортёр Unity строит мосты только у поселений: эти переносят из 3D-модели вручную'
        : 'В world.json этого нет: модель добавляют в движок отдельно',
  },
  tunnels: {
    name: 'Тоннели дорог',
    count: ({roads}, doc) => tunnelsOf(roads).filter((span) => hasTunnelRoute(span, doc)).length,
    goes: ({engine, glb}) => [engine && 'world.json, пещеры', glb && '3D-модель, узел passage'],
    lacks: ({target}) =>
      target === 'unity'
        ? 'Импортёр Unity не прорезает террейн: вход в тоннель делают вручную'
        : 'Отверстие в террейне делают в движке',
  },
  lostTunnels: {
    name: 'Тоннели без маршрута в пещерах',
    count: ({roads}, doc) => tunnelsOf(roads).filter((span) => !hasTunnelRoute(span, doc)).length,
    goes: () => [],
    lacks: () => 'Маршрут удалён или сдвинут, хода в файлах нет. Дорога над тоннелем не рисуется',
  },
  roadLooks: {
    name: 'Покрытие, полосы и обочины дорог',
    count: ({roads}) =>
      roads.filter(({surface, lanes, shoulder, isMarked}) =>
        [surface, lanes > 1, shoulder, isMarked].some(Boolean),
      ).length,
    goes: () => [],
    lacks: () =>
      'В world.json у дороги есть только ширина: для остального нужны новые поля формата',
  },
  clearings: {
    name: 'Поляны и места без посадки в рощах',
    count: ({vegZones: groves}) => grovesWithClearings(groves).length - groves.length,
    goes: ({engine}) => [engine && 'world.json и vegetation_mask.png, отдельными записями'],
    lacks: ({engine}) => (engine ? '' : 'Нужны файлы для движка'),
  },
  plants: {
    name: 'Растения, убранные и посаженные вручную',
    count: ({vegZones: groves}) =>
      noNumbers(groves, (zone) => {
        const {removed = [], added = []} = groveOf(zone)?.edits || {};
        return removed.length + added.length;
      }),
    goes: () => [],
    lacks: () => 'Роща передаёт только густоту и породы: для отдельных растений нужен новый формат',
  },
  groveRules: {
    name: 'Рощи с правилами посадки',
    count: ({vegZones: groves}) =>
      groves.filter((zone) => {
        const rules = groveOf(zone)?.rules || {};
        return GROVE_RULES_LOST.some((key) => rules[key] !== undefined);
      }).length,
    goes: () => [],
    lacks: () => 'Отступ, высоты, склон и группы движок не получает: роща будет ровной густоты',
  },
  names: {
    name: 'Имена на других языках, таблички и знаки',
    count: (lists) =>
      Object.values(lists)
        .flat()
        .filter(({naming, ownSign}) => naming || ownSign).length,
    goes: () => [],
    lacks: () => 'В файлы идёт только основное имя, остальное показывает редактор',
  },
  styleValues: {
    name: 'Форма деревьев и отделка построек из стиля',
    count: () =>
      ['trees.shape', 'buildings.skin'].filter((path) => {
        const value = getPath(STYLE, path);
        return value !== undefined && value !== 'auto';
      }).length,
    goes: () => [],
    lacks: () => 'Формат стиля для движка таких значений не знает',
  },
};

/** What a target gets of a kind. */
const REACH_NAMES = {game: 'Попадёт', model: 'Только в 3D-модель', none: 'Не попадёт'};
/**
 * @typedef {{id: string, name: string, count: number, reach: 'game'|'model'|'none', goes: string[], lack: string}} GameDataRow
 * @param {GameOptions} opt @param {{lists: object, doc: object}[]} packed every map of the archive
 * @returns {GameDataRow[]}
 */
function gameDataRows(opt, packed) {
  return Object.entries(GAME_DATA)
    .map(([id, {name, count, goes, lacks}]) => {
      const places = goes(opt).filter(Boolean);
      const isModelOnly = places.every((place) => place.startsWith('3D-модель'));
      return {
        ...{id, name, goes: places, lack: lacks(opt)},
        count: id === 'styleValues' ? count() : noNumbers(packed, ({lists, doc}) => count(lists, doc)), // prettier-ignore
        reach: places.length ? (isModelOnly ? 'model' : 'game') : 'none',
      };
    })
    .filter(({count}) => count > 0);
}

/** The notice beside the contents of the archive. */
function syncOmittedNotice() {
  const opt = exportOptionsNow();
  const rows = opt.engine || opt.glb ? gameDataRows(opt, packedMaps(opt)) : [];
  setHidden($('exOmitted'), !rows.length);
  if (!rows.length) return;
  const items = rows.map(({name, count, reach, goes, lack}) => {
    const item = makeElement('li', 'datarow');
    item.dataset.reach = reach;
    item.append(
      buildPart(
        'b',
        {},
        makeElement('span', '', name),
        `: ${count} · `,
        makeElement('span', '', REACH_NAMES[reach]),
      ),
      makeElement('small', '', [...goes, lack].filter(Boolean).map(tr).join('. ')),
    );
    return item;
  });
  const list = makeElement('ul', 'contents');
  list.append(...items);
  $('exOmitted').replaceChildren(
    makeElement('b', '', 'Что и куда попадёт'),
    list,
    makeElement('p', '', 'В файле проекта сохранится всё.'),
  );
}
