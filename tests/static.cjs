// Check the release directory without launching any deployment tools.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'pages-dist');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
const hash = text => createHash('sha256').update(text).digest('base64');
const files = fs.readdirSync(dir, {recursive:true}).map(f => f.replaceAll('\\','/')).sort();
assert.deepEqual(files, ['404.html','_headers','icon.svg','icons','icons/icon-180.png',
  'icons/icon-192.png','icons/icon-512.png','index.html','manifest.webmanifest','sw.js']);
const html = read('index.html');
const worker = read('sw.js');
const headers = read('_headers');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
assert.equal(scripts.length, 1);
assert.ok(!/<script\s+src|<link[^>]+stylesheet|@import\b/i.test(html));
assert.ok(headers.includes(`'sha256-${hash(scripts[0][1])}'`));
assert.ok(headers.includes("connect-src 'self';"));
assert.ok(headers.includes('Strict-Transport-Security: max-age=31536000'));
assert.ok(worker.includes(`'sha256-${hash(html)}'`));
assert.match(worker, /vocatech-i-shell-v\d+-[0-9a-f]{20}/);
assert.ok(!/supabase|auth-sdk|Voca(Auth|Sync|Migration|Offline)|indexedDB|account-panel|sync-panel|\/rpc\/|\/functions\/v1\//i.test(html+worker+headers));
assert.ok(!/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(/.test(html));
const ids = [...html.split('<script>')[0].matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
assert.equal(ids.length, new Set(ids).size);
const app = fs.readFileSync(path.join(root,'src/app.js'),'utf8');
const dynamicIds = [...app.matchAll(/\bid=["']([^"'\\]+)["']/g)].map(m => m[1]);
const allIds = new Set([...ids,...dynamicIds]);
for (const [, id] of app.matchAll(/\$\(\s*['"]([^'"]+)['"]\s*\)/g)) {
  assert.ok(allIds.has(id), `Missing UI element: ${id}`);
}
const manifest = JSON.parse(read('manifest.webmanifest'));
assert.equal(manifest.start_url, '/');
for (const icon of manifest.icons) assert.ok(files.includes(icon.src));
for (const shortcut of manifest.shortcuts) assert.match(shortcut.url, /^\/\?view=(practice|vocabulary|progress)$/);
const blocked = spawnSync(process.execPath, ['build.mjs'], {cwd:root, env:{CF_PAGES:'1'}});
assert.equal(blocked.status, 1);
assert.ok(blocked.stderr.toString().includes('Automatic Pages builds disabled'));
console.log('PASS: static files, CSP and worker integrity, manifest, UI IDs, network isolation and deployment guard');
