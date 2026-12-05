// Everything the site remembers. All of it stays in this browser.
const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export const favorites = {
  list: () => read('ss.favorites', []),
  has: id => favorites.list().includes(id),
  toggle(id) { const l = favorites.list(); write('ss.favorites', l.includes(id) ? l.filter(x => x !== id) : [id, ...l]); return favorites.has(id); },
};

export const recent = {
  filesOn: () => read('ss.recentFiles', 'on') === 'on',
  setFiles(value) { write('ss.recentFiles', value); if (value === 'off') write('ss.files', []); },
  tools: () => read('ss.tools', []),
  files: () => read('ss.files', []),
  tool(id) { write('ss.tools', [{ id, at: Date.now() }, ...recent.tools().filter(t => t.id !== id)].slice(0, 20)); },
  addFiles(files, tool) {
    if (!recent.filesOn()) return;
    const fresh = [...files].slice(0, 20).map(f => ({ name: f.name, size: f.size, tool, at: Date.now() }));
    write('ss.files', [...fresh, ...recent.files().filter(o => !fresh.some(n => n.name === o.name && n.size === o.size))].slice(0, 40));
  },
  clear() { write('ss.tools', []); write('ss.files', []); },
};

// A dropped file is parked here so the tool page chosen next can pick it up.
const db = () => new Promise((res, rej) => {
  const r = indexedDB.open('simply-sorted', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('handoff');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const run = async (mode, fn) => {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('handoff', mode); const q = fn(t.objectStore('handoff'));
    t.oncomplete = () => { d.close(); res(q?.result); }; t.onerror = () => { d.close(); rej(t.error); };
  });
};
export const handoff = {
  put: (tool, files) => run('readwrite', s => s.put({ tool, files: [...files], at: Date.now() }, 'next')),
  async take(tool) {
    try {
      const v = await run('readonly', s => s.get('next'));
      if (!v) return null;
      await run('readwrite', s => s.delete('next'));
      return v.tool === tool && Date.now() - v.at < 60000 ? v.files : null;
    } catch { return null; }
  },
};

export async function eraseEverything() {
  try { Object.keys(localStorage).filter(k => k.startsWith('ss.')).forEach(k => localStorage.removeItem(k)); } catch {}
  await new Promise(res => { const r = indexedDB.deleteDatabase('simply-sorted'); r.onsuccess = r.onerror = r.onblocked = res; });
}
