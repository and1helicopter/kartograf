/* ================= «Свойства»: the series of an object, its instances and the values of one instance ================= */
let chosenPart = ''; // the part whose values are open
/** @type {{id: string, out: Set<PlacedObject>}} the instances that a change of the series leaves out */
let seriesChoice = {id: '', out: new Set()};

const partName = ({model, component}, k) =>
  `${k + 1}. ${model ? tr(MODELS[model].name) : componentById(component)?.name || tr('Серия')}`;

/** Parts of an object with the fields of the chosen one. */
function partRows(record) {
  const parts = record.component ? componentParts(record.component, record.version) : record.parts;
  if (!parts)
    return [hintLine('У объекта одна часть: её размер и цвет — в разделе «Размер и цвет».')];
  const part = parts.find(({id}) => id === chosenPart) || parts[0];
  const own = (record.component && record.overrides?.[part.id]) || {};
  const select = document.createElement('select');
  parts.forEach((one, k) => select.add(areaOption(one.id, partName(one, k), true)));
  select.value = part.id;
  select.onchange = () => {
    chosenPart = select.value;
    renderToolBody();
  };
  const put = (change) => putPartValue(record, part, change);
  const rows = [labelledField('partChoice', 'Часть', select)];
  if (part.model) {
    const size = own.size || part.size || MODELS[part.model].size;
    const names = ['Ширина, м', 'Высота, м', 'Глубина, м'];
    const putSide = (k) => (side) =>
      put({size: size.map((v, n) => (n === k ? clamp(side, 0.1, MAX_OBJECT_SIDE) : v))});
    rows.push(gridOf([0, 2, 1].map((k) => sumRow(`partSize${k}`, names[k], size[k], putSide(k)))));
  }
  const usual = part.colour || (part.model ? MODELS[part.model].colour : '#a89c88');
  rows.push(colourRow('partColour', own.colour || usual, (colour) => put({colour})));
  if (!record.component) return rows;
  rows.push(
    checkRow('partHidden', 'Убрать эту часть у этого экземпляра', !!own.isHidden, (isHidden) =>
      put({isHidden: isHidden || undefined}),
    ),
  );
  if (Object.keys(own).length)
    rows.push(
      buttonRow(
        cardButton('partReset', 'Вернуть как в серии', () => putPartValue(record, part, null)),
      ),
    );
  return rows;
}
/** An instance gets values of its own, an assembled object changes its part. */
function putPartValue(record, {id}, change) {
  onePlaced(placedRefs([record]), 'Изменить часть', (one) => {
    if (!one.component) {
      Object.assign(
        one.parts.find((part) => part.id === id),
        change,
      );
      return;
    }
    const overrides = {...one.overrides};
    const own = withoutEmpty({...overrides[id], ...change});
    if (change && Object.keys(own).length) overrides[id] = own;
    else delete overrides[id];
    if (Object.keys(overrides).length) one.overrides = overrides;
    else delete one.overrides;
  });
}

/* ---------- «Связанные» ---------- */

/** Objects of other series that have this one inside. */
const holdersOf = (id) =>
  active.placed.filter(
    (record) => record.component !== id && partsListOf(record).some((list) => usesSeries(list, id)),
  );
const partsListOf = ({component, version, parts}) =>
  component ? [componentParts(component, version)] : parts ? [parts] : [];

function goToPlaced(record) {
  const ref = {list: 'placed', record};
  putSelection([ref]);
  objectsChanged();
  const outline = cornersAround(placedOutline(record), 40);
  if (space === 'scene') inspectScene(outline);
  else frameFeature(outline);
  revealRecords([ref]);
}
function instanceRow(record, source) {
  const row = makeElement('div', 'objectrow');
  const name = makeElement('b', '', record.name);
  name.dataset.noi18n = '';
  const {version} = componentById(source);
  const notes = [
    record.version !== version && `${tr('версия')} ${record.version}`,
    record.overrides && tr('свои значения'),
  ].filter(Boolean);
  const text = makeElement('div', '');
  text.append(name, document.createElement('br'), makeElement('small', '', notes.join(' · ')));
  row.append(
    text,
    cardButton('', 'Показать', () => goToPlaced(record)),
  );
  return row;
}
const MOST_LINKED_ROWS = 60;
function linkedSection(record) {
  const {component: id} = record;
  const all = instancesOf(id);
  const groups = [
    ['Отдельные объекты', all.filter(({array}) => !array)],
    ['В массивах', all.filter(({array}) => array)],
    ['Внутри других объектов', holdersOf(id)],
  ].filter(([, list]) => list.length);
  const section = objectSection('objectLinked', `Связанные: ${all.length}`, () => {
    const mode = seriesSight?.mode || '';
    const button = (key, name, next) =>
      cardButton(
        key,
        name,
        () => {
          setSeriesSight({id, mode: mode === next ? '' : next});
          renderToolBody();
        },
        {isOn: mode === next},
      );
    setSeriesSight({id, mode});
    return [
      hintLine('Все экземпляры серии выделены цветом на карте и в 3D, пока раздел открыт.'),
      buttonRow(
        cardButton('linkedSelect', 'Выделить всю серию', () => {
          putSelection(placedRefs(instancesOf(id)), {list: 'placed', record});
          objectsChanged();
        }),
        button('linkedDim', 'Приглушить остальные', 'dim'),
        button('linkedAlone', 'Только серия', 'isolate'),
      ),
      ...groups.flatMap(([title, list]) => [
        heading(`${tr(title)}: ${list.length}`),
        ...list.slice(0, MOST_LINKED_ROWS).map((one) => instanceRow(one, id)),
        list.length > MOST_LINKED_ROWS &&
          hintLine(
            `Показаны первые ${MOST_LINKED_ROWS}. Остальные — кнопкой «Выделить всю серию».`,
          ),
      ]),
    ];
  });
  if (!section.open) setSeriesSight(null);
  section.addEventListener('toggle', () => !section.open && setSeriesSight(null));
  return section;
}

/* ---------- «Изменить серию» ---------- */

function changeSection(record) {
  return objectSection('objectSeriesChange', 'Изменить серию или сохранить вариант', () => {
    const {component: id} = record;
    if (seriesChoice.id !== id) seriesChoice = {id, out: new Set()};
    const all = instancesOf(id);
    const free = all.filter((one) => !isRecordLocked('placed', one));
    const chosen = free.filter((one) => one === record || !seriesChoice.out.has(one));
    const rows = free.slice(0, MOST_LINKED_ROWS).map((one, k) => {
      const row = checkRow(`seriesOne${k}`, '', chosen.includes(one), (isOn) => {
        seriesChoice.out[isOn ? 'delete' : 'add'](one);
        renderToolBody();
      });
      const name = makeElement('span', '', one.name);
      name.dataset.noi18n = '';
      row.append(name);
      if (one === record) row.firstElementChild.disabled = true;
      return row;
    });
    const setAll = (isOn) => {
      seriesChoice.out = new Set(isOn ? [] : free);
      renderToolBody();
    };
    return [
      hintLine(
        'Вид этого экземпляра станет общим. Отмеченные перейдут на него, остальные сохранят прежнюю версию. Свои значения других экземпляров останутся.',
      ),
      buttonRow(
        cardButton('seriesAll', 'Отметить все', () => setAll(true)),
        cardButton('seriesNone', 'Только этот', () => setAll(false)),
      ),
      ...rows,
      free.length > MOST_LINKED_ROWS && hintLine(`И ещё: ${free.length - MOST_LINKED_ROWS}`),
      all.length > free.length &&
        hintLine(`Заблокированы и не изменятся: ${all.length - free.length}`),
      buttonRow(
        cardButton('seriesApply', `Изменить серию: ${chosen.length}`, () =>
          changeSeries(record, chosen, false),
        ),
        cardButton('seriesVariant', `Сохранить как вариант: ${chosen.length}`, () =>
          changeSeries(record, chosen, true),
        ),
      ),
    ];
  });
}

/* ---------- the card ---------- */

/** What the status line of the card says about the links of an object. */
function seriesStatus(record) {
  if (!record.component) return 'Независимый объект';
  if (!componentById(record.component))
    return 'Серии этого объекта нет в проекте: он отмечен цветом';
  const {name} = componentById(record.component) || {name: ''};
  return `${tr('Экземпляр серии')} «${name}»${record.overrides ? `, ${tr('свои значения')}` : ''}`;
}
/** @param {Ref[]} refs placed ones */
function seriesSections(refs) {
  const isLinked = refs.some(({record}) => record.component);
  if (!isLinked) setSeriesSight(null);
  const buttons = buttonRow(
    cardButton('placedCopy', 'Копия', () => copyRefs(refs), {
      title: 'Независимая копия рядом: дальше она меняется сама по себе',
    }),
    cardButton('placedLink', 'Связанный экземпляр', () => linkRefs(refs), {
      title: 'Экземпляр той же серии рядом: правка серии изменит и его',
    }),
    cardButton('placedDetach', 'Отсоединить', () => detachRefs(refs), {
      blocked: isLinked ? '' : 'Среди выбранного нет экземпляров серии',
      title: 'Объект сохранит вид и перестанет следовать за серией',
    }),
  );
  if (refs.length === 1) {
    const [{record}] = refs;
    const isLost = record.component && !componentById(record.component);
    const library = cardButton('placedLibrary', isLost ? 'Связать заново' : 'В библиотеку', () => {
      openLibraryParts.add(isLost ? 'inProject' : 'put');
      openLibrary('component');
    });
    const status = makeElement('p', 'hint mono', tr(seriesStatus(record)));
    status.dataset.noi18n = '';
    return [
      status,
      buttons,
      buttonRow(library),
      objectSection('objectParts', 'Серия и варианты', () => partRows(record)),
      ...(record.component && !isLost ? [linkedSection(record), changeSection(record)] : []),
    ];
  }
  return [
    buttons,
    buttonRow(
      cardButton('placedAssemble', 'Собрать в один объект', () => assembleRefs(refs), {
        title: 'Выбранные объекты станут частями одного',
      }),
      cardButton('placedToSeries', 'Добавить в серию', () => addToSeries(refs), {
        blocked: isLinked
          ? ''
          : 'Выделите вместе с объектами экземпляр серии, в которую их добавить',
      }),
    ),
  ];
}

/** «Связанные» on the ribbon. */
function openLinked() {
  moreOpen.objectLinked = true;
  propsTab = 'selection';
  openProps();
  renderToolBody();
  document.querySelector('[data-more="objectLinked"]')?.scrollIntoView({block: 'nearest'});
}
function blockOfLinked() {
  if (selectedRefs().some(({record}) => record.component)) return null;
  return {
    reason:
      'Выделите экземпляр серии. Серию начинает кнопка «Связанный экземпляр» в «Свойствах» объекта',
  };
}
