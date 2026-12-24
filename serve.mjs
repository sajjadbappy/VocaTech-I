// Local preview of the static build. Never serve the repository or learner files.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const output = new URL('./pages-dist/', import.meta.url);
const files = new Map([
  ['/', 'text/html; charset=utf-8'], ['/sw.js', 'text/javascript; charset=utf-8'],
  ['/manifest.webmanifest', 'application/manifest+json'], ['/icon.svg', 'image/svg+xml'],
  ...[180, 192, 512].map(size => [`/icons/icon-${size}.png`, 'image/png'])
]);

export function preview(req, res) {
  let path = req.url.split('?')[0];
  if (path === '/index.html' || path === '/VocaTech%20I.html') path = '/';
  const type = files.get(path);
  if (!type) return res.writeHead(404).end('Page not found');
  try {
    const headers = readFileSync(new URL('_headers', output), 'utf8').split('\n/');
    for (const line of headers[0].split('\n').slice(1)) {
      const i = line.indexOf(':');
      if (i > 0) res.setHeader(line.slice(0,i).trim(), line.slice(i+1).trim());
    }
    const body = readFileSync(new URL(path === '/' ? 'index.html' : path.slice(1), output));
    res.writeHead(200, {'Content-Type': type}).end(body);
  } catch {
    res.writeHead(500).end('Missing build. Run node build.mjs first.');
  }
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer(preview).listen(8765, '127.0.0.1', () => console.log('http://localhost:8765/'));
}
