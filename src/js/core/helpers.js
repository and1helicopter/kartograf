/* ================= Helpers ================= */
const viewWindows = []; // other browser windows of this page: a view that was moved there keeps its ids
const $ = (id) => document.getElementById(id) || foreignPart(id);
/** An element of a view that stands in a window of its own. */
function foreignPart(id) {
  for (const {document: page} of viewWindows) {
    const found = page.getElementById(id);
    if (found) return found;
  }
  return null;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const hex = (h) => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
const BIOME_RGB = BIOMES.map(b => hex(b.color));
const fmtLen = (m) => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1) + ' км' : (m >= 10 ? Math.round(m) : m.toFixed(1)) + ' м';
let toastTimer = 0;
function toast(msg){
  placeNotes();
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidden = true, 3600);
}
// Progress of a long job in the middle of the map: a text, a bar (frac 0..1, or null when the length is not known)
// and, when the job can be given up, a stop button. The job's loop reads busyStop.
let busyStop = false;
function busyShow(text, frac, canStop){
  const el = $('busy'); if (el.hidden) { busyStop = false; el.hidden = false; }
  if (!busyStop) $('busyText').textContent = text;
  $('busyBox').classList.toggle('ind', frac == null); $('busyBar').style.width = frac == null ? '' : Math.round(clamp(frac, 0, 1) * 100) + '%';
  $('busyStop').hidden = !canStop;
}
function busyHide(){ $('busy').hidden = true; busyStop = false; }
$('busyStop').onclick = () => { busyStop = true; $('busyText').textContent = 'Останавливаю…'; };
// The interface colours the map drawing follows, read from the tokens once per change of the look instead of on
// every frame. Labels and the scale bar stay dark on a white halo in every look: they are part of the map.
const MAPCOL = {sel: '#e0a447'};
function refreshMapCol(){ MAPCOL.sel = cssVar('--sel') || '#e0a447'; needsDraw = true; }
function cssVar(name){ return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

