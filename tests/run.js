#!/usr/bin/env node
// Browser tests: builds the page, opens it in headless Chromium (Playwright) and runs scenarios from tests/cases/.
//
//   node tests/run.js                 → the quick set (about an hour without a graphics card)
//   node tests/run.js --all           → also the long exports (high-resolution tiles, styled worlds)
//   node tests/run.js peak style      → only these cases
//   node tests/run.js tunnels3d:glb   → one part of a case that is too long for one run
//   node tests/run.js --area water    → the cases of one or more areas
//   node tests/run.js --changed       → the cases for the files that differ from main (or from another base:
//                                       --changed HEAD), uncommitted and untracked files included
//   … --list                          → print the selection and stop
//
// The areas and the rules for other files are in tests/areas.js. --area and --changed leave long cases out
// unless --all is given too.
//
// Every case prints a JSON report with an "errors" list (exceptions on the page). A case passes when it exits
// normally and every "errors" list is empty. Reports go to tests/out/<case>.log, screenshots and exported
// archives to tests/out/ — look at them after a change to the rendering or the export.
'use strict';
const fs = require('fs'),
  path = require('path'),
  {execFileSync, spawn} = require('child_process');
const {build, writeDist, BuildError, ROOT} = require('../tools/build');
const {QUICK, LONG, SPLIT, AREAS, RULES} = require('./areas');

const CASES = path.join(__dirname, 'cases'),
  OUT = path.join(__dirname, 'out');
const TIMEOUT = 15 * 60 * 1000;

// PART (tests/session.js) makes a case skip its other parts. It is for a case file started by hand; left over in the
// shell it would turn a partial run into a PASS here. Windows ignores the case of the name, so `part` is dropped too.
const isPartFilter = (name) => name.toUpperCase() === 'PART';
const CASE_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !isPartFilter(name)),
);

const FLAGS = ['--all', '--area', '--changed', '--list'];

function fail(...lines) {
  console.error(lines.join('\n'));
  process.exit(2);
}

/** A split case as its parts; any other name as it is. */
const withParts = (name) => SPLIT[name]?.map((part) => `${name}:${part}`) || [name];

/** Files under a folder of the repository, as paths from its root with forward slashes. */
function filesIn(folder) {
  return fs.readdirSync(path.join(ROOT, folder), {withFileTypes: true}).flatMap((entry) => {
    const file = `${folder}/${entry.name}`;
    return entry.isDirectory() ? filesIn(file) : [file];
  });
}

const caseName = (file) => path.posix.basename(file, '.js');
const readCase = (name) => fs.readFileSync(path.join(CASES, name + '.js'), 'utf8');
const caseExists = (name) => fs.existsSync(path.join(CASES, name + '.js'));

/** Names of the parts a case defines in its `const PARTS = {…}`; empty if it has none. */
function partsIn(name) {
  let acorn;
  try {
    acorn = require('acorn');
  } catch {
    fail('acorn is not installed: run `npm install` first');
  }
  let program;
  try {
    program = acorn.parse(readCase(name), {ecmaVersion: 'latest', allowHashBang: true});
  } catch (e) {
    fail(`cannot read the parts of tests/cases/${name}.js: ${e.message}`);
  }
  const parts = program.body
    .flatMap((statement) => statement.declarations || [])
    .find(({id}) => id.name === 'PARTS');
  return (parts?.init.properties || []).map(({key}) => key.name ?? key.value);
}

/** Differences between SPLIT and the parts that its cases define, one line each. */
function splitProblems() {
  return Object.entries(SPLIT)
    .filter(([name]) => caseExists(name))
    .flatMap(([name, listed]) => {
      const defined = partsIn(name);
      const missing = listed.filter((part) => !defined.includes(part));
      const extra = defined.filter((part) => !listed.includes(part));
      return [
        ...missing.map((part) => `SPLIT: tests/cases/${name}.js has no part ${part}`),
        ...extra.map((part) => `tests/cases/${name}.js: part ${part} is not in SPLIT`),
      ];
    });
}

/** Source files that the page does not contain, one line each. */
function includeProblems() {
  const template = fs.readFileSync(path.join(ROOT, 'src/index.html'), 'utf8');
  const included = new Set([...template.matchAll(/^@include\s+(\S+)/gm)].map(([, file]) => file));
  return filesIn('src/js')
    .filter((file) => !included.has(file.slice('src/'.length)))
    .map((file) => `${file} has no @include line in src/index.html`);
}

/** Where tests/areas.js and the project do not match, one line per problem. */
function mapProblems() {
  const problems = [...splitProblems(), ...includeProblems()];
  const listed = [...QUICK, ...LONG];
  const runnable = new Set([...listed, ...listed.flatMap(withParts)]);
  const caseFiles = filesIn('tests/cases');
  const existing = new Set(caseFiles.map(caseName));
  const areas = Object.values(AREAS);

  for (const file of filesIn('src/js'))
    if (!areas.some((area) => file.startsWith(area.folder + '/')))
      problems.push(`${file} is in no area folder`);

  const covered = new Set(areas.flatMap((area) => area.cases.flatMap(withParts)));
  for (const file of caseFiles) {
    const name = caseName(file);
    if (!listed.includes(name)) problems.push(`${file} is neither in QUICK nor in LONG`);
    for (const id of withParts(name))
      if (!covered.has(id)) problems.push(`${file}: ${id} is in no area`);
  }

  for (const name of [...listed, ...Object.keys(SPLIT)])
    if (!existing.has(name)) problems.push(`no test case tests/cases/${name}.js`);
  for (const [where, {areas: areaNames = [], cases = []}] of [
    ...Object.entries(AREAS),
    ...Object.entries(RULES),
  ]) {
    for (const name of cases)
      if (!runnable.has(name))
        problems.push(`${where}: ${name} is neither a test case nor a part in SPLIT`);
    for (const name of areaNames)
      if (!Object.hasOwn(AREAS, name)) problems.push(`${where}: no area ${name}`);
  }
  return problems;
}

/** Whether a pattern of RULES covers the file: `*` is any text without a slash, `**` any text. */
function matches(pattern, file) {
  const source = pattern
    .split(/(\*\*?)/)
    .map((piece) => {
      if (piece === '**') return '.*';
      return piece === '*' ? '[^/]*' : piece.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${source}$`).test(file);
}

/** The rule for a file as {label, areas, cases, …}, or null if nothing covers it. */
function ruleFor(file) {
  if (Object.hasOwn(RULES, file)) return {label: `rule ${file}`, ...RULES[file]};
  const candidates = [
    ...Object.entries(RULES).map(([pattern, rule]) => ({
      pattern,
      label: `rule ${pattern}`,
      ...rule,
    })),
    ...Object.entries(AREAS).map(([name, {folder}]) => ({
      pattern: `${folder}/**`,
      label: `area ${name}`,
      areas: [name],
    })),
  ];
  return (
    candidates
      .filter(({pattern}) => matches(pattern, file))
      .sort((a, b) => b.pattern.length - a.pattern.length)[0] || null
  );
}

/** The cases that load a helper from tests/. */
function casesRequiring(helper) {
  const call = new RegExp(`require\\(\\s*['"]\\.\\./${caseName(helper)}(\\.js)?['"]\\s*\\)`);
  return filesIn('tests/cases')
    .map(caseName)
    .filter((name) => call.test(readCase(name)));
}

function casesOf(rule, file) {
  const cases = [...(rule.areas || []).flatMap((name) => AREAS[name].cases), ...(rule.cases || [])];
  if (rule.itself && fs.existsSync(path.join(ROOT, file))) cases.push(caseName(file));
  if (rule.requiredBy) cases.push(...casesRequiring(file));
  return cases;
}

function git(...params) {
  return execFileSync('git', params, {cwd: ROOT, encoding: 'utf8', stdio: 'pipe'});
}

/**
 * Files that differ between the working copy and its merge base with `base`; a renamed file counts under both names.
 * `onlyUncommitted` tells that HEAD is the merge base, so there are no commits to compare.
 */
function changedFiles(base) {
  try {
    const from = git('merge-base', base, 'HEAD').trim();
    const tracked = git('diff', '--name-only', '--no-renames', '--no-relative', '-z', from);
    const untracked = git('ls-files', '--others', '--exclude-standard', '-z');
    return {
      files: [...new Set((tracked + untracked).split('\0').filter(Boolean))].sort(),
      onlyUncommitted: from === git('rev-parse', 'HEAD').trim(),
    };
  } catch (e) {
    return fail(`cannot compare the working copy with ${base}: ${(e.stderr || e.message).trim()}`);
  }
}

/** Finds the cases for the changed files, with reminders, and prints which file selected what. */
function selectChanged(base) {
  const {files, onlyUncommitted} = changedFiles(base);
  const groups = new Map(); // label → {files, cases, notes}
  const uncovered = [];
  for (const file of files) {
    let rule = ruleFor(file);
    if (!rule && fs.existsSync(path.join(ROOT, file))) {
      uncovered.push(file);
      continue;
    }
    rule ??= {label: 'deleted, no rule', areas: ['core']};
    const cases = casesOf(rule, file);
    const label = cases.length ? rule.label : 'no cases';
    if (!groups.has(label)) groups.set(label, {files: [], cases: new Set(), notes: new Set()});
    const group = groups.get(label);
    group.files.push(file);
    cases.forEach((name) => group.cases.add(name));
    [rule, ...(rule.areas || []).map((name) => AREAS[name])]
      .filter(({note}) => note)
      .forEach(({note}) => group.notes.add(note));
  }
  if (uncovered.length)
    fail('no rule in tests/areas.js for:', ...uncovered.map((file) => `  ${file}`));

  console.log(`${files.length} file(s) differ from ${base}`);
  for (const [label, group] of groups) {
    console.log(group.cases.size ? `${label} → ${[...group.cases].join(', ')}` : label);
    for (const file of group.files) console.log(`  ${file}`);
  }
  const all = [...groups.values()];
  const reminders = [...new Set(all.flatMap(({notes}) => [...notes]))];
  if (onlyUncommitted)
    reminders.push(
      `no commits since ${base} to compare, only uncommitted files; ` +
        'for committed work give another base: node tests/run.js --changed <base>',
    );
  return {cases: all.flatMap(({cases}) => [...cases]), reminders};
}

function selectAreas(names) {
  const unknown = names.filter((name) => !Object.hasOwn(AREAS, name));
  if (unknown.length || !names.length)
    fail(
      unknown.length ? `no area ${unknown.join(', ')}` : '--area needs a name',
      `areas: ${Object.keys(AREAS).join(', ')}`,
    );
  return {cases: names.flatMap((name) => AREAS[name].cases), reminders: []};
}

/** Puts selected cases into the order of the full set, each once; long ones are left out unless asked for. */
function arrange({cases, reminders}, withLong) {
  const wanted = new Set(cases.flatMap(withParts));
  const pick = (names) => names.flatMap(withParts).filter((id) => wanted.has(id));
  const skipped = withLong ? [] : pick(LONG);
  if (skipped.length)
    reminders.push(
      `skipped, long: ${skipped.join(', ')}; to run: node tests/run.js ${skipped.join(' ')}`,
    );
  return {list: pick(withLong ? [...QUICK, ...LONG] : QUICK), skipped, reminders};
}

function selectNamed(names, withLong) {
  const chosen = names.length ? names : withLong ? QUICK.concat(LONG) : QUICK;
  const list = chosen.flatMap(withParts);
  for (const id of list) {
    const [name, part] = id.split(':');
    if (!caseExists(name)) fail(`no test case tests/cases/${name}.js`);
    if (part !== undefined && !partsIn(name).includes(part))
      fail(`tests/cases/${name}.js has no part ${part || '(empty)'}`);
  }
  return {list, skipped: [], reminders: []};
}

/** The chosen cases as {list, skipped, reminders}. */
function select(args) {
  const names = args.filter((a) => !a.startsWith('--'));
  const unknown = args.filter((a) => a.startsWith('--') && !FLAGS.includes(a));
  if (unknown.length) fail(`unknown option ${unknown.join(', ')}; options: ${FLAGS.join(', ')}`);
  const withLong = args.includes('--all');
  const byArea = args.includes('--area');
  if (args.includes('--changed')) {
    if (byArea || names.length > 1) fail('--changed takes one base and no other selection');
    return arrange(selectChanged(names[0] || 'main'), withLong);
  }
  return byArea ? arrange(selectAreas(names), withLong) : selectNamed(names, withLong);
}

const problems = mapProblems();
if (problems.length) fail('tests/areas.js and the project do not match:', ...problems);

const args = process.argv.slice(2);
const {list, skipped, reminders} = select(args);
if (Object.keys(process.env).some(isPartFilter))
  reminders.push('PART is set in the environment and ignored: every case runs in full');
const printReminders = () => reminders.forEach((text) => console.log(`NOTE: ${text}`));
if (!list.length) console.log(skipped.length ? 'only long cases are selected' : 'nothing to run');
else if (args.includes('--list')) console.log(`${list.length} case(s):\n${list.join('\n')}`);
else console.log(`cases: ${list.join(', ')}`);
printReminders();
if (!list.length || args.includes('--list')) process.exit(0);

// The page embeds three.js. Keep the local path argument for older test fixtures.
let three;
try {
  three = require.resolve('three/build/three.min.js');
} catch {
  console.error('three.js is not installed: run `npm install` first');
  process.exit(2);
}
try {
  require.resolve('playwright');
} catch {
  console.error(
    'Playwright is not installed: run `npm install` and `npx playwright install chromium`',
  );
  process.exit(2);
}

let res;
try {
  res = build();
  writeDist(res);
} catch (e) {
  console.error('build failed: ' + (e instanceof BuildError ? e.message : e.stack));
  process.exit(1);
}
fs.mkdirSync(OUT, {recursive: true});
// the start page would lie over the map in every case; its own case (start-page) sets another value
const START_WITH_LAST = `<script>
try {
  if (!localStorage.getItem('kartograf.startup')) localStorage.setItem('kartograf.startup', 'last');
} catch {
  // a page without storage begins with the start page
}
</script>`;
fs.writeFileSync(
  path.join(OUT, 'test.html'),
  res.standalone.replace('<body>', `<body>${START_WITH_LAST}`),
);

function runCase(name) {
  return new Promise((resolve) => {
    const t0 = Date.now(),
      [file, part] = name.split(':'),
      // a part takes the place of the path of three.js, which such cases do not use
      p = spawn(process.execPath, [path.join(CASES, file + '.js'), OUT, part || three], {
        cwd: OUT,
        env: CASE_ENV,
      });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => {
      out += '\n[timeout]';
      p.kill();
    }, TIMEOUT);
    p.on('close', (code) => {
      clearTimeout(timer);
      fs.writeFileSync(path.join(OUT, name.replace(':', '-') + '.log'), out);
      const lists = [...out.matchAll(/"errors"\s*:\s*\[([\s\S]*?)\]/g)].map((m) => m[1].trim());
      const bad = lists.filter(Boolean);
      const ok = code === 0 && lists.length > 0 && !bad.length;
      const why = ok
        ? ''
        : code !== 0
          ? `exit code ${code}`
          : !lists.length
            ? 'no report'
            : bad.join('; ');
      resolve({name, ok, ms: Date.now() - t0, why: why.replace(/\s+/g, ' ').slice(0, 400)});
    });
  });
}

(async () => {
  console.log(
    `page built (${(res.html.length / 1024).toFixed(0)} KB); running ${list.length} case(s)…`,
  );
  const results = [];
  for (const n of list) {
    const r = await runCase(n);
    results.push(r);
    console.log(
      `${r.ok ? 'PASS' : 'FAIL'}  ${n.padEnd(17)} ${(r.ms / 1000).toFixed(1).padStart(6)} s${r.ok ? '' : '   ' + r.why}`,
    );
  }
  const failed = results.filter((r) => !r.ok);
  console.log(
    failed.length
      ? `\n${failed.length} of ${results.length} failed; reports in tests/out/<case>.log`
      : `\nall ${results.length} passed; screenshots in tests/out/`,
  );
  printReminders(); // again: before the results they have scrolled away
  process.exit(failed.length ? 1 : 0);
})();
