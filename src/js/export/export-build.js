/* ================= Export: the archive, from one map, from its regions or from parts of the world ================= */

/** Opens a map for the time of the export: it does not count as a map that the person has been to. */
function openForExport(doc) {
  const wasGoingBack = isGoingBack;
  isGoingBack = true;
  try {
    activate(doc);
  } finally {
    isGoingBack = wasGoingBack;
  }
}

const exportTargetOf = (opt) => normalizeExportTarget(opt.target ?? docs.world.exportTarget);

/** A package in a folder of its own: what belongs to the whole archive stays out of it. */
const optionsOfPart = (opt) => ({
  ...opt,
  ...{td: false, mu: false, project: false, importer: false, hires: false, regionDirs: null},
  ...{res: exportTargetResolution(exportTargetOf(opt), {isRegion: true, gridN: N})},
  target: exportTargetOf(opt),
});

/**
 * Builds packages one after another; the map that was open comes back whatever happens.
 * @param {PackagePart[]} parts
 * @param {(part: PackagePart) => object} optionsFor asked when the part is the open map
 * @param {(text: string) => void} progress
 * @param {boolean} [hasPlants] whether the groves of parts of the world go along plant by plant
 * @returns {Promise<{files: object[], first: object}>}
 */
async function buildParts(parts, optionsFor, progress, hasPlants = false) {
  const back = active;
  const files = [];
  let first = null;
  try {
    for (const [k, part] of parts.entries()) {
      if (part.make && active !== back) openForExport(back); // it is cut out of the open world
      const about = (text) =>
        progress(parts.length > 1 ? `${tr('Пакет')} ${k + 1}/${parts.length}: ${tr(text)}` : text);
      about('Готовлю территорию…');
      await taskPause();
      const {shapes} = part;
      const grown =
        shapes && hasPlants
          ? await growPackedPlants({
              ...{border: makeBorder(shapes), frame: squareAround(shapes), progress: about},
            })
          : null;
      openForExport(part.doc || part.make());
      const done = await exportFiles({...optionsFor(part), grown}, about);
      first ||= done;
      const place = part.dir ? `${part.dir}/` : '';
      for (const file of done.files) files.push({...file, name: place + file.name});
    }
  } finally {
    if (active !== back) openForExport(back);
  }
  return {files, first};
}

/** The files of the open map, with its regions in folders when they go along. */
async function mapFiles(opt, progress) {
  const regions = opt.regions && !isRegion() ? exportedRegions() : [];
  const parts = territoryParts({shapes: [], regions}, {isSeparate: true});
  const dirs = parts.map(({dir}) => dir);
  const main = await exportFiles({...opt, regionDirs: dirs.length ? dirs : null}, progress);
  if (!parts.length) return main;
  const {files} = await buildParts(parts, () => optionsOfPart(opt), progress);
  return {...main, files: [...main.files, ...files]};
}

/** The files of areas, of an outline or of chosen regions. @param {TerritoryState} state */
async function territoryFiles(opt, state, progress) {
  const isSeparate = opt.packages === 'separate';
  const target = exportTargetOf(opt);
  const resolution = isSeparate
    ? exportTargetResolution(target, {isRegion: true, gridN: 1024})
    : opt.res;
  const parts = territoryParts(state, {isSeparate, resolution});
  const optionsFor = () =>
    isSeparate ? optionsOfPart(opt) : {...opt, td: false, hires: false, regionDirs: null};
  const hasPlants = isInObjectsFile({engine: opt.engine, target});
  const {files, first} = await buildParts(parts, optionsFor, progress, hasPlants);
  if (!isSeparate) return {...first, files};
  return {files: [...sharedFiles(opt, parts, target), ...files], base: `${slug(docs.world.name)}_parts`, reg: false}; // prettier-ignore
}
/** What an archive of several packages has beside their folders. */
function sharedFiles(opt, parts, target) {
  const hasImporter = !!opt.importer && EXPORT_TARGETS[target].importer;
  const project = opt.project ? `${slug(docs.world.name)}.kartograf.json` : '';
  const about = {
    ...{title: docs.world.name, dirs: parts.map(({dir}) => dir), project, hasImporter},
    date: new Date().toISOString().slice(0, 10),
  };
  return [
    {name: 'README.md', data: packagesReadme(about, lang())},
    hasImporter && {name: UNITY_PKG_NAME, data: unityPackage(), store: true},
    project && {name: project, data: JSON.stringify(serializeProject())},
  ].filter(Boolean);
}

/**
 * The export archive. `opt.territory` is left out for the open map.
 * @param {object} opt see `exportOptionsNow`
 * @param {(text: string) => void} [progress]
 * @returns {Promise<{blob: Blob, names: string[], filename: string, baseline: ExportBaseline, isFull: boolean}>}
 */
async function buildExport(opt, progress = () => {}) {
  const made = opt.territory
    ? await territoryFiles(opt, opt.territory, progress)
    : await mapFiles(opt, progress);
  progress('Упаковка…');
  const stamps = stampsOfFiles(made.files);
  const files = opt.since ? changedFiles(made.files, stamps, opt.since, exportTargetOf(opt)) : made.files; // prettier-ignore
  return {
    blob: await buildZip(files),
    names: files.map((file) => file.name),
    filename: `${made.base}${made.reg ? '_region' : '_world'}${opt.since ? '_changes' : ''}.zip`,
    stamps,
    isFull: !opt.since,
  };
}
