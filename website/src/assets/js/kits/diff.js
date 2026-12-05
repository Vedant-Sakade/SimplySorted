// Line (or word) differences by longest common subsequence.
export function diff(a, b, same = (x, y) => x === y) {
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && same(a[start], b[start])) start++;
  while (endA > start && endB > start && same(a[endA - 1], b[endB - 1])) { endA--; endB--; }
  const x = a.slice(start, endA), y = b.slice(start, endB);
  if (x.length * y.length > 9e6) throw new Error('These two are too long and too different to compare here. Try smaller pieces.');
  const w = y.length + 1, table = new Uint32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      table[i * w + j] = same(x[i], y[j]) ? table[(i + 1) * w + j + 1] + 1 : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
  const out = a.slice(0, start).map(v => [' ', v]);
  for (let i = 0, j = 0; i < x.length || j < y.length;) {
    if (i < x.length && j < y.length && same(x[i], y[j])) { out.push([' ', x[i]]); i++; j++; }
    else if (i < x.length && (j >= y.length || table[(i + 1) * w + j] >= table[i * w + j + 1])) out.push(['-', x[i++]]);
    else out.push(['+', y[j++]]);
  }
  out.push(...a.slice(endA).map(v => [' ', v]));
  return out;
}

export function lineDiff(left, right, { ignoreCase = false, ignoreSpace = false } = {}) {
  const key = s => { let t = s; if (ignoreSpace) t = t.replace(/\s+/g, ' ').trim(); if (ignoreCase) t = t.toLowerCase(); return t; };
  const split = s => s === '' ? [] : s.replace(/\r\n?/g, '\n').split('\n');
  const parts = diff(split(left), split(right), (x, y) => key(x) === key(y));
  const added = parts.filter(p => p[0] === '+').length, removed = parts.filter(p => p[0] === '-').length;
  return {
    added, removed,
    rows: [['Lines added', added], ['Lines removed', removed], ['Lines unchanged', parts.length - added - removed]],
    note: added || removed ? undefined : 'The two are the same.',
    text: parts.map(([k, v]) => `${k} ${v}`).join('\n'),
    name: 'differences.diff',
  };
}
