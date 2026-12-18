import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, lstatSync } from 'node:fs';
import { join } from 'node:path';

export function publicConfig(env) {
  const url = env.VOCATECH_SUPABASE_URL || '';
  const publishableKey = env.VOCATECH_SUPABASE_PUBLISHABLE_KEY || '';
  if ((url || publishableKey) && (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)
      || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey))) {
    throw Error('Set both public Supabase values (HTTPS project origin and sb_publishable_ key) or leave both unset.');
  }
  return {url,publishableKey};
}

export function buildPages({dist,src,html,config}) {
  const read = name => readFileSync(join(src,name));
  // Hash exactly the text the HTML parser will present to the CSP engine.
  html = html.replace(/\r\n?/g,'\n');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if (scripts.length !== 1) throw Error('Expected one application script');
  const digest = createHash('sha256').update(scripts[0][1]).digest('base64');
  const headers = `/*
  Content-Security-Policy: default-src 'none'; script-src 'self' 'sha256-${digest}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${config.url ? ' '+config.url : ''}; manifest-src 'self'; worker-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests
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
  for (const shortcut of manifest.shortcuts) shortcut.url = '/'+new URL(shortcut.url,'https://localhost/').search;
  const files = {
    'index.html': html,
    '404.html': '<!doctype html><title>Page not found</title><a href="/">Open VocaTech I</a>',
    'manifest.webmanifest': JSON.stringify(manifest,null,2)+'\n',
    '_headers': headers
  };
  for (const name of ['auth-sdk.js','icon.svg','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png'])
    files[name] = read(name);
  const integrity='sha256-'+createHash('sha256').update(html).digest('base64');
  const worker = read('sw.js').toString().replace("var ENTRY = './VocaTech I.html';","var ENTRY = './';")
    .replace("var ENTRY_INTEGRITY = '';",`var ENTRY_INTEGRITY = '${integrity}';`);
  const hash = createHash('sha256').update(worker);
  for (const [name,bytes] of Object.entries(files)) hash.update(name).update(bytes);
  const version = hash.digest('hex').slice(0,20);
  files['sw.js'] = worker.replace(/vocatech-i-shell-v\d+/,`$&-${version}`);
  if (!files['sw.js'].includes(version) || !worker.includes(integrity) || worker.includes('VocaTech I.html')) throw Error('Unexpected worker template');
  // Never package arbitrary files from dist, or publish leftovers from a prior build.
  for (const dir of ['','icons']) {
    const path = join(dist,dir);
    if (lstatSync(path).isSymbolicLink()) throw Error('Unexpected output symlink');
    for (const entry of readdirSync(path,{withFileTypes:true})) {
      if (!dir && entry.name==='icons' && entry.isDirectory()) continue;
      if (!entry.isFile() || !Object.hasOwn(files,dir ? dir+'/'+entry.name : entry.name))
        throw Error('Unexpected file in pages-dist. Inspect and move it outside the output directory.');
    }
  }
  for (const [name,bytes] of Object.entries(files)) writeFileSync(join(dist,name),bytes);
  console.log(`Pages build ${version} ready in pages-dist (${config.url ? 'accounts configured' : 'guest only'})`);
}
