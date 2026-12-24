#!/usr/bin/env node
// Browser tests: builds the page, opens it in headless Chromium (Playwright) and runs scenarios from tests/cases/.
//
//   node tests/run.js                 → the quick set (about an hour without a graphics card)
//   node tests/run.js --all           → also the long exports (high-resolution tiles, styled worlds)
//   node tests/run.js peak style      → only these cases
//   node tests/run.js tunnels3d:glb   → one part of a case that is too long for one run
//
// Every case prints a JSON report with an "errors" list (exceptions on the page). A case passes when it exits
// normally and every "errors" list is empty. Reports go to tests/out/<case>.log, screenshots and exported
// archives to tests/out/ — look at them after a change to the rendering or the export.
'use strict';
const fs = require('fs'),
  path = require('path'),
  {spawn} = require('child_process');
const {build, writeDist, BuildError} = require('../tools/build');

const CASES = path.join(__dirname, 'cases'),
  OUT = path.join(__dirname, 'out');
const QUICK = [
  'studio',
  'planning',
  'views',
  'tools',
  'tabs',
  'sketch',
  'rivers',
  'peak',
  'brush-high',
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
// Cases whose parts run one by one, each with its own time limit; the names are those of the case itself.
const SPLIT = {
  tunnels3d: ['glb', 'shapes', 'narrow', 'wide', 'changed'],
  grid: ['map', 'view', 'walk'],
};
const LONG = ['relief3d-export', 'export-hires', 'hires-zoom', 'style-export'];
const TIMEOUT = 15 * 60 * 1000;

const args = process.argv.slice(2),
  names = args.filter((a) => !a.startsWith('--'));
const chosen = names.length ? names : args.includes('--all') ? QUICK.concat(LONG) : QUICK;
const list = chosen.flatMap((n) => SPLIT[n]?.map((part) => `${n}:${part}`) || [n]);
for (const n of list)
  if (!fs.existsSync(path.join(CASES, n.split(':')[0] + '.js'))) {
    console.error(`no test case tests/cases/${n.split(':')[0]}.js`);
    process.exit(2);
  }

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
fs.writeFileSync(path.join(OUT, 'test.html'), res.standalone);

function runCase(name) {
  return new Promise((resolve) => {
    const t0 = Date.now(),
      [file, part] = name.split(':'),
      // a part takes the place of the path of three.js, which such cases do not use
      p = spawn(process.execPath, [path.join(CASES, file + '.js'), OUT, part || three], {cwd: OUT});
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
  process.exit(failed.length ? 1 : 0);
})();
