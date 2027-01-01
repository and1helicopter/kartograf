/* ================= Panel «Генерация»: variants, the stages of the recipe and the review of the proposal ================= */
// The body is made anew when something has changed. That waits for the end of a stroke and of a press inside the panel,
// so that a button is not replaced under the pointer.
let isGenerationDue = false;
let isGenerationPressed = false;
const openGenParts = new Set(['variant', 'stages']); // folding parts of the panel that are open

/** The shown variant or its protection is another one. */
function reviewChanged() {
  groundPicture.key = '';
  decisionsChanged();
}
function decisionsChanged() {
  needsDraw = true;
  renderGeneration();
}

/** Draws the panel and the nodes once for all the changes of a frame. */
function renderGeneration() {
  if (isGenerationDue) return;
  isGenerationDue = true;
  requestAnimationFrame(() => {
    isGenerationDue = false;
    if (!active || stroke || isGenerationPressed) return;
    if (isGenerationShown()) fillGeneration();
    if (isPanelShown('nodes')) fillNodes();
  });
}
for (const id of ['generation', 'nodes'])
  $(id).addEventListener('pointerdown', () => (isGenerationPressed = true));
for (const end of ['pointerup', 'pointercancel'])
  window.addEventListener(end, () => {
    if (!isGenerationPressed) return;
    // the click comes after this event
    setTimeout(() => {
      isGenerationPressed = false;
      renderGeneration();
    });
  });

const PART_CONTROLS = 'button, input, select, summary, textarea';
/** Replaces the parts of a box; the place of the list and the focus stay. */
function refillBox(box, parts) {
  const controls = [...box.querySelectorAll(PART_CONTROLS)];
  const at = controls.indexOf(box.ownerDocument.activeElement);
  const scroller = box.closest('.panelbody');
  const top = scroller.scrollTop;
  box.replaceChildren(...parts);
  scroller.scrollTop = top;
  if (at >= 0) box.querySelectorAll(PART_CONTROLS)[at]?.focus({preventScroll: true});
}

function openGeneration() {
  if (!isHome()) switchSpace('map');
  openPanel('generation');
  renderGeneration();
  needsDraw = true;
}

function fillGeneration() {
  refillBox($('generationBody'), [
    ...generationNotes(),
    genPart('variant', 'Вариант', variantPart),
    genPart('stages', 'Этапы', stagesPart),
    genPart('review', 'Предложенные изменения', reviewPart),
    genPart('guards', 'Защита', guardsPart),
    genPart('rules', 'Правила принятия', acceptRulesPart),
    genPart('planned', 'Чего генератор пока не умеет', plannedPart),
  ]);
}

/** A part that folds; what is folded is not even counted. */
function genPart(id, title, fill) {
  const isOpen = openGenParts.has(id);
  const summary = buildPart('summary', {textContent: title});
  const part = buildPart('details', {className: 'more genpart', open: isOpen}, summary);
  if (isOpen) part.append(buildPart('div', {className: 'stack'}, ...fill()));
  summary.onclick = (e) => {
    e.preventDefault();
    if (!openGenParts.delete(id)) openGenParts.add(id);
    renderGeneration();
  };
  return part;
}

/** What stands above everything: where to look and what is running. */
function generationNotes() {
  const notes = [
    partHint('Генератор предлагает, решаете вы. Карта меняется только по кнопке «Применить».'),
  ];
  const task = genTask();
  if (task)
    notes.push(
      buildPart(
        'div',
        {className: 'genbusy', role: 'status'},
        buildPart('span', {textContent: 'Вариант считается. Карту в это время можно править.'}),
        partButton('Показать задачи', openTasks),
      ),
    );
  if (space !== 'map' || !isReviewDrawn())
    notes.push(
      buildPart(
        'div',
        {className: 'genbusy'},
        buildPart('span', {
          textContent: isSceneShown()
            ? '3D показывает карту сейчас. Предложения видны на 2D-карте.'
            : 'Предложения видны на 2D-карте.',
        }),
        partButton('Открыть 2D-карту', showProposalsFlat),
      ),
    );
  return notes;
}
function showProposalsFlat() {
  if (comparison) endComparison();
  if (space !== 'map') switchSpace('map');
  openPanel('generation');
  decisionsChanged();
}

/* ---------- a variant ---------- */

/** @param {{min: number, max: number, step: number, value: number}} range */
function partSlider(range) {
  const slider = buildPart('input', {type: 'range', ...range});
  const fill = () => {
    const share = (slider.value - range.min) / (range.max - range.min);
    slider.style.setProperty('--filled', `${share * 100}%`);
  };
  slider.addEventListener('input', fill);
  fill();
  return slider;
}

function genField(name, control, note) {
  control.id ||= `gen-${newStructureId()}`;
  const label = buildPart('label', {htmlFor: control.id, textContent: name});
  return buildPart('div', {className: 'field'}, label, control, ...(note ? [partHint(note)] : []));
}

function variantPart() {
  const block = countBlock();
  const count = buildPart('button', {className: 'btn primary', textContent: 'Посчитать вариант'});
  const other = buildPart('button', {className: 'btn', textContent: 'Другой вариант'});
  for (const button of [count, other]) {
    if (!block) continue;
    button.setAttribute('aria-disabled', 'true');
    button.title = block.reason;
  }
  other.title ||= 'Тот же рецепт с другим сидом';
  count.onclick = () => countVariant();
  other.onclick = () => (block ? showBlock(null, block) : countAnotherVariant());
  return [
    buildPart('div', {className: 'props-actions'}, count, other),
    ...(block ? [partHint(block.reason)] : []),
    ...placeFields(),
    ...variantRows(),
  ];
}

function placeFields() {
  const session = genSession();
  const seed = buildPart('input', {
    ...{type: 'number', min: 1, max: 999999, step: 1, value: genSeed()},
  });
  seed.onchange = () => {
    session.seed = clamp(Math.round(+seed.value) || 0, 0, 999999);
    seed.value = genSeed();
  };
  const areas = zones.filter(({uid}) => uid).map((zone) => [zone.uid, recordName('zones', zone)]);
  const place = partSelect(
    'Где предлагать',
    session.area,
    [...Object.entries(GEN_PLACES), ...areas],
    (area) => {
      session.area = area;
      session.frame = area === 'frame' ? visibleFrame() : null;
      renderGeneration();
    },
  );
  const soft = partSlider({min: 0, max: 0.25, step: 0.01, value: session.soft});
  soft.onchange = () => {
    session.soft = +soft.value;
    renderGeneration();
  };
  const width = fmtLen(session.soft * meta.km * 1000);
  return [
    genField('Сид', seed, 'Один и тот же сид с тем же эскизом даёт тот же вариант.'),
    genField('Где предлагать', place),
    genField(`Плавный край: ${width}`, soft, 'На такой полосе новый рельеф переходит в нынешний.'),
  ];
}

function variantRows() {
  const notes = [...generationOf().variants].sort(
    (one, other) => other.isFavourite - one.isFavourite || other.at - one.at,
  );
  if (!notes.length) return [partHint('Вариантов пока нет.')];
  const used = genSession().variants.reduce((sum, one) => sum + variantBytes(one), 0);
  return [
    buildPart('ul', {className: 'genvariants'}, ...notes.map(variantRow)),
    partHint(
      `Занято памяти: ${formatMegabytes(used)} из ${formatMegabytes(VARIANT_MEMORY)}. Сетки вариантов не сохраняются: после открытия проекта вариант считается заново по рецепту и сиду.`,
    ),
  ];
}

function variantRow(note) {
  const variant = variantById(note.id);
  const isShown = genSession().shown === note.id;
  const pick = buildPart(
    'button',
    {className: 'genpick', aria: {pressed: String(isShown)}},
    namePart(note.name, 'b'),
    buildPart(
      'small',
      {},
      buildPart('span', {
        textContent: variant
          ? `Сид ${note.seed}`
          : `Сид ${note.seed} · выгружен, посчитайте заново`,
      }),
      ' · ',
      namePart(note.recipe.name),
    ),
  );
  if (variant) {
    const picture = buildPart('canvas', {width: 56, height: 56, aria: {hidden: 'true'}});
    paintVariantPicture(picture, variant);
    pick.prepend(picture);
  }
  pick.onclick = () => (variant ? showVariant(isShown ? '' : note.id) : countVariant(note));
  const star = buildPart('button', {
    ...{className: 'panebtn', textContent: note.isFavourite ? '★' : '☆'},
    ...{title: 'Избранный: выгружается последним'},
    aria: {pressed: String(note.isFavourite), label: 'Избранный'},
  });
  star.onclick = () => changeVariantNote(note.id, {isFavourite: !note.isFavourite});
  const more = buildPart(
    'div',
    {className: 'props-actions'},
    partButton('Переименовать', () => renameVariant(note)),
    partButton('Взять рецепт', () => takeRecipeOf(note), {
      title: 'Добавить рецепт этого варианта к вашим рецептам',
    }),
    partButton('Удалить', () => forgetVariant(note.id)),
  );
  const row = buildPart('li', {className: isShown ? 'on' : ''}, pick, star);
  if (isShown || !variant) row.append(more);
  return row;
}

const plannedPart = () => [
  buildPart(
    'ul',
    {className: 'genplanned'},
    ...PLANNED_STAGES.map(({name, reason}) =>
      buildPart(
        'li',
        {},
        buildPart('b', {textContent: name}),
        buildPart('small', {textContent: reason}),
      ),
    ),
  ),
  partHint(
    'Зоны ресурсов и отдельные месторождения появятся вместе со своей моделью данных. Области и места уже сейчас принимают и отклоняют так же, по одному.',
  ),
];
