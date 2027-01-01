/* ================= Library of resources: what each type is, how it looks and where it goes ================= */
// A type is one row: how its content is checked, shown, taken out of the open project and put into it. Everything that is
// used gets copied into the project, so the project opens anywhere. A link (`appearance.resources`) only remembers which
// item and version the copy came from.

/**
 * @typedef {object} ProjectThing something of the open project that the library can keep
 * @property {string} id @property {string} name @property {any} payload
 *
 * @typedef {object} ResourceType
 * @property {string} name @property {string} many @property {string} icon
 * @property {(raw: any) => any} read a good payload or null
 * @property {(payload: any) => string[]} facts key values, for the card and for types without a picture
 * @property {(canvas: HTMLCanvasElement, payload: any) => void} [preview]
 * @property {() => ProjectThing[]} local
 * @property {(item: LibraryItem) => void} use
 * @property {(link: ResourceLink, item: LibraryItem) => {id: string, name: string, apply: () => void}[]} [users] what a
 * new version would change in the open map
 * @property {() => ProjectThing[]} [builtIn]
 * @property {{list: () => ProjectThing[], put: (thing: ProjectThing) => boolean, remove: (id: string) => boolean}} [own]
 * a storage that existed before the library
 * @typedef {{id: string, lib: string, version: number}} ResourceLink `id`: type and id in the project
 */

const factText = (name, value) => `${tr(name)}: ${value}`;
const MAX_NESTED = 60;

/** @type {Record<string, ResourceType>} */
const LIBRARY_TYPES = {
  style: {
    ...{name: 'Стиль', many: 'Стили и сочетания', icon: 'mapStyle'},
    read: readStyleDoc,
    facts: (payload) => [factText('Основа', styleName(STYLE_PRESETS[payload.base || payload.id]))],
    preview: (canvas, payload) => stylePreview(canvas, styleResolve(payload)),
    local: () => [thingOfStyle(committedStyle())],
    use(item) {
      openAppearance('style');
      pickStyle(styleResolve(item.payload));
    },
    builtIn: () => STYLE_ORDER.map((id) => thingOfStyle(styleResolve({id}))),
    own: {
      list: () => styleLib().map((style) => thingOfStyle(styleResolve(style))),
      put: ({id, name, payload}) =>
        styleLibPut({...styleResolve(payload), id, name: {ru: name, en: name}}),
      remove: (id) => styleLibSave(styleLib().filter((style) => style.id !== id)),
    },
  },
  palette: {
    ...{name: 'Палитра', many: 'Палитры', icon: 'labels'},
    read(raw) {
      const colours = Array.isArray(raw?.colours) ? raw.colours.filter(isColour) : [];
      return colours.length ? {colours: colours.slice(0, MAX_PALETTE)} : null;
    },
    facts: ({colours}) => [factText('Цветов', colours.length)],
    preview: previewPalette,
    local: () =>
      lookPalette.colours.length
        ? [{id: 'open', name: lookPalette.name, payload: {colours: [...lookPalette.colours]}}]
        : [
            {
              ...{id: 'style', name: tr('Цвета стиля')},
              payload: {colours: [...new Set(Object.values(STYLE.palette))].slice(0, MAX_PALETTE)},
            },
          ],
    use({name, payload}) {
      lookPalette = {name, colours: [...payload.colours]};
      openLookParts.add('palette');
      openAppearance('values');
    },
  },
  look: {
    ...{name: 'Вид названий и границ', many: 'Виды названий и границ', icon: 'labels'},
    read(raw) {
      const values = readLocalValues(raw?.values);
      return Object.keys(values).length ? {values} : null;
    },
    facts: ({values}) =>
      localFields()
        .filter(({path}) => path in values)
        .slice(0, 4)
        .map((field) => factText(lookFieldName(field), values[field.path])),
    preview: previewLook,
    local: () =>
      lookRules().map((rule) => ({
        ...{id: rule.id, name: rule.name},
        payload: {values: valuesOfRule(rule)},
      })),
    use: useLook,
    users: (link, item) =>
      lookRules()
        .filter(({preset}) => preset?.id === item.key)
        .map(({id, name, preset}) => ({
          ...{id, name},
          apply: () =>
            putRulePreset(id, {
              ...preset,
              ...{values: item.payload.values, version: versionOfResource(item.key)},
            }),
        })),
  },
  component: {
    ...{name: 'Объект', many: 'Компоненты объектов', icon: 'modelHouse'},
    read: readComponentPayload,
    facts: ({parts, nested}) => [
      factText('Частей', parts.length),
      ...(nested.length ? [factText('Вложенных', nested.length)] : []),
    ],
    preview: previewComponent,
    local: localComponents,
    use: useComponent,
    users: componentUsers,
  },
  brush: {
    ...{name: 'Набор кисти', many: 'Наборы кисти', icon: 'styleBrush'},
    read(raw) {
      const set = readBrushSet({...raw, id: 'probe', name: 'probe'});
      return set && {tool: set.tool, metres: set.metres, values: set.values};
    },
    facts: ({tool: id, metres, values}) => [
      tr(TOOLS.find((one) => one.id === id)?.name || id),
      factText('Размер', fmtLen(metres)),
      factText('Сила', `${Math.round(values.strength * 100)}%`),
    ],
    local: () =>
      HEIGHT_TOOLS.includes(tool) && tool !== 'peak'
        ? [{id: 'hand', name: tr('Кисть в руке'), payload: brushSetValues()}]
        : [],
    use: ({payload}) => useBrushSet(payload),
    own: {
      list: () => brushSets.map(({id, name, ...payload}) => ({id, name, payload})),
      put({id, name, payload}) {
        if (!brushSets.some((set) => set.id === id) && brushSets.length >= MAX_BRUSH_SETS)
          return false;
        const set = {id, name, ...payload};
        const isKnown = brushSets.some((one) => one.id === id);
        return putBrushSets(
          isKnown ? brushSets.map((one) => (one.id === id ? set : one)) : [...brushSets, set],
        );
      },
      remove: (id) => putBrushSets(brushSets.filter((set) => set.id !== id)),
    },
  },
  heights: {
    ...{name: 'Набор высот', many: 'Наборы высот', icon: 'relief'},
    read: (raw) => readNamed(readHeightSet, raw),
    facts: ({items}) => [
      factText('Высот', items.length),
      ...items.slice(0, 2).map(({name}) => tr(name || '')),
    ],
    local: () => heightSets().map(({id, name, ...payload}) => ({id, name, payload})),
    use(item) {
      if (!mayEditProject()) return;
      if (heightSets().length >= MAX_HEIGHT_SETS) {
        toast(`Наборов высот не больше ${MAX_HEIGHT_SETS}`);
        return;
      }
      const set = {id: newStructureId(), name: item.name, ...structuredClone(item.payload)};
      putHeightSets([...heightSets(), set]);
      noteResourceLink('heights', set.id, item, docs.world);
      useHeightSet(set.id);
    },
  },
  operations: {
    ...{name: 'Набор операций', many: 'Наборы операций', icon: 'terrainLayers'},
    read: (raw) => readNamed(readOpSet, raw),
    facts: ({ops}) => [
      factText('Операций', ops.length),
      ...ops.slice(0, 3).map(({op}) => tr(TERRAIN_OPS[op].name)),
    ],
    local: () => opSets().map(({id, name, ops}) => ({id, name, payload: {ops}})),
    use(item) {
      if (!mayEditProject() || !hasSetRoom()) return;
      const set = {id: newStructureId(), name: item.name, ...structuredClone(item.payload)};
      putOpSets([...opSets(), set]);
      noteResourceLink('operations', set.id, item, docs.world);
      openStructure('terrainPane');
      toast(`Набор «${item.name}» лежит в проекте: добавьте его к слою рельефа`);
    },
  },
  sign: {
    ...{name: 'Знак', many: 'Знаки', icon: 'poi'},
    read: readSignPayload,
    facts: ({layers}) => [factText('Слоёв', layers.length)],
    preview(canvas, {layers}) {
      const at = [canvas.width / 2, canvas.height / 2];
      paintSignLayers(canvas.getContext('2d'), layers, at, canvas.height * 0.42);
    },
    local: () => signsOf().map(thingOfSign),
    use: useSign,
    users: signResourceUsers,
  },
  grove: {
    ...{name: 'Настройки рощи', many: 'Настройки рощ', icon: 'veg'},
    read(raw) {
      const preset = {id: 'probe', name: 'probe', zone: raw?.zone, rules: raw?.rules};
      return isGrovePreset(preset)
        ? {zone: raw.zone, rules: readGroveRules(raw.rules) || {}}
        : null;
    },
    facts: ({zone}) => [
      factText('Деревьев на гектар', zone.perHa),
      factText('Трава', `${Math.round((zone.grass ?? 0) * 100)}%`),
    ],
    local: () =>
      active.grovePresets.map(({id, name, zone, rules}) => ({id, name, payload: {zone, rules}})),
    use: useGrovePreset,
    builtIn: () =>
      Object.entries(GROVE_PRESETS).map(([id, {name, zone, rules}]) => ({
        ...{id, name: tr(name), payload: {zone, rules}},
      })),
  },
  recipe: {
    ...{name: 'Рецепт генерации', many: 'Рецепты генерации', icon: 'generation'},
    read: (raw) => readNamed(readGenRecipe, raw),
    facts: ({ops}) => [
      factText('Этапов', ops.length),
      ...ops.slice(0, 3).map((op) => tr(opName(op))),
    ],
    local: () => generationOf().recipes.map(({id, name, ops}) => ({id, name, payload: {ops}})),
    use(item) {
      if (!mayEdit()) return;
      addRecipe(withOwnIds(item.payload, item.name));
      openGeneration();
    },
  },
};

const thingOfStyle = (style) => ({
  ...{id: style.id, name: styleName(style), payload: styleDocOf(style)},
});
/** Reads a content that the reader of its type knows only with an id and a name. */
function readNamed(read, raw) {
  if (!isPlainRecord(raw)) return null;
  const good = read({...raw, id: 'probe', name: 'probe'});
  if (!good) return null;
  const {id: _, name: __, ...payload} = good;
  return payload;
}

/* ---------- links between a copy in the project and its item ---------- */

const resourceLinks = (doc = active) => doc?.appearance?.resources || [];
/** @returns {?ResourceLink} */
function readResourceLink(raw) {
  if (!isPlainRecord(raw)) return null;
  const {id, lib, version} = raw;
  if (typeof id !== 'string' || typeof lib !== 'string' || !(version > 0)) return null;
  return {id, lib, version};
}
/** Part of the change that puts the copy in: it makes no step itself. */
function noteResourceLink(type, localId, item, doc = active) {
  const link = {
    id: keyOfResource(type, localId),
    ...{lib: item.key, version: versionOfResource(item.key)},
  };
  const others = resourceLinks(doc).filter(({id}) => id !== link.id);
  setAppearance({resources: [...others, link]}, doc);
  scheduleSave();
  noteResourceUse(item);
}
const noteResourceUse = (item) =>
  resources.isLoaded && !resources.error && putMark(item.key, {usedAt: Date.now()});

/* ---------- looks of names and borders ---------- */

/** Goes to the scope that is open in the inspector; a rule keeps the link, objects get the values. */
function useLook(item) {
  const {values} = item.payload;
  if (lookScope.kind === 'world' || lookScope.kind === 'selection') {
    openAppearance('values');
    if (setLookValues(values)) toast(`${tr('Вид применён')}: ${item.name}`);
    return;
  }
  const rule = ruleOfScope(lookScope) || addLookRule(lookScope);
  if (!rule) return;
  const {key, name} = item;
  putRulePreset(rule.id, {id: key, name, version: versionOfResource(key), values});
  chosenRule = rule.id;
  openAppearance('rules');
}
const putRulePreset = (id, preset) => changeLookRule(id, {preset}, 'Вид из библиотеки');

/* ---------- objects ---------- */

/** The parts of a series with every series inside it. @returns {{parts: ObjectPart[], nested: object[]}} */
function componentPayload(parts, doc = active) {
  const nested = new Map();
  const take = (list, depth) =>
    list.map((part) => {
      if (!part.component) return {...part};
      const key = `${part.component} ${part.version}`;
      if (!nested.has(key) && depth <= MAX_NESTING) {
        const one = {id: newStructureId(), name: componentById(part.component, doc)?.name || ''};
        nested.set(key, one);
        one.parts = take(componentParts(part.component, part.version, doc), depth + 1);
      }
      return {...part, component: nested.get(key)?.id, version: 1};
    });
  return structuredClone({parts: take(parts, 0), nested: [...nested.values()]});
}
function readComponentPayload(raw) {
  if (!isPlainRecord(raw) || !areObjectParts(raw.parts)) return null;
  const nested = Array.isArray(raw.nested) ? raw.nested : [];
  if (nested.length > MAX_NESTED) return null;
  const isGood = ({id, name, parts} = {}) =>
    isStructureId(id) && isStructureWord(name || '-') && areObjectParts(parts);
  if (!nested.every((one) => isPlainRecord(one) && isGood(one))) return null;
  const byId = new Map(nested.map((one) => [one.id, one]));
  const depthOf = (parts, depth) =>
    depth > MAX_NESTING ||
    parts.some(
      ({component}) =>
        component && (!byId.has(component) || depthOf(byId.get(component).parts, depth + 1)),
    );
  if (depthOf(raw.parts, 0)) return null; // a missing series, or a series inside itself
  return {parts: raw.parts, nested: nested.map(({id, name, parts}) => ({id, name, parts}))};
}
/** Plain models of a payload, as `flatParts` gives them. */
const flatPayload = ({parts, nested}) =>
  flatParts(parts, {}, {components: nested.map((one) => ({...one, version: 1, past: []}))});

/** Series of the map, and the chosen object that is not one yet. */
function localComponents() {
  const series = active.components.map(({id, name, parts}) => ({
    ...{id, name, payload: componentPayload(parts)},
  }));
  const [ref] = selectedRefs().filter(({list, record}) => list === 'placed' && !record.component);
  if (!ref) return series;
  const payload = componentPayload(partsWithOwn(ref.record));
  return [{id: ref.record.id, name: ref.record.name, payload}, ...series];
}
/** Puts the series of an item into the map, those inside it first. Inside a step. @returns {ObjectComponent} */
function installComponent({name, payload}, wantedId = '') {
  const ids = new Map(payload.nested.map(({id}) => [id, newStructureId()]));
  const withIds = (parts) =>
    structuredClone(parts).map((part) =>
      part.component ? {...part, component: ids.get(part.component), version: 1} : part,
    );
  const names = active.components.map((one) => one.name);
  for (const one of payload.nested)
    active.components.push({
      id: ids.get(one.id),
      name: freeStructureWord(one.name || name, names),
      ...{version: 1, parts: withIds(one.parts), past: []},
    });
  const component = {
    id: wantedId || newStructureId(),
    name: freeStructureWord(name, names),
    ...{version: 1, parts: withIds(payload.parts), past: []},
  };
  active.components.push(component);
  return component;
}
function useComponent(item) {
  if (!mayEdit()) return;
  const known = resourceLinks().find(
    ({id, lib, version}) =>
      lib === item.key &&
      version === versionOfResource(item.key) &&
      componentById(id.replace('component:', '')),
  );
  let id = known?.id.replace('component:', '');
  if (!id) {
    if (active.components.length + 1 + item.payload.nested.length > MAX_COMPONENTS) {
      showBlock(null, {reason: ID_LISTS.components.over});
      return;
    }
    pushUndo({name: 'Взять объект из библиотеки'});
    ({id} = installComponent(item));
    noteResourceLink('component', id, item);
    placedChanged();
  } else noteResourceUse(item);
  brush.placeSeries = id;
  armTool('poi');
  choosePlaceKind('model');
  toast(`${tr('Щёлкните по карте, чтобы поставить')}: ${item.name}`);
}
function componentUsers(link, item) {
  const id = link.id.replace('component:', '');
  return instancesOf(id).map((record) => ({
    ...{id: record.id, name: record.name},
    record,
    apply: null, // all of them go over in one step: see `updateComponent`
    item,
  }));
}
/** A new version of a series out of the library; only the chosen instances take it. */
function updateComponent(link, item, chosen) {
  const component = componentById(link.id.replace('component:', ''));
  const records = chosen.map(({record}) => record);
  if (!component || !mayEdit() || (records.length && !mayChangeRefs(placedRefs(records)))) return;
  if (component.past.length >= MAX_PAST_VERSIONS) {
    showBlock(null, {reason: 'У серии слишком много старых версий'});
    return;
  }
  pushUndo({name: 'Новая версия из библиотеки'});
  const fresh = installComponent(item); // its inner series come along; the outer one is joined to the old one
  active.components = active.components.filter((one) => one !== fresh);
  putNewVersion({component: component.id}, fresh.parts, records);
  noteResourceLink('component', component.id, item);
  placedChanged();
}

/* ---------- objects whose series is not in the map ---------- */

const lostComponentIds = () => [
  ...new Set(
    active.placed
      .filter(({component}) => component && !componentById(component))
      .map(({component}) => component),
  ),
];
/** Gives objects without their series another one; nothing else about them changes. */
function relinkLost(lostId, item) {
  const refs = placedRefs(instancesOf(lostId));
  if (!mayEdit() || !mayChangeRefs(refs)) return;
  pushUndo({name: 'Связать объект заново'});
  const series = item.type
    ? installComponent(item, lostId)
    : componentById(item.id); /* a series that the map has */
  for (const {record} of refs)
    Object.assign(record, {component: series.id, version: series.version});
  if (item.type) noteResourceLink('component', series.id, item);
  placedChanged();
}

/* ---------- groves ---------- */

function useGrovePreset(item) {
  if (!mayEdit()) return;
  const zone = selectedRefs().find(({list}) => list === 'vegZones')?.record;
  let {id} = item;
  if (!item.isBuiltIn) {
    if (active.grovePresets.length >= ID_LISTS.grovePresets.most) {
      showBlock(null, {reason: ID_LISTS.grovePresets.over});
      return;
    }
    pushUndo({name: 'Взять настройки рощи'});
    id = newStructureId();
    const names = active.grovePresets.map(({name}) => name);
    const name = freeStructureWord(item.name, names);
    active.grovePresets.push({id, name, ...structuredClone(item.payload)});
    noteResourceLink('grove', id, item);
    groveChanged();
  }
  if (zone) usePreset(zone, id);
  else toast('Выделите рощу: настройки появились в её списке готовых');
}

/* ---------- previews ---------- */

function previewPalette(canvas, {colours}) {
  const context = canvas.getContext('2d');
  const width = canvas.width / colours.length;
  colours.forEach((colour, k) => {
    context.fillStyle = colour;
    context.fillRect(Math.floor(k * width), 0, Math.ceil(width) + 1, canvas.height);
  });
}
function previewLook(canvas, {values}) {
  const context = canvas.getContext('2d');
  const of = (path) => values[path] ?? getPath(STYLE, path);
  context.fillStyle = values['ground.tint'] || STYLE.palette.meadow;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = of('buildings.roofs');
  context.lineWidth = 2 * of('borders.width');
  context.setLineDash(BORDER_DASHES[of('borders.line')] || []);
  context.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  context.setLineDash([]);
  context.font = labelFont(of('labels.font'), 20 * of('labels.size'));
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = 3 * of('labels.haloWidth');
  context.strokeStyle = of('labels.halo') || NAME_KINDS.place.halo;
  const [x, y] = [canvas.width / 2, canvas.height / 2];
  if (context.lineWidth > 0.1) context.strokeText('Аа', x, y);
  context.fillStyle = of('labels.colour') || NAME_KINDS.place.colour;
  context.fillText('Аа', x, y);
}
/** The object from a corner: its bodies as prisms, the far ones first. */
function previewComponent(canvas, payload) {
  const context = canvas.getContext('2d');
  const {bodies} = makeShape(flatPayload(payload), '');
  const seen = ([x, z], y) => [(x - z) * 0.7, (x + z) * 0.35 - y * 0.85];
  const all = bodies.flatMap(({ring, low, high, roof}) =>
    ring.flatMap((point) => [seen(point, low), seen(point, high + (roof?.rise || 0))]),
  );
  const [xs, ys] = [0, 1].map((axis) => all.map((point) => point[axis]));
  const [left, top] = [arrayMin(xs), arrayMin(ys)];
  const [width, height] = [arrayMax(xs) - left || 1, arrayMax(ys) - top || 1];
  const scale = Math.min((canvas.width - 12) / width, (canvas.height - 12) / height);
  context.translate(
    (canvas.width - width * scale) / 2 - left * scale,
    (canvas.height - height * scale) / 2 - top * scale,
  );
  const fill = (points, colour, light) => {
    context.beginPath();
    for (const point of points) context.lineTo(...point.map((v) => v * scale));
    context.closePath();
    context.fillStyle = hexOf(hex(colour).map((v) => v * light));
    context.fill();
  };
  const near = ({ring}) => arrayMax(ring.map(([x, z]) => x + z));
  for (const body of [...bodies].sort((a, b) => near(a) - near(b) || a.low - b.low)) {
    const {ring, low, high} = body;
    const colour = colourOfBody(body);
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length];
      const sides = [seen(a, low), seen(b, low), seen(b, high), seen(a, high)];
      fill(sides, colour, b[0] + b[1] > a[0] + a[1] ? 0.75 : 0.55);
    });
    fill(
      ring.map((point) => seen(point, high)),
      colour,
      body.roof ? 0.85 : 1,
    );
  }
}
