/* ================= «Каталог высот»: all heights of the world, one of them open for changes, and the named sets ================= */
let shownHeight = ''; // whose fields are open
let pinnedNext = ''; // the height that waits for a place among the favourites
let chosenHeightSet = '';

function openHeightCatalogue() {
  shownHeight = brush.terrain || worldHeights().pinned[0];
  pinnedNext = '';
  openModal('heightModal', $('heightAdd'));
  renderHeightCatalogue();
}

/** Drawn anew after every change; the focus stays on the same control. */
function renderHeightCatalogue() {
  if ($('heightModal').hidden) return;
  if (!heightById(shownHeight)) [shownHeight] = worldHeights().pinned;
  const at = document.activeElement;
  const key = $('heightModal').contains(at) ? at.id : '';
  $('heightList').replaceChildren(...heightItems().map(heightRow));
  $('heightCard').replaceChildren(...heightFields(heightById(shownHeight)));
  fillHeightSets();
  if (key) $(key)?.focus({preventScroll: true});
}

function heightRow(item) {
  const {id} = item;
  const row = makeElement('div', `heightrow${id === shownHeight ? ' active' : ''}`);
  const open = makeElement('button', 'heightopen');
  open.type = 'button';
  open.id = `height-${id}`;
  open.setAttribute('aria-pressed', String(id === shownHeight));
  open.innerHTML = heightPicture(heightMetres(item));
  const text = makeElement('span', 'heightnames');
  text.append(
    putHeightName(makeElement('b'), item),
    makeElement('small', '', heightValueText(item)),
  );
  open.append(text);
  open.onclick = () => {
    shownHeight = id;
    pinnedNext = '';
    renderHeightCatalogue();
  };
  row.append(open);
  if (worldHeights().pinned.includes(id)) {
    const star = iconButton('heightstar', 'star', 'В избранном');
    star.disabled = true;
    row.append(star);
  }
  return row;
}

/* ---------- one height ---------- */

function heightFields(item) {
  const {id, name, kind, value, isBuiltIn} = item;
  const nameField = document.createElement('input');
  Object.assign(nameField, {value: isBuiltIn && name === baseHeight(id).name ? tr(name) : name});
  nameField.maxLength = MAX_STRUCTURE_NAME;
  nameField.dataset.noi18n = '';
  nameField.onchange = () => {
    const typed = nameField.value.trim();
    const isSame = !typed || (isBuiltIn && typed === tr(baseHeight(id).name));
    if (isSame) nameField.value = tr(name);
    else changeHeight(id, {name: typed});
  };
  const number = document.createElement('input');
  Object.assign(number, {type: 'number', step: 'any', min: -H_MAX, max: H_MAX, value});
  number.onchange = () => {
    const typed = parseFloat(number.value);
    if (Number.isFinite(typed)) changeHeight(id, {value: clamp(typed, -H_MAX, H_MAX)});
    else number.value = value;
  };
  const kinds = [
    ['abs', 'На карте, м'],
    ['sea', 'От уровня моря, м'],
  ];
  const result = hintLine(heightValueText(item));
  result.id = 'heightResult';
  return [
    labelledField('heightName', 'Название', nameField),
    choiceRow('heightKind', 'Как считать', kinds, kind, (next) => changeHeightKind(id, next)),
    labelledField('heightValue', kind === 'sea' ? 'Смещение от моря, м' : 'Высота, м', number),
    result,
    ...(pinnedNext === id ? pinPlaces(item) : [heightActions(item)]),
  ];
}
function heightActions(item) {
  const {id, isBuiltIn} = item;
  const isPinned = worldHeights().pinned.includes(id);
  const take = cardButton('heightTake', 'Взять в кисть', () => {
    closeModals();
    armTool('terrain');
    chooseHeight(id);
  });
  take.classList.add('primary');
  const pin = cardButton('heightPin', isPinned ? 'В избранном' : 'Закрепить…', startPin(id), {
    blocked: isPinned ? 'Эта высота уже среди шести карточек' : '',
  });
  const last = isBuiltIn
    ? cardButton('heightReset', 'Вернуть исходную', () => resetHeight(id), {
        blocked: isHeightReset(item) ? 'Высота и так исходная' : '',
      })
    : cardButton('heightDelete', 'Удалить…', () => deleteHeight(id));
  return buttonRow(take, pin, last);
}
const startPin = (id) => () => {
  pinnedNext = id;
  renderHeightCatalogue();
  $('pinPlace-0').focus();
};
/** All six places are taken, so one of the cards gives its place up. */
function pinPlaces(item) {
  const title = makeElement('b', '', 'Какую карточку заменить?');
  const places = makeElement('div', 'heightcards');
  pinnedHeights().forEach((old, place) => {
    const card = heightCard(old);
    card.id = `pinPlace-${place}`;
    card.onclick = () => {
      pinnedNext = '';
      pinHeight(item.id, place);
      $('heightPin')?.focus();
    };
    places.append(card);
  });
  const cancel = cardButton('pinCancel', 'Не закреплять', () => {
    pinnedNext = '';
    renderHeightCatalogue();
    $('heightPin').focus();
  });
  return [title, places, buttonRow(cancel)];
}

$('heightAdd').onclick = () => {
  const id = addHeight(targetHeight());
  if (!id) return;
  shownHeight = id;
  pinnedNext = '';
  renderHeightCatalogue();
  $('heightName').focus();
  $('heightName').select();
};

/* ---------- sets ---------- */

function fillHeightSets() {
  const sets = heightSets();
  if (!heightSetById(chosenHeightSet)) chosenHeightSet = sets[0]?.id || '';
  const save = cardButton('heightSetSave', 'Сохранить как набор…', async () => {
    chosenHeightSet = (await saveHeightSet()) || chosenHeightSet;
    renderHeightCatalogue();
  });
  const hint = hintLine('Набор помнит все высоты этого мира и шесть карточек.');
  if (!sets.length) {
    $('heightSetBox').replaceChildren(hint, buttonRow(save));
    return;
  }
  const select = document.createElement('select');
  for (const {id, name} of sets) select.add(areaOption(id, name, true));
  select.value = chosenHeightSet;
  select.onchange = () => (chosenHeightSet = select.value);
  const button = (id, text, run) => cardButton(id, text, () => run(chosenHeightSet));
  $('heightSetBox').replaceChildren(
    hint,
    labelledField('heightSetChoice', 'Набор', select),
    buttonRow(
      button('heightSetUse', 'Применить', useHeightSet),
      button('heightSetRename', 'Переименовать…', renameHeightSet),
      button('heightSetReplace', 'Заменить нынешними…', replaceHeightSet),
      button('heightSetDelete', 'Удалить…', deleteHeightSet),
      save,
    ),
  );
}
i18nHooks.push(renderHeightCatalogue);
