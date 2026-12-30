/* ================= Settings, section «Управление»: the mouse, its schemes and own assignments ================= */
const MOUSE_CONTEXT_NAMES = {map: '2D-карта', scene: '3D-карта', sketch: 'Эскиз', atlas: 'Схема'};
const MOUSE_ACTION_NAMES = {pan: 'Сдвинуть', orbit: 'Вращать'};

const hasOwnMouse = () =>
  Object.values(mouseOptions.own).some((actions) => Object.keys(actions).length > 0);

/** @param {string} id of the select @param {[string, string][]} answers */
function mouseField(id, label, answers, value, change) {
  const field = document.createElement('div');
  field.className = 'field';
  const title = document.createElement('label');
  title.htmlFor = id;
  title.textContent = label;
  const select = document.createElement('select');
  select.id = id;
  for (const [answer, text] of answers) select.add(new Option(text, answer));
  select.value = value;
  select.onchange = () => change(select.value);
  field.append(title, select);
  return field;
}

/** Every combination that can move the camera; «Не назначено» shows what another action has taken away. */
function mouseAnswers(current) {
  const answers = MOUSE_BUTTONS.flatMap((button) =>
    ['', ...Object.keys(MOUSE_MODIFIERS)].map((modifier) => ({button, modifier})),
  )
    .filter(isMouseChoice)
    .map((choice) => [`${choice.button}+${choice.modifier}`, mouseChoiceName(choice)]);
  return current ? answers : [['', 'Не назначено'], ...answers];
}

const BRUSH_CONTEXTS = ['map', 'scene']; // brushes work there, the sketch and the diagram have none

/**
 * What the tools do with a key and the left button. Ctrl turns a brush round whatever the settings say, and on the 2D
 * map Alt takes the height for «Выровнять».
 * @returns {string[]} names for the question
 */
function leftButtonUses(context, modifier) {
  const uses = [];
  if (!BRUSH_CONTEXTS.includes(context)) return uses;
  if (modifier === 'ctrl' || modifier === mouseOptions.reverse) uses.push('Кисть наоборот');
  if (modifier === 'alt' && context === 'map') uses.push('Взять высоту для «Выровнять»');
  return uses;
}

/** Who else uses the combination on this surface: another camera action, or a tool. */
function mouseConflicts(context, action, choice) {
  const takers = MOUSE_ACTIONS[context].filter((other) =>
    mouseChoices(context, other).some((it) => isSameChoice(it, choice)),
  );
  const others = takers
    .filter((other) => other !== action)
    .map((other) => ({action: other, name: MOUSE_ACTION_NAMES[other]}));
  // a combination that the camera has already does not reach the tools
  if (takers.length || choice.button !== 'left') return others;
  return leftButtonUses(context, choice.modifier).map((name) => ({action: '', name}));
}

async function assignMouse(context, action, choice) {
  const conflicts = mouseConflicts(context, action, choice);
  if (conflicts.length) {
    const names = conflicts.map(({name}) => `«${tr(name)}»`).join(', ');
    const isAgreed = await askBox(
      'Кнопка занята',
      `${mouseChoiceName(choice)}: сейчас это ${names}. Отдать действию «${tr(MOUSE_ACTION_NAMES[action])}»?`,
      'Переназначить',
    );
    if (!isAgreed) {
      renderMouseSettings();
      return;
    }
  }
  const own = structuredClone(mouseOptions.own);
  own[context][action] = choice;
  // whoever has no other way left loses the action; the settings then say «Не назначено»
  for (const {action: other} of conflicts) {
    if (!other) continue;
    const left = mouseChoices(context, other).filter((it) => !isSameChoice(it, choice));
    own[context][other] = left[0] || null;
  }
  setMouseOptions({own});
  renderMouseSettings();
}

function mouseContextFields(context) {
  return MOUSE_ACTIONS[context].map((action) => {
    const [current] = mouseChoices(context, action);
    const label = `${tr(MOUSE_CONTEXT_NAMES[context])}: ${tr(MOUSE_ACTION_NAMES[action]).toLowerCase()}`;
    return mouseField(
      `mouse-${context}-${action}`,
      label,
      mouseAnswers(current),
      current ? `${current.button}+${current.modifier}` : '',
      (value) => {
        const [button, modifier] = value.split('+');
        assignMouse(context, action, {button, modifier});
      },
    );
  });
}

/**
 * The camera actions that take the left button with a key away from the brushes.
 * @param {(context: string, action: string) => object[]} choicesOf
 */
function brushTakers(modifier, choicesOf) {
  const choice = {button: 'left', modifier};
  return BRUSH_CONTEXTS.flatMap((context) =>
    MOUSE_ACTIONS[context]
      .filter((action) => choicesOf(context, action).some((it) => isSameChoice(it, choice)))
      .map((action) => ({context, action})),
  );
}

/** «3D-карта: сдвинуть», in the language of the page. */
const takerNames = (takers) =>
  takers
    .map(
      ({context, action}) =>
        `«${tr(MOUSE_CONTEXT_NAMES[context])}: ${tr(MOUSE_ACTION_NAMES[action]).toLowerCase()}»`,
    )
    .join(', ');

/** Shift on the left button may already belong to the camera of the 3D view. */
async function setReverse(reverse) {
  const choice = {button: 'left', modifier: reverse};
  const takers = brushTakers(reverse, mouseChoices);
  if (takers.length) {
    const names = takerNames(takers);
    const isAgreed = await askBox(
      'Клавиша занята',
      `${mouseChoiceName(choice)}: сейчас это ${names}. Отдать кисти?`,
      'Переназначить',
    );
    if (!isAgreed) {
      renderMouseSettings();
      return;
    }
  }
  const own = structuredClone(mouseOptions.own);
  for (const {context, action} of takers) {
    const left = mouseChoices(context, action).filter((it) => !isSameChoice(it, choice));
    own[context][action] = left[0] || null;
  }
  setMouseOptions({reverse, own});
  renderMouseSettings();
}

/** A scheme brings all its assignments; one of them may be the key that turns a brush round now. */
async function chooseScheme(id) {
  const takers = brushTakers(
    mouseOptions.reverse,
    (context, action) => MOUSE_SCHEMES[id][context][action],
  );
  const changes = {scheme: id, own: readOwnMouse(null)};
  if (takers.length) {
    const name = mouseChoiceName({button: 'left', modifier: mouseOptions.reverse});
    const isAgreed = await askBox(
      'Кнопка занята',
      `${name}: сейчас это «${tr('Кисть наоборот')}». В этой схеме это ${takerNames(takers)}. Кисть наоборот тогда вернётся на Alt.`,
      'Сменить схему',
    );
    if (isAgreed) setMouseOptions({...changes, reverse: 'alt'});
  } else setMouseOptions(changes);
  renderMouseSettings();
  $(`scheme-${mouseOptions.scheme}`).focus();
}

function schemeChoice() {
  const box = document.createElement('div');
  box.className = 'choice';
  box.setAttribute('role', 'radiogroup');
  box.setAttribute('aria-label', 'Схема мыши');
  for (const [id, {name}] of Object.entries(MOUSE_SCHEMES)) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    Object.assign(input, {type: 'radio', name: 'mouseScheme', value: id});
    input.id = `scheme-${id}`;
    input.checked = mouseOptions.scheme === id;
    input.onchange = () => chooseScheme(id);
    label.append(input, name);
    box.append(label);
  }
  return box;
}

function mouseHint(text) {
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = text;
  return hint;
}

function renderMouseSettings() {
  const at = document.activeElement?.closest?.('#setMouse') ? document.activeElement.id : '';
  const reset = document.createElement('button');
  reset.className = 'btn small';
  reset.id = 'mouseReset';
  reset.textContent = 'Вернуть назначения схемы';
  reset.disabled =
    !hasOwnMouse() &&
    mouseOptions.reverse === 'alt' &&
    !mouseOptions.isWheelFlipped &&
    mouseOptions.wheelStep === 'normal';
  reset.onclick = () => {
    const {scheme} = mouseOptions;
    setMouseOptions(readMouseOptions({scheme}));
    renderMouseSettings();
  };
  const steps = [
    ['fine', 'Мелкий'],
    ['normal', 'Обычный'],
    ['coarse', 'Крупный'],
  ];
  const reverses = Object.entries(MODIFIER_NAMES);
  $('setMouse').replaceChildren(
    heading('Камера'),
    schemeChoice(),
    mouseHint(
      'Короткий щелчок правой кнопкой в любой схеме открывает меню карты. Левая кнопка без клавиш всегда работает инструментом.',
    ),
    heading('Свои назначения'),
    gridOf(Object.keys(MOUSE_ACTIONS).flatMap(mouseContextFields)),
    heading('Кисть и колёсико'),
    gridOf([
      mouseField('mouse-reverse', 'Кисть наоборот', reverses, mouseOptions.reverse, setReverse),
      mouseField('mouse-step', 'Шаг масштаба', steps, mouseOptions.wheelStep, (wheelStep) => {
        setMouseOptions({wheelStep});
        renderMouseSettings();
      }),
    ]),
    checkRow('mouse-flip', 'Колёсико к себе — приблизить', mouseOptions.isWheelFlipped, (isOn) => {
      setMouseOptions({isWheelFlipped: isOn});
      renderMouseSettings();
    }),
    reset,
  );
  trTree($('setMouse'));
  if (at) $(at)?.focus({preventScroll: true});
}
