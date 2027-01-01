/* ================= Groups of guidelines: a name, a lock and a place in the list for several of them ================= */
// A group belongs to one document, next to its guidelines. A guideline names its group by the id; one that is not there
// means no group, so a branch that has dissolved a group can be merged with one that has filled it. The flags of a
// group are added to those of its members and never written into them: without the group each one is as it was.

/**
 * @typedef {object} GuideGroup
 * @property {string} id
 * @property {string} name
 * @property {boolean} [isLocked] holds for the group and for every member
 */

const MAX_GUIDE_GROUPS = 100;

/** @returns {?GuideGroup} */
function readGuideGroup(raw) {
  const {id, name, isLocked} = asObject(raw);
  if (!isStructureId(id) || !isStructureWord(name)) return null;
  return {id, name, ...(isLocked === true && {isLocked: true})};
}

const guideGroupById = (id) => active.guideGroups.find((group) => group.id === id) || null;
/** @param {Guideline} guide @returns {?GuideGroup} */
const groupOfGuide = ({group}) => (group ? guideGroupById(group) : null);
const guidesInGroup = ({id}) => active.guides.filter(({group}) => group === id);

/** A flag of its own or of the group. */
const isGuideLocked = (guide) => !!(guide.isLocked || groupOfGuide(guide)?.isLocked);
/** @param {{hiddenGuides: Set<string>, hiddenGuideGroups: Set<string>}} sight of a view */
const isGuideUnseen = ({id, group}, {hiddenGuides, hiddenGuideGroups}) =>
  hiddenGuides.has(id) || (hiddenGuideGroups.has(group) && !!guideGroupById(group));
