// Local assembly only. The book is included in the resulting HTML.
import { readFileSync, mkdirSync, lstatSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPages } from './tools/pages/build.mjs';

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

buildPages({dist,src,html});
