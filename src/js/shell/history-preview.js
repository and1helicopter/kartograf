/* ================= Previews of the history: excluding a step, merging ================= */
// A preview is a card in place of the timeline, with its places marked on the 2D map. Until its button is pressed
// nothing changes; an edit of the map or another document closes it, and the button checks once more that the card
// was made for what is open now.
const MARKS_SIDE = 1024; // px, the longest side of the picture with the marked cells
const MAX_PLACES = 12; // asked about one by one; the smaller ones share an answer
/** @type {?{canvas: HTMLCanvasElement, lines: number[][][]}} what the open card marks on the map */
let historyMarks = null;
/** How strongly a cell is marked, 0 to 255. */
const MARK = {plain: 120, faint: 70, strong: 180};
let historyCard = null; // {kind, doc, at, …} of the open preview: the document and the step that it was made for

/* ---------- marks on the map ---------- */

/** The marked cells as a small picture. @param {(i: number) => number} markOf by the index of a cell, see `MARK` */
function marksPicture(n, markOf) {
  const scale = Math.max(1, Math.ceil(n / MARKS_SIDE));
  const side = Math.ceil(n / scale);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const context = canvas.getContext('2d');
  const image = context.createImageData(side, side);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const mark = markOf(y * n + x);
      if (!mark) continue;
      const alpha = (Math.floor(y / scale) * side + Math.floor(x / scale)) * 4 + 3;
      image.data[alpha] = Math.max(image.data[alpha], mark);
    }
  context.putImageData(image, 0, 0);
  context.globalCompositeOperation = 'source-in';
  context.fillStyle = MAPCOL.sel;
  context.fillRect(0, 0, side, side);
  return canvas;
}

function drawHistoryMarks() {
  if (!historyMarks) return;
  const {canvas, lines} = historyMarks;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, cam.x, cam.y, N * cam.zoom, N * cam.zoom);
  for (const points of lines) traceMark(ctx, points);
  ctx.restore();
}
/** A place as a ring, a line as a thick line. @param {number[][]} points in cells */
function traceMark(context, points) {
  context.beginPath();
  if (points.length === 1) context.arc(...toScreen(...points[0]), 11, 0, Math.PI * 2);
  else for (const [x, y] of points) context.lineTo(...toScreen(x, y));
  context.strokeStyle = 'rgba(20,20,20,.75)';
  context.lineWidth = 6;
  context.stroke();
  context.strokeStyle = MAPCOL.sel;
  context.lineWidth = 3;
  context.stroke();
}

function markOnMap(markOf, ops) {
  const lines = ops
    .map((op) => recordPoints(op, op.to ?? op.from, N))
    .filter((points) => points.length);
  historyMarks = {canvas: marksPicture(N, markOf), lines};
  needsDraw = true;
}

/* ---------- the card ---------- */

function openCard(card, title) {
  historyCard = {...card, doc: active, at: newestStep()};
  setText($('historyCardTitle'), title);
  setHidden($('historyCard'), false);
  setHidden($('historyMain'), true);
  renderCard();
  $('historyCardTitle').focus({preventScroll: true});
}

/** Whether the open map is still the one that the card was made for. */
function isCardCurrent() {
  const {doc, at, branch} = historyCard;
  return (
    doc === active && at === newestStep() && (!branch || historyOf().branches.includes(branch))
  );
}

/** @returns {boolean} whether one was open */
function closeHistoryCard() {
  if (!historyCard) return false;
  const hadFocus = $('historyCard').contains(document.activeElement);
  historyCard = null;
  historyMarks = null;
  needsDraw = true;
  setHidden($('historyCard'), true);
  setHidden($('historyMain'), false);
  if (hadFocus) $('stepList').querySelector('[aria-current]')?.focus({preventScroll: true});
  return true;
}

const CARD_BODIES = {exclude: exclusionBody, merge: mergeBody};
/** Draws the card again; the control in use keeps the focus. */
function renderCard() {
  const id = document.activeElement?.dataset?.part;
  const {body, go, run, blocked, cancel} = CARD_BODIES[historyCard.kind](historyCard);
  $('historyCardBody').replaceChildren(...body);
  if (!isFlatShown()) $('historyCardBody').append(cardText('Места отмечены на 2D-карте.'));
  setText($('historyGo'), go);
  setAttribute($('historyGo'), 'aria-disabled', String(!!blocked));
  setAttribute($('historyGo'), 'title', blocked || '');
  $('historyGo').onclick = () => {
    if (!isCardCurrent()) noteHistoryEdit();
    else if (blocked) showBlock(null, {reason: blocked});
    else run();
  };
  setText($('historyCancel'), cancel || 'Отмена');
  if (id) $('historyCardBody').querySelector(`[data-part="${id}"]`)?.focus({preventScroll: true});
}
$('historyCancel').onclick = closeHistoryCard;
$('historyCard').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  closeHistoryCard();
});

function cardText(text) {
  const line = document.createElement('p');
  line.className = 'hint';
  line.textContent = text;
  return line;
}
function cardList(rows) {
  const list = document.createElement('ul');
  list.className = 'cardlist';
  list.append(
    ...rows.map((row) => {
      const item = document.createElement('li');
      item.append(row);
      return item;
    }),
  );
  return list;
}
function cardTitle(text) {
  const title = document.createElement('h3');
  title.textContent = text;
  return title;
}

/** A place or an object to choose a side for, or a step to take along: a box with its label. */
function markedInput(type, part, label, {isChecked, name, onChange}) {
  const row = document.createElement('label');
  row.className = 'check';
  const input = document.createElement('input');
  Object.assign(input, {type, checked: isChecked, onchange: onChange});
  if (name) input.name = name;
  input.dataset.part = part;
  row.append(input, label);
  return row;
}

/** Runs what the card has prepared. The card closes first: the change itself is not a reason for a warning. */
function finishCard(work, isOnGround) {
  if (!mayChangeHistory() || (isOnGround && !areHeightsFree())) return;
  closeHistoryCard();
  work();
  updUndo();
  $('stepList').querySelector('[aria-current]')?.focus({preventScroll: true});
}

/* ---------- excluding a step ---------- */

function previewExclusion(step) {
  if (!branchWith(historyOf(), step) || !mayChangeHistory()) return;
  saveActive();
  openCard({kind: 'exclude', step, chosen: new Set()}, 'Исключить шаг');
}

// The result of a layer depends on everything under it, so one step cannot be taken out of the middle.
const LAYERS_NOTE =
  'Шаг менял слои рельефа: убрать его отдельно нельзя. Верните карту к нужному шагу или удалите слой';
function exclusionBody(card) {
  const {step, chosen} = card;
  const plan = planExclusion(active, step, chosen);
  card.plan = plan;
  const isMarked = (i) => hasCell(plan.cells, N, i % N, Math.floor(i / N));
  markOnMap((i) => (isMarked(i) ? MARK.plain : 0), plan.ops);
  const {linked} = plan;
  const body = [labelElement(stepLabel(active, step))];
  if (linked.length) {
    body.push(cardTitle('Вместе с ним'));
    body.push(cardText('Эти шаги изменили то же место или тот же объект. Отдельно их не убрать.'));
    body.push(cardList(linked.map((one) => labelElement(stepLabel(active, one)))));
  } else body.push(cardText('Другие шаги от него не зависят.'));
  if (plan.standing.length) {
    body.push(cardTitle('Стоят на этом месте'));
    body.push(cardText('Отмеченные уйдут вместе с шагом, остальные останутся на карте.'));
    body.push(cardList(plan.standing.map((one) => standingRow(card, one))));
  }
  const count = 1 + chosen.size + linked.length;
  const isOnGround = plan.members.some((one) => hasHeights(contentOf(active, one).patch));
  const isOfLayers = plan.members.some((one) => touchesTerrain(contentOf(active, one)));
  const blocked = isOfLayers ? LAYERS_NOTE : listsBlock(active, opsOfExclusion(plan.members));
  const go = count > 1 ? `Исключить шаги: ${count}` : 'Исключить';
  const run = () => finishCard(() => excludeSteps(step, plan.members), isOnGround);
  return {body, go, blocked, run};
}

function standingRow(card, step) {
  const {chosen} = card;
  return markedInput('checkbox', `step${step.id}`, labelElement(stepLabel(active, step)), {
    isChecked: chosen.has(step),
    onChange() {
      if (!chosen.delete(step)) chosen.add(step);
      renderCard();
    },
  });
}

/** What taking the steps out does with the records, the last step first. @returns {RecordOp[]} */
const opsOfExclusion = (members) =>
  [...members].reverse().flatMap((one) => contentOf(active, one).ops.map(turnedBack));
/** Asked before the step begins: a list that would not fit stops the change while nothing is lost. */
function mayJoinLists(ops) {
  const reason = listsBlock(active, ops);
  if (reason) showBlock(null, {reason});
  return !reason;
}

/** One new step puts the members back; the earlier steps stay in the list as they are. */
function excludeSteps(step, members) {
  if (!mayJoinLists(opsOfExclusion(members))) return;
  const of = stepLabel(active, step);
  // read before the new step begins: at the limit it takes the content of the oldest one away
  const contents = members.map((one) => contentOf(active, one)).reverse();
  const hasStyle = contents.some(({patch}) => patch.style);
  pushUndo({
    name: 'Исключено:',
    of,
    hasStyle,
    excludes: members.map(({id}) => id),
    isOnGround: true,
  });
  changeByHistory((doc) => contents.forEach((content) => takeStepOut(doc, content)), sameRecord);
}

/* ---------- what differs in the objects ---------- */

/** How many objects of every kind another state of the map has more, less or different. */
function kindRows(ops) {
  const kinds = new Map();
  for (const op of ops) {
    const counts = kinds.get(kindOfOp(op)) || {added: 0, removed: 0, changed: 0};
    counts[op.from === null ? 'added' : op.to === null ? 'removed' : 'changed']++;
    kinds.set(kindOfOp(op), counts);
  }
  return [...kinds].map(([kind, {added, removed, changed}]) => {
    const pieces = [{text: `${tr(kind)}:`}];
    if (added) pieces.push({text: `ещё ${added}`});
    if (removed) pieces.push({text: `нет ${removed}`});
    if (changed) pieces.push({text: `другие ${changed}`});
    return labelElement(pieces);
  });
}

/* ---------- merging ---------- */

function previewMerge(branch) {
  if (!historyOf().branches.includes(branch) || !mayChangeHistory()) return;
  saveActive();
  const plan = planMerge(active, branch);
  const {records, ground, places} = plan;
  const ops = [...records.auto, ...records.shared.map(({op}) => op)];
  const markOf = (flag) => (flag & ASKED ? MARK.strong : flag & TAKEN ? MARK.faint : 0);
  markOnMap((i) => markOf(ground.flags[i]), ops);
  const shared = places.slice(1).sort((a, b) => b.cells - a.cells);
  openCard({kind: 'merge', branch, plan, questions: mergeQuestions(plan, shared)}, 'Объединение');
}

/** Everything both sides have changed, as questions; `parts` get the chosen side. */
function mergeQuestions({records, style}, shared) {
  const questions = shared.slice(0, MAX_PLACES).map((place, k) => ({
    label: [{text: `Земля, место ${k + 1}, точек: ${place.cells}`}],
    parts: [place],
  }));
  const rest = shared.slice(MAX_PLACES);
  if (rest.length) {
    const cells = rest.reduce((sum, place) => sum + place.cells, 0);
    const text = `Остальные места: ${rest.length}, точек: ${cells}`;
    questions.push({label: [{text}], parts: rest});
  }
  for (const part of records.shared) {
    const name = part.op.key ? '' : nameIn(part.base);
    const label = [{text: kindOfOp(part.op)}];
    if (name) label.push({text: name, isUser: true});
    questions.push({label, parts: [part]});
  }
  if (style?.isShared) questions.push({label: [{text: 'Стиль карты'}], parts: [style]});
  return questions;
}

const setSide = ({parts}, side) => {
  for (const part of parts) part.side = side;
};

function mergeBody({branch, plan, questions}) {
  const body = [labelElement([{text: 'Взять с собой:'}, ...branchLabel(branch)])];
  const {taken, all} = plan.ground;
  const count = plan.records.auto.length;
  if (taken || count)
    body.push(cardText(`Войдёт без вопросов: точек земли ${taken}, изменений объектов ${count}.`));
  if (questions.length) {
    body.push(cardTitle('Изменено с обеих сторон'), cardText('Выберите, что оставить.'));
    if (all & ASKED) body.push(cardText(ASKED_NOTE));
    body.push(sideButtons(questions), ...questions.map(questionBox));
  } else body.push(cardText('Пересечений нет.'));
  const isOpen = questions.some(({parts}) => !parts[0].side);
  const fitting = hasLayerSteps(branch)
    ? 'В ветках менялись слои рельефа: объединить их нельзя. Перейдите на нужную ветку'
    : listsBlock(active, opsOfMerge(plan.records));
  return {
    body,
    go: 'Объединить',
    blocked: isOpen ? 'Выберите сторону для каждого пересечения' : fitting,
    run: () => finishCard(() => mergeBranch(plan), (all & HEIGHTS_MERGED) > 0),
  };
}

/** Whether either side has changed the terrain layers since the branches parted. */
function hasLayerSteps({tip}) {
  const here = newestStep();
  const depth = stepDepth(commonStep(here, tip));
  const own = [here, tip].flatMap((end) => stepsTo(end).slice(depth));
  return own.some((step) => touchesTerrain(contentOf(active, step)));
}

const ASKED_NOTE =
  'Выбор касается только мест, отмеченных ярко. Остальные правки обеих сторон останутся, даже вплотную к ним.';
const SIDES = {ours: 'Как сейчас', theirs: 'Из ветки'};

function sideButtons(questions) {
  const row = document.createElement('div');
  row.className = 'row';
  for (const [side, text] of [
    ['ours', 'Везде как сейчас'],
    ['theirs', 'Везде из ветки'],
  ]) {
    const button = document.createElement('button');
    button.className = 'btn small';
    button.textContent = text;
    button.dataset.part = `all${side}`;
    button.onclick = () => {
      for (const question of questions) setSide(question, side);
      renderCard();
    };
    row.append(button);
  }
  return row;
}

function questionBox(question, k) {
  const box = document.createElement('fieldset');
  box.className = 'sidebox';
  const legend = document.createElement('legend');
  legend.append(labelElement(question.label));
  box.append(legend);
  const [place] = question.parts;
  if (place.box) box.append(placeButton(place.box, `show${k}`));
  for (const [side, text] of Object.entries(SIDES))
    box.append(
      markedInput('radio', `${side}${k}`, document.createTextNode(text), {
        isChecked: place.side === side,
        name: `side${k}`,
        onChange() {
          setSide(question, side);
          renderCard();
        },
      }),
    );
  return box;
}

/** Brings a place of the ground into the middle of the 2D map. */
function placeButton([x0, y0, x1, y1], part) {
  const button = document.createElement('button');
  button.className = 'btn small';
  button.textContent = 'Показать';
  button.dataset.part = part;
  if (!isFlatShown()) {
    button.disabled = true;
    button.title = 'Место видно на 2D-карте';
  }
  button.onclick = () => {
    const box = cv.getBoundingClientRect();
    cam.x = box.width / 2 - ((x0 + x1) / 2) * cam.zoom;
    cam.y = box.height / 2 - ((y0 + y1) / 2) * cam.zoom;
    camMoved = true;
    needsDraw = true;
  };
  return button;
}

function mergeBranch(plan) {
  const {branch, style, records} = plan;
  if (!mayJoinLists(opsOfMerge(records))) return;
  const continues = recordsBroughtBack(records);
  pushUndo({
    name: 'Объединено:',
    of: branchLabel(branch),
    hasStyle: !!style,
    continues,
    isOnGround: true,
  });
  changeByHistory((doc) => takeBranchIn(doc, plan), sameRecord);
}
