// Prosty serwer plików do uruchomienia lokalnego: npm start → http://localhost:8080
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

/** prefix '/quiz/' udaje GitHub Pages, gdzie strona nie leży w katalogu głównym. */
export const serve = (port, prefix = '/') => new Promise((ok) => {
  const s = createServer(async (req, res) => {
    try {
      const full = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (!full.startsWith(prefix)) throw new Error('poza stroną');
      const path = normalize(full.slice(prefix.length - 1)).replace(/\/$/, '/index.html');
      const data = await readFile(join(ROOT, path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(data);
    } catch { res.writeHead(404).end(); }
  }).listen(port, '127.0.0.1', () => ok(s));
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serve(8080);
  console.log('http://localhost:8080');
}
