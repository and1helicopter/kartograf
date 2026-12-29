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
};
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
  $('newAbout').textContent = templateCards.find((card) => card.dataset.tpl === id).title;
  syncTemplatePicture();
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
};
/** @param {{isKeptShown?: boolean}} [options] whether to go straight to the maps kept earlier */
async function openNewWorld({isKeptShown = false} = {}) {
  $('newName').value = tr('Новый мир');
  $('newKm').value = docs.world ? docs.world.km : 40;
  $('prevRow').hidden = true;
  chooseTemplate(newTpl);
  openModal('newModal');
  await renderKept();
  if (!isKeptShown) return;
  const isEmpty = $('prevRow').hidden;
  if (isEmpty) toast('Прошлых карт пока нет');
  else {
    $('prevRow').scrollIntoView();
    $('keptList').querySelector('button').focus();
  }
}
// the maps replaced earlier and kept in this browser: open one (the current map takes its place) or drop it
async function renderKept() {
  const list = await keptList(),
    box = $('keptList');
  box.innerHTML = '';
  $('prevRow').hidden = !list.length;
  for (const e of list) {
    const el = document.createElement('div');
    el.className = 'reg';
    el.innerHTML =
      '<b data-noi18n></b><button class="btn small" data-kopen>Открыть</button><button class="btn small danger" data-kdel aria-label="Удалить из списка">✕</button><small data-noi18n></small>';
    el.querySelector('b').textContent = e.name;
    el.querySelector('small').textContent =
      new Date(e.at).toLocaleString(lang() === 'en' ? 'en-GB' : 'ru-RU', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }) + (e.N ? ` · ${e.N}²` : '');
    el.querySelector('[data-kopen]').onclick = async () => {
      closeModals();
      await openKept(e.key);
    };
    el.querySelector('[data-kdel]').onclick = async () => {
      await dropKept(e.key);
      renderKept();
    };
    box.appendChild(el);
  }
}
$('newCreate').onclick = async () => {
  const size = +$('newSize').value,
    km = clamp(+$('newKm').value || 40, 0.5, 5000),
    seed = clamp(+$('newSeed').value || 1, 1, 999999),
    name = $('newName').value || 'Новый мир';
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
  if (newTpl === 'sketch') {
    closeModals();
    newSketchWorld(size, km, seed, name);
    return;
  }
  if (img && !hm) {
    closeModals();
    await runColorImage(img, size, km, seed, name);
    return;
  }
  const W = newDoc('world');
  Object.assign(W, {name, N: size, km, seed, latN: 55, latS: 40});
  active = null;
  mirror(W);
  if (hm) {
    elev = hm;
    biome = new Uint8Array(N * N);
  } else generate(newTpl, seed);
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
  docs.world = W;
  docs.regions = [];
  active = null;
  activate(W);
  $('banner').hidden = true;
  closeModals();
  scheduleSave();
  toast('Карта создана');
};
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
