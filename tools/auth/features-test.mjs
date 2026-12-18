import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, rmSync, copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const url=new URL('../../dist/VocaTech I.html',import.meta.url).href;
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome'});
const dir=mkdtempSync(join(tmpdir(),'vt-test-'));
const errors=[];
const pct=(values,p)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
async function open(mobile=false) {
  const page=await browser.newPage({isMobile:mobile,hasTouch:mobile,
    viewport:mobile?{width:390,height:844}:{width:1440,height:900}});
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>errors.push(e.message));
  if(mobile) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate',{rate:4});
  return page;
}

async function benchmark(mobile) {
  const loads=[],input=[],paint=[];
  for(let i=0;i<5;i++) {
    const p=await open(mobile);
    await p.goto(url);
    await p.waitForSelector('#vocab-list .reader-row');
    const perf=await p.evaluate(async()=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return [performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,
        performance.getEntriesByName('first-contentful-paint')[0]?.startTime];
    });
    loads.push(perf[0]);
    if(perf[1]) paint.push(perf[1]);
    await p.click('[data-view=practice]');
    await p.selectOption('#practice-mode-select','story');
    await p.click('#btn-practice-start');
    input.push(...await p.evaluate(()=>{
      const el=document.getElementById('practice-input'), times=[];
      const target=document.getElementById('prompt-text').textContent;
      for(const ch of target.slice(0,100)) {
        el.value+=ch;
        const start=performance.now();
        el.dispatchEvent(new Event('input',{bubbles:true}));
        times.push(performance.now()-start);
      }
      if(JSON.parse(localStorage.vocatech_data_v2).pausedSession.itemPrevInput!==target.slice(0,100))
        throw Error('Missing checkpoint');
      return times;
    }));
    await p.context().close();
  }
  console.log(mobile?'phone 4x':'desktop',JSON.stringify({DOMContentLoaded:pct(loads,.5),FCP:pct(paint,.5),
    inputMedian:pct(input,.5),inputP95:pct(input,.95),over16ms:input.filter(t=>t>16).length}));
}

async function features(mobile) {
  const p=await open(mobile);
  const tab=view=>p.click(`[data-view="${view}"]`);
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.vocatech_data_v2));
  const download=async id=>{
    const event=p.waitForEvent('download');
    await p.click(id);
    return (await event).path();
  };
  await p.goto(url);
  await p.waitForSelector('#vocab-list .reader-row');
  await p.keyboard.press('Control+k');
  await p.waitForSelector('#cmdk-input');
  await p.keyboard.press('Escape');
  await tab('settings');
  await p.keyboard.press('Alt+n');
  assert.ok(await p.locator('#quick-word').evaluate(e=>e===document.activeElement));
  await p.selectOption('#entry-category','OTHER');
  await p.fill('#bulk-input','testalpha, testbeta');
  await p.click('#btn-bulk-preview');
  await p.click('#btn-bulk-add');
  for(const theme of ['light','sepia','system','dark']) {
    await p.click(`[data-theme-option=${theme}]`);
    assert.equal((await state()).settings.theme,theme);
  }
  await p.reload();
  assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
  await tab('practice');
  await p.selectOption('#practice-quiz-select','OTHER');
  await p.selectOption('#practice-mode-select','words-only');
  await p.click('#btn-practice-start');
  await p.keyboard.type('x');
  await p.keyboard.press('Backspace');
  await p.keyboard.type('testalpha',{delay:15});
  assert.equal(await p.textContent('#prompt-text'),'testbeta');
  await p.keyboard.type('testbeta',{delay:15});
  const [h]=(await state()).history;
  assert.equal(h.wordsTyped,2);
  assert.equal(h.charsTyped,18);
  assert.equal(h.correctChars,17);
  assert.equal(h.accuracy,94.4);
  assert.ok(h.durationMs>0);
  assert.equal(h.wpm,Math.round(18*12000/h.durationMs));
  await tab('progress');
  assert.equal(await p.textContent('#stat-total-typed'),'2');
  assert.equal(await p.textContent('#stat-avg-accuracy'),'94.4%');
  assert.equal(await p.textContent('#stat-avg-wpm'),String(h.wpm));
  assert.equal(await p.locator('#calendar-grid .cal-cell').count(),42);
  await tab('vocabulary');
  const row=p.locator('#vocab-list .reader-row').filter({hasText:'testalpha'});
  for(let i=1;i<=3;i++) {
    await row.evaluate(d=>d.open=true);
    await row.locator('[data-action=mastery]').click();
    await p.fill('#mastery-input','testalpha');
    await p.click('#mastery-submit');
    if(await p.locator('#mastery-close').count()) await p.click('#mastery-close');
    assert.equal((await state()).quizzes.OTHER[0].masteryPasses,i);
  }
  await tab('search');
  await p.fill('#global-search-input','test');
  await p.selectOption('#global-filter-quiz','OTHER');
  await p.selectOption('#global-filter-mastery','archived');
  assert.equal(await p.locator('#global-search-results .search-result').count(),1);
  assert.match(await p.textContent('#global-search-results'),/testalpha/);
  await tab('archive');
  const docx=join(dir,'saved.docx');
  copyFileSync(await download('#btn-export-docx'),docx);
  execFileSync('unzip',['-t',docx]);
  assert.match(execFileSync('unzip',['-p',docx,'word/document.xml'],{encoding:'utf8'}),/testalpha/);
  execFileSync('libreoffice',['-env:UserInstallation='+pathToFileURL(join(dir,'profile')).href,'--headless',
    '--convert-to','txt:Text','--outdir',dir,docx],{timeout:30000});
  assert.match(readFileSync(join(dir,'saved.txt'),'utf8'),/testalpha/);
  const file=await download('#btn-export-json');
  const saved=JSON.parse(readFileSync(file,'utf8'));
  assert.equal(saved.version,2);
  await p.click('#archive-list [data-action=restore]');
  assert.equal((await state()).quizzes.OTHER[0].status,'active');
  p.once('dialog',d=>d.accept());
  await p.setInputFiles('#import-json-input',{name:'saved.json',mimeType:'application/json',buffer:readFileSync(file)});
  await p.waitForFunction(()=>JSON.parse(localStorage.vocatech_data_v2).quizzes.OTHER[0].status==='archived');
  const restored=await state();
  assert.deepEqual(restored.history,saved.data.history);
  assert.deepEqual(restored.quizzes.OTHER,saved.data.quizzes.OTHER);
  console.log('PASS:',mobile?'mobile':'desktop','shortcuts, bulk add, themes, advancement, accuracy/WPM, progress, mastery, search, archive, DOCX with LibreOffice, restore and JSON round trip');
  await p.context().close();
}

try {
  if(process.argv.includes('--bench')) {
    await benchmark(false);
    await benchmark(true);
  } else {
    const p=await open();
    await p.addInitScript({path:fileURLToPath(new URL('../../tests/reader_e2e.js',import.meta.url))});
    await p.goto(url);
    const result=JSON.parse(await p.textContent('#e2e-result'));
    assert.deepEqual([...result.failures,...result.errors],[]);
    console.log('PASS: reader assertions',result.passed);
    await p.context().close();
    const quiz=await open();
    await quiz.goto(url);
    await quiz.click('[data-view=practice]');
    await quiz.selectOption('#practice-quiz-select','QZ86');
    for(const mode of ['word-sentence','definitions','sentences-only','recall','words-only','story']) {
      await quiz.selectOption('#practice-mode-select',mode);
      await quiz.click('#btn-practice-start');
      for(const word of mode==='story'?['story']:['wanton','willful','wistful','zealous']) {
        const target=await quiz.textContent('#prompt-text');
        assert.ok(target.length);
        if(mode==='story') {
          const first=await quiz.locator('#prompt-text span').first().elementHandle();
          for(const value of ['X',target.slice(0,20),target.slice(0,4),target+'!',target.slice(0,9)]) {
            await quiz.fill('#practice-input',value);
            if(value.length<=target.length) {
              assert.equal(await quiz.locator('#prompt-text .next').textContent(),target[value.length]);
              assert.equal(await quiz.locator('#prompt-text .wrong').count(),value==='X'?1:0);
            } else assert.equal(await quiz.locator('#prompt-text .extra').count(),1);
            if(value.length===4) assert.ok(await first.evaluate(e=>e.isConnected));
          }
        }
        await quiz.fill('#practice-input',mode==='recall'?word:target);
        if(mode==='recall') await quiz.press('#practice-input','Enter');
      }
      assert.equal(await quiz.textContent('#practice-label'),'Session summary',mode);
      assert.equal(await quiz.evaluate(()=>JSON.parse(localStorage.vocatech_data_v2).history.at(-1).mode),mode);
    }
    console.log('PASS: six complete QZ86 modes, story corrections, deletion and overflow');
    await quiz.context().close();
    const quick=await open();
    await quick.goto(url+'?view=settings');
    await quick.keyboard.press('Alt+n');
    assert.equal(await quick.textContent('#quick-next-id'),'QZ1- 12');
    assert.equal(await quick.locator('#manage-word option').count(),11);
    await quick.selectOption('#entry-category','QZ2');
    assert.equal(await quick.textContent('#quick-next-id'),'QZ2- 12');
    for(const word of ['brisk','BRISK']) {
      await quick.fill('#quick-word',word);
      await quick.press('#quick-word','Enter');
      assert.equal(await quick.textContent('#quick-next-id'),'QZ2- 13');
      assert.ok(await quick.locator('#quick-word').evaluate(e=>document.activeElement===e));
    }
    assert.match(await quick.textContent('#quick-add-msg'),/Duplicate word/);
    console.log('PASS: Settings launch, Quick Add numbering, focus and duplicate rejection');
    await quick.context().close();
    await features(false);
    await features(true);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  rmSync(dir,{recursive:true,force:true});
}
