/* ================= «Биом»: the width of the borders, the list of borders and a biome for an area or a mask ================= */

/** @type {?{a: number, b: number}} the border whose row the pointer or the keyboard rests on */
let shownBorder = null;
/** @type {{place: string, area: ?object, value: number, plan: ?object}} `plan`: what is shown before it is done */
const assigning = {place: '', area: null, value: 0, plan: null};

const biomeWidthText = (metres) =>
  metres ? fmtLen(metres) : `${tr('авто')} ≈ ${fmtLen(blendPx(0) * mppNow())}`;

function biomePanel() {
  const box = makeElement('div', 'stack');
  box.append(projectWidthRow(), bordersSection(), assignSection());
  return box;
}

function projectWidthRow() {
  const row = makeElement('div', 'stack');
  const isOwn = isRegion() && meta.blend !== null;
  const text = makeElement('p', 'hint');
  text.append(
    `${tr(isOwn ? 'Переход биомов этого региона' : 'Переход биомов по проекту')}: ${biomeWidthText(mapBlend())}`,
  );
  text.dataset.noi18n = '';
  const change = cardButton('biomeWidthEdit', 'Изменить в параметрах проекта…', () => {
    openModal('projectModal', $('blendM'));
  });
  const inherit = isOwn && cardButton('biomeWidthInherit', 'Наследовать', inheritBlend);
  row.append(text, buttonRow(...[inherit, change].filter(Boolean)));
  return row;
}

function foldedSection(key, title, build) {
  const section = makeElement('details', 'more');
  section.dataset.more = key;
  section.open = !!moreOpen[key];
  const body = makeElement('div', 'morebody');
  const fill = () => section.open && !body.childElementCount && body.append(...build());
  section.append(makeElement('summary', '', title), body);
  section.addEventListener('toggle', fill);
  fill();
  return section;
}

/* ---------- borders ---------- */

const bordersSection = () =>
  foldedSection('borders', 'Границы на карте', () => {
    const borders = bordersOnMap();
    if (!borders.length) return [hintLine('На этой карте биомы не граничат друг с другом.')];
    return borders.map(borderRow);
  });

function borderRow({a, b, metres}) {
  const edge = biomeEdgeOf(a, b);
  const names = `${tr(BIOMES[a].name)} — ${tr(BIOMES[b].name)}`;
  const row = makeElement('div', 'biomeborder');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', names);
  const title = makeElement('b', '', names);
  const facts = makeElement(
    'span',
    'hint',
    `${fmtLen(metres)} · ${tr(edge ? 'своя' : 'по проекту')}`,
  );
  title.dataset.noi18n = facts.dataset.noi18n = '';
  const mode = document.createElement('select');
  for (const [id, name] of Object.entries(EDGE_MODES)) mode.add(new Option(name, id));
  mode.value = edge?.mode || 'pattern';
  mode.setAttribute('aria-label', 'Вид границы');
  mode.onchange = () => changeBiomeEdge(a, b, {mode: mode.value});
  const width = document.createElement('input');
  Object.assign(width, {type: 'number', min: 0, max: MAX_BLEND, step: 'any'});
  width.value = edge?.width ?? '';
  width.placeholder = 'по проекту';
  width.disabled = mode.value === 'sharp';
  width.setAttribute('aria-label', 'Ширина перехода, м');
  width.onchange = () => {
    const metresNext = parseFloat(width.value);
    changeBiomeEdge(a, b, {width: Number.isFinite(metresNext) ? metresNext : undefined});
  };
  const controls = makeElement('div', 'biomeborder-set');
  controls.append(mode, width);
  if (edge)
    controls.append(
      cardButton(`borderInherit-${a}-${b}`, 'Наследовать', () =>
        changeBiomeEdge(a, b, {width: undefined, mode: undefined}),
      ),
    );
  row.append(title, facts, controls);
  const show = (isShown) => {
    shownBorder = isShown ? {a, b} : null;
    needsDraw = true;
  };
  row.onpointerenter = row.onfocus = () => show(true);
  row.addEventListener('focusin', () => show(true));
  row.onpointerleave = () => show(false);
  row.addEventListener('focusout', () => show(false));
  return row;
}

/* ---------- a biome for an area or a mask ---------- */

/** @returns {Map<string, {name: string, place: object}>} */
function assignPlaces() {
  const areas = zones
    .filter(({pts, outline}) => pts?.length > 2 && !outline)
    .map((area, k) => [`area:${k}`, {name: area.name, place: {area}}]);
  const masks = active.terrainMasks.map((mask) => [
    `mask:${mask.id}`,
    {name: `${tr('Маска')}: ${mask.name}`, place: {mask}},
  ]);
  return new Map([...areas, ...masks]);
}
const assignSection = () =>
  foldedSection('assign', 'Назначить области или маске', () => {
    const places = assignPlaces();
    if (!places.size) return [hintLine('Сначала обведите область или создайте маску рельефа.')];
    const ofArea = [...places].find(([, {place}]) => place.area && place.area === assigning.area);
    if (ofArea) assigning.place = ofArea[0];
    if (!places.has(assigning.place)) assigning.place = [...places.keys()][0];
    const {place} = places.get(assigning.place);
    assigning.area = place.area || null;
    const where = document.createElement('select');
    for (const [key, {name}] of places) {
      const option = new Option(name, key);
      option.dataset.noi18n = '';
      where.add(option);
    }
    where.value = assigning.place;
    where.onchange = () => {
      Object.assign(assigning, {place: where.value, area: null, plan: null});
      renderToolBody();
    };
    const names = BIOMES.map(({name}, k) => [String(k), name]);
    const what = choiceRow('assignBiome', 'Биом', names, String(assigning.value), (value) => {
      Object.assign(assigning, {value: +value, plan: null});
      renderToolBody();
    });
    return [labelledField('assignPlace', 'Где', where), what, ...assignActions(place)];
  });

function livingAssignment() {
  const {plan} = assigning;
  const isAlive = plan && plan.doc === active && plan.edits === editsMade && tool === 'biome';
  return isAlive ? plan : null;
}
function assignActions(place) {
  const plan = livingAssignment();
  if (!plan)
    return [
      buttonRow(
        cardButton('assignShow', 'Показать, что изменится', () => {
          const found = cellsToAssign(place, assigning.value);
          assigning.plan = {...found, doc: active, edits: editsMade};
          needsDraw = true;
          renderToolBody();
        }),
      ),
    ];
  const text = makeElement('p', 'hint', `${tr('Изменится клеток')}: ${plan.count}`);
  text.dataset.noi18n = '';
  text.setAttribute('role', 'status');
  const close = () => {
    assigning.plan = null;
    needsDraw = true;
    renderToolBody();
  };
  const take = cardButton(
    'assignTake',
    'Применить',
    () => {
      if (assignBiome(plan, assigning.value)) close();
    },
    {blocked: plan.count ? '' : 'Здесь уже стоит этот биом или нет суши'},
  );
  return [text, buttonRow(take, cardButton('assignCancel', 'Отмена', close))];
}
/** From «Свойства» of a selected area. @param {Ref[]} refs @returns {HTMLElement[]} */
function areaBiomeButton(refs) {
  if (refs.length !== 1 || refs[0].list !== 'zones' || space !== 'map') return [];
  const {record} = refs[0];
  const open = () => {
    Object.assign(assigning, {area: record, plan: null});
    moreOpen.assign = true;
    armTool('biome');
  };
  return [buttonRow(cardButton('areaBiome', 'Назначить биом…', open))];
}

/* ---------- on the map ---------- */

/** Draws the sides of cells between which something changes, in the part of the map that is seen. */
function drawCellSides(isSide) {
  const [left, top] = toMap(0, 0);
  const {width, height} = cv.getBoundingClientRect();
  const [right, bottom] = toMap(width, height);
  const [x0, x1] = [clamp(Math.floor(left), 0, N), clamp(Math.ceil(right), 0, N)];
  const [y0, y1] = [clamp(Math.floor(top), 0, N), clamp(Math.ceil(bottom), 0, N)];
  const step = Math.max(1, Math.ceil(Math.sqrt(((x1 - x0) * (y1 - y0)) / 2e6)));
  ctx.beginPath();
  for (let y = y0; y < y1; y += step)
    for (let x = x0; x < x1; x += step) {
      const i = y * N + x;
      if (x + step < N && isSide(i, i + step)) {
        ctx.moveTo(...toScreen(x + step, y));
        ctx.lineTo(...toScreen(x + step, y + step));
      }
      if (y + step < N && isSide(i, i + step * N)) {
        ctx.moveTo(...toScreen(x, y + step));
        ctx.lineTo(...toScreen(x + step, y + step));
      }
    }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(20,20,20,.7)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#ffd23f';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}
function drawBiomeMarks() {
  if (tool !== 'biome' || space !== 'map') return;
  const plan = livingAssignment();
  if (plan?.count) drawCellSides((i, j) => plan.cells[i] !== plan.cells[j]);
  if (!shownBorder || !bioIdx) return;
  const {a, b} = shownBorder;
  drawCellSides((i, j) => {
    const [one, two] = [bioIdx[i], bioIdx[j]];
    return (one === a && two === b) || (one === b && two === a);
  });
}
