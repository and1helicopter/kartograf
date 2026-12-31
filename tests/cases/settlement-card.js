// The card of a settlement: one press never both shows a hidden plan and replaces it, and a settlement without a plan
// has only what is known about it. No plan is made here: the page that is tested has inert functions in their place.
const fs = require('node:fs');
const path = require('node:path');
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {
  structureSteps,
  doubleClick,
  putObjects,
  square,
  OBJECTS,
  TOWN,
} = require('../structure-steps');

const PLANNED = {
  source: 'kartograf',
  name: 'План А',
  options: {layout: 'old', density: 60, angle: 15, walls: false, seed: 1, radius: 100},
  outline: square(200, 310, 20),
  x: 210,
  y: 320,
  buildings: [{pts: square(204, 314, 4), kind: 'house', storeys: 1, h: 5, roof: 'flat'}],
  streets: [],
  walls: [],
  population: 12,
};
/** As the import leaves one whose file names no number of residents. */
const UNCOUNTED = {
  ...TOWN,
  name: 'Город Б',
  population: 0,
  buildings: [{...TOWN.buildings[0], pts: square(300, 365, 20)}],
};
const PLAN_CONTROLS = ['townLayout', 'townDensity', 'townAngle', 'townWalls', 'townApply'].concat(
  'townVariant',
);
const FACTS = {
  ru: ['Зданий', 'Жителей', 'Над морем'],
  en: ['Buildings', 'Inhabitants', 'Above sea'],
};
const INERT_PAGE = 'inert.html';

/**
 * A copy of the page that writes down who asks for a plan and makes none. The example world of the page is made before
 * `planCalls` exists, as in every other case.
 */
function writeInertPage(dir) {
  let html = fs.readFileSync(path.join(dir, 'test.html'), 'utf8');
  const put = (head, body) => {
    if (html.split(head).length !== 2) throw new Error(`the page has no single «${head}»`);
    html = html.replace(head, () => head + body);
  };
  put(
    'function buildTown({x, y, plot, marker, previous, options: changes, variant = false}) {',
    ' window.planCalls.push({name: previous?.name, variant, changes: {...changes}}); return;',
  );
  put(
    'function planTown(outline, name, options) {',
    " if (window.planCalls) throw new Error('a plan must not be made in this case');",
  );
  fs.writeFileSync(path.join(dir, INERT_PAGE), html);
}

(async () => {
  const dir = process.argv[2];
  writeInertPage(dir);
  const session = await startSession(dir);
  const {check, run, shot} = session;
  const steps = structureSteps(session);
  const {open, eye, openTree, treeRow, openKind, chooseForLayer, hiddenNote} = steps;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const press = async (page, ...keys) => {
    for (const key of keys) await page.keyboard.press(key);
    await settle(page);
  };
  const pick = async (page, name) => {
    await openTree(page);
    await treeRow(page, name).locator('.treename').click();
    await settle(page);
  };
  const towns = (page) => page.evaluate(() => JSON.stringify(window.__kartograf.world().towns));
  const note = async (page) =>
    (await page.isVisible('#blocked')) ? page.textContent('#blockedText') : '';

  const openWith = async (options) => {
    const page = await open({file: INERT_PAGE, ...options});
    await page.evaluate(() => (window.planCalls = []));
    await putObjects(page, {...OBJECTS, towns: [TOWN, UNCOUNTED, PLANNED]});
    return page;
  };
  /** The calls since the last time. */
  const takeCalls = (page) => page.evaluate(() => window.planCalls.splice(0));
  const openScene = async (page) => {
    await page.click('#v3d');
    await page.waitForSelector('#load3d', {state: 'hidden', timeout: 60000});
    await settle(page);
  };
  const setEye = async (page, layer, isOpen) => {
    await ui.openLayers(page);
    if ((await page.isChecked(`#${layer}`)) !== isOpen) await eye(page, layer).click();
    await settle(page);
  };
  /** Holds a key down, so the browser repeats it, and lets it go. */
  const hold = async (page, key) => {
    for (let k = 0; k < 4; k++) await page.keyboard.down(key);
    await settle(page);
    await page.keyboard.up(key);
    await settle(page);
  };

  /* ---------- one press does not both show a settlement and change it ---------- */

  const PLAN_BUTTONS = {townApply: false, townVariant: true};

  async function plansOf(view, layer) {
    const page = await openWith();
    if (view === 'scene') await openScene(page);
    await openTree(page);
    await openKind(page, 'Поселения');
    const before = await towns(page);
    const isKept = async () => (await towns(page)) === before && (await read.undoN(page)) === 0;
    /** Selected, with its layer hidden and nothing asked. */
    const start = async () => {
      // the note may leave by itself at any moment, so it is not waited for
      await page.evaluate(() => document.getElementById('blockedClose').click());
      await setEye(page, layer, true);
      await pick(page, 'План А');
      await setEye(page, layer, false);
      await page.waitForTimeout(600); // the clicks above are not counted together with the next ones
    };
    /** The press has shown the settlement and has not asked for a plan. */
    const onlyAsked = async (what) => {
      const calls = await takeCalls(page);
      check(`${what} makes no plan`, !calls.length && (await isKept()), calls);
      const text = await note(page);
      check(`${what} says what was hidden`, /^Было скрыто: 1 из 1.*Слой временно/.test(text), text);
      check(`${what} shows the settlement`, !(await hiddenNote(page, view)));
    };
    const asked = async (what, variant) => {
      const calls = await takeCalls(page);
      const isOne = calls.length === 1 && calls[0].variant === variant;
      check(`${what} asks for one plan`, isOne && calls[0].name === 'План А', calls);
    };
    for (const [id, variant] of Object.entries(PLAN_BUTTONS)) {
      const button = `#${id}`;
      await start();
      await doubleClick(page, button);
      await onlyAsked(`${id}: a double click`);
      if (view === 'scene' || id === 'townVariant') await shot(page, `${view}-${id}-asked`);
      await page.click(button);
      await asked(`${id}: a new click after it`, variant);

      await start();
      await page.click(button);
      await settle(page);
      await onlyAsked(`${id}: one click`);
      await page.click(button); // sooner than half a second later, but a press of its own
      await asked(`${id}: the next click`, variant);

      for (const key of ['Enter', 'Space']) {
        await start();
        await page.focus(button);
        await hold(page, key);
        await onlyAsked(`${id}: a held ${key}`);
        await page.focus(button);
        await page.keyboard.press(key);
        await asked(`${id}: a new ${key}`, variant);
      }
      // it is seen now, so quick clicks are as many decisions; a held key is still one
      await doubleClick(page, button);
      check(`${id}: two quick clicks on a shown one`, (await takeCalls(page)).length === 2);
      await page.focus('#cardName'); // a button that the pointer has pressed leaves the keys to the map
      await page.focus(button);
      await hold(page, 'Enter');
      const held = await takeCalls(page);
      check(`${id}: a held Enter on a shown one`, held.length === 1, held.length);
      check(`${id}: the eye stays closed`, !(await page.isChecked(`#${layer}`)));
    }
    check('nothing has changed', await isKept());
  }
  const plansMap = () => plansOf('map', 'townsOn');
  const plansScene = () => plansOf('scene', 'townsOn3D');

  /** The other settings of a hidden plan: a double click leaves them, the next touch sets them. */
  async function inputs() {
    const page = await openWith();
    await openTree(page);
    await openKind(page, 'Поселения');
    const hideTowns = async () => {
      await setEye(page, 'townsOn', true);
      await pick(page, 'План А');
      await setEye(page, 'townsOn', false);
      await page.waitForTimeout(600);
    };
    await hideTowns();
    await doubleClick(page, '#townWalls');
    check('a double click leaves the walls', !(await page.isChecked('#townWalls')));
    check('and asks', !!(await note(page)));
    await page.click('#townWalls');
    check('the next click sets them', await page.isChecked('#townWalls'));

    await hideTowns();
    const density = () => page.inputValue('#townDensity');
    const place = {position: {x: 8, y: 6}};
    await doubleClick(page, '#townDensity');
    check('a double click leaves the density', (await density()) === '60', await density());
    const text = await page.textContent('#townDensity-o');
    check('and its number', text === '60%', text);
    await page.click('#townDensity', place);
    check('the next click moves it', +(await density()) < 30, await density());
    await page.focus('#townAngle');
    await press(page, 'ArrowRight');
    const angle = await page.inputValue('#townAngle');
    check('so does an arrow', angle === '16', angle);
    await page.selectOption('#townLayout', 'grid');
    await page.click('#townApply');
    const [call] = await takeCalls(page);
    const {layout, walls} = call?.changes || {};
    check('«Применить» gets what is shown', layout === 'grid' && walls === false, call);

    // a double click on the name and typing right after it
    await hideTowns();
    await doubleClick(page, '#cardName');
    await page.keyboard.press('End');
    await page.keyboard.type(' и Б');
    await settle(page);
    const name = await page.inputValue('#cardName');
    check('typing after a double click goes on', name === 'План А и Б', name);
  }

  /* ---------- the card ---------- */

  const cardOf = (page) =>
    page.evaluate(() => {
      const pane = document.getElementById('selectionPane');
      const isSeen = (id) => !!document.getElementById(id)?.checkVisibility();
      return {
        name: document.getElementById('cardName').value,
        text: [...pane.querySelectorAll('input, output')]
          .map(({value}) => value)
          .concat(pane.innerText)
          .join(' '),
        facts: [...document.querySelectorAll('#cardFacts dt')].map((term) => term.textContent),
        values: [...document.querySelectorAll('#cardFacts dd')].map((value) => value.textContent),
        controls: [...pane.querySelectorAll('#selectionBody :is(button, input, select)')].map(
          ({id}) => id,
        ),
        actions: ['townFocus', 'townScene', 'townPng', 'townFromPoi'].filter(isSeen),
      };
    });
  const NAVIGATION = ['townFocus', 'townScene'];
  /** Checks the open card. @param {{isPlanned: boolean, facts: string[], lang: string}} expected */
  const checkCard = async (page, what, {isPlanned, name, facts, lang}) => {
    const card = await cardOf(page);
    check(`${what}: the name`, card.name === name, card.name);
    check(`${what}: the facts`, same(card.facts, facts), card.facts);
    const isTrue = card.values.every((value) => !/NaN|undefined|null|≈ 0/.test(value));
    check(`${what}: true values`, isTrue && !/NaN|undefined/.test(card.text), card.values);
    const controls = [...(isPlanned ? PLAN_CONTROLS : []), 'townDrop'];
    check(`${what}: the controls`, same(card.controls, controls), card.controls);
    const actions = [...NAVIGATION, ...(isPlanned ? ['townPng'] : [])];
    check(`${what}: the actions`, same(card.actions, actions), card.actions);
    const text = card.text.replaceAll(name, '');
    if (lang === 'en') check(`${what}: in English`, !/[а-яё]/i.test(text), text);
  };

  /** One card after another in both languages, so nothing of the former one may stay. */
  async function switching(page, view) {
    await openTree(page);
    await openKind(page, 'Поселения');
    for (const lang of ['ru', 'en']) {
      await page.evaluate((to) => window.__kartograf.setLang(to), lang);
      await settle(page);
      if (lang === 'en') await page.locator('#objectsTab').click();
      const [buildings, residents, height] = FACTS[lang];
      const all = [buildings, residents, height];
      const cards = [
        {name: 'План А', isPlanned: true, facts: all},
        {name: 'Город А', isPlanned: false, facts: all},
        {name: 'План А', isPlanned: true, facts: all},
        {name: 'Город Б', isPlanned: false, facts: [buildings, height]},
      ];
      for (const [k, card] of cards.entries()) {
        await treeRow(page, card.name).locator('.treename').click();
        await settle(page);
        await checkCard(page, `${view} ${lang} ${k + 1} ${card.name}`, {...card, lang});
        if (k < 2) await shot(page, `card-${view}-${lang}-${k ? 'imported' : 'planned'}`);
      }
    }
  }

  async function cardMap() {
    const page = await openWith();
    await switching(page, 'map');
    await page.evaluate(() => window.__kartograf.setLang('ru'));
    // everything that is left on the card of an imported settlement works
    await pick(page, 'Город А');
    const camera = await read.camera(page);
    await page.click('#townFocus');
    await settle(page);
    check('«Показать на карте» goes there', !same(await read.camera(page), camera));
    const [x, y] = await read.screenOf(page, 210, 375);
    const box = await page.locator('#view').boundingBox();
    const isInside = x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
    check('to the settlement', isInside, [x, y]);
    await page.fill('#cardName', 'Город В');
    await settle(page);
    const names = JSON.parse(await towns(page)).map(({name}) => name);
    check('its name can be changed', names.includes('Город В'), names);
    await press(page, 'Control+z');
    const before = await towns(page);
    await pick(page, 'Город А');
    await page.click('#layersTab');
    await chooseForLayer(page, 'townsOn', 'Запретить правку');
    await page.click('#townDrop', {force: true});
    await settle(page);
    check('a lock keeps it', (await towns(page)) === before, await note(page));
    await page.click('#blockedClose');
    await chooseForLayer(page, 'townsOn', 'Запретить правку');
    await setEye(page, 'townsOn', false);
    await doubleClick(page, '#townDrop');
    check(
      'hidden, a double click only asks',
      (await towns(page)) === before && !!(await note(page)),
    );
    await page.click('#townDrop');
    await settle(page);
    const left = JSON.parse(await towns(page)).map(({name}) => name);
    check('the next click removes it', !left.includes('Город А'), left);
    await press(page, 'Control+z');
    check('one undo returns it', (await towns(page)) === before);
    check('no plan was asked for', !(await takeCalls(page)).length);
  }

  async function cardScene() {
    const page = await openWith();
    await openScene(page);
    await switching(page, 'scene');
    check('no plan was asked for', !(await takeCalls(page)).length);
  }

  /** What stands nowhere cannot be gone to; streets alone are a place. */
  async function bare() {
    const page = await openWith();
    const empty = {...TOWN, name: 'Пусто', population: 0, buildings: []};
    const street = {pts: [[320, 200], [330, 200]], width: 4, rank: 2}; // prettier-ignore
    await putObjects(page, {towns: [empty, {...empty, name: 'Улица', streets: [street]}]});
    await openTree(page);
    await openKind(page, 'Поселения');
    await pick(page, 'Пусто');
    const nowhere = await cardOf(page);
    check('no height without a place', same(nowhere.facts, ['Зданий']), nowhere.facts);
    check('no way there', !nowhere.actions.length, nowhere.actions);
    await pick(page, 'Улица');
    const line = await cardOf(page);
    check('a street has a height', same(line.facts, ['Зданий', 'Над морем']), line.facts);
    check('and a way there', same(line.actions, NAVIGATION), line.actions);
    await openKind(page, 'Значки и места');
    await pick(page, 'Руины А');
    const ruin = await cardOf(page);
    check('a ruin keeps its card', same(ruin.actions, NAVIGATION), ruin);
    check('and its controls', !ruin.controls.some((id) => id.startsWith('town')), ruin.controls);
  }

  await run({plansMap, plansScene, inputs, cardMap, cardScene, bare});
  fs.rmSync(path.join(dir, INERT_PAGE));
})();
