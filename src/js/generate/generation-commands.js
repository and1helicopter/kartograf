/* ================= Commands of «Генерация» ================= */
const openGenPart = (id) => () => {
  openGenParts.add(id);
  openGeneration();
};

/** The next variant that is in memory: to look at them one after another. */
function showNextVariant() {
  const {variants, shown} = genSession();
  const at = variants.findIndex(({id}) => id === shown);
  const next = variants[(at + 1) % variants.length];
  if (!isGenerationShown()) openGeneration();
  showVariant(next.id);
  toast(variantNote(next.id)?.name || '');
}

addCommands([
  {
    id: 'generation',
    group: 'generate',
    isLarge: true,
    name: 'Генерация',
    words: 'предложения кандидат построить рельеф эскиз принять отклонить варианты',
    desc: 'Посчитать вариант по эскизу и решить, что из него перенести на карту.',
    keepsPause: true,
    run: () => (isGenerationShown() ? closePanel('generation') : openGeneration()),
    isOn: isGenerationShown,
  },
  {
    id: 'variants',
    group: 'generate',
    name: 'Следующий вариант',
    words: 'варианты сид сравнить переключить',
    desc: 'Показать по очереди варианты, которые уже посчитаны.',
    keepsPause: true,
    run: showNextVariant,
    block: () =>
      genSession().variants.length
        ? null
        : {
            reason: 'Посчитанных вариантов нет',
            fixLabel: 'Открыть «Генерацию»',
            fix: openGenPart('variant'),
          },
  },
  {
    id: 'algorithms',
    group: 'generate',
    name: 'Этапы',
    fullName: 'Этапы генерации',
    words: 'алгоритмы рецепт операции эрозия пропустить закрепить',
    desc: 'Порядок этапов рецепта: что считать, что пропустить и что закрепить.',
    keepsPause: true,
    run: openGenPart('stages'),
  },
  {
    id: 'recipeNodes',
    group: 'generate',
    name: 'Узлы',
    fullName: 'Узлы рецепта',
    words: 'граф ноды соединения рецепт алгоритм',
    desc: 'Тот же рецепт в виде узлов и связей между ними.',
    keepsPause: true,
    run: () => (isNodesShown() ? closePanel('nodes') : openNodes()),
    isOn: isNodesShown,
  },
  {
    id: 'applyReview',
    group: 'generate',
    name: 'Применить принятое',
    words: 'генерация предложения перенести на карту',
    desc: 'Перенести на карту только принятые изменения, одним шагом истории.',
    run: applyReview,
    block: () =>
      genSession().review?.items.length
        ? applyBlock()
        : {
            reason: 'Применять пока нечего',
            fixLabel: 'Открыть «Генерацию»',
            fix: openGenPart('review'),
          },
  },
]);
