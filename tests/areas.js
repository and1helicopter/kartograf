// The map from the areas of the program to their test cases. Plain data, edited by hand; tests/run.js reads it.
//
//   a new source file   → put it into an area folder under src/js and add its @include line to src/index.html;
//                         nothing to change here
//   a new test case     → add it to QUICK or LONG and to every area it checks
//   a new part          → add it to SPLIT if its case is there
//   any other new file  → give it a rule in RULES
//
// `name:part` picks one part of a case listed in SPLIT. Every run checks this map first and names what is missing.
'use strict';

// The quick set, in the order of running.
const QUICK = [
  'studio',
  'select',
  'panels',
  'layers',
  'object-tree',
  'hidden-objects',
  'unseen-changes',
  'settlement-card',
  'object-folders',
  'object-flags',
  'marquee',
  'ribbon',
  'shell',
  'shell-state',
  'shell-focus',
  'layouts',
  'map-views',
  'map-controls',
  'history',
  'history-edges',
  'history-origins',
  'history-lists',
  'drafts',
  'tasks',
  'saving',
  'save-marks',
  'unread-history',
  'destination',
  'leaving',
  'questions',
  'start-page',
  'recovery',
  'reopened',
  'map-camera',
  'map-names',
  'map-live',
  'cards',
  'dialogs',
  'planning',
  'views',
  'tools',
  'tabs',
  'sketch',
  'rivers',
  'peak',
  'brush-high',
  'local-edits',
  'style',
  'ui',
  'save',
  'safety',
  'simple',
  'objects',
  'height',
  'lakes',
  'manual',
  'vegetation',
  'view3d-edit',
  'view3d-quality',
  'view3d-natural',
  'tunnels3d',
  'glb-edit',
  'walk3d',
  'grid',
  'realism3d',
  'solids3d',
  'relief3d',
  'relief3d-range',
  'relief3d-store',
  'relief3d-view',
  'relief3d-edit',
  'relief3d-dialog',
  'targets',
];

// Long exports: they run with --all or by name.
const LONG = ['relief3d-export', 'export-hires', 'hires-zoom', 'style-export'];

// Cases whose parts run one by one, each with its own time limit. List every part the case has in its PARTS.
const SPLIT = {
  tunnels3d: ['glb', 'shapes', 'narrow', 'wide', 'changed'],
  grid: ['map', 'view', 'walk'],
  layouts: ['screen', 'start', 'fits1920', 'fits1440', 'fits1366', 'fits960', 'fits683'],
};

// Everything in `folder` belongs to the area. A case may be in several areas.
const AREAS = {
  // Shared by all areas, so it selects a smoke set: a little of everything, about 2 minutes.
  core: {
    folder: 'src/js/core',
    cases: [
      'ui',
      'save',
      'tools',
      'rivers',
      'lakes',
      'vegetation',
      'height',
      'views',
      'view3d-edit',
      'planning',
      'history',
      'history-edges',
      'history-origins',
      'history-lists',
      'object-tree',
      'hidden-objects',
      'unseen-changes',
      'settlement-card',
      'object-folders',
      'object-flags',
      'tasks',
      'reopened',
    ],
    note: 'a shared file changed: run `npm test` before the branch is merged',
  },
  project: {
    folder: 'src/js/project',
    cases: [
      'select',
      'save',
      'safety',
      'saving',
      'save-marks',
      'unread-history',
      'destination',
      'leaving',
      'questions',
      'start-page',
      'recovery',
      'reopened',
      'dialogs',
      'objects',
      'height',
      'targets',
    ],
  },
  surface: {
    folder: 'src/js/surface',
    cases: [
      'select',
      'tools',
      'brush-high',
      'local-edits',
      'peak',
      'manual',
      'view3d-edit',
      'drafts',
      'tasks',
    ],
  },
  water: {
    folder: 'src/js/water',
    cases: ['rivers', 'lakes', 'planning'],
  },
  underground: {
    folder: 'src/js/underground',
    cases: ['tunnels3d', 'glb-edit', 'studio', 'walk3d'],
  },
  towns: {
    folder: 'src/js/towns',
    cases: ['select', 'panels', 'cards', 'planning', 'tabs', 'solids3d', 'realism3d'],
  },
  generate: {
    folder: 'src/js/generate',
    cases: ['sketch', 'simple', 'dialogs'],
  },
  map2d: {
    folder: 'src/js/map2d',
    cases: ['views', 'layouts', 'layers', 'style', 'tools', 'grid:map'],
  },
  relief: {
    folder: 'src/js/relief',
    cases: [
      'relief3d',
      'relief3d-range',
      'relief3d-store',
      'relief3d-view',
      'relief3d-edit',
      'relief3d-export',
      'hires-zoom',
    ],
  },
  view3d: {
    folder: 'src/js/view3d',
    cases: [
      'view3d-edit',
      'view3d-quality',
      'view3d-natural',
      'relief3d-view',
      'relief3d-edit',
      'grid:view',
      'map-camera',
      'map-names',
      'map-live',
      'height',
      'realism3d',
      'solids3d',
    ],
  },
  plants: {
    folder: 'src/js/plants',
    cases: ['vegetation', 'realism3d'],
  },
  walk: {
    folder: 'src/js/walk',
    cases: ['walk3d', 'solids3d', 'grid:walk', 'map-controls', 'map-camera', 'map-live'],
  },
  atlas: {
    folder: 'src/js/atlas',
    cases: ['studio'],
  },
  export: {
    folder: 'src/js/export',
    cases: [
      'dialogs',
      'targets',
      'planning',
      'objects',
      'glb-edit',
      'ui',
      'studio',
      'relief3d-dialog',
      'relief3d-export',
      'export-hires',
      'style-export',
    ],
  },
  selection: {
    folder: 'src/js/selection',
    cases: [
      'object-tree',
      'hidden-objects',
      'unseen-changes',
      'settlement-card',
      'object-folders',
      'object-flags',
      'marquee',
      'layers',
      'panels',
      'cards',
      'history-edges',
      'map-views',
    ],
  },
  shell: {
    folder: 'src/js/shell',
    cases: [
      'select',
      'panels',
      'layers',
      'object-tree',
      'hidden-objects',
      'unseen-changes',
      'settlement-card',
      'object-folders',
      'object-flags',
      'marquee',
      'shell',
      'shell-state',
      'shell-focus',
      'ribbon',
      'layouts',
      'map-views',
      'map-controls',
      'map-camera',
      'map-names',
      'map-live',
      'cards',
      'dialogs',
      'ui',
      'views',
      'simple',
      'tabs',
      'studio',
      'save',
      'safety',
      'saving',
      'save-marks',
      'unread-history',
      'destination',
      'leaving',
      'questions',
      'start-page',
      'recovery',
      'reopened',
    ],
  },
};

// Files that need something else than the cases of their folder. `*` stays inside one folder, `**` does not.
// The rule for one file wins over patterns and area folders; among those the longest one wins.
//
//   areas       the cases of these areas
//   cases       these cases
//   itself      the file is a test case and selects itself
//   requiredBy  the cases that `require` the file
//   note        a reminder printed with the selection
//   {}          no cases
const RULES = {
  // Two files still mix areas.
  'src/js/surface/geometry-tools.js': {
    areas: ['surface'],
    cases: ['rivers', 'lakes', 'vegetation', 'objects', 'safety'],
  },
  'src/js/export/ground-textures.js': {
    areas: ['export'],
    cases: ['relief3d', 'style', 'hires-zoom'],
  },

  // One grid state for 2D, 3D and walk mode
  'src/js/map2d/grid.js': {areas: ['map2d'], cases: ['grid']},

  // Shared by everything
  'tools/build.js': {areas: ['core']},
  'package.json': {areas: ['core']},
  'package-lock.json': {areas: ['core']},

  // The rest of the page
  'src/index.html': {areas: ['shell']},
  'src/*.css': {areas: ['shell']},
  'src/assets/**': {areas: ['generate']},
  'tools/i18n/**': {cases: ['style', 'ui']},

  // Tests
  'tests/cases/*.js': {itself: true},
  'tests/read-zip.js': {requiredBy: true},
  'tests/relief-page.js': {requiredBy: true},
  'tests/view3d-appearance.js': {requiredBy: true},
  'tests/session.js': {requiredBy: true},
  'tests/history-steps.js': {requiredBy: true},
  'tests/structure-steps.js': {requiredBy: true},
  'tests/saving-steps.js': {requiredBy: true},
  'tests/fake-storage.js': {requiredBy: true},
  'tests/ui.js': {cases: ['ui', 'ribbon', 'cards', 'dialogs', 'panels', 'tools']},
  'tests/run.js': {cases: ['save']},
  'tests/areas.js': {cases: ['save']},

  'unity/**': {cases: ['targets'], note: 'the importer changed: run `npm run unity:check`'},
  'examples/**': {cases: ['view3d-quality']},

  // Nothing to run in a browser
  'docs/**': {},
  '*.md': {},
  'VERSION': {},
  '.gitignore': {},
  '.gitattributes': {},
  '.editorconfig': {},
  '.prettier*': {},
  'eslint.config.js': {},
  'jsconfig.json': {},
  '.codex/**': {},
  'start-kartograf.bat': {},
  'tools/dev.js': {},
  'tools/make-template-pictures.js': {},
  'tools/pack-unity.js': {},
  'tools/check-unity.js': {},
};

module.exports = {QUICK, LONG, SPLIT, AREAS, RULES};
