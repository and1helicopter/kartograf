// Heights up to 9 km: project save/load keeps them, old 0.25 m project files still open, and the per-document
// vertical scale (Settings → «Вертикальный масштаб») is saved with the project.
const { chromium } = require('playwright');
(async () => {
  const dir = process.argv[2], threeLocal = process.argv[3], page_ = 'test.html';
  const browser = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const page = await browser.newPage({locale: 'ru-RU', viewport: {width: 1400, height: 880}});
  await page.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', r => r.fulfill({path: threeLocal, contentType: 'application/javascript'}));
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { try { localStorage.setItem('kartograf.lang', 'ru'); } catch {} });
  await page.goto(require('url').pathToFileURL(require('path').join(dir, page_)).href); await page.waitForTimeout(1500);

  const r = await page.evaluate(() => {
    const k = window.__kartograf, N = k.N(), res = {};
    const iPeak = 100 * N + 100, iDeep = 200 * N + 200, iMid = 300 * N + 300;
    const set = (vals) => { const E = k.elevRef(); E.fill(0); for (const [i, v] of vals) E[i] = v; };
    const get = (i) => k.elevRef()[i];

    // 1) 9 km peak and 8.9 km trench survive a save/load round trip (0.5 m steps)
    set([[iPeak, 9000], [iDeep, -8900.5], [iMid, 5000.5]]);
    const ser = JSON.parse(JSON.stringify(k.serializeProject()));
    res.newKey = 'elevation_q05_int16_b64' in ser.world;
    set([]);
    k.loadProject(ser);
    res.peak = get(iPeak); res.deep = get(iDeep); res.mid = get(iMid);

    // 2) an old project file (0.25 m steps, key elevation_q025_int16_b64) still loads
    const old = JSON.parse(JSON.stringify(ser));
    const n2 = N * N, q = new Int16Array(n2); q[iMid] = Math.round(5000.25 * 4);
    const bytes = new Uint8Array(q.buffer); let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    delete old.world.elevation_q05_int16_b64; old.world.elevation_q025_int16_b64 = btoa(bin);
    set([]);
    k.loadProject(old);
    res.oldMid = get(iMid);

    // 3) the vertical scale is a document setting and is saved with it
    k.world().vscale = 2.5;
    const ser2 = JSON.parse(JSON.stringify(k.serializeProject()));
    k.world().vscale = 1; k.loadProject(ser2);
    res.vscale = k.world().vscale;
    res.vscaleSaved = ser2.world.vscale;
    return res;
  });

  // a 9 km peak in the 3D view: the shadows, the fog and the orbit limits must still show it
  await page.evaluate(() => { const k = window.__kartograf, N = k.N(), E = k.elevRef(); E.fill(0); for (let y = N / 2 - 6; y < N / 2 + 6; y++) for (let x = N / 2 - 6; x < N / 2 + 6; x++) E[Math.round(y) * N + Math.round(x)] = 9000; k.setView("3d"); });
  await page.waitForTimeout(3500);
  await page.screenshot({path: require("path").join(dir, "height_3d.png")});
  const view3d = await page.evaluate(() => !document.getElementById("view3d").hidden);
  r.view3d = view3d;

  const fails = [];
  if (!r.newKey) fails.push('project file does not use the 0.5 m key');
  if (Math.abs(r.peak - 9000) > 0.25) fails.push(`9 km peak came back as ${r.peak}`);
  if (Math.abs(r.deep + 8900.5) > 0.25) fails.push(`-8.9 km trench came back as ${r.deep}`);
  if (Math.abs(r.mid - 5000.5) > 0.25) fails.push(`5000.5 m came back as ${r.mid}`);
  if (Math.abs(r.oldMid - 5000.25) > 0.01) fails.push(`old 0.25 m file loaded as ${r.oldMid}`);
  if (!r.view3d) fails.push("3D view did not open at 9 km");
  if (r.vscale !== 2.5 || r.vscaleSaved !== 2.5) fails.push(`vertical scale lost: ${r.vscale} / ${r.vscaleSaved}`);
  console.log(JSON.stringify({...r, errors: errors.concat(fails)}));
  await browser.close();
})();
