/* ================= Groups of guidelines: making, filling, naming, locking, hiding, taking apart ================= */
// Every change of a group or of its members is one step of undo. Hiding is a way of looking: it belongs to the view.

/** @returns {?Block} why a group and what is in it cannot be changed */
const guideGroupBlock = ({id, isLocked}) =>
  isLocked
    ? {
        reason: 'Группа построений заблокирована',
        fixLabel: 'Снять блокировку с группы',
        fix: () => lockGuideGroup(id, false),
      }
    : null;
/** The group as it is now, when it can be changed: an open menu may name one that is gone. @returns {?GuideGroup} */
function groupToChange(id) {
  if (!mayEdit()) return null;
  const group = guideGroupById(id);
  if (!group) toast('Группы уже нет, поэтому ничего не изменено');
  const block = group && guideGroupBlock(group);
  if (block) showBlock(null, block);
  return block ? null : group;
}
/** @param {(group: GuideGroup) => GuideGroup} change for the one group with the id */
const withGroup = (id, change) =>
  active.guideGroups.map((group) => (group.id === id ? change(group) : group));

/** A flag or a field stands on a record only while it has a value. @returns {object} a copy */
function withField(record, field, value) {
  const next = {...record, [field]: value};
  if (!value) delete next[field];
  return next;
}

function freeGroupName() {
  const names = new Set(active.guideGroups.map(({name}) => name));
  let number = active.guideGroups.length + 1;
  while (names.has(`${tr('Группа')} ${number}`)) number++;
  return `${tr('Группа')} ${number}`;
}
/** Asks for a name; the map may have changed meanwhile. @returns {Promise<string>} empty: nothing to do */
async function askGroupName({title, value, goText}) {
  const doc = active;
  const name = await askName({title, value, goText, maxLength: MAX_STRUCTURE_NAME});
  return name && active === doc ? name : '';
}

/** @param {string} [guideId] the first member */
async function askNewGuideGroup(guideId = '') {
  if (!mayEdit() || (guideId && !mayChangeGuide(guideById(guideId)))) return;
  if (active.guideGroups.length >= MAX_GUIDE_GROUPS) {
    toast(`Групп построений уже ${MAX_GUIDE_GROUPS}, больше нельзя`);
    return;
  }
  const name = await askGroupName({
    ...{title: 'Новая группа построений', value: freeGroupName(), goText: 'Создать'},
  });
  if (!name || !mayEdit()) return;
  const guide = guideId ? guideById(guideId) : null;
  if (guideId && (!guide || !mayChangeGuide(guide))) return;
  const group = {id: newStructureId(), name};
  stepOfGuides(() => {
    active.guideGroups = [...active.guideGroups, group];
    if (guide)
      active.guides = active.guides.map((one) =>
        one.id === guide.id ? withField(one, 'group', group.id) : one,
      );
  });
  if (!guide) focusGuideRow({group: group.id}, '.guidemenu');
}
async function askGuideGroupName(id) {
  const group = groupToChange(id);
  if (!group) return;
  const name = await askGroupName({
    ...{title: 'Название группы', value: group.name, goText: 'Переименовать'},
  });
  const now = name && groupToChange(id);
  if (now && name !== now.name)
    stepOfGuides(() => (active.guideGroups = withGroup(id, (one) => ({...one, name}))));
  focusGuideRow({group: id}, '.guidemenu');
}

function lockGuideGroup(id, isLocked) {
  if (!guideGroupById(id) || !mayEdit()) return;
  hideBlock();
  stepOfGuides(
    () => (active.guideGroups = withGroup(id, (one) => withField(one, 'isLocked', isLocked))),
  );
}

/** Puts a guideline into a group, or takes it out of every one. @param {string} groupId empty: none */
function putGuideInGroup(id, groupId) {
  const guide = guideById(id);
  if (!guide || (groupOfGuide(guide)?.id || '') === groupId || !mayChangeGuide(guide)) return;
  if (groupId && !groupToChange(groupId)) return;
  changeGuides((guides) =>
    guides.map((one) => (one.id === id ? withField(one, 'group', groupId) : one)),
  );
}

/** Takes the group away. Its guidelines stay where they are, each with its own lock and its own eye. */
function dissolveGuideGroup(id) {
  const group = groupToChange(id);
  if (!group) return;
  const at = guideRowIndex({group: id});
  const count = guidesInGroup(group).length;
  stepOfGuides(() => {
    active.guideGroups = active.guideGroups.filter((one) => one.id !== id);
    active.guides = active.guides.map((one) =>
      one.group === id ? withField(one, 'group', '') : one,
    );
  });
  toast(`Группа распущена. Построения остались: ${count}`);
  focusGuideRowAt(at);
}

/* ---------- looking: no step of undo ---------- */

const isGuideGroupHidden = (id, viewId = layerView()) =>
  layerSights[viewId].hiddenGuideGroups.has(id);
function showGuideGroup(id, isShown) {
  for (const viewId of viewsMeant(layerView()))
    layerSights[viewId].hiddenGuideGroups[isShown ? 'delete' : 'add'](id);
  sessionLayersChanged();
  guidesChanged();
}

/* ---------- menus ---------- */

const guideGroupMenuButton = (id) =>
  $('guideList').querySelector(`[data-guide-group="${CSS.escape(id)}"] .guidemenu`);

/** @returns {(MenuItem|string)[]} */
function guideGroupItems(id) {
  const group = guideGroupById(id);
  const blocked = editBlock()?.reason || guideGroupBlock(group)?.reason;
  return [
    {
      ...{label: 'Переименовать группу…', blocked},
      run: () => askGuideGroupName(id),
    },
    {
      label: 'Добавить или убрать построения…',
      blocked: blocked || (active.guides.length ? '' : 'Построений ещё нет'),
      run: () => openMembersMenu(id),
    },
    '',
    {
      ...{label: 'Распустить группу', note: 'Построения останутся на карте', blocked},
      run: () => dissolveGuideGroup(id),
    },
  ];
}

/** The menu stays open from one guideline to the next one. @param {number} [at] the item to come back to */
function openMembersMenu(id, at = 0) {
  const button = guideGroupMenuButton(id);
  if (!button || !groupToChange(id)) return;
  const items = active.guides.map((guide, k) => {
    const isMember = groupOfGuide(guide)?.id === id;
    return {
      ...{label: guide.name, isUserText: true, isChecked: isMember, isToggle: true},
      blocked: guideBlock(guide)?.reason,
      run() {
        putGuideInGroup(guide.id, isMember ? '' : id);
        openMembersMenu(id, k);
      },
    };
  });
  openMenu(button, items, {label: 'Построения группы'});
  $('menuPopover').querySelectorAll('.menuitem')[at]?.focus();
}
