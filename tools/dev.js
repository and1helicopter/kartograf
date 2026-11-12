#!/usr/bin/env node
// Local development server: builds the page from src/ on every request and reloads the open tab when a source changes.
//
//   node tools/dev.js                 → http://localhost:5173
//   node tools/dev.js --port 8080 --no-reload
//
// A build error is shown in the browser instead of the page, with the file and line it comes from.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const {build, BuildError, ROOT, SRC} = require('./build');

const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const PORT = +arg('--port', 5173), RELOAD = !process.argv.includes('--no-reload');
const WATCH = [SRC, path.join(__dirname, 'i18n')];

// the newest modification time among the sources: the page polls it and reloads when it changes
function stamp(){
  let t = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, {withFileTypes: true})) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else t = Math.max(t, fs.statSync(p).mtimeMs);
  } };
  WATCH.forEach(d => fs.existsSync(d) && walk(d));
  return String(Math.round(t));
}

const RELOADER = (s) => `<script>(()=>{let s=${JSON.stringify(s)};setInterval(async()=>{try{const r=await fetch('/__stamp',{cache:'no-store'});const t=await r.text();if(t!==s)location.reload();}catch{}},800);})();</script>`;
const esc = (s) => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]));

http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/__stamp') { res.writeHead(200, {'content-type': 'text/plain', 'cache-control': 'no-store'}); return res.end(stamp()); }
  if (url !== '/' && url !== '/index.html') {
    // files next to the page (a texture or a test map put into src/), read-only
    const p = path.join(SRC, decodeURIComponent(url));
    if (p.startsWith(SRC) && fs.existsSync(p) && fs.statSync(p).isFile()) { res.writeHead(200); return fs.createReadStream(p).pipe(res); }
    res.writeHead(404); return res.end('not found');
  }
  const s = stamp(), t0 = Date.now();
  let page;
  try {
    page = build().standalone + (RELOAD ? RELOADER(s) : '');
    console.log(`${new Date().toLocaleTimeString()}  built in ${Date.now() - t0} ms`);
  } catch (e) {
    const msg = e instanceof BuildError ? e.message : (e && e.stack) || String(e);
    console.error('build failed: ' + msg);
    page = `<!doctype html><meta charset=utf-8><title>Kartograf: build failed</title><body style="font:15px/1.5 system-ui;padding:24px;background:#fff4f2;color:#5a1a12"><h2>Сборка не удалась</h2><pre style="white-space:pre-wrap">${esc(msg)}</pre>${RELOAD ? RELOADER(s) : ''}`;
  }
  res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
  res.end(page);
}).listen(PORT, () => {
  console.log(`Kartograf dev server: http://localhost:${PORT}  (sources: ${path.relative(ROOT, SRC)}/${RELOAD ? ', the page reloads on save' : ''})`);
});
