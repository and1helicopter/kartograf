/* ================= «Свойства», tab «Выделение»: name, facts, actions and settings of what is selected ================= */
/**
 * What is selected in the open view. A city marker gives both a settlement and an object.
 * @returns {{town: ?object, object: ?object, refs: ?Ref[], guide: ?Guideline, label: ?object, sign: ?object}} `refs`:
 *   several objects, or one of the kinds without an editor; `label` is a mark of the sketch, `sign` a mark of the diagram
 */
function selection() {
  const nothing = {town: null, object: null, refs: null, guide: null, label: null, sign: null};
  if (isHome() && armedTool() === 'select') {
    const refs = selectedRefs();
    if (refs.length > 1 || (refs[0] && !['pois', 'towns'].includes(refs[0].list)))
      return {...nothing, refs};
    const guide = guideInHand();
    if (guide) return {...nothing, guide};
  }
  if (isHome() && ['select', 'poi', 'town'].includes(armedTool()))
    return {...nothing, town: selectedTown(), object: pois[selectedPoi] || null};
  if (space === 'sketch') return {...nothing, label: sketch?.marks[skSel] || null};
  if (space === 'atlas') return {...nothing, sign: active.atlas.marks[markIndex] || null};
  return nothing;
}
/** What the card is about; a guideline is known by its id, for a change puts a new record in its place. */
const subjectOf = ({town, object, refs, guide, label, sign}) =>
  town || object || refs?.[0].record || guide?.id || label || sign;
let shownSubject = null; // a newly selected thing brings its tab forward, once
let propsTab = 'tool'; // the tab of «Свойства» that is open: 'tool' or 'selection'

/** The cell of the map under an object. */
const cellAt = ({x, y}) => clamp(Math.floor(y), 0, N - 1) * N + clamp(Math.floor(x), 0, N - 1);
/** The same height as in the status bar, below zero under water. */
const heightText = (cell) => `${Math.round(elev[cell] - seaLevel())} м`;

/** Only what is known: a settlement from a file may have no number of residents and stand beyond the map. */
function townFacts(town) {
  const middle = townMiddle(town);
  const isOnMap = middle && [middle.x, middle.y].every((v) => v >= 0 && v < N);
  return [
    ['Зданий', String(town.buildings.length)],
    town.population > 0 && ['Жителей', `≈ ${town.population}`],
    isOnMap && ['Над морем', heightText(cellAt(middle))],
  ].filter(Boolean);
}

function cardFacts({town, object, refs, guide, label, sign}) {
  if (guide) return guideFacts(guide);
  if (refs) return refs.length > 1 ? severalFacts(refs) : itemFacts(refs[0]);
  if (town) return townFacts(town);
  if (object) {
    const cell = cellAt(object);
    return [
      ['Над морем', heightText(cell)],
      ['Биом', elev[cell] < seaLevel() ? 'вода' : BIOMES[resolvedBiome(cell)].name],
    ];
  }
  if (label) return [['Что это', skIsArea(label.kind) ? 'область' : 'место']];
  return [['Знак', markTypes[sign.type]]];
}

function selectionTitleText({town, object, refs, guide, label}) {
  if (guide) return GUIDE_TYPES[guide.type].name;
  if (refs)
    return refs.length > 1 ? `Выделено: ${refs.length}` : recordKind(refs[0].list, refs[0].record);
  if (town) return 'Поселение';
  if (object) return POI_TYPES.find((t) => t.id === object.type)?.name || 'Объект';
  return label ? 'Метка' : 'Знак';
}

const nameOf = ({town, object, refs, guide, label, sign}) => {
  if (guide) return guide.name;
  if (refs) return refs[0].record.name || '';
  if (label) return label.label || '';
  return sign ? sign.text : (town || object).name;
};

/** Settings of the selected thing; `add` takes a slider row. */
function selectionSettings({town, object, label, sign}, parts, binds, add, esc) {
  if (town) townSettings(town, parts, binds, add);
  else if (object) poiSettings(parts, binds, add, esc);
  else if (label) sketchMarkSettings(label, parts, binds, add);
  else signSettings(sign, parts, binds, add);
}

/** @param {[string, string, boolean?]} fact with `true` the value was typed by a person and is shown as it is */
function factRow([name, value, isUserText = false]) {
  const row = document.createElement('div');
  const term = document.createElement('dt');
  const fact = document.createElement('dd');
  term.textContent = name;
  if (isUserText) fact.dataset.noi18n = '';
  fact.textContent = value;
  row.append(term, fact);
  return row;
}

/** Hiding, a change of the view and another language reach the facts without the rest of the pane. */
function syncCardFacts(chosen = selection()) {
  if (!subjectOf(chosen)) return;
  const arranged = isHome() ? arrangedRefs(chosen) : [];
  const facts = [...cardFacts(chosen), ...arrangementFacts(arranged)];
  $('cardFacts').replaceChildren(...facts.map(factRow));
  syncArrangement(arranged);
}
i18nHooks.push(() => active && syncCardFacts());

function syncSelection() {
  const chosen = selection();
  const subject = subjectOf(chosen);
  if (subject !== shownSubject) {
    if (subject) propsTab = 'selection';
    else if (propsTab === 'selection') propsTab = 'tool';
    shownSubject = subject;
  }
  if (!subject) {
    leaveObjectWork();
    $('selectionBody').replaceChildren();
    return;
  }
  const {town, object, refs, guide, sign} = chosen;
  const isNameless = refs && (refs.length > 1 || !NAMED_LISTS.includes(refs[0].list));
  setHidden($('cardName').parentElement, isNameless || sign?.type === 'trail');
  if (document.activeElement !== $('cardName')) $('cardName').value = nameOf(chosen);
  syncCardFacts(chosen);
  setHidden($('cardActions'), !town && !object && !refs && !guide);
  const isNowhere = !!town && !townMiddle(town);
  for (const id of ['townFocus', 'townScene']) setHidden($(id), isNowhere);
  setHidden($('townPng'), !town || !hasTownPlan(town));
  setHidden($('townFromPoi'), !!town || !object || !townMarker(object));
  if (refs || guide) {
    if (guide) fillGuideCard(guide);
    else fillSelectionCard(refs);
    return;
  }
  const parts = [],
    binds = [];
  const add = (row) => {
    parts.push(row.html);
    binds.push(row.bind);
  };
  const esc = (text) =>
    String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  selectionSettings(chosen, parts, binds, add, esc);
  $('selectionBody').innerHTML = parts.join('');
  for (const bind of binds) bind();
  tidyToolBody($('selectionBody'));
  if (isHome() && object)
    $('selectionBody').append(...nameSections([{list: 'pois', record: object}]));
  else if (isHome() && town)
    $('selectionBody').append(...nameSections([{list: 'towns', record: town}]));
}

/* ---------- the name ---------- */

let nameStep = null; // one step of undo for one visit of the name field
let isLabelUndoKept = false; // the same for a label of the sketch, which has its own list of steps
$('cardName').onfocus = () => {
  nameStep = guideNameStep = null;
  isLabelUndoKept = false;
};

/** Everything that a new name is written to: each of them may be locked or hidden on its own. @returns {Ref[]} */
function renameTargets() {
  const {town, object, refs} = selection();
  if (refs) return refs.slice(0, 1);
  const parts = [town && {list: 'towns', record: town}, object && {list: 'pois', record: object}];
  return parts.filter(Boolean);
}

/** Writes the name to every thing that is selected: a city marker and its settlement share it. */
function renameSelection(name) {
  const {town, object, refs, label, sign} = selection();
  if (refs?.length === 1) refs[0].record.name = name;
  if (label) label.label = name.slice(0, 40);
  if (sign) sign.text = cleanName(name);
  for (const part of [town, object]) if (part) part.name = name;
}

$('cardName').oninput = () => {
  const chosen = selection();
  if (!subjectOf(chosen)) return;
  if (chosen.guide) {
    if (!renameGuide(chosen.guide, $('cardName').value)) $('cardName').value = chosen.guide.name;
    return;
  }
  if (isHome() && !mayChangeRefs(renameTargets())) {
    $('cardName').value = nameOf(chosen);
    return;
  }
  if (!chosen.label) nameStep = keepStep(nameStep);
  else if (!isLabelUndoKept) skPush();
  isLabelUndoKept = !!chosen.label;
  renameSelection($('cardName').value);
  if (chosen.label) skChanged(true);
  else saveActive();
  redrawArt();
  scheduleSave();
};
$('cardName').onblur = () => {
  const {town, object} = selection();
  if ((town || object) && !$('cardName').value.trim()) {
    const name = town ? 'Город' : POI_TYPES.find((t) => t.id === object.type)?.name || 'Объект';
    $('cardName').value = tr(name);
    $('cardName').oninput();
  }
};
$('cardName').onkeydown = (e) => {
  if (['Enter', 'Escape'].includes(e.key)) $('cardName').blur();
};

/* ---------- settings of marks ---------- */

/** A mark of the sketch: its kind, size and what can be done with it. */
function sketchMarkSettings(mark, parts, binds, add) {
  const option = ({id, name}) =>
    `<option value="${id}" ${id === mark.kind ? 'selected' : ''}>${name}</option>`;
  parts.push(
    `<div class="field"><label for="skKindSel">Метка</label><select id="skKindSel"><optgroup label="Области">${SK_AREA.map(option).join('')}</optgroup><optgroup label="Места">${SK_POINT.map(option).join('')}</optgroup></select></div>`,
  );
  if (skIsArea(mark.kind))
    add(
      sliderRow(
        'Размер метки',
        'skSelR',
        0.01,
        0.35,
        0.005,
        mark.r / N,
        (v) => fmtLen(v * N * mppNow()),
        (v) => {
          mark.r = +(v * N).toFixed(1);
          skChanged(true);
          scheduleSave();
        },
      ),
    );
  parts.push(
    '<div class="props-actions"><button class="btn" id="skDesel">Новая метка</button><button class="btn danger" id="skDel">Удалить метку</button></div>',
  );
  binds.push(() => {
    $('skKindSel').onchange = (e) => {
      if (!mayChangeElements([{list: 'marks', element: mark}])) {
        e.target.value = mark.kind;
        return;
      }
      skPush();
      mark.kind = e.target.value;
      if (skIsArea(mark.kind) && !mark.r) mark.r = +(skBrush.r * N).toFixed(1);
      skChanged();
      renderToolBody();
    };
    $('skDel').onclick = () => {
      if (!mayChangeElements([{list: 'marks', element: mark}])) return;
      skPush();
      skPicks = [];
      sketch.marks.splice(skSel, 1);
      skSel = -1;
      skChanged();
      renderToolBody();
    };
    $('skDesel').onclick = () => {
      skPicks = [];
      skSel = -1;
      setTool('sk_mark');
    };
  });
}

/** A mark of the diagram. */
function signSettings(sign, parts, binds, add) {
  let step = null; // one for one move of the slider
  add(
    sliderRow(
      sign.type === 'trail' ? 'Толщина' : 'Размер знака',
      'signSize',
      8,
      96,
      1,
      sign.size,
      String,
      (v) => {
        step = keepStep(step);
        sign.size = v;
        redrawArt();
        scheduleSave();
      },
    ),
  );
  parts.push(
    '<div class="props-actions"><button class="btn" id="finishMark">Готово</button><button class="btn danger" id="dropMark">Удалить</button></div>',
  );
  binds.push(() => {
    $('signSize').onchange = () => (step = null);
    $('finishMark').onclick = () => {
      deselectMark();
      renderAtlasPanel();
    };
    $('dropMark').onclick = dropMark;
  });
}

/* ---------- actions ---------- */

/** The outline the camera shows: of the settlement, or a square around what is selected. */
function selectionOutline() {
  const {town, object, refs, guide} = selection();
  if (guide) return cornersAround(guide.pts);
  if (town?.outline?.length) return town.outline;
  if (object) return cornersAround([[object.x, object.y]], Math.max(object.d || 0, 400));
  const shown = refs || [{list: 'towns', record: town}];
  return cornersAround(shown.flatMap(({list, record}) => recordOutline(list, record)));
}
$('townFocus').onclick = () => {
  if (space === 'scene') inspectScene(selectionOutline());
  else frameFeature(selectionOutline());
  revealRecords(selectedRefs());
};
$('townScene').onclick = () => {
  const refs = selectedRefs(); // the 3D view has a selection of its own
  inspectScene(selectionOutline());
  if (space === 'scene') revealRecords(refs);
};
$('townPng').onclick = () =>
  openImageDialog('town', {town: townsWithPlan().indexOf(selectedTown())});
$('townFromPoi').onclick = () => {
  const object = pois[selectedPoi];
  setTool('town');
  townClick(object.x, object.y);
};
