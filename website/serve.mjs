// Local preview of dist/ with the same headers Vercel will send.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname).replace(/%20/g, ' ');
const dist = path.join(here, 'dist');
const rules = JSON.parse(fs.readFileSync(path.join(here, 'vercel.json'))).headers.map(r => ({ test: new RegExp(`^${r.source}$`), headers: Object.fromEntries(r.headers.map(h => [h.key, h.value])) }));
const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml', ttf: 'font/ttf', woff2: 'font/woff2', wasm: 'application/wasm', gz: 'application/gzip', txt: 'text/plain; charset=utf-8' };
const port = Number(process.env.PORT || 4321);

http.createServer(async (req, res) => {
  // The online translator's helper, answered here the way the host would.
  if (/^\/api\/translate\/?$/.test(new URL(req.url, 'http://x').pathname)) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const { default: handler } = await import('./api/translate.js');
    const body = Buffer.concat(chunks);
    const answer = await handler.fetch(new Request(`http://${req.headers.host}/api/translate`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }));
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    return res.end(Buffer.from(await answer.arrayBuffer()));
  }
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(dist, rel);
  if (!file.startsWith(dist)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    if (!rel.endsWith('/')) { res.writeHead(308, { Location: rel + '/' }); return res.end(); }
    file = path.join(file, 'index.html');
  }
  let status = 200;
  if (!fs.existsSync(file)) { file = path.join(dist, '404.html'); status = 404; }
  const headers = Object.assign({}, ...rules.filter(r => r.test.test(rel)).map(r => r.headers));
  res.writeHead(status, { ...headers, 'Content-Type': types[file.split('.').pop()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`Preview on http://localhost:${port}`));
