/* Run from any directory with node tests/test_core.js. */
(function () {
  var core = require('../src/core.js');
  var passed = 0;
  var failed = 0;
  var failures = [];

  function ok(cond, label, detail) {
    if (cond) {
      passed++;
    } else {
      failed++;
      failures.push(label + (detail ? ' :: ' + detail : ''));
      console.log('FAIL  ' + label + (detail ? ' :: ' + detail : ''));
    }
  }

  function eq(actual, expected, label) {
    var a = JSON.stringify(actual);
    var e = JSON.stringify(expected);
    ok(a === e, label, 'expected ' + e + ' got ' + a);
  }

  // ============ Test 1: 86 quiz slots + QZ1 starters ============
  console.log('--- 1. Quiz slots & QZ1 starters ---');
  var ids = core.getQuizIds();
  eq(ids.length, 87, '86 quiz slots + Other words exist');
  var i;
  for (i = 1; i <= 86; i++) {
    eq(ids[i - 1], 'QZ' + i, 'quiz slot QZ' + i + ' exists');
  }
  eq(ids[86], 'OTHER', 'Other words bucket exists');

  var st = core.createDefaultState();
  for (i = 2; i <= 86; i++) {
    eq(st.quizzes['QZ' + i].length, 0, 'QZ' + i + ' starts empty');
  }
  eq(st.quizzes.OTHER.length, 0, 'OTHER starts empty');
  eq(st.quizzes.QZ1.length, 11, 'QZ1 has 11 starters');

  var expectedWords = ['abash', 'abate', 'abdicate', 'aberration', 'abhor', 'abject', 'abnegate', 'abortive', 'abridge', 'absolute', 'absolve'];
  for (i = 0; i < expectedWords.length; i++) {
    var it = st.quizzes.QZ1[i];
    eq(it.id, 'QZ1- ' + (i + 1), 'starter ID exact for ' + expectedWords[i]);
    eq(it.word, expectedWords[i], 'starter word order ' + (i + 1));
    ok(it.meaning && it.meaning.length > 0, 'starter meaning present: ' + it.word);
    ok(it.example && it.example.length > 0, 'starter example present: ' + it.word);
    eq(it.status, 'active', 'starter active: ' + it.word);
    eq(it.masteryPasses, 0, 'starter passes 0: ' + it.word);
  }
  var normalized = core.normalizeState(JSON.parse(JSON.stringify(st)));
  eq(normalized.quizzes.QZ1.length, 11, 'normalizeState keeps 11 QZ1 starters');
  eq(normalized.quizzes.QZ1[0].id, 'QZ1- 1', 'normalizeState keeps exact ID format');
  eq(normalized.version, 2, 'normalized version is 2');

  // ============ Test 2: Numbering, duplicates, edit, bulk ============
  console.log('--- 2. Numbering, duplicates, edit, bulk paste ---');
  var s = core.createDefaultState();
  var r;
  r = core.addWord(s, 'QZ2', 'alpha', 'first letter', 'Alpha begins the alphabet.');
  eq(r.ok, true, 'add first word to QZ2 works');
  eq(r.item.id, 'QZ2- 1', 'first QZ2 word gets QZ2- 1');
  r = core.addWord(s, 'QZ2', 'beta', 'second letter', 'Beta follows alpha.');
  eq(r.item.id, 'QZ2- 2', 'second QZ2 word gets QZ2- 2');
  r = core.addWord(s, 'QZ2', 'Alpha', '', '');
  eq(r.ok, false, 'duplicate within same quiz blocked (case-insensitive)');
  eq(r.reason, 'duplicate', 'duplicate reason reported');
  r = core.addWord(s, 'QZ1', 'abate', '', '');
  eq(r.ok, false, 'duplicate existing QZ1 starter blocked');
  r = core.addWord(s, 'QZ1', 'alpha', '', '');
  eq(r.ok, true, 'same word allowed in a different quiz');
  eq(r.item.id, 'QZ1- 12', 'QZ1 next number after starters is 12');
  r = core.editWord(s, 'QZ1', 'QZ1- 12', 'alpha edited', 'edited meaning', 'Edited example.');
  eq(r.ok, true, 'edit existing word works');
  eq(r.item.id, 'QZ1- 12', 'edit never renumbers ID');
  eq(r.item.word, 'alpha edited', 'edit updates word');
  r = core.addWord(s, 'QZ1', 'nextword', '', '');
  eq(r.item.id, 'QZ1- 13', 'numbering continues after edit');

  // Bulk paste formats
  r = core.bulkAdd(s, 'QZ3', 'one, two, three');
  eq(r.added.length, 3, 'bulk comma-separated adds 3');
  eq(s.quizzes.QZ3[0].id, 'QZ3- 1', 'bulk QZ3 first ID QZ3- 1');
  eq(s.quizzes.QZ3[2].id, 'QZ3- 3', 'bulk QZ3 third ID QZ3- 3');
  r = core.bulkAdd(s, 'QZ4', 'lineone\nlinetwo\nlinethree');
  eq(r.added.length, 3, 'bulk one word per line adds 3');
  eq(s.quizzes.QZ4[2].id, 'QZ4- 3', 'bulk QZ4 third ID QZ4- 3');
  r = core.bulkAdd(s, 'QZ5', 'delta | a change | The delta was small.\nepsilon | fifth letter | Epsilon follows delta.');
  eq(r.added.length, 2, 'bulk word | meaning | example adds 2');
  eq(s.quizzes.QZ5[0].meaning, 'a change', 'bulk pipe meaning saved');
  eq(s.quizzes.QZ5[0].example, 'The delta was small.', 'bulk pipe example saved');
  eq(s.quizzes.QZ5[1].id, 'QZ5- 2', 'bulk pipe numbering per quiz');
  r = core.bulkAdd(s, 'QZ3', 'one, four, two');
  eq(r.added.length, 1, 'bulk duplicate check adds only new word');
  eq(r.duplicates.join(','), 'one,two', 'bulk reports duplicates within selected quiz');
  eq(s.quizzes.QZ3[3].id, 'QZ3- 4', 'added word after duplicates gets next number');
  r = core.bulkAdd(s, 'QZ6', 'x, x, y');
  eq(r.added.length, 2, 'bulk duplicate inside same batch skipped');
  eq(r.duplicates.join(','), 'x', 'bulk reports in-batch duplicate');

  // ============ Test 3: Continuous typing engine helpers ============
  console.log('--- 3. Continuous typing, prompts, accuracy ---');
  var abate = st.quizzes.QZ1[1];
  var targetWS = core.getTypingTarget(abate, 'word-sentence');
  eq(targetWS, abate.word + ' ' + abate.example, 'Word + Sentence prompt is word + one space + sentence');
  eq(core.getDisplayText(abate, 'word-sentence'), targetWS, 'Word + Sentence displays same prompt');
  var solo = core.addWord(s, 'QZ7', 'solo', '', '').item;
  eq(core.getTypingTarget(solo, 'word-sentence'), 'solo', 'no sentence falls back to just the word');
  eq(core.getTypingTarget(abate, 'words-only'), 'abate', 'Words only target');
  eq(core.getTypingTarget(abate, 'definitions'), abate.meaning, 'Definitions target');
  eq(core.getTypingTarget(abate, 'sentences-only'), abate.example, 'Sentences only target');
  eq(core.getTypingTarget(abate, 'recall'), 'abate', 'Recall typing target is the word');
  eq(core.getTypingTarget({text: 'A short story.'}, 'story'), 'A short story.', 'Story uses just the story text');
  eq(core.parseStoryMarkdown('**One** and **one**.').boldRanges, [{start:0,end:3},{start:8,end:11}], 'Repeated story targets stay bold');
  eq(core.getDisplayText(abate, 'recall'), abate.meaning, 'Recall displays meaning clue');

  function simulate(item, mode, inputs) {
    var target = core.getTypingTarget(item, mode);
    var stats = { typed: 0, correct: 0, errors: 0 };
    var prev = '';
    var advanced = false;
    var k, info;
    for (k = 0; k < inputs.length; k++) {
      info = core.applyTypingInput(stats, prev, inputs[k], target);
      prev = inputs[k];
      if (prev === target) { advanced = true; }
    }
    return { target: target, stats: stats, advanced: advanced, accuracy: core.accuracyFromStats(stats) };
  }

  var target = targetWS;
  var seq = [target.charAt(0), target.slice(0, 2), target.slice(0, 6)];
  // clean full typing
  var simClean = simulate(abate, 'word-sentence', seq.concat([target]));
  eq(simClean.advanced, true, 'matching entire prompt triggers advance without Enter');
  eq(simClean.accuracy, 100, 'clean typing accuracy 100');
  // typo then correction: add a wrong char after "abate"
  var withTypo = [target.slice(0, 6), target.slice(0, 6) + 'X'];
  eq(simulate(abate, 'word-sentence', withTypo).advanced, false, 'typo blocks advancement');
  // backspace to prefix then complete
  var correctedSeq = [target.slice(0, 6), target.slice(0, 6) + 'X', target.slice(0, 6), target];
  var simCorr = simulate(abate, 'word-sentence', correctedSeq);
  eq(simCorr.advanced, true, 'corrected text advances once exact');
  ok(simCorr.accuracy < 100, 'corrected typo still counts against accuracy', 'accuracy=' + simCorr.accuracy);
  eq(simCorr.stats.typed, target.length + 1, 'backspace itself is not counted as typed char');
  eq(simCorr.stats.errors, 1, 'one typo recorded');
  // Not-yet-complete prefix does not advance
  eq(simulate(abate, 'word-sentence', [target.slice(0, target.length - 1)]).advanced, false, 'partial prompt does not advance');

  // ============ Test 4: Mastery, 3 passes, reload, archive, restore ============
  console.log('--- 4. Mastery, reload persistence, archive, restore ---');
  var ms = core.createDefaultState();
  var mItem = ms.quizzes.QZ1[0];
  var mTarget = core.getMasteryTarget(mItem);
  eq(mTarget, mItem.word + ' ' + mItem.example, 'mastery target = word + sentence');
  var mr;
  mr = core.masterySubmit(ms, 'QZ1', 'QZ1- 1', 'wrong attempt', false);
  eq(mr.pass, false, 'wrong mastery attempt fails');
  eq(mr.passes, 0, 'failed try earns no pass');
  eq(mItem.status, 'active', 'failed try keeps word active');

  mr = core.masterySubmit(ms, 'QZ1', 'QZ1- 1', mTarget, false);
  eq(mr.pass, true, 'clean pass 1 succeeds');
  eq(mr.passes, 1, 'pass count 1/3');
  eq(mr.archived, false, '1/3 does not archive');
  mr = core.masterySubmit(ms, 'QZ1', 'QZ1- 1', 'bad retry', false);
  eq(mr.pass, false, 'failed retry fails');
  eq(mItem.masteryPasses, 1, 'failed try does not erase earlier pass');
  mr = core.masterySubmit(ms, 'QZ1', 'QZ1- 1', mTarget, true);
  eq(mr.pass, false, 'corrected typo (hadTypo=true) fails even with exact text');
  eq(mItem.masteryPasses, 1, 'typo-failed attempt keeps earlier pass');
  mr = core.masterySubmit(ms, 'QZ1', 'QZ1- 1', mTarget, false);
  eq(mr.passes, 2, 'clean pass 2 gives 2/3');
  eq(mItem.status, 'active', 'two clean passes do not archive');

  // Reload simulation
  var reloaded = core.normalizeState(JSON.parse(JSON.stringify(ms)));
  eq(reloaded.quizzes.QZ1[0].masteryPasses, 2, '2/3 survives reload');
  eq(reloaded.quizzes.QZ1[0].status, 'active', 'still active after reload with 2/3');
  ms = reloaded;
  mItem = ms.quizzes.QZ1[0];
  mr = core.masterySubmit(ms, 'QZ1', 'QZ1- 1', mTarget, false);
  eq(mr.pass, true, 'third clean pass succeeds after reload');
  eq(mr.archived, true, 'third clean pass archives word');
  eq(ms.quizzes.QZ1[0].status, 'archived', 'word status archived');
  eq(ms.quizzes.QZ1[0].id, 'QZ1- 1', 'archived word keeps original ID');
  eq(ms.quizzes.QZ1[0].word, 'abash', 'archived word keeps word');
  eq(ms.quizzes.QZ1[0].meaning, mItem.meaning, 'archived word keeps meaning');
  eq(ms.quizzes.QZ1[0].example, mItem.example, 'archived word keeps example');
  eq(ms.quizzes.QZ1.length, 11, 'archived word remains in its quiz slot array');

  // Reload again confirms archive persisted
  ms = core.normalizeState(JSON.parse(JSON.stringify(ms)));
  eq(ms.quizzes.QZ1[0].status, 'archived', 'archived status survives reload');

  // No-sentence word mastery target
  var ns = core.createDefaultState();
  var nsAdd = core.addWord(ns, 'QZ2', 'soloword', 'alone', '').item;
  eq(core.getMasteryTarget(nsAdd), 'soloword', 'mastery target for word without sentence is just the word');
  core.masterySubmit(ns, 'QZ2', 'QZ2- 1', 'soloword', false);
  core.masterySubmit(ns, 'QZ2', 'QZ2- 1', 'soloword', false);
  var nsThird = core.masterySubmit(ns, 'QZ2', 'QZ2- 1', 'soloword', false);
  eq(nsThird.archived, true, 'no-sentence word archives on 3 clean word passes');
  var nsNext = core.addWord(ns, 'QZ2', 'afterarchive', '', '').item;
  eq(nsNext.id, 'QZ2- 2', 'archiving never renumbers; next word is QZ2- 2');

  // Restore
  var rr = core.restoreWord(ms, 'QZ1', 'QZ1- 1');
  eq(rr.ok, true, 'restore succeeds');
  eq(ms.quizzes.QZ1[0].status, 'active', 'restore makes word active');
  eq(ms.quizzes.QZ1[0].masteryPasses, 0, 'restore resets mastery passes to 0/3');
  eq(ms.quizzes.QZ1[0].id, 'QZ1- 1', 'restore keeps original ID');
  var archAfterRestore = core.getArchivedByQuiz(ms);
  var foundAbash = false;
  for (i = 0; i < archAfterRestore.length; i++) {
    for (var j = 0; j < archAfterRestore[i].items.length; j++) {
      if (archAfterRestore[i].items[j].id === 'QZ1- 1') { foundAbash = true; }
    }
  }
  eq(foundAbash, false, 'restored word no longer in archive groups');
  var xmlAfterRestore = core.buildArchiveDocumentXml(ms);
  ok(xmlAfterRestore.indexOf('QZ1- 1') < 0, 'restored word absent from next archive document XML');

  // ============ Test 5: Archive export ordering + content ============
  console.log('--- 5. Archive export grouping, sorting, .docx bytes ---');
  var ds = core.createDefaultState();
  function archiveWord(state, quizId, wordId) {
    var q = state.quizzes[quizId];
    var idx = core.findWordIndexById(q, wordId);
    var t = core.getMasteryTarget(q[idx]);
    core.masterySubmit(state, quizId, wordId, t, false);
    core.masterySubmit(state, quizId, wordId, t, false);
    var res = core.masterySubmit(state, quizId, wordId, t, false);
    return res;
  }
  archiveWord(ds, 'QZ1', 'QZ1- 10'); // absolute
  archiveWord(ds, 'QZ1', 'QZ1- 2');  // abate
  core.addWord(ds, 'QZ2', 'zeta', 'sixth letter & more', 'A <tag> & "quoted" example.');
  core.addWord(ds, 'QZ2', 'eta', 'seventh letter', 'Eta example.');
  archiveWord(ds, 'QZ2', 'QZ2- 2');
  archiveWord(ds, 'QZ2', 'QZ2- 1');
  core.addWord(ds, 'QZ10', 'kappa', 'tenth letter', 'Kappa example.');
  archiveWord(ds, 'QZ10', 'QZ10- 1');

  var groups = core.getArchivedByQuiz(ds);
  eq(groups.length, 3, 'archive groups: QZ1, QZ2, QZ10');
  eq(groups[0].quizId, 'QZ1', 'first group QZ1');
  eq(groups[1].quizId, 'QZ2', 'second group QZ2 (numeric order, not QZ10)');
  eq(groups[2].quizId, 'QZ10', 'third group QZ10');
  eq(groups[0].items[0].id, 'QZ1- 2', 'QZ1 items sorted numerically: QZ1- 2 before QZ1- 10');
  eq(groups[0].items[1].id, 'QZ1- 10', 'QZ1- 10 second');
  eq(groups[1].items[0].id, 'QZ2- 1', 'QZ2 items sorted 1 before 2');
  eq(groups[1].items[1].id, 'QZ2- 2', 'QZ2- 2 second');

  var xml = core.buildArchiveDocumentXml(ds);
  var pos2 = xml.indexOf('QZ1- 2');
  var pos10 = xml.indexOf('QZ1- 10');
  ok(pos2 > 0 && pos10 > pos2, 'document XML has QZ1- 2 before QZ1- 10');
  var posQz2 = xml.indexOf('Quick Quiz 2 (QZ2)');
  var posQz10 = xml.indexOf('Quick Quiz 10 (QZ10)');
  ok(posQz2 > 0 && posQz10 > posQz2, 'document XML has Quiz 2 group before Quiz 10 group (numeric)');
  ok(xml.indexOf(' — abash') < 0 && xml.indexOf('QZ1- 1 —') < 0, 'active words excluded from archive XML');
  ok(xml.indexOf('Meaning: to lessen in force or intensity') > 0, 'archive XML includes meaning');
  ok(xml.indexOf('By midnight the howling wind began to abate') > 0, 'archive XML includes example');
  ok(xml.indexOf('zeta') > 0 && xml.indexOf('zeta').toString().length > 0, 'archive XML includes QZ2 word');
  ok(xml.indexOf('A &lt;tag&gt; &amp; &quot;quoted&quot; example.') > 0, 'archive XML escapes special characters');
  ok(xml.indexOf('QZ10- 1 \u2014 kappa') > 0, 'archive XML includes quiz ID and word');

  var beforeExport = JSON.stringify(ds);
  var bytes = core.buildArchiveDocxBytes(ds);
  var afterExport = JSON.stringify(ds);
  eq(afterExport, beforeExport, 'building .docx export does not modify archive/state');
  ok(bytes.length > 1000, 'docx byte array generated (' + bytes.length + ' bytes)');
  ok(bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04, 'docx starts with ZIP local header PK\\x03\\x04');

  // Restore a word and verify it leaves the next export (both XML and state)
  core.restoreWord(ds, 'QZ1', 'QZ1- 2');
  var xml2 = core.buildArchiveDocumentXml(ds);
  ok(xml2.indexOf('QZ1- 2') < 0 && xml2.indexOf('abate') < 0, 'restored word no longer in next archive export');
  const archive = Buffer.from(bytes);
  const afterRestore = Buffer.from(core.buildArchiveDocxBytes(ds));
  for (const part of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels']) {
    ok(archive.includes(part) && afterRestore.includes(part), 'both DOCX archives contain ' + part);
  }
  ok(archive.includes(xml) && afterRestore.includes(xml2), 'DOCX bytes contain the expected documents before and after restore');

  // ============ Test 6: Stats, prediction, calendar ============
  console.log('--- 6. Statistics, prediction, calendar ---');
  var ss = core.createDefaultState();
  var rec = core.recordSession(ss, 'QZ1', 'word-sentence', 11, { typed: 110, correct: 104, errors: 6 }, 60000);
  eq(rec.accuracy, 94.5, 'session accuracy computed from chars (one decimal so typos stay visible)');
  eq(rec.wpm, 22, 'session WPM computed from chars/time (110/5/1min=22)');
  eq(rec.wordsTyped, 11, 'session words recorded');
  ok(rec.date === core.formatDate(new Date()), 'session date is today');
  var overall = core.getOverallStats(ss);
  eq(overall.totalWords, 11, 'overall total words');
  eq(overall.masteredWords, 0, 'overall mastered words 0');
  eq(overall.totalWordsTyped, 11, 'overall total words typed');
  eq(overall.avgAccuracy, 94.5, 'overall weighted accuracy 94.5 (not rounded up to 100)');
  eq(overall.todayWords, 11, 'today words 11');
  eq(overall.streakDays, 1, 'streak 1 day');
  var lastDays = core.getLastNDays(overall.daily, 14, new Date());
  eq(lastDays.length, 14, 'last 14 days returned');
  eq(lastDays[13].wordsTyped, 11, 'today is last point with 11 words');
  eq(lastDays[13].accuracy, 94.5, 'today accuracy 94.5');
  eq(lastDays[12].wordsTyped, 0, 'yesterday has no activity');
  var pred = core.getPrediction(ss);
  ok(pred.avgPerDay7 > 1.4 && pred.avgPerDay7 < 1.7, 'prediction 7-day pace ~1.6/day', 'got ' + pred.avgPerDay7);
  eq(pred.remainingPasses, 33, 'remaining mastery passes 33 for 11 active words');
  ok(pred.daysToMasterAll !== null && pred.daysToMasterAll >= 20 && pred.daysToMasterAll <= 25, 'prediction days to mastery reasonable', 'got ' + pred.daysToMasterAll);
  ok(/^\d{4}-\d{2}-\d{2}$/.test(pred.etaMasteryDate), 'prediction ETA is YYYY-MM-DD', 'got ' + pred.etaMasteryDate);
  var reg = core.linearRegression([1, 2, 3, 4, 5]);
  ok(Math.abs(reg.slope - 1) < 0.0001, 'linear regression slope 1 for 1..5', 'got ' + reg.slope);
  var noHistoryPred = core.getPrediction(core.createDefaultState());
  eq(noHistoryPred.daysToMasterAll, null, 'prediction null without recent activity');
  ok(noHistoryPred.note.length > 0, 'prediction note present without activity');
  var cells = core.monthMatrix(2026, 11); // December 2026
  eq(cells.length, 42, 'calendar month matrix has 42 cells');
  var hasDec1 = false, hasDec31 = false;
  for (i = 0; i < cells.length; i++) {
    if (cells[i].dateStr === '2026-12-01') { hasDec1 = true; }
    if (cells[i].dateStr === '2026-12-31') { hasDec31 = true; }
  }
  ok(hasDec1 && hasDec31, 'calendar matrix includes Dec 1 and Dec 31 2026');

  // Missed-review sessions keep their own quiz id in history (and survive reload).
  var msess = core.createDefaultState();
  var mrec = core.recordSession(msess, 'MISSED', 'recall', 2, { typed: 10, correct: 10, errors: 0 }, 5000);
  eq(mrec.quizId, 'MISSED', 'missed-review session keeps MISSED quiz id');
  var mreload = core.normalizeState(JSON.parse(JSON.stringify(msess)));
  eq(mreload.history[0].quizId, 'MISSED', 'MISSED session id survives reload');
  eq(core.quizLabel('MISSED'), 'Missed review', 'MISSED quiz label is Missed review');

  // ============ Test 7: JSON backup round-trip + invalid imports ============
  console.log('--- 7. JSON backup round-trip & validation ---');
  var bs = core.createDefaultState();
  // create rich state: pass, archive, missed, history
  var bItem = bs.quizzes.QZ1[0];
  core.masterySubmit(bs, 'QZ1', 'QZ1- 1', core.getMasteryTarget(bItem), false);
  core.masterySubmit(bs, 'QZ1', 'QZ1- 1', core.getMasteryTarget(bItem), false);
  core.masterySubmit(bs, 'QZ1', 'QZ1- 1', core.getMasteryTarget(bItem), false); // archived
  var bItem2 = bs.quizzes.QZ1[3];
  core.masterySubmit(bs, 'QZ1', 'QZ1- 4', core.getMasteryTarget(bItem2), false); // 1/3
  bs.missed['QZ1- 6'] = { quizId: 'QZ1', wordId: 'QZ1- 6', word: 'abject', count: 3 };
  core.addWord(bs, 'QZ2', 'omega', 'last', 'Omega is last.');
  core.recordSession(bs, 'QZ1', 'word-sentence', 5, { typed: 50, correct: 48, errors: 2 }, 45000);

  var backupObj = core.exportBackupObject(bs);
  eq(backupObj.app, 'VocaTech I', 'exported backup uses VocaTech I app name');
  var jsonText = JSON.stringify(backupObj);
  var reparsed = JSON.parse(jsonText);
  var imp = core.validateAndNormalizeImport(reparsed, null);
  eq(imp.ok, true, 'exported JSON backup validates');
  eq(imp.meta.source, 'vocatech-backup', 'recognized as current VocaTech I backup');
  ok(imp.meta.summary.indexOf('Valid VocaTech I backup:') === 0, 'import summary uses VocaTech I name', imp.meta.summary);
  // Backups exported before the rename (app name "VocaTech") still validate.
  var legacyNameBackup = JSON.parse(jsonText);
  legacyNameBackup.app = 'VocaTech';
  var legacyNameImp = core.validateAndNormalizeImport(legacyNameBackup, null);
  eq(legacyNameImp.ok, true, 'pre-rename VocaTech wrapper still validates');
  eq(JSON.stringify(legacyNameImp.state), JSON.stringify(imp.state), 'pre-rename VocaTech backup restores identical data');
  eq(JSON.stringify(core.normalizeState(bs)), JSON.stringify(imp.state), 'JSON backup round-trip preserves full app data (quizzes, archive, mastery, missed, history, settings)');
  eq(imp.state.quizzes.QZ1[0].status, 'archived', 'round-trip keeps archived status');
  eq(imp.state.quizzes.QZ1[3].masteryPasses, 1, 'round-trip keeps mastery passes');
  eq(imp.state.history.length, 1, 'round-trip keeps history');
  eq(imp.state.missed['QZ1- 6'].count, 3, 'round-trip keeps missed words');
  eq(imp.state.quizzes.QZ2[0].id, 'QZ2- 1', 'round-trip keeps quiz numbering');

  ok(core.validateAndNormalizeImport(null, bs).ok === false, 'null import rejected');
  ok(core.validateAndNormalizeImport('hello', bs).ok === false, 'string import rejected');
  ok(core.validateAndNormalizeImport({ foo: 'bar' }, bs).ok === false, 'unrecognized object rejected');
  ok(core.validateAndNormalizeImport({ app: 'VocaTech I', format: 'vocatech-backup', version: 99, data: { quizzes: {} } }, bs).ok === false, 'newer backup version rejected');
  ok(core.validateAndNormalizeImport({ app: 'VocaTech I', format: 'vocatech-backup', version: 2, data: {} }, bs).ok === false, 'current backup without quiz data rejected');
  ok(core.validateAndNormalizeImport({ app: 'OtherApp', format: 'vocatech-backup', version: 2, data: { quizzes: {} } }, bs).ok === false, 'foreign app backup rejected');
  var untouched = JSON.stringify(bs);

  // ============ Test 8: Legacy VocabType imports ============
  console.log('--- 8. Legacy VocabType import recovery ---');
  var existing = core.createDefaultState();
  var legacy = {
    words: [
      { word: 'legacyone', definition: 'old def', sentence: 'Old sentence.' },
      { word: 'legacytwo', quiz: 'Quick Quiz 3', meaning: 'third quiz word', example: 'Third quiz example.' },
      { word: 'abate' }
    ],
    recycleBin: [
      { word: 'recovered1', quizId: 'QZ1', meaning: 'was in bin', example: 'Recovered sentence.' },
      { word: 'recovered2', meaning: 'unassigned bin word' },
      { word: 'legacyone', meaning: 'duplicate in bin' }
    ]
  };
  var lres = core.validateAndNormalizeImport(legacy, existing);
  eq(lres.ok, true, 'legacy backup recognized');
  eq(lres.meta.source, 'legacy', 'legacy source flagged');
  eq(lres.state.quizzes.QZ1.length, 12, 'QZ1 intact starters + recovered QZ1 word');
  eq(lres.state.quizzes.QZ1[0].id, 'QZ1- 1', 'QZ1 starter 1 intact id');
  eq(lres.state.quizzes.QZ1[0].word, 'abash', 'QZ1 starter 1 intact word');
  eq(lres.state.quizzes.QZ1[10].id, 'QZ1- 11', 'QZ1 starter 11 intact id');
  eq(lres.state.quizzes.QZ1[11].id, 'QZ1- 12', 'recovered QZ1 word gets next ID');
  eq(lres.state.quizzes.QZ1[11].word, 'recovered1', 'recovered QZ1 word appended');
  eq(lres.state.quizzes.QZ1[11].status, 'active', 'recovered QZ1 word is active');
  eq(lres.state.quizzes.QZ1[11].masteryPasses, 0, 'recovered word starts at 0/3');
  eq(lres.state.quizzes.QZ1[11].meaning, 'was in bin', 'recovered word meaning kept');
  eq(lres.state.quizzes.QZ1[11].example, 'Recovered sentence.', 'recovered word example kept');

  var otherWords = [];
  for (i = 0; i < lres.state.quizzes.OTHER.length; i++) { otherWords.push(lres.state.quizzes.OTHER[i].word); }
  ok(otherWords.indexOf('legacyone') >= 0, 'unassigned legacy word goes to Other words');
  ok(otherWords.indexOf('recovered2') >= 0, 'unassigned recycle-bin word recovered into Other words');
  ok(otherWords.indexOf('abate') >= 0, 'legacy word without quiz goes to Other words');
  eq(lres.state.quizzes.OTHER[0].id, 'OTHER- 1', 'Other words own numbering starts at 1');
  var countLegacyOne = 0;
  var recovered2 = null;
  for (i = 0; i < lres.state.quizzes.OTHER.length; i++) {
    if (lres.state.quizzes.OTHER[i].word === 'legacyone') { countLegacyOne++; }
    if (lres.state.quizzes.OTHER[i].word === 'recovered2') { recovered2 = lres.state.quizzes.OTHER[i]; }
  }
  eq(countLegacyOne, 1, 'duplicate recycle-bin entry not duplicated');
  ok(recovered2 && recovered2.status === 'active' && recovered2.masteryPasses === 0, 'recovered unassigned bin entry active with 0 passes');
  ok(recovered2 && recovered2.id === 'OTHER- 3', 'recovered unassigned bin entry keeps Other words numbering', recovered2 ? recovered2.id : 'missing');
  eq(lres.state.quizzes.QZ3.length, 1, 'legacy word assigned to Quick Quiz 3');
  eq(lres.state.quizzes.QZ3[0].id, 'QZ3- 1', 'legacy QZ3 word gets QZ3- 1');
  eq(lres.state.quizzes.QZ3[0].word, 'legacytwo', 'legacy QZ3 word preserved');
  eq(lres.state.quizzes.QZ3[0].meaning, 'third quiz word', 'legacy def mapped to meaning');
  eq(lres.state.quizzes.QZ3[0].example, 'Third quiz example.', 'legacy sentence mapped to example');

  // Inherited starter book numbers must not mark a partial legacy import as installed.
  var installed = core.createDefaultState();
  installed.settings.bookEdition = 2;
  installed.quizzes.QZ1[0].bookNumber = 1;
  var overInstalled = core.validateAndNormalizeImport({ words: ['abash'], trash: ['abate'] }, installed);
  ok(overInstalled.ok, 'legacy payload over installed library validates');
  eq(overInstalled.state.settings.bookEdition, undefined, 'inherited book numbers do not mark a legacy import as installed');
  eq(overInstalled.state.quizzes.QZ1[0].bookNumber, 1, 'inherited starter book position is preserved');
  eq(overInstalled.state.quizzes.OTHER.length, 2, 'recovered legacy words stay in Other words');

  // legacy with recycle bin object wrapper and trash alias
  var legacy2 = {
    words: [{ word: 'w1', meaning: 'm1', example: 'e1' }],
    trash: { items: [{ word: 'binword', quizId: 'QZ4', meaning: 'from trash' }] }
  };
  var lres2 = core.validateAndNormalizeImport(legacy2, existing);
  eq(lres2.ok, true, 'legacy trash wrapper recognized');
  eq(lres2.state.quizzes.QZ4[0].word, 'binword', 'trash.items recovered into QZ4');
  eq(lres2.state.quizzes.QZ4[0].status, 'active', 'trash item recovered active');
  eq(lres2.state.quizzes.QZ1.length, 11, 'existing QZ1 still intact when legacy lacks QZ1');

  // legacy array of words
  var lres3 = core.validateAndNormalizeImport(['wordA', 'wordB'], existing);
  eq(lres3.ok, true, 'plain legacy array recognized');
  eq(lres3.state.quizzes.OTHER.length, 2, 'plain legacy array words go to Other words');
  eq(lres3.state.quizzes.QZ1.length, 11, 'QZ1 intact for plain legacy array');

  ok(JSON.stringify(bs) === untouched, 'validation/round-trip did not mutate original state');

  // ============ 12-hour clock formatting ============
  eq(core.formatClock12(new Date(2026, 0, 15, 0, 0, 0)), '12:00:00 AM', 'midnight formats as 12:00:00 AM');
  eq(core.formatClock12(new Date(2026, 0, 15, 0, 5, 9)), '12:05:09 AM', 'after-midnight pads minutes and seconds');
  eq(core.formatClock12(new Date(2026, 0, 15, 9, 7, 3)), '9:07:03 AM', 'morning formats as h:mm:ss AM');
  eq(core.formatClock12(new Date(2026, 0, 15, 11, 59, 59)), '11:59:59 AM', 'late morning formats AM');
  eq(core.formatClock12(new Date(2026, 0, 15, 12, 0, 0)), '12:00:00 PM', 'noon formats as 12:00:00 PM');
  eq(core.formatClock12(new Date(2026, 0, 15, 12, 30, 45)), '12:30:45 PM', 'after-noon keeps 12 PM');
  eq(core.formatClock12(new Date(2026, 0, 15, 13, 5, 7)), '1:05:07 PM', 'afternoon wraps to 12-hour PM');
  eq(core.formatClock12(new Date(2026, 0, 15, 23, 59, 59)), '11:59:59 PM', 'late evening formats PM');
  eq(core.formatTime(new Date(2026, 0, 15, 13, 5, 7)), '13:05:07', 'stored history time format remains 24-hour');

  // ============ Theme preferences ============
  console.log('--- 9. Theme preferences ---');
  eq(core.THEMES.join(','), 'system,light,dark,sepia', 'supported theme preferences are system, light, dark, sepia');
  var thState = core.createDefaultState();
  eq(thState.settings.theme, 'system', 'default theme preference is System Default');
  eq(core.resolveTheme('light', true), 'light', 'explicit Light ignores dark system preference');
  eq(core.resolveTheme('light', false), 'light', 'explicit Light resolves to light');
  eq(core.resolveTheme('dark', false), 'dark', 'explicit Dark ignores light system preference');
  eq(core.resolveTheme('dark', true), 'dark', 'explicit Dark resolves to dark');
  eq(core.resolveTheme('sepia', true), 'sepia', 'explicit Sepia ignores dark system preference');
  eq(core.resolveTheme('sepia', false), 'sepia', 'explicit Sepia resolves to sepia');
  eq(core.resolveTheme('system', true), 'dark', 'System Default resolves to dark when device prefers dark');
  eq(core.resolveTheme('system', false), 'light', 'System Default resolves to light when device prefers light');
  eq(core.resolveTheme('unknown', true), 'dark', 'unknown theme preference falls back to System Default (dark device)');
  eq(core.resolveTheme('unknown', false), 'light', 'unknown theme preference falls back to System Default (light device)');

  thState.settings.theme = 'dark';
  var thReloadDark = core.normalizeState(JSON.parse(JSON.stringify(thState)));
  eq(thReloadDark.settings.theme, 'dark', 'dark theme preference survives reload');
  thState.settings.theme = 'light';
  eq(core.normalizeState(JSON.parse(JSON.stringify(thState))).settings.theme, 'light', 'light theme preference survives reload');
  thState.settings.theme = 'sepia';
  eq(core.normalizeState(JSON.parse(JSON.stringify(thState))).settings.theme, 'sepia', 'sepia theme preference survives reload');
  thState.settings.theme = 'dark';
  var thBackup = JSON.parse(JSON.stringify(core.exportBackupObject(thState)));
  thState.settings.theme = 'sepia';
  var thSepiaBackup = JSON.parse(JSON.stringify(core.exportBackupObject(thState)));
  var thSepiaImp = core.validateAndNormalizeImport(thSepiaBackup, null);
  eq(thSepiaImp.ok, true, 'backup with sepia theme validates');
  eq(thSepiaImp.state.settings.theme, 'sepia', 'JSON backup round-trip preserves sepia theme preference');
  thState.settings.theme = 'neon';
  eq(core.normalizeState(JSON.parse(JSON.stringify(thState))).settings.theme, 'system', 'invalid theme preference normalizes to System Default');
  var thNoTheme = JSON.parse(JSON.stringify(thState));
  delete thNoTheme.settings.theme;
  eq(core.normalizeState(thNoTheme).settings.theme, 'system', 'missing theme preference normalizes to System Default');
  var thNoSettings = JSON.parse(JSON.stringify(thState));
  delete thNoSettings.settings;
  eq(core.normalizeState(thNoSettings).settings.theme, 'system', 'missing settings object gets System Default theme');
  thState.settings.theme = 'dark';
  var thBackup = JSON.parse(JSON.stringify(core.exportBackupObject(thState)));
  var thImp = core.validateAndNormalizeImport(thBackup, null);
  eq(thImp.ok, true, 'backup with theme validates');
  eq(thImp.state.settings.theme, 'dark', 'JSON backup round-trip preserves theme preference');

  // ============ Permanently delete a word ============
  console.log('--- 10. Permanent word deletion ---');
  var delState = core.createDefaultState();
  core.addWord(delState, 'QZ2', 'brisk', 'quick and energetic', 'A brisk walk cleared his head.');
  core.addWord(delState, 'QZ2', 'candid', 'honest', '');
  core.addWord(delState, 'QZ2', 'lucid', 'clear', 'A lucid explanation.');
  delState.missed['QZ2- 1'] = { quizId: 'QZ2', wordId: 'QZ2- 1', word: 'brisk', count: 2 };
  delState.missed['QZ2- 2'] = { quizId: 'QZ2', wordId: 'QZ2- 2', word: 'candid', count: 1 };
  delState.missed['QZ2::lucid'] = { quizId: 'QZ2', wordId: 'QZ2- 3', word: 'lucid', count: 5 };
  core.recordSession(delState, 'QZ1', 'word-sentence', 11, { typed: 110, correct: 110, errors: 0 }, 60000);
  var delResult = core.deleteWord(delState, 'QZ2', 'QZ2- 1');
  eq(delResult.ok, true, 'deleteWord deletes an existing active word');
  eq(delResult.item.id, 'QZ2- 1', 'deleteWord returns removed word id');
  eq(delResult.item.word, 'brisk', 'deleteWord returns removed word text');
  eq(delState.quizzes.QZ2.length, 2, 'deleted word removed from its quiz');
  eq(delState.quizzes.QZ2[0].id, 'QZ2- 2', 'remaining words keep original IDs (QZ2- 2)');
  eq(delState.quizzes.QZ2[1].id, 'QZ2- 3', 'remaining words keep original IDs (QZ2- 3)');
  eq(delState.missed['QZ2- 1'], undefined, 'deleted word missed-word record removed');
  ok(!!delState.missed['QZ2- 2'], 'missed records for other words kept');
  eq(delState.history.length, 1, 'deleting a word does not erase practice history');
  var delReload = core.normalizeState(JSON.parse(JSON.stringify(delState)));
  eq(delReload.quizzes.QZ2.length, 2, 'deleted word stays gone after reload');
  var briskStillThere = false;
  for (i = 0; i < delReload.quizzes.QZ2.length; i++) {
    if (delReload.quizzes.QZ2[i].word === 'brisk') { briskStillThere = true; }
  }
  eq(briskStillThere, false, 'deleted word does not reappear after reload');
  eq(delReload.quizzes.QZ2[0].id, 'QZ2- 2', 'reload keeps remaining word IDs unchanged');
  eq(delReload.missed['QZ2- 1'], undefined, 'reload keeps deleted word missed record gone');
  var delNext = core.addWord(delReload, 'QZ2', 'freshword', '', '');
  eq(delNext.item.id, 'QZ2- 4', 'new word after deletion gets next unseen number, not renumbered IDs');
  var delMissing = core.deleteWord(delReload, 'QZ2', 'QZ2- 1');
  eq(delMissing.ok, false, 'deleting an already deleted word is rejected');
  var delNoQuiz = core.deleteWord(delReload, 'QZ99', 'QZ99- 1');
  eq(delNoQuiz.ok, false, 'deleting from an unknown quiz is rejected');

  // Legacy composite-key missed record cleanup
  var delLegacy = core.createDefaultState();
  core.addWord(delLegacy, 'QZ2', 'lucid', 'clear', '');
  delLegacy.missed['QZ2::lucid'] = { quizId: 'QZ2', wordId: 'QZ2- 1', word: 'lucid', count: 2 };
  core.deleteWord(delLegacy, 'QZ2', 'QZ2- 1');
  eq(delLegacy.missed['QZ2::lucid'], undefined, 'deleteWord also removes legacy qz::word missed key');

  // Deleting an archived (mastered) word removes it and its archive entry.
  var delArch = core.createDefaultState();
  var delArchItem = delArch.quizzes.QZ1[0];
  for (i = 0; i < 3; i++) { core.masterySubmit(delArch, 'QZ1', 'QZ1- 1', core.getMasteryTarget(delArchItem), false); }
  eq(delArch.quizzes.QZ1[0].status, 'archived', 'setup: QZ1- 1 archived before deletion');
  eq(core.getArchivedByQuiz(delArch).length, 1, 'setup: archive has one group before deletion');
  delArch.missed['QZ1- 1'] = { quizId: 'QZ1', wordId: 'QZ1- 1', word: 'abash', count: 1 };
  var delArchRes = core.deleteWord(delArch, 'QZ1', 'QZ1- 1');
  eq(delArchRes.ok, true, 'deleteWord deletes an archived word');
  eq(delArchRes.item.status, 'archived', 'deleted archived word reports archived status');
  eq(delArch.quizzes.QZ1.length, 10, 'archived word removed from quiz slot list');
  eq(delArch.quizzes.QZ1[0].id, 'QZ1- 2', 'next archived/active word keeps original ID QZ1- 2');
  eq(core.getArchivedByQuiz(delArch).length, 0, 'deleted archived word disappears from Mastered Archive groups');
  ok(core.buildArchiveDocumentXml(delArch).indexOf('QZ1- 1') < 0 && core.buildArchiveDocumentXml(delArch).indexOf('abash') < 0, 'deleted archived word excluded from archive document XML');
  eq(delArch.missed['QZ1- 1'], undefined, 'deleted archived word missed record removed');
  var delArchReload = core.normalizeState(JSON.parse(JSON.stringify(delArch)));
  eq(delArchReload.quizzes.QZ1.length, 10, 'archived deletion survives reload');
  eq(delArchReload.quizzes.QZ1[0].word, 'abate', 'reload after archived deletion starts at abate');
  eq(core.getArchivedByQuiz(delArchReload).length, 0, 'reload after archived deletion has no archive entry');

  // ============ Clear all statistics ============
  console.log('--- 11. Clear all statistics ---');
  var csState = core.createDefaultState();
  core.addWord(csState, 'QZ2', 'brisk', 'quick', 'A brisk walk.');
  var csArchItem = csState.quizzes.QZ1[0];
  for (i = 0; i < 3; i++) { core.masterySubmit(csState, 'QZ1', 'QZ1- 1', core.getMasteryTarget(csArchItem), false); }
  var csPassItem = csState.quizzes.QZ1[3];
  core.masterySubmit(csState, 'QZ1', 'QZ1- 4', core.getMasteryTarget(csPassItem), false);
  csState.missed['QZ2- 1'] = { quizId: 'QZ2', wordId: 'QZ2- 1', word: 'brisk', count: 2 };
  csState.missed['QZ1- 6'] = { quizId: 'QZ1', wordId: 'QZ1- 6', word: 'abject', count: 1 };
  core.recordSession(csState, 'QZ1', 'word-sentence', 5, { typed: 50, correct: 48, errors: 2 }, 45000);
  core.recordSession(csState, 'QZ2', 'recall', 1, { typed: 5, correct: 5, errors: 0 }, 3000);
  csState.settings.theme = 'dark';
  csState.settings.currentQuiz = 'QZ2';
  csState.settings.mode = 'recall';
  var csQuizzesBefore = JSON.stringify(csState.quizzes);
  var csSettingsBefore = JSON.stringify(csState.settings);
  var csOverallBefore = core.getOverallStats(csState);
  eq(csState.history.length, 2, 'setup: clearStats test state has 2 history sessions');
  eq(Object.keys(csState.missed).length, 2, 'setup: clearStats test state has 2 missed records');
  var csRes = core.clearStats(csState);
  eq(csRes.ok, true, 'clearStats succeeds');
  eq(csRes.sessions, 2, 'clearStats reports 2 sessions cleared');
  eq(csRes.missedWords, 2, 'clearStats reports 2 missed-word records cleared');
  eq(csRes.missedCounts, 3, 'clearStats reports total missed-word count 3');
  eq(csState.history.length, 0, 'clearStats empties practice history');
  eq(Object.keys(csState.missed).length, 0, 'clearStats empties missed-word counts');
  eq(JSON.stringify(csState.quizzes), csQuizzesBefore, 'clearStats does not change saved words, mastery progress, or archive');
  eq(JSON.stringify(csState.settings), csSettingsBefore, 'clearStats does not change preferences');
  var csOverallAfter = core.getOverallStats(csState);
  eq(csOverallAfter.totalWords, csOverallBefore.totalWords, 'clearStats keeps total words');
  eq(csOverallAfter.activeWords, csOverallBefore.activeWords, 'clearStats keeps active words count');
  eq(csOverallAfter.masteredWords, csOverallBefore.masteredWords, 'clearStats keeps mastered/archived words count');
  eq(csOverallAfter.remainingPasses, csOverallBefore.remainingPasses, 'clearStats keeps mastery passes left');
  eq(csOverallAfter.totalWordsTyped, 0, 'clearStats resets words typed total to 0');
  eq(csOverallAfter.totalSessions, 0, 'clearStats resets session count to 0');
  eq(csOverallAfter.todayWords, 0, 'clearStats resets today words to 0');
  eq(csOverallAfter.streakDays, 0, 'clearStats resets streak to 0 days');
  eq(csOverallAfter.avgAccuracy, 0, 'clearStats resets average accuracy to 0');
  eq(csOverallAfter.avgWpm, 0, 'clearStats resets average WPM to 0');
  eq(Object.keys(csOverallAfter.daily).length, 0, 'clearStats empties daily calendar statistics');
  var csPred = core.getPrediction(csState);
  eq(csPred.daysToMasterAll, null, 'clearStats leaves no prediction ETA without history');
  eq(csPred.avgPerDay7, 0, 'clearStats resets recent pace to 0');
  ok(csPred.note.length > 0, 'clearStats prediction shows not-enough-activity note');
  var csReload = core.normalizeState(JSON.parse(JSON.stringify(csState)));
  eq(csReload.history.length, 0, 'cleared statistics survive reload');
  eq(Object.keys(csReload.missed).length, 0, 'cleared missed counts survive reload');
  eq(csReload.quizzes.QZ1[0].status, 'archived', 'reload keeps archived QZ1- 1 after clearStats');
  eq(csReload.quizzes.QZ1[3].masteryPasses, 1, 'reload keeps QZ1- 4 mastery pass 1/3 after clearStats');
  eq(csReload.quizzes.QZ2[0].word, 'brisk', 'reload keeps saved QZ2 word after clearStats');
  eq(csReload.settings.theme, 'dark', 'reload keeps dark theme preference after clearStats');
  eq(csReload.settings.currentQuiz, 'QZ2', 'reload keeps default quiz preference after clearStats');
  eq(csReload.settings.mode, 'recall', 'reload keeps default mode preference after clearStats');
  var csEmpty = core.createDefaultState();
  var csEmptyRes = core.clearStats(csEmpty);
  eq(csEmptyRes.ok, true, 'clearStats succeeds when no statistics exist');
  eq(csEmptyRes.sessions, 0, 'clearStats reports 0 sessions when already empty');
  eq(csEmptyRes.missedWords, 0, 'clearStats reports 0 missed records when already empty');

  // ============ Six improvements: pause/resume, search, retry, variants, mastered practice, missing filters ============
  console.log('--- 12. Pause/resume snapshot normalization & compatibility ---');
  var pauseState = core.createDefaultState();
  core.addWord(pauseState, 'QZ2', 'brisk', 'quick and energetic', 'A brisk walk.');
  core.addWord(pauseState, 'QZ2', 'candid', 'honest', '');
  core.addWord(pauseState, 'QZ2', 'lucid', 'clear', 'A lucid explanation.');
  pauseState.pausedSession = {
    queue: [{ quizId: 'QZ2', wordId: 'QZ2- 1' }, { quizId: 'QZ2', wordId: 'QZ2- 2' }, { quizId: 'QZ2', wordId: 'QZ2- 3' }],
    index: 1,
    quizId: 'QZ2',
    mode: 'recall',
    label: 'Quick Quiz 2',
    stats: { typed: 12, correct: 10, errors: 1 },
    itemsDone: 1,
    elapsedMs: 15000,
    itemPrevInput: 'can',
    itemHadMistake: true,
    itemMistakeRecorded: false,
    mistakes: [{ quizId: 'QZ2', wordId: 'QZ2- 1' }, { quizId: 'QZ2', wordId: 'QZ2- 1' }, { quizId: 'QZ2', wordId: 'QZ2- 2' }],
    allowArchived: false,
    preserveMissed: false
  };
  var pauseReload = core.normalizeState(JSON.parse(JSON.stringify(pauseState)));
  ok(!!pauseReload.pausedSession, 'paused unfinished session survives save/reload');
  eq(pauseReload.pausedSession.quizId, 'QZ2', 'paused session restores quiz id');
  eq(pauseReload.pausedSession.mode, 'recall', 'paused session restores practice mode');
  eq(pauseReload.pausedSession.queue.length, 3, 'paused session restores full queue');
  eq(pauseReload.pausedSession.index, 1, 'paused session restores current word index');
  eq(pauseReload.pausedSession.itemsDone, 1, 'paused session restores completed item count');
  eq(pauseReload.pausedSession.elapsedMs, 15000, 'paused session restores elapsed active ms (paused/closed time excluded)');
  eq(pauseReload.pausedSession.stats.typed, 12, 'paused session restores typed stats');
  eq(pauseReload.pausedSession.stats.correct, 10, 'paused session restores correct stats');
  eq(pauseReload.pausedSession.stats.errors, 1, 'paused session restores error stats');
  eq(pauseReload.pausedSession.itemPrevInput, 'can', 'paused session restores partially typed current item');
  eq(pauseReload.pausedSession.itemHadMistake, true, 'paused session restores current item typo flag');
  eq(pauseReload.pausedSession.mistakes.length, 2, 'paused session dedupes session mistake list');
  eq(pauseReload.pausedSession.mistakes[0].wordId, 'QZ2- 1', 'paused session keeps first missed word once');
  eq(pauseReload.pausedSession.mistakes[1].wordId, 'QZ2- 2', 'paused session keeps second missed word');
  eq(core.normalizeState(JSON.parse(JSON.stringify(pauseReload))).pausedSession.index, 1, 'paused session survives a second reload');

  var pauseDeleted = JSON.parse(JSON.stringify(pauseState));
  pauseDeleted.pausedSession.index = 2;
  pauseDeleted.quizzes.QZ2.splice(1, 1); // delete QZ2- 2, which was the current word
  var pauseDeletedNorm = core.normalizeState(pauseDeleted);
  eq(pauseDeletedNorm.pausedSession.queue.length, 2, 'deleted word dropped from paused queue');
  eq(pauseDeletedNorm.pausedSession.queue[0].wordId, 'QZ2- 1', 'remaining paused queue keeps first word');
  eq(pauseDeletedNorm.pausedSession.queue[1].wordId, 'QZ2- 3', 'remaining paused queue keeps later word with original ID');
  eq(pauseDeletedNorm.pausedSession.index, 1, 'paused current index moves to next surviving word');

  var pauseOnlyDeleted = JSON.parse(JSON.stringify(pauseState));
  pauseOnlyDeleted.pausedSession.queue = [{ quizId: 'QZ2', wordId: 'QZ2- 3' }];
  pauseOnlyDeleted.pausedSession.index = 0;
  pauseOnlyDeleted.quizzes.QZ2.splice(2, 1);
  eq(core.normalizeState(pauseOnlyDeleted).pausedSession, null, 'paused session discarded when no queued words remain');

  pauseState.pausedSession = pauseReload.pausedSession;
  core.recordSession(pauseState, 'MASTERED', 'definitions', 2, { typed: 30, correct: 30, errors: 0 }, 12000);
  eq(pauseState.history[0].quizId, 'MASTERED', 'mastered practice records its own history quiz id');
  var pauseBackupImp = core.validateAndNormalizeImport(JSON.parse(JSON.stringify(core.exportBackupObject(pauseState))), null);
  eq(pauseBackupImp.ok, true, 'backup with paused session and mastered history validates');
  eq(pauseBackupImp.state.pausedSession.index, 1, 'backup round-trip preserves paused session');
  eq(pauseBackupImp.state.pausedSession.queue.length, 3, 'backup round-trip preserves paused queue');
  eq(pauseBackupImp.state.pausedSession.elapsedMs, 15000, 'backup round-trip preserves paused elapsed ms');
  eq(pauseBackupImp.state.history[0].quizId, 'MASTERED', 'backup round-trip keeps MASTERED history quiz id');
  eq(core.quizLabel('MASTERED'), 'Mastered practice', 'MASTERED history renders as Mastered practice');
  eq(core.quizLabel('MISTAKES'), 'Session mistakes retry', 'MISTAKES session has a clear label');
  eq(core.normalizeSessionQuizId('MASTERED'), 'MASTERED', 'normalizeSessionQuizId keeps MASTERED');
  eq(core.normalizeSessionQuizId('MISTAKES'), 'MISTAKES', 'normalizeSessionQuizId keeps MISTAKES');
  eq(core.normalizeSessionQuizId('MISSED'), 'MISSED', 'normalizeSessionQuizId keeps MISSED');
  eq(core.normalizeSessionQuizId('qz2'), 'QZ2', 'normalizeSessionQuizId still normalizes quizzes');
  var oldSaved = core.createDefaultState();
  core.addWord(oldSaved, 'QZ2', 'oldword', 'legacy saved meaning', 'Legacy example.');
  var oldRaw = JSON.parse(JSON.stringify(oldSaved));
  delete oldRaw.pausedSession;
  delete oldRaw.settings.theme;
  var oldNorm = core.normalizeState(oldRaw);
  eq(oldNorm.pausedSession, null, 'older saved data without pausedSession loads idle');
  eq(oldNorm.settings.theme, 'system', 'older saved data without theme defaults to System Default');
  eq(oldNorm.quizzes.QZ2[0].variants.length, 0, 'older saved word without variants gets empty variants list');

  console.log('--- 13. Recall accepted spellings ---');
  var varState = core.createDefaultState();
  var varRes = core.addWord(varState, 'QZ2', 'centre', 'middle point', 'The centre of the circle.', 'center, centre,  CENTER ; middle');
  eq(varRes.ok, true, 'addWord accepts variants for a new word');
  eq(varRes.item.variants.join(','), 'center,middle', 'variants are trimmed, deduped case-insensitively, and exclude main spelling');
  eq(varRes.item.id, 'QZ2- 1', 'variants do not affect word ID');
  var varItem = varState.quizzes.QZ2[0];
  eq(core.isRecallAnswerCorrect(varItem, 'centre'), true, 'recall accepts main spelling');
  eq(core.isRecallAnswerCorrect(varItem, 'CENTER'), true, 'recall accepts variant ignoring case');
  eq(core.isRecallAnswerCorrect(varItem, '  center  '), true, 'recall accepts variant ignoring surrounding spaces');
  eq(core.isRecallAnswerCorrect(varItem, 'Middle'), true, 'recall accepts second variant ignoring case');
  eq(core.isRecallAnswerCorrect(varItem, 'centres'), false, 'recall rejects unlisted spelling');
  eq(core.isRecallAnswerCorrect(varItem, ''), false, 'recall rejects empty answer');
  eq(core.isRecallAnswerCorrect(varItem, '   '), false, 'recall rejects whitespace-only answer');
  eq(core.getTypingTarget(varItem, 'recall'), 'centre', 'recall typing target remains the main spelling');
  eq(core.getTypingTarget(varItem, 'words-only'), 'centre', 'exact typing target remains the main spelling');
  eq(core.getTypingTarget(varItem, 'word-sentence'), 'centre The centre of the circle.', 'Word + Sentence target unchanged by variants');
  var varEdit = core.editWord(varState, 'QZ2', 'QZ2- 1', 'centre', 'middle point', 'The centre of the circle.', 'center, center, mid');
  eq(varEdit.ok, true, 'editWord accepts variants');
  eq(varEdit.item.variants.join(','), 'center,mid', 'editWord normalizes/dedupes edited variants');
  eq(varEdit.item.id, 'QZ2- 1', 'editing variants never renumbers ID');
  var varEditKeep = core.editWord(varState, 'QZ2', 'QZ2- 1', 'centre', 'middle point edited', 'The centre of the circle.', undefined);
  eq(varEditKeep.item.variants.join(','), 'center,mid', 'editWord without variants argument keeps saved variants');
  var varReload = core.normalizeState(JSON.parse(JSON.stringify(varState)));
  eq(varReload.quizzes.QZ2[0].variants.join(','), 'center,mid', 'variants survive reload');
  var varBackup = core.validateAndNormalizeImport(JSON.parse(JSON.stringify(core.exportBackupObject(varState))), null);
  eq(varBackup.state.quizzes.QZ2[0].variants.join(','), 'center,mid', 'variants survive JSON backup round-trip');
  var aliasImport = core.validateAndNormalizeImport({ app: 'VocaTech I', format: 'vocatech-backup', version: 2, data: { quizzes: { QZ2: [{ id: 'QZ2- 1', word: 'centre', meaning: 'middle', example: '', acceptedSpellings: ['center'] }] } } }, null);
  eq(aliasImport.ok, true, 'backup with acceptedSpellings alias validates');
  eq(aliasImport.state.quizzes.QZ2[0].variants.join(','), 'center', 'acceptedSpellings alias normalizes into variants');
  var exactMastery = core.masterySubmit(varState, 'QZ2', 'QZ2- 1', 'center', false);
  eq(exactMastery.pass, false, 'mastery exact-match check rejects a recall variant spelling');
  var exactMastery2 = core.masterySubmit(varState, 'QZ2', 'QZ2- 1', core.getMasteryTarget(varState.quizzes.QZ2[0]), false);
  eq(exactMastery2.pass, true, 'mastery exact-match check still accepts main spelling + example');
  eq(core.normalizeVariants(' ', 'centre').length, 0, 'blank variants normalize to empty list');
  eq(core.normalizeVariants('centre, center', 'centre').join(','), 'center', 'variants matching main spelling are removed');

  console.log('--- 14. Cross-quiz search, missing fields, and mastered practice queue ---');
  var srch = core.createDefaultState();
  core.addWord(srch, 'QZ2', 'brisk', 'quick and energetic', 'A brisk walk.');
  core.addWord(srch, 'QZ3', 'lucid', 'clear; bright', '   ');
  core.addWord(srch, 'QZ3', 'murky', '   ', 'Murky water hides stones.');
  core.addWord(srch, 'QZ3', 'blankboth', '', '');
  core.addWord(srch, 'QZ1', 'zeal', 'great energy', 'Her zeal was obvious.', 'zele, zel');
  archiveWord(srch, 'QZ1', 'QZ1- 11'); // absolve -> archived, has meaning/example
  var srchBefore = JSON.stringify(srch);
  eq(core.searchWords(srch, '', {}).length, 0, 'empty search with no filters returns no results');
  var byWord = core.searchWords(srch, 'brisk', {});
  eq(byWord.length, 1, 'search finds word by spelling across all quizzes');
  eq(byWord[0].quizId, 'QZ2', 'search result reports source quiz');
  eq(byWord[0].quizLabel, 'Quick Quiz 2', 'search result reports quiz label');
  eq(byWord[0].wordId, 'QZ2- 1', 'search result reports word ID');
  eq(byWord[0].status, 'active', 'search result reports active status');
  var byMeaning = core.searchWords(srch, 'bright', {});
  eq(byMeaning.length, 1, 'search finds word by meaning across quizzes');
  eq(byMeaning[0].word, 'lucid', 'meaning search returns the right word');
  eq(byMeaning[0].missingExample, true, 'meaning search result flags whitespace-only example as missing');
  var byId1 = core.searchWords(srch, 'QZ3- 2', {});
  eq(byId1.length, 1, 'search finds word by exact word ID');
  eq(byId1[0].word, 'murky', 'word ID search returns matching word');
  var byId2 = core.searchWords(srch, 'qz3-2', {});
  eq(byId2.length, 1, 'search finds word by ID ignoring spaces/case');
  eq(byId2[0].id, 'QZ3- 2', 'compact ID search returns matching word ID');
  var byArchived = core.searchWords(srch, 'absolve', {});
  eq(byArchived.length, 1, 'search finds mastered archived words too');
  eq(byArchived[0].status, 'archived', 'archived search result reports mastered status');
  eq(byArchived[0].masteryPasses, 3, 'archived search result reports unchanged mastery passes');
  var byVariant = core.searchWords(srch, 'zele', {});
  eq(byVariant.length, 1, 'search also finds saved accepted spellings');
  eq(JSON.stringify(srch), srchBefore, 'searching never mutates word status, archive, or saved data');
  var missMeaning = core.getMissingWords(srch, 'meaning');
  var mmWords = [];
  for (i = 0; i < missMeaning.length; i++) { mmWords.push(missMeaning[i].word); }
  eq(mmWords.sort().join(','), 'blankboth,murky', 'missing-meaning finds blank and whitespace-only meanings across all quizzes');
  var missExample = core.getMissingWords(srch, 'example');
  var meWords = [];
  for (i = 0; i < missExample.length; i++) { meWords.push(missExample[i].word); }
  eq(meWords.sort().join(','), 'blankboth,lucid', 'missing-example finds blank and whitespace-only examples across all quizzes');
  var missBoth = core.searchWords(srch, '', { missingMeaning: true, missingExample: true });
  eq(missBoth.length, 1, 'both missing-field filters narrow to words missing both');
  eq(missBoth[0].word, 'blankboth', 'both-filters result is the fully incomplete word');
  eq(core.isMissingField({ meaning: '   ', example: 'ok' }, 'meaning'), true, 'isMissingField treats whitespace meaning as missing');
  eq(core.isMissingField({ meaning: 'ok', example: '   ' }, 'example'), true, 'isMissingField treats whitespace example as missing');
  eq(core.searchWords(srch, 'quick', { missingExample: true }).length, 0, 'word with example excluded by missing-example filter');
  core.editWord(srch, 'QZ3', 'QZ3- 2', 'murky', 'dark and dirty', 'Murky water hides stones.', undefined);
  var missMeaning2 = core.getMissingWords(srch, 'meaning');
  var mmWords2 = [];
  for (i = 0; i < missMeaning2.length; i++) { mmWords2.push(missMeaning2[i].word); }
  eq(mmWords2.join(','), 'blankboth', 'editing meaning removes filled word from missing-meaning results');
  core.editWord(srch, 'QZ3', 'QZ3- 2', 'murky', 'dark and dirty', '', undefined);
  var meAfterEdit = core.getMissingWords(srch, 'example');
  var meWordsAfter = [];
  for (i = 0; i < meAfterEdit.length; i++) { meWordsAfter.push(meAfterEdit[i].word); }
  ok(meWordsAfter.indexOf('murky') >= 0, 'clearing example adds word to missing-example results');

  var mp = core.createDefaultState();
  core.addWord(mp, 'QZ2', 'brisk', 'quick', 'Brisk example.');
  core.addWord(mp, 'QZ2', 'candid', 'honest', 'Candid example.');
  core.addWord(mp, 'QZ3', 'lucid', 'clear', 'Lucid example.');
  archiveWord(mp, 'QZ2', 'QZ2- 1');
  archiveWord(mp, 'QZ3', 'QZ3- 1');
  var mpBefore = JSON.stringify(mp);
  var mpAll = core.getMasteredPracticeQueue(mp, 'ALL');
  eq(mpAll.length, 2, 'mastered practice queue ALL includes every archived word only');
  eq(mpAll[0].quizId, 'QZ2', 'mastered practice queue keeps original quiz of first archived word');
  eq(mpAll[0].wordId, 'QZ2- 1', 'mastered practice queue keeps original ID of first archived word');
  eq(mpAll[1].wordId, 'QZ3- 1', 'mastered practice queue includes second quiz archived word');
  var mpQz2 = core.getMasteredPracticeQueue(mp, 'QZ2');
  eq(mpQz2.length, 1, 'mastered practice queue can target one quiz');
  eq(mpQz2[0].wordId, 'QZ2- 1', 'single-quiz mastered queue picks only archived words in that quiz');
  eq(core.getMasteredPracticeQueue(mp, 'QZ1').length, 0, 'mastered practice queue for quiz with no archived words is empty');
  eq(core.getMasteredPracticeQueue(mp, null).length, 2, 'mastered practice queue null filter means all archived words');
  eq(JSON.stringify(mp), mpBefore, 'building mastered practice queue never restores words or changes passes/IDs');
  eq(mp.quizzes.QZ2[0].status, 'archived', 'archived word remains archived after queue selection');
  eq(mp.quizzes.QZ2[0].masteryPasses, 3, 'archived word keeps 3 mastery passes after queue selection');
  eq(mp.quizzes.QZ2[0].id, 'QZ2- 1', 'archived word keeps ID after queue selection');
  var mpActive = mp.quizzes.QZ2[1];
  eq(mpActive.status, 'active', 'active word excluded from mastered practice queue');

  // ============ Import and editing regressions ============
  var existingQuiz = core.createDefaultState();
  var mixedLegacy = core.validateAndNormalizeImport({
    vocabulary: ['orphan', { term: 'brisk', definition: 'quick', sentence: 'A brisk walk.', quiz: 2 }],
    trash: ['recovered']
  }, existingQuiz);
  ok(mixedLegacy.ok && mixedLegacy.state.quizzes.QZ2.length === 1 &&
    mixedLegacy.state.quizzes.QZ2[0].meaning === 'quick' && mixedLegacy.state.quizzes.QZ2[0].example === 'A brisk walk.',
    'flat vocabulary array retains assigned entries, definitions and sentences');
  eq(mixedLegacy.state.quizzes.OTHER.map(function (w) { return w.word; }), ['orphan', 'recovered'],
    'flat vocabulary retains unassigned words alongside recovered items');
  eq(mixedLegacy.state.quizzes.QZ1.length, 11, 'legacy vocabulary lacking QZ1 protects existing QZ1');
  var firstLoad = core.validateAndNormalizeImport({ words: [{ word: 'lucid', quiz: 2 }] }, null);
  eq(firstLoad.state.quizzes.QZ1, core.createDefaultState().quizzes.QZ1, 'first legacy load restores omitted starter quiz');
  eq(firstLoad.state.quizzes.QZ2[0].word, 'lucid', 'first legacy load retains assigned words');
  eq(core.validateAndNormalizeImport({ quizzes: { QZ1: [], QZ2: ['lucid'] } }, existingQuiz).state.quizzes.QZ1, [],
    'explicitly emptied legacy quiz stays empty');
  var ownFirst = core.validateAndNormalizeImport({ vocabulary: [{ word: 'only', quizId: 'QZ1' }] }, existingQuiz);
  ok(ownFirst.ok && ownFirst.state.quizzes.QZ1.length === 1 && ownFirst.state.quizzes.QZ1[0].word === 'only',
    'legacy flat vocabulary with its own QZ1 keeps it');
  var grouped = core.validateAndNormalizeImport({ vocabulary: [{ id: 'QZ1', items: ['first'] }] }, existingQuiz);
  ok(grouped.ok && grouped.state.quizzes.QZ1.length === 1 && grouped.state.quizzes.QZ1[0].word === 'first',
    'grouped vocabulary arrays remain supported');
  var rawV2 = core.validateAndNormalizeImport({ version: 2, quizzes: { QZ1: [], QZ2: ['one'] } }, existingQuiz);
  ok(rawV2.ok && rawV2.state.quizzes.QZ1.length === 0 && rawV2.state.quizzes.QZ2.length === 1,
    'a raw v2 restore respects an intentionally empty QZ1');
  var invalidBackups = [
    { version: 3, quizzes: { QZ1: [] } },
    { app: 'VocaTech I', version: 2, data: { version: 3, quizzes: { QZ1: [] } } },
    { app: 'VocaTech', version: 2, data: { quizzes: 'bad' } },
    { quizzes: { QZ1: ['good'], QZ2: { items: 'not a list' } } },
    { version: 2, quizzes: { QZ1: [{ word: 'valid' }, { meaning: 'missing word' }] } },
    { words: 'not a list' }, { vocabulary: [null] }, { quizzes: {} }, { trash: [null] },
    { version: 2, quizzes: { QZ1: ['word'] }, history: 'bad' },
    { version: 2, quizzes: { QZ1: ['word'] }, settings: 'bad' },
    { version: 2, quizzes: { QZ1: ['good', 'GOOD'] } }
  ];
  var oldQuizJson = JSON.stringify(existingQuiz);
  for (i = 0; i < invalidBackups.length; i++) {
    ok(!core.validateAndNormalizeImport(invalidBackups[i], existingQuiz).ok, 'reject invalid or future backup #' + (i + 1));
  }
  eq(JSON.stringify(existingQuiz), oldQuizJson, 'invalid data never mutates the existing quiz');
  var fixedIds = core.normalizeState({
    quizzes: { QZ1: ['one'], QZ2: [{ word: 'two', id: 'QZ1- 1' }] },
    missed: { 'QZ2::two': { count: '3' } }
  });
  eq(fixedIds.quizzes.QZ2[0].id, 'QZ2- 1', 'wrong-quiz ID cannot collide with another quiz');
  ok(fixedIds.missed['QZ2- 1'] && fixedIds.missed['QZ2- 1'].count === 3, 'legacy composite missed key resolved to numeric count');
  eq(core.parseBulkEntries('one | first | A | B')[0].example, 'A | B', 'bulk paste keeps the whole example');
  var multiLine = { word: 'one', meaning: 'number\none', example: 'One\r\ntwo.\nThree.' };
  eq(core.getTypingTarget(multiLine, 'word-sentence'), 'one One two. Three.', 'multiline example can be typed without Enter');
  eq(core.getMasteryTarget(multiLine), 'one One two. Three.', 'multiline mastery target can be typed without submitting early');
  eq(core.getTypingTarget(multiLine, 'definitions'), 'number one', 'definition line breaks become typable spaces');
  eq(multiLine.example, 'One\r\ntwo.\nThree.', 'typing does not change saved examples');

  // ============ Paused queues and scoring regressions ============
  var pausedEdit = core.clone(pauseReload);
  core.deleteWord(pausedEdit, 'QZ2', 'QZ2- 2');
  var afterDelete = core.normalizePausedSession(pausedEdit.pausedSession, pausedEdit);
  ok(afterDelete && afterDelete.queue[afterDelete.index].wordId === 'QZ2- 3' &&
    !afterDelete.itemPrevInput && !afterDelete.itemHadMistake && !afterDelete.itemMistakeRecorded,
    'next word never inherits deleted word input or mistake flags');
  eq(afterDelete.stats, pauseReload.pausedSession.stats, 'deleting current word keeps previous typing stats');
  var pausedArchive = core.clone(pauseReload);
  archiveWord(pausedArchive, 'QZ2', 'QZ2- 2');
  var afterArchive = core.normalizePausedSession(pausedArchive.pausedSession, pausedArchive);
  ok(afterArchive && afterArchive.queue[afterArchive.index].wordId === 'QZ2- 3' && !afterArchive.itemPrevInput,
    'archiving the current word skips it in active practice');
  var renamed = core.clone(pauseReload);
  core.editWord(renamed, 'QZ2', 'QZ2- 2', 'new name', 'new meaning', '');
  eq(renamed.pausedSession.itemPrevInput, '', 'changing the paused answer clears its old partial response');
  core.clearStats(renamed);
  eq(renamed.pausedSession, null, 'Clear All Stats also clears unfinished practice stats');
  var replaced = simulate({ word: 'cat' }, 'words-only', ['cxt', 'cat']);
  eq(replaced.stats, { typed: 4, correct: 3, errors: 1 }, 'same-length selection correction is scored once');
  var inserted = simulate({ word: 'cat' }, 'words-only', ['ct', 'cat']);
  eq(inserted.stats, { typed: 3, correct: 2, errors: 1 }, 'insert counts only the new character');
  var wrongInsert = simulate({ word: 'cat' }, 'words-only', ['ct', 'cxt']);
  eq(wrongInsert.stats, { typed: 3, correct: 1, errors: 2 }, 'middle insert is checked at the actual position');
  eq(core.accuracyFromStats({ typed: 4000, correct: 3999 }), 99.9, 'one typo in a long session cannot display as perfect');
  var utcStamp = core.exportBackupObject(existingQuiz).exportedAt;
  var nowUtc = new Date();
  eq(utcStamp.slice(11, 13), ('0' + nowUtc.getUTCHours()).slice(-2), 'backup timestamp marked Z uses UTC');

  console.log('--- 15. Optional parts of speech and data preservation ---');
  var parts = ['Noun', 'Pronoun', 'Adjective', 'Verb', 'Adverb', 'Preposition', 'Conjunction', 'Interjection'];
  eq(core.PARTS_OF_SPEECH, parts, 'exact part of speech choices');
  var speechState = core.clone(pauseReload);
  eq(speechState.quizzes.QZ1[0].partsOfSpeech, [], 'starter word has no automatic category');
  var light = core.addWord(speechState, 'QZ4', 'light', 'brightness', 'Light travels.', 'lite',
    ['Verb', 'Noun', 'Verb', 'Adjective', 'Unknown']).item;
  eq(light.partsOfSpeech, ['Noun', 'Adjective', 'Verb'], 'multiple selections are unique and limited to known labels');
  eq(core.getTypingTarget(light, 'word-sentence'), 'light Light travels.', 'labels stay out of typing prompts');
  eq(core.getMasteryTarget(light), 'light Light travels.', 'labels stay out of mastery prompts');
  eq(core.searchWords(speechState, 'QZ4-1')[0].partsOfSpeech, light.partsOfSpeech, 'search returns all labels');
  eq(core.searchWords(speechState, 'QZ1- 1').length, 1, 'full ID excludes QZ1- 10 and QZ1- 11');
  var mixedBulk = core.bulkAdd(speechState, 'QZ4', 'day, night\nsun\nbeam | ray | A | B');
  eq(mixedBulk.added.length, 4, 'all three old bulk formats still work together');
  for (i = 0; i < mixedBulk.added.length; i++) {
    eq(mixedBulk.added[i].partsOfSpeech, [], 'bulk entry stays unclassified: ' + mixedBulk.added[i].word);
  }
  var partial = speechState.quizzes.QZ2[1];
  partial.masteryPasses = 2;
  var pausedBefore = core.clone(speechState.pausedSession);
  core.editWord(speechState, 'QZ2', partial.id, partial.word, partial.meaning, partial.example, undefined, ['Adjective']);
  eq(speechState.pausedSession, pausedBefore, 'editing only the labels preserves the exact paused session');
  eq(partial.masteryPasses, 2, 'editing labels preserves earned passes');
  core.editWord(speechState, 'QZ4', light.id, light.word, 'illumination', light.example);
  eq(light.partsOfSpeech, ['Noun', 'Adjective', 'Verb'], 'older edit calls retain labels');
  eq(light.variants, ['lite'], 'labels do not replace accepted spellings');
  archiveWord(speechState, 'QZ4', light.id);
  speechState.settings.showPartsOfSpeech = false;
  speechState.settings.theme = 'sepia';
  speechState.missed[partial.id] = { quizId: 'QZ2', wordId: partial.id, word: partial.word, count: 4 };
  core.recordSession(speechState, 'QZ4', 'words-only', 1, { typed: 5, correct: 5 }, 1300);
  var speechBackup = JSON.parse(JSON.stringify(core.exportBackupObject(speechState)));
  var speechRestored = core.validateAndNormalizeImport(speechBackup, existingQuiz).state;
  eq(speechRestored.settings, speechState.settings, 'JSON preserves hidden labels and previous preferences');
  eq(speechRestored.history, speechState.history, 'JSON preserves statistics');
  eq(speechRestored.missed, speechState.missed, 'JSON preserves missed counts');
  eq(speechRestored.pausedSession, pausedBefore, 'JSON preserves paused input and stats');
  eq(speechRestored.quizzes.QZ4[0], light, 'archived word, ID, passes, spellings and hidden labels survive JSON');
  var restoredLight = core.restoreWord(speechRestored, 'QZ4', light.id).item;
  eq(restoredLight.partsOfSpeech, light.partsOfSpeech, 'restoring an archived word keeps selections');
  core.editWord(speechRestored, 'QZ4', light.id, light.word, light.meaning, light.example, undefined, []);
  eq(core.normalizeState(speechRestored).quizzes.QZ4[0].partsOfSpeech, [], 'clearing all labels survives reload');
  delete speechBackup.data.settings.showPartsOfSpeech;
  delete speechBackup.data.quizzes.QZ4[0].partsOfSpeech;
  var oldSpeech = core.validateAndNormalizeImport(speechBackup, null).state;
  eq(oldSpeech.quizzes.QZ4[0].partsOfSpeech, [], 'old backup gets no invented labels');
  eq(oldSpeech.settings.showPartsOfSpeech, true, 'missing display preference uses the default');
  eq(oldSpeech.quizzes.QZ4[0].masteryPasses, 3, 'older archived word keeps its three passes');
  var reservedIds = core.normalizeState({
    quizzes: { QZ2: ['new', { id: 'QZ2- 1', word: 'known', masteryPasses: 2 }] },
    missed: { 'QZ2- 1': { count: 2 } }
  });
  eq(reservedIds.quizzes.QZ2[1].id, 'QZ2- 1', 'unnumbered entries do not take existing IDs');
  eq(reservedIds.missed['QZ2- 1'].word, 'known', 'missed records follow the original numbered word');

  console.log('--- 16. English study fields, advanced filters and bulk review ---');
  var study = core.createDefaultState();
  var details = { synonyms: ' gleam, Gleam;glow, light', antonyms: ['darkness', 'Darkness'], notes: '  Memory trick\nUse a torch. ' };
  var beam = core.addWord(study, 'QZ6', 'light', 'brightness', 'Light travels.', ['lite'], ['Noun', 'Verb'], details).item;
  eq(beam.synonyms, ['gleam', 'glow'], 'synonyms ignore repeated and primary spellings');
  eq(beam.antonyms, ['darkness'], 'antonyms are stored separately');
  eq(beam.notes, 'Memory trick\nUse a torch.', 'notes preserve line breaks');
  ok(!core.isRecallAnswerCorrect(beam, 'glow') && !core.isRecallAnswerCorrect(beam, 'darkness') &&
    core.isRecallAnswerCorrect(beam, 'lite'), 'study terms do not change accepted Recall answers');
  eq(core.getMasteryTarget(beam), 'light Light travels.', 'study fields do not change mastery targets');
  core.masterySubmit(study, 'QZ6', beam.id, core.getMasteryTarget(beam), false);
  core.addWord(study, 'QZ7', 'light', 'not heavy', '', [], ['Adjective']);
  var opts = { quizId: 'QZ6', partOfSpeech: 'Verb', mastery: '1' };
  eq(core.searchWords(study, '', opts).length, 1, 'combined quiz, part and mastery filters work without text');
  eq(core.searchWords(study, 'light', { partOfSpeech: 'Adjective' })[0].quizId, 'QZ7', 'part of speech disambiguates words across quizzes');
  eq(core.searchWords(study, 'light', { quizId: 'QZ6', mastery: '2' }).length, 0, 'pass count applies alongside text');
  eq(core.searchWords(study, '', { quizId: 'QZ7', mastery: '0', missingExample: true }).length, 1, 'zero passes and missing field filters combine');
  eq(core.searchWords(study, '', { quizId: 'QZ1', partOfSpeech: 'none' }).length, 11, 'unassigned filter finds older entries');
  eq(core.searchWords(study, 'GLOW', opts)[0].wordId, beam.id, 'synonyms are searchable');
  eq(core.searchWords(study, 'darkness', opts)[0].wordId, beam.id, 'antonyms are searchable');
  eq(core.searchWords(study, 'memory trick', opts)[0].wordId, beam.id, 'notes are searchable');
  core.editWord(study, 'QZ6', beam.id, beam.word, 'illumination', beam.example);
  eq(beam.synonyms, ['gleam', 'glow'], 'editing the meaning alone preserves synonyms');
  archiveWord(study, 'QZ6', beam.id);
  eq(core.searchWords(study, '', { quizId: 'QZ6', mastery: 'active' }).length, 0, 'mastered entries excluded from active results');
  eq(core.searchWords(study, '', { mastery: 'archived', partOfSpeech: 'Noun' })[0].notes, beam.notes, 'mastered entries include notes');
  var restoredStudy = core.validateAndNormalizeImport(core.exportBackupObject(study), null).state;
  eq(restoredStudy.quizzes.QZ6[0].synonyms, beam.synonyms, 'backup retains synonyms');
  eq(restoredStudy.quizzes.QZ6[0].antonyms, beam.antonyms, 'backup retains antonyms');
  eq(restoredStudy.quizzes.QZ6[0].notes, beam.notes, 'backup retains notes');
  core.editWord(study, 'QZ6', beam.id, beam.word, beam.meaning, beam.example, undefined, undefined,
    { synonyms: '', antonyms: [], notes: ' ' });
  ok(!beam.notes && !beam.synonyms && !beam.antonyms && beam.status === 'archived' && beam.masteryPasses === 3,
    'clearing optional fields preserves mastery and archived status');
  var paste = 'LIGHT, sun, SUN\nnight | dark | Night falls.\n | no word | example';
  var studyJson = JSON.stringify(study);
  var plan = core.previewBulk(study, 'QZ6', paste);
  eq(JSON.stringify(study), studyJson, 'preview never changes state');
  eq([plan.ready, plan.incomplete, plan.duplicates.length, plan.empty], [2, 1, 2, 1], 'preview counts savable, incomplete, duplicate and blank entries');
  eq([plan.rows[0].issue, plan.rows[2].issue, plan.rows[4].issue], ['saved', 'repeated', 'missing-word'],
    'archived duplicate, repeated row and missing word have distinct explanations');
  eq(core.bulkAdd(study, 'QZ6', paste).added.map(function (w) { return w.id; }), ['QZ6- 2', 'QZ6- 3'], 'bulk confirmation adds only previewed rows, in order');
  var damaged = [
    { version: 2, quizzes: { QZ2: [{ word: 'a', id: 'QZ2- 1' }, { word: 'b', id: 'QZ2- 1' }] } },
    { version: 2, quizzes: { QZ1: [{ word: 'x', masteryPasses: 5 }] } },
    { version: 2, quizzes: { QZ1: [{ word: 'x', synonyms: [null] }] } },
    { version: 2, quizzes: { QZ1: [{ word: 'x', notes: {} }] } },
    { version: 2, quizzes: { QZ1: [{ word: 'x', partsOfSpeech: ['Invalid'] }] } },
    { version: 2, quizzes: { QZ1: [] }, history: [{ accuracy: 101 }] },
    { version: 2, quizzes: { QZ1: ['one'] }, missed: { 'QZ1- 1': { count: -1 } } },
    { version: 2, quizzes: { QZ1: ['one'] }, missed: { 'QZ1- 1': { count: 'broken' } } },
    { version: 2, quizzes: { QZ1: ['one'] }, missed: { 'QZ1- 1': { count: 2.5 } } },
    { version: 2, quizzes: { QZ1: [] }, pausedSession: { queue: [null] } },
    { version: 2, quizzes: { QZ1: [] }, settings: { showPartsOfSpeech: 'yes' } }
  ];
  studyJson = JSON.stringify(study);
  for (i = 0; i < damaged.length; i++) {
    ok(!core.validateAndNormalizeImport(damaged[i], study).ok, 'reject damaged backup record #' + (i + 1));
  }
  eq(JSON.stringify(study), studyJson, 'failed validation leaves saved data unchanged');
  var textCount = core.validateAndNormalizeImport({
    version: 2, quizzes: { QZ1: ['one'] }, missed: { 'QZ1- 1': { count: '2' } }
  }, null);
  ok(textCount.ok && textCount.state.missed['QZ1- 1'].count === 2, 'older numeric missed counts remain readable');

  // Custom categories added after the 86 built-in quizzes.
  var custom = core.createDefaultState();
  custom.settings.quizNames = { QZ87: 'Finance' };
  custom.settings.currentQuiz = 'QZ87';
  custom.quizzes.QZ100 = [];
  var customWord = core.addWord(custom, 'QZ87', 'yield', 'return', '').item;
  eq(customWord.id, 'QZ87- 1', 'custom category starts its own word numbering');
  eq(core.getQuizIds(custom).slice(-3), ['QZ87', 'QZ100', 'OTHER'], 'custom categories sort numerically before Other');
  eq(core.searchWords(custom, 'yield')[0].quizId, 'QZ87', 'custom categories appear in search');
  eq(core.getOverallStats(custom).totalWords, 12, 'totals include custom categories');
  var customBackup = JSON.parse(JSON.stringify(core.exportBackupObject(custom)));
  var customImport = core.validateAndNormalizeImport(customBackup, null);
  ok(customImport.ok && customImport.meta.counts.total === 12, 'backup counts include custom words');
  eq(customImport.state.settings.quizNames, custom.settings.quizNames, 'category names survive a backup');
  eq(customImport.state.settings.currentQuiz, 'QZ87', 'selected custom category survives a backup');
  eq(customImport.state.quizzes.QZ100, [], 'empty custom categories survive a backup');
  eq(customImport.state.quizzes.QZ87[0].id, customWord.id, 'custom word ID survives a backup');
  archiveWord(customImport.state, 'QZ87', customWord.id);
  eq(core.searchWords(customImport.state, 'yield')[0].quizLabel, 'Quick Quiz 87 · Finance', 'search shows full renamed category');
  eq(core.getArchivedByQuiz(customImport.state)[0].label, 'Quick Quiz 87 · Finance', 'archive shows full renamed category');
  eq(core.getArchivedByQuiz(customImport.state)[0].quizId, 'QZ87', 'custom categories appear in the archive');

  // ============ Summary ============
  console.log('');
  console.log('Passed: ' + passed + '  Failed: ' + failed);
  if (failed > 0) {
    console.log('Failures:');
    for (i = 0; i < failures.length; i++) { console.log(' - ' + failures[i]); }
    process.exitCode = 1;
  }
}());
