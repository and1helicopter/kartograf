/* ================= Export: parts of the archive README that tell of bridges, clearings, parts of the world and changes ================= */
/*I18N-SKIP-BEGIN*/
const GLB_PART_TEXTS = {
  ru: {
    placed: '`placed` — размещённые объекты со срезами и проёмами, одним мешем',
    road_bridges: '`road_bridges` — мосты дорог',
    passages: '`passage` — пещеры и тоннели дорог',
    intro: 'Отдельные узлы в модели:',
    importer:
      'Импортёр Unity эту модель не читает: объекты и мосты дорог из неё в сцену переносят вручную.',
  },
  en: {
    placed: '`placed` — placed objects with their cuts and openings, as one mesh',
    road_bridges: '`road_bridges` — bridges of roads',
    passages: '`passage` — caves and tunnels of roads',
    intro: 'Nodes of their own in the model:',
    importer:
      'The Unity importer does not read this model: objects and road bridges are brought from it into the scene by hand.',
  },
};
/** @param {string[]} parts of `glbPartNames` @param {'ru'|'en'} language */
function glbPartsText(parts, language) {
  if (!parts.length) return '';
  const texts = GLB_PART_TEXTS[language];
  return ` ${texts.intro} ${parts.map((part) => texts[part]).join('; ')}. ${texts.importer}`;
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
