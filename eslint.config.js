// ESLint for Kartograf. src/js/**/*.js are not modules: the build concatenates them into one
// function scope, so names defined in one file are used in others. Rules that need the whole
// scope (no-undef, unused top-level names) are therefore off; everything else is per file.
const js = require('@eslint/js');
const globals = require('globals');

const quality = {
  // Size limits are soft targets: warn, never block.
  'max-lines-per-function': ['warn', {max: 50, skipBlankLines: true, skipComments: true}],
  'max-lines': ['warn', {max: 400, skipBlankLines: true, skipComments: true}],
  'max-depth': ['warn', 4],
  'max-params': ['warn', 5],
  'max-statements-per-line': ['error', {max: 1}],
  'no-empty': ['error', {allowEmptyCatch: true}],
  // No id-length rule: short names are a review item (STYLE.md); as warnings they drown everything else.
  eqeqeq: ['error', 'always', {null: 'ignore'}],
  'no-var': 'error',
  'prefer-const': 'error',
  'no-unused-vars': ['warn', {vars: 'local', args: 'none', caughtErrors: 'none'}],
};

module.exports = [
  {ignores: ['dist/**', 'node_modules/**', 'tests/out/**', 'unity/**', 'docs/**']},
  js.configs.recommended,
  {
    files: ['src/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {...globals.browser, THREE: 'readonly'},
    },
    rules: {
      ...quality,
      'no-undef': 'off',
      'no-redeclare': 'off',
    },
  },
  {
    files: ['tools/**/*.js', 'tests/**/*.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {...globals.node, ...globals.browser},
    },
    rules: quality,
  },
];
