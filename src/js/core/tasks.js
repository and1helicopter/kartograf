/* ================= Tasks: long jobs, what they lock and how they are stopped ================= */
// A job either works on a copy of the heights of one document («heights»: everything else there can be edited) or
// replaces or reads the whole project («project»: nothing can be edited, the camera is free). One that works beside the map
// («nothing») locks nothing, stops by itself when the map changes, and never holds anything up.
const TASK_SLICE = 25; // ms of work before the page may answer input

/**
 * @typedef {object} Task
 * @property {number} id
 * @property {string} name
 * @property {object} doc
 * @property {'heights'|'project'|'nothing'} locks
 * @property {boolean} canStop
 * @property {string} stage
 * @property {?number} share 0..1; null while the length is not known
 * @property {boolean} isStopped asked to stop: the job reads it between its slices
 * @property {?HTMLCanvasElement} preview its present state
 */

/** @type {Task[]} */
let runningTasks = [];
let lastTaskId = 0;

/** @param {{name: string, locks: Task['locks'], doc?: object, canStop?: boolean, onStop?: () => void}} options `onStop`: for a
 *   job that has its own way of being stopped */
function startTask({name, locks, doc = active, canStop = false, onStop}) {
  const task = {id: ++lastTaskId, name, doc, locks, canStop, stage: '', share: null};
  Object.assign(task, {
    isStopped: false,
    preview: null,
    show(stage, share = null) {
      Object.assign(task, {stage, share});
      syncTasksSoon();
    },
    stop() {
      if (!task.canStop) return;
      task.isStopped = true;
      onStop?.();
      syncTasksSoon();
    },
    end() {
      runningTasks = runningTasks.filter((one) => one !== task);
      taskLocksChanged();
    },
  });
  runningTasks.push(task);
  taskLocksChanged();
  return task;
}

function taskLocksChanged() {
  needsDraw = true;
  syncTasksSoon();
  renderHistorySoon();
  renderGeneration();
  syncStartPage();
}

const taskPause = (ms = 0) => new Promise((done) => setTimeout(done, ms));

/**
 * Goes through a long row of work in short slices.
 * @param {Task} task
 * @param {{total: number, chunk: number, work: (from: number, to: number) => void, show: (share: number) => void}} job
 * @returns {Promise<boolean>} false when the task has been stopped
 */
async function runInSlices(task, {total, chunk, work, show}) {
  let done = 0;
  while (done < total) {
    const start = performance.now();
    while (done < total && performance.now() - start < TASK_SLICE) {
      const next = Math.min(total, done + chunk);
      work(done, next);
      done = next;
    }
    show(done / total);
    await taskPause();
    if (task.isStopped) return false;
  }
  return true;
}

/* ---------- what is locked ---------- */

/** The tasks that something else has to wait for. */
const holdingTasks = () => runningTasks.filter(({locks}) => locks !== 'nothing');
const projectTask = () => runningTasks.find(({locks}) => locks === 'project');
/** Whether nothing in the project can be edited: a job has it, it is about to be left, or it is closed already. */
const isProjectBusy = () => !!projectBlock();
const heightsTask = (doc = active) =>
  runningTasks.find((task) => task.locks === 'heights' && task.doc === doc);

/** @returns {?Block} why nothing in the project can be edited */
function projectBlock() {
  const task = projectTask();
  if (!task && isProjectHeld) return {reason: HOLD_REASON};
  if (!task && isProjectClosed) return {reason: CLOSED_REASON};
  if (!task) return null;
  const reason = `Идёт задача «${task.name}»: до её конца карту можно только смотреть`;
  return {reason, fixLabel: 'Показать задачи', fix: openTasks};
}

/** @returns {?Block} why the heights of a document cannot be changed */
function heightsBlock(doc = active) {
  const task = heightsTask(doc);
  if (!task) return projectBlock();
  const reason = `Высоты заняты задачей «${task.name}». Объекты, биомы и названия менять можно`;
  return {reason, fixLabel: 'Показать задачи', fix: openTasks};
}

/** Whether no task has the heights; says which one has them. */
function areHeightsFree() {
  const block = heightsBlock();
  if (block) showBlock(null, block);
  return !block;
}
/** Asked by everything that is about to change the ground; says why when it must not. */
function mayChangeHeights() {
  const block = heightsBlock() || terrainLayerBlock('height');
  if (block) showBlock(null, block);
  return !block;
}

/**
 * Asked by the settings of the project and its style, which are no edits of a view. A dialog may cover the map, so the
 * reason is a toast.
 * @param {() => void} [restore] puts the control back to its value
 */
function mayEditProject(restore) {
  const block = projectBlock();
  if (!block) return true;
  toast(block.reason);
  restore?.();
  return false;
}

const waitText = ({name}) => `Сначала дождитесь конца задачи «${name}» или отмените её`;
/** A job that needs the whole project waits for the others. The reason is a toast: a dialog may cover the map. */
function mayStartProjectTask() {
  const [task] = holdingTasks();
  if (!isProjectHeld && !task) return true;
  toast(isProjectHeld ? HOLD_REASON : waitText(task));
  return false;
}

/** Opens another document of the project: a task that has the whole project may be working on the open one. */
function openDoc(doc) {
  if (isProjectBusy()) mayEdit();
  else activate(doc);
}

/* ---------- when the project is replaced or saved ---------- */

/** @returns {Promise<boolean>} whether the project may be replaced although a task is running */
async function mayLeaveTasks() {
  const [task] = holdingTasks();
  if (!task) return true;
  if (projectTask()) {
    toast(waitText(projectTask()));
    return false;
  }
  const text = `Задача «${task.name}» ещё не закончена. Вместе с картой пропадёт и она.`;
  return askBox('Прервать задачу?', text, 'Прервать');
}
/** Asks every task to stop and waits until the last one has left: one that cannot be stopped is short. */
async function stopAllTasks() {
  runningTasks.forEach((task) => task.stop());
  while (runningTasks.length) await taskPause(TASK_SLICE);
}
const stopTasksOf = (doc) =>
  runningTasks.filter((task) => task.doc === doc).forEach((task) => task.stop());

const isDocOpen = (doc) => docs.world === doc || docs.regions.includes(doc);

/**
 * Puts the finished heights of a task into its document as one step, whichever document is open now. A press that is
 * under way ends first: its step must not take the new ground for its own.
 * @param {Task} task
 * @param {Float32Array} heights
 * @param {boolean} [isStep] false for a document that has just been made: the ground is a part of making it
 * @returns {Promise<boolean>} false when the task was stopped or its document is gone
 */
async function commitHeights(task, heights, isStep = true) {
  const {doc, name} = task;
  while (isGestureOpen() && !task.isStopped) await taskPause(50);
  if (task.isStopped || !isDocOpen(doc)) return false;
  saveActive();
  if (isStep) startStep(doc, {name});
  else settleStep(doc);
  doc.elev.set(heights);
  absorbTerrain(doc); // `scheduleSave` looks only at the open one
  if (doc === active) markDirty(0, 0, N, N);
  else worldAround.world = null; // the picture of the world is older than its ground
  updUndo();
  scheduleSave();
  return true;
}
