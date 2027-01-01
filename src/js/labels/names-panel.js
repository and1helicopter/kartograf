/* ================= «Названия и знаки»: rules of the project, and the name of one object ================= */

const areNameMarksShown = () => isAppearanceShown() && lookTab === 'names';
/** The panel tells how many names found no room; a move of the map changes that. */
let toldNames = '';
function followNameCounts() {
  const text = `${flatNames.left} ${flatNames.crossed}`;
  if (text === toldNames || !areNameMarksShown()) return;
  toldNames = text;
  const note = $('appearanceBody').querySelector('[data-namecounts]');
  if (note) note.textContent = tr(nameCountsText());
}
const nameCountsText = () =>
  `Сейчас на 2D-карте: не поместились — ${flatNames.left}, накладываются — ${flatNames.crossed}`;

function namesPart() {
  return [
    lookPart('placing', 'Размещение названий', placingPart),
    lookPart('sources', 'Что подписывать', sourcesPart),
    lookPart('languages', 'Языки названий', languagesPart),
    lookPart('signs', 'Знаки проекта', signsPart),
    lookPart('signrules', 'Знаки по типу объектов', signRulesPart),
    lookPart('dense', 'Когда знаки стоят тесно', densePart),
    partButton('Вид названий и знаков', () => {
      lookCategory = 'labels';
      openAppearance('values');
    }),
  ];
}
/** The rules belong to the whole project, like the style of the world. */
function heldByWorld(parts) {
  const block = worldStyleBlock()?.reason;
  if (!block) return parts;
  for (const part of parts) markBlocked(part, block);
  const open = isRegion() ? [partButton('Открыть мир', FIX_TO_WORLD.fix)] : [];
  return [partHint(block), ...open, ...parts];
}

function placingPart() {
  const {mode, gap, least, sides, order} = namingRules();
  const counts = partHint(nameCountsText());
  counts.dataset.namecounts = '';
  const gapInput = buildPart('input', {type: 'number', min: 0, max: 40, step: 1, value: gap});
  gapInput.onchange = () => setNamingRules({gap: clamp(Number(gapInput.value) || 0, 0, 40)});
  const leastInput = partSlider({min: 0.3, max: 1, step: 0.05, value: least});
  leastInput.onchange = () => setNamingRules({least: Number(leastInput.value)});
  const sideChecks = Object.entries(NAME_SIDES)
    .filter(([id]) => id !== 'centre')
    .map(([id, name]) =>
      partCheck(name, sides.includes(id), (isOn) => {
        const next = isOn ? [...sides, id] : sides.filter((side) => side !== id);
        if (next.length) setNamingRules({sides: next});
        else {
          toast('Нужна хотя бы одна сторона');
          renderAppearance();
        }
      }),
    );
  return heldByWorld([
    counts,
    genField(
      'Размещение',
      partSelect('Размещение', mode, Object.entries(NAME_MODES), (next) =>
        setNamingRules({mode: next}),
      ),
      'Смешанно: закреплённые названия стоят на месте, остальные ищут место сами. Автоматически: закрепление не учитывается. Вручную: ничего не скрывается, накладки обведены красным.',
    ),
    genField('Просвет между названиями, точек', gapInput),
    buildPart(
      'div',
      {className: 'field'},
      buildPart('span', {textContent: 'Где можно писать у знака'}),
      buildPart('div', {className: 'lookchecks'}, ...sideChecks),
    ),
    buildPart('h3', {textContent: 'Если места нет, по порядку'}),
    ...order.map((step, k) => placingStepRow(step, k, order)),
    partHint('После «Скрыть» следующие шаги не пробуются.'),
    genField('Предел уменьшения', leastInput),
    partHint(
      'Те же правила у 3D и у сохранённых картинок. В 3D название поднимается над объектом.',
    ),
  ]);
}
function placingStepRow(step, k, order) {
  const up = partButton('Раньше', () => {
    const next = [...order];
    next.splice(k - 1, 0, ...next.splice(k, 1));
    setNamingRules({order: next});
  });
  up.disabled = !k;
  return buildPart(
    'div',
    {className: 'looklistrow'},
    buildPart('span', {
      className: 'looklistname',
      textContent: `${k + 1}. ${tr(NAME_STEPS[step])}`,
    }),
    up,
  );
}
function sourcesPart() {
  const {auto} = namingRules();
  const checks = Object.entries(AUTO_NAMES).map(([id, name]) =>
    partCheck(name, auto.includes(id), (isOn) =>
      setNamingRules({auto: isOn ? [...auto, id] : auto.filter((one) => one !== id)}),
    ),
  );
  return heldByWorld([
    ...checks,
    partHint(
      'Названия биомов берутся с самой карты и меняются вместе с ней. Там, где вы подписали биом сами, остаётся ваша подпись.',
    ),
    partHint(
      'Поселения, реки, озёра, участки и объекты подписаны в 2D и в 3D, пока видны их слой и слой «Названия».',
    ),
  ]);
}
function languagesPart() {
  const {language, exportLanguage} = namingRules();
  const known = nameLanguages();
  const choices = (value) => {
    const list = [['', tr('Основные названия')], ...known];
    return list.some(([id]) => id === value)
      ? list
      : [...list, [value, value.replace(/^past:/, '')]];
  };
  return heldByWorld([
    genField(
      'Показывать',
      partSelect(
        'Показывать',
        language,
        choices(language),
        (next) => setNamingRules({language: next}),
        {
          hasUserText: true,
        },
      ),
      known.length ? '' : 'Другие языки и исторические названия добавляют в карточке объекта.',
    ),
    genField(
      'Для игры',
      partSelect(
        'Для игры',
        exportLanguage,
        choices(exportLanguage),
        (next) => setNamingRules({exportLanguage: next}),
        {hasUserText: true},
      ),
      'Выбор хранится в проекте. Файлы для игры пока содержат основные названия.',
    ),
  ]);
}
const densePart = () =>
  heldByWorld([
    genField(
      'Тесные знаки',
      partSelect('Тесные знаки', namingRules().dense, Object.entries(DENSE_SIGNS), (dense) =>
        setNamingRules({dense}),
      ),
      'Действует на 2D-карте и на картинках. Сами объекты не меняются.',
    ),
  ]);

/* ---------- the card of an object ---------- */

/** «Название на карте» and «Знак» for everything that has a name. @param {Ref[]} refs @returns {HTMLElement[]} */
function nameSections(refs) {
  const named = refs.filter(({list}) => NAMED_LISTS.includes(list));
  if (!named.length) return [];
  const look = objectSection('nameLook', 'Название на карте', () => nameRows(named));
  look.addEventListener('toggle', () => (needsDraw = true)); // the frame round the name comes and goes with it
  return [look, objectSection('objectSign', 'Знак', () => ownSignRows(named))];
}
function nameRows(refs) {
  const [{record}] = refs;
  const {naming = {}} = record;
  const isOne = refs.length === 1;
  const text = (value, change) => {
    const input = buildPart('input', {
      value: value || '',
      maxLength: MAX_NAME_TEXT,
      data: {noi18n: ''},
    });
    input.onchange = () => change(input.value.trim() || undefined);
    return input;
  };
  const side = partSelect(
    'Сторона',
    naming.side || '',
    [['', 'По правилам проекта'], ...Object.entries(NAME_SIDES)],
    (next) => setNaming(refs, {side: next || undefined, pin: undefined}),
  );
  const bend = partSlider({min: -1, max: 1, step: 0.05, value: naming.bend || 0});
  bend.onchange = () => setNaming(refs, {bend: Number(bend.value) || undefined});
  return [
    hintLine(
      'На 2D-карте вокруг названия есть рамка: тяните её, чтобы передвинуть, угол — размер, кружок — поворот.',
    ),
    ...(isOne
      ? [
          genField(
            'Короткая форма',
            text(naming.short, (short) => setNaming(refs, {short})),
          ),
        ]
      : []),
    genField('Где писать', side),
    genField('Изгиб строки', bend),
    ...(isOne && record.type === 'label' ? noteRows(refs, record) : []),
    naming.pin ? partButton('Открепить место', () => setNaming(refs, {pin: undefined})) : null,
    partButton('Вид: шрифт, цвет, подложка…', () => {
      lookScope = {kind: 'selection'};
      lookCategory = 'labels';
      openAppearance('values');
    }),
    ...(isOne ? nameFormRows(refs, naming) : []),
  ];
}
/** A callout: a text that points at an object and can tell something about it. */
function noteRows(refs, label) {
  const note = label.naming?.note;
  const put = (changes) =>
    setNaming(refs, {note: changes && withoutUnset({value: 'name', ...note, ...changes})});
  const targets = activeRefs()
    .filter(({record}) => record !== label)
    .slice(0, 2000)
    .map(({list, record}, k) => [String(k), recordName(list, record), {list, record}]);
  const at = targets.findIndex(([, , {record}]) => note?.uid && record.uid === note.uid);
  const target = partSelect(
    'Выноска к объекту',
    at < 0 ? '' : targets[at][0],
    [['', tr(note?.uid ? 'Объект удалён' : 'Нет')], ...targets.map(([id, name]) => [id, name])],
    (id) => {
      if (id === '') put(null);
      else put({uid: giveUid(targets[Number(id)][2].record)});
    },
    {hasUserText: true},
  );
  const value = partSelect(
    'Показывать данные',
    note?.value || 'text',
    Object.entries(NOTE_VALUES),
    (next) => put(next === 'text' && !note?.uid ? null : {value: next}),
  );
  return [
    genField('Выноска к объекту', target),
    genField(
      'Показывать данные',
      value,
      'Значение берётся из объекта и меняется вместе с ним. Без объекта — из точки, где стоит текст.',
    ),
  ];
}
/** Other languages and names of other times. */
function nameFormRows(refs, naming) {
  const by = Object.entries(naming.by || {});
  const past = naming.past || [];
  const row = (name, text, change) => {
    const input = buildPart('input', {value: text, maxLength: MAX_NAME_TEXT, data: {noi18n: ''}});
    input.setAttribute('aria-label', name);
    input.onchange = () => change(input.value.trim());
    return buildPart('div', {className: 'nameform'}, namePart(name, 'small'), input);
  };
  const putBy = (code, text) => {
    const next = {...naming.by, [code]: text};
    if (!text) delete next[code];
    setNaming(refs, {by: Object.keys(next).length ? next : undefined}, 'Название на другом языке');
  };
  const putPast = (next) =>
    setNaming(refs, {past: next.length ? next : undefined}, 'Историческое название');
  const key = buildPart('input', {maxLength: 40, placeholder: 'en, de или «до 1200 года»'});
  key.setAttribute('aria-label', 'Язык или время');
  const value = buildPart('input', {maxLength: MAX_NAME_TEXT, placeholder: 'Название'});
  value.setAttribute('aria-label', 'Название');
  const add = partButton('Добавить форму', () => {
    const [name, text] = [key.value.trim(), value.value.trim()];
    if (!name || !text) {
      (name ? value : key).focus();
      return;
    }
    if (by.length + past.length >= MAX_NAME_FORMS) toast('Форм названия слишком много');
    else if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(name)) putBy(name.toLowerCase(), text);
    else putPast([...past.filter(({when}) => when !== name), {when: name, text}]);
  });
  return [
    buildPart('h3', {textContent: 'Другие языки и времена'}),
    ...by.map(([code, text]) => row(languageName(code), text, (next) => putBy(code, next))),
    ...past.map((form) =>
      row(form.when, form.text, (next) =>
        putPast(
          past.map((one) => (one === form ? {...one, text: next} : one)).filter(({text}) => text),
        ),
      ),
    ),
    buildPart('div', {className: 'nameform'}, key, value, add),
  ];
}
function ownSignRows(refs) {
  const own = refs.map(({record}) => record.ownSign || '');
  const isMixed = own.some((id) => id !== own[0]);
  const {id, from} = signOfRecord(refs[0].list, refs[0].record, layerView());
  const choices = signChoices();
  if (own[0] && !choices.some(([one]) => one === own[0]))
    choices.unshift([own[0], tr('Знак потерян')]);
  const select = partSelect(
    'Знак',
    isMixed ? '—' : own[0],
    [...(isMixed ? [['—', tr('Разные')]] : []), ['', tr('По типу объекта')], ...choices],
    (sign) => sign !== '—' && setOwnSign(refs, sign),
    {hasUserText: true},
  );
  const source = {own: 'Свой знак', rule: 'Дан правилом', type: 'По типу объекта'}[from];
  return [
    buildPart('div', {className: 'signhead'}, ...(id ? [signPicture(id, 40)] : []), select),
    partHint(id || from === 'own' ? source : 'У объектов этого типа знака нет'),
    partButton('Знаки проекта', () => {
      openLookParts.add('signs');
      openAppearance('names');
    }),
  ];
}
