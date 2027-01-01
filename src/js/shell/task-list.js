/* ================= The running tasks: a button in the status bar and their list ================= */
let areTasksDue = false;
const TASK_PREVIEW_SIDE = 160; // px

/** Progress comes many times a second; the page shows it once a frame. */
function syncTasksSoon() {
  if (areTasksDue) return;
  areTasksDue = true;
  requestAnimationFrame(() => {
    areTasksDue = false;
    syncTasks();
  });
}

const percentOf = ({share}) => (share === null ? '' : `${Math.round(clamp(share, 0, 1) * 100)}%`);

function syncTasks() {
  const [task] = runningTasks;
  const isOpen = isPopoverOpen($('tasksPopover'));
  if (!task && isOpen) closePopover($('tasksPopover').contains(document.activeElement));
  setHidden($('tasksBtn'), !task);
  if (!task) {
    $('tasksList').replaceChildren();
    return;
  }
  const more = runningTasks.length - 1;
  setText($('tasksName'), task.name); // alone in its element, it follows the language
  setText($('tasksShare'), [percentOf(task), more ? `+${more}` : ''].filter(Boolean).join(' '));
  fillBar($('tasksBar'), task);
  if (!isOpen) return;
  syncTaskRows();
  placePopover($('tasksPopover'), $('tasksBtn')); // a picture that comes later makes the list taller
}

function fillBar(bar, task) {
  bar.classList.toggle('ind', task.share === null);
  bar.firstElementChild.style.width = percentOf(task);
}

/** The rows stay in place while the numbers change, so the focus and a press on «Отменить» are not lost. */
function syncTaskRows() {
  const list = $('tasksList');
  for (const row of [...list.children])
    if (!runningTasks.some(({id}) => String(id) === row.dataset.task)) row.remove();
  for (const task of runningTasks) {
    let row = list.querySelector(`[data-task="${task.id}"]`);
    if (!row) list.append((row = taskRow(task)));
    setText(row.querySelector('.taskstage'), taskStageText(task));
    fillBar(row.querySelector('.taskbar'), task);
    row
      .querySelector('.taskbar')
      .setAttribute('aria-valuenow', Math.round((task.share || 0) * 100));
    const stop = row.querySelector('button');
    if (stop) stop.disabled = task.isStopped;
    if (task.preview && !row.contains(task.preview)) row.prepend(task.preview);
  }
}

function taskStageText(task) {
  if (task.isStopped) return 'Останавливаю…';
  return [tr(task.stage), percentOf(task)].filter(Boolean).join(' · ');
}

const TASK_NOTES = {
  heights: 'Высоты заняты, остальное можно править. Итог станет одним шагом.',
  project: 'До конца задачи карту можно только смотреть.',
  nothing:
    'Карту можно править: после правки расчёт начнётся заново. До конца на карте прежний вид.',
};
const GENERATION_NOTE =
  'Карту и эскиз можно править. Вариант считается для карты, какой она была в начале.';
function taskRow(task) {
  const row = document.createElement('li');
  row.dataset.task = task.id;
  const name = document.createElement('b');
  name.textContent = task.name;
  const stage = document.createElement('span');
  stage.className = 'taskstage';
  const bar = document.createElement('div');
  bar.className = 'taskbar';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-label', task.name);
  bar.append(document.createElement('i'));
  const note = document.createElement('p');
  note.className = 'hint';
  note.textContent = task.isGeneration ? GENERATION_NOTE : TASK_NOTES[task.locks];
  row.append(name, stage, bar, note);
  if (task.canStop) {
    const stop = document.createElement('button');
    stop.className = 'btn small';
    stop.textContent = 'Отменить задачу';
    stop.onclick = () => {
      task.stop();
      $('tasksPopover').focus();
    };
    row.append(stop);
  } else row.append(cardText('Эту задачу остановить нельзя.'));
  return row;
}

function openTasks() {
  if (!runningTasks.length) return;
  $('tasksList').replaceChildren();
  syncTasks();
  syncTaskRows();
  showPopover($('tasksPopover'), $('tasksBtn'), {isColumn: true});
}
$('tasksBtn').onclick = () => {
  if (isPopoverOpen($('tasksPopover'))) closePopover(true);
  else openTasks();
};

/** The heights of a task as a small shaded picture. */
function drawTaskPreview(task, heights, n) {
  if (!isPopoverOpen($('tasksPopover')) && task.preview) return;
  const side = TASK_PREVIEW_SIDE;
  if (!task.preview) {
    task.preview = document.createElement('canvas');
    task.preview.width = task.preview.height = side;
    task.preview.setAttribute('role', 'img');
    task.preview.setAttribute('aria-label', 'Рельеф сейчас');
  }
  const context = task.preview.getContext('2d');
  const image = context.createImageData(side, side);
  const step = n / side;
  const metres = ((task.doc.km * 1000) / n) * step;
  const at = (x, y) =>
    heights[Math.min(n - 1, Math.floor(y * step)) * n + Math.min(n - 1, Math.floor(x * step))];
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const height = at(x, y);
      const slope = (at(Math.max(0, x - 1), Math.max(0, y - 1)) - height) / metres;
      const light = clamp(0.72 - slope * 1.6, 0.25, 1.1);
      const colour = height < seaLevel() ? [70, 105, 125] : [214, 205, 182];
      image.data.set([...colour.map((value) => value * light), 255], (y * side + x) * 4);
    }
  context.putImageData(image, 0, 0);
  syncTasksSoon();
}
