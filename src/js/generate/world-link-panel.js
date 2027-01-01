/* ================= «Свойства» of the sketch: the section «Связь с миром» ================= */
const MAX_LINK_CHOICES = 150;
const MAX_LOOSE_ROWS = 40;
const LINK_STATE_TEXTS = {
  none: 'Не связан с картой.',
  lost: 'Связь потеряна: этого объекта на карте уже нет.',
  part: 'Часть связанных объектов с карты удалена.',
  whole: 'Связан с объектом карты.',
};

/** The records that can be linked, the nearest first. */
function linkChoices(ref) {
  const shape = shapeOfRecord(ref.element);
  const [x, y] = shape[shape.length >> 1];
  const distance = (record) =>
    Math.min(...shapeOfRecord(record).map(([px, py]) => Math.hypot(px - x, py - y)));
  const list = linkListOf(ref);
  const records = objectLists()[list];
  return records
    .map((record) => ({record, distance: distance(record)}))
    .sort((one, other) => one.distance - other.distance)
    .slice(0, MAX_LINK_CHOICES)
    .map(({record, distance: cells}) => ({
      record,
      text: `${recordName(list, record)} · ${fmtLen(cells * mppNow())}`,
    }));
}

function linkCard(ref) {
  const {element} = ref;
  const state = linkState(ref);
  const linked = recordsOfElement(ref);
  const choices = linkChoices(ref);
  const isChosen = (record) => linked.length === 1 && linked[0] === record;
  const select = partSelect(
    'Объект на карте',
    String(choices.findIndex(({record}) => isChosen(record))),
    [
      ['-1', linked.length > 1 ? `Объектов: ${linked.length}` : 'Не выбран'],
      ...choices.map(({text}, k) => [String(k), text]),
    ],
    (k) => linkElement(ref, choices[+k]?.record || null),
    {hasUserText: true},
  );
  select.id = 'skLinkTo';
  const parts = [
    partHint(LINK_STATE_TEXTS[state]),
    buildPart(
      'div',
      {className: 'field'},
      buildPart('label', {htmlFor: select.id, textContent: 'Объект на карте'}),
      select,
    ),
  ];
  if (state !== 'none')
    parts.push(
      partCheck('Обновлять вид мира', !element.isLinkOff, (isOn) => setLinkFollowing(ref, isOn)),
      partButton('Убрать связь', () => linkElement(ref, null)),
    );
  parts.push(...transferParts(ref));
  return parts;
}

function transferParts(ref) {
  if (worldLinkPreview?.ref.element === ref.element)
    return [
      partHint('Пунктир — какой станет линия эскиза. Связь и карта не изменятся.'),
      buildPart(
        'div',
        {className: 'props-actions'},
        partButton('Заменить в эскизе', acceptWorldShape, {className: 'btn small primary'}),
        partButton('Оставить как есть', dropWorldShape),
      ),
    ];
  const isRiver = linkListOf(ref) === 'rivers';
  return [
    buildPart(
      'div',
      {className: 'props-actions'},
      partButton('Перенести в эскиз…', () => previewWorldShape(ref), {block: takeWorldBlock(ref)}),
      partButton('Предложить на карту', () => proposeFromSketch(ref), {block: proposeBlock(ref)}),
    ),
    partHint(
      isRiver
        ? 'На карту попадёт только предложение. Если принять его, старое русло останется в рельефе.'
        : 'На карту попадёт только предложение: решать будете в «Генерации».',
    ),
  ];
}

/** Elements without a record, and those whose record is gone: a press selects one. */
function looseRows() {
  const loose = linkableRefs().filter((ref) => ['none', 'lost'].includes(linkState(ref)));
  if (!loose.length) return [partHint('Все элементы связаны с картой.')];
  const rows = loose.slice(0, MAX_LOOSE_ROWS).map((ref) => {
    const button = buildPart('button', {className: 'linkrow'}, sketchElementTitle(ref));
    const text = linkState(ref) === 'lost' ? 'связь потеряна' : 'не связан';
    button.append(buildPart('small', {textContent: text}));
    button.onclick = () => {
      setTool('sk_select');
      pickSketch([ref]);
    };
    return buildPart('li', {}, button);
  });
  const list = buildPart(
    'details',
    {className: 'more'},
    buildPart('summary', {textContent: `Без связи: ${loose.length}`}),
    buildPart('ul', {className: 'linkrows'}, ...rows),
  );
  return [list];
}

function sketchLinksSection() {
  const [ref] = skPicks;
  const isOne = tool === 'sk_select' && skPicks.length === 1 && linkListOf(ref);
  return partSection(
    'Связь с миром',
    partCheck('Сравнить с миром', isComparingWorld, setComparingWorld),
    ...(isOne ? linkCard(ref) : looseRows()),
  );
}
