/* ================= «Генерация», part «Этапы»: the recipe as a list, and the recipes of the document ================= */

function stagesPart() {
  const recipe = openRecipe();
  const {recipes} = generationOf();
  const select = partSelect(
    'Рецепт',
    recipe.id,
    recipes.map(({id, name}) => [id, name]),
    (id) => {
      setGeneration({recipe: id});
      renderGeneration();
    },
    {hasUserText: true},
  );
  const order = orderedOps(recipe);
  const block = recipeBlock(recipe);
  return [
    genField('Рецепт', select),
    buildPart(
      'div',
      {className: 'props-actions'},
      partButton('Открыть узлы', openNodes),
      partButton('Копия', copyRecipe),
      partButton('Переименовать', renameRecipe),
      partButton('Библиотека', () => openLibrary('recipe')),
      partButton('Удалить', removeRecipe, {
        block: recipes.length > 1 ? '' : 'Это единственный рецепт карты',
      }),
    ),
    ...(block ? [partHint(block)] : []),
    buildPart(
      'ol',
      {className: 'genstages'},
      ...[...order, ...looseOps(recipe)].map((op) => stageRow(recipe, op)),
    ),
    addStageField(recipe),
    partHint(
      '«Закрепить» берёт этап из показанного варианта без пересчёта. «Пропустить» не трогает такие объекты на карте.',
    ),
  ];
}

function stageRow(recipe, op) {
  const {category, name} = GEN_KINDS[op.kind];
  const head = buildPart('div', {className: 'genstagehead'}, buildPart('b', {textContent: name}));
  if (category) head.append(modeSelect(recipe, op));
  for (const [step, sign, title] of [
    [-1, '↑', 'Раньше'],
    [1, '↓', 'Позже'],
  ]) {
    if (!swapPartner(recipe, op, step)) continue;
    const move = buildPart('button', {
      ...{className: 'panebtn', textContent: sign, title, aria: {label: title}},
    });
    move.onclick = () => changeOps(swappedOps(recipe, op, step));
    head.append(move);
  }
  if (op.kind !== 'sketch') head.append(removeOpButton(recipe, op));
  const row = buildPart('li', {className: op.mode === 'skip' ? 'dimmed' : ''}, head);
  if (op.mode !== 'keep') row.append(...paramFields(recipe, op));
  return row;
}
function removeOpButton(recipe, op) {
  const remove = buildPart('button', {
    ...{className: 'panebtn', textContent: '×', title: 'Убрать этап', aria: {label: 'Убрать этап'}},
  });
  remove.onclick = () => changeOps(withoutOp(recipe, op));
  return remove;
}
const modeSelect = (recipe, op) =>
  partSelect(`Режим этапа «${tr(opName(op))}»`, op.mode, Object.entries(GEN_MODES), (mode) =>
    changeOps(changedOp(recipe, op.id, {mode})),
  );

function changeOps(ops) {
  changeRecipe(ops);
  renderGeneration();
}

/** The settings of a stage: the same ones in the list and in the nodes. */
function paramFields(recipe, op) {
  return GEN_KINDS[op.kind].params.map((param) => {
    const value = paramValue(op, param);
    const input = partSlider({min: param.min, max: param.max, step: param.step, value});
    input.onchange = () => {
      const params = {...op.params, [param.id]: +input.value};
      changeOps(changedOp(recipe, op.id, {params}));
    };
    const field = genField(
      `${tr(param.name)}: ${localNumber(Math.round(value * 100) / 100)}`,
      input,
    );
    const isOwn = op.params[param.id] !== undefined;
    if (param.from && !isOwn) field.append(partHint('Как в настройках эскиза.'));
    if (isOwn) {
      const text = param.from ? 'Вернуть, как в эскизе' : 'Вернуть обычное';
      const reset = buildPart('button', {className: 'linkbtn', textContent: text});
      reset.onclick = () => {
        const params = withoutFields(op.params, param.id);
        changeOps(changedOp(recipe, op.id, {params}));
      };
      field.append(reset);
    }
    return field;
  });
}

function addStageField(recipe) {
  const options = Object.entries(GEN_KINDS).map(([kind, {name}]) => [
    ...[kind, name, addOpBlock(recipe, kind)],
  ]);
  const select = partSelect('Добавить этап', '', [['', 'Добавить этап…'], ...options], (kind) => {
    if (kind) changeOps(withNewOp(recipe, kind));
  });
  return select;
}

/* ---------- the recipes of the document ---------- */

/** @param {GenRecipe} recipe its operations get ids of their own */
function withOwnIds(recipe, name) {
  const ids = new Map(recipe.ops.map(({id}) => [id, newStructureId()]));
  const ops = structuredClone(recipe.ops).map((op) => ({
    ...op,
    id: ids.get(op.id),
    ...(op.input && {input: ids.get(op.input)}),
  }));
  return {id: newStructureId(), name: name.slice(0, MAX_STRUCTURE_NAME), ops};
}
function addRecipe(recipe) {
  const {recipes} = generationOf();
  if (recipes.length >= MAX_RECIPES) {
    toast(`В карте уже ${MAX_RECIPES} рецептов: удалите лишний`);
    return;
  }
  setGeneration({recipes: [...recipes, recipe], recipe: recipe.id});
  renderGeneration();
}
function copyRecipe() {
  const recipe = openRecipe();
  addRecipe(withOwnIds(recipe, `${recipe.name} — ${tr('копия')}`));
}
function takeRecipeOf({name, recipe}) {
  addRecipe(withOwnIds(recipe, name));
  toast('Рецепт варианта добавлен к рецептам карты');
}
async function renameRecipe() {
  const {id, name: value} = openRecipe();
  const doc = active;
  const name = await askName({
    ...{title: 'Название рецепта', value, goText: 'Переименовать'},
    maxLength: MAX_STRUCTURE_NAME,
  });
  if (!name?.trim() || active !== doc) return;
  const recipes = generationOf().recipes.map((one) =>
    one.id === id ? {...one, name: name.trim()} : one,
  );
  setGeneration({recipes});
  renderGeneration();
}
async function removeRecipe() {
  const {id, name} = openRecipe();
  const doc = active;
  const isSure = await askBox('Удалить рецепт?', `«${name}»`, 'Удалить', 'Варианты останутся.');
  if (!isSure || active !== doc) return;
  const recipes = generationOf().recipes.filter((one) => one.id !== id);
  setGeneration({recipes, recipe: recipes[0].id});
  renderGeneration();
}
