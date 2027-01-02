/* ================= «Проверка мира»: one issue in the list and the choice of its correction ================= */

function issueRow(issue, k, isIgnored) {
  const {id, type, severity, sides, text, doc} = issue;
  const isShown = checkView.shown === id;
  const row = makeElement('div', 'objectrow troublerow');
  row.dataset.severity = severity;
  if (isShown) row.setAttribute('aria-current', 'true');
  const check = checkRow(`issue${k}`, '', checkView.chosen.has(id), (isOn) => {
    checkView.chosen[isOn ? 'add' : 'delete'](id);
    renderCheck();
    followObjectFrame();
  });
  check.append(makeElement('b', '', CHECK_TYPES[type]));
  const detail = makeElement('small', '');
  detail.append(
    makeElement('span', 'severity', SEVERITIES[severity]),
    ...(doc !== active ? [' · ', userText('span', '', doc.name)] : []),
    ...(sides.length ? [' · ', userText('span', '', sides.map(nameOfSide).join(' — '))] : []),
    ' · ',
    makeElement('span', '', text),
  );
  const toggle = () => {
    checkView.shown = isShown ? '' : id;
    checkView.place = 'export';
    renderCheck();
    followObjectFrame();
  };
  const goText = doc === active ? 'Перейти' : 'Открыть регион';
  const buttons = buttonRow(
    (issue.at || doc !== active) && cardButton(`issueGo${k}`, goText, () => goToIssue(issue)),
    hasAnyWay(issue) && cardButton(`issueFix${k}`, 'Исправить…', toggle, {isOn: isShown}),
    canIgnore(issue) &&
      cardButton(`issueIgnore${k}`, isIgnored ? 'Вернуть в список' : 'Игнорировать', () =>
        setIgnored([issue], !isIgnored),
      ),
  );
  row.append(check, detail, buttons);
  if (isShown && hasAnyWay(issue)) row.append(fixPart([issue], `One${k}`));
  return row;
}

/** «Где исправить» and the ways there, for one issue or for the chosen ones. @param {CheckIssue[]} issues */
function fixPart(issues, key) {
  const box = makeElement('div', 'fixpart');
  const {place} = checkView;
  const ways = new Map();
  for (const issue of issues)
    for (const way of waysOf(issue, place)) {
      const known = ways.get(way.id) || {...way, count: 0};
      ways.set(way.id, {...known, count: known.count + 1});
    }
  const change = (next) => () => {
    checkView.place = next;
    renderCheck();
  };
  const hasProject = issues.some((issue) => projectWays(issue).length);
  const places = makeElement('div', 'seg small');
  places.setAttribute('role', 'group');
  places.setAttribute('aria-label', 'Где исправить');
  places.append(
    cardButton(`fixExport${key}`, FIX_PLACES.export, change('export'), {isOn: place === 'export'}),
    cardButton(`fixProject${key}`, FIX_PLACES.project, change('project'), {
      isOn: place === 'project',
      blocked: hasProject ? '' : 'В проекте это исправляют вручную: готового исправления нет',
    }),
  );
  box.append(places);
  for (const {id, name, text, count} of ways.values()) {
    const line = makeElement('div', 'fixway');
    const label = issues.length > 1 ? `${tr(name)}: ${count}` : name;
    line.append(
      cardButton(`fix-${id}${key}`, label, () => applyFixes(issues, id, place)),
      makeElement('small', '', issues.length > 1 && Object.hasOwn(BOUNDARY_RULES, id) ? '' : text),
    );
    box.append(line);
  }
  if (!ways.size) box.append(hintLine('Здесь готового исправления нет.'));
  return box;
}
