import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8000);
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/memory-core.mjs', ['memory-core.mjs', 'text/javascript; charset=utf-8']]
]);
const server = http.createServer(async (req, res) => {
  const route = (req.url || '/').split('?')[0];
  const entry = files.get(route);
  if (!entry || req.method !== 'GET') { res.writeHead(404); res.end('Not found'); return; }
  try {
    const data = await readFile(path.join(ROOT, entry[0]));
    res.writeHead(200, {'Content-Type':entry[1], 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(data);
  } catch { res.writeHead(500); res.end('Server error'); }
});
server.listen(PORT, '127.0.0.1', () => console.log(`ContextKeeper running at http://localhost:${PORT}`));
