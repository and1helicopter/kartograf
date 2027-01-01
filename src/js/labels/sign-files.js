/* ================= Signs: pictures from files and from models ================= */
// A file never gets into the project as it is: the browser draws it once at the size of a sign, and only those pixels are
// kept. So a picture can carry neither a script nor a link.

const SIGN_SIDE = 128; // px
const MAX_SIGN_FILE = 4e6;
const MAX_SIGN_SVG = 500000;
const MAX_SIGN_SOURCE = 8192; // px of a side
const SIGN_FILE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

/** @returns {Promise<?string>} hash of the kept picture; null after telling why not */
async function signPictureOfFile(file) {
  const isSvg = file.type === 'image/svg+xml';
  if (!SIGN_FILE_TYPES.includes(file.type)) return refuseSign('нужен файл PNG, JPEG, WebP или SVG');
  if (file.size > (isSvg ? MAX_SIGN_SVG : MAX_SIGN_FILE))
    return refuseSign(isSvg ? 'SVG больше 500 КБ' : 'файл больше 4 МБ');
  let url = '';
  try {
    const trouble = isSvg
      ? svgTrouble(await file.text())
      : pngTrouble(await file.slice(0, 32).arrayBuffer());
    if (trouble) return refuseSign(trouble);
    url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    await image.decode();
    const [width, height] = [image.naturalWidth || SIGN_SIDE, image.naturalHeight || SIGN_SIDE];
    if (Math.max(width, height) > MAX_SIGN_SOURCE) return refuseSign('картинка больше 8192 точек');
    const k = SIGN_SIDE / Math.max(width, height);
    const canvas = signCanvas();
    canvas
      .getContext('2d')
      .drawImage(
        image,
        (SIGN_SIDE - width * k) / 2,
        (SIGN_SIDE - height * k) / 2,
        width * k,
        height * k,
      );
    return keepCanvasPicture(canvas);
  } catch {
    return refuseSign('браузер не открыл эту картинку');
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
const signCanvas = () => buildPart('canvas', {width: SIGN_SIDE, height: SIGN_SIDE});
function keepCanvasPicture(canvas) {
  const url = canvas.toDataURL('image/png');
  return isSignPicture(url)
    ? keepSignPicture(url)
    : refuseSign('картинка слишком сложная для знака');
}
function refuseSign(reason) {
  toast(`${tr('Знак не добавлен')}: ${tr(reason)}`);
  return null;
}
/** The size of a PNG stands in its first bytes: a huge one is refused before it is decoded. */
function pngTrouble(buffer) {
  const bytes = new DataView(buffer);
  if (bytes.byteLength < 24 || bytes.getUint32(0) !== 0x89504e47) return '';
  const isHuge = Math.max(bytes.getUint32(16), bytes.getUint32(20)) > MAX_SIGN_SOURCE;
  return isHuge ? 'картинка больше 8192 точек' : '';
}
const SVG_REFUSED = [
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'audio',
  'video',
  'handler',
];
/** @returns {string} why an SVG is not taken; empty for a plain drawing */
function svgTrouble(text) {
  if (/<!ENTITY|<\?xml-stylesheet|@import/i.test(text)) return 'в SVG есть внешние ссылки';
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg') return 'это не SVG';
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (SVG_REFUSED.includes(element.localName.toLowerCase()))
      return 'в SVG есть скрипт или чужая страница';
    for (const {localName, value} of element.attributes) {
      if (/^on/i.test(localName)) return 'в SVG есть скрипт или чужая страница';
      const isLink = localName === 'href' || localName === 'src';
      if (isLink && !value.trim().startsWith('#')) return 'в SVG есть внешние ссылки';
      if (hasForeignUrl(value)) return 'в SVG есть внешние ссылки';
    }
    if (element.localName === 'style' && hasForeignUrl(element.textContent))
      return 'в SVG есть внешние ссылки';
  }
  return '';
}
const hasForeignUrl = (text) => /url\(\s*(?!["']?\s*#)/i.test(text);

/** Models that can become a sign: the built-in ones and the series of the map. @returns {[string, string][]} */
const signModels = () => [
  ...Object.entries(MODELS).map(([id, {name}]) => [`model:${id}`, tr(name)]),
  ...active.components.map(({id, name}) => [`series:${id}`, name]),
];
/** @returns {?string} hash of the small picture of a model */
function signPictureOfModel(choice) {
  const [kind, id] = choice.split(/:(.*)/s);
  const payload =
    kind === 'model'
      ? {parts: partsOfPlaced({model: id, colour: MODELS[id].colour}), nested: []}
      : componentPayload(componentById(id).parts);
  const canvas = signCanvas();
  previewComponent(canvas, payload);
  return keepCanvasPicture(canvas);
}
