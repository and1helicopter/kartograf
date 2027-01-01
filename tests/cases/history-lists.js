// Names and densities typed in the lists of the tools. Such a field asks for no step of its own while the newest step is
// still open. After an undo or a jump, at the beginning and after an operation of the history it makes one, so that
// exclusion, comparison and merging know the change, and the continuation stays as it was.
// No files, no generation: only what a person does with the interface.
const {startSession, settle, read} = require('../session');
const ui = require('../ui');
const {historySteps} = require('../history-steps');

(async () => {
  const session = await startSession(process.argv[2]);
  const {check, run, shot} = session;
  const {
    same,
    openPanel,
    names,
    row,
    chooseFor,
    stepLine,
    branchLine,
    press,
    placeObject,
    poiCount,
  } = historySteps(session);

  /** Corners of a triangle from its north-western one, in cells. */
  const corners = ([x, y]) => [
    [x, y],
    [x + 26, y + 4],
    [x + 14, y + 28],
  ];
  const FIRST = [190, 210];
  const SECOND = [290, 230];
  const drawArea = async (page, tool, at) => {
    await ui.pickTool(page, tool);
    await ui.closeProps(page);
    await settle(page);
    for (const corner of corners(at))
      await page.mouse.click(...(await read.screenOf(page, ...corner)));
    await page.keyboard.press('Enter');
    await settle(page);
  };
  /** Types into a field of the list of a tool, key by key. */
  const typeInList = async (page, tool, field, text) => {
    await ui.pickTool(page, tool);
    await ui.openPropsTab(page, 'tool');
    await openFold(page, field);
    await page.click(field, {clickCount: 3});
    await page.keyboard.type(text);
    await settle(page);
  };
  /** Opens the folded block that holds a field. */
  const openFold = async (page, field) => {
    if (!(await page.isVisible(field)))
      await page
        .locator('#toolBody details', {has: page.locator(field)})
        .locator('summary')
        .click();
  };
  const listValue = async (page, tool, field) => {
    await ui.pickTool(page, tool);
    await ui.openPropsTab(page, 'tool');
    await openFold(page, field);
    const value = await page.inputValue(field);
    await ui.closeProps(page);
    return value;
  };
  const renameZone = async (page, text) => {
    await typeInList(page, 'zone', '[data-zname="0"]', text);
    await ui.closeProps(page);
    await settle(page);
  };
  /** The names in the list of the zone tool, as a person reads them. */
  const zoneNames = async (page) => {
    await ui.pickTool(page, 'zone');
    await ui.openPropsTab(page, 'tool');
    const found = await page.$$eval('#toolBody [data-zname]', (all) => all.map(({value}) => value));
    await ui.closeProps(page);
    await settle(page);
    return found;
  };
  const undo = async (page) => {
    await page.click('#undoBtn');
    await settle(page);
  };
  /** Everything that a cancelled preview must leave alone. */
  const everything = async (page) =>
    JSON.stringify([
      await page.evaluate(() => window.__kartograf.world()),
      await names(page),
      await page.locator('#branchList li').count(),
      await read.undoN(page),
      await page.isDisabled('#redoBtn'),
    ]);
  const linkedNames = (page) =>
    page.$$eval('#historyCardBody .cardlist .steplabel', (all) =>
      all.map((one) => one.textContent.trim()),
    );
  const lineOf = async (page, label) =>
    stepLine(
      page,
      (await names(page)).findIndex((one) => label.test(one)),
    );
  /** Previews an exclusion twice: once to cancel it, once to do it. */
  const exclude = async (page, title, label, linked) => {
    const before = await everything(page);
    await chooseFor(page, await lineOf(page, label), 'Исключить…');
    const listed = await linkedNames(page);
    const isRight = listed.length === linked.length && linked.every((re, k) => re.test(listed[k]));
    check(`${title}: the preview names what goes too`, isRight, listed);
    await shot(page, `lists-${title.replaceAll(' ', '-')}`);
    await press(page, '#historyCancel');
    check(`${title}: cancel changes nothing`, (await everything(page)) === before, null);
    await chooseFor(page, await lineOf(page, label), 'Исключить…');
    await press(page, '#historyGo');
  };
  /** Opens the merge card, checks how much it asks, and that a cancelled one changes nothing. */
  const previewMerge = async (page, questions) => {
    const before = await everything(page);
    await chooseFor(page, branchLine(page, 1), 'Объединить…');
    const count = await page.locator('.sidebox').count();
    check(`merge: it asks ${questions}`, count === questions, count);
    await press(page, '#historyCancel');
    check('merge: cancel changes nothing', (await everything(page)) === before, null);
    await chooseFor(page, branchLine(page, 1), 'Объединить…');
  };

  await run({
    /** Zone, object, undo, rename, exclusion of the zone. */
    async excluded() {
      const page = await openPanel();
      const objects = await poiCount(page);
      await drawArea(page, 'zone', FIRST);
      const [drawn] = await zoneNames(page);
      await placeObject(page, 260, 300);
      await undo(page);
      await renameZone(page, 'Озёрный край');
      check('all keys make one step', (await read.undoN(page)) === 2, await names(page));
      check('the continuation waits', (await page.locator('#branchList li').count()) === 2, null);
      const isRenamed = same(await zoneNames(page), ['Озёрный край']);
      check('renamed', isRenamed, await zoneNames(page));
      await exclude(page, 'zone', /^Добавлено: область/, [/^Изменено: область Озёрный край/]);
      check('the zone is gone', same(await zoneNames(page), []), await zoneNames(page));
      await undo(page);
      const restored = await zoneNames(page);
      check('undo brings the renamed one', same(restored, ['Озёрный край']), restored);
      await undo(page);
      check('one undo takes the name back', same(await zoneNames(page), [drawn]), null);
      await press(page, '#branchList li:nth-child(2) .branchrow');
      const inBranch = [await poiCount(page), await zoneNames(page)];
      check('the continuation is what it was', same(inBranch, [objects + 1, [drawn]]), inBranch);
    },

    /** The same with a number after a jump: the trees of a vegetation zone. */
    async density() {
      const page = await openPanel();
      const field = '[data-vzh="0"]';
      await drawArea(page, 'veg', FIRST);
      const drawn = await listValue(page, 'veg', field);
      await placeObject(page, 260, 300);
      await row(page, 1).click(); // a jump leaves the step settled too
      await settle(page);
      await typeInList(page, 'veg', field, '315');
      await ui.closeProps(page);
      check('all keys make one step', (await read.undoN(page)) === 2, await names(page));
      await exclude(page, 'density', /^Добавлено: растительность/, [/^Изменено: растительность/]);
      const count = await page.evaluate(() => window.__kartograf.world().vegZones.length);
      check('the vegetation is gone', count === 0, count);
      await undo(page);
      const restored = await listValue(page, 'veg', field);
      check('undo brings the typed number', restored === '315', restored);
      await undo(page);
      const back = await listValue(page, 'veg', field);
      check('one undo takes the number back', back === drawn, back);
    },

    /** The branch adds a zone; here two other steps, an undo and a rename: the merge keeps both. */
    async merged() {
      const page = await openPanel();
      await drawArea(page, 'zone', FIRST);
      await drawArea(page, 'zone', SECOND);
      const [, added] = await zoneNames(page);
      await undo(page);
      await placeObject(page, 230, 300);
      await placeObject(page, 260, 330);
      await undo(page);
      await renameZone(page, 'Озёрный край');
      await previewMerge(page, 0);
      await shot(page, 'lists-merge');
      await press(page, '#historyGo');
      const both = await zoneNames(page);
      check('the new name and the new zone', same(both, ['Озёрный край', added]), both);
      await undo(page);
      const left = await zoneNames(page);
      check('undo leaves the renamed one', same(left, ['Озёрный край']), left);
    },

    /** The branch leaves at the very step that the map stands on: its start must not get the new name. */
    async mergedAtFork() {
      const page = await openPanel();
      await drawArea(page, 'zone', FIRST);
      await drawArea(page, 'zone', SECOND);
      const [drawn, added] = await zoneNames(page);
      await undo(page);
      await placeObject(page, 230, 300);
      await undo(page);
      await renameZone(page, 'Озёрный край');
      await previewMerge(page, 0);
      await press(page, '#historyGo');
      const both = await zoneNames(page);
      check('the new name and the new zone', same(both, ['Озёрный край', added]), both);
      await undo(page);
      await press(page, '#branchList li:nth-child(2) .branchrow');
      const inBranch = await zoneNames(page);
      check('the branch has its own names', same(inBranch, [drawn, added]), inBranch);
    },

    /** Renamed on both sides: this is a question, and both answers work. */
    async conflict() {
      const page = await openPanel();
      await drawArea(page, 'zone', FIRST);
      await placeObject(page, 230, 300);
      await renameZone(page, 'Луга');
      await undo(page);
      await placeObject(page, 260, 330);
      await placeObject(page, 280, 300);
      await undo(page);
      await renameZone(page, 'Озёрный край');
      for (const [side, name] of [
        ['Как сейчас', 'Озёрный край'],
        ['Из ветки', 'Луга'],
      ]) {
        await previewMerge(page, 1);
        const isHeld = (await page.getAttribute('#historyGo', 'aria-disabled')) === 'true';
        check(`${side}: a side must be chosen`, isHeld, null);
        await page.getByLabel(side, {exact: true}).check();
        await shot(page, 'lists-conflict');
        await press(page, '#historyGo');
        const merged = await zoneNames(page);
        check(`${side}: merged`, same(merged, [name]), merged);
        await undo(page);
        const left = await zoneNames(page);
        check(`${side}: undone`, same(left, ['Озёрный край']), left);
      }
    },

    /** The comparison counts the typed name, and closing it changes nothing. */
    async compared() {
      const page = await openPanel();
      await drawArea(page, 'zone', FIRST);
      await placeObject(page, 230, 300);
      await undo(page);
      await placeObject(page, 230, 300);
      await placeObject(page, 260, 330);
      await undo(page);
      await renameZone(page, 'Озёрный край');
      const before = await everything(page);
      await chooseFor(page, branchLine(page, 1), 'Сравнить');
      const told = await page.textContent('#compareSummary');
      check(
        'only the name differs',
        /Земля одинаковая/.test(told) && /область: другие 1/.test(told),
      );
      await press(page, '#compareEnd');
      check('closing changes nothing', (await everything(page)) === before, null);
    },

    /** At the beginning there is no step to join: the plants of a biome get one, and the way ahead stays. */
    async beginning() {
      const page = await openPanel();
      const field = '[data-vbh="mixed"]';
      const objects = await poiCount(page);
      const usual = await listValue(page, 'veg', field);
      await placeObject(page, 230, 300);
      await undo(page);
      check('the map stands at the beginning', (await read.undoN(page)) === 0, null);
      await typeInList(page, 'veg', field, '275');
      await ui.closeProps(page);
      check('all keys make one step', (await read.undoN(page)) === 1, await names(page));
      const label = (await names(page))[0];
      check('the step has a name', /^Добавлено: растения биома/.test(label), label);
      await previewMerge(page, 0);
      await press(page, '#historyGo');
      const both = [await poiCount(page), await listValue(page, 'veg', field)];
      check('merged: the object and the number', same(both, [objects + 1, '275']), both);
      await undo(page);
      await undo(page);
      const back = await listValue(page, 'veg', field);
      check('undo takes the number back', back === usual, back);
      check('back at the beginning', (await read.undoN(page)) === 0, null);
    },

    /** A name typed right after an exclusion is not a part of it. */
    async afterExclusion() {
      const page = await openPanel();
      const objects = await poiCount(page);
      await drawArea(page, 'zone', FIRST);
      await placeObject(page, 260, 300);
      await exclude(page, 'object', /^Добавлено: объект/, []);
      await renameZone(page, 'Озёрный край');
      check('the name is a step of its own', (await read.undoN(page)) === 4, await names(page));
      await exclude(page, 'zone', /^Добавлено: область/, [/^Изменено: область Озёрный край/]);
      const left = [await zoneNames(page), await poiCount(page)];
      check('the zone is gone, the object stays away', same(left, [[], objects]), left);
      await undo(page);
      const restored = await zoneNames(page);
      check('undo brings the renamed one', same(restored, ['Озёрный край']), restored);
    },

    /** While the newest step is open the name is a part of drawing the zone, as it always was. */
    async joined() {
      const page = await openPanel();
      await drawArea(page, 'zone', FIRST);
      await renameZone(page, 'Озёрный край');
      check('still one step', (await read.undoN(page)) === 1, await names(page));
      await exclude(page, 'zone', /^Добавлено: область Озёрный край/, []);
      check('the zone is gone', same(await zoneNames(page), []), await zoneNames(page));
      await undo(page);
      const restored = await zoneNames(page);
      check('undo brings the renamed one', same(restored, ['Озёрный край']), restored);
    },
  });
})();
