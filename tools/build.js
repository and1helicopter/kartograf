#!/usr/bin/env node
// Builds Kartograf from src/ into one self-contained page.
//
//   node tools/build.js              → dist/kartograf.html (the page as it is published in Claude)
//                                      dist/index.html     (the same page wrapped as a standalone document)
//   node tools/build.js --missing    → also lists the interface strings that have no English translation
//
// What the build does:
//   1. src/index.html is a template: a line `@include <path>` is replaced by that file (relative to src/).
//   2. `/*@inline:<path>*/''` becomes a data: URL string with that file in base64 (images kept out of the code).
//      `/*@unity-importer*/''` becomes the Unity importer package (unity/Assets, packed by pack-unity.js) in base64.
//   3. The English dictionary (tools/i18n/en.tsv) is written between /*I18N-DATA-BEGIN*/ and /*I18N-DATA-END*/.
//   4. The script is parsed with acorn; a syntax error is reported with its source file and line.
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), SRC = path.join(ROOT, 'src'), DIST = path.join(ROOT, 'dist');
const I18N_DIR = path.join(__dirname, 'i18n');
const MIME = {'.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json'};

// the wrapper a standalone page needs (in Claude the host page provides it)
const STANDALONE_HEAD = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>\n';

const readText = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');   // sources may have CRLF after a Windows checkout

class BuildError extends Error {}

// 1. includes, with a map from output lines back to source files
function assemble(){
  const tplPath = path.join(SRC, 'index.html'), out = [], map = [];   // map[k] = {file, line} for output line k (0-based)
  const lines = readText(tplPath).split('\n');
  lines.forEach((ln, i) => {
    const m = /^@include\s+(\S+)\s*$/.exec(ln);
    if (!m) { out.push(ln); map.push({file: 'src/index.html', line: i + 1}); return; }
    const p = path.join(SRC, m[1]);
    if (!fs.existsSync(p)) throw new BuildError(`src/index.html:${i + 1}: no file ${m[1]}`);
    let body = readText(p); if (body.endsWith('\n')) body = body.slice(0, -1);
    body.split('\n').forEach((b, j) => { out.push(b); map.push({file: 'src/' + m[1], line: j + 1}); });
  });
  return {html: out.join('\n'), map};
}

// 2. inline assets
function inlineAssets(html){
  return html.replace(/\/\*@inline:([^*]+)\*\/\s*''/g, (_, rel) => {
    const p = path.join(SRC, rel.trim());
    if (!fs.existsSync(p)) throw new BuildError('no asset ' + rel);
    const mime = MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
    return `'data:${mime};base64,${fs.readFileSync(p).toString('base64')}'`;
  }).replace(/\/\*@unity-importer\*\/\s*''/g, () => `'${require('./pack-unity').packUnity().buffer.toString('base64')}'`);
}

// 3. the dictionary
const B = '/*I18N-DATA-BEGIN*/', E = '/*I18N-DATA-END*/';
function readDictionary(){
  const en = new Map();
  readText(path.join(I18N_DIR, 'en.tsv')).split('\n').forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    const t = line.indexOf('\t');
    if (t < 0) throw new BuildError(`tools/i18n/en.tsv:${i + 1}: no TAB between the Russian and the English text`);
    en.set(line.slice(0, t).trim(), line.slice(t + 1).trim());
  });
  return en;
}
const cpLen = (s) => [...s].length;
function dictionaryBlock(en){
  const exact = new Map();
  for (const [k, v] of en) if (!k.includes('{')) exact.set(k, v);
  // pieces that start with a dash or a dot in the source are also looked up without it
  for (const [k, v] of [...exact]) for (const p of ['— ', '· ', ', ', '. ']) {
    if (k.startsWith(p) && !exact.has(k.slice(p.length))) exact.set(k.slice(p.length), v.startsWith(p) ? v.slice(p.length) : v.replace(/^[—·,. ]+/, ''));
  }
  const pats = [...en].filter(([k]) => /\{\d+\}/.test(k)).map(([k, v]) => [k, v]);
  pats.sort((a, b) => cpLen(b[0].replace(/\{\d+\}/g, '')) - cpLen(a[0].replace(/\{\d+\}/g, '')));
  const obj = '{' + [...exact].map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',') + '}';
  return {block: B + 'const I18N_EN = ' + obj + ';\nconst I18N_EN_PAT = ' + JSON.stringify(pats) + ';' + E, exact: exact.size, pats: pats.length};
}

// strings of the page that the dictionary does not cover (`html` is the assembled page before the dictionary goes in)
function missingStrings(html, map, en){
  const {extractUnits} = require('./i18n/extract');
  // the guide and the style presets are written in both languages; blank them out, keeping the line count
  const src = html.replace(/\/\*I18N-SKIP-BEGIN\*\/[\s\S]*?\/\*I18N-SKIP-END\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const H = '\u0001', UNIT_ONLY = /^[−\-+≈~]?[\d.,\s]*(км²|км|м²|м\/с|мм|см|м|га|ГБ|МБ|с|мин|ч|°)?$/;
  const out = [];
  for (const u of extractUnits(src)) {
    let k = u.k;
    if (u.long || k.includes('`') || k.startsWith('#') || k.startsWith('- ') || k.includes('##')) continue;
    let n = 0; k = k.replace(new RegExp(H, 'g'), () => `{${n++}}`);
    if (en.has(k) || UNIT_ONLY.test(k)) continue;
    const m = u.line ? map[u.line - 1] : null;
    out.push({where: m ? `${m.file}:${m.line}` : 'src/index.html', k});
  }
  return out;
}

// 4. syntax check of the script, mapped back to the sources
function syntaxCheck(html, map){
  const acorn = require('acorn');
  const a = html.indexOf('<script>'), b = html.lastIndexOf('</script>');
  const js = html.slice(a + 8, b), line0 = html.slice(0, a + 8).split('\n').length - 1;
  try { acorn.parse(js, {ecmaVersion: 2022, sourceType: 'script', locations: true}); }
  catch (e) {
    const outLine = (e.loc ? e.loc.line : 1) + line0 - 1, m = map[outLine] || {file: '?', line: outLine + 1};
    throw new BuildError(`syntax error in ${m.file}:${m.line}${e.loc ? ':' + (e.loc.column + 1) : ''} — ${e.message.replace(/\s*\(\d+:\d+\)$/, '')}`);
  }
}

// the whole build in memory
function build({missing = false} = {}){
  const {html: raw, map} = assemble();
  let html = inlineAssets(raw);   // assets are single-line, so the line map stays valid
  const en = readDictionary(), d = dictionaryBlock(en);
  const a = html.indexOf(B), b = html.indexOf(E);
  if (a < 0 || b < 0) throw new BuildError('no /*I18N-DATA-BEGIN*/…/*I18N-DATA-END*/ marker in the sources');
  syntaxCheck(html, map);   // before the dictionary goes in: its lines would shift the map
  const miss = missing ? missingStrings(html, map, en) : undefined;
  html = html.slice(0, a) + d.block + html.slice(b + E.length);
  // Keep the browser distribution self-contained, including third-party notices.
  const vendor = [
    ['three/build/three.min.js', 'three/LICENSE'],
    ['konva/konva.min.js', 'konva/LICENSE'],
    ['animejs/lib/anime.min.js', 'animejs/LICENSE.md'],
  ].map(([file, notice]) => {
    const local = name => readText(path.join(ROOT, 'node_modules', name));
    return '/*! ' + local(notice) + ' */\n' + local(file) + '\n;';
  }).join('\n');
  html = html.replace('/*@browser-libraries*/', () => vendor);
  return {html, standalone: STANDALONE_HEAD + html, dict: {exact: d.exact, patterns: d.pats}, missing: miss};
}

function writeDist(res){
  fs.mkdirSync(DIST, {recursive: true});
  fs.writeFileSync(path.join(DIST, 'kartograf.html'), res.html);
  fs.writeFileSync(path.join(DIST, 'index.html'), res.standalone);
}

module.exports = {build, writeDist, BuildError, ROOT, SRC, DIST};

if (require.main === module) {
  const missing = process.argv.includes('--missing') || process.argv.includes('--i18n');
  const t0 = Date.now();
  try {
    const res = build({missing});
    writeDist(res);
    console.log(`built dist/kartograf.html (${(res.html.length / 1024).toFixed(0)} KB) and dist/index.html in ${Date.now() - t0} ms; dictionary ${res.dict.exact} strings + ${res.dict.patterns} patterns`);
    if (res.missing) {
      console.log(res.missing.length ? `${res.missing.length} strings without an English translation (add them to tools/i18n/en.tsv as "русский<TAB>English"):` : 'every interface string has an English translation');
      for (const m of res.missing) console.log(`  ${m.where}\t${m.k}`);
    }
  } catch (e) {
    if (e instanceof BuildError) { console.error('build failed: ' + e.message); process.exit(1); }
    throw e;
  }
}
