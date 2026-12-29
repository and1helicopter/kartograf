/* ================= Layout: what is remembered, and what a window of this size can show ================= */
const LAYOUT_KEY = 'kartograf.layout';
const OLD_STUDIO_KEY = 'kartograf.studio'; // the page before 0.0.0.8: «Studio» docked the settings on the right
const PANEL_WIDTH = {min: 240, max: 480};
const STRIP_PLACES = ['top', 'bottom', 'left', 'right', 'float'];
const PANEL_PLACES = ['float', 'left', 'right'];
const SIDE_MODES = ['stack', 'row', 'tabs'];
const PANEL_IDS = ['props', 'structure'];
const MAX_NAMED_LAYOUTS = 20;

const OPTION_CHOICES = {
  density: ['compact', 'normal'],
  icons: ['colour', 'line'],
  groupIcon: [16, 20, 24],
  toolIcon: [16, 20, 24],
  fontMenu: [12, 13, 14, 16],
  fontTool: [12, 13, 14, 16],
  fontPanel: [12, 13, 14, 16],
  fontProps: [12, 13, 14, 16],
};
/** The parts of the page that Tab can leave on the screen. */
const BARE_PARTS = {
  header: 'Шапка',
  groups: 'Группы инструментов',
  tools: 'Инструменты',
  panels: 'Панели',
  status: 'Строка состояния',
};

function defaultLayout() {
  return {
    strips: {
      groups: {place: 'top', x: 24, y: 24},
      tools: {place: 'top', x: 24, y: 72},
    },
    panels: {
      props: {
        isOpen: true,
        place: 'float',
        x: null,
        y: null,
        width: 300,
        isFolded: false,
        isAuto: false,
      },
      structure: {
        isOpen: false,
        place: 'left',
        x: null,
        y: null,
        width: 280,
        isFolded: false,
        isAuto: false,
      },
    },
    sides: {
      left: {mode: 'stack', active: 'props'},
      right: {mode: 'stack', active: 'props'},
    },
    pins: [],
    hiddenGroups: [],
    options: {
      density: 'compact',
      icons: 'colour',
      groupIcon: 20,
      toolIcon: 20,
      fontMenu: 13,
      fontTool: 13,
      fontPanel: 13,
      fontProps: 13,
      hasLabels: true,
      showsUnavailable: true,
      bareKeeps: [],
    },
  };
}

/* ---------- reading: field by field, a broken one falls back to its default ---------- */

const asObject = (value) => (value && typeof value === 'object' ? value : {});
const pickOne = (value, choices, fallback) => (choices.includes(value) ? value : fallback);
const pickFlag = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
const pickPlace = (value, fallback) =>
  Number.isFinite(value) ? clamp(Math.round(value), 0, 10000) : fallback;
const pickList = (value, isKnown) =>
  Array.isArray(value)
    ? [...new Set(value.filter((id) => typeof id === 'string' && isKnown(id)))]
    : [];

function readStrip(raw, base) {
  const {place, x, y} = asObject(raw);
  return {
    place: pickOne(place, STRIP_PLACES, base.place),
    x: pickPlace(x, base.x),
    y: pickPlace(y, base.y),
  };
}

function readPanel(raw, base) {
  const {isOpen, place, x, y, width, isFolded, isAuto} = asObject(raw);
  return {
    isOpen: pickFlag(isOpen, base.isOpen),
    place: pickOne(place, PANEL_PLACES, base.place),
    x: pickPlace(x, base.x),
    y: pickPlace(y, base.y),
    width: Number.isFinite(width) ? clamp(width, PANEL_WIDTH.min, PANEL_WIDTH.max) : base.width,
    isFolded: pickFlag(isFolded, base.isFolded),
    isAuto: pickFlag(isAuto, base.isAuto),
  };
}

function readOptions(raw, base) {
  const given = asObject(raw);
  const options = {
    hasLabels: pickFlag(given.hasLabels, base.hasLabels),
    showsUnavailable: pickFlag(given.showsUnavailable, base.showsUnavailable),
    bareKeeps: pickList(given.bareKeeps, (id) => Object.hasOwn(BARE_PARTS, id)),
  };
  for (const [name, choices] of Object.entries(OPTION_CHOICES))
    options[name] = pickOne(given[name], choices, base[name]);
  return options;
}

/** A layout from storage, with every unknown or broken field replaced by the default one. */
function readLayout(raw) {
  const base = defaultLayout();
  const {strips, panels, sides, pins, hiddenGroups, options} = asObject(raw);
  const readSide = (name) => {
    const {mode, active: shown} = asObject(asObject(sides)[name]);
    return {
      mode: pickOne(mode, SIDE_MODES, base.sides[name].mode),
      active: pickOne(shown, PANEL_IDS, base.sides[name].active),
    };
  };
  return {
    strips: {
      groups: readStrip(asObject(strips).groups, base.strips.groups),
      tools: readStrip(asObject(strips).tools, base.strips.tools),
    },
    panels: {
      props: readPanel(asObject(panels).props, base.panels.props),
      structure: readPanel(asObject(panels).structure, base.panels.structure),
    },
    sides: {left: readSide('left'), right: readSide('right')},
    pins: pickList(pins, (id) => COMMANDS.has(id)),
    hiddenGroups: pickList(hiddenGroups, (id) => !!groupById(id)),
    options: readOptions(options, base.options),
  };
}

const readLayoutName = (value) => (typeof value === 'string' ? value.trim().slice(0, 40) : '');

function readNamedLayouts(raw) {
  if (!Array.isArray(raw)) return [];
  const named = [];
  for (const item of raw) {
    const name = readLayoutName(asObject(item).name);
    if (!name || named.some((other) => other.name === name)) continue;
    named.push({name, layout: readLayout(item.layout)});
  }
  return named.slice(0, MAX_NAMED_LAYOUTS);
}

/** Text under a key of localStorage; null when there is none or the browser refuses. */
function storedText(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage is optional
  }
}

/** @returns {{layout: object, named: object[]}} */
function loadLayout() {
  const text = storedText(LAYOUT_KEY);
  let raw = null;
  try {
    raw = JSON.parse(text);
  } catch {
    // broken text: the standard layout
  }
  const layout = readLayout(asObject(raw).layout);
  if (text === null && storedText(OLD_STUDIO_KEY) === '1') layout.panels.props.place = 'right';
  return {layout, named: readNamedLayouts(asObject(raw).named)};
}

const storedLayout = loadLayout();
// eslint-disable-next-line prefer-const -- assigned in arrangement.js, which shares this scope
let frameLayout = storedLayout.layout;
// eslint-disable-next-line prefer-const -- assigned in interface-settings.js, which shares this scope
let namedLayouts = storedLayout.named;

function saveLayout() {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify({layout: frameLayout, named: namedLayouts}));
  } catch {
    // storage is optional: the layout then lasts until the page closes
  }
}

/* ---------- what a window of this width shows ---------- */

const FIT_WIDTH = {panels: 1100, headTexts: 1180, headMenus: 860, name: 760};

/**
 * What the saved layout becomes in a window: computed every time and never saved, so that widening the window brings
 * the layout of the person back.
 * @param {object} layout
 * @param {number} width of the window, CSS px
 */
function fitLayout(layout, width) {
  const isNarrow = width < FIT_WIDTH.panels;
  const panels = {};
  for (const id of PANEL_IDS) {
    const {isOpen, place, isAuto} = layout.panels[id];
    const isDocked = place !== 'float';
    panels[id] = {isOpen, place, isTab: isDocked && (isAuto || isNarrow)};
  }
  return {
    panels,
    hasHeadTexts: width >= FIT_WIDTH.headTexts,
    hasMenuBar: width >= FIT_WIDTH.headMenus,
    hasBrandName: width >= FIT_WIDTH.name,
  };
}
