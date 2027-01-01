/* ================= Panel «Узлы»: the same recipe as nodes and lines between them ================= */
// The list «Этапы» and the nodes change one and the same `ops`; only the places of the nodes belong to this panel.
const NODE_WIDTH = 150;
const NODE_PORT_Y = 17; // px from the top of a node to its ports
const NODE_STEP = 10; // px of one press on an arrow
const NODE_RESULT_SIDE = 180;
const SVG_SPACE = 'http://www.w3.org/2000/svg';
let pickedNodeId = '';
let linkFrom = ''; // id of the node whose output waits for an input

const isNodesShown = () => isPanelShown('nodes');
function openNodes() {
  if (!isHome()) switchSpace('map');
  openPanel('nodes');
  renderGeneration();
  needsDraw = true;
}

function fillNodes() {
  const recipe = openRecipe();
  if (!stageById(recipe, pickedNodeId)) pickedNodeId = '';
  if (!stageById(recipe, linkFrom)) linkFrom = '';
  const [{scrollLeft, scrollTop} = {scrollLeft: 0, scrollTop: 0}] =
    $('nodesBody').getElementsByClassName('nodesheet');
  const sheet = nodeSheet(recipe);
  refillBox($('nodesBody'), [
    nodesHead(recipe),
    sheet,
    buildPart('div', {className: 'nodefoot'}, nodeSettings(recipe), nodesResult()),
  ]);
  Object.assign(sheet, {scrollLeft, scrollTop});
}

function nodesHead(recipe) {
  const block = countBlock();
  const count = partButton('Посчитать вариант', () => countVariant(), {
    className: 'btn small primary',
  });
  if (block) {
    count.setAttribute('aria-disabled', 'true');
    count.title = block.reason;
  }
  const head = buildPart(
    'div',
    {className: 'stack'},
    buildPart(
      'div',
      {className: 'props-actions'},
      namePart(recipe.name, 'b'),
      count,
      partButton('К списку этапов', openGeneration),
      addStageField(recipe),
    ),
  );
  const state = linkFrom
    ? 'Выберите вход узла, куда передать результат. Повторный щелчок по выходу отменяет.'
    : 'Соедините выход справа со входом слева: перетащите или щёлкните по очереди.';
  head.append(partHint(state));
  if (block) head.append(partHint(block.reason));
  return head;
}

/* ---------- the sheet ---------- */

function nodeSheet(recipe) {
  const width = Math.max(...recipe.ops.map(({x}) => x)) + NODE_WIDTH + 40;
  const height = Math.max(...recipe.ops.map(({y}) => y)) + 110;
  const links = document.createElementNS(SVG_SPACE, 'svg');
  links.setAttribute('width', width);
  links.setAttribute('height', height);
  links.setAttribute('aria-hidden', 'true');
  const plane = buildPart(
    'div',
    {className: 'nodeplane'},
    ...recipe.ops.map((op) => nodeBox(recipe, op)),
  );
  plane.style.width = `${width}px`;
  plane.style.height = `${height}px`;
  plane.prepend(links);
  drawNodeLinks(links, recipe.ops);
  return buildPart(
    'div',
    {className: 'nodesheet', role: 'group', aria: {label: 'Узлы рецепта'}},
    plane,
  );
}

const linkPath = (x0, y0, x1, y1) => {
  const bend = Math.max(30, Math.abs(x1 - x0) / 2);
  return `M${x0} ${y0}C${x0 + bend} ${y0} ${x1 - bend} ${y1} ${x1} ${y1}`;
};
function drawNodeLinks(svg, ops, loose = null) {
  const lines = ops
    .filter(({input}) => input)
    .map((op) => {
      const from = ops.find(({id}) => id === op.input);
      return linkPath(from.x + NODE_WIDTH, from.y + NODE_PORT_Y, op.x, op.y + NODE_PORT_Y);
    });
  if (loose) lines.push(linkPath(...loose));
  svg.replaceChildren(
    ...lines.map((d, k) => {
      const path = document.createElementNS(SVG_SPACE, 'path');
      path.setAttribute('d', d);
      if (loose && k === lines.length - 1) path.classList.add('loose');
      return path;
    }),
  );
}

function nodeBox(recipe, op) {
  const {takes, gives, category} = GEN_KINDS[op.kind];
  const name = opName(op);
  const head = buildPart('button', {
    ...{className: 'nodehead', textContent: name, title: 'Перетащите узел или двигайте стрелками'},
    aria: {pressed: String(op.id === pickedNodeId)},
  });
  const box = buildPart('div', {
    className: `node ${op.mode}${op.id === pickedNodeId ? ' picked' : ''}`,
    data: {node: op.id},
  });
  box.style.left = `${op.x}px`;
  box.style.top = `${op.y}px`;
  if (takes) box.append(nodePort(recipe, op, 'in'));
  box.append(head);
  if (gives) box.append(nodePort(recipe, op, 'out'));
  const state = category ? GEN_MODES[op.mode] : 'Источник';
  box.append(buildPart('small', {textContent: takes && !op.input ? 'Не подключён' : state}));
  head.onclick = () => {
    pickedNodeId = op.id;
    renderGeneration();
  };
  head.onkeydown = (e) => nudgeNode(e, recipe, op);
  head.onpointerdown = (e) => dragNode(e, recipe, op);
  return box;
}

const nodePlace = (v) => clamp(Math.round(v), 0, NODE_SPACE);
function nudgeNode(e, recipe, op) {
  const way = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
  if (!way) return;
  e.preventDefault();
  e.stopPropagation(); // the map would move
  const [x, y] = [op.x + way[0] * NODE_STEP, op.y + way[1] * NODE_STEP].map(nodePlace);
  changeOps(changedOp(recipe, op.id, {x, y}));
}
function dragNode(e, recipe, op) {
  if (e.button) return;
  const head = e.currentTarget;
  const box = head.parentElement;
  const svg = box.parentElement.firstElementChild;
  const from = {x: e.clientX, y: e.clientY};
  let place = null;
  head.setPointerCapture(e.pointerId);
  head.onpointermove = (move) => {
    const [dx, dy] = [move.clientX - from.x, move.clientY - from.y];
    if (!place && Math.hypot(dx, dy) < 4) return;
    place = {x: nodePlace(op.x + dx), y: nodePlace(op.y + dy)};
    box.style.left = `${place.x}px`;
    box.style.top = `${place.y}px`;
    drawNodeLinks(svg, changedOp(recipe, op.id, place));
  };
  head.onlostpointercapture = () => {
    head.onpointermove = head.onlostpointercapture = null;
    if (place) changeOps(changedOp(recipe, op.id, place));
  };
}

/* ---------- connecting ---------- */

function nodePort(recipe, op, side) {
  const title = side === 'in' ? 'Вход' : 'Выход';
  const port = buildPart('button', {
    ...{className: `port ${side}${linkFrom === op.id && side === 'out' ? ' on' : ''}`, title},
    ...{data: {port: side}, aria: {label: `${tr(title)}: ${tr(opName(op))}`}},
  });
  if (side === 'in') port.onclick = () => linkFrom && joinNodes(recipe, linkFrom, op.id);
  else {
    port.onclick = () => {
      linkFrom = linkFrom === op.id ? '' : op.id;
      renderGeneration();
    };
    port.onpointerdown = (e) => dragLink(e, recipe, op);
  }
  return port;
}
function dragLink(e, recipe, op) {
  if (e.button) return;
  const port = e.currentTarget;
  const plane = port.closest('.nodeplane');
  const svg = plane.firstElementChild;
  port.setPointerCapture(e.pointerId);
  let isMoved = false;
  port.onpointermove = ({clientX, clientY}) => {
    if (!isMoved && Math.hypot(clientX - e.clientX, clientY - e.clientY) < 4) return;
    isMoved = true;
    const {left, top} = plane.getBoundingClientRect();
    const start = [op.x + NODE_WIDTH, op.y + NODE_PORT_Y];
    drawNodeLinks(svg, recipe.ops, [...start, clientX - left, clientY - top]);
  };
  port.onpointerup = ({clientX, clientY}) => {
    port.onpointermove = port.onpointerup = null;
    if (!isMoved) return;
    port.onclick = null; // a drag that ends over its own output is not a press
    const target = port.ownerDocument.elementFromPoint(clientX, clientY)?.closest('[data-node]');
    if (target && target.dataset.node !== op.id) joinNodes(recipe, op.id, target.dataset.node);
    else renderGeneration();
  };
}
/** Connects two nodes, or says why they do not fit. */
function joinNodes(recipe, fromId, toId) {
  const [from, to] = [stageById(recipe, fromId), stageById(recipe, toId)];
  linkFrom = '';
  const reason = connectBlock(recipe, from, to);
  if (reason) {
    showBlock(null, {reason});
    renderGeneration();
  } else changeOps(connectOps(recipe, from, to));
}

/* ---------- below the sheet ---------- */

function nodeSettings(recipe) {
  const op = stageById(recipe, pickedNodeId);
  if (!op) return partSection('Узел', partHint('Выберите узел, чтобы настроить его.'));
  const {category} = GEN_KINDS[op.kind];
  const actions = buildPart('div', {className: 'props-actions'});
  if (op.input) {
    const loose = withoutFields(op, 'input');
    const cut = () => changeOps(recipe.ops.map((one) => (one === op ? loose : one)));
    actions.append(partButton('Отсоединить вход', cut));
  }
  if (op.kind !== 'sketch')
    actions.append(partButton('Убрать узел', () => changeOps(withoutOp(recipe, op))));
  return partSection(
    opName(op),
    ...(category ? [genField('Режим', modeSelect(recipe, op))] : []),
    ...paramFields(recipe, op),
    actions,
  );
}

/** The result stands beside the nodes: the shown variant here, and the same one over the map. */
function nodesResult() {
  const variant = shownVariant();
  if (!variant)
    return partSection(
      'Результат',
      partHint('Посчитайте вариант: он появится здесь и на 2D-карте.'),
    );
  const picture = buildPart('canvas', {width: NODE_RESULT_SIDE, height: NODE_RESULT_SIDE});
  picture.setAttribute('role', 'img');
  picture.setAttribute('aria-label', 'Показанный вариант');
  paintVariantPicture(picture, variant);
  return partSection(
    'Результат',
    picture,
    namePart(variantNote(variant.id)?.name || ''),
    partButton('Решить, что принять', () => {
      openGenParts.add('review');
      openGeneration();
    }),
  );
}
