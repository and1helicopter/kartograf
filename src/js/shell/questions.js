/* ================= Questions: dialogs that ask for something, one above another ================= */
// A question may come while another one is open: a slow save fails while a name is being typed. So they lie in a pile.
// Every button answers its own dialog, a question is answered once, and what is typed below waits.

/**
 * @typedef {object} Question
 * @property {string} id of the dialog
 * @property {Element} opener gets the focus back
 * @property {?() => void} show writes the text of a dialog that several questions share
 * @property {(value: any) => void} answer
 */

/** @type {Question[]} the last one lies on top */
let questions = [];
const newestOf = (id) => questions.filter((one) => one.id === id).at(-1) || null;
const topQuestion = () => questions.at(-1) || null;

/** The dialog that takes the keys: the top question, or else the last one that is open. */
const topDialog = () =>
  topQuestion()
    ? $(topQuestion().id)
    : [...document.querySelectorAll('.modal:not([hidden])')].at(-1);

function placeQuestions() {
  questions.forEach(({id}, depth) => {
    $(id).style.zIndex = `calc(var(--z-modal) + ${depth + 1})`;
  });
}

/**
 * Opens a dialog over the others.
 * @param {string} id
 * @param {{focus?: ?Element, show?: () => void}} [options] with `show` the dialog may be asked again while it is
 *   open: the earlier question then waits below
 * @returns {Promise<any>} what `answerQuestion` gets; null when the dialog was closed
 */
function askAbove(id, {focus = null, show = null} = {}) {
  if (!show) answerQuestion(id, null); // its fields can hold one question only
  return new Promise((answer) => {
    questions.push({id, opener: document.activeElement, show, answer});
    show?.();
    $(id).hidden = false;
    placeQuestions();
    bringPageForward();
    focus?.focus();
  });
}

/** Answers the newest question of a dialog, wherever it lies. */
function answerQuestion(id, value) {
  const question = newestOf(id);
  if (!question) return;
  const isTop = question === topQuestion();
  questions = questions.filter((one) => one !== question);
  const earlier = newestOf(id);
  if (earlier) earlier.show?.();
  else $(id).hidden = true;
  placeQuestions();
  if (isTop) focusAfterQuestion(question.opener);
  question.answer(value);
}

/** The focus goes back to where it was; while another question is open, never out of it. */
function focusAfterQuestion(opener) {
  const below = topQuestion() && $(topQuestion().id);
  if (!below || below.contains(opener)) returnFocus(opener, {isFromDialog: true});
  if (below && !below.contains(document.activeElement))
    below.querySelector('input, button.primary, button')?.focus();
}

function answerAllQuestions() {
  while (topQuestion()) answerQuestion(topQuestion().id, null);
}

/* ---------- one box for the usual questions ---------- */

/**
 * @param {string} title
 * @param {string} text
 * @param {string} okLabel the name of the confirming button
 * @param {string} [hint]
 * @param {boolean} [withSave] whether «Сохранить» is offered as well
 * @returns {Promise<?(true|'save')>}
 */
function askBox(title, text, okLabel, hint = '', withSave = false) {
  const show = () => {
    $('askTitle').textContent = title;
    $('askText').textContent = text;
    $('askHint').textContent = hint;
    $('askHint').hidden = !hint;
    $('askGo').textContent = okLabel;
    $('askSave').hidden = !withSave;
    $('askGo').classList.toggle('primary', !withSave);
  };
  return askAbove('askModal', {focus: $('askCancel'), show});
}
$('askCancel').onclick = () => answerQuestion('askModal', null);
$('askGo').onclick = () => answerQuestion('askModal', true);
$('askSave').onclick = () => answerQuestion('askModal', 'save');
