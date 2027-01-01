/* ================= «Названия и знаки»: the signs of the project ================= */

let chosenSign = '';

/** One step with other signs or other rules of signs. @returns {boolean} */
function commitSigns(changes, name) {
  if (!mayEdit()) return false;
  pushUndo({name});
  setAppearance(changes);
  saveActive();
  namesChanged();
  renderToolBody();
  renderResources();
  scheduleSave();
  return true;
}
function addSign(name, layers) {
  if (signsOf().length >= MAX_SIGNS) {
    showBlock(null, {reason: `Знаков не больше ${MAX_SIGNS}`});
    return '';
  }
  const sign = {id: newStructureId(), name: name.slice(0, 80), layers};
  if (!commitSigns({signs: [...signsOf(), sign]}, 'Новый знак')) return '';
  chosenSign = sign.id;
  return sign.id;
}
const changeSign = (id, changes, name = 'Изменить знак') =>
  commitSigns(
    {signs: signsOf().map((sign) => (sign.id === id ? {...sign, ...changes} : sign))},
    name,
  );

/** Objects and rules that use a sign. */
const signUsers = (id) => ({
  refs: activeRefs().filter(({record}) => record.ownSign === id),
  rules: signRules().filter(({sign}) => sign === id),
});
async function dropSign({id, name}) {
  const {refs, rules} = signUsers(id);
  const count = refs.length + rules.length;
  const text = `Знак «${name}» используется: ${count}. На его месте останется пометка «?», её можно связать с другим знаком.`;
  if (count && !(await askBox('Удалить знак?', text, 'Удалить'))) return;
  commitSigns({signs: signsOf().filter((sign) => sign.id !== id)}, 'Удалить знак');
}

/** Every sign that can be given to an object. @returns {[string, string][]} */
const signChoices = () => [
  ...signsOf().map(({id, name}) => [id, name || tr('Без названия')]),
  ...POI_TYPES.filter(({id}) => id !== 'label').map(({id, name}) => [PLACE_SIGN + id, tr(name)]),
];
const signName = (id) =>
  id.startsWith(PLACE_SIGN) ? placeSignName(id) : signById(id)?.name || tr('Знак потерян');
function signPicture(id, side = 32) {
  const canvas = buildPart('canvas', {className: 'signpicture', width: side, height: side});
  canvas.setAttribute('aria-hidden', 'true');
  signPreview(canvas, id);
  return canvas;
}

/* ---------- the list ---------- */

function signsPart() {
  const block = editBlock()?.reason;
  const file = buildPart('input', {type: 'file', accept: SIGN_FILE_TYPES.join(','), hidden: true});
  file.onchange = () => file.files[0] && signFromFile(file.files[0]);
  const starts = Object.entries(SIGN_STARTS).map(([id, {name}]) =>
    partButton(name, () => addSign(tr(name), layersOfStart(id)), {block}),
  );
  const model = partSelect(
    'Знак из модели',
    '',
    [['', tr('Из модели…')], ...signModels()],
    (choice) => {
      const picture = choice && signPictureOfModel(choice);
      const name = signModels().find(([id]) => id === choice)?.[1] || '';
      if (picture) addSign(name, [pictureLayer(picture)]);
    },
    {hasUserText: true},
  );
  model.disabled = !!block;
  const rows = signsOf().map(signRow);
  const sign = signById(chosenSign);
  return [
    partHint(
      'Новый знак составляется из фигур и картинок. Картинка уменьшается до 128 точек и хранится в проекте.',
    ),
    buildPart(
      'div',
      {className: 'props-actions'},
      ...starts,
      partButton('Из картинки…', () => file.click(), {block}),
      model,
      partButton('Из библиотеки', () => openLibrary('sign')),
      file,
    ),
    ...lostSigns().map(lostSignRow),
    ...(rows.length ? [buildPart('div', {className: 'looklist', role: 'list'}, ...rows)] : []),
    ...(sign ? [signCard(sign)] : []),
  ];
}
const pictureLayer = (picture) => ({shape: 'picture', picture, x: 0, y: 0, size: 1, turn: 0});
async function signFromFile(file) {
  const doc = active;
  const picture = await signPictureOfFile(file);
  if (picture && doc === active) addSign(file.name.replace(/\.\w+$/, ''), [pictureLayer(picture)]);
}
function signRow({id, name}) {
  const {refs, rules} = signUsers(id);
  const open = buildPart(
    'button',
    {className: 'looklistname', aria: {pressed: id === chosenSign}},
    namePart(name || tr('Без названия'), 'b'),
    buildPart('small', {textContent: `Объектов: ${refs.length}, правил: ${rules.length}`}),
  );
  open.onclick = () => {
    chosenSign = id === chosenSign ? '' : id;
    renderAppearance();
  };
  return buildPart('div', {className: 'looklistrow', role: 'listitem'}, signPicture(id), open);
}
/** Objects keep the id of a sign that is gone: another sign can take its place. */
function lostSignRow(id) {
  const {refs, rules} = signUsers(id);
  const select = partSelect(
    'Связать знак заново',
    '',
    [['', tr('Связать заново…')], ...signChoices()],
    (sign) => sign && relinkSign(id, sign),
    {hasUserText: true},
  );
  return buildPart(
    'div',
    {className: 'stack'},
    partHint(
      `Знака нет в проекте. Объектов с пометкой «?»: ${refs.length}, правил: ${rules.length}.`,
    ),
    select,
  );
}
function relinkSign(lost, sign) {
  const {refs, rules} = signUsers(lost);
  if (!mayEdit() || (refs.length && !mayChangeRefs(refs))) return;
  const next = signRules().map((rule) => (rules.includes(rule) ? {...rule, sign} : rule));
  pushUndo({name: 'Связать знак заново'});
  for (const {record} of refs) record.ownSign = sign;
  setAppearance({signRules: next});
  saveActive();
  namesChanged();
  renderToolBody();
  scheduleSave();
}

/* ---------- one sign ---------- */

function signCard(sign) {
  const {id, name, layers} = sign;
  const title = buildPart('input', {value: name, maxLength: 80, data: {noi18n: ''}});
  title.onchange = () => changeSign(id, {name: title.value.trim()}, 'Переименовать знак');
  const put = (next, label) => changeSign(id, {layers: next}, label);
  const shapes = [
    ['', 'Добавить слой…'],
    ...Object.entries(SIGN_SHAPES).map(([shape, one]) => [shape, one.name]),
    ...POI_TYPES.map((type) => [PLACE_SIGN + type.id, type.name]),
  ];
  const isFull = layers.length >= MAX_SIGN_LAYERS;
  const add = partSelect('Добавить слой', '', shapes, (shape) => {
    if (shape)
      put([...layers, {shape, colour: '#f0d9a0', x: 0, y: 0, size: 0.6, turn: 0}], 'Слой знака');
  });
  const file = buildPart('input', {type: 'file', accept: SIGN_FILE_TYPES.join(','), hidden: true});
  file.onchange = async () => {
    const picture = file.files[0] && (await signPictureOfFile(file.files[0]));
    if (picture && signById(id))
      changeSign(id, {layers: [...signById(id).layers, pictureLayer(picture)]});
  };
  add.disabled = isFull;
  return buildPart(
    'section',
    {className: 'stack signcard', aria: {label: 'Знак'}},
    buildPart('div', {className: 'signhead'}, signPicture(id, 96), genField('Название', title)),
    ...[...layers].map((layer, k) => signLayerRow(layer, k, layers, put)).reverse(),
    buildPart(
      'div',
      {className: 'props-actions'},
      add,
      partButton('Слой из картинки…', () => file.click(), {
        block: isFull ? `Слоёв не больше ${MAX_SIGN_LAYERS}` : '',
      }),
      file,
    ),
    buildPart(
      'div',
      {className: 'props-actions'},
      partButton('Дать выделенным', () => setOwnSign(selectedRefs(), id), {
        block: selectedRefs().length ? '' : 'Выделите объекты на карте, в 3D или в дереве',
      }),
      partButton('В библиотеку', () => putThing('sign', thingOfSign(sign))),
      partButton('Удалить знак', () => dropSign(sign), {className: 'btn small danger'}),
    ),
  );
}
function signLayerRow(layer, k, layers, put) {
  const change = (changes) => put(layers.map((one, j) => (j === k ? {...one, ...changes} : one)));
  const {shape, colour, line = '', x, y, size, turn} = layer;
  const name =
    shape === 'picture'
      ? 'Картинка'
      : SIGN_SHAPES[shape]?.name || POI_TYPES.find(({id}) => PLACE_SIGN + id === shape).name;
  const move = (by, icon, title) => {
    const button = buildPart('button', {
      ...{className: 'btn small icon', title, textContent: icon, aria: {label: title}},
      disabled: !layers[k + by],
    });
    button.onclick = () => {
      const next = [...layers];
      next.splice(k + by, 0, ...next.splice(k, 1));
      put(next);
    };
    return button;
  };
  const drop = buildPart('button', {
    ...{
      className: 'btn small icon',
      textContent: '×',
      title: 'Убрать слой',
      aria: {label: 'Убрать слой'},
    },
    disabled: layers.length === 1,
  });
  drop.onclick = () => put(layers.filter((_, j) => j !== k));
  const number = (key, title, value, [min, max, step]) => {
    const input = buildPart('input', {
      type: 'number',
      min,
      max,
      step,
      value,
      title,
      aria: {label: title},
    });
    input.onchange = () => change({[key]: clamp(Number(input.value) || 0, min, max)});
    return buildPart(
      'label',
      {className: 'signnumber'},
      buildPart('small', {textContent: title}),
      input,
    );
  };
  const colourInput = (key, title, value) => {
    const input = buildPart('input', {
      type: 'color',
      value: value || '#808080',
      title,
      aria: {label: title},
    });
    input.onchange = () => change({[key]: input.value});
    return input;
  };
  const colours =
    shape === 'picture'
      ? []
      : [
          colourInput('colour', 'Цвет', colour),
          ...(SIGN_SHAPES[shape]
            ? [
                partCheck('Контур', !!line, (isOn) => change({line: isOn ? '#1b282c' : undefined})),
                ...(line ? [colourInput('line', 'Цвет контура', line)] : []),
              ]
            : []),
        ];
  return buildPart(
    'div',
    {className: 'signlayer'},
    buildPart(
      'div',
      {className: 'signlayerhead'},
      buildPart('b', {textContent: name}),
      move(1, '↑', 'Слой выше'),
      move(-1, '↓', 'Слой ниже'),
      drop,
    ),
    buildPart('div', {className: 'signlayerrow'}, ...colours),
    buildPart(
      'div',
      {className: 'signlayerrow'},
      number('size', 'Размер', size, [0.05, 2, 0.05]),
      number('turn', 'Поворот', turn, [-180, 180, 5]),
      number('x', 'Вправо', x, [-1, 1, 0.05]),
      number('y', 'Вниз', y, [-1, 1, 0.05]),
    ),
  );
}

/* ---------- which object has which ---------- */

/** @param {Ref[]} refs @param {string} sign empty: as its type has it */
const setOwnSign = (refs, sign) =>
  changeRefs(refs, {
    ...{action: 'sign', label: 'Знак объекта', done: 'Знак изменён', isHarmless: true},
    apply(free) {
      for (const {record} of free) {
        if (sign) record.ownSign = sign;
        else delete record.ownSign;
      }
      namesChanged();
    },
  });

/** Signs by type, property, view and scale. */
function signRulesPart() {
  const rules = signRules();
  const put = (next, name = 'Знак по типу') => commitSigns({signRules: next}, name);
  const types = NAMED_LISTS.flatMap((list) => [
    [list, tr(OBJECT_KINDS[list].many)],
    ...(list === 'pois'
      ? POI_TYPES.filter(({id}) => id !== 'label').map(({id, name}) => [
          `pois:${id}`,
          `— ${tr(name)}`,
        ])
      : []),
  ]);
  const add = partButton(
    'Новое правило знака',
    () =>
      put([
        {id: newStructureId(), type: 'pois:city', sign: signChoices()[0][0], view: ''},
        ...rules,
      ]),
    {block: editBlock()?.reason || (rules.length >= MAX_SIGN_RULES ? 'Правил слишком много' : '')},
  );
  return [
    partHint(
      'Первое подходящее правило сверху даёт знак всем объектам типа. Знак, заданный самому объекту, сильнее.',
    ),
    add,
    ...rules.map((rule, k) => signRuleCard(rule, k, rules, {types, put})),
  ];
}
function signRuleCard(rule, k, rules, {types, put}) {
  const change = (changes) =>
    put(rules.map((one) => (one === rule ? withoutUnset({...one, ...changes}) : one)));
  const up = partButton('Выше', () => {
    const next = [...rules];
    next.splice(k - 1, 0, ...next.splice(k, 1));
    put(next, 'Порядок правил');
  });
  up.disabled = !k;
  const known = signChoices();
  if (rule.sign && !known.some(([id]) => id === rule.sign))
    known.unshift([rule.sign, tr('Знак потерян')]);
  return buildPart(
    'div',
    {className: 'stack signcard'},
    buildPart(
      'div',
      {className: 'signhead'},
      ...(rule.sign ? [signPicture(rule.sign, 40)] : []),
      partSelect('Каким объектам', rule.type, types, (type) => change({type}), {hasUserText: true}),
      partSelect('Знак', rule.sign, [['', tr('Без знака')], ...known], (sign) => change({sign}), {
        hasUserText: true,
      }),
    ),
    genField(
      'Где',
      partSelect(
        'Где',
        rule.view,
        [
          ['', 'На 2D-карте и в 3D'],
          ['map', 'Только на 2D-карте'],
          ['scene', 'Только в 3D'],
        ],
        (viewId) => change({view: viewId}),
      ),
    ),
    rangeRow('zoom', RULE_RANGES.zoom, rule, (_, zoom) => change({zoom})),
    propCondition(rule, (_, prop) => change({prop})),
    buildPart(
      'div',
      {className: 'props-actions'},
      up,
      partButton('Убрать правило', () => put(rules.filter((one) => one !== rule)), {
        className: 'btn small danger',
      }),
    ),
  );
}

/* ---------- in the library ---------- */

/** A sign with its pictures: in the library it has to stand on its own. */
const thingOfSign = ({id, name, layers}) => ({
  ...{id, name},
  payload: {
    layers,
    pictures: Object.fromEntries(
      picturesIn(layers)
        .filter((hash) => signPictures.has(hash))
        .map((hash) => [hash, signPictures.get(hash)]),
    ),
  },
});
/** @returns {?{layers: SignLayer[], pictures: Record<string, string>}} */
function readSignPayload(raw) {
  const layers = readSignLayers(raw?.layers);
  const pictures = readSignPictures(raw?.pictures ?? {});
  if (!layers.length || !pictures) return null;
  return picturesIn(layers).every((hash) => pictures[hash]) ? {layers, pictures} : null;
}
function useSign(item) {
  if (!mayEdit()) return;
  readSignPictures(item.payload.pictures);
  const link = resourceLinks().find(
    ({id, lib, version}) =>
      lib === item.key && version === versionOfResource(item.key) && signById(id.slice(5)),
  );
  const id = link ? link.id.slice(5) : addSign(item.name, structuredClone(item.payload.layers));
  if (!id) return;
  if (!link) noteResourceLink('sign', id, item);
  chosenSign = id;
  openLookParts.add('signs');
  openAppearance('names');
  const refs = selectedRefs();
  if (refs.length) setOwnSign(refs, id);
  else toast('Знак в проекте. Выделите объекты и нажмите «Дать выделенным»');
}
/** A newer version goes to the whole sign: everything that shows it follows. */
const signResourceUsers = (link, item) =>
  signsOf()
    .filter(({id}) => `sign:${id}` === link.id)
    .map(({id, name}) => ({
      ...{id, name},
      apply() {
        readSignPictures(item.payload.pictures);
        if (changeSign(id, {layers: structuredClone(item.payload.layers)}, 'Новая версия знака'))
          noteResourceLink('sign', id, item);
      },
    }));

/** The reference of signs: every sign that the open map shows, and what has it. */
function signReferencePart() {
  const counts = new Map();
  for (const {list, record} of activeRefs()) {
    const {id} = signOfRecord(list, record, layerView());
    if (!id) continue;
    if (!counts.has(id)) counts.set(id, new Map());
    const types = counts.get(id);
    const type = tr(recordType(list, record));
    types.set(type, (types.get(type) || 0) + 1);
  }
  if (!counts.size) return [partHint('На карте пока нет объектов со знаками.')];
  return [...counts].map(([id, types]) =>
    buildPart(
      'div',
      {className: 'looklistrow'},
      signPicture(id),
      buildPart(
        'span',
        {className: 'looklistname'},
        namePart(signName(id), 'b'),
        namePart([...types].map(([type, count]) => `${type}: ${count}`).join(', '), 'small'),
      ),
    ),
  );
}
