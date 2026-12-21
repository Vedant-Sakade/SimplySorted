// Matching for every search box: the typed word, or another everyday word for the same thing.
const SAME = ['photo picture image', 'shrink compress smaller reduce', 'join merge combine', 'remove erase delete', 'trim cut', 'colour color', 'sound audio'].map(g => g.split(' '));
const ALSO = new Map([['bg', 'background'], ['pic', 'photo picture image'], ['remover', 'remove'], ['movie', 'video']]);

const forms = word => {
  const one = word.length > 3 ? word.replace(/s$/, '') : word;
  return [word, one, ...(SAME.find(g => g.includes(one)) || []), ...(ALSO.get(one)?.split(' ') || [])];
};
export const words = query => query.toLowerCase().split(/\s+/).filter(Boolean);
export const matches = (typed, text) => typed.every(w => forms(w).some(f => text.includes(f)));

// Best first. A word in the name counts for more than one found through another word.
export function rank(tools, query, favorites = []) {
  const typed = words(query), whole = typed.join(' ');
  const hits = tools.map(t => {
    const name = t.name.toLowerCase();
    if (!matches(typed, `${name} ${t.id.replace(/-/g, ' ')} ${t.catName} ${t.desc} ${t.keywords}`.toLowerCase())) return null;
    const exact = name === whole ? 40 : whole && name.startsWith(whole) ? 12 : 0;
    const named = typed.reduce((n, w) => n + (name.includes(w) ? 4 : forms(w).some(f => name.includes(f)) ? 3 : 0), 0);
    return { t, score: exact + named + (favorites.includes(t.id) ? 3 : 0) - name.length / 100 };
  }).filter(Boolean);
  if (typed.length || favorites.length) hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, 40).map(h => h.t);
}
