// Cross-platform Node build for VocaTech I (equivalent to build.ps1).
// Bundles src/index.html + src/style.css + src/book.js + src/core.js + src/app.js
// into dist/VocaTech I.html and copies the optional PWA assets next to it.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, 'src');
const dist = join(root, 'dist');
mkdirSync(dist, { recursive: true });
mkdirSync(join(dist, 'icons'), { recursive: true });

const read = (name) => readFileSync(join(src, name), 'utf8');

let html = read('index.html');
const css = read('style.css');
// Encode dictionary references as JS string data in the offline bundle.
const book = read('book.js').replaceAll('https://', 'https:\\/\\/');
const core = read('core.js');
const app = read('app.js');

html = html.split('<script src="book.js"></script>').join('');
const js = (book + '\n' + core + '\n' + app).replace(/<\/script/gi, '<\\/script');
const styleBlock = '<style>\n' + css + '\n</style>';
const scriptBlock = '<script>\n' + js + '\n</script>';

html = html.replace('<link rel="stylesheet" href="style.css">', () => styleBlock);
html = html.replace('<script src="core.js"></script>', () => scriptBlock);
html = html.split('<script src="app.js"></script>').join('');

const outFile = join(dist, 'VocaTech I.html');
writeFileSync(outFile, html, 'utf8');

// PWA assets (optional: the standalone HTML still works on its own, including file://).
const assets = ['manifest.webmanifest', 'sw.js', 'icon.svg'];
for (const asset of assets) {
  const from = join(src, asset);
  if (existsSync(from)) { copyFileSync(from, join(dist, asset)); }
}
const iconsDir = join(src, 'icons');
if (existsSync(iconsDir)) {
  for (const file of readdirSync(iconsDir)) {
    copyFileSync(join(iconsDir, file), join(dist, 'icons', file));
  }
}

console.log('Built ' + outFile + ' (' + Buffer.byteLength(html, 'utf8') + ' bytes)');
