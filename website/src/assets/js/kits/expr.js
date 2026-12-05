// A small calculator language. It is parsed by hand: the site's security rules forbid eval.
const factorial = n => {
  if (!Number.isInteger(n) || n < 0) throw new Error('Factorial works on whole numbers from 0 up.');
  if (n > 170) return Infinity;
  let r = 1; for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const TURN = { rad: 1, deg: Math.PI / 180, grad: Math.PI / 200 };
const functions = mode => {
  const k = TURN[mode], tidy = v => Math.abs(v) < 1e-15 ? 0 : v;
  const tan = x => { if (Math.abs(Math.cos(x * k)) < 1e-15) throw new Error('The tangent is not defined at that angle.'); return tidy(Math.tan(x * k)); };
  return {
    sin: x => tidy(Math.sin(x * k)), cos: x => tidy(Math.cos(x * k)), tan,
    asin: x => Math.asin(x) / k, acos: x => Math.acos(x) / k, atan: x => Math.atan(x) / k,
    atan2: (y, x) => Math.atan2(y, x) / k,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    sqrt: Math.sqrt, cbrt: Math.cbrt, exp: Math.exp, abs: Math.abs, sign: Math.sign,
    ln: Math.log, log: (x, base) => base === undefined ? Math.log10(x) : Math.log(x) / Math.log(base), log10: Math.log10, log2: Math.log2,
    floor: Math.floor, ceil: Math.ceil, trunc: Math.trunc,
    round: (x, places = 0) => Number(`${Math.round(Number(`${x}e${places}`))}e${-places}`),
    min: Math.min, max: Math.max, pow: Math.pow, hypot: Math.hypot, fact: factorial,
    sum: (...a) => a.reduce((s, x) => s + x, 0), avg: (...a) => a.reduce((s, x) => s + x, 0) / a.length,
  };
};
const CONSTANTS = { pi: Math.PI, π: Math.PI, e: Math.E, tau: Math.PI * 2 };

const tokens = text => {
  const out = [], re = /\s*(?:((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)|(\*\*|[-+*/^%!(),=×÷−√])|([A-Za-zπ_][A-Za-z0-9_]*)|(\S))/y;
  const source = text.replace(/\s+$/, '');
  let m;
  while (re.lastIndex < source.length && (m = re.exec(source))) {
    if (m[4]) throw new Error(`“${m[4]}” is not something this calculator understands.`);
    if (m[1]) out.push({ n: Number(m[1]) });
    else if (m[2]) out.push({ op: { '×': '*', '÷': '/', '−': '-', '**': '^' }[m[2]] || m[2] });
    else out.push({ name: m[3] });
  }
  return out;
};

// evaluate('2 + 3 * x', { vars: { x: 4 }, mode: 'deg' })
export function evaluate(text, { vars = {}, mode = 'rad' } = {}) {
  const list = tokens(text), fns = functions(mode);
  let at = 0, depth = 0;
  const peek = () => list[at];
  const eat = op => list[at]?.op === op ? (at++, true) : false;
  const need = op => { if (!eat(op)) throw new Error(`There is a missing “${op}”.`); };

  const expr = () => {
    if (++depth > 200) throw new Error('That is nested too deeply.');
    let v = term();
    for (;;) {
      if (eat('+')) v += term();
      else if (eat('-')) v -= term();
      else { depth--; return v; }
    }
  };
  const term = () => {
    let v = unary();
    for (;;) {
      const t = peek();
      if (eat('*')) v *= unary();
      else if (eat('/')) v /= unary();
      else if (t?.name === 'mod') { at++; v %= unary(); }
      // 2pi and 3(4+1) multiply without a sign.
      else if (t && (t.op === '(' || t.op === '√' || (t.name && t.name !== 'mod'))) v *= unary();
      else return v;
    }
  };
  const unary = () => {
    if (eat('-')) return -unary();
    if (eat('+')) return unary();
    if (eat('√')) return Math.sqrt(unary());
    return power();
  };
  const power = () => {
    const base = postfix();
    return eat('^') ? base ** unary() : base;
  };
  const postfix = () => {
    let v = primary();
    for (;;) {
      if (eat('!')) v = factorial(v);
      else if (eat('%')) v /= 100;
      else return v;
    }
  };
  const primary = () => {
    const t = list[at++];
    if (!t) throw new Error('The sum ends too soon.');
    if (t.n !== undefined) return t.n;
    if (t.op === '(') { const v = expr(); if (peek()) need(')'); return v; }
    if (t.name) {
      if (Object.hasOwn(fns, t.name)) {
        need('(');
        const args = [expr()];
        while (eat(',')) args.push(expr());
        if (peek()) need(')');
        return fns[t.name](...args);
      }
      if (Object.hasOwn(vars, t.name)) return vars[t.name];
      if (Object.hasOwn(CONSTANTS, t.name)) return CONSTANTS[t.name];
      throw new Error(`“${t.name}” has no value yet.`);
    }
    throw new Error(`“${t.op}” is in an unexpected place.`);
  };

  if (!list.length) throw new Error('Type a sum first.');
  const value = expr();
  if (at < list.length) throw new Error(`“${list[at].op ?? list[at].name ?? list[at].n}” is in an unexpected place.`);
  if (Number.isNaN(value)) throw new Error('That has no real answer.');
  return value;
}

export const isReserved = name => Object.hasOwn(functions('rad'), name) || Object.hasOwn(CONSTANTS, name) || name === 'mod';

// Shows a result without the tail that binary fractions leave behind.
export const show = (n, style = 'normal', places = 4) => {
  if (!Number.isFinite(n)) return n > 0 ? 'Too large' : n < 0 ? '-Too large' : '—';
  if (style === 'fixed') return n.toFixed(places);
  if (style === 'sci') return n.toExponential(places);
  return String(Number(n.toPrecision(12)));
};
