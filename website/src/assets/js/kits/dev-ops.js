// Developer tools: Git, version numbers, network addresses and file permissions.
import { tool, textTool, area, line, num, range, sel, check, whole, lines } from './f.js';

const dev = (id, icon, name, desc, more) => tool(id, 'developer', icon, name, desc, more);

/* Git */
const GIT = [
  ['Start', 'git init', 'Make this folder a repository.'], ['Start', 'git clone <url>', 'Copy a repository to your machine.'], ['Setup', 'git config --global user.name "Name"', 'Set the name on your commits.'], ['Setup', 'git config --global user.email "you@example.com"', 'Set the email on your commits.'],
  ['Look', 'git status', 'See what has changed.'], ['Look', 'git diff', 'Changes not yet staged.'], ['Look', 'git diff --staged', 'Changes ready to commit.'], ['Look', 'git log --oneline --graph --all', 'History as a compact drawing.'], ['Look', 'git show <commit>', 'What one commit changed.'], ['Look', 'git blame <file>', 'Who last changed each line.'],
  ['Save', 'git add <file>', 'Stage a file.'], ['Save', 'git add -p', 'Stage change by change.'], ['Save', 'git commit -m "message"', 'Record the staged changes.'], ['Save', 'git commit --amend', 'Rewrite the last commit.'],
  ['Branch', 'git branch', 'List branches.'], ['Branch', 'git switch -c <name>', 'Make a branch and move to it.'], ['Branch', 'git switch <name>', 'Move to a branch.'], ['Branch', 'git merge <branch>', 'Bring a branch into this one.'], ['Branch', 'git rebase <branch>', 'Replay your commits on top of a branch.'], ['Branch', 'git branch -d <name>', 'Delete a merged branch.'], ['Branch', 'git cherry-pick <commit>', 'Copy one commit here.'],
  ['Share', 'git remote -v', 'List remote repositories.'], ['Share', 'git fetch', 'Download news without merging.'], ['Share', 'git pull --rebase', 'Update and keep a straight history.'], ['Share', 'git push -u origin <branch>', 'Publish a new branch.'], ['Share', 'git push --force-with-lease', 'Overwrite the remote only if nobody else pushed.'],
  ['Undo', 'git restore <file>', 'Throw away unstaged changes to a file. They cannot be recovered.'], ['Undo', 'git restore --staged <file>', 'Unstage but keep the change.'], ['Undo', 'git revert <commit>', 'Add a commit that undoes another.'], ['Undo', 'git reset --soft HEAD~1', 'Undo the last commit, keep changes staged.'], ['Undo', 'git reset --hard <commit>', 'Move back and discard changes. Uncommitted work is lost.'], ['Undo', 'git reflog', 'Find commits you thought were lost.'],
  ['Shelve', 'git stash', 'Put changes aside.'], ['Shelve', 'git stash pop', 'Bring them back.'], ['Tags', 'git tag -a v1.0.0 -m "release"', 'Mark a release.'], ['Tags', 'git push --tags', 'Publish tags.'], ['Search', 'git grep <text>', 'Search tracked files.'], ['Search', 'git log -S <text>', 'Find commits that added or removed a string.'], ['Search', 'git bisect start', 'Hunt for the commit that broke something.'], ['Tidy', 'git clean -n', 'Preview which untracked files would be removed.'],
];
const IGNORE = {
  macOS: '.DS_Store\n.AppleDouble\n._*', Windows: 'Thumbs.db\nDesktop.ini\n$RECYCLE.BIN/', Linux: '*~\n.directory\n.Trash-*',
  'Node.js': 'node_modules/\nnpm-debug.log*\nyarn-error.log\n.pnpm-store/\ncoverage/', Python: '__pycache__/\n*.py[cod]\n.venv/\nvenv/\n.pytest_cache/\n*.egg-info/\ndist/\nbuild/',
  Java: '*.class\n*.jar\n*.war\ntarget/\n.gradle/\nbuild/', Swift: '.build/\nDerivedData/\n*.xcuserstate\nxcuserdata/\n*.ipa', Go: 'bin/\n*.test\n*.out\nvendor/', Rust: 'target/\n**/*.rs.bk',
  'C and C++': '*.o\n*.obj\n*.so\n*.dylib\n*.dll\n*.exe\n*.a', PHP: 'vendor/\n.phpunit.result.cache', Ruby: '*.gem\n.bundle/\nvendor/bundle/\nlog/\ntmp/', '.NET': 'bin/\nobj/\n*.user\n.vs/',
  'Next.js': '.next/\nout/\n.vercel/\nnext-env.d.ts', 'Web build': 'dist/\nbuild/\n.cache/\n.parcel-cache/', Terraform: '.terraform/\n*.tfstate\n*.tfstate.*\n*.tfvars',
  'VS Code': '.vscode/*\n!.vscode/settings.json\n!.vscode/extensions.json', JetBrains: '.idea/\n*.iml', 'Secrets and logs': '.env\n.env.*\n!.env.example\n*.pem\n*.key\n*.log',
};
export const slugBranch = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9._-]+/g, '-').replace(/\.{2,}/g, '.').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '').replace(/\.lock$/, '-lock');

export function readGithub(input) {
  let s = input.trim().replace(/^git\+/, '');
  const ssh = s.match(/^(?:ssh:\/\/)?git@github\.com[:/](.+)$/i);
  if (ssh) s = `https://github.com/${ssh[1]}`;
  else if (/^[\w.-]+\/[\w.-]+$/.test(s) && !s.startsWith('github.com')) s = `https://github.com/${s}`;
  else if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`;
  let u; try { u = new URL(s); } catch { throw new Error('That is not an address I can read.'); }
  if (!/^(www\.)?github\.com$/i.test(u.hostname) && u.hostname !== 'raw.githubusercontent.com') throw new Error('That is not a GitHub address.');
  const p = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (p.length < 2) { if (p.length === 1) return { owner: p[0], rows: [['Account', p[0]]] }; throw new Error('The address needs an owner and a repository.'); }
  const owner = p[0], repo = p[1].replace(/\.git$/, '');
  const rows = [['Owner', owner], ['Repository', repo]];
  if (u.hostname === 'raw.githubusercontent.com') rows.push(['Raw file', p.slice(2).join('/')]);
  else if (p[2] === 'issues' || p[2] === 'pull' || p[2] === 'discussions') { if (p[3]) rows.push([p[2] === 'pull' ? 'Pull request' : p[2] === 'issues' ? 'Issue' : 'Discussion', `#${p[3]}`]); }
  else if (p[2] === 'blob' || p[2] === 'tree') { rows.push(['Branch, tag or commit', p[3] ?? '']); if (p[4]) rows.push([p[2] === 'blob' ? 'File' : 'Folder', p.slice(4).join('/')]); const m = u.hash.match(/^#L(\d+)(?:-L(\d+))?/); if (m) rows.push(['Lines', m[2] ? `${m[1]} to ${m[2]}` : m[1]]); }
  else if (p[2] === 'commit') rows.push(['Commit', p[3] ?? '']);
  else if (p[2] === 'releases' && p[3] === 'tag') rows.push(['Release tag', p[4]]);
  else if (p[2]) rows.push(['Page', p.slice(2).join('/')]);
  rows.push(['Web', `https://github.com/${owner}/${repo}`], ['Clone with HTTPS', `https://github.com/${owner}/${repo}.git`], ['Clone with SSH', `git@github.com:${owner}/${repo}.git`], ['GitHub CLI', `gh repo clone ${owner}/${repo}`]);
  return { owner, repo, rows };
}

/* versions */
const SEMVER = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
export function semver(text) {
  const m = text.trim().match(SEMVER);
  if (!m) throw new Error(`“${text.trim()}” is not a semantic version such as 1.4.2 or 2.0.0-beta.1.`);
  return { major: BigInt(m[1]), minor: BigInt(m[2]), patch: BigInt(m[3]), pre: m[4]?.split('.') ?? [], build: m[5] ?? '' };
}
export function compareSemver(a, b) {
  for (const k of ['major', 'minor', 'patch']) if (a[k] !== b[k]) return a[k] > b[k] ? 1 : -1;
  if (!a.pre.length || !b.pre.length) return a.pre.length === b.pre.length ? 0 : a.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === undefined) return -1; if (y === undefined) return 1;
    if (x === y) continue;
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    if (nx && ny) return BigInt(x) > BigInt(y) ? 1 : -1;
    if (nx !== ny) return nx ? -1 : 1;
    return x > y ? 1 : -1;
  }
  return 0;
}
export function bump(v, part, id = 'beta') {
  const core = (a, b, c) => `${a}.${b}.${c}`, pre = v.pre.length > 0;
  if (part === 'major') return pre && v.minor === 0n && v.patch === 0n ? core(v.major, 0, 0) : core(v.major + 1n, 0, 0);
  if (part === 'minor') return pre && v.patch === 0n ? core(v.major, v.minor, 0) : core(v.major, v.minor + 1n, 0);
  if (part === 'patch') return pre ? core(v.major, v.minor, v.patch) : core(v.major, v.minor, v.patch + 1n);
  if (!pre) return `${core(v.major, v.minor, v.patch + 1n)}-${id}.0`;
  const next = [...v.pre], i = next.map(x => /^\d+$/.test(x)).lastIndexOf(true);
  if (i < 0) next.push('0'); else next[i] = String(BigInt(next[i]) + 1n);
  return `${core(v.major, v.minor, v.patch)}-${next.join('.')}`;
}

/* IPv4 */
export function ip4(text) {
  const p = text.trim().split('.');
  if (p.length !== 4 || p.some(x => !/^(0|[1-9]\d{0,2})$/.test(x) || Number(x) > 255)) throw new Error(`“${text.trim()}” is not an IPv4 address such as 192.168.1.10.`);
  return p.reduce((n, x) => n * 256 + Number(x), 0);
}
export const dotted = n => [24, 16, 8, 0].map(s => (n / 2 ** s) & 255).join('.');
export function cidr(text) {
  const [address, bits, extra] = text.trim().split('/');
  if (bits === undefined || extra !== undefined) throw new Error('Write the network as address/bits, such as 192.168.1.0/24.');
  let prefix = Number(bits);
  if (bits.includes('.')) { const m = ip4(bits); prefix = m.toString(2).padStart(32, '0').indexOf('0'); if (prefix < 0) prefix = 32; if (m !== maskOf(prefix)) throw new Error('That mask has gaps in it.'); }
  else if (!/^\d+$/.test(bits) || prefix > 32) throw new Error('The number after / runs from 0 to 32.');
  const ip = ip4(address), size = 2 ** (32 - prefix), network = Math.floor(ip / size) * size;
  return { ip, prefix, size, network, broadcast: network + size - 1 };
}
const maskOf = prefix => 2 ** 32 - 2 ** (32 - prefix);
const kindOf = n => { const inside = (a, bits) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(ip4(a) / 2 ** (32 - bits)); return inside('10.0.0.0', 8) || inside('172.16.0.0', 12) || inside('192.168.0.0', 16) ? 'Private' : inside('127.0.0.0', 8) ? 'This computer (loopback)' : inside('169.254.0.0', 16) ? 'Link local' : inside('100.64.0.0', 10) ? 'Carrier shared' : inside('224.0.0.0', 4) ? 'Multicast' : inside('0.0.0.0', 8) || inside('240.0.0.0', 4) ? 'Reserved' : inside('192.0.2.0', 24) || inside('198.51.100.0', 24) || inside('203.0.113.0', 24) ? 'Documentation' : 'Public'; };
export function subnetRows(text) {
  const c = cidr(text);
  const first = c.prefix >= 31 ? c.network : c.network + 1, last = c.prefix >= 31 ? c.broadcast : c.broadcast - 1;
  return [['Network', `${dotted(c.network)}/${c.prefix}`], ['Mask', dotted(maskOf(c.prefix))], ['Wildcard', dotted(c.size - 1)], ['First usable', dotted(first)], ['Last usable', dotted(last)], [c.prefix >= 31 ? 'Second address' : 'Broadcast', dotted(c.broadcast)], ['Addresses', c.size.toLocaleString('en-US')], ['Usable hosts', (c.prefix >= 31 ? c.size : c.size - 2).toLocaleString('en-US')], ['Kind', kindOf(c.network)]];
}
export function rangeToCidr(from, to) {
  let a = ip4(from); const b = ip4(to);
  if (a > b) throw new Error('The first address comes after the last.');
  const out = [];
  while (a <= b) {
    let size = 1;
    while (size < 2 ** 32 && a % (size * 2) === 0 && a + size * 2 - 1 <= b) size *= 2;
    out.push(`${dotted(a)}/${32 - Math.log2(size)}`);
    a += size;
  }
  return out;
}

/* IPv6 */
export function ip6(text) {
  let s = text.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const v4 = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) { const n = ip4(v4[2]); s = `${v4[1]}${Math.floor(n / 65536).toString(16)}:${(n % 65536).toString(16)}`; }
  const bad = () => new Error(`“${text.trim()}” is not an IPv6 address.`);
  const halves = s.split('::');
  if (halves.length > 2) throw bad();
  const groups = h => h ? h.split(':') : [];
  const head = groups(halves[0]), tail = groups(halves[1] ?? '');
  const gap = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : gap < 1) throw bad();
  const all = [...head, ...Array(halves.length === 2 ? gap : 0).fill('0'), ...tail];
  if (all.some(g => !/^[0-9a-f]{1,4}$/.test(g))) throw bad();
  return all.reduce((n, g) => (n << 16n) | BigInt(parseInt(g, 16)), 0n);
}
const groups6 = n => Array.from({ length: 8 }, (_, i) => ((n >> BigInt(112 - i * 16)) & 0xffffn).toString(16));
export const long6 = n => groups6(n).map(g => g.padStart(4, '0')).join(':');
export function short6(n) {
  if (n >> 32n === 0xffffn) return `::ffff:${dotted(Number(n & 0xffffffffn))}`;
  const g = groups6(n);
  let best = [-1, 1];
  for (let i = 0; i < 8; i++) { let j = i; while (j < 8 && g[j] === '0') j++; if (j - i > best[1]) best = [i, j - i]; if (j > i) i = j - 1; }
  return best[0] < 0 ? g.join(':') : `${g.slice(0, best[0]).join(':')}::${g.slice(best[0] + best[1]).join(':')}`;
}
const kind6 = n => n === 1n ? 'This computer (loopback)' : n === 0n ? 'Unspecified' : n >> 118n === 0x3fan ? 'Link local' : n >> 121n === 0x7en ? 'Unique local (private)' : n >> 120n === 0xffn ? 'Multicast' : n >> 32n === 0xffffn ? 'IPv4 written as IPv6' : n >> 96n === 0x20010db8n ? 'Documentation' : n >> 125n === 1n ? 'Global' : 'Reserved';

/* permissions */
const WHO = ['owner', 'group', 'others'], CAN = [['r', 'read', 4], ['w', 'write', 2], ['x', 'run', 1]];
export function chmod(text) {
  const s = text.trim();
  if (/^[0-7]{3,4}$/.test(s)) return parseInt(s, 8);
  const m = s.replace(/^[-dlcbps](?=.{9}$)/, '').match(/^([r-])([w-])([xsS-])([r-])([w-])([xsS-])([r-])([w-])([xtT-])$/);
  if (!m) throw new Error('Write permissions as 755 or as rwxr-xr-x.');
  let n = 0;
  for (let i = 0; i < 9; i++) { const c = m[i + 1], bit = 1 << (8 - i); if (c === 'r' || c === 'w' || c === 'x' || c === 's' || c === 't') n |= bit; if ('sStT'.includes(c)) n |= i === 2 ? 0o4000 : i === 5 ? 0o2000 : 0o1000; }
  return n;
}
export const symbolic = n => WHO.map((_, i) => { const t = (n >> (6 - i * 3)) & 7; const special = n & [0o4000, 0o2000, 0o1000][i]; const x = special ? (t & 1 ? 'st'[i === 2 ? 1 : 0] : 'ST'[i === 2 ? 1 : 0]) : t & 1 ? 'x' : '-'; return `${t & 4 ? 'r' : '-'}${t & 2 ? 'w' : '-'}${x}`; }).join('');

export default [
  dev('git-commands', 'git-branch', 'Git command finder', 'Look up the Git command for the job in hand.', {
    fields: [line('q', 'What do you want to do?', '', { placeholder: 'undo, branch, push…', wide: true })], stack: true,
    run: ({ q }) => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); const rows = GIT.filter(r => w.every(x => r.join(' ').toLowerCase().includes(x))); return rows.length ? { table: { head: ['Area', 'Command', 'What it does'], rows, name: 'git.csv' } } : { note: 'Nothing matches that search.' }; },
  }),
  dev('gitignore-generator', 'eye-off', '.gitignore generator', 'Tick your tools and get a .gitignore file.', {
    fields: [...Object.keys(IGNORE).map(k => check(k, k, ['macOS', 'Node.js', 'Secrets and logs'].includes(k))), area('extra', 'Your own lines', '', { rows: 3 })], fileName: '.gitignore',
    run: v => { const blocks = Object.keys(IGNORE).filter(k => v[k]).map(k => `# ${k}\n${IGNORE[k]}`); if (v.extra.trim()) blocks.push(`# Mine\n${v.extra.trim()}`); return blocks.length ? { text: `${blocks.join('\n\n')}\n`, name: 'gitignore.txt', after: 'Rename the downloaded file to .gitignore.' } : { note: 'Tick at least one box.' }; },
  }),
  dev('conventional-commit', 'git-commit-horizontal', 'Commit message builder', 'Write a Conventional Commits message step by step.', {
    fields: [sel('type', 'Type', [['feat', 'feat: a new feature'], ['fix', 'fix: a bug fix'], ['docs', 'docs: documentation'], ['style', 'style: formatting only'], ['refactor', 'refactor: neither fix nor feature'], ['perf', 'perf: faster'], ['test', 'test: tests'], ['build', 'build: build or packages'], ['ci', 'ci: pipelines'], ['chore', 'chore: housekeeping'], ['revert', 'revert: undo']]), line('scope', 'Scope (optional)', 'search'), line('subject', 'Short summary', 'find tools by keyword', { wide: true }), area('body', 'Longer explanation (optional)', '', { rows: 4, prose: true }), line('issue', 'Closes issue (optional)', ''), check('breaking', 'This breaks something that used to work'), line('breaks', 'What breaks', '', { wide: true })],
    run: v => {
      const subject = v.subject.trim().replace(/\.$/, '');
      if (!subject) throw new Error('Write a short summary.');
      const head = `${v.type}${v.scope.trim() ? `(${v.scope.trim()})` : ''}${v.breaking ? '!' : ''}: ${subject}`;
      const wrap = p => p.replace(/(.{1,72})(\s+|$)/g, '$1\n').trimEnd();
      const parts = [head, ...(v.body.trim() ? [v.body.trim().split(/\n\n+/).map(wrap).join('\n\n')] : [])];
      const foot = [...(v.breaking ? [`BREAKING CHANGE: ${v.breaks.trim() || subject}`] : []), ...(v.issue.trim() ? [`Closes #${v.issue.trim().replace(/^#/, '')}`] : [])];
      if (foot.length) parts.push(foot.join('\n'));
      return { text: parts.join('\n\n'), note: head.length > 72 ? `The first line is ${head.length} characters. Aim for 72 or fewer.` : undefined, name: 'commit.txt' };
    },
  }),
  dev('git-branch-name', 'git-branch-plus', 'Branch name generator', 'Turn a task title into a tidy Git branch name.', {
    fields: [line('title', 'Task', 'Fix the search box on small screens!', { wide: true }), sel('prefix', 'Prefix', ['feature', 'fix', 'hotfix', 'chore', 'docs', 'release', ['', 'none']]), line('ticket', 'Ticket number (optional)', 'SS-42'), num('max', 'Longest length', 60)],
    run: v => { const words = slugBranch(v.title); if (!words) throw new Error('Write a task title with some letters in it.'); const ticket = v.ticket.trim().replace(/[^A-Za-z0-9-]+/g, '-'); let name = [ticket, words].filter(Boolean).join('-'); if (v.prefix) name = `${v.prefix}/${name}`; if (v.max >= 12 && name.length > v.max) name = name.slice(0, v.max).replace(/[-./]+[^-./]*$/, ''); return { text: name, after: `git switch -c ${name}` }; },
  }),
  dev('semver-calculator', 'arrow-up-1-0', 'Version bump calculator', 'See the next version number and compare two versions.', {
    fields: [line('version', 'Version', '1.4.2', { mono: true }), line('other', 'Compare with (optional)', '1.5.0-beta.2', { mono: true }), line('id', 'Pre-release label', 'beta')],
    run: v => { const a = semver(v.version); const rows = [['Next major', bump(a, 'major')], ['Next minor', bump(a, 'minor')], ['Next patch', bump(a, 'patch')], ['Next pre-release', bump(a, 'pre', v.id.replace(/[^0-9A-Za-z-]/g, '') || 'beta')]]; if (v.other.trim()) { const c = compareSemver(a, semver(v.other)); rows.push(['Comparison', `${v.version.trim()} is ${c < 0 ? 'older than' : c > 0 ? 'newer than' : 'equal in order to'} ${v.other.trim()}`]); } return { rows }; },
  }),
  textTool('semver-parser', 'developer', 'list-ordered', 'Version parser and sorter', 'Check version numbers and put them in release order.', '1.10.0\n1.2.0\n2.0.0-rc.1\n2.0.0\n1.2.0-alpha+build.5\nv0.9', s => {
    const good = [], bad = [];
    for (const l of lines(s).map(x => x.trim()).filter(Boolean)) { try { good.push([l, semver(l)]); } catch { bad.push(l); } }
    good.sort((a, b) => compareSemver(a[1], b[1]));
    return { rows: [['Valid', good.length], ...(bad.length ? [['Not semantic versions', bad.join(', ')]] : [])], table: good.length ? { head: ['Oldest first', 'Major', 'Minor', 'Patch', 'Pre-release', 'Build'], rows: good.map(([l, v]) => [l, String(v.major), String(v.minor), String(v.patch), v.pre.join('.'), v.build]), name: 'versions.csv' } : undefined };
  }, { label: 'Versions, one per line' }),
  dev('github-url-parser', 'folder-git-2', 'GitHub URL parser', 'Pull owner, repository, branch and file out of a GitHub link.', {
    fields: [line('url', 'GitHub link or owner/repo', 'https://github.com/octocat/Hello-World/blob/main/README.md#L1-L4', { wide: true, mono: true })],
    run: v => { const r = readGithub(v.url); return { rows: r.rows }; },
  }),

  dev('subnet-calculator', 'network', 'Subnet calculator', 'Network, mask, host range and size from CIDR notation.', {
    fields: [line('cidr', 'Network in CIDR form', '192.168.10.77/26', { mono: true, wide: true })],
    run: v => ({ rows: subnetRows(v.cidr) }),
  }),
  dev('cidr-splitter', 'split', 'CIDR splitter', 'Cut a network into equal smaller networks.', {
    fields: [line('cidr', 'Network', '10.0.0.0/22', { mono: true }), range('prefix', 'New prefix length', 24, 0, 32)],
    run: v => { const c = cidr(v.cidr); whole(v.prefix, 'the new prefix', c.prefix, 32); const count = 2 ** (v.prefix - c.prefix); if (count > 4096) throw new Error('That makes more than 4,096 networks. Choose a smaller prefix.'); const size = 2 ** (32 - v.prefix); return { rows: [['Networks', count.toLocaleString('en-US')], ['Addresses in each', size.toLocaleString('en-US')]], table: { head: ['Network', 'First usable', 'Last usable'], rows: Array.from({ length: count }, (_, i) => { const n = c.network + i * size; return [`${dotted(n)}/${v.prefix}`, dotted(v.prefix >= 31 ? n : n + 1), dotted(v.prefix >= 31 ? n + size - 1 : n + size - 2)]; }), name: 'subnets.csv' } }; },
  }),
  dev('ip-range-to-cidr', 'arrow-right-to-line', 'IP range to CIDR', 'Cover a range of addresses with the fewest blocks.', {
    fields: [line('from', 'First address', '192.168.1.5', { mono: true }), line('to', 'Last address', '192.168.1.130', { mono: true })],
    run: v => { const out = rangeToCidr(v.from, v.to); return { rows: [['Blocks', out.length], ['Addresses', (ip4(v.to) - ip4(v.from) + 1).toLocaleString('en-US')]], text: out.join('\n'), name: 'cidr.txt' }; },
  }),
  dev('ipv6-calculator', 'network', 'IPv6 calculator', 'Shorten, expand and find the range of an IPv6 address.', {
    fields: [line('address', 'Address, with /prefix if you like', '2001:db8:0:0:0:ff00:42:8329/64', { mono: true, wide: true })],
    run: v => {
      const [a, p, extra] = v.address.trim().split('/');
      if (extra !== undefined || (p !== undefined && !(/^\d+$/.test(p) && +p <= 128))) throw new Error('The number after / runs from 0 to 128.');
      const n = ip6(a);
      const rows = [['Short form', short6(n)], ['Full form', long6(n)], ['Kind', kind6(n)]];
      if (p !== undefined) { const host = 128n - BigInt(p), first = (n >> host) << host, last = first | ((1n << host) - 1n); rows.push(['Network', `${short6(first)}/${p}`], ['First address', long6(first)], ['Last address', long6(last)], ['Addresses', host > 40n ? `2^${host}` : (1n << host).toLocaleString('en-US')]); }
      rows.push(['Reverse DNS name', `${long6(n).replace(/:/g, '').split('').reverse().join('.')}.ip6.arpa`]);
      return { rows };
    },
  }),
  dev('ip-converter', 'arrow-left-right', 'IP address converter', 'Show an IPv4 address as a number, hex, binary and IPv6.', {
    fields: [line('input', 'IPv4 address or number', '192.168.1.1', { mono: true, wide: true })],
    run: v => { const s = v.input.trim(); const n = /^\d+$/.test(s) ? Number(s) : /^0x[0-9a-f]+$/i.test(s) ? Number(s) : ip4(s); if (!(n >= 0 && n <= 4294967295)) throw new Error('IPv4 numbers run from 0 to 4,294,967,295.'); return { rows: [['Dotted', dotted(n)], ['Whole number', String(n)], ['Hexadecimal', `0x${n.toString(16).padStart(8, '0').toUpperCase()}`], ['Binary', n.toString(2).padStart(32, '0').match(/.{8}/g).join('.')], ['As IPv6', `::ffff:${dotted(n)}`], ['Reverse DNS name', `${dotted(n).split('.').reverse().join('.')}.in-addr.arpa`], ['Kind', kindOf(n)]] }; },
  }),
  dev('chmod-calculator', 'shield', 'chmod calculator', 'Work out Unix file permissions in numbers and letters.', {
    fields: [line('input', 'Permissions', '755', { mono: true, wide: true, placeholder: '755 or rwxr-xr-x' }), ...WHO.flatMap(w => CAN.map(c => check(`${w}-${c[0]}`, `${w[0].toUpperCase()}${w.slice(1)} can ${c[1]}`, w === 'owner' || c[0] !== 'w'))), line('file', 'File name', 'script.sh', { mono: true })],
    help: 'Type a value above, or use the tick boxes: whichever you changed last wins.',
    run: (v, ctx) => {
      const boxes = WHO.reduce((n, w, i) => n | CAN.reduce((m, c) => m | (v[`${w}-${c[0]}`] ? c[2] : 0), 0) << (6 - i * 3), 0);
      const typedNow = v.input !== chmodState.input, clicked = boxes !== chmodState.boxes;
      let n;
      if (clicked && !typedNow) { n = boxes | (chmodState.value & 0o7000); ctx.set('input', n.toString(8).padStart(3, '0')); }
      else { n = chmod(v.input); WHO.forEach((w, i) => CAN.forEach(c => ctx.set(`${w}-${c[0]}`, !!((n >> (6 - i * 3)) & c[2])))); }
      Object.assign(chmodState, { input: clicked && !typedNow ? n.toString(8).padStart(3, '0') : v.input, boxes: n & 0o777, value: n });
      const octal = n.toString(8).padStart(3, '0');
      return { headline: [octal, symbolic(n)], rows: WHO.map((w, i) => { const t = (n >> (6 - i * 3)) & 7; return [w[0].toUpperCase() + w.slice(1), CAN.filter(c => t & c[2]).map(c => c[1]).join(', ') || 'nothing']; }), text: `chmod ${octal} ${/^[\w./-]+$/.test(v.file) ? v.file : `'${v.file.replace(/'/g, "'\\''")}'`}`, note: n & 0o002 ? 'Anyone on the system could change this file.' : undefined };
    },
  }),
];

const chmodState = { input: '755', boxes: 0o755, value: 0o755 };
