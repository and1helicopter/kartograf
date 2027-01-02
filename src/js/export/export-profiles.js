/* ================= Export dialog: profiles, «Только изменения» and the repeated export ================= */
const MAX_PROFILE_NAME = 60;

const currentProfile = () =>
  exportProfiles().find(({id}) => id === exportDraft().profileId) || null;
/** What a profile or a confirmed package remembers. The style is not in it: the game gets the current one. @returns {ExportSetup} */
function exportSetupNow() {
  const {territory, packages, rules, mode} = exportDraft();
  return {
    ...{target: exportTargetShown, composition: compositionNow(), packages, mode},
    ...{territory: structuredClone(territory), rules: {...rules}},
  };
}
/** @param {ExportSetup} setup @returns {boolean} false when a running job does not let the target be changed */
function applyExportSetup(setup) {
  if (setup.target !== currentExportTarget()) setExportTarget(setup.target);
  if (setup.target !== currentExportTarget()) return false;
  const {territory, packages, rules, mode} = setup;
  const own = {territory: structuredClone(territory), rules: {...rules}, decisions: {}};
  Object.assign(exportDraft(), {...own, packages, mode});
  putComposition(setup.composition);
  syncExportTargetControls(setup.target);
  const {lost} = territoryState();
  if (lost.length) {
    dropLostTerritory(); // told about and cleared; the world does not silently take its place
    toast(`${tr('Этих мест в проекте больше нет')}: ${lost.join(', ')}`);
  }
  return true;
}

/* ---------- profiles ---------- */

function chooseProfile(id) {
  exportDraft().profileId = id;
  const profile = currentProfile();
  if (profile) applyExportSetup(profile);
  exportDraftChanged();
  if (profile) runWorldCheck();
}
const askProfileName = (value, goText) =>
  askName({title: 'Имя профиля', value, goText, maxLength: MAX_PROFILE_NAME});
async function saveProfileAs() {
  if (exportProfiles().length >= MOST_PROFILES) {
    showBlock(null, {reason: `Профилей может быть не больше ${MOST_PROFILES}`});
    return;
  }
  const suggested = `${EXPORT_TARGETS[exportTargetShown].name} ${exportProfiles().length + 1}`;
  const {world} = docs;
  const name = await askProfileName(suggested, 'Сохранить');
  if (!name || docs.world !== world) return;
  const profile = {id: newStructureId(), name, ...exportSetupNow()};
  if (!changeExportSettings({profiles: [...exportProfiles(), profile]})) return;
  exportDraft().profileId = profile.id;
  exportDraftChanged();
}
function changeProfile(profile, changes) {
  const change = (one) => (one.id === profile.id ? {...one, ...changes} : one);
  if (changeExportSettings({profiles: exportProfiles().map(change)})) exportDraftChanged();
}
async function renameProfile(profile) {
  const name = await askProfileName(profile.name, 'Переименовать');
  if (name && exportProfiles().some(({id}) => id === profile.id)) changeProfile(profile, {name});
}
async function deleteProfile(profile) {
  const text = `«${profile.name}» — ${tr('сохранённые архивы останутся, запись о последнем пакете этого профиля будет забыта')}.`; // prettier-ignore
  if (!(await askBox('Удалить профиль?', text, 'Удалить'))) return;
  const rest = exportProfiles().filter(({id}) => id !== profile.id);
  if (!changeExportSettings({profiles: rest})) return;
  forgetBaseline(profile.id);
  if (exportDraft().profileId === profile.id) exportDraft().profileId = '';
  exportDraftChanged();
}
const isLikeProfile = (setup) => {
  const now = exportSetupNow();
  return Object.keys(now).every((key) => isSameSetting(now[key], setup[key]));
};
/** Whatever the order of the fields. */
function isSameSetting(one, other) {
  if (!isPlainRecord(one) || !isPlainRecord(other))
    return JSON.stringify(one) === JSON.stringify(other);
  const keys = new Set([...Object.keys(one), ...Object.keys(other)]);
  return [...keys].every((key) => isSameSetting(one[key], other[key]));
}

function profileRow() {
  const profile = currentProfile();
  const select = document.createElement('select');
  select.add(areaOption('', 'Без профиля'));
  for (const {id, name} of exportProfiles()) select.add(areaOption(id, name, true));
  select.value = profile?.id || '';
  select.onchange = () => chooseProfile(select.value);
  const isChanged = profile && !isLikeProfile(profile);
  const same = isChanged ? '' : 'В окне те же значения, что в профиле';
  return [
    labelledField('exProfile', 'Профиль экспорта', select),
    buttonRow(
      cardButton('exProfileSave', 'Сохранить как…', saveProfileAs),
      profile &&
        cardButton('exProfileUpdate', 'Обновить', () => changeProfile(profile, exportSetupNow()), {
          ...{blocked: same, title: 'Записать в профиль то, что сейчас в окне'},
        }),
      profile &&
        cardButton('exProfileAgain', 'Вернуть из профиля', () => chooseProfile(profile.id), {
          blocked: same,
        }),
      profile && cardButton('exProfileName', 'Переименовать…', () => renameProfile(profile)),
      profile && cardButton('exProfileDelete', 'Удалить…', () => deleteProfile(profile)),
    ),
  ];
}

/* ---------- full or changes ---------- */

const dateOfBaseline = ({at}) =>
  new Date(at).toLocaleString(lang(), {dateStyle: 'medium', timeStyle: 'short'});
function profileParts() {
  const draft = exportDraft();
  const baseline = baselineNow();
  const parts = [
    ...profileRow(),
    choiceRow('exMode', 'Что собрать', Object.entries(EXPORT_MODES), draft.mode, (mode) => {
      draft.mode = mode;
      exportDraftChanged();
    }),
  ];
  if (draft.mode === 'changes')
    parts.push(
      hintLine(
        fullPackageReason(exportOptionsNow()) ||
          'В архив войдут только изменённые файлы, а также world.json и README. Их кладут поверх прошлого пакета.',
      ),
    );
  if (baseline) {
    const about = makeElement('p', 'hint', `${tr('Последний подтверждённый пакет')}: ${dateOfBaseline(baseline)}. `); // prettier-ignore
    if (baseline.profile)
      about.append(`${tr('Профиль')}: `, userText('span', '', baseline.profile));
    parts.push(about);
  }
  parts.push(
    buttonRow(
      cardButton('exRepeat', 'Повторить экспорт', repeatExport, {
        blocked: repeatBlock(),
        title: 'Настройки последнего подтверждённого пакета и нынешний стиль 3D',
      }),
      baseline &&
        cardButton('exForget', 'Забыть прошлый пакет', () => {
          forgetBaseline();
          exportDraftChanged();
        }),
    ),
  );
  return parts;
}
/** In the summary. */
function packageModeFact(opt) {
  if (exportDraft().mode === 'full') return 'Полный';
  if (!baselineNow()) return 'Первый пакет будет полным';
  return fullPackageReason(opt) ? 'Полный: настройки изменились' : 'Только изменения';
}
function syncGoButton() {
  const isChanges = exportDraft().mode === 'changes' && !fullPackageReason(exportOptionsNow());
  const isFirst = exportDraft().mode === 'changes' && !baselineNow();
  const text = isFirst ? 'Собрать полный .zip' : 'Собрать .zip';
  setText($('exGo'), isChanges ? 'Собрать изменения .zip' : text);
}

/* ---------- once more ---------- */

function repeatBlock() {
  const last = lastBaseline();
  if (!last) return 'Подтверждённого пакета ещё нет';
  if (!readExportSetup(last.baseline.setup)) return 'Настройки прошлого пакета не прочитались';
  const {doc} = last.baseline.setup;
  return doc === active.id ? '' : 'Прошлый пакет собран из другой карты: откройте её';
}
/** The last confirmed settings with the style of now; whatever is critical stops it as usual. */
async function repeatExport() {
  const {key, baseline} = lastBaseline();
  const profileId = key.slice(key.indexOf('/') + 1);
  exportDraft().profileId = exportProfiles().some(({id}) => id === profileId) ? profileId : '';
  const isApplied = applyExportSetup(readExportSetup(baseline.setup));
  exportDraftChanged();
  if (!isApplied || territoryState().block) return;
  await runWorldCheck();
  await buildPackage();
}
