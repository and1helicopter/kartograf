/* ================= Appearance: choosing the style of the world, with a look before it is taken ================= */
// A card only tries a style on: 3D shows it, while the project, its history and the 2D map do not know of it. «Применить»
// takes it in one step. Escape, another map or the start of any edit puts the former style back.

/** @type {?object} the style whose card has been pressed and that is not the style of the project */
let pickedStyle = null;

/** Built-in styles, then the saved ones, then the one of the project when it is neither. */
function styleChoices() {
  const choices = [...STYLE_ORDER.map((id) => ({id})), ...styleLib()].map(styleResolve);
  const own = committedStyle();
  return choices.some(({id}) => id === own.id) ? choices : [...choices, own];
}
const pinnedIds = () => worldLook().pins || [];

function pickStyle(style) {
  const isOpenOne = style.id === (worldLook().source?.id || committedStyle().id);
  pickedStyle = isOpenOne ? null : style;
  if (!pickedStyle) endStyleTrial();
  else if (isSceneShown()) tryStyle(composeStyle(style, committedStyle(), pinnedIds()));
  renderAppearance();
}
/** @returns {boolean} whether there was something to let go of */
function dropPickedStyle() {
  if (!pickedStyle && !styleTrial) return false;
  pickedStyle = null;
  endStyleTrial();
  renderAppearance();
  return true;
}
function takePickedStyle() {
  const style = pickedStyle;
  if (!style || !mayChangeStyle()) return;
  pickedStyle = null;
  chooseStyle(style);
}

function styleCard(style) {
  const shown = pickedStyle?.id || worldLook().source?.id || committedStyle().id;
  const canvas = buildPart('canvas', {width: 168, height: 72});
  stylePreview(canvas, style);
  const isOwn = !STYLE_PRESETS[style.id];
  const note = isOwn ? 'Своё сочетание' : style.blurb?.[lang()] || style.blurb?.ru || '';
  const card = buildPart(
    'button',
    {className: 'opt stylecard', title: note, aria: {pressed: style.id === shown}},
    canvas,
    namePart(styleName(style), 'b'),
  );
  card.dataset.style = style.id;
  card.onclick = () => pickStyle(style);
  return card;
}

/** What stands under the cards: the decision, or where the pressed card can be seen. */
function pickedPart() {
  const block = worldStyleBlock()?.reason;
  if (!pickedStyle)
    return block
      ? [partHint(block), ...(isRegion() ? [partButton('Открыть мир', FIX_TO_WORLD.fix)] : [])]
      : [partHint('Нажмите карточку: 3D покажет стиль, проект пока не изменится.')];
  const actions = buildPart(
    'div',
    {className: 'props-actions'},
    partButton('Применить', takePickedStyle, {className: 'btn small primary', block}),
    partButton('Отмена', dropPickedStyle, {title: 'Esc'}),
  );
  const where = isSceneShown()
    ? partHint('Примерка в 3D. Esc вернёт прежний стиль.')
    : partHint('Примерить стиль можно в 3D.');
  const parts = [
    buildPart('p', {className: 'lookpicked'}, namePart(styleName(pickedStyle), 'b')),
    where,
    actions,
  ];
  if (styleTrial) parts.push(holdFormerStyle());
  else if (!isSceneShown()) actions.append(partButton('Открыть 3D', FIX_TO_3D.fix));
  return parts;
}

/** «Сравнить»: while the button is held the scene has the style of the project. */
function holdFormerStyle() {
  const button = partButton('Держите: прежний стиль', () => {});
  const show = (style) => {
    if (styleTrial && STYLE !== style) showStyle(style);
  };
  const tried = STYLE;
  button.onpointerdown = (e) => {
    button.setPointerCapture(e.pointerId);
    show(styleTrial?.was);
  };
  button.onpointerup = button.onpointercancel = () => show(tried);
  button.onkeydown = ({key, repeat}) => {
    if (key === ' ' && !repeat) show(styleTrial?.was);
  };
  button.onkeyup = button.onblur = () => show(tried);
  return button;
}

/* ---------- pins ---------- */

function pinsPart() {
  const block = worldStyleBlock()?.reason;
  const row = buildPart('div', {className: 'lookpins', role: 'group'});
  row.setAttribute('aria-label', 'Закреплённые части стиля');
  for (const {id, name, icon} of STYLE_CATEGORIES) {
    const isOn = pinnedIds().includes(id);
    const button = partButton(name, () => pinCategory(id, !isOn), {
      className: 'btn small lookpin',
      block,
      title: isOn ? 'Закреплено: смена стиля эту часть не тронет' : 'Закрепить',
    });
    button.setAttribute('aria-pressed', String(isOn));
    button.insertAdjacentHTML('afterbegin', `<span class="cmdicon">${ribbonIcon(icon)}</span>`);
    row.append(button);
  }
  return [partHint('Закреплённая часть остаётся прежней при смене стиля.'), row];
}

/* ---------- combinations ---------- */

const MAX_STYLE_NAME = 60;

/** Keeps the style as it is now in the library, under a name of its own. */
function saveCombination(name) {
  const text = name.trim().slice(0, MAX_STYLE_NAME);
  if (!text) return;
  const own = styleResolve(committedStyle());
  const style = {...own, id: `custom-${Date.now().toString(36)}`, name: {ru: text, en: text}};
  delete style.blurb;
  if (!styleLibPut(style)) {
    toast('Браузер не сохранил сочетание: нет места или хранение запрещено');
    return;
  }
  libraryChanged();
  toast(`${tr('Сочетание сохранено')}: ${text}`);
  renderAppearance();
}
function combinationPart() {
  const input = buildPart('input', {
    maxLength: MAX_STYLE_NAME,
    value: STYLE_PRESETS[committedStyle().id] ? '' : styleName(committedStyle()),
  });
  input.dataset.noi18n = '';
  const save = partButton('Сохранить сочетание', () => saveCombination(input.value));
  const file = partButton('В файл', () => keepStyleFile(committedStyle()));
  const load = partButton('Из файла…', () => $('stFile').click());
  const library = partButton('Библиотека', () => openLibrary('style'));
  const actions = buildPart('div', {className: 'props-actions'}, save, file, load, library);
  const own = styleLib().find(({id}) => id === (pickedStyle || committedStyle()).id);
  if (own)
    actions.append(
      partButton('Убрать из списка', () => dropCombination(own), {className: 'btn small danger'}),
    );
  return [genField('Название', input), actions];
}
function dropCombination({id, name}) {
  styleLibSave(styleLib().filter((style) => style.id !== id));
  libraryChanged();
  dropPickedStyle();
  renderAppearance();
  toast(`${tr('Убрано из списка')}: ${styleName({id, name})}. ${tr('В проекте стиль остался')}`);
}

/** The whole tab «Стиль мира». */
function stylePart() {
  const cards = buildPart(
    'div',
    {className: 'stylecards lookcards'},
    ...styleChoices().map(styleCard),
  );
  return [
    cards,
    buildPart('div', {className: 'stack lookdecision', role: 'status'}, ...pickedPart()),
    lookPart('pins', 'Закрепить части', pinsPart),
    lookPart('mixes', 'Своё сочетание', combinationPart),
  ];
}

/* ---------- the scene without the marks of the editor ---------- */

const GAME_HIDDEN = ['namesOn', 'signsOn', 'gridOn', 'guidesOn', 'rangesOn', 'xray'];
/** @type {?string[]} the layers that «Игровой вид» has hidden; null while it is off */
let gameViewHid = null;

function toggleGameView() {
  if (gameViewHid) {
    const ids = gameViewHid;
    gameViewHid = null;
    setSceneLayers(ids, true);
    return;
  }
  gameViewHid = GAME_HIDDEN.filter((id) => isLayerShown(id, 'scene'));
  setSceneLayers(gameViewHid, false);
}
/** Of the 3D view alone, also when the layers of both views are linked. */
function setSceneLayers(ids, isShown) {
  changeLayers(() => ids.forEach((id) => chooseLayer(id, 'scene', isShown)));
  need3D = true;
}
