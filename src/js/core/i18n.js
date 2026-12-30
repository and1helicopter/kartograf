/* ================= Localization ================= */
// The interface is written in Russian. Another language translates what is shown — text in the page, tooltips and
// labels, text drawn on the canvases — through a dictionary of the app's own strings plus patterns for the strings
// assembled from templates (numbers and names inside them are translated on their own).
/*I18N-DATA-BEGIN*//*I18N-DATA-END*/
const LANGS = [{id: 'ru', name: 'Русский'}, {id: 'en', name: 'English'}];
const I18N = {lang: 'ru', cache: new Map(), pats: null, on: false};
const CYR = /[А-Яа-яЁё]/;
const UNIT_EN = {'км²': 'km²', 'км/ч': 'km/h', 'км': 'km', 'м²': 'm²', 'м/с': 'm/s', 'мм': 'mm', 'см': 'cm', 'м': 'm', 'га': 'ha', 'ГБ': 'GB', 'МБ': 'MB', 'КБ': 'KB', 'мин': 'min', 'ч': 'h', 'с': 's', 'пикс': 'px', 'тыс.': 'k'};
const UNIT_RE = /(\d)(\s?)(км²|км\/ч|км|м²|м\/с|мм|см|м|га|ГБ|МБ|КБ|мин|ч|с|пикс|тыс\.)(?![А-Яа-яЁё])/g;
const lang = () => I18N.lang;
function i18nPats(){
  if (I18N.pats) return I18N.pats;
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  I18N.pats = I18N_EN_PAT.map(([ru, en]) => {
    // holes side by side («{0}{1}») cannot be told apart: they are read as one and translated together
    for (let m; (m = /\{(\d+)\}\{(\d+)\}/.exec(ru));) { ru = ru.replace(m[0], '{' + m[1] + '}'); en = en.replace('{' + m[1] + '}{' + m[2] + '}', '{' + m[1] + '}').replace('{' + m[2] + '}', ''); }
    const parts = ru.split(/\{\d+\}/), order = (ru.match(/\{(\d+)\}/g) || []).map(h => +h.slice(1, -1));
    let src = '^'; parts.forEach((p, k) => { src += esc(p); if (k < parts.length - 1) src += k === parts.length - 2 && parts[parts.length - 1] === '' ? '(.*)' : '(.*?)'; }); src += '$';
    const anchor = parts.filter(p => CYR.test(p)).sort((a, b) => b.length - a.length)[0] || parts.sort((a, b) => b.length - a.length)[0] || '';
    return {re: new RegExp(src), en, order, anchor};
  });
  return I18N.pats;
}
function trUnits(s){ return s.replace(UNIT_RE, (m, d, sp, u) => d + sp + (UNIT_EN[u] || u)); }
function trExact(core){
  let v = I18N_EN[core]; if (v !== undefined) return v;
  for (const p of i18nPats()) {
    if (p.anchor && !core.includes(p.anchor)) continue; const m = p.re.exec(core); if (!m) continue;
    const vals = []; p.order.forEach((h, k) => vals[h] = m[k + 1]);
    return p.en.replace(/\{(\d+)\}/g, (_, h) => trAny(vals[+h] || ''));
  }
  const nm = /^(.+?)\s+(\d+[a-zA-Z]?)$/.exec(core); // «Деревня 3», «Регион 2», «Объектов 0»
  if (nm) { const w = trWord(nm[1]); if (w !== undefined) return w + ' ' + nm[2]; }
  const nf = /^([−\-+≈~]?\d[\d\s.,]*)\s+(\D.*)$/.exec(core); // «3 объектов»
  if (nf) { const w = trWord(nf[2]); if (w !== undefined) return nf[1] + ' ' + w; }
  return trWord(core, true);
}
// a word as it is, or with its first letter in the other case
function trWord(w, only){
  if (!only) { const v = I18N_EN[w]; if (v !== undefined) return v; }
  const f = w[0], alt = f === f.toLowerCase() ? f.toUpperCase() + w.slice(1) : f.toLowerCase() + w.slice(1), v = I18N_EN[alt];
  if (v === undefined) return undefined;
  return f === f.toUpperCase() ? v[0].toUpperCase() + v.slice(1) : v;
}
// a string the dictionary does not know as a whole: translate its pieces between separators, then the units
function trAny(s){
  if (!s || !CYR.test(s)) return s;
  const lead = /^\s*/.exec(s)[0], tail = /\s*$/.exec(s)[0], core = s.trim().replace(/\s+/g, ' ');
  let v = trExact(core);
  if (v === undefined) v = trSplit(core, 0);
  return lead + trUnits(v) + tail;
}
// sentences first, then clauses, then the smaller pieces: the largest piece the dictionary knows wins
const I18N_SPLITS = [/(\. |\n)/, /( · | — | – |; )/, /(: |\(|\)|«|»| → )/, /(, |\/| \+ )/];
function trSplit(s, lvl){
  if (lvl >= I18N_SPLITS.length) return s;
  const bits = s.split(I18N_SPLITS[lvl]); if (bits.length === 1) return trSplit(s, lvl + 1);
  // the longest run of pieces (with the separators between them) the dictionary knows, from the left
  const look = (t) => { let x = trExact(t); if (x === undefined && !/[.!?]$/.test(t)) { const y = trExact(t + '.'); if (y !== undefined) x = y.replace(/\.$/, ''); } return x; };
  let out = '';
  for (let i = 0; i < bits.length; i += 2) {
    let done = false;
    for (let j = bits.length - 1; j > i && !done; j -= 2) { const run = bits.slice(i, j + 1).join(''), t = run.trim(); if (!CYR.test(t)) continue; const x = look(t); if (x !== undefined) { out += run.replace(t, x) + (j + 1 < bits.length ? bits[j + 1] : ''); i = j; done = true; } }
    if (done) continue;
    const b = bits[i]; let piece = b;
    if (CYR.test(b)) { const t = b.trim(); const x = t && look(t); piece = x !== undefined && x !== '' ? b.replace(t, x) : trSplit(b, lvl + 1); }
    out += piece + (i + 1 < bits.length ? bits[i + 1] : '');
  }
  return out;
}
function tr(s){
  if (I18N.lang === 'ru' || typeof s !== 'string' || !CYR.test(s)) return s;
  let r = I18N.cache.get(s); if (r !== undefined) return r;
  r = trAny(s); if (I18N.cache.size > 30000) I18N.cache.clear(); I18N.cache.set(s, r); return r;
}
// the page: every text node and tooltip remembers its Russian source, so switching back is exact
const I18N_ATTRS = ['title', 'aria-label', 'placeholder'], trTxt = new WeakMap(), trAtt = new WeakMap();
const i18nSkip = (el) => !!(el && el.closest && el.closest('[data-noi18n],script,style,textarea'));
function trTextNode(n){
  const cur = n.data, rec = trTxt.get(n);
  if (!rec && !CYR.test(cur)) return;
  if (rec && cur === rec.out && rec.lang === I18N.lang) return;
  const src = rec && cur === rec.out ? rec.src : cur, out = tr(src);
  trTxt.set(n, {src, out, lang: I18N.lang}); if (out !== cur) n.data = out;
}
function trAttrs(el){
  for (const a of I18N_ATTRS) {
    const cur = el.getAttribute(a); if (cur == null) continue; let rec = trAtt.get(el); const r = rec && rec[a];
    if (!r && !CYR.test(cur)) continue; if (r && cur === r.out && r.lang === I18N.lang) continue;
    const src = r && cur === r.out ? r.src : cur, out = tr(src); if (!rec) trAtt.set(el, rec = {});
    rec[a] = {src, out, lang: I18N.lang}; if (out !== cur) el.setAttribute(a, out);
  }
}
function trTree(root){
  if (!root) return;
  if (root.nodeType === 3) { if (!i18nSkip(root.parentElement)) trTextNode(root); return; }
  if (root.nodeType !== 1 || i18nSkip(root)) return;
  trAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {acceptNode: (n) => n.nodeType === 1 && (n.hasAttribute('data-noi18n') || n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.tagName === 'TEXTAREA') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT});
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) trTextNode(n); else trAttrs(n); }
}
const i18nObs = new MutationObserver((list) => {
  for (const m of list) {
    if (m.type === 'characterData') { if (!i18nSkip(m.target.parentElement)) trTextNode(m.target); }
    else if (m.type === 'attributes') { if (!i18nSkip(m.target)) trAttrs(m.target); }
    else for (const n of m.addedNodes) trTree(n);
  }
});
// text drawn on canvases (scale bar, labels, legends) goes through the same dictionary
for (const P of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D].filter(Boolean).map(c => c.prototype)) {
  for (const f of ['fillText', 'strokeText', 'measureText']) { const o = P[f]; P[f] = function(t, ...a){ return o.call(this, I18N.lang === 'ru' ? t : tr(String(t)), ...a); }; }
}
const i18nHooks = [];
const I18N_WATCH = {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: I18N_ATTRS};
/** Translates a page and what appears in it later: this one, or a view in a window of its own. */
function i18nObserve(root) {
  trTree(root);
  if (I18N.lang !== 'ru') i18nObs.observe(root, I18N_WATCH);
}
function setLang(l){
  if (!LANGS.some(q => q.id === l)) l = 'ru';
  I18N.lang = l; I18N.cache.clear(); document.documentElement.lang = l;
  i18nObs.disconnect();
  i18nObserve(document.documentElement);
  for (const page of viewWindows) i18nObserve(page.document.documentElement);
  for (const h of i18nHooks) try { h(l); } catch (e) { console.warn(e); }
}


