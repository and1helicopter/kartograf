/* ================= «Сохранённые виды»: the panel over the active view ================= */
let renamedView = ''; // the id of the view whose name is being typed

const isViewsPanelShown = () =>
  cameraOptions.isViewsShown && isHome() && !(WALK.isOn && space === 'scene');

/** Tells why a combination cannot be given; an empty text hides the line. */
function noteViews(text) {
  setText($('viewsNote'), text);
  setHidden($('viewsNote'), !text);
}

/** A key that a command of the page has got since then does not reach the saved view. */
function viewKeyTaker(saved) {
  if (!saved.key) return null;
  const command = COMMANDS.get(VIEW_COMMAND + saved.id);
  return keyConflicts(command, [saved.key])[0]?.other || null;
}

function startViewKey(saved, button) {
  noteViews('');
  startCapture(COMMANDS.get(VIEW_COMMAND + saved.id), button, {
    note: noteViews,
    render: renderViews,
  });
}

function savedViewItems(saved) {
  const at = savedViews().indexOf(saved);
  const {id} = saved;
  const row = () => $('viewsList').querySelector(`[data-saved="${id}"]`);
  return [
    {label: 'Обновить по текущему виду', run: () => updateSavedView(id)},
    {
      label: 'Переименовать',
      run() {
        if (!mayChangeViews()) return;
        renamedView = id;
        renderViews();
      },
    },
    {
      label: 'Назначить клавишу',
      run: () => mayChangeViews() && startViewKey(saved, row().querySelector('.viewkey')),
    },
    {
      label: 'Убрать клавишу',
      blocked: saved.key ? '' : 'Клавиша не назначена',
      run: () => mayChangeViews() && COMMANDS.get(VIEW_COMMAND + id).keepKey([]),
    },
    '',
    {label: 'Выше', blocked: at ? '' : 'Это первый вид', run: () => moveSavedView(id, -1)},
    {
      label: 'Ниже',
      blocked: savedViews()[at + 1] ? '' : 'Это последний вид',
      run: () => moveSavedView(id, 1),
    },
    '',
    {label: 'Удалить', run: () => deleteSavedView(id)},
  ];
}

function nameField(saved) {
  const field = document.createElement('input');
  field.value = saved.name;
  field.maxLength = MAX_VIEW_NAME;
  field.setAttribute('aria-label', 'Название вида');
  const finish = (isKept) => {
    if (renamedView !== saved.id) return; // the field loses the focus once more when it is taken away
    renamedView = '';
    if (isKept) renameSavedView(saved.id, field.value);
    renderViews();
  };
  field.onblur = () => finish(true);
  field.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    finish(e.key === 'Enter');
    focusMap();
  };
  return field;
}

/** Whether the camera visits the view on its travel. */
function travelMark(saved) {
  const mark = document.createElement('input');
  mark.type = 'checkbox';
  mark.checked = !saved.isSkipped;
  mark.title = 'Включить в пролёт';
  mark.setAttribute('aria-label', 'Включить в пролёт');
  mark.onchange = () => {
    if (mayChangeViews()) {
      saved.isSkipped = !mark.checked;
      savedViewsChanged();
    } else mark.checked = !saved.isSkipped;
  };
  return mark;
}

function viewRow(saved) {
  const row = document.createElement('li');
  row.dataset.saved = saved.id;
  if (renamedView === saved.id) {
    row.append(nameField(saved));
    return row;
  }
  const show = document.createElement('button');
  show.className = 'viewname';
  show.dataset.noi18n = '';
  show.textContent = saved.name;
  show.title = saved.name;
  show.onclick = () => recallSavedView(saved.id);
  const kind = document.createElement('small');
  kind.textContent = saved.view === 'scene' ? '3D' : '2D';
  const key = document.createElement('button');
  key.className = 'viewkey';
  const taker = viewKeyTaker(saved);
  key.textContent = saved.key || '+';
  key.classList.toggle('taken', !!taker);
  if (saved.key) key.dataset.noi18n = '';
  key.title = taker
    ? `Клавишу сейчас занимает команда «${tr(taker.name)}»`
    : 'Клавиша этого вида. Щёлкните, чтобы назначить';
  key.onclick = () => mayChangeViews() && startViewKey(saved, key);
  const menu = document.createElement('button');
  menu.className = 'panebtn';
  menu.innerHTML = studioIcon('dots');
  menu.title = 'Действия с видом';
  menu.setAttribute('aria-haspopup', 'menu');
  menu.onclick = () => toggleMenu(menu, savedViewItems(saved));
  row.append(travelMark(saved), show, kind, key, menu);
  return row;
}

function renderViews() {
  const list = $('viewsList');
  const at = list.ownerDocument.activeElement?.closest?.('[data-saved]')?.dataset.saved;
  list.replaceChildren(...savedViews().map(viewRow));
  setHidden($('viewsEmpty'), savedViews().length > 0);
  syncTravel();
  const row = at && list.querySelector(`[data-saved="${at}"]`);
  const field = list.querySelector('input');
  if (field) {
    field.focus({preventScroll: true});
    field.select();
  } else if (row) row.querySelector('.viewname').focus({preventScroll: true});
}

/** The panel stands in the active view, like the one of the navigation. */
function syncViewsPanel() {
  const panel = $('viewsPanel');
  if (!active) return;
  setHidden(panel, !isViewsPanelShown());
  if (panel.hidden) return;
  moveTo($(space === 'scene' ? 'sceneBody' : 'mapBody'), panel);
  renderViews();
}

$('viewsAdd').onsubmit = (e) => {
  e.preventDefault();
  if (!addSavedView($('viewsName').value)) return;
  $('viewsName').value = '';
};
$('viewsClose').onclick = () => {
  stopTravel(); // its controls go away with the panel
  setCameraOptions({isViewsShown: false});
  focusMap();
};

addCommands([
  {
    id: 'savedViews',
    name: 'Сохранённые виды',
    desc: 'Запомнить место, ракурс и слои под своим названием, вернуться к ним из списка или клавишей.',
    spaces: HOME_SPACES,
    keepsPause: true,
    run: () => setCameraOptions({isViewsShown: !cameraOptions.isViewsShown}),
    isOn: () => cameraOptions.isViewsShown,
    block: () => blockOutsideMap() || blockOfWalk(),
  },
]);
