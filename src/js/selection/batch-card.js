/* ================= «Общие свойства»: several objects changed in one step ================= */
const batchNames = {template: '', from: 1, step: 1, order: 'chosen'};
/** Keys of the fields that are copied from the main object: «placed.turn», «owner». @type {Set<string>} */
const batchCopied = new Set();
const COPIED_WORDS = {owner: 'Владелец', purpose: 'Назначение'};

/* ---------- fields of one kind ---------- */

function batchNumberRow(id, refs, field) {
  const {value, isMixed} = batchValue(refs, field);
  const input = document.createElement('input');
  Object.assign(input, {type: 'text', autocomplete: 'off'});
  const shown = isMixed ? '' : String(+value.toFixed(2));
  input.value = shown;
  if (isMixed) input.placeholder = tr('Разные');
  input.title = tr('12 — всем одно значение; +5, -5, *2, /2 — изменить у каждого его собственное');
  input.onchange = () => {
    if (!writeBatchNumber(refs, field, input.value)) input.value = shown;
  };
  input.onkeydown = (e) => e.key === 'Enter' && input.blur();
  return labelledField(id, field.name, input);
}
/** @param {string} list @param {Ref[]} refs of that kind @param {BatchField} field */
function batchRow(list, refs, field) {
  const {refs: known, isMixed, value} = batchValue(refs, field);
  if (!known.length) return null;
  const id = `batch-${list}-${field.key}`;
  const put = (next) =>
    changeBatch(
      known,
      {label: `Изменить: ${tr(field.name)}`, value: `${field.key}:${next}`},
      ({record}) => field.write(record, next),
    );
  if (field.choices) {
    const choices = isMixed ? [['—', 'Разные'], ...field.choices()] : field.choices();
    return choiceRow(id, field.name, choices, isMixed ? '—' : value, (next) => {
      if (next !== '—') put(next);
    });
  }
  if (field.isCheck) {
    const row = checkRow(id, field.name, !isMixed && value, put);
    row.firstElementChild.indeterminate = isMixed;
    return row;
  }
  if (field.isColour) return colourRow(id, isMixed ? '#808080' : value, put);
  return batchNumberRow(id, known, field);
}

/** Places keep to their family: signs of nature do not become buildings. */
function placeTypeRow(refs) {
  const families = new Set(refs.map(({record}) => NATURE_POI.has(record.type)));
  if (families.size > 1)
    return hintLine('Здесь и природа, и постройки: тип меняется у каждых отдельно.');
  const [isNature] = families;
  const types = POI_TYPES.filter(({id}) => NATURE_POI.has(id) === isNature);
  const shared = new Set(refs.map(({record}) => record.type));
  const isMixed = shared.size > 1;
  const choices = types.map(({id, name}) => [id, name]);
  return choiceRow(
    ...['batch-pois-type', 'Тип', isMixed ? [['', 'Разные'], ...choices] : choices],
    isMixed ? '' : [...shared][0],
    (type) => type && changePlaceTypes(refs, type),
  );
}

function batchKindSection(list, refs) {
  const {locked} = splitLocked(refs);
  const title = `${tr(OBJECT_KINDS[list].many)}: ${refs.length}`;
  return objectSection(
    `batch-${list}`,
    locked.length ? `${title}, ${tr('заблокировано')} ${locked.length}` : title,
    () => {
      const fields = BATCH_FIELDS[list] || [];
      const numbers = fields.filter((field) => !field.choices && !field.isCheck && !field.isColour);
      const others = fields.filter((field) => !numbers.includes(field));
      const rows = [
        buttonRow(cardButton(`batchOnly-${list}`, 'Оставить в выделении', () => selectRefs(refs))),
        ...others.map((field) => batchRow(list, refs, field)),
        numbers.length && gridOf(numbers.map((field) => batchRow(list, refs, field))),
      ];
      if (list === 'pois') rows.push(placeTypeRow(refs));
      if (!fields.length && list !== 'pois')
        rows.push(hintLine('Размеры и форма меняются у каждого отдельно: они связаны с рельефом.'));
      return rows;
    },
  );
}

/* ---------- names ---------- */

const namedRefs = (refs) => refs.filter(({list}) => NAMED_LISTS.includes(list));
const batchNumberAt = (k) => batchNames.from + k * batchNames.step;
function giveNames(refs) {
  const template = batchNames.template.trim();
  if (!template) {
    showBlock(null, {reason: 'Напишите шаблон, например «Дом ##»'});
    return;
  }
  // numbers go to those that can be renamed, so a locked object leaves no gap
  const order = inBatchOrder(splitLocked(refs).free, batchNames.order);
  const names = new Map(
    order.map(({record}, k) => [record, nameByTemplate(template, batchNumberAt(k))]),
  );
  changeBatch(refs, {label: 'Переименовать', value: `name:${template}`}, ({record}) => {
    record.name = names.get(record) ?? record.name;
  });
}
function namesSection(refs) {
  const named = namedRefs(refs);
  if (named.length < 2) return null;
  return objectSection('batchNames', 'Названия по шаблону', () => {
    const sample = makeElement('p', 'hint');
    sample.dataset.noi18n = '';
    const showSample = () => {
      const last = Math.max(0, splitLocked(named).free.length - 1);
      const template = batchNames.template.trim();
      sample.textContent = template
        ? [0, last].map((k) => nameByTemplate(template, batchNumberAt(k))).join(' … ')
        : '';
    };
    const input = document.createElement('input');
    Object.assign(input, {type: 'text', maxLength: MAX_STRUCTURE_NAME});
    Object.assign(input, {value: batchNames.template, placeholder: tr('Дом ##')});
    input.oninput = () => {
      batchNames.template = input.value;
      showSample();
    };
    const number = (key, name) =>
      sumRow(`batchName-${key}`, name, batchNames[key], (value) => {
        batchNames[key] = clamp(Math.round(value), key === 'from' ? 0 : 1, 9999);
        renderToolBody();
      });
    showSample();
    return [
      labelledField('batchTemplate', 'Шаблон, # — место номера', input),
      gridOf([number('from', 'Начать с'), number('step', 'Шаг')]),
      choiceRow(
        ...['batchOrder', 'Порядок', Object.entries(BATCH_ORDERS), batchNames.order],
        (order) => (batchNames.order = order),
      ),
      sample,
      named.length < refs.length &&
        hintLine(`Без названий остаются: ${refs.length - named.length}. У этих видов их нет.`),
      buttonRow(
        cardButton('batchRename', `Переименовать: ${splitLocked(named).free.length}`, () =>
          giveNames(named),
        ),
      ),
    ];
  });
}

/* ---------- copying from the main object ---------- */

/** What of the main object is copied, and to how many it can go. */
function copyProperties(refs) {
  const [{list, record: source}] = refs;
  const rest = refs.slice(1);
  const words = Object.keys(COPIED_WORDS).filter((word) => batchCopied.has(word));
  const fields = (BATCH_FIELDS[list] || []).filter(
    ({key, read}) => batchCopied.has(`${list}.${key}`) && read(source) !== undefined,
  );
  if (!words.length && !fields.length) {
    showBlock(null, {reason: 'Отметьте, что скопировать'});
    return;
  }
  const targets = words.length ? rest : rest.filter((ref) => ref.list === list);
  const values = fields.map((field) => [field, field.read(source)]);
  changeBatch(targets, {label: 'Скопировать свойства', value: [...batchCopied].join()}, (ref) => {
    for (const word of words) writeOptional(ref.record, word, source[word]);
    if (ref.list !== list) return;
    for (const [field, value] of values)
      if (field.read(ref.record) !== undefined) field.write(ref.record, value);
  });
}
function copySection(refs) {
  const [{list, record}] = refs;
  return objectSection('batchCopy', 'Скопировать с главного объекта', () => {
    const check = (key, name) =>
      checkRow(`batchCopy-${key.replace('.', '-')}`, name, batchCopied.has(key), (isOn) =>
        isOn ? batchCopied.add(key) : batchCopied.delete(key),
      );
    const main = makeElement('p', 'hint', `${tr('Главный')}: ${recordName(list, record)}`);
    main.dataset.noi18n = '';
    const fields = (BATCH_FIELDS[list] || []).filter(({read}) => read(record) !== undefined);
    return [
      main,
      hintLine(
        'Главный — тот, что выбран первым. Свойства вида получат только объекты того же вида.',
      ),
      ...fields.map(({key, name}) => check(`${list}.${key}`, name)),
      ...Object.entries(COPIED_WORDS).map(([key, name]) => check(key, name)),
      buttonRow(cardButton('batchCopyGo', 'Скопировать остальным', () => copyProperties(refs))),
    ];
  });
}

/* ---------- the whole ---------- */

/** How many a change would skip, and the way to take the locks off. */
function lockedRows(refs) {
  const {locked} = splitLocked(refs);
  if (!locked.length) return [];
  const {fix} = refsBlock(locked) || {};
  return [
    hintLine(`Заблокированные пропускаются: ${locked.length}`),
    fix && buttonRow(cardButton('batchUnlock', `Снять блокировку: ${locked.length}`, fix)),
  ].filter(Boolean);
}
/** @param {Ref[]} refs @returns {HTMLElement[]} nothing for one object: it has settings of its own */
function batchSections(refs) {
  if (refs.length < 2) return [];
  const kinds = new Map();
  for (const ref of refs) kinds.set(ref.list, [...(kinds.get(ref.list) || []), ref]);
  // one kind with nothing but a type has its field on top already
  const isTypeOnTop = kinds.size === 1 && !!SHARED_TYPES[refs[0].list];
  return [
    ...lockedRows(refs),
    ...(isTypeOnTop ? [] : [...kinds].map(([list, some]) => batchKindSection(list, some))),
    namesSection(refs),
    copySection(refs),
  ].filter(Boolean);
}
