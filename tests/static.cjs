// Check the release directory without launching any deployment tools.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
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

// Vercel must receive the same headers and a hash matching the inline script.
const vercelText = fs.readFileSync(path.join(root, 'vercel.json'), 'utf8');
const vercel = JSON.parse(vercelText);
assert.equal(vercel.framework, null);
assert.equal(vercel.installCommand, '');
assert.equal(vercel.buildCommand, 'node build.mjs');
assert.equal(vercel.outputDirectory, 'pages-dist');
const headerFileRules = [];
let currentRule = null;
for (const line of headers.split(/\r?\n/)) {
  if (!line) continue;
  if (/^\s/.test(line)) {
    const i = line.indexOf(':');
    currentRule.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
  } else {
    currentRule = { source: line.trim() === '/*' ? '/(.*)' : line.trim(), headers: [] };
    headerFileRules.push(currentRule);
  }
}
const expectedVercelHeaders = headerFileRules.map(rule => ({
  source: rule.source,
  headers: rule.headers.map(([key, value]) => ({ key, value }))
}));
assert.deepEqual(vercel.headers, expectedVercelHeaders);
const csp = expectedVercelHeaders[0].headers.find(h => h.key === 'Content-Security-Policy').value;
for (const directive of ["default-src 'none'", "script-src 'self' 'sha256-", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:", "font-src 'self'", "connect-src 'self'", "manifest-src 'self'", "worker-src 'self'",
  "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'", 'upgrade-insecure-requests']) {
  assert.ok(csp.includes(directive), `Missing CSP directive: ${directive}`);
}
const cspHash = csp.match(/script-src 'self' 'sha256-([A-Za-z0-9+/=]+)'/);
assert.ok(cspHash);
assert.equal(cspHash[1], hash(scripts[0][1]));

// Exercise the actual build in a temporary checkout using Vercel's environment.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vocatech-vercel-'));
try {
  fs.cpSync(path.join(root, 'src'), path.join(tmp, 'src'), {recursive:true});
  fs.copyFileSync(path.join(root, 'build.mjs'), path.join(tmp, 'build.mjs'));
  const cleanEnv = {...process.env};
  delete cleanEnv.CF_PAGES;
  delete cleanEnv.VERCEL;
  const vercelEnv = {...cleanEnv, VERCEL:'1'};
  const missing = spawnSync(process.execPath, ['build.mjs'], {cwd:tmp, env:vercelEnv, encoding:'utf8'});
  assert.equal(missing.status, 1);
  assert.ok(missing.stderr.includes('vercel.json is missing or out of date'));
  const localBuild = spawnSync(process.execPath, ['build.mjs'], {cwd:tmp, env:cleanEnv, encoding:'utf8'});
  assert.equal(localBuild.status, 0, localBuild.stderr);
  assert.equal(fs.readFileSync(path.join(tmp, 'vercel.json'), 'utf8'), vercelText);
  const builtFiles = fs.readdirSync(path.join(tmp, 'pages-dist'), {recursive:true})
    .map(f => f.replaceAll('\\','/')).sort();
  assert.deepEqual(builtFiles, files);
  const vercelBuild = spawnSync(process.execPath, ['build.mjs'], {cwd:tmp, env:vercelEnv, encoding:'utf8'});
  assert.equal(vercelBuild.status, 0, vercelBuild.stderr);
  fs.writeFileSync(path.join(tmp, 'vercel.json'), '{"headers":[]}\n');
  const staleVercel = spawnSync(process.execPath, ['build.mjs'], {cwd:tmp, env:vercelEnv, encoding:'utf8'});
  assert.equal(staleVercel.status, 1);
  assert.ok(staleVercel.stderr.includes('vercel.json is missing or out of date'));
  const repaired = spawnSync(process.execPath, ['build.mjs'], {cwd:tmp, env:cleanEnv, encoding:'utf8'});
  assert.equal(repaired.status, 0, repaired.stderr);
  assert.equal(fs.readFileSync(path.join(tmp, 'vercel.json'), 'utf8'), vercelText);
} finally {
  fs.rmSync(tmp, {recursive:true, force:true});
}

const blocked = spawnSync(process.execPath, ['build.mjs'], {cwd:root, env:{CF_PAGES:'1'}});
assert.equal(blocked.status, 1);
assert.ok(blocked.stderr.toString().includes('Automatic Pages builds disabled'));
console.log('PASS: static files, CSP and worker integrity, Vercel headers and build, manifest, UI IDs, network isolation and deployment guard');
