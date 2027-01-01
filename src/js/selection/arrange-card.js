/* ================= «Свойства», tab «Выделение»: where the objects belong and what holds for them ================= */

/** The objects whose words the fields show; a sign of a settlement stands for the settlement. @returns {Ref[]} */
const arrangedRefs = ({town, object, refs}) => (town || object || refs ? selectedRefs() : []);

/** The value that all of them share. @returns {?string} null when they differ */
function sharedWord(refs, word) {
  const words = new Set(refs.map(({record}) => record[word] || ''));
  return words.size === 1 ? [...words][0] : null;
}

/** @param {Ref[]} refs */
function syncArrangement(refs) {
  setHidden($('cardArrange'), !refs.length);
  if (!refs.length) return;
  for (const [word, field] of Object.entries(WORD_FIELDS)) {
    const shared = sharedWord(refs, word);
    setAttribute(field, 'placeholder', tr(shared === null ? 'Разные' : 'Не указано'));
    if (document.activeElement !== field) field.value = shared || '';
    const canClear = splitLocked(refs).free.some(({record}) => record[word]);
    setHidden(CLEAR_BUTTONS[word], shared !== null || !canClear);
  }
  $('knownOwners').replaceChildren(...wordsOnMap('owner').map((word) => new Option('', word)));
  $('knownPurposes').replaceChildren(...wordsOnMap('purpose').map((word) => new Option('', word)));
}

/** Rows of the facts for one object: only what is out of the ordinary. */
function arrangementFacts(refs) {
  if (!refs.length) return [];
  if (refs.length > 1) return severalArrangementFacts(refs);
  const [{list, record}] = refs;
  const folder = folderOfRecord(record);
  const isShown = recordSight(layerView());
  return [
    folder && ['Папка', folderPath(folder), true],
    isRecordLocked(list, record) && ['Правка', lockSource(refs)],
    !isRecordPickable(list, record) && ['Выбор на карте', 'запрещён'],
    !isShown(list, record) && ['На карте', 'скрыт'],
    hasRecordFlag(record, 'isExcluded') && ['В игре', 'не выгружается, форма земли останется'],
  ].filter(Boolean);
}
function lockSource(refs) {
  const {layers, folders, refs: own, rules} = lockCauses(refs);
  if (folders.length) return 'запрещена папкой';
  if (layers.length) return 'запрещена для слоя';
  return rules.length && !own.length ? 'запрещена параметром области' : 'запрещена';
}
/** Of several objects the numbers are told. */
function severalArrangementFacts(refs) {
  const isShown = recordSight(layerView());
  const hidden = refs.filter(({list, record}) => !isShown(list, record)).length;
  const excluded = refs.filter(({record}) => hasRecordFlag(record, 'isExcluded')).length;
  return [
    hidden && ['Скрыто', String(hidden)],
    excluded && ['Не выгружается', String(excluded)],
  ].filter(Boolean);
}

const WORD_FIELDS = {owner: $('cardOwner'), purpose: $('cardPurpose')};
/** An empty field of objects that differ says nothing, so taking the word off all of them has a button. */
const CLEAR_BUTTONS = {owner: $('clearOwner'), purpose: $('clearPurpose')};
/** A word is written when the field is left: one step for one visit. */
function commitWord(word, field) {
  const refs = arrangedRefs(selection());
  const shared = sharedWord(refs, word);
  const next = field.value.trim();
  // an empty field of objects that differ has been left as it was
  if (!refs.length || next === (shared || '')) return;
  if (!setRefsWord(refs, word, next).length) field.value = shared || '';
}
for (const [word, button] of Object.entries(CLEAR_BUTTONS))
  button.onclick = () => setRefsWord(arrangedRefs(selection()), word, '');
for (const [word, field] of Object.entries(WORD_FIELDS)) {
  field.onchange = () => commitWord(word, field);
  field.onkeydown = (e) => {
    if (e.key === 'Escape') field.value = sharedWord(arrangedRefs(selection()), word) || '';
    if (['Enter', 'Escape'].includes(e.key)) field.blur();
  };
}
