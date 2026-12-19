// Default: standalone build equivalent to build.ps1. --pages: isolated HTTPS site.
// Bundles src/index.html + src/style.css + src/book.js + src/core.js + src/app.js
// into dist/VocaTech I.html and copies the optional PWA assets next to it.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPages, publicConfig } from './tools/pages/build.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, 'src');
const pages = process.argv.includes('--pages');
const config = pages ? publicConfig(process.env) : null;
if (pages && process.env.CF_PAGES === '1' &&
    (process.env.CF_PAGES_BRANCH !== 'cloud-migration' ||
     process.env.VOCATECH_PRIVATE_STAGING !== 'access-verified' ||
     !process.env.VOCATECH_SUPABASE_URL?.trim() ||
     !process.env.VOCATECH_SUPABASE_PUBLISHABLE_KEY?.trim())) {
  throw Error('Pages deployment blocked: verify private access, branch and Supabase configuration first.');
}
const dist = join(root, pages ? 'pages-dist' : 'dist');
mkdirSync(dist, { recursive: true });
mkdirSync(join(dist, 'icons'), { recursive: true });

const read = (name) => readFileSync(join(src, name), 'utf8');

let html = read('index.html');
const css = read('style.css');
// Encode dictionary references as JS string data in the offline bundle.
const book = read('book.js').replaceAll('https://', 'https:\\/\\/');
const core = read('core.js');
const modules = ['auth-config.js', 'offline.js', 'sync.js', 'migration.js', 'auth.js'];
const app = [...modules, 'app.js'].map(name => pages && name === 'auth-config.js'
  ? `window.VocaAuthConfig = ${JSON.stringify(config)};` : read(name)).join('\n');
for (const name of modules) html = html.replace(`    <script src="${name}"></script>`, '');

html = html.split('<script src="book.js"></script>').join('');
const js = (book + '\n' + core + '\n' + app).replace(/<\/script/gi, '<\\/script');
const styleBlock = '<style>\n' + css + '\n</style>';
const scriptBlock = '<script>\n' + js + '\n</script>';

html = html.replace('<link rel="stylesheet" href="style.css">', () => styleBlock);
html = html.replace('<script src="core.js"></script>', () => scriptBlock);
html = html.split('<script src="app.js"></script>').join('');

// Runtime rejection would be too late: the full HTML is public.
const privateMarker = /sb_secret_|SUPABASE_SERVICE_ROLE_KEY|VOCATECH_STUDY_SECRET|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.|postgres(?:ql)?:\/\/[^\s]+:[^\s]+@/i;
if ([html,read('auth-sdk.js'),read('sw.js')].some(text=>privateMarker.test(text)))
  throw Error('Possible private credential in browser assets; build stopped.');

if (pages) {
  buildPages({dist,src,html,config});
} else {
  const outFile = join(dist, 'VocaTech I.html');
  writeFileSync(outFile, html, 'utf8');

  // PWA assets (optional: the standalone HTML still works on its own, including file://).
  const assets = ['manifest.webmanifest', 'sw.js', 'icon.svg', 'auth-sdk.js'];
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
}
