// Runs the kit tools in Node: every tool with its starting values, then the expected answers
// in the *.cases.mjs files next to this one.   node test/run.mjs [filter]
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { tools } from '../src/registry.mjs';

const filter = process.argv[2] || '';
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const defaults = (def, given = {}) => Object.fromEntries((def.fields || []).map(f => {
  if (f.id in given) return [f.id, given[f.id]];
  if (f.type === 'file') return [f.id, f.multiple ? [] : null];
  let v = typeof f.value === 'function' ? f.value() : f.value;
  if (v === '' && f.type === 'date') v = today();
  if (v === '' && f.type === 'datetime-local') v = `${today()}T09:30`;
  if (f.type === 'num') v = v === '' ? NaN : Number(v);
  if (f.type === 'check') v = !!v;
  return [f.id, v];
}));
export const call = (id, given = {}) => {
  const def = tools.find(t => t.id === id);
  assert.ok(def, `no tool called ${id}`);
  return def.run(defaults(def, given), { step: async () => {}, set: () => {} });
};

const failures = [];
let ran = 0;
const test = async (name, fn) => {
  if (!name.includes(filter)) return;
  ran++;
  try { await fn(); } catch (error) { failures.push(`${name}: ${error.message.split('\n').slice(0, 6).join('\n    ')}`); }
};

const skipped = [];
for (const def of tools) {
  if (!def.run) continue;
  if (def.browserOnly || def.needsInput || def.fields?.some(f => f.type === 'file' && !f.optional)) { skipped.push(def.id); continue; }
  await test(`${def.id} starts`, async () => {
    const out = await call(def.id);
    assert.ok(out !== undefined && out !== null, 'returned nothing');
    if (typeof out === 'object') assert.ok(!out.error, out.error);
    assert.ok(!/\bundefined\b|\bNaN\b|\[object /.test(JSON.stringify({ ...out, html: undefined, text: typeof out === 'string' ? out : undefined })), `odd value in ${JSON.stringify(out).slice(0, 300)}`);
  });
}

const here = new URL('.', import.meta.url);
for (const file of fs.readdirSync(here).filter(f => f.endsWith('.cases.mjs')).sort()) {
  const { default: cases } = await import(new URL(file, here));
  await cases({ test, call, assert, tools });
}

console.log(`${ran - failures.length} of ${ran} checks passed; ${skipped.length} tools need a browser.`);
if (failures.length) { console.log(failures.map(f => `FAIL ${f}`).join('\n')); process.exit(1); }
