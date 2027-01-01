/* ================= Numbers typed by hand: units, changes by so much, simple sums ================= */
const TYPED_UNITS = {
  ...{км: 1000, km: 1000, м: 1, m: 1, см: 0.01, cm: 0.01, мм: 0.001, mm: 0.001},
  ...{'°': 1, '%': 0.01, x: 1, х: 1, '×': 1},
};

/** Splits «2*(3+1,5) м» into numbers, signs and brackets. @returns {?(number|string)[]} */
function typedTokens(text) {
  const tokens = [];
  const pattern = /\s*(?:(\d+(?:[.,]\d+)?|[.,]\d+)\s*([a-zа-я°%×]+)?|([-+*/()]))/iy;
  while (pattern.lastIndex < text.length) {
    const from = pattern.lastIndex;
    const found = pattern.exec(text);
    if (!found) return text.slice(from).trim() ? null : tokens;
    const [, number, unit, sign] = found;
    if (sign) {
      tokens.push(sign);
      continue;
    }
    const factor = unit ? TYPED_UNITS[unit.toLowerCase()] : 1;
    if (!factor) return null;
    tokens.push(parseFloat(number.replace(',', '.')) * factor);
  }
  return tokens;
}

/** Works a sum out: brackets, then products, then sums. @returns {number} NaN for anything that is not a sum */
function sumOfTokens(tokens) {
  let at = 0;
  const factor = () => {
    const token = tokens[at++];
    if (typeof token === 'number') return token;
    if (token === '-') return -factor();
    if (token === '+') return factor();
    if (token !== '(') return NaN;
    const inner = sum();
    return tokens[at++] === ')' ? inner : NaN;
  };
  const product = () => {
    let value = factor();
    while (tokens[at] === '*' || tokens[at] === '/')
      value = tokens[at++] === '*' ? value * factor() : value / factor();
    return value;
  };
  const sum = () => {
    let value = product();
    while (tokens[at] === '+' || tokens[at] === '-')
      value = tokens[at++] === '+' ? value + product() : value - product();
    return value;
  };
  const value = sum();
  return at === tokens.length ? value : NaN;
}

/**
 * Reads what a person has typed: «12», «1,2 км», «+5», «-3», «*2» and «/2» change the present value, «=-3» sets one below zero.
 * @param {string} text @param {number} [now] the present value
 * @returns {?number} null when it cannot be read
 */
function readTypedSum(text, now = 0) {
  const typed = text.trim().slice(0, 80);
  if (!typed) return null;
  const isSet = typed.startsWith('=');
  const tokens = typedTokens(isSet ? typed.slice(1) : typed);
  if (!tokens?.length) return null;
  if (/^[*/]/.test(typed)) tokens.unshift(now);
  const value = sumOfTokens(tokens);
  if (!Number.isFinite(value)) return null;
  return /^[-+]/.test(typed) ? now + value : value;
}

/**
 * A text field for a number that takes sums.
 * @param {string} id @param {string} label @param {number} value as it is shown
 * @param {(value: number) => void} change @param {string} [placeholder] when there is no one value
 */
function sumRow(id, label, value, change, placeholder = '') {
  const input = document.createElement('input');
  Object.assign(input, {type: 'text', inputMode: 'text', autocomplete: 'off'});
  const shown = value === null ? '' : String(+value.toFixed(2));
  input.value = shown;
  if (placeholder) input.placeholder = tr(placeholder);
  input.title = tr('Можно писать с единицами и суммы: 12, +5, 3*2, 0,5 км');
  input.onchange = () => {
    const next = readTypedSum(input.value, value ?? 0);
    if (next === null) input.value = shown;
    else change(next);
  };
  input.onkeydown = (e) => e.key === 'Enter' && input.blur();
  return labelledField(id, label, input);
}
