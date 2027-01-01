/* ================= Dialog «Связать с миром»: what the chosen answers will do to the objects of both maps ================= */
// Told from the decisions of the transfer itself, so the words and the work cannot part.

const EFFECT_TITLES = {
  region: {
    removed: 'Будет удалено из региона',
    added: 'Добавится в регион',
    changed: 'Изменится в регионе',
    kept: 'Останется только в регионе',
  },
  world: {
    removed: 'Будет удалено из мира',
    added: 'Добавится в мир',
    changed: 'Изменится в мире',
    kept: 'Останется только в мире',
  },
};
/** Filled by `showLinkEffects`, so that an answer does not draw its own row again and lose the focus. */
function effectsBox(kind) {
  if (LINK_GROUND.includes(kind)) return '';
  const box = linkPart('div', 'linkeffects');
  box.dataset.effects = kind;
  box.setAttribute('role', 'status');
  return box;
}
function effectLines(effects, comparison) {
  return Object.entries(EFFECT_TITLES).flatMap(([target, titles]) =>
    Object.entries(titles)
      .filter(([effect]) => effects[target][effect].length)
      .map(([effect, title]) => {
        const found = effects[target][effect].map(({side, ...one}) => ({
          ...one,
          doc: comparison[side],
        }));
        const line = namesLine(title, found);
        line.classList.toggle('linkremoval', effect === 'removed');
        return line;
      }),
  );
}
/** @returns {HTMLElement[]} the warning beside the button; empty when no object would go */
function removalWarning({world, region}) {
  if (!world && !region) return [];
  const pieces = [
    'Подтверждение удалит объекты.',
    world && `Из мира: ${localNumber(world)}.`,
    region && `Из региона: ${localNumber(region)}.`,
  ].filter(Boolean);
  return [labelElement(pieces.map((text) => ({text})))];
}
/** Tells in each row, and once more beside the button, what the answers that are chosen now would do. @param {LinkWork} work */
function showLinkEffects(work) {
  const removed = {world: 0, region: 0};
  for (const box of $('linkKinds').querySelectorAll('.linkeffects')) {
    const effects = objectEffects(work, box.dataset.effects);
    for (const side of ['world', 'region']) removed[side] += effects[side].removed.length;
    replaceIfOther(box, effectLines(effects, work.comparison));
  }
  const warning = removalWarning(removed);
  replaceIfOther($('linkRemoval'), warning);
  setHidden($('linkRemoval'), !warning.length);
}
/** A status that is written again is read out again. */
function replaceIfOther(box, children) {
  const text = children.map(({textContent}) => textContent).join('\n');
  if (box.dataset.shown === text) return;
  box.dataset.shown = text;
  box.replaceChildren(...children);
}
