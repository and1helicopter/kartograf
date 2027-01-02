/* ================= Export: parts of the archive README that tell of bridges, clearings, parts of the world and changes ================= */
/*I18N-SKIP-BEGIN*/
const GLB_PART_TEXTS = {
  ru: {
    placed: '`placed` — размещённые объекты со срезами и проёмами, одним мешем',
    road_bridges: '`road_bridges` — мосты дорог',
    passages: '`passage` — пещеры и тоннели дорог',
    intro: 'Отдельные узлы в модели:',
    objectsFile:
      'Это обзор: импортёр Unity берёт объекты и мосты дорог не отсюда, а из `objects.glb`.',
  },
  en: {
    placed: '`placed` — placed objects with their cuts and openings, as one mesh',
    road_bridges: '`road_bridges` — bridges of roads',
    passages: '`passage` — caves and tunnels of roads',
    intro: 'Nodes of their own in the model:',
    objectsFile:
      'This is an overview: the Unity importer takes objects and road bridges from `objects.glb` and not from here.',
  },
};
/** @param {string[]} parts of `glbPartNames` @param {boolean} hasObjectsFile @param {'ru'|'en'} language */
function glbPartsText(parts, hasObjectsFile, language) {
  if (!parts.length) return '';
  const texts = GLB_PART_TEXTS[language];
  const nodes = `${texts.intro} ${parts.map((part) => texts[part]).join('; ')}.`;
  return ` ${[nodes, hasObjectsFile && texts.objectsFile].filter(Boolean).join(' ')}`;
}

/** The line about `objects.glb`. @param {{bytes: ?Uint8Array, placed: number, bridges: number}} [made] of `objectsForUnity` */
function objectsFileText(made, language) {
  if (!made?.bytes) return '';
  return {
    ru: `
  - \`objects.glb\` — размещённые объекты (${made.placed}) со срезами и проёмами и мосты дорог (${made.bridges}), каждый отдельным узлом, на высотах из этого архива. Импортёр Unity ставит их в сцену сам, с коллизией. Нужен импортёр из этого архива или новее: прежний файл не заметит.${made.filled ? ` Среди объектов — камни и серии из рощ: ${made.filled}.` : ''}${made.filledLost ? ` **Не поместились в файл камни и серии из рощ: ${made.filledLost}.** Экспортируйте мир по частям.` : ''}`,
    en: `
  - \`objects.glb\` — placed objects (${made.placed}) with their cuts and openings and road bridges (${made.bridges}), each as a node of its own, on the heights of this archive. The Unity importer puts them into the scene by itself, with collision. It has to be the importer of this archive or a newer one: an older one does not notice the file.${made.filled ? ` Stones and series from groves are among the objects: ${made.filled}.` : ''}${made.filledLost ? ` **Stones and series from groves that the file had no room for: ${made.filledLost}.** Export the world in parts.` : ''}`,
  }[language];
}

/** The lines about the plants of groves and the look of roads. @param {?{exact: number, density: number, count: number, byHand: number, removed: number}} [facts] of `growPackedPlants` */
function unityDetailsText(facts, language) {
  if (!facts) return '';
  const {exact, density, count, byHand, removed} = facts;
  const texts = {
    ru: [
      'Дороги в `world.json` несут покрытие, полосы, разметку, обочины и способы проезда. Импортёр Unity кладёт полотно по рельефу; полотно мостов — в `objects.glb`.',
      count &&
        `\`plants.bin\` — растения рощ на своих местах, ${count}; из них посажено вручную ${byHand}. Рощ, где каждое растение стоит как на карте: ${exact}.`,
      density &&
        `**Рощ только с густотой: ${density}.** Они не вошли в предел ${MOST_GROWN_PLANTS} растений на пакет: правила и убранные вручную деревья (${removed}) там не действуют, посаженные вручную на месте. Уменьшите густоту или экспортируйте мир по частям.`,
    ],
    en: [
      'Roads in `world.json` carry their surface, lanes, markings, shoulders and travel modes. The Unity importer lays them on the terrain; the decks of bridges are in `objects.glb`.',
      count &&
        `\`plants.bin\` — the plants of groves in their places, ${count}; ${byHand} of them were put by hand. Groves where every plant stands as on the map: ${exact}.`,
      density &&
        `**Groves with their density alone: ${density}.** They were over the limit of ${MOST_GROWN_PLANTS} plants in a package: rules and trees removed by hand (${removed}) have no effect there, those put by hand are in place. Lower the density or export the world in parts.`,
    ],
  };
  const lines = texts[language].filter(Boolean);
  return lines.map((line) => `\n  - ${line}`).join('');
}

const clearingsText = (language) =>
  ({
    ru: `
  - Поляны рощ и места без посадки — отдельные записи \`veg_zones\` сразу после своей рощи, без деревьев и кустов. В \`vegetation_mask.png\` у них свои номера.`,
    en: `
  - Clearings of groves and places without planting are \`veg_zones\` entries of their own right after their grove, without trees or bushes. They have their own numbers in \`vegetation_mask.png\`.`,
  })[language];

const cutOutText = (language) =>
  ({
    ru: ' Это часть мира, выбранная для экспорта. Карта высот и маски покрывают квадрат вокруг неё, а объекты взяты только с выбранной территории. Мелкий рельеф не добавлен.',
    en: ' This is a part of the world chosen for the export. The heightmap and the masks cover the square around it, and objects come from the chosen ground only. No finer relief is added.',
  })[language];

/** README of an archive of several packages. @param {{title: string, dirs: string[], project: string, hasImporter: boolean, date: string}} about */
function packagesReadme({title, dirs, project, hasImporter, date}, language) {
  const list = dirs.map((dir) => `- \`${dir}/\``).join('\n');
  if (language === 'en')
    return `# ${title} — packages from Kartograf, ${date}

Each folder is a complete package with its own README, heights, masks and \`world.json\`:

${list}
${project ? `\n\`${project}\` is the project file: «Open» it in Kartograf to carry on.\n` : ''}${hasImporter ? `\n\`${UNITY_PKG_NAME}\` is the importer. Install it once, unpack the archive and point the importer at the folder of a package with «Папка…».\n` : ''}`;
  return `# ${title} — пакеты из Картографа, ${date}

Каждая папка — полный пакет со своим README, высотами, масками и \`world.json\`:

${list}
${project ? `\n\`${project}\` — файл проекта: «Открыть» в Картографе, чтобы продолжить.\n` : ''}${hasImporter ? `\n\`${UNITY_PKG_NAME}\` — импортёр. Установите его один раз, распакуйте архив и укажите импортёру папку пакета кнопкой «Папка…».\n` : ''}`;
}

/** The part of README that an archive with changes alone begins with. @param {{since: string, gone: string[], target: string}} about */
function changesText({since, gone, target}, language) {
  const names = gone.map((name) => `- \`${name}\``).join('\n');
  if (language === 'en')
    return `> **Changes only.** The archive holds the files that differ from the package of ${since}, and always \`world.json\` and README. Unpack it over the folder of that package and agree to replace files.${target === 'unity' ? ' Point the Unity importer at the folder with «Папка…», not at this archive: a part of the files is not in it.' : ''}
${gone.length ? `\nFiles of the earlier package that are not used any more, delete them from the folder:\n\n${names}\n` : ''}
`;
  return `> **Только изменения.** В архиве лежат файлы, которые отличаются от пакета от ${since}, и всегда \`world.json\` и README. Распакуйте его поверх папки того пакета с заменой файлов.${target === 'unity' ? ' Импортёру Unity укажите папку кнопкой «Папка…», а не этот архив: в нём только часть файлов.' : ''}
${gone.length ? `\nФайлы прежнего пакета, которые больше не нужны, удалите их из папки:\n\n${names}\n` : ''}
`;
}
/*I18N-SKIP-END*/
