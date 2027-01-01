/* ================= «Анализ и наложения»: the overlays of the active view, the upper one first ================= */
// The eye in «Слои» and a row here are one state: a row is there while the overlay is chosen in the view.

const chosenOverlays = (viewId) =>
  overlaysOf(viewId)
    .filter(({id}) => isLayerChosen(id, viewId))
    .reverse();

function overlayRow({id, name}) {
  const row = document.createElement('li');
  row.dataset.overlay = id;
  const title = document.createElement('span');
  title.className = 'overlayname';
  title.textContent = name;
  const share = document.createElement('output');
  const slider = document.createElement('input');
  Object.assign(slider, {type: 'range', min: OPACITY_LIMITS[0] * 100, max: 100, step: 5});
  slider.setAttribute('aria-label', `${tr('Непрозрачность')}: ${tr(name)}`);
  slider.oninput = () => setOverlayOpacity(id, layerView(), slider.value / 100);
  const button = (icon, text, run) => {
    const made = iconButton('panebtn', icon, text);
    made.tabIndex = 0;
    made.onclick = run;
    return made;
  };
  const moving = (step) => () => {
    moveOverlay(id, layerView(), step);
    const own = $('overlayRows').querySelector(`[data-overlay="${id}"]`);
    const buttons = [...own.querySelectorAll('.overlaymove')];
    const [wanted, other] = step > 0 ? buttons : buttons.reverse();
    (wanted.disabled ? other : wanted).focus();
  };
  const [up, down] = [button('up', 'Выше', moving(1)), button('down', 'Ниже', moving(-1))];
  for (const one of [up, down]) one.classList.add('overlaymove');
  const remove = button('close', 'Убрать наложение', () => {
    setLayerShown(id, layerView(), false);
    $('overlayAdd').focus();
  });
  row.append(title, share, up, down, remove, slider);
  return row;
}

/** @returns {MenuItem[]} the overlays that the view does not have yet */
const overlayItems = () =>
  overlaysOf(layerView())
    .filter(({id}) => !isLayerChosen(id, layerView()))
    .map(({id, name, note}) => ({label: name, note, run: () => addOverlay(id)}));
/** A new one lies on top. */
function addOverlay(id) {
  const viewId = layerView();
  const order = overlaysOf(viewId).map((layer) => layer.id);
  layerSights[viewId].overlayOrder = [...order.filter((one) => one !== id), id];
  setLayerShown(id, viewId, true);
}

function syncOverlayRows() {
  const viewId = layerView();
  const chosen = chosenOverlays(viewId);
  const list = $('overlayRows');
  const key = chosen.map(({id}) => id).join();
  if (list.dataset.shown !== key) {
    list.dataset.shown = key;
    list.replaceChildren(...chosen.map(overlayRow));
  }
  chosen.forEach(({id}, k) => {
    const row = list.children[k];
    const percent = Math.round(overlayOpacity(id, viewId) * 100);
    const slider = row.querySelector('input');
    if (Number(slider.value) !== percent) slider.value = percent;
    const filled = ((percent - slider.min) / (slider.max - slider.min)) * 100;
    slider.style.setProperty('--filled', `${filled}%`);
    setText(row.querySelector('output'), `${percent} %`);
    const [up, down] = row.querySelectorAll('.overlaymove');
    up.disabled = k === 0;
    down.disabled = k === chosen.length - 1;
  });
  setHidden(list, !chosen.length);
  setHidden($('overlayNone'), chosen.length > 0);
  setHidden($('overlayHidden'), !chosen.length || canDrawOverlays(viewId));
  $('overlayAdd').disabled = chosen.length === overlaysOf(viewId).length;
}

$('overlayAdd').onclick = () => toggleMenu($('overlayAdd'), overlayItems());
$('overlayShow').onclick = () => {
  setScenePicture(v3.picture);
  $('overlayAdd').focus();
};
