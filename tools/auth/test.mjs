// End-to-end test with disposable GoTrue, Postgres, SMTP and browser storage.
// Does not read hosted credentials or contact a configured Supabase project.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes, createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { testSync } from './sync-test.mjs';
import { testMigration } from './migration-test.mjs';
import { testSecurity } from './security-test.mjs';
import { createServer } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { deleteAccount } from '../../supabase/functions/delete-account/handler.mjs';
import { studyKey } from '../../supabase/functions/study-key/handler.mjs';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const engine = process.env.CONTAINER_ENGINE || 'podman';
const secret = () => randomBytes(32).toString('hex');
const jwtSecret = secret(), dbPassword = secret(), key = 'sb_publishable_' + secret();
const email = 'invited@example.invalid', password = secret(), replacement = secret(), changed = secret();
const second = 'second@example.invalid', secondPassword = secret(), studySecret = secret();
const prefix = 'vt-auth-' + secret().slice(0,10);
const containers = [];
function cmd(...args) {
  return execFileSync(engine,args,{encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
}
function launch(name, image, env = {}, args = []) {
  const container = prefix + '-' + name;
  const network = name === 'db' ? ['-p','127.0.0.1::9999','-p','127.0.0.1::8025','-p','127.0.0.1::3000'] : ['--network','container:'+prefix+'-db'];
  cmd('run','-d','--name',container,...network,...Object.entries(env).flatMap(([k,v])=>['-e',k+'='+v]),image,...args);
  containers.unshift(container);
}
async function until(fn, description) {
  for (let i=0;i<100;i++) {
    try { const result = await fn(); if (result) return result; } catch {}
    await wait(100);
  }
  throw Error('Timed out: ' + description);
}
function adminToken() {
  const encode = v => Buffer.from(JSON.stringify(v)).toString('base64url');
  const token = encode({alg:'HS256',typ:'JWT'})+'.'+encode({role:'service_role',exp:Math.floor(Date.now()/1000)+600});
  return token+'.'+createHmac('sha256',jwtSecret).update(token).digest('base64url');
}
let browser, server, base, auth, mail, page;
let shellVersion = Number(read('dist/sw.js').match(/vocatech-i-shell-v(\d+)/)[1]), rest;
const migrationTest=process.argv.includes('--migration');
const securityTest=process.argv.includes('--security');
const perfTest=process.argv.includes('--performance');
const syncTest=process.argv.includes('--sync') || migrationTest || securityTest || perfTest;
const faults={batches:[]};
function sql(input) {
  return execFileSync(engine,['exec','-i',prefix+'-db','psql','-U','postgres','-XqAt','-v','ON_ERROR_STOP=1'],
    {input:'set search_path=public;'+input,encoding:'utf8'}).trim();
}
const adminKey = adminToken();
async function mailCode(subject, recipient=email) {
  return until(async () => {
    const list = await (await fetch(mail+'/api/v1/messages')).json();
    const entry = list.messages.find(m=>m.Subject.toLowerCase().includes(subject) && m.To.some(t=>t.Address===recipient));
    if (!entry) return;
    const msg = await (await fetch(mail+'/api/v1/message/'+entry.ID)).json();
    return msg.HTML.match(/<strong>(\d+)<\/strong>/)?.[1];
  },subject+' verification code');
}
const html = read('dist/VocaTech I.html');
assert.ok(html.includes(read('src/auth-config.js')), 'Build the default unconfigured HTML first');
async function serve(req,res) {
  const path = req.url.split('?')[0];
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  if (syncTest && path.startsWith('/rest/v1/rpc/')) {
    if (path.endsWith('/migrate_local')) {
      faults.uploads=(faults.uploads||0)+1;
      if (faults.failBefore) {
        faults.failBefore=false;
        return res.writeHead(503,{'Content-Type':'application/json'}).end('{}');
      }
    }
    if (process.env.TRACE_SYNC) console.log('proxy received',path);
    const response=await fetch(rest+path.slice('/rest/v1'.length),{method:'POST',body,
      headers:{Authorization:req.headers.authorization,'Content-Type':'application/json'}});
    const data=await response.text();
    if (process.env.TRACE_SYNC) console.log(path,response.status,JSON.parse(data)?.revision,JSON.parse(body).p_ops?.map(x=>x.action));
    if (!response.ok) console.log('RPC rejected',path,response.status,JSON.parse(data).code);
    if (response.ok && path.endsWith('/migrate_local') && faults.failAfter) {
      faults.failAfter=false;
      return res.writeHead(503,{'Content-Type':'application/json'}).end('{}');
    }
    if (response.ok && path.endsWith('/commit_study')) {
      faults.batches.push(JSON.parse(body).p_batch);
      if (faults.delay) {
        faults.delay=false;
        await new Promise(resolve=>{ faults.release=resolve; });
      }
      if (faults.drop) {
        faults.drop=false;
        faults.interrupted=true;
        // Simulate a gateway which loses the database acknowledgement after commit.
        res.writeHead(503,{'Content-Type':'application/json'}).end('{}');
        return;
      }
    }
    res.writeHead(response.status,{'Content-Type':'application/json'});
    return res.end(data);
  }
  if (path.startsWith('/auth/v1/') || path.startsWith('/functions/v1/')) {
    const headers = new Headers(req.headers);
    headers.delete('host'); headers.delete('connection'); headers.delete('accept-encoding');
    if (req.headers.origin) assert.notEqual(headers.get('authorization'), 'Bearer '+adminKey);
    const request = new Request(base+req.url,{method:req.method,headers,body});
    const response = path.startsWith('/auth/v1/')
      ? await fetch(auth+req.url.slice('/auth/v1'.length),{method:req.method,headers,body})
      : path.endsWith('/study-key')
        ? await studyKey(request,{origin:base,project:base,apiKey:key,secret:studySecret})
        : await deleteAccount(request,{origin:base,project:base,adminKey,apiKey:key});
    if (!response.ok && (path.startsWith('/functions/') || path.startsWith('/auth/v1/admin/'))) {
      console.log('Access check:',req.method,path.startsWith('/functions/')?path:'admin',response.status);
    }
    res.statusCode = response.status;
    res.setHeader('Content-Type','application/json');
    return res.end(Buffer.from(await response.arrayBuffer()));
  }
  if (['/auth-sdk.js','/sw.js'].includes(path)) {
    res.setHeader('Content-Type','text/javascript');
    const script=read('dist'+path);
    return res.end(path==='/sw.js' ? script.replace(/shell-v\d+/,'shell-v'+shellVersion) : script);
  }
  if (/^\/(manifest\.webmanifest|icon\.svg|icons\/icon-(180|192|512)\.png)$/.test(path)) {
    res.setHeader('Content-Type',path.endsWith('.png')?'image/png':path.endsWith('svg')?'image/svg+xml':'application/manifest+json');
    return res.end(readFileSync(new URL('../../dist'+path,import.meta.url)));
  }
  if (path === '/' || path === '/VocaTech%20I.html') {
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end(html.replace(read('src/auth-config.js'),`window.VocaAuthConfig=${JSON.stringify({url:base,publishableKey:key})};`));
  }
  res.writeHead(404).end();
}
try {
  launch('db','docker.io/library/postgres:17-alpine',{POSTGRES_PASSWORD:dbPassword});
  const port = n => 'http://' + cmd('port',prefix+'-db',n+'/tcp').split('\n')[0];
  auth=port(9999); mail=port(8025);
  launch('mail','docker.io/axllent/mailpit:v1.24.2');
  launch('templates','docker.io/library/busybox:1.37',{},['httpd','-f','-p','8091','-h','/tmp']);
  for (const template of ['invite','recovery']) {
    cmd('cp','../../supabase/templates/'+template+'.html',prefix+'-templates:/tmp/'+template+'.html');
  }
  await until(()=>cmd('exec',prefix+'-db','pg_isready','-h','127.0.0.1','-U','postgres'),'PostgreSQL');
  cmd('exec',prefix+'-db','psql','-U','postgres','-c','create schema auth; alter role postgres set search_path=auth,public');
  launch('auth','docker.io/supabase/gotrue:v2.177.0',{
    GOTRUE_API_HOST:'0.0.0.0',GOTRUE_API_PORT:'9999',API_EXTERNAL_URL:auth,
    GOTRUE_DB_DRIVER:'postgres',GOTRUE_DB_DATABASE_URL:`postgres://postgres:${dbPassword}@127.0.0.1:5432/postgres?sslmode=disable`,
    GOTRUE_SITE_URL:'http://localhost:8765',GOTRUE_JWT_SECRET:jwtSecret,GOTRUE_JWT_AUD:'authenticated',
    GOTRUE_JWT_ADMIN_ROLES:'service_role',GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',
    GOTRUE_DISABLE_SIGNUP:'true',GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',
    GOTRUE_MAILER_AUTOCONFIRM:'false',GOTRUE_SMTP_HOST:'127.0.0.1',GOTRUE_SMTP_PORT:'1025',
    GOTRUE_SMTP_ADMIN_EMAIL:'test@example.invalid',GOTRUE_SMTP_MAX_FREQUENCY:'1s',
    GOTRUE_MAILER_TEMPLATES_INVITE:'http://127.0.0.1:8091/invite.html',
    GOTRUE_MAILER_TEMPLATES_RECOVERY:'http://127.0.0.1:8091/recovery.html'
  });
  await until(async()=> (await fetch(auth+'/health')).ok,'Supabase Auth');
  if (syncTest) {
    sql(`create role anon nologin; create role authenticated nologin;
      grant usage on schema auth to anon,authenticated;
      create or replace function auth.jwt() returns jsonb language sql stable as
        $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
      create or replace function auth.uid() returns uuid language sql stable as
        $$ select (auth.jwt()->>'sub')::uuid $$;`);
    for (const file of readdirSync('../../supabase/migrations').filter(f=>f.endsWith('.sql')).sort())
      sql('begin;\n'+read('supabase/migrations/'+file)+'\ncommit;');
    rest=port(3000);
    launch('rest','docker.io/postgrest/postgrest:v12.2.12',{
      PGRST_DB_URI:`postgres://postgres:${dbPassword}@127.0.0.1:5432/postgres?sslmode=disable`,
      PGRST_DB_ANON_ROLE:'anon',PGRST_JWT_SECRET:jwtSecret,PGRST_DB_SCHEMAS:'public'
    });
    await until(async()=> (await fetch(rest+'/')).ok,'PostgREST');
  }
  const post = (path, payload, admin=false) => fetch(auth+path,{method:'POST',headers:{
    'Content-Type':'application/json',...(admin?{Authorization:'Bearer '+adminKey}:{})},body:JSON.stringify(payload)});
  const blocked = await post('/signup',{email,password});
  assert.ok(!blocked.ok && /signup.*disabled/i.test(await blocked.text()));
  const invitation = await post('/invite',{email},true);
  assert.ok(invitation.ok,'Admin invitation HTTP '+invitation.status);
  const invite = await mailCode('invit');
  console.log('PASS: public signup blocked and invitation delivered to local SMTP');
  server = createServer((req,res)=>serve(req,res).catch(()=>res.writeHead(500).end()));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  base='http://127.0.0.1:'+server.address().port;
  const denied = await fetch(base+'/functions/v1/delete-account',{method:'POST',headers:{Origin:base}});
  assert.equal(denied.status,401);
  assert.equal((await fetch(base+'/functions/v1/study-key',{method:'POST',headers:{Origin:base}})).status,401);
  const invalid = await fetch(base+'/functions/v1/delete-account',{method:'POST',
    headers:{Origin:base, Authorization:'Bearer bad.invalid.signature','Content-Type':'application/json'},
    body:JSON.stringify({confirmation:'DELETE'})});
  assert.equal(invalid.status,401);
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome'});
  const context=await browser.newContext();
  page=await context.newPage();
  page.on('request',request=>{
    if (request.url().endsWith('/delete-account')) {
      const jwt=request.headers().authorization.split('.')[1];
      const claims=JSON.parse(Buffer.from(jwt,'base64url'));
      console.log('Reauthentication claims:',claims.role,claims.amr?.map(a=>a.method));
    }
  });
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.name));
  const id = name => page.locator('#account-'+name);
  const click = name => id(name).click();
  async function submit(fields) {
    for (const [k,v] of Object.entries(fields)) await id('input-'+k).fill(v);
    await click('submit');
  }
  const expect = text => id('message').filter({hasText:text}).waitFor();
  const tab = view => page.locator(`[data-view="${view}"]`).first().click();
  async function backup() {
    const download = page.waitForEvent('download');
    await page.locator('#settings-export-json').click();
    const data=JSON.parse(readFileSync(await (await download).path(),'utf8')).data;
    // The existing v2 loader initializes this optional map on first reload.
    data.settings.quizNames ??= {};
    return data;
  }
  async function add(word, note) {
    await page.locator('#manual-panel').evaluate(d=>d.open=true);
    await page.locator('#entry-category').selectOption('QZ1');
    await page.locator('#quick-word').fill(word);
    await page.locator('#quick-details').evaluate(d=>d.open=true);
    await page.locator('#quick-notes').fill(note);
    await page.locator('#btn-quick-add').click();
    await page.locator('#quick-add-msg').filter({hasText:word}).waitFor();
  }
  async function exercise(word, mistake) {
    await tab('vocabulary');
    const row=page.locator('#vocab-list details.reader-row').filter({hasText:word});
    await row.locator('summary').click();
    await row.locator('[data-action=practise]').click();
    const input=page.locator('#practice-input');
    if (mistake) await input.fill('x');
    await input.fill(word);
    await page.locator('#practice-label').filter({hasText:'Session summary'}).waitFor();
    await tab('settings');
  }
  await page.goto(base+'/VocaTech%20I.html#settings');
  await id('login').waitFor();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const manifest=await page.evaluate(async()=> (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  assert.equal(manifest.display,'standalone');
  assert.ok(await page.evaluate(async urls=>(await Promise.all(urls.map(url=>caches.match(url)))).every(Boolean),
    [manifest.start_url,...manifest.icons.map(icon=>icon.src),'./auth-sdk.js']));
  console.log('PASS: installed service worker, manifest launch page, icons and SDK cached');
  await add('guestonlyword','Guest note');
  const guest=await page.evaluate(()=>localStorage.vocatech_data_v2);
  assert.ok(guest);
  await click('invite');
  await submit({email,code:invite,new:password,confirm:password});
  await expect('Email verified');
  await submit({password:'incorrect password'});
  await expect('Incorrect email or password');
  await submit({password});
  await id('logout').waitFor();
  if (perfTest) {
    const requests=[];
    page.on('request',req=>{
      if(req.url().includes('/rest/v1/rpc/')) requests.push(req.url().split('/').pop());
    });
    const synced=()=>page.locator('#sync-status').filter({hasText:'Synced · Server revision'}).waitFor();
    page.once('dialog',d=>d.accept());
    await page.click('#sync-now');
    await synced();
    console.log('First account sync:',requests);
    requests.length=0;
    // Four focus events spaced beyond the application's 500ms debounce.
    for(let n=0;n<4;n++) {
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
      await wait(800);
      await synced();
    }
    console.log('Clean focus requests:',requests.length);
    assert.ok(requests.length<=1);
    requests.length=0;
    await tab('practice');
    await page.selectOption('#practice-mode-select','story');
    await page.click('#btn-practice-start');
    const samples=await page.evaluate(()=>{
      const el=document.getElementById('practice-input'), times=[];
      for(const ch of document.getElementById('prompt-text').textContent.slice(0,100)) {
        el.value+=ch;
        const start=performance.now();
        el.dispatchEvent(new Event('input',{bubbles:true}));
        times.push(performance.now()-start);
      }
      return times.sort((a,b)=>a-b);
    });
    console.log('Signed-in input ms median/p95:',samples[49],samples[94]);
    await wait(1700);
    assert.equal(requests.length,0);
    await page.reload();
    await page.click('#btn-practice-resume');
    assert.equal((await page.inputValue('#practice-input')).length,100);
    console.log('PASS: zero RPCs during active typing; encrypted 100-character checkpoint restored');
    assert.deepEqual(errors,[]);
  } else if (securityTest) {
    await testSecurity({page,base,rest,auth,post,email,password,second,secondPassword,add,tab,backup});
    assert.deepEqual(errors,[]);
  } else if (migrationTest) {
    await testMigration({page,sql,faults,email});
    assert.deepEqual(errors,[]);
  } else if (syncTest) {
    await testSync({browser,page,base,email,password,sql,faults,until});
    assert.deepEqual(errors,[]);
  } else {
  await click('profile');
  await submit({name:'Private learner'});
  await expect('Display name saved');
  await page.reload();
  await id('state').filter({hasText:'Private learner'}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.vocatech_data_v2),guest);
  const study=await page.evaluate(()=>Object.keys(localStorage).find(k=>k.startsWith('vocatech_account_v1:')));
  assert.ok(study);
  assert.equal(await page.evaluate(async()=>!!(navigator.serviceWorker.controller &&
    await caches.match('/VocaTech%20I.html') && await caches.match('/auth-sdk.js'))),true,'Offline shell cache');
  console.log('PASS: verify, reject wrong password, sign in, edit name, restore session, guest isolation');
  assert.ok(!JSON.stringify(await backup()).includes('guestonlyword'));
  await add('alphaonlyword','Private note alpha');
  await exercise('alphaonlyword',true);
  await add('archivedalpha','Archive note');
  await tab('vocabulary');
  const archive=page.locator('#vocab-list details.reader-row').filter({hasText:'archivedalpha'});
  await archive.locator('summary').click();
  await archive.locator('[data-action=mastery]').click();
  for (let i=0;i<3;i++) {
    await page.locator('#mastery-input').fill('archivedalpha');
    await page.locator('#mastery-submit').click();
  }
  await tab('settings');
  await page.locator('[data-theme-option=sepia]').click();
  await page.locator('#btn-text-larger').click();
  await page.locator('#btn-save-point').click();
  const a=await backup();
  assert.equal(a.history.length,1);
  assert.ok(a.history[0].accuracy<100);
  assert.equal(Object.values(a.missed)[0].word,'alphaonlyword');
  assert.equal(a.quizzes.QZ1.find(w=>w.word==='archivedalpha').masteryPasses,3);
  assert.equal(a.quizzes.QZ1.find(w=>w.word==='archivedalpha').status,'archived');
  const other=await page.context().newPage();
  await other.goto(base+'/VocaTech%20I.html#vocabulary');
  await other.locator('#vocab-list').filter({hasText:'alphaonlyword'}).waitFor();
  await click('logout');
  await id('login').waitFor();
  await other.waitForSelector('#account-login',{state:'attached'});
  assert.ok(!(await other.content()).includes('alphaonlyword'));
  assert.ok(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes('studyKey'));
  assert.equal(await page.evaluate(()=>localStorage.vocatech_data_v2),guest);
  assert.ok((await post('/invite',{email:second},true)).ok);
  await click('invite');
  await submit({email:second,code:await mailCode('invit',second),new:secondPassword,confirm:secondPassword});
  await expect('Email verified');
  await submit({password:secondPassword});
  await id('profile').waitFor();
  await other.locator('#account-state').filter({hasText:second}).waitFor({state:'attached'});
  assert.ok(!(await other.content()).includes('alphaonlyword'));
  await other.close();
  const b=await backup();
  assert.equal(b.history.length,0);
  assert.equal(Object.keys(b.missed).length,0);
  assert.ok(Object.values(b.quizzes).flat().every(w=>!w.masteryPasses && w.status==='active'));
  assert.equal(Object.values(b.quizzes).flat().length,899);
  assert.ok(!/alphaonlyword|archivedalpha|Private note alpha|guestonlyword/.test(JSON.stringify(b)));
  assert.ok(await page.locator('#btn-restore-point').isDisabled());
  assert.equal(await page.locator('html').getAttribute('data-text-scale'),'1');
  assert.notEqual(b.settings.theme,'sepia');
  assert.ok(!/alphaonlyword|Private note alpha/.test(await page.evaluate(()=>JSON.stringify(localStorage))));
  let prompt;
  page.once('dialog',async d=>{prompt=d.message();await d.dismiss();});
  await page.locator('#settings-import-json-input').setInputFiles({name:'guest.json',mimeType:'application/json',buffer:Buffer.from(guest)});
  await page.locator('#settings-msg').filter({hasText:'cancelled'}).waitFor();
  assert.ok(prompt.includes(second));
  assert.deepEqual(await backup(),b);
  await add('bravoonlyword','Private note bravo');
  await exercise('bravoonlyword',false);
  const bProgress=await backup();
  assert.doesNotMatch(await page.locator('#local-save-status').textContent(), /memory only/);
  assert.equal(bProgress.history.length,1);
  assert.equal(bProgress.history[0].accuracy,100);
  // Copy A's ciphertext over B's slot in this disposable browser. Even with
  // access to the raw bytes, B's session must not open the substituted data.
  const swapped=await page.evaluate(aKey=>{
    const name=Object.keys(localStorage).find(k=>k.startsWith('vocatech_account_v1:') && k!==aKey);
    const original=localStorage[name];
    localStorage[name]=localStorage[aKey];
    return {name,original};
  },study);
  await page.reload();
  await id('state').filter({hasText:'Study data locked'}).waitFor();
  assert.ok(!(await page.content()).includes('alphaonlyword'));
  await page.evaluate(({name,original})=>localStorage.setItem(name,original),swapped);
  await page.reload();
  await id('profile').waitFor();
  assert.deepEqual(await backup(),bProgress);
  console.log('PASS: substituted account cache rejected, original cache reopens');
  await click('logout');
  await click('login');
  await submit({email,password});
  await id('profile').waitFor();
  assert.deepEqual(await backup(),a);
  assert.equal(await page.locator('html').getAttribute('data-text-scale'),'2');
  assert.ok(await page.locator('#btn-restore-point').isEnabled());
  console.log('PASS: two learners, guest isolation, independent vocabulary, notes, mastery, archive, missed, history, stats, preferences, restore points, cancelled import and cross-tab switching');
  const pending = () => page.evaluate(async name=>{
    const request=indexedDB.open('vocatech-offline');
    const db=await new Promise((resolve,reject)=>{
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    });
    const get=db.transaction('pending').objectStore('pending').get(name.split(':')[1]);
    const record=await new Promise((resolve,reject)=>{
      get.onsuccess=()=>resolve(get.result);
      get.onerror=()=>reject(get.error);
    });
    db.close();
    return record?.snapshot===localStorage[name] && record.snapshot.startsWith('vt1:') ? record.id : null;
  },study);
  const initialPending=await until(pending,'encrypted account pending copy');
  assert.ok(await page.evaluate(v=>caches.has('vocatech-i-shell-v'+v),shellVersion));
  shellVersion++;
  await page.evaluate(async()=>{
    const registration=await navigator.serviceWorker.ready;
    await registration.update();
  });
  await page.waitForFunction(async v=>await caches.has('vocatech-i-shell-v'+v) &&
    !(await caches.has('vocatech-i-shell-v'+(v-1))),shellVersion);
  assert.equal(await pending(),initialPending);
  console.log('PASS: service worker upgrade preserved pending changes');
  await page.context().setOffline(true);
  await page.goto(base+'/VocaTech%20I.html?view=settings');
  await id('logout').waitFor();
  await page.locator('#offline-notice').waitFor();
  await tab('search');
  await page.locator('#global-search-input').fill('alphaonlyword');
  await page.locator('#global-search-results [data-action=edit]').click();
  await page.locator('#edit-notes').fill('Edited while offline');
  await page.locator('#edit-save').click();
  await exercise('alphaonlyword',false);
  await tab('vocabulary');
  const privateRow=page.locator('#vocab-list details.reader-row').filter({hasText:'alphaonlyword'});
  await privateRow.evaluate(row=>row.open=true);
  await privateRow.locator('[data-action=mastery]').click();
  await page.locator('#mastery-input').fill('alphaonlyword');
  await page.locator('#mastery-submit').click();
  await page.locator('#mastery-close').click();
  await tab('settings');
  await page.reload();
  await id('profile').waitFor();
  const offlineStudy=await backup();
  const personal=offlineStudy.quizzes.QZ1.find(w=>w.word==='alphaonlyword');
  assert.equal(personal.masteryPasses,1);
  assert.equal(personal.notes,'Edited while offline');
  assert.equal(offlineStudy.history.length,2);
  assert.notEqual(await until(pending,'offline queue repair'),initialPending);
  console.log('PASS: offline launch, edit, practice history, mastery and pending save after refresh');
  const previous=await page.evaluate(k=>localStorage[k],study);
  await page.evaluate(()=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value) {
      if (key.startsWith('vocatech_account_v1:')) throw new DOMException('Quota reached','QuotaExceededError');
      return write.call(this,key,value);
    };
    window.restoreWrites=()=>Storage.prototype.setItem=write;
  });
  await add('retryoffline','Kept in memory');
  await page.locator('#storage-warning').filter({hasText:'Not saved'}).waitFor();
  assert.equal(await page.evaluate(k=>localStorage[k],study),previous);
  assert.ok((await backup()).quizzes.QZ1.some(w=>w.word==='retryoffline'));
  await page.evaluate(()=>window.restoreWrites());
  await page.locator('#retry-save').click();
  await page.locator('#storage-warning').waitFor({state:'hidden'});
  await until(pending,'retry saved');
  await page.evaluate(k=>localStorage.removeItem(k),study);
  await page.reload();
  await page.locator('#local-save-status').filter({hasText:'Recovered'}).waitFor();
  assert.ok((await backup()).quizzes.QZ1.some(w=>w.word==='retryoffline'));
  console.log('PASS: quota warning, previous saved data retained, retry and encrypted IndexedDB recovery');
  await page.addInitScript(()=>{
    if (sessionStorage.failIDB) {
      delete sessionStorage.failIDB;
      IDBFactory.prototype.open=()=>{throw new DOMException('Blocked','SecurityError');};
    }
  });
  await page.evaluate(()=>sessionStorage.failIDB='once');
  await page.reload();
  await page.locator('#local-save-status').filter({hasText:'IndexedDB unavailable'}).waitFor();
  await add('fallbackword','Saved without IndexedDB');
  await page.reload();
  await id('profile').waitFor();
  assert.ok((await backup()).quizzes.QZ1.some(w=>w.word==='fallbackword'));
  await until(pending,'reconcile missing secondary write');
  console.log('PASS: primary save while IndexedDB is blocked, pending copy rebuilt on reload');
  await page.locator('[data-view=practice]').first().click();
  await page.locator('#btn-practice-start').click();
  await page.locator('#practice-input').fill('abash');
  await page.reload();
  await page.locator('#btn-practice-resume').click();
  assert.equal(await page.locator('#practice-input').inputValue(),'abash');
  await page.locator('#btn-practice-pause').click();
  await page.locator('[data-view=settings]').first().click();
  const offlineData=await page.evaluate(k=>localStorage[k],study);
  assert.ok(offlineData.startsWith('vt1:'));
  assert.equal((await backup()).pausedSession.itemPrevInput,'abash');
  await click('logout');
  await id('login').waitFor();
  await click('login');
  await submit({email,password});
  await expect('offline');
  assert.equal(await page.evaluate(k=>localStorage[k],study),offlineData);
  assert.equal(await page.evaluate(()=>localStorage.vocatech_data_v2),guest);
  console.log('PASS: offline reload, practice, offline sign-out, failed offline login and data preservation');
  await page.context().setOffline(false);
  await click('cancel');
  await click('forgot');
  await submit({email});
  await expect('check your email');
  const code=await mailCode('reset');
  await submit({code,new:replacement,confirm:replacement});
  await expect('Email verified');
  await submit({password});
  await expect('Incorrect email or password');
  await submit({password:replacement});
  await id('logout').waitFor();
  await click('logout');
  await id('login').waitFor();
  await page.reload();
  await click('login');
  await submit({email,password:replacement});
  await id('logout').waitFor();
  console.log('PASS: password reset via SMTP code, old password rejected, new login and online logout');
  await click('password');
  await submit({password:replacement,new:changed,confirm:changed});
  await expect('Password updated');
  console.log('PASS: authenticated password change');
  await click('delete');
  await submit({password:'incorrect password',delete:'DELETE'});
  await expect('Incorrect email or password');
  await submit({password:changed,delete:'DELETE'});
  await id('login').waitFor();
  assert.equal((await post('/token?grant_type=password',{email,password:changed})).ok,false);
  assert.equal(await page.evaluate(k=>localStorage[k],study),offlineData);
  assert.deepEqual(errors,[]);
  console.log('PASS: unauthorized deletion rejected, verified self-deletion, account login revoked, local copy preserved');
  }
} catch (error) {
  if (containers.includes(prefix+'-auth')) {
    const log = spawnSync(engine,['logs','--tail','8',prefix+'-auth'], {encoding:'utf8'});
    for (const line of (log.stdout+log.stderr).split('\n')) {
      if (/fatal|panic/i.test(line)) console.error(line.replaceAll(dbPassword,'[hidden]').replaceAll(jwtSecret,'[hidden]').slice(-420));
    }
  }
  if (page) console.error('UI:',await page.locator('#account-message').textContent({timeout:1000}).catch(()=>'-'));
  // Container invocation arguments may contain throwaway test secrets.
  if (error.operator === 'deepStrictEqual') console.error(error.message.slice(0,750));
  else console.error(error.message.split('\n')[0].replace(/Command failed:.*/, 'Container command failed'));
  console.error(error.stack?.split('\n').filter(s=>s.includes('test.mjs:')).join('\n'));
  process.exitCode=1;
} finally {
  await browser?.close();
  server?.close();
  for (const name of containers) cmd('rm','-f','-v',name);
}
