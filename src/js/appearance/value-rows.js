/* ================= Appearance: the values of a scope, one row for each ================= */
// Every row says where its value comes from and can give it back. The same rows serve the style of the world, a part of the
// map and the chosen objects: only the place where a value is written differs.

/** @typedef {{kind: 'world'|'map'|'area'|'biome'|'mask'|'type'|'selection', id?: string, biome?: number}} LookScope */

const LOOK_SCOPES = {
  world: 'Весь мир',
  map: 'Эта карта',
  area: 'Область',
  biome: 'Биом',
  mask: 'Маска',
  type: 'Тип объектов',
  selection: 'Выделенное',
};
/** @type {LookScope} */
let lookScope = {kind: 'world'};
let lookCategory = 'soil';
let isLookWide = false;
/** Categories whose value the 2D map can have of its own. */
const FLAT_CATEGORIES = new Set([
  ...['terrain', 'soil', 'water', 'shore', 'objects', 'roads', 'labels', 'signs'],
]);
const SCOPES_WITHOUT_GROUND = ['type', 'selection'];

/* ---------- what can be changed here ---------- */

/** @returns {{category: string, path: string, type: string, name: string, options: any, usual?: any}[]} */
function fieldsOfScope(scope = lookScope) {
  if (scope.kind === 'world')
    return STYLE_FIELDS.map(([, path, type, name, options]) => ({
      ...{path, type, name, options},
      category: categoryOfPath(path).id,
    }));
  const hasGround = !SCOPES_WITHOUT_GROUND.includes(scope.kind);
  return localFields().filter(({category}) => hasGround || category !== 'soil');
}
const fieldsOnShow = () => fieldsOfScope().filter(({category}) => category === lookCategory);
const lookFieldName = ({name}) =>
  name.startsWith('biome:')
    ? tr(BIOMES[STYLE_BIOMES.indexOf(name.slice(6)) + 1]?.name || name)
    : name;

/** @returns {string} why the values of the scope cannot be changed; empty when they can */
function lookScopeBlock() {
  if (lookScope.kind === 'world') return worldStyleBlock()?.reason || '';
  const block = editBlock();
  if (block) return block.reason;
  if (lookScope.kind === 'selection' && !selectedRefs().length)
    return 'Выделите объекты на карте, в 3D или в дереве';
  return isScopeChosen(lookScope) ? '' : 'Выберите, к чему относится оформление';
}
const isScopeChosen = ({kind, id, biome}) =>
  kind === 'biome' ? !!biome : ['area', 'mask', 'type'].includes(kind) ? !!id : true;

/** The value that the scope has now; null when the chosen objects differ. */
function shownLookValue(path) {
  if (lookScope.kind === 'world') return getPath(committedStyle(), path);
  const usual = () =>
    GROUND_RULE_FIELDS.find((field) => field[1] === path)?.at(-1) ??
    getPath(committedStyle(), path);
  if (lookScope.kind === 'selection') {
    const values = selectedRefs().map((ref) => lookValue(ref, path));
    return values.every((value) => sameValue(value, values[0])) ? (values[0] ?? usual()) : null;
  }
  const rule = ruleOfScope(lookScope);
  return (rule && valuesOfRule(rule)[path]) ?? usual();
}
/** @returns {{isOwn: boolean, text: string, isUser?: boolean}} who gives the value */
function sourceOfLook(path) {
  if (lookScope.kind === 'world') {
    const {kind, text, isUser} = originOfValue(path);
    return {isOwn: kind !== 'style', text, isUser};
  }
  const style = {isOwn: false, text: 'Стиль мира'};
  if (lookScope.kind === 'selection') {
    const givers = selectedRefs().map(({list, record}) => localLook(list, record).from[path]);
    if (givers.includes('own')) return {isOwn: true, text: 'Своё значение'};
    const rule = givers.find(Boolean);
    return rule ? {isOwn: false, text: rule.name, isUser: true} : style;
  }
  const rule = ruleOfScope(lookScope);
  if (rule && path in rule.values) return {isOwn: true, text: 'Это правило'};
  if (rule?.preset && path in rule.preset.values)
    return {isOwn: false, text: rule.preset.name, isUser: true};
  return GROUND_RULE_PATHS.includes(path) ? {isOwn: false, text: 'Не задано'} : style;
}

/* ---------- changing ---------- */

/** @returns {boolean} */
function setLookValues(values) {
  const block = lookScopeBlock();
  if (block) {
    showBlock(null, lookScope.kind === 'world' ? worldStyleBlock() : {reason: block});
    return false;
  }
  for (const [path, value] of Object.entries(values))
    if (isColour(value) && fieldsOfScope().some((field) => field.path === path)) noteColour(value);
  if (lookScope.kind === 'world') return setStyleValues(values);
  if (lookScope.kind === 'selection') return !!setOwnLook(selectedRefs(), values).length;
  return setScopeValues(lookScope, values);
}
const setLookValue = (path, value) => setLookValues({[path]: value});
function inheritLook(paths) {
  if (lookScope.kind === 'world') return inheritStyleValues(paths);
  return setLookValues(Object.fromEntries(paths.map((path) => [path, undefined])));
}

/* ---------- controls ---------- */

/**
 * @param {object} field of `fieldsOfScope` @param {any} value null when it is mixed
 * @param {{change: (value: any) => void, preview?: (value: any) => void}} act
 */
function lookControl({path, type, options}, value, {change, preview}) {
  if (type === 'select') {
    const list = (typeof options === 'function' ? options() : options).map(([id, name]) => [
      String(id),
      name,
    ]);
    if (value !== null && !list.some(([id]) => id === String(value)))
      list.unshift([String(value), `Нет на этой странице: ${value}`]);
    if (value === null) list.unshift(['', 'Разные']);
    const isNumber = typeof value === 'number';
    return partSelect('', value === null ? '' : String(value), list, (next) =>
      change(isNumber ? +next : next),
    );
  }
  if (type === 'range') return lookRange(options, value, {change, preview});
  const colour = buildPart('input', {type: 'color', value: value || '#808080'});
  colour.onfocus = () => (colourTarget.path = path);
  colour.oninput = () => preview?.(colour.value);
  colour.onchange = () => change(colour.value);
  const text = buildPart('input', {
    ...{type: 'text', className: 'lookhex', value: value || '', maxLength: 7},
    ...{
      placeholder: value === null ? 'разные' : path.startsWith('labels.') ? 'авто' : 'нет',
      aria: {label: 'Код цвета'},
    },
  });
  text.spellcheck = false;
  text.onfocus = () => (colourTarget.path = path);
  text.onchange = () => {
    const typed = text.value.trim().replace(/^#?/, '#').toLowerCase();
    if (isColour(typed)) change(typed);
    else if (typed === '#' && type === 'colourOrNone') change('');
    else renderAppearance();
  };
  return buildPart('div', {className: 'lookcolour'}, colour, text);
}
function lookRange([min, max, step], value, {change, preview}) {
  const slider = partSlider({min, max, step, value: value ?? (min + max) / 2});
  const number = buildPart('input', {
    ...{type: 'number', min, max, step, value: value ?? '', aria: {label: 'Число'}},
  });
  slider.addEventListener('input', () => {
    number.value = slider.value;
    preview?.(+slider.value);
  });
  slider.onchange = () => change(+slider.value);
  number.onchange = () => {
    if (number.value === '' || !Number.isFinite(+number.value)) renderAppearance();
    else change(clamp(+number.value, min, max));
  };
  return buildPart('div', {className: 'looknumber'}, slider, number);
}

/** A property with its source and the way back. */
function lookRow(field) {
  const {path} = field;
  const {isOwn, text, isUser} = sourceOfLook(path);
  const preview =
    lookScope.kind === 'world' ? (value) => tryStyleValues({[path]: value}) : undefined;
  const control = lookControl(field, shownLookValue(path), {
    change: (value) => {
      if (!setLookValue(path, value)) endTryOut();
    },
    preview,
  });
  const input = control.matches('select') ? control : control.querySelector('input');
  input.setAttribute('aria-label', tr(lookFieldName(field)));
  const source = isUser ? namePart(text) : buildPart('span', {textContent: text});
  const notes = [source];
  if (ENGINE_ONLY_PATHS.has(path)) notes.push(buildPart('span', {textContent: 'Только в игре'}));
  else if (FLAT_ONLY_PATHS.has(path))
    notes.push(buildPart('span', {textContent: 'Только на 2D-карте'}));
  const row = buildPart(
    'div',
    {className: `lookrow${isOwn ? ' own' : ''}`, data: {path}},
    buildPart('span', {className: 'lookname', textContent: lookFieldName(field)}),
    control,
    buildPart('small', {className: 'looksource'}, ...notes),
  );
  if (isOwn && !lookScopeBlock())
    row.append(
      partButton('Вернуть наследование', () => inheritLook([path]), {className: 'btn small ghost'}),
    );
  return row;
}
function endTryOut() {
  if (!pickedStyle) endStyleTrial();
  renderAppearance();
}

/* ---------- the scope ---------- */

/** Everything that the second list offers for a kind of scope. @returns {[string, string, string?][]} */
function scopeTargets(kind) {
  if (kind === 'area') return zones.map((zone, k) => [giveUid(zone), recordName('zones', zone, k)]);
  if (kind === 'biome') return BIOMES.slice(1).map(({name}, k) => [String(k + 1), tr(name)]);
  if (kind === 'mask') return active.terrainMasks.map(({id, name}) => [id, name]);
  if (kind !== 'type') return [];
  const lists = ['towns', 'pois', 'placed', 'zones', 'rivers', 'lakes', 'plots'];
  return lists.flatMap((list) => {
    const types = [...new Set(objectLists()[list].map(({type}) => type))].filter(Boolean);
    return [
      [list, tr(OBJECT_KINDS[list].many)],
      ...types.map((type) => [`${list}:${type}`, `— ${tr(recordType(list, {type}))}`]),
    ];
  });
}
function chooseLookScope(kind) {
  const [first] = scopeTargets(kind);
  lookScope = {kind};
  if (kind === 'biome') lookScope.biome = 1;
  else if (first) lookScope.id = first[0];
  const has = (id) => fieldsOfScope().some(({category}) => category === id);
  if (!has(lookCategory)) lookCategory = kind === 'selection' ? 'labels' : lookCategory;
  needsDraw = true;
  renderAppearance();
}
function scopePart() {
  const kinds = Object.entries(LOOK_SCOPES);
  const kind = partSelect('К чему относится', lookScope.kind, kinds, chooseLookScope);
  const parts = [genField('К чему относится', kind)];
  const targets = scopeTargets(lookScope.kind);
  if (targets.length) {
    const value = lookScope.kind === 'biome' ? String(lookScope.biome) : lookScope.id;
    const target = partSelect(
      LOOK_SCOPES[lookScope.kind],
      value,
      targets,
      (id) => {
        lookScope =
          lookScope.kind === 'biome' ? {kind: 'biome', biome: +id} : {kind: lookScope.kind, id};
        needsDraw = true;
        renderAppearance();
      },
      {hasUserText: true},
    );
    parts.push(genField(LOOK_SCOPES[lookScope.kind], target));
  }
  if (lookScope.kind === 'area' && !zones.length)
    parts.push(partHint('На карте нет областей. Обведите область: «Местность → Область».'));
  if (lookScope.kind === 'mask')
    parts.push(
      partButton(targets.length ? 'Рисовать по маске' : 'Новая маска и кисть', paintWithStyle),
    );
  if (lookScope.kind === 'selection') parts.push(chosenObjects());
  const block = lookScopeBlock();
  if (block) parts.push(partHint(block));
  if (block && lookScope.kind === 'world' && isRegion())
    parts.push(partButton('Открыть мир', FIX_TO_WORLD.fix));
  return buildPart('div', {className: 'lookscope', data: {scope: lookScope.kind}}, ...parts);
}
function chosenObjects() {
  const refs = selectedRefs();
  if (refs.length !== 1)
    return buildPart('p', {className: 'hint', textContent: `Выделено объектов: ${refs.length}`});
  const [{list, record}] = refs;
  return buildPart('p', {className: 'hint'}, namePart(recordName(list, record), 'b'));
}

/** The outline of the scope on the 2D map while the inspector shows its values. */
function drawLookScope() {
  if (!isPanelShown('appearance') || lookTab !== 'values') return;
  const {kind, id, biome} = lookScope;
  ctx.save();
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 6]);
  ctx.strokeStyle = MAPCOL.sel;
  if (kind === 'area') {
    const area = zones.find(({uid}) => uid === id);
    if (area) {
      tracePoints(area.pts, true);
      ctx.stroke();
    }
  } else if (kind === 'biome') drawScopeCells(`biome ${biome}`, (i) => resolvedBiome(i) === biome);
  else if (kind === 'mask' && terrainMaskById(id) && !isMaskInLook(id))
    drawScopeCells(`mask ${id} ${masksMade.version}`, (i) => {
      return maskValueAt(terrainMaskById(id), i % N, Math.floor(i / N)) > 127;
    });
  else if (kind === 'type') {
    ctx.setLineDash([]);
    for (const list of OBJECT_LISTS)
      for (const record of objectLists()[list]) {
        if (!isOfType(id, list, record)) continue;
        const [x, y] = toScreen(...placeOfRecord(list, record));
        ctx.beginPath();
        ctx.arc(x, y, 14, 0, Math.PI * 2);
        ctx.stroke();
      }
  }
  ctx.restore();
}
const SCOPE_SIDE = 512;
let scopePicture = {key: '', canvas: null};
function drawScopeCells(name, isIn) {
  const key = [active.id, N, editVer, name].join();
  if (scopePicture.key !== key && !stroke) {
    const side = Math.min(SCOPE_SIDE, N);
    const canvas = buildPart('canvas', {width: side, height: side});
    const image = new ImageData(side, side);
    const colour = hex(MAPCOL.sel);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        // a hatching: the colours of the ground stay readable under it
        if ((x + y) % 6 > 1) continue;
        const [cx, cy] = [x, y].map((v) => Math.floor(((v + 0.5) * N) / side));
        if (isIn(cy * N + cx)) image.data.set([...colour, 150], (y * side + x) * 4);
      }
    canvas.getContext('2d').putImageData(image, 0, 0);
    scopePicture = {key, canvas};
  }
  if (scopePicture.canvas)
    ctx.drawImage(scopePicture.canvas, cam.x, cam.y, N * cam.zoom, N * cam.zoom);
}

/* ---------- the tab ---------- */

function categoryNav() {
  const nav = buildPart('div', {
    ...{className: 'looknav', role: 'group', aria: {label: 'Части оформления'}},
  });
  const known = new Set(fieldsOfScope().map(({category}) => category));
  for (const {id, name, icon} of STYLE_CATEGORIES) {
    const button = buildPart('button', {
      className: `looktile${known.has(id) ? '' : ' far'}`,
      title: name,
      aria: {pressed: id === lookCategory, label: name},
    });
    button.innerHTML = `<span class="cmdicon">${ribbonIcon(icon)}</span>`;
    button.append(buildPart('span', {textContent: name}));
    button.onclick = () => {
      lookCategory = id;
      colourTarget.path = '';
      renderAppearance();
    };
    nav.append(button);
  }
  return nav;
}

/** The rows of a category, or why it has none for this scope. */
function categoryRows(id) {
  const category = styleCategory(id);
  const fields = fieldsOfScope().filter((field) => field.category === id);
  if (!fields.length) {
    const isGround = id === 'soil' && SCOPES_WITHOUT_GROUND.includes(lookScope.kind);
    const why = isGround
      ? 'У объекта нет почвы. Выберите область, биом или маску'
      : category.why || ONE_FOR_ALL;
    return [
      partHint(why),
      partButton('Весь мир', () => {
        lookCategory = id;
        chooseLookScope('world');
      }),
    ];
  }
  const rows = fields.map(lookRow);
  const own = fields.filter(({path}) => sourceOfLook(path).isOwn).map(({path}) => path);
  if (own.length > 1 && !lookScopeBlock())
    rows.push(
      partButton('Вернуть наследование всей части', () => inheritLook(own), {
        className: 'btn small ghost',
      }),
    );
  if (lookScope.kind === 'world') rows.push(...worldCategoryTools(category));
  return rows;
}
/** Pin, another style as the source, and the link of the 2D map. */
function worldCategoryTools({id, paths}) {
  const block = worldStyleBlock()?.reason;
  const styles = styleChoices().map((style) => [style.id, styleName(style)]);
  const from = partSelect(
    'Взять из стиля',
    '',
    [['', tr('Выберите стиль')], ...styles],
    (styleId) => {
      const style = styleChoices().find((one) => one.id === styleId);
      if (style)
        setLookValues(Object.fromEntries(paths.map((path) => [path, getPath(style, path)])));
    },
    {hasUserText: true},
  );
  const pin = partCheck('Закрепить: смена стиля не тронет', isPinned(id), (isOn) =>
    pinCategory(id, isOn),
  );
  const tools = [genField('Взять эту часть из стиля', from), pin];
  if (FLAT_CATEGORIES.has(id)) {
    tools.push(
      partCheck('2D-карта берёт эту часть из 3D', isFlatLinked(id), (isOn) =>
        setFlatLinked(id, isOn),
      ),
    );
    if (!isFlatLinked(id)) tools.push(...flatRows(id));
  }
  if (block) for (const control of tools) markBlocked(control, block);
  return tools;
}
function markBlocked(box, reason) {
  for (const input of box.querySelectorAll('input, select')) {
    input.disabled = true;
    input.title = reason;
  }
}
/** Values of the 2D map alone. */
function flatRows(id) {
  const values = worldLook().flat?.[id] || {};
  const fields = fieldsOfScope().filter(
    ({category, path}) => category === id && !ENGINE_ONLY_PATHS.has(path),
  );
  return [
    buildPart('h3', {textContent: 'Только для 2D-карты'}),
    ...fields.map((field) => {
      const value = values[field.path] ?? getPath(committedStyle(), field.path);
      const control = lookControl(field, value, {
        change: (next) => setFlatValue(field.path, next),
      });
      return buildPart(
        'div',
        {className: 'lookrow'},
        buildPart('span', {className: 'lookname', textContent: lookFieldName(field)}),
        control,
      );
    }),
  ];
}

/** What the scene cannot show as the style wants it. */
function lookGaps() {
  const gaps = missingKinds(committedStyle()).map(({path, kind}) => {
    const field = STYLE_FIELDS.find((one) => one[1] === path);
    return partHint(
      `${tr(field[3])}: ${tr('вида')} «${kind}» ${tr('здесь нет, показан природный')}`,
    );
  });
  if (isSceneShown() && T3 && !hasRichLook3D())
    gaps.push(
      partHint(
        'Простой вид 3D: цвета и свет берутся из стиля, а формы растений, отделка стен и рисунок земли упрощены.',
      ),
    );
  return gaps;
}

/** The whole tab «Свойства». */
function valuesPart() {
  const wide = partButton(
    isLookWide ? 'Кратко' : 'Подробно',
    () => {
      isLookWide = !isLookWide;
      renderAppearance();
    },
    {title: isLookWide ? 'Одна часть оформления' : 'Все части и инструменты'},
  );
  const shown = isLookWide
    ? STYLE_CATEGORIES.map(({id, name}) => lookPart(`all-${id}`, name, () => categoryRows(id)))
    : [
        categoryNav(),
        buildPart('h3', {textContent: styleCategory(lookCategory).name}),
        buildPart('div', {className: 'stack lookrows'}, ...categoryRows(lookCategory)),
      ];
  return [
    scopePart(),
    ...lookGaps(),
    buildPart('div', {className: 'props-actions'}, wide),
    ...shown,
    lookPart('palette', 'Палитра и пипетка', palettePart),
    lookPart('copy', 'Копировать свойства', copyLookPart),
    lookPart('brush', 'Кисть стиля', brushPart),
  ];
}
