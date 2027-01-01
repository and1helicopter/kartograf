/* ================= New world (dialog) ================= */
// Pictures of what each choice creates, made by tools/make-template-pictures.js.
const TEMPLATE_PICTURES = {
  continent: /*@inline:assets/templates/continent.webp*/ '',
  archipelago: /*@inline:assets/templates/archipelago.webp*/ '',
  plain: /*@inline:assets/templates/plain.webp*/ '',
  ocean: /*@inline:assets/templates/ocean.webp*/ '',
  sketch: /*@inline:assets/templates/sketch.webp*/ '',
  image: /*@inline:assets/templates/image.webp*/ '',
  island: /*@inline:assets/templates/island.webp*/ '',
  rings: /*@inline:assets/templates/rings.webp*/ '',
  georgia: /*@inline:assets/templates/georgia.webp*/ '',
  blank: svgPicture(
    '<path fill="#b9c98f" d="M0 0h40v40H0z"/><path stroke="#8fa263" stroke-dasharray="2 2" d="M0 20h40M20 0v40"/>',
  ),
  openSketch: svgPicture(
    '<path fill="#f3ead2" d="M0 0h40v40H0z"/><path fill="#d8d3a4" stroke="#4d5b3c" d="M8 14q8-9 19-4t5 18q-9 7-19 2T8 14z"/><path fill="none" stroke="#7a5a3a" stroke-width="2" d="M14 15l4-4 4 5 4-3"/>',
  ),
};
/** A picture that is drawn here instead of being kept as a file. */
function svgPicture(content) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 40 40">${content}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
const BLANK_HEIGHT = 50; // metres above the sea of a map that starts as flat land
// these come with their own name, size and grid
const READY_EXAMPLES = ['island', 'rings', 'georgia'];
const templateCards = [...$('tplOpts').querySelectorAll('.opt')];
let newTpl = 'continent';
let chosenPicture = ''; // the object URL of the picture chosen by the user

for (const card of templateCards) {
  card.querySelector('img').src = TEMPLATE_PICTURES[card.dataset.tpl];
  card.onclick = () => chooseTemplate(card.dataset.tpl);
}

function chooseTemplate(id) {
  newTpl = id;
  for (const card of templateCards) {
    card.setAttribute('aria-pressed', String(card.dataset.tpl === id));
  }
  $('imgFields').hidden = id !== 'image';
  $('newGrid').hidden = READY_EXAMPLES.includes(id);
  syncNewSea();
  $('newAbout').textContent = templateCards.find((card) => card.dataset.tpl === id).title;
  syncTemplatePicture();
}

/** A coloured picture makes its own coast at 0 m, so it takes no level. */
function syncNewSea() {
  setHidden($('newSeaField'), newTpl === 'image' && $('imgMode').value !== 'height');
}

/** The large picture: what the choice creates, or the file chosen for «Из картинки». */
function syncTemplatePicture() {
  const isOwn = newTpl === 'image' && chosenPicture;
  $('newPicture').src = isOwn ? chosenPicture : TEMPLATE_PICTURES[newTpl];
}
// a file that is not a picture leaves the example in its place; «Создать» then says so
$('newPicture').onerror = () => {
  if ($('newPicture').src === chosenPicture) $('newPicture').src = TEMPLATE_PICTURES.image;
};
$('imgFile').onchange = () => {
  URL.revokeObjectURL(chosenPicture);
  const file = $('imgFile').files[0];
  chosenPicture = file ? URL.createObjectURL(file) : '';
  syncTemplatePicture();
};
$('imgMode').onchange = () => {
  const hm = $('imgMode').value === 'height';
  document.querySelectorAll('.hmOnly').forEach((el) => (el.hidden = !hm));
  $('imgHint').hidden = hm;
  syncNewSea();
};
function openNewWorld() {
  $('newName').value = tr('Новый мир');
  $('newKm').value = docs.world ? docs.world.km : 40;
  const card = templateCards.find(({dataset}) => dataset.tpl === 'openSketch');
  card.disabled = !active || isSketchEmpty(sketch);
  card.title = card.disabled
    ? 'У открытой карты нет эскиза'
    : 'Новый пустой мир с эскизом и рецептами открытой карты';
  chooseTemplate(card.disabled && newTpl === 'openSketch' ? 'continent' : newTpl);
  openModal('newModal');
}
$('newCreate').onclick = async () => {
  const size = +$('newSize').value,
    km = clamp(+$('newKm').value || 40, 0.5, 5000),
    seed = clamp(+$('newSeed').value || 1, 1, 999999),
    name = $('newName').value || 'Новый мир',
    sea = clamp(+$('newSea').value || 0, -H_MAX, H_MAX);
  const carried = newTpl === 'openSketch' ? carriedSketch(size) : null;
  const img = newTpl === 'image' ? $('imgFile').files[0] : null;
  if (newTpl === 'image' && !img) {
    toast('Выберите картинку');
    return;
  }
  // a height map is read before anything is replaced, so a picture that fails to load leaves the open map as it was
  let hm = null;
  if (img && $('imgMode').value === 'height') {
    try {
      hm = await heightsFromImage(img, size, +$('imgMin').value, +$('imgMax').value);
    } catch {
      toast('Не удалось прочитать картинку');
      return;
    }
  }
  if (!(await replaceOk())) return;
  if (newTpl === 'island') {
    closeModals();
    await runIslandDemo();
    return;
  }
  if (newTpl === 'rings') {
    closeModals();
    await runRingsWorld();
    return;
  }
  if (newTpl === 'georgia') {
    closeModals();
    newGeorgiaSketch();
    return;
  }
  if (newTpl === 'sketch' || carried) {
    closeModals();
    newSketchWorld(size, km, seed, name, {sea, ...carried});
    return;
  }
  if (img && !hm) {
    closeModals();
    await runColorImage(img, size, km, seed, name);
    return;
  }
  const W = newDoc('world');
  Object.assign(W, {name, N: size, km, seed, latN: 55, latS: 40, ...(sea && {seaLevel: sea})});
  active = null;
  mirror(W);
  if (hm) {
    elev = hm;
    biome = new Uint8Array(N * N);
  } else if (newTpl === 'blank') {
    elev = new Float32Array(N * N).fill(sea + BLANK_HEIGHT);
    biome = new Uint8Array(N * N);
  } else {
    generate(newTpl, seed);
    if (sea) elev = elev.map((height) => clamp(height + sea, -H_MAX, H_MAX)); // the coast stays where it was
  }
  rivers = [];
  roads = [];
  pois = [];
  cliffs = [];
  canyons = [];
  plots = [];
  zones = [];
  towns = [];
  proposals = [];
  sketch = null;
  saveActive();
  if (newTpl === 'blank') W.genBaseline = baselineOfBlank(W);
  docs.world = W;
  docs.regions = [];
  active = null;
  activate(W);
  $('banner').hidden = true;
  closeModals();
  scheduleSave();
  toast('Карта создана');
};
/**
 * The sketch and the recipes of the open map for a new world with a grid of `size`. It is a copy: links with the objects
 * of the old map and its variants are left behind.
 */
function carriedSketch(size) {
  const copy = structuredClone(sketch);
  for (const {element} of sketchRefs(copy))
    for (const field of ['links', 'isLinkOff', 'worldShape']) delete element[field];
  scaleSketch(copy, size / N);
  const {generation} = active;
  return {
    sketch: {...copy, stage: 'sketch'},
    generation: generation && {...structuredClone(generation), variants: [], shields: []},
  };
}
async function heightsFromImage(file, size, hmin, hmax) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = url;
    });
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, size, size);
    const d = g.getImageData(0, 0, size, size).data;
    const out = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) {
      const v = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
      out[i] = lerp(hmin, hmax, v);
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
