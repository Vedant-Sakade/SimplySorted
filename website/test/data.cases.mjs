export default async ({ test, call, assert }) => {
  const is = (name, id, given, check) => test(`${id}: ${name}`, async () => check(await call(id, given)));
  const eq = (name, id, given, want) => is(name, id, given, out => assert.equal(typeof out === 'string' ? out : out.text, want));
  const fails = (name, id, given, message) => test(`${id}: ${name}`, () => assert.rejects(async () => call(id, given), message));
  const row = (out, label) => out.rows.find(r => r[0] === label)?.[1];
  const quoted = 'a,b\n"x, ""y""\nz",2';

  await is('quotes and line breaks survive', 'csv-to-json', { text: quoted }, o => assert.deepEqual(JSON.parse(o.text), [{ a: 'x, "y"\nz', b: 2 }]));
  await is('codes stay text', 'csv-to-json', { text: 'zip,n\n007,12345678901234567890' }, o => assert.deepEqual(JSON.parse(o.text), [{ zip: '007', n: '12345678901234567890' }]));
  await is('semicolons are detected', 'csv-to-json', { text: 'a;b\n1;2', types: false }, o => assert.deepEqual(JSON.parse(o.text), [{ a: '1', b: '2' }]));
  await eq('nested to columns', 'json-to-csv', { text: '[{"a":1,"b":{"c":"x,y"}},{"a":2,"d":[1,2]}]' }, 'a,b.c,d[0],d[1]\n1,"x,y",,\n2,,1,2');
  await eq('there and back', 'tsv-to-csv', { text: 'a\tb\n1,5\t"q"' }, 'a,b\n"1,5",q');
  await eq('to tabs', 'csv-to-tsv', { text: 'a,b\n"1,5",2' }, 'a\tb\n1,5\t2');
  await eq('pick separator', 'csv-delimiter-converter', { text: 'a|b\n1|2', to: ';' }, 'a;b\n1;2');
  await is('validator finds rows', 'csv-validator', { text: 'a,b\n1\n1,2,3' }, o => assert.deepEqual(o.table.rows.map(r => r[0]), [2, 3]));
  await is('validator accepts', 'csv-validator', { text: 'a,b\n1,2' }, o => assert.equal(o.headline[0], 'Valid'));
  await is('unclosed quote', 'csv-validator', { text: 'a,b\n1,"2\n3,4' }, o => assert.ok(o.table.rows.some(r => r[0] === 2 && /never closed/.test(r[1]))));
  await eq('aligned', 'csv-formatter', { text: 'ab,c\n1,2', style: 'aligned' }, 'ab  c\n1   2');
  await eq('clean', 'csv-cleaner', { text: ' a ,b,\n1,2,\n,,\n1,2,' }, 'a,b\n1,2');
  await eq('unique rows', 'csv-duplicates', { text: 'a,b\n1,x\n1,x\n2,x' }, 'a,b\n1,x\n2,x');
  await eq('unique by column', 'csv-duplicates', { text: 'a,b\n1,x\n2,X', by: 'b', nocase: true }, 'a,b\n1,x');
  await eq('fill', 'csv-missing', { text: 'a,b\n1,\nN/A,2', action: 'fill', fill: '0' }, 'a,b\n1,0\n0,2');
  await eq('split', 'csv-split-column', { text: 'n,z\nAsha Rao,1\nBo,2', column: 'n', at: ' ' }, 'n_1,n_2,z\nAsha,Rao,1\nBo,,2');
  await eq('merge', 'csv-merge-columns', { text: 'first,mid,last\nA,,C', columns: 'first,mid,last', name: 'all', with: ' ' }, 'all\nA C');
  await eq('filter and sort', 'csv-sort-filter', { text: 'n,score\na,5\nb,100\nc,80', column: 'score', op: 'more', value: '9', by: 'score', down: false }, 'n,score\nc,80\nb,100');
  await fails('unknown column', 'csv-sort-filter', { column: 'nope' }, /no column called/);
  await is('profile', 'csv-analyzer', { text: 'n,s\na,2\na,4\n,6' }, o => { assert.deepEqual(o.table.rows[1].slice(1), ['number', 3, 0, 3, '2', '6', '4']); assert.equal(o.table.rows[0][3], 1); });
  await is('chart bars', 'csv-chart', {}, o => assert.equal((o.svg.match(/<rect /g) || []).length, 6));
  await is('chart pie', 'csv-chart', { text: 'a,b\n<x>,1\ny,3', kind: 'pie' }, o => { assert.match(o.svg, /&lt;x&gt; \(25\.0%\)/); });
  await is('workbench', 'csv-studio', { search: 'ben', keep: 'score,name', as: 'json' }, o => assert.deepEqual(JSON.parse(o.text), [{ score: 78, name: 'Ben' }, { score: 78, name: 'Ben' }]));

  await eq('format', 'json-formatter', { text: '{"b":1,"a":[true]}', sort: true }, '{\n  "a": [\n    true\n  ],\n  "b": 1\n}');
  await is('says where', 'json-validator', { text: '{\n  "a": 1,\n}' }, o => { assert.equal(o.headline[0], 'Not valid'); assert.match(o.headline[1], /Line 3, column 1: there is a comma/); });
  await fails('single quotes', 'json-formatter', { text: "{'a':1}" }, /double quotes/);
  await fails('extra text', 'json-formatter', { text: '{} x' }, /extra text/);
  await is('schema', 'json-schema', { text: '{"a":[{"x":1},{"x":1.5,"y":"s"}]}' }, o => { const s = JSON.parse(o.text).properties.a.items; assert.deepEqual(s.required, ['x']); assert.equal(s.properties.x.type, 'number'); assert.equal(s.properties.y.type, 'string'); });
  await is('mixed list schema', 'json-schema', { text: '[1,"a",2]' }, o => assert.deepEqual(JSON.parse(o.text).items, { anyOf: [{ type: 'integer' }, { type: 'string' }] }));
  await is('diff', 'json-diff', { a: '{"a":1,"b":[1,2],"c":0}', b: '{"a":2,"b":[1],"d":0}' }, o => assert.deepEqual(o.table.rows.map(r => r.slice(0, 2).join(' ')).sort(), ['Added $.d', 'Changed $.a', 'Removed $.b[1]', 'Removed $.c']));
  await is('flatten view', 'json-studio', { text: '{"a":{"b.c":[1]}}', do: 'flat' }, o => assert.deepEqual(JSON.parse(o.text), { 'a["b.c"][0]': 1 }));

  await is('basic numbers', 'statistics-calculator', { text: '1 2 2 3 4' }, o => { assert.equal(o.headline[0], '2.4'); assert.equal(row(o, 'Median'), '2'); assert.equal(row(o, 'Mode'), '2'); });
  await is('textbook deviation', 'standard-deviation', { text: '2,4,4,4,5,5,7,9', kind: 'all' }, o => assert.equal(o.headline[0], '2'));
  await is('percentile', 'percentile-calculator', { text: '1 2 3 4', p: 50, value: 2 }, o => { assert.equal(o.headline[0], '2.5'); assert.equal(o.rows[0][1], '50%'); });
  await fails('words are not numbers', 'statistics-calculator', { text: '1 two' }, /not numbers: two/);
};
