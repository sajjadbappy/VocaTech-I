// Optional integration suite. All study data lives in disposable browser contexts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { once } = require('node:events');
const { chromium } = require('playwright-core');
const { spawnSync } = require('node:child_process');
const { X509Certificate, createHash } = require('node:crypto');
const { preview } = require('../serve.mjs');
const executablePath = process.env.CHROME_BIN || (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome');
const errors = [];
let origin, browser;
const tab = (p, view) => p.click(`[data-view="${view}"]`);
const state = p => p.evaluate(() => JSON.parse(localStorage.vocatech_data_v2));
async function page(width = 1440) {
  const p = await browser.newPage({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
  p.setDefaultTimeout(8000);
  p.on('pageerror', e => errors.push(e.name));
  p.context().on('request', req => {
    if (/^https?:/.test(req.url()) && (new URL(req.url()).origin !== origin || req.method() !== 'GET')) {
      errors.push('Unexpected network request');
    }
  });
  return p;
}

// Runs inside the disposable reader page after load.
function checkReader() {
  let passed = 0;
  function check(ok, label) {
    if (!ok) throw Error(label);
    passed++;
  }
  const id = name => document.getElementById(name);
  const tab = name => document.querySelector(`[data-view="${name}"]`).click();
  const saved = () => JSON.parse(localStorage.getItem('vocatech_data_v2'));
  function select(name, value) {
    id(name).value = value;
    id(name).dispatchEvent(new Event('change', {bubbles:true}));
  }
  function type(text) {
    id('practice-input').value = text;
    id('practice-input').dispatchEvent(new Event('input', {bubbles:true}));
  }

  check(id('stat-total-words').textContent === '899', 'All book memberships load');
  check(!id('view-vocabulary').classList.contains('hidden'), 'The reader opens first');
  check(id('manual-panel').contains(id('quick-word')), 'Entry belongs to Settings');
  select('vocab-quiz-select', 'QZ86');
  let rows = id('vocab-list').querySelectorAll('details');
  check(rows.length === 4 && rows[3].querySelector('strong').textContent === 'zealous', 'Final quiz is in book order');
  rows[3].querySelector('summary').click();
  const links = rows[3].querySelectorAll('.reader-lookups a');
  check(rows[3].open && links.length === 3 && links[0].hostname === 'dictionary.cambridge.org' &&
    links[1].hostname === 'www.oxfordlearnersdictionaries.com' &&
    links[2].href === 'https://en.wiktionary.org/wiki/Special:Search?search=zealous', 'All three dictionary lookups');
  check(rows[3].querySelector('.reader-typing').textContent.includes(VocaBook.typing.QZ86[3].sentence), 'Typing sentence in reader');
  select('vocab-quiz-select', 'QZ1');
  check(id('quiz-reading').querySelectorAll('li').length === 10 && id('quiz-reading').querySelectorAll('a').length > 10 &&
    id('book-notes').querySelectorAll('h4').length === 2, 'Usage citations and both source sections');

  tab('practice');
  select('practice-mode-select', 'story');
  select('practice-quiz-select', 'OTHER');
  check(id('btn-practice-start').disabled, 'Manual categories have no story');
  select('practice-quiz-select', 'QZ1');
  id('btn-practice-start').click();
  const story = VocaBook.stories.QZ1.text;
  check(id('prompt-text').textContent === story && id('prompt-text').querySelectorAll('strong').length === 11, 'One complete story with bold vocabulary');
  type('X');
  type(story.slice(0, 34));
  id('btn-practice-pause').click();
  const paused = saved();
  check(paused.pausedSession.queue.length === 1 && VocaCore.validateAndNormalizeImport(paused, null).ok, 'Paused story is valid saved data');
  id('btn-practice-resume').click();
  check(id('practice-input').value === story.slice(0, 34), 'Partial story resumes');
  type(story);
  const finished = saved();
  check(finished.history[0].mode === 'story' && finished.history[0].wordsTyped === story.split(/\s+/).length &&
    !Object.keys(finished.missed).length && !finished.pausedSession, 'Story history and missed words stay separate');
  id('btn-retry-session-mistakes').click();
  check(id('prompt-text').textContent === story && !id('practice-input').value, 'Retry starts the story again');
  type(story);
  select('practice-mode-select', 'word-sentence');
  id('btn-practice-start').click();
  check(id('prompt-text').textContent === 'abash ' + VocaBook.typing.QZ1[0].sentence, 'Headword followed by one space and story sentence');
  id('btn-practice-pause').click();
  id('btn-practice-discard').click();

  tab('settings');
  id('manual-panel').open = true;
  select('entry-category', 'OTHER');
  id('quick-word').value = 'manual test';
  id('btn-quick-add').click();
  check(id('manage-word').value === 'OTHER- 1', 'Added word has a stable ID');
  id('manage-edit').click();
  id('edit-meaning').value = 'personal meaning';
  id('edit-save').click();
  id('bulk-input').value = 'second word, third word';
  id('btn-bulk-preview').click();
  id('btn-bulk-add').click();
  tab('vocabulary');
  rows = id('vocab-list').querySelectorAll('details');
  check(rows.length === 3 && rows[0].textContent.includes('personal meaning'), 'Editing and bulk paste reach the reader');
  rows[0].open = true;
  rows[0].querySelector('[data-action="practise"]').click();
  check(!id('view-practice').classList.contains('hidden') && !id('practice-input').disabled, 'Practice starts from a word');
  return passed;
}

async function storage() {
  for (const scenario of ['blocked','invalid','future','existing','quota']) {
    const p = await page();
    if (scenario === 'blocked') {
      await p.addInitScript(() => Object.defineProperty(window,'localStorage',{
        get() { throw new DOMException('Blocked','SecurityError'); }
      }));
    }
    await p.goto(origin);
    await p.waitForSelector('.reader-row');
    if (scenario !== 'blocked') {
      await p.evaluate(scenario => {
        const data = JSON.parse(localStorage.vocatech_data_v2);
        VocaCore.deleteWord(data, 'QZ86','QZ86- 4');
        data.settings.theme = 'sepia';
        data.quizzes.QZ1[0].masteryPasses = 2;
        if (scenario === 'future') data.settings.bookEdition = 99;
        localStorage.vocatech_data_v2 = scenario === 'invalid' ? '{' : JSON.stringify(data);
        localStorage.vocatech_restore_v2 = 'occupied';
        localStorage.vocatech_before_upgrade_v2 = 'older';
        localStorage['vocatech_account_v1:synthetic'] = 'vt1:untouched';
        sessionStorage.before = JSON.stringify(localStorage);
      },scenario);
      await p.reload();
      assert.ok(await p.evaluate(() => sessionStorage.before === JSON.stringify(localStorage)));
    }
    if (scenario === 'existing') {
      assert.equal(await p.getAttribute('html','data-theme'),'sepia');
      assert.equal((await state(p)).quizzes.QZ86.length,3);
      await tab(p,'practice');
      await p.selectOption('#practice-mode-select','story');
      await p.click('#btn-practice-start');
      await p.fill('#practice-input','A');
      await p.reload();
      await p.click('#btn-practice-resume');
      assert.equal(await p.inputValue('#practice-input'),'A');
      assert.equal((await state(p)).quizzes.QZ1[0].masteryPasses,2);
      assert.ok(await p.evaluate(() => localStorage['vocatech_account_v1:synthetic']==='vt1:untouched'));
    } else {
      if (scenario === 'quota') await p.evaluate(() => {
        Storage.prototype.setItem = () => { throw new DOMException('Full','QuotaExceededError'); };
      });
      await tab(p,'settings');
      await p.click('[data-theme-option=dark]');
      assert.ok(await p.isVisible('#storage-warning'));
      if (scenario !== 'blocked') assert.ok(await p.evaluate(() => sessionStorage.before === JSON.stringify(localStorage)));
    }
    await p.context().close();
  }
  console.log('PASS: blocked, damaged, future, existing and full storage; interrupted practice');
}

async function download(p, selector) {
  const [file] = await Promise.all([p.waitForEvent('download'), p.click(selector)]);
  return fs.readFileSync(await file.path());
}
async function features(width) {
  const p = await page(width);
  await p.goto(origin+'/?view=search');
  assert.ok(await p.isVisible('#view-vocabulary'));
  assert.equal(await p.textContent('.reader-meaning >> nth=0'),(await state(p)).quizzes.QZ1[0].meaning);
  for (const name of ['story','usage','sources']) {
    await p.click('#read-'+name);
    assert.ok(await p.isVisible('#'+name+'-dialog'));
    if (name === 'story') assert.equal(await p.textContent('#story-copy'),await p.evaluate(()=>VocaBook.stories.QZ1.text));
    await p.keyboard.press('Escape');
    await p.waitForSelector('#'+name+'-dialog',{state:'hidden'});
  }
  await p.click('#quiz-next');
  assert.equal(await p.inputValue('#vocab-quiz-select'),'QZ2');
  await p.click('#quiz-prev');
  assert.equal(await p.inputValue('#vocab-quiz-select'),'QZ1');
  await p.click('#reader-practice');
  await p.fill('#practice-input','aba');
  await tab(p,'vocabulary');
  await p.click('#reader-practice');
  assert.equal((await state(p)).pausedSession.itemPrevInput,'aba');
  await p.click('#btn-practice-discard');
  await tab(p,'vocabulary');
  await p.click('#reader-add');
  assert.ok(await p.isVisible('#quick-word'));
  await p.click('#toggle-theme');
  assert.equal(await p.getAttribute('html','data-theme'),(await state(p)).settings.theme);
  const views = ['practice','vocabulary','progress','archive','settings'];
  assert.deepEqual(await p.locator('#main-nav button').allTextContents(), ['Practice','Vocabulary','Progress','Archive','Settings']);
  for (const v of views) {
    await tab(p,v);
    await p.reload();
    assert.ok(await p.isVisible('#view-'+v), v);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), `${v} overflow at ${width}`);
  }
  await p.keyboard.press('Control+k');
  await p.waitForSelector('#cmdk-input');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Alt+n');
  assert.ok(await p.evaluate(() => document.activeElement.id === 'quick-word'));
  p.once('dialog', d => d.accept('Practice list'));
  await p.click('#category-new');
  await p.fill('#quick-word','testalpha');
  await p.check('#quick-parts input[value=Noun]');
  await p.click('#btn-quick-add');
  await p.fill('#bulk-input','testbeta, testgamma');
  await p.click('#btn-bulk-preview');
  await p.click('#btn-bulk-add');
  await p.selectOption('#manage-word','QZ87- 3');
  await p.click('#manage-delete');
  await p.click('#delete-cancel');
  assert.equal((await state(p)).quizzes.QZ87.length,3);
  await p.click('#manage-delete');
  await p.click('#delete-confirm');
  const saved = await state(p);
  assert.equal(saved.settings.quizNames.QZ87,'Practice list');
  assert.deepEqual(saved.quizzes.QZ87[0].partsOfSpeech,['Noun']);
  assert.equal(saved.quizzes.QZ87.length,2);
  for (const theme of ['light','sepia','system','dark']) {
    await p.click(`[data-theme-option=${theme}]`);
    assert.equal((await state(p)).settings.theme,theme);
  }
  await tab(p,'practice');
  await p.selectOption('#practice-quiz-select','QZ87');
  await p.selectOption('#practice-mode-select','words-only');
  await p.click('#btn-practice-start');
  await p.keyboard.type('x');
  await p.keyboard.press('Backspace');
  await p.keyboard.type('testalphatestbeta',{delay:15});
  const result = await state(p);
  const [h] = result.history;
  assert.deepEqual([h.wordsTyped,h.charsTyped,h.correctChars,h.accuracy],[2,18,17,94.4]);
  assert.equal(h.wpm,Math.round(18*12000/h.durationMs));
  assert.ok(result.missed['QZ87- 1']);
  await p.click('#btn-retry-session-mistakes');
  assert.equal(await p.textContent('#prompt-text'),'testalpha');
  await p.fill('#practice-input','testalpha');
  await tab(p,'progress');
  assert.equal(await p.locator('#calendar-grid .cal-cell').count(),42);
  assert.equal(await p.textContent('#stat-total-typed'),'3');
  await tab(p,'vocabulary');
  const row = p.locator('#vocab-list .reader-row').first();
  await row.locator('summary').click();
  await row.locator('[data-action=mastery]').click();
  for (let i=1;i<=3;i++) {
    await p.fill('#mastery-input','testalpha');
    await p.click('#mastery-submit');
    assert.equal((await state(p)).quizzes.QZ87[0].masteryPasses,i);
  }
  await p.fill('#vocab-search-input','test');
  await p.click('#vocab-filter-toggle');
  await p.selectOption('#vocab-filter-quiz','QZ87');
  await p.selectOption('#vocab-filter-mastery','archived');
  assert.equal(await p.locator('#vocab-search-results .search-result').count(),1);
  assert.match(await p.textContent('#vocab-search-results'),/testalpha/);
  await tab(p,'archive');
  const docx = await download(p,'#btn-export-docx');
  assert.ok(docx.includes('word/document.xml') && docx.includes('testalpha'));
  const backup = await download(p,'#btn-export-json');
  const exported = JSON.parse(backup);
  assert.equal(exported.version,2);
  await p.click('#archive-list [data-action=restore]');
  assert.equal((await state(p)).quizzes.QZ87[0].status,'active');
  const before = await state(p);
  let dialogs = 0, accept = false;
  p.on('dialog',d => { dialogs++; return accept ? d.accept() : d.dismiss(); });
  async function upload(buffer, expected) {
    await p.setInputFiles('#import-json-input',{name:'test.json',mimeType:'application/json',buffer});
    await p.waitForFunction(text => document.querySelector('#archive-msg').textContent.includes(text), expected);
  }
  await upload(Buffer.from('{'),'failed');
  assert.equal(dialogs,0);
  await upload(backup,'cancelled');
  assert.equal(dialogs,1);
  assert.deepEqual(await state(p),before);
  accept = true;
  await upload(backup,'Imported');
  assert.equal(dialogs,2);
  const restored = await state(p);
  assert.deepEqual(restored.history,exported.data.history);
  assert.deepEqual(restored.quizzes.QZ87,exported.data.quizzes.QZ87);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.vocatech_restore_v2).data),before);
  await tab(p,'settings');
  await p.click('#btn-restore-point');
  assert.equal((await state(p)).quizzes.QZ87[0].status,'active');
  await tab(p,'archive');
  await upload(Buffer.from(JSON.stringify({words:['abash'],trash:['abate']})),'Legacy');
  const legacyState = await state(p);
  const bookCounts = await p.evaluate(()=>VocaBook.quizzes.map(q=>q.length));
  assert.equal(legacyState.quizzes.OTHER.length,2);
  assert.equal(bookCounts.reduce((a,b)=>a+b,0),899);
  for (let i=1;i<=86;i++) {
    assert.equal(legacyState.quizzes['QZ'+i].length,bookCounts[i-1],`legacy import restores QZ${i}`);
  }
  assert.equal(legacyState.quizzes.OTHER.map(w=>w.word).sort().join(','),'abash,abate');
  assert.equal(dialogs,4);
  await p.context().close();
  console.log('PASS:',width,'navigation, categories, deletion, themes, scoring, retry, mastery, search, DOCX and backup recovery');
}

async function crossTab() {
  const context = await browser.newContext({viewport:{width:1200,height:844}});
  async function open(stale) {
    const p = await context.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => errors.push(e.name));
    if (stale) {
      // Simulate a suspended tab that missed storage events and still holds
      // the older in-memory state when the user acts in it.
      await p.addInitScript(() => {
        const add = window.addEventListener;
        window.addEventListener = function (type, fn, opts) {
          if (type === 'storage') { return; }
          return add.call(this, type, fn, opts);
        };
      });
    }
    await p.goto(origin);
    await p.waitForSelector('.reader-row');
    return p;
  }
  try {
    const a = await open(false);
    const stale = await open(true);
    const live = await open(false);
    await live.click('[data-view="practice"]');
    await a.click('[data-view="practice"]');
    await a.selectOption('#practice-mode-select', 'word-sentence');
    await a.click('#btn-practice-start');
    const target = await a.textContent('#prompt-text');
    assert.match(target, /^abash /);
    const partial = target.slice(0, 2);
    await a.fill('#practice-input', 'x');
    await a.waitForTimeout(30);
    await a.fill('#practice-input', partial);
    await a.waitForTimeout(30);
    await a.click('#btn-practice-pause');
    const savedA = await state(a);
    assert.equal(savedA.pausedSession.itemPrevInput, partial);
    assert.equal(Object.keys(savedA.missed).length, 1);
    await live.waitForSelector('#practice-paused-banner:not(.hidden)');

    // A stale tab changing a theme must not overwrite newer paused practice,
    // missed words or settings from another tab.
    await stale.click('[data-view="settings"]');
    await stale.click('[data-theme-option="dark"]');
    await stale.waitForTimeout(120);
    const merged = await state(stale);
    assert.equal(merged.settings.theme, 'dark');
    assert.equal(merged.pausedSession.itemPrevInput, partial);
    assert.equal(Object.keys(merged.missed).length, 1);

    // The first tab refreshes its theme from storage while preserving its
    // paused session, then resumes the partial input normally.
    await a.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    assert.ok(await a.isVisible('#practice-paused-banner'));
    assert.equal(await a.isDisabled('#practice-input'), true);
    await live.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    await a.click('#btn-practice-resume');
    assert.equal(await a.inputValue('#practice-input'), partial);
    await a.fill('#practice-input', target);
    for (let guard = 0; guard < 20 && (await state(a)).history.length === 0; guard++) {
      await a.fill('#practice-input', await a.textContent('#prompt-text'));
    }
    await a.waitForTimeout(120);
    const finished = await state(a);
    assert.equal(finished.settings.theme, 'dark');
    assert.equal(finished.history.length, 1);
    assert.equal(finished.pausedSession, null);
    assert.equal(Object.keys(finished.missed).length, 1);
    await live.waitForSelector('#practice-paused-banner', {state:'hidden'});
    assert.equal((await state(live)).history.length, 1);

    // A second stale action merges again: it keeps its new theme but adopts
    // the completed session and the cleared stale paused snapshot.
    await stale.click('[data-theme-option="light"]');
    await stale.waitForTimeout(120);
    const finalState = await state(stale);
    assert.equal(finalState.settings.theme, 'light');
    assert.equal(finalState.history.length, 1);
    assert.equal(finalState.pausedSession, null);
    assert.equal(Object.keys(finalState.missed).length, 1);
    await a.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
    console.log('PASS: cross-tab merge and storage refresh preserve paused input, missed words and themes');
  } finally {
    await context.close();
  }
}

async function modes() {
  const p = await page();
  await p.goto(origin+'/?view=practice');
  await p.selectOption('#practice-quiz-select','QZ86');
  for (const mode of ['word-sentence','definitions','sentences-only','recall','words-only','story']) {
    await p.selectOption('#practice-mode-select',mode);
    await p.click('#btn-practice-start');
    const words = await p.evaluate(()=>VocaBook.quizzes[85]);
    for (const word of mode==='story'?['story']:words) {
      const target = await p.textContent('#prompt-text');
      assert.ok(target.length);
      await p.fill('#practice-input',mode==='recall'?word:target);
      if (mode==='recall') await p.press('#practice-input','Enter');
    }
    assert.equal((await state(p)).history.at(-1).mode,mode);
  }
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await p.context().setOffline(true);
  await p.reload();
  assert.equal((await state(p)).history.length,6);
  await tab(p,'vocabulary');
  await p.waitForSelector('.reader-row');
  await p.context().close();
  console.log('PASS: six complete modes and offline reload');
}

function server(args) {
  if (!process.env.TEST_HTTPS) return require('node:http').createServer(preview);
  // One ephemeral loopback certificate in memory, never installed or written.
  const result = spawnSync(process.env.OPENSSL || 'openssl',
    ['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout','-','-out','-']);
  if (result.status !== 0) throw Error('OpenSSL failed to generate local test certificate');
  const cert = new X509Certificate(result.stdout);
  const publicKey = cert.publicKey.export({type:'spki',format:'der'});
  // Limit trust to this test certificate for the lifetime of the child browser.
  args.push('--ignore-certificate-errors-spki-list='+createHash('sha256').update(publicKey).digest('base64'));
  return require('node:https').createServer({key:result.stdout,cert:cert.toString()},preview);
}

(async () => {
  const args = [];
  const site = server(args);
  site.listen(0,'127.0.0.1');
  await once(site,'listening');
  origin = `${process.env.TEST_HTTPS?'https':'http'}://127.0.0.1:${site.address().port}`;
  try {
    browser = await chromium.launch({executablePath,args});
    const reader = await page();
    await reader.goto(origin);
    const passed = await reader.evaluate(checkReader);
    assert.equal(passed, 17);
    console.log('PASS: reader assertions',passed);
    await reader.context().close();
    await storage();
    await crossTab();
    await modes();
    for (const width of [1440,390]) await features(width);
    assert.deepEqual(errors,[]);
    console.log('PASS: no page errors or external requests');
  } finally {
    await browser?.close();
    site.close();
  }
})().catch(error => {
  // Avoid dumping application records or downloaded content on assertion failure.
  console.error(error.name, error.code || error.message.slice(0,160),
    error.stack?.split('\n').filter(line=>line.includes('browser.cjs:')).slice(-3));
  process.exitCode = 1;
});
