// Calculators and everyday: sums, proportions and number theory.
import { tool, area, line, num, sel, need, positive, whole, fmt, lines } from './f.js';
import { el, segmented } from '../ui.js';
import { evaluate, show } from './expr.js';
import { exact, gcd } from './utils-units.js';

const util = (id, icon, name, desc, more) => tool(id, 'utilities', icon, name, desc, more);

/* the two keypad calculators */
const BASIC = ['C', '(', ')', '%', '⌫', '7', '8', '9', '÷', '√', '4', '5', '6', '×', '^', '1', '2', '3', '−', 'ans', '0', '.', 'π', '+', '='];
const SCIENCE = ['sin(', 'cos(', 'tan(', 'ln(', 'log(', 'exp(', 'asin(', 'acos(', 'atan(', 'sqrt(', 'cbrt(', 'abs(', 'π', 'e', '!', ',', 'mod', 'round('];

function calculator(root, { pro }) {
  let mode = 'deg', style = 'normal', ans = 0, memory = 0;
  const input = el('input', { class: 'input mono calc-input', 'data-id': 'expression', value: pro ? 'sin(30) + sqrt(16) * 2' : '(12 + 8) × 3', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Sum' });
  const out = el('div', { class: 'calc-out', 'data-headline': true, 'aria-live': 'polite' });
  const message = el('p', { class: 'status', role: 'status' });
  const history = el('ul', { class: 'calc-history' });
  const remember = el('p', { class: 'hint' });

  const value = () => evaluate(input.value, { mode, vars: { ans, M: memory } });
  const preview = () => {
    message.textContent = '';
    try { out.textContent = show(value(), style, 6); out.removeAttribute('data-stale'); }
    catch { out.setAttribute('data-stale', ''); }
  };
  const finish = () => {
    try {
      const v = value(), asked = input.value;
      ans = v; out.textContent = show(v, style, 6); out.removeAttribute('data-stale'); message.textContent = ''; delete message.dataset.error;
      history.prepend(el('li', {}, el('button', { type: 'button', title: 'Use this sum again', onclick: () => { input.value = asked; preview(); input.focus(); } }, el('span', {}, asked), el('b', {}, show(v, style, 6)))));
      while (history.children.length > 12) history.lastChild.remove();
    } catch (error) { message.textContent = error.message; message.dataset.error = ''; }
  };
  const insert = text => {
    const from = input.selectionStart ?? input.value.length, to = input.selectionEnd ?? from;
    input.setRangeText(text, from, to, 'end');
    preview();
  };
  const press = key => {
    if (key === 'C') { input.value = ''; out.textContent = '0'; message.textContent = ''; }
    else if (key === '⌫') { const to = input.selectionEnd ?? input.value.length, from = input.selectionStart === to ? Math.max(0, to - 1) : input.selectionStart; input.setRangeText('', from, to, 'end'); preview(); }
    else if (key === '=') finish();
    else insert(key === 'mod' ? ' mod ' : key);
  };
  const keys = (list, extra) => el('div', { class: `keypad ${extra}` }, ...list.map(k => el('button', { class: `button${k === '=' ? ' button-solid' : ''}`, type: 'button', 'data-key': k, onclick: () => press(k) }, k.length > 1 ? k.replace(/\($/, '') : k)));
  const memoryKey = (label, act) => el('button', { class: 'button button-small', type: 'button', onclick: () => { try { act(); remember.textContent = `Memory holds ${show(memory)}. Type M to use it.`; } catch (error) { message.textContent = error.message; message.dataset.error = ''; } } }, label);

  input.addEventListener('input', preview);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); finish(); } });

  const settings = el('div', { class: 'row' },
    segmented('Angles', [['deg', 'DEG'], ['rad', 'RAD'], ['grad', 'GRAD']], mode, v => { mode = v; settings.firstChild.querySelector('.segmented').value = v; preview(); }),
    pro ? segmented('Numbers', [['normal', 'Normal'], ['fixed', 'Fixed'], ['sci', 'Scientific']], style, v => { style = v; settings.children[1].querySelector('.segmented').value = v; preview(); }) : null);
  root.append(el('div', { class: 'work' },
    el('section', { class: 'box', 'aria-label': 'Calculator' }, input, out, message, settings,
      pro ? el('div', { class: 'row' }, memoryKey('MC', () => { memory = 0; }), memoryKey('MR', () => insert('M')), memoryKey('M+', () => { memory += value(); }), memoryKey('M−', () => { memory -= value(); })) : null,
      remember,
      pro ? keys(SCIENCE, 'keypad-6') : null,
      keys(BASIC, 'keypad-5')),
    el('section', { class: 'box', 'aria-label': 'Earlier sums' }, el('h2', {}, 'Earlier sums'), history, el('p', { class: 'hint' }, 'Press Enter or = to keep a sum here. “ans” stands for the last answer. Nothing is saved after you leave.'))));
  preview();
}

/* whole-number theory */
const big = (text, name) => {
  const s = String(text).trim().replace(/[,_\s]/g, '');
  if (!/^-?\d+$/.test(s)) throw new Error(`${name} has to be a whole number.`);
  if (s.length > 400) throw new Error(`${name} is too long.`);
  return BigInt(s);
};
const modPow = (b, e, m) => { let r = 1n; b %= m; while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; };
// Miller–Rabin. These bases give a certain answer below 3.3 × 10^24.
export const isPrime = n => {
  const bases = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n, 41n];
  if (n < 2n) return false;
  for (const p of bases) if (n % p === 0n) return n === p;
  let d = n - 1n, s = 0n;
  while (!(d & 1n)) { d >>= 1n; s++; }
  return bases.every(a => {
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) return true;
    for (let i = 1n; i < s; i++) { x = x * x % n; if (x === n - 1n) return true; }
    return false;
  });
};
export const factors = n => {
  const out = [];
  let m = Number(n);
  for (let p = 2; p * p <= m; p += p === 2 ? 1 : 2) while (m % p === 0) { out.push(p); m /= p; }
  if (m > 1) out.push(m);
  return out;
};
const powers = list => {
  const seen = new Map();
  for (const p of list) seen.set(p, (seen.get(p) || 0) + 1);
  return [...seen].map(([p, k]) => k > 1 ? `${p}^${k}` : String(p)).join(' × ');
};
const numbers = text => {
  const list = text.split(/[\s,;]+/).filter(Boolean).map(s => {
    const n = Number(s);
    if (!Number.isFinite(n)) throw new Error(`“${s}” is not a number.`);
    return n;
  });
  if (!list.length) throw new Error('Add some numbers.');
  return list;
};

/* fractions */
export const readFraction = text => {
  const s = text.trim().replace(/\s*\/\s*/, '/');
  let m = s.match(/^(-)?(\d+)\s+(\d+)\/(\d+)$/), top, bottom;
  if (m) { bottom = BigInt(m[4]); top = BigInt(m[2]) * bottom + BigInt(m[3]); if (m[1]) top = -top; }
  else if ((m = s.match(/^(-?\d+)\/(-?\d+)$/))) { top = BigInt(m[1]); bottom = BigInt(m[2]); }
  else if ((m = s.match(/^(-)?(\d*)(?:\.(\d+))?$/)) && (m[2] || m[3])) { const part = m[3] || ''; bottom = 10n ** BigInt(part.length); top = BigInt((m[2] || '0') + part); if (m[1]) top = -top; }
  else throw new Error(`Write a fraction like 3/4, 1 1/2 or 0.75, not “${text.trim() || 'nothing'}”.`);
  if (bottom === 0n) throw new Error('A fraction cannot have zero underneath.');
  return reduce(top, bottom);
};
const reduce = (top, bottom) => {
  if (bottom < 0n) { top = -top; bottom = -bottom; }
  const g = gcd(top, bottom) || 1n;
  return [top / g, bottom / g];
};
const written = ([t, b]) => b === 1n ? String(t) : `${t}/${b}`;
const mixed = ([t, b]) => {
  const w = t / b, r = t % b;
  return r === 0n || w === 0n ? written([t, b]) : `${w} ${r < 0n ? -r : r}/${b}`;
};

export default [
  util('scientific-calculator', 'calculator', 'Scientific calculator', 'A keypad for everyday sums, powers, roots and brackets.', { mount: root => calculator(root, { pro: false }) }),
  util('scientific-calculator-pro', 'square-function', 'Scientific calculator with functions', 'Trigonometry, logarithms, memory and three ways to show numbers.', { mount: root => calculator(root, { pro: true }) }),

  util('percentage-calculator', 'percent', 'Percentage calculator', 'Find a percentage of a number, and what share one number is of another.', {
    fields: [num('x', 'First number (X)', 15), num('y', 'Second number (Y)', 240)],
    run: ({ x, y }) => { need(x, 'X'); need(y, 'Y'); return { rows: [[`${exact(x)}% of ${exact(y)}`, exact(x * y / 100)], [`${exact(x)} as a share of ${exact(y)}`, y ? `${exact(x / y * 100)}%` : 'not possible with Y = 0'], [`${exact(y)} raised by ${exact(x)}%`, exact(y * (1 + x / 100))], [`${exact(y)} lowered by ${exact(x)}%`, exact(y * (1 - x / 100))], [`${exact(y)} is ${exact(x)}% of`, x ? exact(y * 100 / x) : 'not possible with X = 0']] }; },
  }),
  util('percentage-change', 'trending-up', 'Percentage change', 'See how much a value rose or fell.', {
    fields: [num('from', 'Old value', 80), num('to', 'New value', 100)],
    run: ({ from, to }) => { need(from, 'the old value'); need(to, 'the new value'); if (from === 0) throw new Error('A change from zero has no percentage.'); const change = (to - from) / Math.abs(from) * 100; return { headline: [`${change > 0 ? '+' : ''}${fmt(change, 2)}%`, change > 0 ? 'Increase' : change < 0 ? 'Decrease' : 'No change'], rows: [['Difference', exact(to - from)], ['Times the old value', fmt(to / from, 4)], ['Change needed to go back', to ? `${fmt((from - to) / Math.abs(to) * 100, 2)}%` : 'not possible from zero']] }; },
  }),
  util('ratio-calculator', 'divide', 'Ratio calculator', 'Simplify a ratio and split a total by it.', {
    fields: [line('ratio', 'Ratio', '4:6:10'), num('total', 'Total to share (optional)', 500)],
    run: ({ ratio, total }) => {
      const list = ratio.split(':').map(s => Number(s.trim()));
      if (list.length < 2 || list.some(n => !Number.isFinite(n) || n < 0) || !list.some(n => n > 0)) throw new Error('Write the ratio with colons, such as 4:6 or 1:2:3.');
      const scale = 10 ** Math.min(6, Math.max(...ratio.split(':').map(s => (s.trim().split('.')[1] || '').length)));
      const ints = list.map(n => Math.round(n * scale)), g = ints.reduce(gcd), sum = list.reduce((a, b) => a + b, 0);
      return { headline: [ints.map(n => n / g).join(' : '), 'in simplest form'], table: { head: ['Part', 'Share', ...(Number.isFinite(total) ? ['Amount'] : [])], rows: list.map((n, i) => [`${i + 1}`, `${fmt(n / sum * 100, 2)}%`, ...(Number.isFinite(total) ? [fmt(total * n / sum, 4)] : [])]), name: 'ratio.csv' } };
    },
  }),
  util('proportion-calculator', 'scale', 'Proportion calculator', 'Solve “A is to B as C is to what?”.', {
    fields: [num('a', 'A', 3), num('b', 'B', 12), num('c', 'C', 5)],
    run: ({ a, b, c }) => { need(a, 'A'); need(b, 'B'); need(c, 'C'); if (a === 0) throw new Error('A cannot be zero.'); return { headline: [exact(b * c / a), `${exact(a)} : ${exact(b)} = ${exact(c)} : ?`], rows: [['If the relation is inverse', c ? exact(a * b / c) : 'not possible with C = 0']] }; },
  }),
  util('average-calculator', 'sigma', 'Average calculator', 'Mean, median, mode and range of a list of numbers.', {
    fields: [area('text', 'Numbers', '12, 15, 11, 19, 15, 22', { rows: 6 })],
    run: ({ text }) => {
      const list = numbers(text), sorted = [...list].sort((a, b) => a - b), n = list.length, sum = list.reduce((a, b) => a + b, 0);
      const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
      const seen = new Map(); for (const x of list) seen.set(x, (seen.get(x) || 0) + 1);
      const top = Math.max(...seen.values()), modes = [...seen].filter(([, k]) => k === top).map(([x]) => x);
      const positiveOnly = sorted[0] > 0;
      return { headline: [exact(sum / n), 'Mean'], rows: [['Count', n], ['Sum', exact(sum)], ['Median', exact(median)], ['Mode', top === 1 ? 'No number repeats' : modes.slice(0, 20).map(exact).join(', ')], ['Smallest', exact(sorted[0])], ['Largest', exact(sorted[n - 1])], ['Range', exact(sorted[n - 1] - sorted[0])], ...(positiveOnly ? [['Geometric mean', exact(Math.exp(list.reduce((a, x) => a + Math.log(x), 0) / n))], ['Harmonic mean', exact(n / list.reduce((a, x) => a + 1 / x, 0))]] : [])] };
    },
  }),
  util('weighted-average', 'weight', 'Weighted average', 'Average values that do not all count the same.', {
    fields: [area('text', 'One value and its weight per line', '82 3\n74 2\n91 5', { rows: 8 })],
    run: ({ text }) => {
      const rows = lines(text).filter(l => l.trim()).map((l, i) => { const p = l.trim().split(/[\s,;]+/).map(Number); if (p.length !== 2 || !p.every(Number.isFinite)) throw new Error(`Line ${i + 1} needs a value and a weight.`); if (p[1] < 0) throw new Error(`Line ${i + 1} has a weight below zero.`); return p; });
      const weight = rows.reduce((a, r) => a + r[1], 0);
      if (!(weight > 0)) throw new Error('At least one weight has to be more than zero.');
      const total = rows.reduce((a, r) => a + r[0] * r[1], 0);
      return { headline: [exact(total / weight), 'Weighted average'], rows: [['Plain average', exact(rows.reduce((a, r) => a + r[0], 0) / rows.length)], ['Total weight', exact(weight)]], table: { head: ['Value', 'Weight', 'Share'], rows: rows.map(r => [exact(r[0]), exact(r[1]), `${fmt(r[1] / weight * 100, 1)}%`]), name: 'weighted.csv' } };
    },
  }),
  util('prime-checker', 'asterisk', 'Prime number checker', 'Test whether a number is prime and find its neighbours and factors.', {
    fields: [line('value', 'Whole number', '9973', { mono: true, wide: true })],
    run: ({ value }) => {
      const n = big(value, 'The number');
      if (n < 0n) throw new Error('Primes are whole numbers from 2 up.');
      if (n >= 3317044064679887385961981n) throw new Error('This checker is certain only below 3.3 × 10^24.');
      const prime = isPrime(n), rows = [];
      let next = n + 1n; while (!isPrime(next)) next++;
      let back = n - 1n; while (back > 1n && !isPrime(back)) back--;
      rows.push(['Next prime', String(next)], ['Previous prime', back > 1n ? String(back) : 'none']);
      if (!prime && n > 1n && n <= 10n ** 14n) rows.unshift(['Prime factors', powers(factors(n))]);
      return { headline: [prime ? 'Prime' : 'Not prime', String(n)], rows };
    },
  }),
  util('gcd-lcm', 'group', 'GCD and LCM calculator', 'Greatest common divisor and least common multiple of several numbers.', {
    fields: [line('value', 'Whole numbers', '48, 180, 300', { wide: true, mono: true })],
    run: ({ value }) => {
      const list = value.split(/[\s,;]+/).filter(Boolean).map(s => big(s, 'Each entry'));
      if (list.length < 2) throw new Error('Enter at least two numbers.');
      const g = list.reduce(gcd), l = list.reduce((a, b) => (a === 0n || b === 0n) ? 0n : (a < 0n ? -a : a) / gcd(a, b) * (b < 0n ? -b : b));
      if (String(l).length > 2000) throw new Error('The least common multiple is too long to show.');
      return { rows: [['Greatest common divisor', String(g)], ['Least common multiple', String(l)]] };
    },
  }),
  util('factorial-calculator', 'chevrons-up', 'Factorial calculator', 'Exact factorials, even very large ones.', {
    fields: [num('n', 'Number (0 to 3000)', 20)],
    run: ({ n }) => { whole(n, 'the number', 0, 3000); let r = 1n; for (let i = 2n; i <= BigInt(n); i++) r *= i; const s = String(r); return { rows: [['Digits', s.length.toLocaleString('en-US')], ['Zeros at the end', s.length - s.replace(/0+$/, '').length], ...(s.length > 15 ? [['Roughly', `${s[0]}.${s.slice(1, 7)} × 10^${s.length - 1}`]] : [])], text: s, name: `factorial-${n}.txt` }; },
  }),
  util('exponent-calculator', 'superscript', 'Power and root calculator', 'Raise a number to a power and take its roots.', {
    fields: [num('base', 'Number', 2), num('power', 'Power', 10), num('root', 'Root', 3)],
    run: ({ base, power, root }) => {
      need(base, 'the number'); need(power, 'the power'); need(root, 'the root');
      const p = base ** power;
      if (Number.isNaN(p)) throw new Error('A negative number to a fractional power has no real answer.');
      const odd = Number.isInteger(root) && Math.abs(root % 2) === 1;
      const r = root === 0 ? NaN : base < 0 && odd ? -((-base) ** (1 / root)) : base ** (1 / root);
      return { rows: [[`${exact(base)} to the power ${exact(power)}`, exact(p)], [`Root ${exact(root)} of ${exact(base)}`, Number.isNaN(r) ? 'no real answer' : show(r)], ['Square', exact(base * base)], ['Square root', base < 0 ? 'no real answer' : show(Math.sqrt(base))]] };
    },
  }),
  util('logarithm-calculator', 'chart-spline', 'Logarithm calculator', 'Logarithms in any base, with the common ones alongside.', {
    fields: [num('x', 'Number', 1000), num('base', 'Base', 10)],
    run: ({ x, base }) => { positive(x, 'the number'); positive(base, 'the base'); if (base === 1) throw new Error('There is no logarithm in base 1.'); return { headline: [show(Math.log(x) / Math.log(base)), `log base ${exact(base)} of ${exact(x)}`], rows: [['Natural (ln)', show(Math.log(x))], ['Base 10', show(Math.log10(x))], ['Base 2', show(Math.log2(x))]] }; },
  }),
  util('modulo-calculator', 'circle-slash-2', 'Remainder calculator', 'The remainder after dividing, including for negative numbers.', {
    fields: [num('a', 'Number', -17), num('b', 'Divided by', 5)],
    run: ({ a, b }) => { need(a, 'the number'); need(b, 'the divisor'); if (b === 0) throw new Error('Nothing can be divided by zero.'); const floor = a - b * Math.floor(a / b); return { rows: [['Remainder, keeping the sign of the number', exact(a % b)], ['Remainder, keeping the sign of the divisor', exact(floor)], ['Whole quotient, toward zero', exact(Math.trunc(a / b))], ['Whole quotient, rounded down', exact(Math.floor(a / b))], ['Exact quotient', show(a / b)]] }; },
  }),
  util('quadratic-solver', 'chart-line', 'Quadratic equation solver', 'Solve ax² + bx + c = 0, with complex answers when needed.', {
    fields: [num('a', 'a', 1), num('b', 'b', -5), num('c', 'c', 6)],
    run: ({ a, b, c }) => {
      need(a, 'a'); need(b, 'b'); need(c, 'c');
      if (a === 0) throw new Error('With a = 0 this is not a quadratic equation.');
      const d = b * b - 4 * a * c, rows = [['Discriminant', exact(d)], ['Turning point', `(${show(-b / (2 * a))}, ${show(c - b * b / (4 * a))})`]];
      let answer;
      if (d >= 0) {
        // Written this way so a small root is not lost when b is large.
        const q = -(b + (Math.sign(b) || 1) * Math.sqrt(d)) / 2;
        const roots = q === 0 ? [0, 0] : [q / a, c / q].sort((x, y) => x - y);
        answer = d === 0 ? `x = ${show(roots[0])}` : `x = ${show(roots[0])}  or  x = ${show(roots[1])}`;
      } else answer = `x = ${show(-b / (2 * a))} ± ${show(Math.sqrt(-d) / Math.abs(2 * a))}i`;
      return { headline: [answer, d > 0 ? 'Two real answers' : d === 0 ? 'One repeated answer' : 'Two complex answers'], rows };
    },
  }),
  util('fraction-calculator', 'slash', 'Fraction calculator', 'Add, subtract, multiply and divide fractions exactly.', {
    fields: [line('a', 'First fraction', '1 1/2'), sel('op', 'Operation', [['+', 'plus'], ['-', 'minus'], ['*', 'times'], ['/', 'divided by']]), line('b', 'Second fraction', '3/8')],
    run: ({ a, op, b }) => {
      const x = readFraction(a), y = readFraction(b);
      if (op === '/' && y[0] === 0n) throw new Error('Nothing can be divided by zero.');
      const r = op === '+' ? reduce(x[0] * y[1] + y[0] * x[1], x[1] * y[1]) : op === '-' ? reduce(x[0] * y[1] - y[0] * x[1], x[1] * y[1]) : op === '*' ? reduce(x[0] * y[0], x[1] * y[1]) : reduce(x[0] * y[1], x[1] * y[0]);
      return { headline: [written(r), mixed(r) === written(r) ? 'Answer' : `or ${mixed(r)}`], rows: [['As a decimal', show(Number(r[0]) / Number(r[1]))], ['First fraction', written(x)], ['Second fraction', written(y)]] };
    },
  }),
];
