/* ================= Pictures of heights: a small landscape drawn for the metres above or below the sea ================= */
// The colour of the land comes from the height scale of the map, everything else from the tokens of the theme.

const HEIGHT_PICTURE_SEA = 34; // where the water of a picture of 96 × 54 begins
/** From the deepest band to the highest: up to these metres from the sea, and the outline of the ground. */
const HEIGHT_SCENES = [
  {upTo: -1000, land: 'M0 54V51Q24 46 48 50T96 49V54Z', isDeep: true},
  {upTo: -100, land: 'M0 54V46Q20 40 44 45T96 43V54Z'},
  {upTo: -10, land: 'M0 54V38Q18 40 40 38T96 36V54Z'},
  {upTo: 10, land: 'M0 54V27Q22 26 40 32T72 44L96 50V54Z', isShore: true},
  {upTo: 100, land: 'M0 54V33Q30 30 60 33T96 31V54Z', grass: [14, 36, 62, 80]},
  {upTo: 450, land: 'M0 54V30Q24 24 50 29T96 25V54Z', trees: [18, 30, 74]},
  {upTo: 1000, land: 'M0 54V31Q16 14 34 28Q52 8 70 27Q84 17 96 28V54Z', trees: [34, 70]},
  {upTo: 1700, land: 'M0 54V36L16 32L26 17H70L79 31L96 35V54Z', ledge: 'M26 17H70L72 21H24Z'},
  {
    upTo: 3400,
    land: 'M0 54V40L16 26L24 32L44 9L58 27L66 20L84 38L96 36V54Z',
    snow: 'M44 9L37 17L42 16L46 19L51 18Z',
  },
  {
    upTo: 5000,
    land: 'M0 54V42L14 22L24 31L46 4L60 24L70 13L86 35L96 40V54Z',
    snow: 'M46 4L36 16L42 15L47 20L55 17ZM70 13L65 19L70 19L75 20ZM14 22L11 27L18 26Z',
  },
  {
    upTo: Infinity,
    land: 'M0 54V40L12 19L24 27L48 1L62 19L74 8L88 29L96 35V54Z',
    snow: 'M48 1L32 18L40 17L47 25L55 18L62 19ZM74 8L66 16L73 18L82 20ZM12 19L7 28L15 26L24 27Z',
  },
];
const treeMark = (x) => `<path d="M${x} 20l4 8h-8z"/>`;
const grassMark = (x) => `<path d="M${x} 32v-4m3 4l1-5m-7 5l-1-3"/>`;

/** @param {number} metres of the map @returns {string} an image for `innerHTML`: only numbers and paths of this file */
function heightPicture(metres) {
  const rise = metres - seaLevel();
  const scene = HEIGHT_SCENES.find(({upTo}) => rise <= upTo);
  const isUnderWater = rise < -10;
  const water = `<rect class="water${scene.isDeep ? ' deep' : ''}" y="${isUnderWater ? 14 : HEIGHT_PICTURE_SEA}" width="96" height="54"/>`;
  const land = `<path d="${scene.land}" fill="${terrainSwatch(metres)}"/>`;
  const parts = [
    '<rect class="sky" width="96" height="54"/>',
    isUnderWater || scene.isShore ? water : '',
    land,
    scene.ledge ? `<path class="ledge" d="${scene.ledge}"/>` : '',
    scene.snow ? `<path class="snow" d="${scene.snow}"/>` : '',
    scene.trees ? `<g class="trees">${scene.trees.map(treeMark).join('')}</g>` : '',
    scene.grass ? `<g class="grass">${scene.grass.map(grassMark).join('')}</g>` : '',
    isUnderWater
      ? '<path class="wave" d="M6 20q6-4 12 0t12 0t12 0M52 26q6-4 12 0t12 0t12 0"/>'
      : '',
  ];
  return `<svg class="heightpicture" viewBox="0 0 96 54" aria-hidden="true">${parts.join('')}</svg>`;
}

const metresWithSign = (metres) =>
  `${metres > 0 ? '+' : metres < 0 ? '−' : ''}${Math.abs(metres)} м`;
/** @param {HeightItem} item «+40 м от моря = 40 м» for a relative one */
function heightValueText(item) {
  const metres = heightMetres(item);
  if (item.kind === 'abs') return metresWithSign(metres);
  if (!item.value) return `уровень моря = ${metres} м`;
  return `${metresWithSign(item.value)} от моря = ${metres} м`;
}
/** A built-in name follows the language of the page, a typed one is shown as it is. */
function putHeightName(element, {id, name}) {
  const isOwnWord = baseHeight(id)?.name !== name;
  if (isOwnWord) element.dataset.noi18n = '';
  element.textContent = name;
  return element;
}
