// Collects every user-visible Russian text unit of the page as it will appear in the DOM or on a canvas:
//  * exact strings (no holes) and template patterns (holes marked with \u0001), whitespace collapsed;
//  * HTML inside string literals is split into text runs and translatable attribute values.
// Used by the build to report strings that have no English translation yet.
'use strict';
const acorn = require('acorn'), walk = require('acorn-walk');
const CY = /[А-Яа-яЁё]/, H = '\u0001';
const ATTR = /\b(title|aria-label|placeholder|alt|label)\s*=\s*"([^"]*)"/g;

// returns [{k, line, long}] — line is 1-based in `src`, 0 for the static markup
function extractUnits(src){
  const units = new Map();
  const add = (s, line) => {
    s = s.replace(/\s+/g, ' ').trim();
    if (!CY.test(s)) return;
    if (s.length > 700) { units.set(s, {line, long: true}); return; }   // a README or guide blob is handled separately
    if (!units.has(s)) units.set(s, {line});
  };
  const splitHtml = (s, line) => {
    const re = /<[^<>]*>/g; let last = 0, m;
    while ((m = re.exec(s))) {
      add(s.slice(last, m.index), line);
      let a; ATTR.lastIndex = 0; while ((a = ATTR.exec(m[0]))) add(a[2], line);
      last = m.index + m[0].length;
    }
    add(s.slice(last), line);
  };
  const a = src.indexOf('<script>'), b = src.lastIndexOf('</script>');
  splitHtml(src.slice(0, a).replace(/<style>[\s\S]*?<\/style>/, '') + src.slice(b + 9), 0);
  const ast = acorn.parse(src.slice(a + 8, b), {ecmaVersion: 2022, sourceType: 'script', locations: true});
  const line0 = src.slice(0, a + 8).split('\n').length - 1, lineOf = (n) => n.loc.start.line + line0;
  walk.full(ast, n => {
    if (n.type === 'Literal' && typeof n.value === 'string' && CY.test(n.value)) {
      if (/<[a-z][^>]*>/i.test(n.value)) splitHtml(n.value, lineOf(n)); else add(n.value, lineOf(n));
    }
    if (n.type === 'TemplateLiteral') {
      const parts = n.quasis.map(q => q.value.cooked);
      if (!parts.some(p => CY.test(p))) return;
      const s = parts.join(H);
      if (/<[a-z][^>]*>/i.test(s)) splitHtml(s, lineOf(n)); else add(s, lineOf(n));
    }
  });
  return [...units.entries()].map(([k, v]) => ({k, line: v.line, long: !!v.long}));
}
module.exports = {extractUnits};
