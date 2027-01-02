/* ================= Export dialog: the check in the summary, building and the confirmed package ================= */

/* ---------- the check in the summary ---------- */

const MOST_SUMMARY_ROWS = 4;
/** «Проверка мира» beside the contents of the archive. */
function syncCheckSummary() {
  if ($('exportModal').hidden) return;
  const listed = issuesByState('open');
  const parts = [];
  const reason = staleReason();
  if (checkTask) parts.push(hintLine('Проверяю…'));
  else if (reason) parts.push(hintLine(`${tr('Проверка устарела')}: ${tr(reason)}.`));
  else if (checkResult && !checkResult.isWhole)
    parts.push(hintLine('Проверка не закончена: это только часть замечаний'));
  if (checkResult) parts.push(severityCounts(listed));
  const placed = listed.filter(({at, doc, severity}) => at && doc === active && severity > ADVICE);
  const critical = listed.filter(({severity, at}) => severity === CRITICAL && !at);
  for (const issue of [...critical, ...placed].slice(0, MOST_SUMMARY_ROWS))
    parts.push(issueLink(issue));
  parts.push(
    buttonRow(
      cardButton('exCheckOpen', 'Открыть список в 3D', () => openWorldCheck({from: 'export'})),
      !checkTask && !isCheckFresh() && cardButton('exCheckAgain', 'Проверить снова', runWorldCheck),
    ),
  );
  putKeepingFocus($('worldReview'), parts);
}
function severityCounts(listed) {
  const line = makeElement('p', 'hint');
  const texts = SEVERITIES.map((name, level) => [
    name,
    listed.filter(({severity}) => severity === level).length,
  ]) // prettier-ignore
    .filter(([, count]) => count)
    .reverse()
    .map(([name, count]) => `${tr(name)}: ${count}`);
  const ignored = issuesByState('ignored').length;
  if (ignored) texts.push(`${tr('Игнорируются')}: ${ignored}`);
  line.textContent = texts.join(' · ') || 'Замечаний нет.';
  return line;
}
/** Leads to the place in the view that the person came from. */
function issueLink(issue) {
  const row = makeElement('button', 'linkbtn');
  row.type = 'button';
  const names = issue.sides.map(nameOfSide).join(' — ');
  row.append(makeElement('span', '', CHECK_TYPES[issue.type]));
  if (names) row.append(': ', userText('span', '', names));
  row.append('. ', makeElement('span', '', issue.text));
  row.onclick = () => {
    openWorldCheck({from: 'export', isScene: false});
    goToIssue(issue);
  };
  return row;
}

/* ---------- may it be built ---------- */

/** Names the reason under the dialog with a way to the list. */
function refuseToBuild(text) {
  $('exProgress').replaceChildren(
    makeElement('span', '', text),
    ' ',
    partButton('Показать в проверке', () => openWorldCheck({from: 'export', isScene: false}), {
      className: 'linkbtn',
    }),
  );
}
/** «Строгая» asks once: the list that has been opened counts as seen. @returns {Promise<boolean>} */
async function areWarningsSeen() {
  if (strictnessNow() !== 'strict') return true;
  if (!isCheckFresh() && !(await runWorldCheck())) {
    refuseToBuild('Проверка не закончена, а строгий режим собирает только после неё.');
    return false;
  }
  if (!unreviewedIssues().length) return true;
  openWorldCheck({from: 'export', isBuildAsked: true});
  return false;
}
/** «Всё равно собрать» in the list. */
function buildAnyway() {
  returnFromCheck();
  buildPackage({areWarningsAllowed: true});
}

/* ---------- building ---------- */

const LOCKED_FIELDS = ['exGo', 'exDet', 'exEro']; // the relief must not change under the export

async function buildPackage({areWarningsAllowed = false} = {}) {
  const opt = exportOptionsNow();
  if (opt.td && !opt.snr) {
    $('exProgress').textContent = 'Строгость: нужно 5 положительных чисел через запятую.';
    return;
  }
  if (!mayStartProjectTask()) return;
  const critical = criticalIssues(checkScope()); // asked anew each time, whatever the list says
  if (critical.length) {
    refuseToBuild(critical.map(({text}) => tr(text)).join(' · '));
    return;
  }
  if (!areWarningsAllowed && !(await areWarningsSeen())) return;
  if (!mayStartProjectTask()) return; // the check has taken its time
  const isChanges = exportDraft().mode === 'changes' && !fullPackageReason(opt);
  if (isChanges) opt.since = baselineNow();
  const about = {
    key: baselineKey(),
    profile: currentProfile()?.name || '',
    settings: packageSettings(opt),
    setup: {...exportSetupNow(), doc: active.id},
  };
  const out = await runBuild(opt);
  if (out && (await offerFile(out.filename, out.blob))) await confirmPackage(about, out.stamps);
}
/** @returns {Promise<?object>} null when it has been stopped or has failed */
async function runBuild(opt) {
  checkTask?.stop(); // it reads the map that is open, and the export opens others
  const canStop = !!opt.hires || isInObjectsFile({engine: opt.engine, target: exportTargetOf(opt)});
  const task = startTask({
    name: 'Экспорт',
    locks: 'project',
    canStop,
    onStop: () => $('exStop').click(),
  });
  const setLocked = (isLocked) => LOCKED_FIELDS.forEach((id) => ($(id).disabled = isLocked));
  setLocked(true);
  exportCancel = false;
  $('exStop').hidden = !canStop;
  try {
    const out = await buildExport(opt, (text) => {
      // the fine relief looks after this itself; elsewhere a new stage is a good place to stop
      if (exportCancel && !opt.hires) throw new Error('Экспорт остановлен');
      $('exProgress').textContent = text;
      task.show(text);
    });
    $('exProgress').textContent = `Готово: ${out.names.length} файлов, ${fmtMB(out.blob.size)}.`;
    return out;
  } catch (error) {
    $('exProgress').textContent = exportCancel
      ? 'Сборка остановлена.'
      : `Ошибка экспорта: ${error?.message || error}`;
    return null;
  } finally {
    setLocked(false);
    $('exStop').hidden = true;
    task.end();
  }
}
$('exGo').onclick = () => buildPackage();

/** Only this answer makes the package the one that the next changes are counted from. */
async function confirmPackage({key, ...about}, files) {
  const at = Date.now();
  const isThere = await askBox(
    'Файл на месте?',
    'Проверьте, что архив сохранился целиком.',
    'Да, файл на месте',
    'От подтверждённого пакета считаются «Только изменения». Без ответа останется прошлый пакет.',
  );
  if (!isThere) return;
  const isKept = writeBaselinesOfExport({...readBaselinesOfExport(), [key]: {at, ...about, files}});
  if (!isKept) toast('Браузер не сохранил запись о пакете: следующий пакет будет полным.');
  if (!$('exportModal').hidden) exportDraftChanged();
}

/* ---------- the strictness in «Параметры проекта» ---------- */

function syncStrictness() {
  $('checkStrictness').value = strictnessNow();
  setText($('checkStrictnessHint'), STRICTNESS[strictnessNow()].hint);
}
for (const [id, {name}] of Object.entries(STRICTNESS))
  $('checkStrictness').add(new Option(name, id));
$('checkStrictness').onchange = () => {
  changeExportSettings({strictness: $('checkStrictness').value});
  syncStrictness();
  syncCheckViews();
};
