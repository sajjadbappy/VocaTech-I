// Local HTTPS only. Use a disposable project copy and synthetic public settings.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { once } from 'node:events';

const root=fileURLToPath(new URL('../../',import.meta.url));
const cwd=mkdtempSync(join(tmpdir(),'vocatech-pages-'));
const url='https://127.0.0.1:8794';
const env={...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_HIDE_BANNER:'true'};
delete env.VOCATECH_SUPABASE_URL;
delete env.VOCATECH_SUPABASE_PUBLISHABLE_KEY;
const configured={VOCATECH_SUPABASE_URL:'https://example.supabase.co',VOCATECH_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example'};
const build=(settings={})=>execFileSync(process.execPath,['build.mjs','--pages'],{cwd,env:{...env,...settings},stdio:'pipe'});
const version=()=>readFileSync(join(cwd,'pages-dist/sw.js'),'utf8').match(/vocatech-i-shell-v\d+-[a-f0-9]+/)[0];
let server,context;
try {
  for (const path of ['src','build.mjs','tools/pages','wrangler.jsonc']) cpSync(join(root,path),join(cwd,path),{recursive:true});
  assert.throws(()=>build({...configured,VOCATECH_SUPABASE_PUBLISHABLE_KEY:'sb_secret_test'}));
  assert.throws(()=>build({...configured,VOCATECH_SUPABASE_URL:'http://example.supabase.co'}));
  assert.throws(()=>build({VOCATECH_SUPABASE_URL:configured.VOCATECH_SUPABASE_URL}));
  const source=join(cwd,'src/auth-config.js');
  const original=readFileSync(source);
  writeFileSync(source,"window.VocaAuthConfig={publishableKey:'sb_secret_synthetic'};");
  assert.throws(()=>execFileSync(process.execPath,['build.mjs'],{cwd,env,stdio:'pipe'}),
    err=>err.stderr.toString().includes('Possible private credential'));
  writeFileSync(source,original);
  build();
  const guest=version();
  assert.deepEqual(readFileSync(join(cwd,'pages-dist/index.html')),readFileSync(join(root,'pages-dist/index.html')));
  console.log('PASS: reproducible guest output; incomplete, secret and HTTP settings rejected');
  server=spawn(process.env.WRANGLER_BIN || 'wrangler',['pages','dev','--ip','127.0.0.1','--port','8794','--local-protocol','https'],{cwd,env,detached:true});
  await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Wrangler startup timeout')),30000);
    server.on('error',reject);
    server.on('exit',()=>reject(Error('Wrangler stopped')));
    for (const stream of [server.stdout,server.stderr]) stream.on('data',chunk=>{
      const line=chunk.toString();
      if (line.includes('Ready on')) {clearTimeout(timeout);resolve();}
      else if (/error|warn/i.test(line)) console.log(line.trim());
    });
  });
  const errors=[];
  for (const mobile of [true,false]) {
    context=await chromium.launchPersistentContext(join(cwd,mobile?'phone':'desktop'),{
      executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome',
      env:{...env,HOME:cwd,XDG_DATA_HOME:join(cwd,'data'),XDG_CONFIG_HOME:join(cwd,'config'),XDG_CACHE_HOME:join(cwd,'cache')},
      args:['--ignore-certificate-errors','--window-size=1440,900'], // Wrangler's temporary self-signed certificate.
      viewport:mobile?{width:390,height:844}:{width:1440,height:900},
      isMobile:mobile,hasTouch:mobile,ignoreHTTPSErrors:true});
    async function open() {
      const p=await context.newPage();
      p.setDefaultTimeout(12000);
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
      return p;
    }
    let page=await open();
    const response=await page.goto(url+'/');
    assert.equal(response.status(),200);
    const headers=response.headers();
    assert.match(headers['content-security-policy'],/script-src 'self' 'sha256-/);
    assert.equal(headers['x-content-type-options'],'nosniff');
    assert.equal(headers['x-frame-options'],'DENY');
    assert.ok(headers['strict-transport-security']);
    assert.equal((await context.request.get(url+'/src/app.js')).status(),404);
    await page.waitForFunction(()=>isSecureContext && navigator.serviceWorker.controller!==null && window.VocaCore);
    const cdp=await context.newCDPSession(page);
    const {installabilityErrors}=await cdp.send('Page.getInstallabilityErrors');
    assert.deepEqual(installabilityErrors,[]);
    const app={manifestId:url+'/'};
    if (!mobile) await cdp.send('PWA.install',{...app,installUrlOrBundleUrl:url+'/'});
    const cache=await page.evaluate(async name=>(await (await caches.open(name)).keys()).map(r=>new URL(r.url).pathname).sort(),guest);
    assert.deepEqual(cache,['/','/auth-sdk.js','/icon.svg','/icons/icon-180.png','/icons/icon-192.png','/icons/icon-512.png','/manifest.webmanifest']);
    const manifest=await page.evaluate(async()=> (await fetch('manifest.webmanifest')).json());
    assert.equal(manifest.start_url,'/');
    for (const view of ['practice','vocabulary','archive','progress','search','settings']) {
      const tab=page.locator(`[data-view="${view}"]`).first();
      if (mobile) await tab.tap(); else await tab.click();
      await page.waitForSelector('#view-'+view);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),view+' overflow');
    }
    await page.locator('#manual-panel').evaluate(d=>d.open=true);
    await page.fill('#quick-word','pagesexample');
    await page.click('#btn-quick-add');
    await page.locator('#quick-add-msg').filter({hasText:'pagesexample'}).waitFor();
    await page.close();
    await context.setOffline(true);
    page=await open();
    for (const path of ['/',...manifest.shortcuts.map(s=>s.url)]) {
      const res=await page.goto(url+path);
      assert.ok(res.fromServiceWorker());
      const view=new URL(url+path).searchParams.get('view') || 'vocabulary';
      await page.waitForSelector('#view-'+view);
      assert.ok(await page.evaluate(()=>localStorage.vocatech_data_v2.includes('pagesexample')));
    }
    console.log('PASS:',mobile?'mobile':'desktop','HTTPS headers, installability, shell, six views, offline cold tab, shortcuts and saved data');
    if (!mobile) {
      const session=await context.newCDPSession(page);
      const opened=context.waitForEvent('page',{timeout:10000});
      await session.send('PWA.launch',app);
      const standalone=await opened;
      await standalone.waitForSelector('#view-vocabulary',{timeout:10000});
      assert.equal(new URL(standalone.url()).origin,url);
      assert.equal(manifest.display,'standalone');
      assert.ok(await standalone.evaluate(()=>!navigator.onLine && !!navigator.serviceWorker.controller &&
        localStorage.vocatech_data_v2.includes('pagesexample')));
      await standalone.close();
      console.log('PASS: Chrome PWA.install and offline PWA.launch with saved vocabulary');
      await context.setOffline(false);
      for (const settings of [configured,{}]) {
        build(settings);
        const next=version();
        assert.equal(next===guest,!settings.VOCATECH_SUPABASE_URL);
        // Cache cleanup runs before clients.claim(). Wait for the replacement
        // controller too, so navigation cannot race the outgoing worker.
        await page.evaluate(async()=>{
          const sw=navigator.serviceWorker, old=sw.controller;
          const registration=await sw.ready;
          window.workerChanged=false;
          sw.addEventListener('controllerchange',()=>{
            window.workerChanged=!!sw.controller && sw.controller!==old;
          },{once:true});
          await registration.update();
        });
        await page.waitForFunction(()=>window.workerChanged);
        await page.waitForFunction(async name=>(await caches.keys()).join()===name,next);
        const cached=await page.evaluate(async name=> (await caches.match('/',{cacheName:name})).text(),next);
        const expected=readFileSync(join(cwd,'pages-dist/index.html'),'utf8');
        if(cached!==expected) console.log(next,guest,cached.length,expected.length,await page.evaluate(async()=>[await caches.keys(),(await caches.match('/')).url]));
        assert.ok(cached===expected,'Cached HTML matches build');
        await page.goto(url+'/?view=settings');
        await page.reload();
        assert.deepEqual(errors,[]);
        await page.waitForSelector('#view-settings');
        if (next!==guest) await page.waitForSelector('#account-login');
        else assert.equal(await page.locator('#account-login').count(),0);
        assert.ok(await page.evaluate(()=>localStorage.vocatech_data_v2.includes('pagesexample')));
      }
      console.log('PASS: configured SDK load, cache replacement and rollback with saved study data');
      await session.send('PWA.uninstall',app);
    }
    await context.close();
  }
  assert.deepEqual(errors,[]);
} finally {
  await context?.close();
  if (server?.pid && server.exitCode===null) {
    const exited=once(server,'exit');
    process.kill(-server.pid,'SIGTERM');
    await exited;
  }
  rmSync(cwd,{recursive:true,force:true});
}
