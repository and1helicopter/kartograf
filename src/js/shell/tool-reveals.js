/* ================= What each tool shows while it is in hand: a setting of the person, kept by the browser ================= */
// A tool uncovers the layers it works in, see layer-reveal.js. Here the person says how, and what else helps in the work:
// slopes under a road, for example. The own choice of the layers is never written.
const TOOL_REVEAL_KEY = 'kartograf.toolReveals';
/** What becomes of a hidden layer of the tool. @type {Object<string, string>} */
const HIDDEN_LAYER_WAYS = {
  show: 'Показать, пока инструмент в руках',
  pale: 'Показать бледным',
  edit: 'Показать после первой правки',
};
const USUAL_REVEAL = {hidden: 'show', extra: []};
/** The tools of the 2D map that change or draw something. */
const REVEALING_TOOLS = TOOLS.filter(
  ({id, tab: group}) => group !== 'sketch' && !['select', 'hand'].includes(id),
);

/** @typedef {{hidden: string, extra: string[]}} ToolReveal `extra`: ids of layers of the 2D map */

/** @returns {Object<string, ToolReveal>} only the tools that differ from the usual way */
function readToolReveals(raw) {
  const known = REVEALING_TOOLS.filter(({id}) => asObject(raw)[id]).map(({id}) => {
    const {hidden, extra} = asObject(raw[id]);
    return [
      id,
      {
        hidden: HIDDEN_LAYER_WAYS[hidden] ? hidden : USUAL_REVEAL.hidden,
        extra: readLayerIds(extra, (layer) => canShowLayer(layer, 'map')),
      },
    ];
  });
  return Object.fromEntries(known);
}
function loadToolReveals() {
  try {
    return readToolReveals(JSON.parse(localStorage.getItem(TOOL_REVEAL_KEY)));
  } catch {
    return {}; // blocked storage or a broken record
  }
}
let toolReveals = loadToolReveals();
const toolReveal = (id) => toolReveals[id] || USUAL_REVEAL;

/** @param {string} id of a tool @param {?ToolReveal} way null: the usual one */
function setToolReveal(id, way) {
  const {[id]: old, ...others} = toolReveals;
  toolReveals = way ? {...others, [id]: way} : others;
  try {
    localStorage.setItem(TOOL_REVEAL_KEY, JSON.stringify(toolReveals));
  } catch {
    // without storage the choice lasts until the page is closed
  }
  layersChanged();
}

/* ---------- what follows from it ---------- */

/** The tool of the 2D map and the step of the history at which it was taken. */
let handStart = {tool: '', doc: null, step: null};
function noteToolInHand() {
  const {tool: inHand} = workOf('map');
  if (handStart.tool === inHand && handStart.doc === active) return;
  handStart = {tool: inHand, doc: active, step: historyOf().at};
}
const hasEditedInHand = (id) =>
  handStart.tool === id && handStart.doc === active && handStart.step !== historyOf().at;

/** Whether the tool in hand shows a layer of the 2D map. */
function isShownByTool(id, work) {
  const {hidden, extra} = toolReveal(work.tool);
  if (extra.includes(id)) return true;
  if (!toolLayers(work).includes(id)) return false;
  return hidden !== 'edit' || hasEditedInHand(work.tool); // what has just been made must not stay unseen
}
/** A hidden layer that the 2D map draws pale because the tool asks for it so. */
function isShownPale(id) {
  const work = workOf('map');
  return (
    toolReveal(work.tool).hidden === 'pale' &&
    toolLayers(work).includes(id) &&
    !isLayerChosen(id, 'map')
  );
}

/* ---------- its part of «Анализ и наложения» ---------- */

$('revealTool').append(...REVEALING_TOOLS.map(({id, name}) => new Option(name, id)));
$('revealHidden').append(
  ...Object.entries(HIDDEN_LAYER_WAYS).map(([id, name]) => new Option(name, id)),
);

/** The layers of a tool whatever part of the interface is open. */
const layersOfTool = (id) =>
  id === 'poi' ? ['natureOn', 'showStruct', 'signsOn', 'namesOn'] : TOOL_LAYERS[id] || [];

/** @returns {MenuItem[]} */
function extraLayerItems() {
  const id = $('revealTool').value;
  const way = toolReveal(id);
  const own = layersOfTool(id);
  return layersOf('map')
    .filter((layer) => !own.includes(layer.id) && !isLayerMissing(layer.id))
    .map((layer) => {
      const isIn = way.extra.includes(layer.id);
      const extra = isIn ? way.extra.filter((one) => one !== layer.id) : [...way.extra, layer.id];
      return {
        ...{label: layer.name, isChecked: isIn, isToggle: true},
        run: () => setToolReveal(id, {...way, extra}),
      };
    });
}

let revealToolShown = ''; // the tool in hand that the list has followed last
function syncToolReveals() {
  const {tool: inHand} = workOf('map');
  if (inHand !== revealToolShown) {
    revealToolShown = inHand;
    if (REVEALING_TOOLS.some(({id}) => id === inHand)) $('revealTool').value = inHand;
  }
  const id = $('revealTool').value;
  const way = toolReveal(id);
  const own = layersOfTool(id);
  const canBePale = own.some((layer) => layerById(layer).canDim);
  $('revealHidden').value = way.hidden;
  $('revealHidden').disabled = !own.length;
  $('revealHidden').querySelector('[value="pale"]').disabled = !canBePale;
  const note =
    (!own.length && 'У этого инструмента нет своего слоя') ||
    (!canBePale && 'Вода рисуется вместе с рельефом и не бывает бледной') ||
    '';
  setText($('revealNote'), note);
  setHidden($('revealNote'), !note);
  const names = way.extra.map((layer) => tr(layerById(layer).name));
  setText($('revealExtra'), names.length ? `${tr('Ещё')}: ${names.join(', ')}` : 'Больше ничего');
  setHidden($('revealReset'), !toolReveals[id]);
}

$('revealTool').onchange = syncToolReveals;
$('revealHidden').onchange = ({target}) => {
  const id = $('revealTool').value;
  setToolReveal(id, {...toolReveal(id), hidden: target.value});
};
$('revealAdd').onclick = () => toggleMenu($('revealAdd'), extraLayerItems());
$('revealReset').onclick = () => {
  setToolReveal($('revealTool').value, null);
  $('revealTool').focus(); // the button goes away
};
