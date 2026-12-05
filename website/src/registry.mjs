// The one list every page is built from. A tool appears here only when it works.
// Tools live in assets/js/kits/*.js; each file exports an array and is picked up automatically.
import fs from 'node:fs';

export const categories = [
  { id: 'images', name: 'Images', hue: 'lake', icon: 'image', blurb: 'Convert, resize, filter and clean up pictures.' },
  { id: 'pdf', name: 'PDF', hue: 'brick', icon: 'file-text', blurb: 'Join, split, stamp and inspect PDF files.' },
  { id: 'data', name: 'Data', hue: 'leaf', icon: 'table', blurb: 'Work with CSV, JSON and lists of numbers.' },
  { id: 'developer', name: 'Developer', hue: 'iris', icon: 'code', blurb: 'Encoders, formatters, converters and references.' },
  { id: 'text', name: 'Text and writing', hue: 'ochre', icon: 'type', blurb: 'Count, clean, compare and restyle writing.' },
  { id: 'design', name: 'Design and CSS', hue: 'mulberry', icon: 'palette', blurb: 'Colours, CSS effects, patterns and type sizes.' },
  { id: 'files', name: 'Files', hue: 'pine', icon: 'folder', blurb: 'Pack, rename, compare and look inside files.' },
  { id: 'utilities', name: 'Calculators and everyday', hue: 'clay', icon: 'calculator', blurb: 'Money, units, dates, codes and timers.' },
  { id: 'business', name: 'Business', hue: 'indigo', icon: 'briefcase-business', blurb: 'Invoices, margins and campaign numbers.' },
  { id: 'social', name: 'Social media', hue: 'rose', icon: 'megaphone', blurb: 'Post images in the right sizes and tidy captions.' },
  { id: 'security', name: 'Privacy and security', hue: 'slate', icon: 'lock', blurb: 'Passwords, keys, encryption and hidden details.' },
  { id: 'media', name: 'Audio and video', hue: 'plum', icon: 'clapperboard', blurb: 'Trim, record, convert and inspect sound and video.' },
];

const dir = new URL('./assets/js/kits/', import.meta.url);
const found = [];
for (const file of fs.readdirSync(dir).sort()) {
  const kit = file.replace(/\.js$/, '');
  const list = (await import(new URL(file, dir))).default;
  if (!Array.isArray(list)) continue; // shared helpers
  for (const t of list) found.push({ accept: null, keywords: '', ...t, kit });
}

const seen = new Set();
for (const t of found) {
  if (seen.has(t.id)) throw new Error(`Two tools are called ${t.id}`);
  if (!categories.some(c => c.id === t.cat)) throw new Error(`${t.id}: unknown category ${t.cat}`);
  seen.add(t.id);
}

const order = new Map(categories.map((c, i) => [c.id, i]));
export const tools = found.sort((a, b) => order.get(a.cat) - order.get(b.cat));
export const toolsIn = cat => tools.filter(t => t.cat === cat);
export const liveCategories = categories.filter(c => toolsIn(c.id).length);
