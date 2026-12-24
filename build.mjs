// Local assembly only. The book is included in the resulting HTML.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync, lstatSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, 'src');
if (process.env.CF_PAGES === '1') {
  throw Error('Automatic Pages builds disabled. Review redistribution rights and release manually.');
}
const dist = join(root, 'pages-dist');
mkdirSync(dist, { recursive: true });
if (lstatSync(dist).isSymbolicLink()) throw Error('Unexpected output symlink');
mkdirSync(join(dist, 'icons'), { recursive: true });

const read = (name) => readFileSync(join(src, name), 'utf8');

let html = read('index.html');
const css = read('style.css');
const js = ['book.js', 'core.js', 'app.js'].map(read).join('\n').replace(/<\/script/gi, '<\\/script');
const styleBlock = '<style>\n' + css + '\n</style>';
const scriptBlock = '<script>\n' + js + '\n</script>';

html = html.replace('<link rel="stylesheet" href="style.css">', () => styleBlock);
html = html.replace(/<script src="book\.js"><\/script>\s*<script src="core\.js"><\/script>\s*<script src="app\.js"><\/script>/, () => scriptBlock);

// Runtime rejection would be too late: the full HTML is public.
const privateMarker = /sb_(secret|publishable)_|supabase|VOCATECH_STUDY_SECRET|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.|postgres(?:ql)?:\/\/[^\s]+:[^\s]+@/i;
if ([html,read('sw.js'),read('manifest.webmanifest'),read('icon.svg')].some(text=>privateMarker.test(text)))
  throw Error('Possible private credential in browser assets; build stopped.');

// Hash exactly the text the HTML parser will present to the CSP engine.
html = html.replace(/\r\n?/g, '\n');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (scripts.length !== 1) throw Error('Expected one application script');
const sha256 = text => createHash('sha256').update(text).digest('base64');
const headers = `/*
  Content-Security-Policy: default-src 'none'; script-src 'self' 'sha256-${sha256(scripts[0][1])}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; upgrade-insecure-requests
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000
  Cache-Control: no-cache
/manifest.webmanifest
  Content-Type: application/manifest+json
`;
const manifest = JSON.parse(read('manifest.webmanifest'));
manifest.id = manifest.start_url = manifest.scope = '/';
for (const shortcut of manifest.shortcuts) {
  shortcut.url = '/' + new URL(shortcut.url, 'https://localhost/').search;
}
const files = {
  'index.html': html,
  '404.html': '<!doctype html><title>Page not found</title><a href="/">Open VocaTech I</a>',
  'manifest.webmanifest': JSON.stringify(manifest, null, 2) + '\n',
  '_headers': headers
};
for (const name of ['icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png']) {
  files[name] = readFileSync(join(src, name));
}

// Version the worker against its template and every release asset.
const integrity = 'sha256-' + sha256(html);
const worker = read('sw.js')
  .replace("var ENTRY_INTEGRITY = '';", `var ENTRY_INTEGRITY = '${integrity}';`);
const hash = createHash('sha256').update(worker);
for (const [name, bytes] of Object.entries(files)) hash.update(name).update(bytes);
const version = hash.digest('hex').slice(0, 20);
files['sw.js'] = worker.replace(/vocatech-i-shell-v\d+/, `$&-${version}`);
if (!files['sw.js'].includes(version) || !worker.includes(integrity) || worker.includes('VocaTech I.html')) {
  throw Error('Unexpected worker template');
}

// Reject leftovers and links before writing any release files.
for (const dir of ['', 'icons']) {
  const path = join(dist, dir);
  if (lstatSync(path).isSymbolicLink()) throw Error('Unexpected output symlink');
  for (const entry of readdirSync(path, {withFileTypes: true})) {
    if (!dir && entry.name === 'icons' && entry.isDirectory()) continue;
    if (!entry.isFile() || !Object.hasOwn(files, dir ? dir + '/' + entry.name : entry.name)) {
      throw Error('Unexpected file in pages-dist. Inspect and move it outside the output directory.');
    }
  }
}
for (const [name, bytes] of Object.entries(files)) writeFileSync(join(dist, name), bytes);
console.log(`Static build ${version} ready in pages-dist`);
