/* ================= Names on the map: fonts that are on the computer already ================= */
// Nothing is loaded: the page has its own faces built in, and the rest are the faces of the system. A face that is
// missing gives way to the next of its family, so a name never disappears.
/** @type {Record<string, {name: string, family: string, weight?: number, style?: string}>} */
const LABEL_FONTS = {
  usual: {name: 'Обычный', family: '"Barlow Condensed", "Arial Narrow", sans-serif', weight: 600},
  text: {name: 'Текстовый', family: '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'},
  serif: {name: 'С засечками', family: 'Georgia, Cambria, "Times New Roman", serif'},
  italic: {
    name: 'Курсив с засечками',
    family: 'Georgia, Cambria, "Times New Roman", serif',
    style: 'italic',
  },
  old: {name: 'Старинный', family: '"Palatino Linotype", "Book Antiqua", Palatino, serif'},
  hand: {name: 'Рукописный', family: '"Segoe Script", "Bradley Hand", "Comic Sans MS", cursive'},
  poster: {name: 'Плакатный', family: 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif'},
  mono: {name: 'Моноширинный', family: 'Consolas, "Courier New", monospace', weight: 700},
};
/** @param {string} id of LABEL_FONTS @param {number} size px @returns {string} for the 2D context of a canvas */
function labelFont(id, size) {
  const {family, weight = 600, style = 'normal'} = LABEL_FONTS[id] || LABEL_FONTS.usual;
  return `${style} ${weight} ${size}px ${family}`;
}
