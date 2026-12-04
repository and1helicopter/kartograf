#!/usr/bin/env node
// Packs unity/Assets/Kartograf into dist/Kartograf_Unity_Importer.unitypackage (Assets → Import Package → Custom Package).
// A .unitypackage is a gzipped tar of <guid>/pathname, <guid>/asset.meta and <guid>/asset; the guids come from the .meta
// files, so every file and folder under unity/Assets needs its .meta (Unity writes them when the folder is opened in a
// project; for a file made outside Unity copy a .meta of the same kind and give it 32 fresh hex digits as its guid).
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.resolve(__dirname, '..'), UNITY = path.join(ROOT, 'unity'), OUT = path.join(ROOT, 'dist', 'Kartograf_Unity_Importer.unitypackage');

function tarHeader(name, size, mtime){
  const h = Buffer.alloc(512), put = (s, off, len) => h.write(s, off, len, 'utf8');
  const nb = Buffer.from(name, 'utf8'); if (nb.length > 100) throw new Error('tar name too long: ' + name);
  nb.copy(h, 0);
  put('0000644\0', 100, 8); put('0000000\0', 108, 8); put('0000000\0', 116, 8);
  put(size.toString(8).padStart(11, '0') + '\0', 124, 12); put(mtime.toString(8).padStart(11, '0') + '\0', 136, 12);
  put('        ', 148, 8); put('0', 156, 1); put('ustar\0', 257, 6); put('00', 263, 2);
  let sum = 0; for (const b of h) sum += b;
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return h;
}

// The package as bytes. The time stamp inside is fixed, so the same sources always give the same package (and the
// same page: the build embeds it).
function packUnity(){
  const entries = [];
  (function walk(dir){
    for (const e of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name < b.name ? -1 : 1)) {
      if (e.name.endsWith('.meta')) continue;
      const p = path.join(dir, e.name);
      entries.push(p);
      if (e.isDirectory()) walk(p);
    }
  })(path.join(UNITY, 'Assets'));

  const parts = [], mtime = 1700000000;
  const add = (name, data) => {
    parts.push(tarHeader(name, data.length, mtime), data);
    const pad = (512 - data.length % 512) % 512; if (pad) parts.push(Buffer.alloc(pad));
  };
  let n = 0;
  for (const p of entries) {
    const metaPath = p + '.meta';
    if (!fs.existsSync(metaPath)) { console.warn('skipped (no .meta): ' + path.relative(ROOT, p)); continue; }
    const meta = fs.readFileSync(metaPath), g = /guid: ([0-9a-f]{32})/.exec(meta.toString('utf8'));
    if (!g) { console.warn('skipped (no guid in .meta): ' + path.relative(ROOT, metaPath)); continue; }
    add(g[1] + '/pathname', Buffer.from(path.relative(UNITY, p).split(path.sep).join('/'), 'utf8'));
    add(g[1] + '/asset.meta', meta);
    if (fs.statSync(p).isFile()) add(g[1] + '/asset', fs.readFileSync(p));
    n++;
  }
  parts.push(Buffer.alloc(1024));
  return {buffer: zlib.gzipSync(Buffer.concat(parts), {level: 9}), entries: n};
}
module.exports = {packUnity};
if (require.main === module) {
  const r = packUnity();
  fs.mkdirSync(path.dirname(OUT), {recursive: true});
  fs.writeFileSync(OUT, r.buffer);
  console.log(`dist/${path.basename(OUT)}: ${r.entries} entries, ${(r.buffer.length / 1024).toFixed(0)} KB`);
}
