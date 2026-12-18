import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export async function testMigration({page,sql,faults,email}) {
  const el=id=>page.locator('#migration-'+id);
  const click=id=>el(id).click();
  const result=part=>el('result').filter({hasText:part}).waitFor({timeout:18000});
  const preview=async()=>{
    await click('preview');
    await el('upload').waitFor();
  };
  async function confirm(accept=true) {
    const dialog=page.waitForEvent('dialog',{timeout:6000});
    const clicked=click('upload');
    const d=await dialog;
    await (accept?d.accept():d.dismiss());
    await clicked;
    assert.ok(d.message().includes(email));
  }
  async function file(obj) {
    await el('source').selectOption('file');
    await el('file').setInputFiles({name:'study.json',mimeType:'application/json',
      buffer:Buffer.from(typeof obj==='string'?obj:JSON.stringify(obj))});
  }
  async function download(id) {
    const event=page.waitForEvent('download');
    await click(id);
    return readFileSync(await (await event).path(),'utf8');
  }
  const guest=()=>page.evaluate(()=>localStorage.vocatech_data_v2);
  const account=()=>page.evaluate(()=>localStorage[Object.keys(localStorage).find(k=>k.startsWith('vocatech_account_v1:'))]);
  const originalAccount=await account();
  const source=JSON.parse(await guest());
  const first=source.quizzes.QZ1[0], second=source.quizzes.QZ1[1];
  first.masteryPasses=3; first.status='archived'; first.notes='My private notes';
  second.masteryPasses=2;
  source.missed[second.id]={count:4,wordId:second.id,quizId:'QZ1',word:second.word};
  source.settings.theme='sepia'; source.settings.showPartsOfSpeech=false;
  source.settings.mode='recall'; source.settings.currentQuiz='QZ87';
  source.settings.quizNames={QZ87:'My quiz'};
  source.quizzes.QZ87=[{word:'personalword',id:'QZ87- 42',meaning:'my meaning',example:'',status:'active',
    masteryPasses:1,usage:'my usage',synonyms:['test'],variants:['example'],partsOfSpeech:['Noun']}];
  source.quizzes.QZ86.pop();
  source.history=[{id:'saved-session',timestamp:1767225600123,date:'2026-01-01',time:'00:00:00',
    quizId:'QZ1',mode:'story',wordsTyped:35,charsTyped:201,correctChars:199,accuracy:99,wpm:37,durationMs:65123}];
  source.pausedSession={queue:[{quizId:'QZ87',wordId:'QZ87- 42'}],quizId:'QZ87',mode:'words-only',
    index:0,elapsedMs:1500,itemPrevInput:'per',stats:{typed:3,correct:3,errors:0}};
  const raw=JSON.stringify(source);
  await page.evaluate(value=>{localStorage.vocatech_data_v2=value;localStorage.vocatech_restore_v2=value;},raw);
  async function open() {
    await page.reload();
    await page.waitForSelector('#account-logout');
    await el('panel').evaluate(d=>d.open=true);
  }
  try {
    await open();
    await el('detected').filter({hasText:'2 guest'}).waitFor();
    assert.equal(await download('export'),raw);
    await file('{"broken"');
    await click('preview'); await result('Invalid JSON');
    await file({...source,history:[...source.history,...source.history]});
    await click('preview'); await result('duplicate session');
    assert.ok(await el('upload').isHidden());
    assert.equal(sql('select count(*) from sync_state'),'0');
    await el('source').selectOption('vocatech_data_v2');
    await preview(); await confirm(false); await result('cancelled');
    assert.equal(faults.uploads,undefined);
    console.log('PASS: source detection, exact JSON export, invalid input and cancellation without upload');
    faults.failBefore=true;
    await confirm(); await result('Could not confirm');
    assert.equal(sql('select count(*) from sync_state'),'0');
    assert.equal(await guest(),raw);
    const broken=structuredClone(source);
    broken.history[0].date='2026-02-31';
    await file(broken);
    await click('preview'); await result('no valid local date');
    // Fail the final receipt insert after every study row has been written.
    sql('alter table migration_receipts add constraint simulated_failure check (false)');
    await el('source').selectOption('vocatech_data_v2');
    await preview(); await confirm(); await result('Database rejected');
    sql('alter table migration_receipts drop constraint simulated_failure');
    for (const table of ['sync_state','user_words','user_quizzes','word_progress','migration_receipts'])
      assert.equal(sql('select count(*) from '+table),'0');
    console.log('PASS: interruption before upload and atomic rollback on a late server error');
    await open(); await preview(); await confirm(); await result('Migration verified');
    const report=JSON.parse(await download('report'));
    assert.equal(report.status,'Verified');
    assert.deepEqual(report.sourceCounts,report.after);
    assert.equal(report.after.words,900);
    assert.equal(report.after.passes,6);
    assert.equal(report.after.archived,1);
    assert.equal(report.after.missed,4);
    assert.equal(report.after.sessions,1);
    assert.ok(report.after.paused);
    assert.equal(sql("select local_word_id from user_words where word='personalword'"),'QZ87- 42');
    assert.equal(sql("select count(*) from user_words where deleted_at is not null"),'1');
    assert.equal(sql("select notes from user_words where local_word_id='QZ1- 1'"),'My private notes');
    assert.equal(sql("select wpm||':'||duration_ms from practice_sessions"),'37:65123');
    assert.equal(sql("select display_name from user_quizzes where quiz_code='QZ87'"),'My quiz');
    console.log('PASS: verified cloud migration',JSON.stringify(report.after),'compared keys:',report.comparedKeys);
    const uploads=faults.uploads;
    await file({app:'VocaTech',format:'vocatech-backup',version:2,data:source});
    await click('preview'); await result('Already migrated');
    assert.equal(faults.uploads,uploads);
    assert.equal(sql('select count(*) from migration_receipts'),'1');
    assert.equal(await guest(),raw);
    assert.equal(await account(),originalAccount);
    console.log('PASS: pre-rename wrapper matches initial migration; both original workspaces intact');
    const changed=structuredClone(source);
    changed.quizzes.QZ87[0].word='differentword';
    await file(changed);
    await click('preview'); await result('Blocked: conflicting IDs');
    assert.ok(await el('upload').isHidden());
    changed.quizzes.QZ87[0].word='personalword';
    changed.settings.theme='dark';
    changed.quizzes.QZ1[0].notes='changed notes';
    changed.quizzes.QZ1[0].masteryPasses=0;
    changed.quizzes.QZ1[0].status='active';
    await file(changed);
    await preview();
    assert.ok((await el('result').textContent()).includes('s:theme'));
    assert.match(await el('values').textContent(),/Cloud: "sepia"\nProposed: "dark"/);
    const previous=JSON.parse(await download('cloud'));
    assert.equal(previous.data.settings.theme,'sepia');
    await confirm(false);
    assert.equal(sql('select theme from user_preferences'),'sepia');
    faults.failAfter=true;
    await confirm(); await result('Could not confirm');
    await open(); await file(changed); await click('preview'); await result('Already migrated');
    assert.equal(sql('select theme from user_preferences'),'dark');
    assert.equal(sql("select count(*) from archived_words"),'1');
    assert.equal(sql('select count(*) from practice_sessions'),'1');
    assert.equal(sql('select count(*) from migration_receipts'),'2');
    console.log('PASS: existing cloud preview, backup, explicit approval, lost response recovery and no mastery regression');
    await file({words:[{word:'legacyword',definition:'older meaning'}],recycleBin:['recovered']});
    await preview();
    await confirm(); await result('Migration verified');
    assert.equal(sql("select count(*) from user_words where quiz_code='OTHER' and word in ('legacyword','recovered')"),'2');
    assert.equal(sql('select theme from user_preferences'),'dark');
    assert.equal(await guest(),raw);
    assert.equal(await page.evaluate(()=>localStorage.vocatech_restore_v2),raw);
    assert.equal(await account(),originalAccount);
    console.log('PASS: legacy words and recycle bin, original guest, restore point and account unchanged');
    page.once('dialog',d=>d.accept());
    await page.click('#sync-now');
    await page.locator('#sync-status').filter({hasText:'Synced · Server revision'}).waitFor();
    const event=page.waitForEvent('download');
    await page.click('#settings-export-json');
    const after=JSON.parse(readFileSync(await (await event).path(),'utf8')).data;
    assert.equal(after.quizzes.QZ87[0].id,'QZ87- 42');
    assert.equal(after.quizzes.QZ1[0].status,'archived');
    assert.equal(after.history.length,1);
    assert.equal(after.pausedSession.itemPrevInput,'per');
    assert.equal(after.quizzes.QZ86.length,source.quizzes.QZ86.length);
    console.log('PASS: separate opt-in sync retrieves migrated data, including paused session and deleted book position');
    await el('source').selectOption('account');
    await preview();
    await confirm(); await result('Migration verified');
    const saved=await page.evaluate(()=>Object.keys(localStorage).find(k=>k.startsWith('vocatech_migration_original_v1:')));
    assert.ok(await page.evaluate(k=>localStorage[k].startsWith('vt1:'),saved));
    await el('source').selectOption(saved);
    assert.deepEqual(JSON.parse(await download('export')).data,after);
    await click('preview'); await result('Already migrated');
    assert.equal(sql('select count(*) from practice_sessions'),'1');
    console.log('PASS: encrypted account original retained, exportable and replay-safe');
  } catch(error) {
    console.error('Migration UI:',(await el('result').textContent()).slice(0,350));
    throw error;
  }
}
