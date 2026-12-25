/* ================= Export targets ================= */
// A target says which program reads the export: it picks the presets of the export dialog and the import
// numbers and steps that go into world.json and the archive README. `unity` is the default and keeps the
// export exactly as it was before targets existed.
const EXPORT_TARGET_DEFAULT = 'unity';
// the 16-bit range of an Unreal landscape covers this many metres at Z scale 100
const UNREAL_Z_RANGE_M = 512;
const CM_PER_M = 100;

// hiRes: 'auto' = today's rule of the dialog, 'optional' = off until ticked, 'disabled' = not offered
// worldRes / regionRes: heightmap resolution for a world, and for a region of grid 2048+, 1024+, smaller
const EXPORT_TARGETS = {
  unity: {
    id: 'unity',
    name: 'Unity',
    hint: 'Террейн, тайлы для стриминга, стиль и импортёр для Unity.',
    worldRes: 1025,
    regionRes: [2049, 1025, 513],
    hiRes: 'auto',
    importer: true,
  },
  godot: {
    id: 'godot',
    name: 'Godot (Terrain3D)',
    hint: 'Карта высот 16 бит (.r16) для Terrain3D: диапазон высот и размер записаны в world.json и README.',
    worldRes: 1024,
    regionRes: [2048, 1024, 512],
    hiRes: 'disabled',
    importer: false,
  },
  unreal: {
    id: 'unreal',
    name: 'Unreal (Landscape)',
    hint: 'Карта высот для Landscape допустимого размера; масштабы и положение посчитаны в world.json и README.',
    worldRes: 1009,
    regionRes: [2017, 1009, 505],
    hiRes: 'disabled',
    importer: false,
  },
  generic: {
    id: 'generic',
    name: 'Универсальный набор',
    hint: 'Нейтральный набор для любого движка или своей программы: карта высот, маски, world.json.',
    worldRes: 1025,
    regionRes: [2049, 1025, 513],
    hiRes: 'optional',
    importer: false,
  },
};

/** A stored or typed value to a known target id; anything else is the default target. */
function normalizeExportTarget(value) {
  const known = typeof value === 'string' && Object.hasOwn(EXPORT_TARGETS, value);
  return known ? value : EXPORT_TARGET_DEFAULT;
}

/**
 * Heightmap resolution of a target.
 * @param {string} id target id
 * @param {{isRegion: boolean, gridN: number}} where the open document
 */
function exportTargetResolution(id, {isRegion, gridN}) {
  const target = EXPORT_TARGETS[normalizeExportTarget(id)];
  if (!isRegion) return target.worldRes;
  const [large, medium, small] = target.regionRes;
  if (gridN >= 2048) return large;
  return gridN >= 1024 ? medium : small;
}

/** The dialog preset of a target: resolution, hi-res tile rule and whether the Unity importer is offered. */
function exportTargetPreset(id, where) {
  const target = EXPORT_TARGETS[normalizeExportTarget(id)];
  return {
    id: target.id,
    resolution: exportTargetResolution(target.id, where),
    hiRes: target.hiRes,
    importer: target.importer,
  };
}

/** The options an export really runs with: a target switches off what it cannot use. */
function exportOptionsForTarget(opt, id) {
  const target = EXPORT_TARGETS[normalizeExportTarget(id)];
  return Object.assign({}, opt, {
    target: target.id,
    importer: Boolean(opt.importer) && target.importer,
    hires: Boolean(opt.hires) && target.hiRes !== 'disabled',
  });
}

const roundExport = (value) => +value.toFixed(6);

/**
 * Import numbers of a target for world.json (`targets.<id>`), or null when the target needs none.
 * @param {string} id target id
 * @param {{resolution: number, sizeM: number, lo: number, hi: number, heightmapFile: string}} ctx
 *   the exported heightmap: its size in points, the world width in metres, lowest and highest height in metres
 */
function targetWorldBlock(id, ctx) {
  const {resolution, sizeM, lo, hi, heightmapFile} = ctx;
  const metresPerPoint = sizeM / (resolution - 1);
  if (id === 'godot') {
    return {
      schema: 1,
      heightmap_file: heightmapFile,
      resolution,
      format: 'r16 little-endian, value 0..65535',
      r16_height_range_m: [lo, hi],
      r16_size: [resolution, resolution],
      import_scale: 1,
      import_offset_m: 0,
      vertex_spacing_m: roundExport(metresPerPoint),
    };
  }
  if (id === 'unreal') {
    return {
      schema: 1,
      heightmap_file: heightmapFile,
      resolution,
      scale_xy_cm: roundExport(CM_PER_M * metresPerPoint),
      scale_z: roundExport((CM_PER_M * (hi - lo)) / UNREAL_Z_RANGE_M),
      location_z_cm: roundExport((CM_PER_M * (lo + hi)) / 2),
    };
  }
  return null;
}

/*I18N-SKIP-BEGIN*/
const TARGET_GUIDE_TEXT = {
  ru: {
    godot: (c, b) => `## Godot (Terrain3D)

1. Поставьте аддон Terrain3D и добавьте узел Terrain3D в сцену.
2. В инструменте импорта Terrain3D выберите \`engine/${c.heightmapFile}\`. В файле R16 нет ни диапазона высот, ни размера, поэтому укажите их: высоты от ${c.lo} до ${c.hi} м, размер ${c.resolution}×${c.resolution}. Масштаб импорта — 1, смещение — 0.
3. Расстояние между вершинами (vertex spacing): ${b.vertex_spacing_m} м. По умолчанию Terrain3D считает 1 пиксель = 1 м.
4. Маски (\`biome_splat_*.png\`, \`rivers_mask.png\` и другие) — карты для ваших материалов; объекты, реки и дороги в метрах — в \`engine/world.json\` (от северо-западного угла).

Числа взяты из документации Terrain3D; импорт в Godot здесь не запускался.
`,
    unreal: (c, b) => `## Unreal Engine (Landscape)

1. Режим Landscape → Import from File → Heightmap File: \`engine/${c.heightmapFile}\` (16-бит RAW, little-endian). Размер ${c.resolution}×${c.resolution} допустим для Landscape.
2. Scale: X = Y = ${b.scale_xy_cm}, Z = ${b.scale_z}.
3. Положение актора по Z: ${b.location_z_cm} см — так высоты совпадут с картой (${c.lo}…${c.hi} м).
4. Маски (\`biome_splat_*.png\`, \`rivers_mask.png\` и другие) — карты для ваших материалов; объекты, реки и дороги в метрах — в \`engine/world.json\` (от северо-западного угла).

Числа посчитаны по документации Unreal Engine (16 бит = 512 м при Z scale 100); импорт в Unreal здесь не запускался.
`,
    generic: (c) => `## Другая программа или движок

Нейтральный набор в \`engine/\`: карта высот \`${c.heightmapFile}\` (0 = ${c.lo} м, 65535 = ${c.hi} м) и \`heightmap_${c.resolution}_16bit.png\`, маски, \`world.json\` со всеми числами в метрах. Формат описан в docs/FORMAT.md репозитория Картографа. Импортёра для движка в архиве нет.
`,
  },
  en: {
    godot: (c, b) => `## Godot (Terrain3D)

1. Install the Terrain3D add-on and add a Terrain3D node to the scene.
2. In the Terrain3D import tool pick \`engine/${c.heightmapFile}\`. An R16 file carries neither its height range nor its size, so enter them: heights from ${c.lo} to ${c.hi} m, size ${c.resolution}×${c.resolution}. Import scale 1, offset 0.
3. Vertex spacing: ${b.vertex_spacing_m} m. By default Terrain3D takes 1 pixel = 1 m.
4. The masks (\`biome_splat_*.png\`, \`rivers_mask.png\` and others) are maps for your materials; objects, rivers and roads in metres are in \`engine/world.json\` (from the north-west corner).

The numbers follow the Terrain3D documentation; an import into Godot was not run here.
`,
    unreal: (c, b) => `## Unreal Engine (Landscape)

1. Landscape mode → Import from File → Heightmap File: \`engine/${c.heightmapFile}\` (16-bit RAW, little-endian). ${c.resolution}×${c.resolution} is a valid Landscape size.
2. Scale: X = Y = ${b.scale_xy_cm}, Z = ${b.scale_z}.
3. Landscape actor Z location: ${b.location_z_cm} cm, so the heights match the map (${c.lo}…${c.hi} m).
4. The masks (\`biome_splat_*.png\`, \`rivers_mask.png\` and others) are maps for your materials; objects, rivers and roads in metres are in \`engine/world.json\` (from the north-west corner).

The numbers are computed from the Unreal Engine documentation (16 bits = 512 m at Z scale 100); an import into Unreal was not run here.
`,
    generic: (c) => `## Another program or engine

A neutral set in \`engine/\`: the heightmap \`${c.heightmapFile}\` (0 = ${c.lo} m, 65535 = ${c.hi} m) and \`heightmap_${c.resolution}_16bit.png\`, the masks, and \`world.json\` with every number in metres. The format is described in docs/FORMAT.md of the Kartograf repository. The archive has no engine importer.
`,
  },
};

const REGIONS_NOTE = {
  ru: {
    unity: 'Импортёру Unity укажите папку региона кнопкой «Папка…» (архив нужно распаковать).',
    other:
      'Каждый регион — полный экспорт с той же целью; как его использовать, написано в его README.',
  },
  en: {
    unity:
      "Point the Unity importer at a region's folder with «Папка…» (unpack the archive first).",
    other: 'Each region is a complete export for the same target; its README says how to use it.',
  },
};
/*I18N-SKIP-END*/

/**
 * The README section that tells how to use the export in a target ('' for Unity: its text is the main README).
 * @param {string} id target id
 * @param {{resolution: number, sizeM: number, lo: number, hi: number, heightmapFile: string}} ctx see targetWorldBlock
 * @param {string} language 'ru' or 'en'
 */
function targetGuide(id, ctx, language) {
  const write = TARGET_GUIDE_TEXT[language === 'en' ? 'en' : 'ru'][id];
  return write ? write(ctx, targetWorldBlock(id, ctx)) : '';
}

/** The README sentence about the regions/ folder: the Unity importer instruction only for the Unity target. */
function regionsNote(id, language) {
  const notes = REGIONS_NOTE[language === 'en' ? 'en' : 'ru'];
  return id === 'unity' ? notes.unity : notes.other;
}
