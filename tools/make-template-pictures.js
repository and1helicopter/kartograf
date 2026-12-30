// Makes the pictures of the new-world dialog from what each choice really creates:
//   npm run build && node tools/make-template-pictures.js [choice …]
// Writes src/assets/templates/<choice>.webp. Run it again only when a generator or the map colours change.
const fs = require('fs');
const path = require('path');
const {pathToFileURL} = require('url');
const {chromium} = require('playwright');

const ROOT = path.join(__dirname, '..');
const TARGET = path.join(ROOT, 'src/assets/templates');
const PAGE = pathToFileURL(path.join(ROOT, 'dist/index.html')).href;
const PICTURE_SIDE = 400;
const QUALITY = 0.8;
const GENERATION_MS = 240000;
const HIDE_INTERFACE =
  '.stage > :not(canvas), .toast, .side, .edgetabs { visibility: hidden !important }';

// A small island drawn by hand, in parts of the map: the coast, then a ridge and a river.
const COAST = [
  [0.24, 0.32],
  [0.4, 0.18],
  [0.62, 0.2],
  [0.8, 0.36],
  [0.76, 0.6],
  [0.6, 0.8],
  [0.36, 0.78],
  [0.2, 0.58],
  [0.24, 0.32],
];
const RIDGE = [
  [0.38, 0.34],
  [0.5, 0.4],
  [0.66, 0.42],
];
const RIVER = [
  [0.5, 0.42],
  [0.46, 0.58],
  [0.5, 0.79],
];

async function createWorld(page, choice) {
  await page.click('[data-menu="file"]');
  await page.click('#menuPopover [data-command="newWorld"]');
  await page.click(`[data-tpl="${choice}"]`);
  await page.click('#newCreate');
  await page.waitForSelector('#newModal', {state: 'hidden'});
  await page.waitForSelector('#tasksBtn', {state: 'hidden', timeout: GENERATION_MS});
  await page.waitForTimeout(1500);
}

/** The picture that the export dialog saves, as a data URL. */
async function savedPicture(page) {
  await page.click('#exportBtn');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#exPng')]);
  const file = await download.path();
  await page.keyboard.press('Escape');
  return `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
}

/** The map as it stands on the screen: a sketch has no picture to save. */
async function shownPicture(page) {
  const style = await page.addStyleTag({content: HIDE_INTERFACE});
  const clip = await page.evaluate(() => {
    const app = window.__kartograf;
    const {N} = app.state();
    const [left, top] = app.screenOf(0, 0);
    const [right, bottom] = app.screenOf(N, N);
    return {x: left, y: top, width: right - left, height: bottom - top};
  });
  const picture = await page.screenshot({clip});
  await style.evaluate((element) => element.remove());
  return `data:image/png;base64,${picture.toString('base64')}`;
}

async function drawStroke(page, key, points) {
  await page.keyboard.press(key);
  const onScreen = await page.evaluate((parts) => {
    const app = window.__kartograf;
    const {N} = app.state();
    return parts.map(([x, y]) => app.screenOf(x * N, y * N));
  }, points);
  await page.mouse.move(...onScreen[0]);
  await page.mouse.down();
  for (const point of onScreen.slice(1)) await page.mouse.move(...point, {steps: 12});
  await page.mouse.up();
}

const makers = {
  async sketch(page) {
    await createWorld(page, 'sketch');
    await drawStroke(page, 'l', COAST);
    await drawStroke(page, 'g', RIDGE);
    await drawStroke(page, 'r', RIVER);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    return [await shownPicture(page)];
  },
  async georgia(page) {
    await createWorld(page, 'georgia');
    return [await shownPicture(page)];
  },
  // the height map that goes in, and the world that comes out
  async image(page) {
    await createWorld(page, 'archipelago');
    await page.evaluate(() => {
      const mode = document.querySelector('#hMode');
      mode.value = 'grey';
      mode.dispatchEvent(new Event('change'));
    });
    await page.click('#groupList [data-group="display"]');
    await page.click('#toolList [data-command="viewHeight"]');
    await page.waitForTimeout(500);
    const heights = await savedPicture(page);
    await page.click('#toolList [data-command="viewRelief"]');
    await page.waitForTimeout(500);
    return [heights, await savedPicture(page)];
  },
};

async function savedWorld(page, choice) {
  await createWorld(page, choice);
  return [await savedPicture(page)];
}

/** Scales a picture down to WebP; two pictures share it, one on each side of a slanted line. */
const pack = (page, pictures) =>
  page.evaluate(
    async ({sources, side, quality}) => {
      const canvas = document.createElement('canvas');
      canvas.width = side;
      canvas.height = side;
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      for (const [index, source] of sources.entries()) {
        const image = new Image();
        image.src = source;
        await image.decode();
        if (index) {
          context.beginPath();
          context.moveTo(side * 0.6, 0);
          context.lineTo(side, 0);
          context.lineTo(side, side);
          context.lineTo(side * 0.4, side);
          context.clip();
        }
        context.drawImage(image, 0, 0, side, side);
      }
      return canvas.toDataURL('image/webp', quality).split(',')[1];
    },
    {sources: pictures, side: PICTURE_SIDE, quality: QUALITY},
  );

async function makePicture(browser, choice) {
  const context = await browser.newContext({
    locale: 'ru-RU',
    viewport: {width: 1440, height: 900},
  });
  const page = await context.newPage();
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__kartograf?.state().N > 0);
  await page.waitForTimeout(1500);
  const pictures = await (makers[choice] || ((p) => savedWorld(p, choice)))(page);
  const file = path.join(TARGET, `${choice}.webp`);
  fs.writeFileSync(file, Buffer.from(await pack(page, pictures), 'base64'));
  await context.close();
  console.log(`${choice}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}

async function main() {
  const all = ['continent', 'archipelago', 'plain', 'ocean', 'sketch', 'image'];
  const examples = ['island', 'rings', 'georgia'];
  const wanted = process.argv.length > 2 ? process.argv.slice(2) : [...all, ...examples];
  fs.mkdirSync(TARGET, {recursive: true});
  const browser = await chromium.launch();
  try {
    for (const choice of wanted) await makePicture(browser, choice);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
