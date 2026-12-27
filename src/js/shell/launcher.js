/* ================= Finding a tool: the launcher, the palette of Studio and the quick tools ================= */
const TOOL_GROUPS = [
  {
    id: 'relief',
    name: 'Рельеф',
    tab: 'nature',
    tools: [
      'terrain',
      'raise',
      'smooth',
      'flatten',
      'peak',
      'ridge',
      'rock',
      'rough',
      'erode',
      'terrace',
      'cliff',
      'canyon',
    ],
  },
  {
    id: 'water',
    name: 'Вода',
    tab: 'nature',
    tools: ['river', 'lake', 'runoff', 'falls', 'erase'],
  },
  {
    id: 'cover',
    name: 'Биомы',
    tab: 'nature',
    tools: ['biome', 'materials', 'veg', 'zone', 'poi', 'erase'],
  },
  {
    id: 'struct',
    name: 'Объекты',
    tab: 'struct',
    tools: ['poi', 'town', 'road', 'plot', 'erase'],
  },
  {id: 'regions', name: 'Регионы', tab: 'nature', tools: ['region', 'select']},
  {id: 'skLand', name: 'Суша и вода', tab: 'sketch', tools: ['sk_land', 'sk_sea']},
  {id: 'skForms', name: 'Формы', tab: 'sketch', tools: ['sk_ridge', 'sk_valley', 'sk_gorge']},
  {id: 'skLines', name: 'Реки и дороги', tab: 'sketch', tools: ['sk_river', 'sk_road']},
  {id: 'skMarks', name: 'Метки и правка', tab: 'sketch', tools: ['sk_mark', 'sk_erase', 'hand']},
];
const TOOL_LABELS = {
  raise: 'Высота',
  veg: 'Растения',
  sk_gorge: 'Ущелье',
  hand: 'Сдвиг',
};
// the same tool stands in two groups and then works with the things of its group
const GROUP_TOOL_LABELS = {'cover:poi': 'Природное место', 'struct:poi': 'Объект'};
const toolLabel = (t) => TOOL_LABELS[t.id] || t.short || t.name;
const toolById = (id) => TOOLS.find((t) => t.id === id);

const isSculpting = () => space === 'scene' && v3.edit;
/** Whether the workspace works with tools at present. */
const hasTools = () => space === 'map' || space === 'sketch' || isSculpting();

/** The groups with the tools that work in this document and workspace. */
function toolGroups() {
  const isUsable = (id, group) => {
    if (isSculpting()) return BRUSH_TOOLS.includes(id);
    if (group.tab === 'sketch' ? !inSketch() : inSketch()) return false;
    return !(toolById(id).worldOnly && isRegion());
  };
  return TOOL_GROUPS.map((group) => ({
    ...group,
    tools: group.tools.filter((id) => isUsable(id, group)),
  })).filter((group) => group.tools.length);
}

/** Arms a tool of a group: the group decides whether objects and deletion mean nature or structures. */
function pickTool(id, groupTab) {
  if (space === 'map' && ['nature', 'struct'].includes(groupTab)) setTab(groupTab);
  setTool(id);
}

/** Arms a tool by its key. The launcher or a menu of the dock that was open has nothing more to offer. */
function takeToolByKey(id) {
  setTool(id);
  if (tool === id && openPopover && $('dockWrap').contains(openPopover.panel)) closePopover(true);
}

// these two work with nature or with structures: their key keeps to the kind in use (`tab`)
const SHARED_TOOLS = ['poi', 'erase'];
const isKeyFor = (id, kind) => !!toolById(id).key && (!SHARED_TOOLS.includes(id) || kind === tab);

/** The description of a tool, with its key when the key arms this very entry. */
function toolHint(id, kind) {
  const {desc, key} = toolById(id);
  return tr(desc) + (isKeyFor(id, kind) ? ` (${key})` : '');
}

function toolEntry(t, group) {
  const button = document.createElement('button');
  button.className = 'tool';
  button.dataset.tool = t.id;
  button.dataset.tab = group.tab;
  const label = GROUP_TOOL_LABELS[`${group.id}:${t.id}`] || toolLabel(t);
  button.innerHTML = `${ICONS[t.id]}<span class="n">${label}</span>${t.key ? `<kbd>${t.key}</kbd>` : ''}`;
  button.onclick = () => {
    if ($('launcher').contains(button)) closePopover(true);
    pickedGroup = group.id;
    pickTool(t.id, group.tab);
  };
  return button;
}

let pickedGroup = ''; // where the tool was taken: «Удалить» of water and of biomes is one tool, one entry is current

/** Marks the entry of the armed tool and shows every key where it leads. */
function syncToolEntries(box) {
  const entries = [...box.querySelectorAll('.tool')];
  const isArmed = ({dataset}) =>
    dataset.tool === tool && (!SHARED_TOOLS.includes(tool) || dataset.tab === tab);
  const groupOf = (entry) => entry.closest('section').dataset.group;
  const armed = entries.filter(isArmed);
  const current = armed.find((entry) => groupOf(entry) === pickedGroup) || armed[0];
  for (const entry of entries) {
    const {tool: id, tab: kind} = entry.dataset;
    const hint = toolHint(id, kind);
    if (entry.title !== hint) entry.title = hint;
    const key = entry.querySelector('kbd');
    if (key) setHidden(key, !isKeyFor(id, kind));
    entry.setAttribute('aria-pressed', String(entry === current));
  }
}

/** Fills the launcher or the palette; the buttons stay as they are while the set of tools does not change. */
function fillToolGroups(box) {
  const groups = toolGroups();
  const key = groups.map((group) => `${group.id}:${group.tools}`).join();
  if (box.dataset.tools !== key) {
    box.dataset.tools = key;
    box.replaceChildren(
      ...groups.map((group) => {
        const part = document.createElement('section');
        part.dataset.group = group.id;
        const title = document.createElement('h3');
        title.id = `${box.id}-${group.id}`;
        title.textContent = group.name;
        part.setAttribute('role', 'group');
        part.setAttribute('aria-labelledby', title.id);
        const list = document.createElement('div');
        list.className = 'tools';
        list.append(...group.tools.map((id) => toolEntry(toolById(id), group)));
        part.append(title, list);
        return part;
      }),
    );
  }
  syncToolEntries(box);
}

/* ---------- quick tools ---------- */

// The last used tools of each kind of workspace, four at a time. A new one takes the place of the one left longest ago.
const quickTools = {
  map: ['terrain', 'raise', 'river', 'poi'],
  sculpt: ['terrain', 'raise', 'smooth', 'flatten'],
  sketch: ['sk_land', 'sk_ridge', 'sk_mark', 'sk_river'],
};
const quickUsed = Object.fromEntries(
  Object.entries(quickTools).map(([kind, ids]) => [kind, [...ids]]), // most recent first
);
const quickKind = () => (inSketch() ? 'sketch' : isSculpting() ? 'sculpt' : 'map');

function noteQuickTool(id) {
  if (!hasTools() || ['select', 'hand'].includes(id)) return;
  const kind = quickKind(),
    shown = quickTools[kind];
  if (!shown.includes(id)) {
    const oldest = quickUsed[kind].findLast((used) => shown.includes(used));
    shown[shown.indexOf(oldest)] = id;
  }
  quickUsed[kind] = [id, ...quickUsed[kind].filter((used) => used !== id)];
}

/** What a quick button arms. «Объект» means a building or a city until natural places are in hand. */
const quickTab = (id) => (id === 'poi' && tool !== 'poi' ? 'struct' : tab);
const quickLabel = (id) =>
  id === 'poi' && quickTab(id) === 'nature'
    ? GROUP_TOOL_LABELS['cover:poi']
    : toolLabel(toolById(id));

function syncQuickTools() {
  if (!hasTools()) return;
  noteQuickTool(tool);
  const box = $('quickTools');
  const ids = quickTools[quickKind()];
  ids.forEach((id, i) => {
    let button = box.children[i];
    if (!button) {
      button = document.createElement('button');
      button.className = 'dockbtn quick';
      button.onclick = () => {
        const {tool: chosen} = button.dataset;
        pickTool(chosen, quickTab(chosen));
      };
      box.append(button);
    }
    const label = quickLabel(id);
    const shown = `${id}:${label}`;
    if (button.dataset.shown !== shown) {
      button.dataset.shown = shown;
      button.dataset.tool = id;
      button.setAttribute('aria-label', id === 'poi' ? label : toolById(id).name);
      button.innerHTML = `${ICONS[id]}<span class="n">${label}</span>`;
    }
    const hint = toolHint(id, quickTab(id));
    if (button.title !== hint) button.title = hint;
    button.setAttribute('aria-pressed', String(id === tool));
  });
  const rest = inSketch() ? 'hand' : 'select';
  const select = $('selectBtn');
  if (select.dataset.tool !== rest) {
    select.dataset.tool = rest;
    select.innerHTML = `${ICONS[rest]}<span class="n">${toolLabel(toolById(rest))}</span>`;
    select.title =
      rest === 'hand' ? 'Сдвиг карты (H)' : 'Выбор: щелчок ничего не меняет на карте (H или Esc)';
  }
  select.hidden = isSculpting();
  select.setAttribute('aria-pressed', String(tool === rest));
}

/** Everything that lists tools follows the tool, the document and the workspace. */
function renderRail() {
  if (hasTools()) {
    fillToolGroups($('launcherTools'));
    fillToolGroups($('paletteTools'));
  }
  syncQuickTools();
  syncDock();
}

// the hints are written in the language of the page and have no Russian source to go back to
i18nHooks.push(() => {
  if (active) renderRail();
});

$('selectBtn').onclick = () => setTool(inSketch() ? 'hand' : 'select');
bindPopover($('launchBtn'), $('launcher'), () => ({
  focus: $('launcherTools').querySelector('[aria-pressed="true"]'),
}));

/** The key `/`: the launcher, or the palette where Studio shows all tools already. */
function openToolList() {
  if (!isPaletteShown()) {
    $('launchBtn').click();
    return;
  }
  const palette = $('paletteTools');
  (palette.querySelector('[aria-pressed="true"]') || palette.querySelector('.tool'))?.focus();
}
/** The description of the tool under the pointer or the focus. */
function describeTool({target}) {
  const id = target.closest?.('.tool')?.dataset.tool;
  if (id) $('launcherHint').textContent = toolById(id).desc;
}
$('launcher').addEventListener('pointerover', describeTool);
$('launcher').addEventListener('focusin', describeTool);
