/* ================= Where the person is: world → region → area over the view, the way up and the way back ================= */
// The bar stands in the view of the map when there is somewhere to go up or back to. In a region it also tells the size.

/** The sketch and the diagram are separate documents of the same map: the bar names the open one. */
const SHEET_NAMES = {sketch: 'Эскиз', atlas: 'Схема'};
const crumbBar = document.createElement('nav');
crumbBar.className = 'floating crumbs';
crumbBar.setAttribute('aria-label', 'Где вы: мир, регион, область');
const crumbParts = buildCrumbs();

function buildCrumbs() {
  const back = iconButton('crumbback', 'back', 'Назад к прежней карте');
  back.onclick = () => runFromCrumb(goBackToMap);
  const steps = document.createElement('span');
  steps.className = 'crumbsteps';
  const sheet = document.createElement('b');
  sheet.className = 'crumbsheet';
  const buttons = Object.fromEntries(
    ['world', 'region', 'area'].map((id) => {
      const step = document.createElement('button');
      step.className = 'crumb';
      step.dataset.crumb = id;
      step.dataset.noi18n = '';
      steps.append(step);
      return [id, step];
    }),
  );
  buttons.world.onclick = () => runFromCrumb(() => goUpTo(docs.world));
  buttons.region.onclick = () =>
    runFromCrumb(() => (isRegion() ? goUpTo(active) : goToArea(crumbPlace().region)));
  buttons.area.onclick = () => goToRef(mainRef());
  const facts = document.createElement('span');
  facts.className = 'crumbfacts';
  const make = (name, text, run) => {
    const button = document.createElement('button');
    button.className = `btn small ${name}`;
    button.textContent = text;
    button.onclick = run;
    return button;
  };
  const around = make('crumbaround', 'Окружение', () => runCommand('surroundings'));
  around.title = 'Показать вокруг региона карту мира. Править её отсюда нельзя';
  const open = make('crumbopen', 'Открыть', () =>
    runFromCrumb(() => openArea(crumbPlace().region)),
  );
  back.tabIndex = 0;
  crumbBar.append(back, sheet, steps, facts, around, open);
  return {back, sheet, ...buttons, facts, around, open};
}

/** A step may take the button that was pressed away: the focus goes to the map then. */
function runFromCrumb(work) {
  const from = document.activeElement;
  work();
  syncCrumbs();
  if (crumbBar.contains(from) && !from.offsetParent) focusMap();
}

/** The whole of a map: its own selection goes too, or the bar would still stand on it. */
function goUpTo(doc) {
  if (doc !== active) {
    openPlace(doc);
    return;
  }
  if (armedTool() === 'select' && selectedRefs().length) clearSelection();
  pointedPlace = null;
  goToArea({type: 'world', doc});
}

/** What the bar stands on. `region`: the open one, or the one that is pointed at in the world. */
function crumbPlace() {
  const refs = selectedRefs();
  const area = refs.length === 1 && refs[0].list === 'zones' ? refs[0].record : null;
  const pointed = placeInHand();
  const region = isRegion() ? active : pointed?.doc.kind === 'region' ? pointed.doc : null;
  return {area, region: region && {type: 'region', doc: region}};
}

function crumbFacts({area, region}) {
  if (area) return fmtArea(areaSize(active, area));
  if (!region) return '';
  const {doc} = region;
  return `${fmtLen(doc.km * 1000)} · ${fmtLen(docCell(doc))} на клетку`;
}

function syncCrumbs() {
  if (!active || !docs.world) return;
  const viewId = isFlatShown() ? 'map' : 'scene';
  const place = crumbPlace();
  const {area, region} = place;
  const canGoBack = !!previousMap();
  const isWalking = viewId === 'scene' && WALK.isOn;
  const sheet = SHEET_NAMES[space] || '';
  const isNeeded = sheet || (isHome() && (area || region || canGoBack));
  setHidden(crumbBar, isWalking || !isNeeded);
  setHidden(crumbParts.sheet, !sheet);
  setText(crumbParts.sheet, sheet);
  if (crumbBar.hidden) return;
  if (crumbBar.parentElement !== LAYER_NOTES[viewId])
    keepingPlace(() => LAYER_NOTES[viewId].prepend(crumbBar));
  const {back, world, facts, around, open} = crumbParts;
  setHidden(back, !canGoBack);
  setText(world, docName(docs.world));
  setHidden(crumbParts.region, !region);
  if (region) setText(crumbParts.region, docName(region.doc));
  setHidden(crumbParts.area, !area);
  if (area) setText(crumbParts.area, recordName('zones', area));
  const standing = area ? crumbParts.area : region ? crumbParts.region : world;
  for (const step of [world, crumbParts.region, crumbParts.area]) {
    if (step === standing) setAttribute(step, 'aria-current', 'location');
    else step.removeAttribute('aria-current');
    setAttribute(step, 'title', step.textContent);
  }
  const text = crumbFacts(place);
  setHidden(facts, !text);
  setText(facts, text);
  setHidden(around, !isRegion() || !isHome());
  setAttribute(around, 'aria-pressed', String(isAroundInSight()));
  setHidden(open, !region || region.doc === active);
}
