// The names of places in 3D, read from the picture: both projections, near and far, every kind of pane, after a walk and
// with the names switched off. A plate with a name is what differs between two pictures, with the names and without.
const {startSession, settle} = require('../session');
const ui = require('../ui');

const LETTERS_LEAST = 8.5; // CSS px from the top of a line to its bottom
const PLATE_MOST = 28;

/** A whole plate with letters, not a patch of ground that has become finer or two plates one over the other. */
const isPlate = ({filled, letters}) => filled > 0.85 && letters > 0.03;

/**
 * Runs in the page: finds the plates by comparing pictures. Sizes are in pixels of the pictures.
 * Moving water and ground that is still getting finer differ within a pair too and are left out.
 * @param {[string[], string[]]} pairs two pictures with the names and two without them, base64
 */
async function findPlates([withNames, withoutNames]) {
  const pixelsOf = async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    Object.assign(canvas, {width: image.width, height: image.height});
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height);
  };
  const shown = await Promise.all(withNames.map(pixelsOf));
  const hidden = await Promise.all(withoutNames.map(pixelsOf));
  const {data: a, width, height} = shown[0];
  const difference = (one, other, i) =>
    Math.abs(one.data[i * 4] - other.data[i * 4]) +
    Math.abs(one.data[i * 4 + 1] - other.data[i * 4 + 1]) +
    Math.abs(one.data[i * 4 + 2] - other.data[i * 4 + 2]);
  // a plate over the dark empty space differs little
  const isChanged = (i) =>
    shown.every((one) => hidden.every((other) => difference(one, other, i) > 12));
  const seen = new Uint8Array(width * height);
  const plates = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || !isChanged(start)) continue;
    const box = {left: width, right: 0, top: height, bottom: 0, area: 0, letters: 0};
    const [rows, letterRows] = [new Map(), new Set()]; // changed pixels in each row, rows with letters
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const i = queue.pop();
      const [x, y] = [i % width, Math.floor(i / width)];
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
      box.area++;
      rows.set(y, (rows.get(y) || 0) + 1);
      if (a[i * 4] > 170 && a[i * 4 + 1] > 160) {
        box.letters++;
        letterRows.add(y);
      }
      for (const [next, isInside] of [
        [i - 1, x > 0],
        [i + 1, x < width - 1],
        [i - width, y > 0],
        [i + width, y < height - 1],
      ]) {
        if (!isInside || seen[next] || !isChanged(next)) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
    const wide = box.right - box.left + 1;
    // the thin pin under a plate has changed with it and is not a part of its height
    const plateRows = [...rows.values()].filter((count) => count > wide / 2);
    const high = plateRows.length;
    const area = plateRows.reduce((sum, count) => sum + count, 0);
    const isWhole = box.left > 0 && box.top > 0 && box.right < width - 1 && box.bottom < height - 1;
    if (wide > 24 && high > 5)
      plates.push({
        wide,
        high,
        letterHigh: letterRows.size,
        isWhole,
        filled: +(area / (wide * high)).toFixed(2),
        letters: +(box.letters / box.area).toFixed(3),
      });
  }
  return plates;
}

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run} = session;
  const stateOf = (page) => page.evaluate(() => window.__kartograf.pairState());
  const whenBuilt = async (page) => {
    await page.waitForFunction(() => document.getElementById('load3d').hidden);
    await page.waitForTimeout(500);
  };
  const open3D = async (options = {}) => {
    const page = await session.open({size: [1200, 700], acceptDownloads: false, ...options});
    page.setDefaultTimeout(15000);
    await page.click('#v3d');
    await whenBuilt(page);
    return page;
  };
  const chooseCamera = async (page, id) => {
    await ui.runCommand(page, 'camera');
    await page.click(`#menuPopover [data-command="${id}"]`);
    await page.waitForTimeout(400);
  };
  const isParallel = async (page) => (await stateOf(page)).pose.projection === 'parallel';
  const setParallel = async (page, wanted) => {
    if ((await isParallel(page)) !== wanted) await chooseCamera(page, 'parallelView');
    check(
      `the projection is ${wanted ? 'parallel' : 'perspective'}`,
      (await isParallel(page)) === wanted,
    );
  };
  const choosePane = async (page, label) => {
    await page.click('[data-pane-bar="scene"] [data-pane-menu]');
    await ui.chooseItem(page, label);
    await page.waitForTimeout(500);
  };
  const setNames = async (page, isOn) => {
    await page.locator('#v3Labels').evaluate((box, on) => box.checked === on || box.click(), isOn);
    await page.waitForTimeout(250);
  };

  /** Pictures of the ground with the names and without them. `on`: the window that shows it. */
  const platesOf = async (page, name, on = page) => {
    const clip = await on.locator('#view3d').boundingBox();
    const file = name && `${process.argv[2]}/map-names-${name}.png`;
    await on.mouse.move(clip.x + 2, clip.y + 2);
    await on.waitForTimeout(700); // the ground gets finer for a while after a move of the camera
    if (file) await on.screenshot({path: file});
    // the note «Скрыто · 1» over the view comes with the switch and is no name
    const style = '#sceneNotes {visibility: hidden}';
    const pictureOf = async () => (await on.screenshot({clip, style})).toString('base64');
    const pictures = {shown: [], hidden: []};
    for (let i = 0; i < 2; i++) {
      pictures.shown.push(await pictureOf());
      await setNames(page, false);
      pictures.hidden.push(await pictureOf());
      await setNames(page, true);
    }
    return page.evaluate(findPlates, [pictures.shown, pictures.hidden]);
  };
  const readable = async (page, name, least, on = page, ratio = 1) => {
    const plates = await platesOf(page, name, on);
    const whole = plates.filter(({isWhole}) => isWhole);
    const letters = whole.map(({letterHigh}) => letterHigh / ratio);
    const heights = whole.map(({high}) => high / ratio);
    check(`${name}: the names are shown`, whole.length >= least, plates);
    check(
      `${name}: large enough to read, and not larger`,
      whole.length > 0 &&
        Math.min(...letters) >= LETTERS_LEAST &&
        Math.max(...heights) <= PLATE_MOST,
      [letters, heights],
    );
    check(
      `${name}: with letters, none over another`,
      whole.length > 0 && whole.every(isPlate),
      plates,
    );
  };
  const zoomIn = async (page, steps) => {
    const box = await page.locator('#view3d').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < steps; i++) {
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(700);
  };

  await run({
    /** 3D alone: whole, isometry, plan, nearer, turned and in a smaller window. */
    async single() {
      const page = await open3D();
      for (const wanted of [false, true]) {
        const lens = wanted ? 'parallel' : 'perspective';
        await setParallel(page, wanted);
        await chooseCamera(page, 'wholeMap');
        await readable(page, `whole-${lens}`, 5);
        await zoomIn(page, 6);
        await readable(page, `near-${lens}`, 2);
        await chooseCamera(page, 'wholeMap');
        await chooseCamera(page, 'topView');
        await readable(page, `plan-${lens}`, 6);
      }
      await chooseCamera(page, 'isoView');
      await readable(page, 'iso', 5);
      const box = await page.locator('#view3d').boundingBox();
      await page.mouse.move(box.x + 500, box.y + 300);
      await page.mouse.down({button: 'middle'});
      await page.mouse.move(box.x + 620, box.y + 280, {steps: 5});
      await page.mouse.up({button: 'middle'});
      await readable(page, 'turned', 5);
      await page.setViewportSize({width: 960, height: 520});
      await page.waitForTimeout(500);
      await readable(page, 'resized', 4);
    },

    /** Beside the 2D map the pane is lower: the names keep a size that can be read. */
    async panes() {
      const page = await open3D();
      await page.click('#vPair');
      await whenBuilt(page);
      for (const [label, name, least] of [
        ['Разделить на колонки', 'columns', 5],
        ['Разделить на строки', 'rows', 3], // in so small a picture some give way to others
        ['Сделать плавающим', 'floating', 3],
      ]) {
        await choosePane(page, label);
        for (const wanted of [false, true]) {
          await setParallel(page, wanted);
          await chooseCamera(page, 'wholeMap');
          await readable(page, `${name}-${wanted ? 'parallel' : 'perspective'}`, least);
        }
        if (name === 'rows') {
          await zoomIn(page, 6);
          await readable(page, 'rows-near', 5);
        }
      }
    },

    /** In a window of its own, also after a change of its size, and on a screen with a pixel ratio of 1.25. */
    async window() {
      const ratio = 1.25;
      const page = await open3D({deviceScaleFactor: ratio});
      await setParallel(page, true);
      await page.click('#vPair');
      await whenBuilt(page);
      const [other] = await Promise.all([
        page.context().waitForEvent('page'),
        choosePane(page, 'Открыть в отдельном окне'),
      ]);
      await other.waitForTimeout(500);
      const zoom = await other.evaluate(() => devicePixelRatio);
      await readable(page, 'window', 3, other, zoom);
      await other.setViewportSize({width: 620, height: 380});
      await other.waitForTimeout(500);
      await readable(page, 'window-small', 3, other, zoom);
      await other.close();
      await page.waitForTimeout(500);
      await readable(page, 'window-back', 4, page, ratio);
    },

    /** A walk has no names; its end brings them back in the projection from before. */
    async walk() {
      const page = await open3D();
      await setParallel(page, true);
      await ui.runCommand(page, 'walk');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(700);
      check('walking', await page.evaluate(() => window.__kartograf.walk().isOn), null);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
      check('the projection is back', await isParallel(page), (await stateOf(page)).pose);
      await readable(page, 'after-walk', 5);
    },

    /** The switch in «Слои» still hides them, in both projections. */
    async switchedOff() {
      const page = await open3D();
      await ui.openLayers(page);
      await page.uncheck('#v3Labels');
      for (const wanted of [false, true]) {
        await setParallel(page, wanted);
        const clip = await page.locator('#view3d').boundingBox();
        await page.mouse.move(clip.x + clip.width / 2, clip.y + 4);
        const pictureOf = async () => (await page.screenshot({clip})).toString('base64');
        const pictures = {before: [], shown: [], after: []};
        const take = async (list) => {
          for (let i = 0; i < 2; i++) list.push(await pictureOf());
        };
        await page.waitForTimeout(700);
        await take(pictures.before);
        await page.check('#v3Labels');
        await page.waitForTimeout(300);
        await take(pictures.shown);
        await page.uncheck('#v3Labels');
        await page.waitForTimeout(300);
        await take(pictures.after);
        const lens = wanted ? 'parallel' : 'perspective';
        const switched = await page.evaluate(findPlates, [pictures.shown, pictures.before]);
        check(
          `${lens}: the switch shows the names`,
          switched.filter(isPlate).length >= 4,
          switched,
        );
        const left = await page.evaluate(findPlates, [pictures.after, pictures.before]);
        check(`${lens}: and hides them again`, !left.some(isPlate), left);
      }
      await settle(page);
    },
  });
})();
