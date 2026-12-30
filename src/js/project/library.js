/* ================= Recent projects: links to the places of saved projects ================= */
const MAX_RECENT = 20;

async function isSamePlace(one, other) {
  if (one.id || other.id) return one.id === other.id;
  return !!other.handle && !!(await one.handle?.isSameEntry?.(other.handle));
}
async function findRecent(links, place) {
  for (const link of links) if (await isSamePlace(link.place, place)) return link;
  return null;
}

/** The key that copies know this place by; a file that is in no link gets a new one. */
async function keyOfPlace(place) {
  try {
    const known = await findRecent(await listStored('recent'), place);
    return known?.place.key || newStorageId();
  } catch {
    return newStorageId(); // without storage there are no copies to recognise
  }
}

/**
 * A download leaves no link: the page cannot open it again. A link that cannot be stored is not worth a message.
 * @param {SavePlace} place
 * @param {object} about see `aboutProject`
 * @param {?object} [broken] a link whose file the person has just looked for: it goes only for the same project
 */
async function rememberRecent(place, about, broken = null) {
  if (place.kind === 'download') return;
  try {
    const links = await listStored('recent');
    const known = await findRecent(links, place);
    const isFound = broken?.docId === about.docId && broken.id !== known?.id;
    const id = known?.id || (isFound ? broken.id : newStorageId());
    const gone = links.filter((link) => isFound && link.id === broken.id && link.id !== id);
    const old = links.filter((link) => link.id !== id && !gone.includes(link)).sort(newestFirst);
    await inProjectsDb(['recent'], 'readwrite', ({recent}) => {
      for (const link of [...gone, ...old.slice(MAX_RECENT - 1)]) recent.delete(link.id);
      return recent.put({...about, id, place, at: Date.now()}, id);
    });
  } catch {
    // the project itself is saved; only the list of links does not know of it
  }
}

/** Opens an entry of the library, which becomes the place of the project. @returns {Promise<boolean>} */
async function openFromLibrary(id) {
  const [entry, text] = [await readStored('library', id), await readStored('data', id)];
  if (!entry || typeof text !== 'string')
    throw new DOMException('The entry is gone', 'NotFoundError');
  const project = parseProject(JSON.parse(text));
  if (!(await replaceOk())) return false;
  closeModals();
  const problem = openProject(project);
  $('banner').hidden = true;
  const place = {kind: 'library', name: entry.name, id, key: id, stamp: entry.stamp};
  projectIsOpen(place, entry.at);
  if (isNewerHistory(project.history))
    protectOriginal({place, name: entry.name, stamp: entry.stamp});
  toast(problem || 'Проект открыт');
  return true;
}

/**
 * Puts an entry in only while the stored one is still what the project has read or written last. The comparison and
 * the write are one transaction, so another tab cannot come in between.
 * @param {?string} expected stamp of the entry that is replaced; null for a new one
 * @returns {Promise<{isPut: boolean, stamp: string}>} the stamp that was found
 */
async function putInLibrary(entry, text, expected) {
  let found = null;
  let isPut = false;
  await inProjectsDb(['library', 'data'], 'readwrite', ({library, data}) => {
    const request = library.get(entry.id);
    request.onsuccess = () => {
      found = request.result;
      if ((found?.stamp ?? null) !== expected) return;
      data.put(text, entry.id);
      library.put(entry, entry.id);
      isPut = true;
    };
  });
  return {isPut, stamp: found?.stamp ?? null};
}
