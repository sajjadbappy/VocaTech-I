import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export async function testSync({browser,page,base,email,password,sql,faults,until}) {
  const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const mobile=await phone.newPage();
  mobile.setDefaultTimeout(12000);
  const address=base+'/VocaTech%20I.html#settings';
  await mobile.goto(address);
  await mobile.click('#account-login');
  await mobile.fill('#account-input-email',email);
  await mobile.fill('#account-input-password',password);
  await mobile.click('#account-submit');
  await mobile.waitForSelector('#account-logout');
  function device(p) {
    if (process.env.TRACE_SYNC) {
      p.on('requestfailed',r=>console.log('request failed',new URL(r.url()).pathname,r.failure()?.errorText));
      p.on('request',r=>{if(r.url().includes('/rest/')) console.log(p===page?'desktop':'mobile',new URL(r.url()).pathname);});
    }
    const tab=view=>p.locator(`[data-view="${view}"]`).first().click();
    const status=p.locator('#sync-status');
    const done=()=>status.filter({hasText:'Synced · Server revision'}).waitFor({timeout:32000});
    const sync=async(enable=false)=>{
      if (enable) p.once('dialog',d=>d.accept());
      await p.click('#sync-now');
      await done();
    };
    async function backup() {
      const file=p.waitForEvent('download');
      await p.click('#settings-export-json');
      const obj=JSON.parse(readFileSync(await (await file).path(),'utf8'));
      assert.equal(obj.version,2);
      assert.ok(!obj.data.sync);
      return obj.data;
    }
    async function add(w) {
      await p.locator('#manual-panel').evaluate(d=>d.open=true);
      await p.selectOption('#entry-category','QZ1');
      await p.fill('#quick-word',w);
      await p.click('#btn-quick-add');
      await p.locator('#quick-add-msg').filter({hasText:w}).waitFor();
    }
    async function edit(w,note) {
      await tab('search');
      await p.fill('#global-search-input',w);
      await p.click('#global-search-results [data-action=edit]');
      await p.locator('#edit-notes').evaluate(n=>n.closest('details').open=true);
      await p.fill('#edit-notes',note);
      await p.click('#edit-save');
      await tab('settings');
    }
    async function type(w,mastery=false) {
      await tab('vocabulary');
      const row=p.locator('#vocab-list details.reader-row').filter({hasText:w});
      await row.evaluate(d=>d.open=true);
      await row.locator(mastery?'[data-action=mastery]':'[data-action=practise]').click();
      if (mastery) {
        await p.fill('#mastery-input',w);
        await p.click('#mastery-submit');
        if (await p.locator('#mastery-close').count()) await p.click('#mastery-close');
      } else {
        await p.fill('#practice-input',w);
        await p.locator('#practice-label').filter({hasText:'Session summary'}).waitFor();
      }
      await tab('settings');
    }
    return {p,tab,sync,done,backup,add,edit,type,word:async w=>(await backup()).quizzes.QZ1.find(x=>x.word===w)};
  }
  const a=device(page),b=device(mobile);
  try {
    const w='laptopexample';
    await a.add(w);
    await a.sync(true);
    assert.equal(sql(`select count(*) from user_words where word='${w}'`),'1');
    await b.sync(true);
    assert.equal((await b.word(w)).id,(await a.word(w)).id);
    await b.add('phoneexample');
    await b.sync();
    await a.sync();
    assert.ok(await a.word('phoneexample'));
    console.log('PASS: laptop ↔ mobile, preserved visible identifiers and PostgreSQL readback');
    await phone.setOffline(true);
    await b.edit(w,'offline note');
    await mobile.reload();
    await mobile.waitForSelector('#account-logout');
    assert.equal((await b.word(w)).notes,'offline note');
    await phone.setOffline(false);
    await b.done();
    await a.sync();
    assert.equal((await a.word(w)).notes,'offline note');
    console.log('PASS: offline edit, reload and automatic reconnect');
    await a.type(w,true);
    faults.drop=true;
    await page.click('#sync-now');
    await until(()=>faults.interrupted,'lost acknowledgement');
    assert.ok(!(await page.textContent('#sync-status')).startsWith('Synced'));
    await page.reload();
    await a.done();
    assert.equal(faults.batches.at(-1),faults.batches.at(-2));
    assert.equal(sql('select sum(mastery_passes) from word_progress'),'1');
    await b.sync();
    assert.equal((await b.word(w)).masteryPasses,1);
    console.log('PASS: lost response after commit, refresh, exact batch replay, no duplicate pass');
    await Promise.all([phone.setOffline(true),page.context().setOffline(true)]);
    await Promise.all([a.type(w),b.type(w)]);
    await Promise.all([a.type(w,true),b.type(w,true)]);
    await Promise.all([phone.setOffline(false),page.context().setOffline(false)]);
    await Promise.all([a.done(),b.done()]);
    await a.sync(); await b.sync();
    assert.equal(sql('select count(*) from practice_sessions'),'2');
    assert.equal((await a.backup()).history.length,2);
    assert.equal((await b.word(w)).status,'archived');
    console.log('PASS: concurrent unique practice sessions, additive passes and archive');
    await phone.setOffline(true);
    await b.edit(w,'phone note');
    await a.edit(w,'laptop note');
    await a.sync();
    await phone.setOffline(false);
    await mobile.waitForSelector('#sync-conflict');
    assert.equal((await b.word(w)).notes,'phone note');
    assert.equal(sql(`select notes from user_words where word='${w}'`),'laptop note');
    mobile.once('dialog',d=>d.accept());
    await mobile.click('#sync-local');
    await b.done();
    await a.sync();
    assert.equal((await a.word(w)).notes,'phone note');
    console.log('PASS: conflicting edits reported, explicit resolution propagated');
    await phone.setOffline(true);
    await b.edit(w,'stale note');
    await a.tab('archive');
    await page.locator('#archive-list details.word-menu').first().evaluate(d=>d.open=true);
    await page.click('#archive-list [data-action=delete-permanent]');
    await page.click('#delete-confirm');
    await a.tab('settings');
    await a.sync();
    await phone.setOffline(false);
    await mobile.waitForSelector('#sync-conflict');
    assert.ok(await mobile.locator('#sync-local').isHidden());
    mobile.once('dialog',d=>d.accept());
    await mobile.click('#sync-cloud');
    await b.done();
    assert.equal(await b.word(w),undefined);
    assert.equal(sql(`select count(*) from user_words where word='${w}' and deleted_at is not null`),'1');
    console.log('PASS: tombstone propagation and no resurrection by stale edits');
    await phone.setOffline(true);
    await b.add('fromphone');
    await a.add('fromlaptop');
    await a.sync();
    await phone.setOffline(false);
    await mobile.waitForSelector('#sync-both');
    mobile.once('dialog',d=>d.accept());
    await mobile.click('#sync-both');
    await b.done();
    await a.sync();
    assert.notEqual((await a.word('fromphone')).id,(await a.word('fromlaptop')).id);
    console.log('PASS: simultaneous additions, explicit ID collision resolution');
    await phone.setOffline(true);
    await mobile.click('[data-theme-option=dark]');
    await page.click('[data-theme-option=sepia]');
    await a.sync();
    await phone.setOffline(false);
    await mobile.waitForSelector('#sync-conflict');
    mobile.once('dialog',d=>d.accept());
    await mobile.click('#sync-cloud');
    await b.done();
    assert.equal((await b.backup()).settings.theme,'sepia');
    console.log('PASS: preference conflict resolved by explicit choice');
    await a.tab('practice');
    await page.click('#btn-practice-start');
    await page.fill('#practice-input','aba');
    await page.click('#btn-practice-pause');
    await a.tab('settings');
    await a.sync();
    assert.equal(sql(`select snapshot->>'itemPrevInput' from session_checkpoints where deleted_at is null`),'aba');
    await b.sync();
    assert.equal((await b.backup()).pausedSession,null);
    await a.tab('practice');
    await page.click('#btn-practice-discard');
    await a.tab('settings');
    await a.sync();
    assert.equal(sql('select count(*) from session_checkpoints where deleted_at is null'),'0');
    console.log('PASS: private device checkpoint, discard propagation');
    await page.click('#btn-clear-stats');
    await page.click('#clear-confirm');
    await a.sync();
    await b.sync();
    assert.equal((await b.backup()).history.length,0);
    assert.equal(sql('select count(*) from practice_sessions where deleted_at is not null'),'2');
    assert.equal(sql('select stats_generation from sync_state'),'1');
    console.log('PASS: explicit statistics reset and history tombstones');
    faults.delay=true;
    await a.edit('fromphone','first version');
    await page.click('#sync-now');
    try {
      await until(()=>faults.release,'committed upload without acknowledgement');
      assert.ok(!(await page.textContent('#sync-status')).startsWith('Synced'));
      await a.edit('fromphone','second version');
    } finally { faults.release?.(); }
    await a.done();
    await b.sync();
    assert.equal((await b.word('fromphone')).notes,'second version');
    console.log('PASS: a second edit during upload survives the earlier acknowledgement');
    faults.interrupted=false;
    faults.drop=true;
    await a.type('fromphone',true);
    await page.click('#sync-now');
    await until(()=>faults.interrupted,'lost response before automatic retry');
    await a.done();
    assert.equal(faults.batches.at(-1),faults.batches.at(-2));
    await b.sync();
    assert.equal((await b.word('fromphone')).masteryPasses,1);
    console.log('PASS: automatic retry after lost acknowledgement without refreshing');
  } catch (error) {
    console.log(sql("select state,wait_event_type,wait_event from pg_stat_activity where datname='postgres'"));
    for (const d of [a,b]) console.error('Sync status:',await d.p.locator('#sync-status').textContent({timeout:1000}).catch(()=>'-'));
    throw error;
  } finally { await phone.close(); }
}
