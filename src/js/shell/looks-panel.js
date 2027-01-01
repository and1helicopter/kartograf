/* ================= The panel «Анализ и наложения»: small pictures of the map to choose from ================= */
// The tiles are made of the open map itself, a few samples each, one after the other while the panel is open.
const LOOK_TILE = {width: 84, height: 54}; // px of the picture, at a ratio of 1
const TILE_PAUSE = 30; // ms between two of them: the page stays free

/** The ground of a sample as one of the plain pictures shows it. @returns {number[]} */
function plainTileColour(id, i, light) {
  const height = elev[i] - seaLevel();
  const isSea = height < 0;
  const shade = isSea ? 1 : clamp(0.45 + 0.6 * light, 0.4, 1.25);
  const ofMap = () => {
    const k = hypsoIndex(height);
    const ground = BIOME_RGB[groundBiome(i)];
    const share = isSea ? 0 : biome[i] ? 0.7 : 0.35;
    return [0, 1, 2].map((n) => lerp(HYPSO[k + n], ground[n], share));
  };
  const colours = {
    map: ofMap,
    natural: () => (isSea ? [34, 88, 108] : NAT_RGB[groundBiome(i)]),
    relief: () => (isSea ? [70, 128, 156] : NAT_RGB[groundBiome(i)]),
    height: () => [0, 1, 2].map((n) => HB[hypsoAt(height) + n]),
    biome: () => (isSea ? [79, 134, 184] : BIOME_RGB[groundBiome(i)]),
  };
  return colours[id]().map((value) => value * shade);
}

/** Calls back for each pixel of a tile with the cell of the map under it: the middle band of the map. */
function eachTileCell(visit) {
  const {width, height} = LOOK_TILE;
  const step = N / width;
  const top = (N - height * step) / 2;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const row = Math.floor(top + (y + 0.5) * step);
      visit(row * N + Math.floor((x + 0.5) * step), (y * width + x) * 4, step);
    }
}

/** How light a cell is under a lamp in the north-west, from 0 to about 1.3. */
function tileLight(i, step) {
  const reach = Math.max(1, Math.round(step));
  const at = (k) => elev[clamp(k, 0, elev.length - 1)];
  const run = (2 * reach * mppNow()) / 2.6;
  const gx = (at(i - reach) - at(i + reach)) / run;
  const gy = (at(i - reach * N) - at(i + reach * N)) / run;
  return (-0.5 * gx - 0.5 * gy + 0.7071) / Math.sqrt(gx * gx + gy * gy + 1) / 0.7071;
}

$('looksOpen').onclick = () => openPanel('looks');

function paintTile(canvas, id) {
  const {width, height} = LOOK_TILE;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const image = context.createImageData(width, height);
  const isPlain = !isAnalysis(id);
  eachTileCell((i, o, step) => {
    const light = tileLight(i, step);
    const grey =
      elev[i] < seaLevel() ? [158, 178, 194] : Array(3).fill(236 * clamp(light, 0.5, 1.08));
    const [r, g, b] = isPlain ? plainTileColour(id, i, light) : grey;
    image.data.set([r, g, b, 255], o);
  });
  context.putImageData(image, 0, 0);
  if (isPlain) return;
  const place = {x: 0, y: (height - width) / 2, size: width};
  if (!analysisById(id).block?.()) putBaseAnalysis(context, id, place);
}

/* ---------- the tiles ---------- */

/** @param {Picture} picture */
function pictureTile({id, name, command}) {
  const tile = document.createElement('div');
  tile.className = 'looktile';
  tile.dataset.picture = id;
  const choice = document.createElement('button');
  choice.className = 'lookchoice';
  choice.dataset.command = command; // its menu pins the command
  choice.setAttribute('role', 'radio');
  const picture = document.createElement('canvas');
  picture.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.textContent = name;
  choice.append(picture, label);
  choice.onclick = () => pressPicture(id);
  const pin = document.createElement('button');
  pin.className = 'plain lookpin';
  pin.innerHTML = studioIcon('pin');
  pin.onclick = () => {
    setPinned(command, !frameLayout.pins.includes(command));
    pin.focus();
  };
  tile.append(choice, pin);
  return tile;
}
$('lookTiles').append(...PICTURES.map(pictureTile));
const lookTiles = () => [...$('lookTiles').children];
const pictureOfTile = (tile) => pictureById(tile.dataset.picture);

function pressPicture(id) {
  const block = blockAwayFromHome() || pictureBlock(id);
  if (block) showBlock(null, block);
  else choosePicture(id);
}

/** One tile takes the Tab key, the arrows go along them: a choice of one, like radio buttons. */
$('lookTiles').addEventListener('keydown', (e) => {
  const step = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key];
  if (!step || !e.target.matches('.lookchoice')) return;
  e.preventDefault();
  const choices = lookTiles()
    .filter((tile) => !tile.hidden)
    .map((tile) => tile.querySelector('.lookchoice'));
  const at = choices.indexOf(e.target);
  choices[(at + step + choices.length) % choices.length].focus();
});

/** @type {Map<string, string>} what the small picture of each tile was made from */
const paintedTiles = new Map();
let tileTimer = 0;
const tileKey = () =>
  [editVer, active.id, N, STYLE.id, rivers.length, active.caves?.length].join(':');

/** Paints the next tile that is out of date. The dear ones are made while nobody waits for them. */
function paintNextTile() {
  tileTimer = 0;
  if (!isPanelShown('looks') || !active || inSketch()) return;
  const key = stroke ? '' : tileKey();
  const next = lookTiles().find((tile) => {
    const {id} = pictureOfTile(tile);
    return !tile.hidden && id !== GEOLOGY.id && paintedTiles.get(id) !== key;
  });
  if (next && key) {
    const {id} = pictureOfTile(next);
    paintTile(next.querySelector('canvas'), id);
    paintedTiles.set(id, tileKey());
  }
  if (next) tileTimer = setTimeout(paintNextTile, stroke ? 500 : TILE_PAUSE);
}

function syncPictureTile(tile) {
  const {id, name, command, views} = pictureOfTile(tile);
  const viewId = layerView();
  setHidden(tile, !views.includes(viewId));
  const [choice, pin] = tile.children;
  const isChosen = pictureOf(viewId) === id;
  const block = pictureBlock(id);
  setAttribute(choice, 'aria-checked', String(isChosen));
  setAttribute(choice, 'aria-disabled', String(!!block));
  const {desc = ''} = analysisById(id) || COMMANDS.get(command);
  setAttribute(choice, 'title', [desc, block?.reason].filter(Boolean).map(tr).join('\n'));
  const isPinned = frameLayout.pins.includes(command);
  setAttribute(pin, 'aria-pressed', String(isPinned));
  const does = tr(isPinned ? 'Открепить' : 'Закрепить на полосе инструментов');
  setAttribute(pin, 'title', does);
  setAttribute(pin, 'aria-label', `${does}: ${tr(name)}`);
}

/** The panel always speaks about the active view: each has a choice of its own. */
function syncLooksPanel() {
  if (!active || !isPanelShown('looks')) return;
  const viewId = layerView();
  setText($('looksView'), VIEW_NAMES[viewId]);
  for (const tile of lookTiles()) syncPictureTile(tile);
  const chosen = lookTiles().find((tile) => pictureOfTile(tile).id === pictureOf(viewId));
  for (const tile of lookTiles())
    tile.firstElementChild.tabIndex = tile === (chosen || lookTiles()[0]) ? 0 : -1;
  syncOverlayRows();
  syncLookList();
  syncToolReveals();
  tileTimer ||= setTimeout(paintNextTile, TILE_PAUSE);
}
