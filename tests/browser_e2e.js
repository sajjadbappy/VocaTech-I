/* Real-browser end-to-end checks for VocaTech I (injected after the built app script). */
(function () {
  'use strict';
  var results = [];
  var failures = [];
  var errors = [];

  function check(cond, label, detail) {
    results.push({ ok: !!cond, label: label, detail: detail ? String(detail) : '' });
    if (!cond) { failures.push(label + (detail ? ' :: ' + detail : '')); }
  }
  function $(id) { return document.getElementById(id); }
  function fire(el, type) { el.dispatchEvent(new Event(type, { bubbles: true })); }
  function key(el, k) { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); }
  function getState() { return JSON.parse(localStorage.getItem('vocatech_data_v2')); }
  function hasClass(el, cls) { return !!(el && el.className && (' ' + el.className + ' ').indexOf(' ' + cls + ' ') >= 0); }

  window.addEventListener('error', function (e) { errors.push(String(e.message)); });

  function run() {
    try {
      var st, rows, tc;
      var inp = $('practice-input');

      // ---------------- Initial state ----------------
      check(document.title.indexOf('VocaTech I') >= 0, 'initial: page title contains VocaTech I', document.title);
      check(document.querySelector('.app-header .logo').textContent === 'VocaTech I', 'initial: header logo reads VocaTech I', document.querySelector('.app-header .logo').textContent);
      check($('practice-quiz-select').options.length === 87, 'initial: 87 quiz choices (QZ1..QZ86 + Other words)', $('practice-quiz-select').options.length);
      check($('stat-total-words').textContent === '11', 'initial: 11 Quick Quiz 1 starters loaded', $('stat-total-words').textContent);
      check(/^\d{1,2}:\d{2}:\d{2} (AM|PM)$/.test($('clock-time').textContent), 'initial: live clock renders 12-hour h:mm:ss AM/PM', $('clock-time').textContent);
      check($('clock-date').textContent.indexOf('-') > 0, 'initial: live date renders', $('clock-date').textContent);
      check(document.querySelectorAll('#calendar-grid .cal-cell').length === 42, 'initial: calendar grid has 42 native month cells');
      check(!hasClass($('storage-warning'), 'hidden') ? $('storage-warning').textContent === '' : true, 'initial: no storage warning on localhost');
      check(!!localStorage.getItem('vocatech_data_v2'), 'initial: state saved in localStorage');

      // ---------------- Vocabulary: quick add, duplicate, bulk, edit ----------------
      document.querySelector('#main-nav .tab[data-view="vocabulary"]').click();
      check($('quick-next-id').textContent === 'QZ1- 12' && $('quick-quiz-name').textContent === 'Quick Quiz 1',
        'Quick Add shows the next available ID after the starter words');
      $('vocab-quiz-select').value = 'QZ2'; fire($('vocab-quiz-select'), 'change');
      check($('quick-next-id').textContent === 'QZ2- 1' && $('quick-quiz-name').textContent === 'Quick Quiz 2',
        'Quick Add shows the first ID and the full name of the newly selected quiz');
      $('vocab-search-input').value = 'absent search result'; fire($('vocab-search-input'), 'input');
      $('vocab-quiz-select').value = 'QZ1'; fire($('vocab-quiz-select'), 'change');
      check(!hasClass($('vocab-list'), 'hidden') && $('vocab-list').querySelectorAll('.vocab-row').length === 11,
        'switching to Quick Quiz 1 after a search reveals all eleven starter words');
      $('entry-category').value = 'QZ2'; fire($('entry-category'), 'change');
      check($('vocab-quiz-select').value === 'QZ2' && $('quick-next-id').textContent === 'QZ2- 1',
        'changing entry category selects the matching list and word ID');
      $('quick-word').value = 'brisk'; $('quick-meaning').value = 'quick and energetic'; $('quick-example').value = 'A brisk walk cleared his head.';
      key($('quick-word'), 'Enter');
      check($('quick-add-msg').textContent.indexOf('Added QZ2- 1') >= 0, 'vocab: Enter quick-add creates QZ2- 1', $('quick-add-msg').textContent);
      check($('quick-next-id').textContent === 'QZ2- 2', 'Quick Add advances to the next ID after saving');
      check(document.activeElement === $('quick-word'), 'vocab: focus stays in the word field after Enter');
      check($('quick-word').value === '', 'vocab: word field clears after quick add');
      check(hasClass($('quick-add-msg'), 'success'), 'vocab: quick-add message is success style');

      $('quick-word').value = 'BRISK'; key($('quick-word'), 'Enter');
      check($('quick-add-msg').textContent.indexOf('Duplicate word') >= 0, 'vocab: duplicate quick-add rejected');
      check(hasClass($('quick-add-msg'), 'error'), 'vocab: duplicate message is error style');
      check($('quick-next-id').textContent === 'QZ2- 2', 'Quick Add keeps the same next ID after a duplicate');
      check(document.querySelectorAll('#vocab-list .vocab-row').length === 1, 'vocab: duplicate did not add a row');

      $('quick-word').value = 'candid'; $('quick-meaning').value = 'honest'; $('quick-example').value = '';
      key($('quick-meaning'), 'Enter');
      check($('quick-add-msg').textContent.indexOf('Added QZ2- 2') >= 0, 'vocab: Enter in meaning field adds QZ2- 2', $('quick-add-msg').textContent);

      $('quick-word').value = '';
      $('bulk-input').value = 'lucid | clear | A lucid explanation.\n\nephemeral | short-lived';
      $('btn-bulk-preview').click();
      $('btn-bulk-add').click();
      check($('bulk-msg').textContent.indexOf('Added 2 words') >= 0, 'vocab: bulk pipe paste adds 2 words to QZ2', $('bulk-msg').textContent);
      check($('quick-next-id').textContent === 'QZ2- 5', 'Quick Add follows bulk additions');
      rows = Array.prototype.map.call(document.querySelectorAll('#vocab-list .vocab-row'), function (r) { return r.getAttribute('data-id') + ':' + r.querySelector('.vocab-word').textContent; });
      check(rows.join(',') === 'QZ2- 1:brisk,QZ2- 2:candid,QZ2- 3:lucid,QZ2- 4:ephemeral', 'vocab: QZ2 numbering is sequential and stable', rows.join(','));

      $('vocab-quiz-select').value = 'QZ3'; fire($('vocab-quiz-select'), 'change');
      $('bulk-input').value = 'alpha, beta, gamma\nbeta';
      $('btn-bulk-preview').click();
      $('btn-bulk-add').click();
      check($('bulk-msg').textContent.indexOf('Added 3 words') >= 0 && $('bulk-msg').textContent.indexOf('skipped 1 duplicate') >= 0, 'vocab: bulk comma paste adds 3 and reports duplicate beta', $('bulk-msg').textContent);
      rows = Array.prototype.map.call(document.querySelectorAll('#vocab-list .vocab-row'), function (r) { return r.getAttribute('data-id') + ':' + r.querySelector('.vocab-word').textContent; });
      check(rows.join(',') === 'QZ3- 1:alpha,QZ3- 2:beta,QZ3- 3:gamma', 'vocab: QZ3 bulk numbering is QZ3- 1..3', rows.join(','));

      $('vocab-quiz-select').value = 'QZ2'; fire($('vocab-quiz-select'), 'change');
      document.querySelector('#vocab-list .vocab-row[data-id="QZ2- 1"] button[data-action="edit"]').click();
      check(!!document.querySelector('#modal-root .modal'), 'vocab: edit modal opens');
      $('edit-meaning').value = 'quick and energetic; lively';
      $('edit-save').click();
      check(!document.querySelector('#modal-root .modal'), 'vocab: edit modal closes after save');
      tc = Array.prototype.filter.call(document.querySelectorAll('#vocab-list .vocab-row'), function (r) { return r.getAttribute('data-id') === 'QZ2- 1'; })[0];
      check(tc && tc.querySelector('.vocab-meaning').textContent === 'quick and energetic; lively', 'vocab: edit updates meaning but keeps QZ2- 1 id', tc ? tc.querySelector('.vocab-meaning').textContent : 'missing');
      st = getState();
      check(st.quizzes.QZ2[0].id === 'QZ2- 1' && st.quizzes.QZ2[0].word === 'brisk', 'vocab: edited word persisted with unchanged id');
      $('toast-root').innerHTML = '';

      // ---------------- Practice: Word + Sentence continuous typing ----------------
      function start(quiz, mode) {
        document.querySelector('#main-nav .tab[data-view="practice"]').click();
        $('practice-quiz-select').value = quiz; fire($('practice-quiz-select'), 'change');
        $('practice-mode-select').value = mode; fire($('practice-mode-select'), 'change');
        $('btn-practice-start').click();
      }
      function setVal(v) { inp.value = v; fire(inp, 'input'); }

      start('QZ1', 'word-sentence');
      check($('practice-queue-info').textContent === 'Quick Quiz 1 \u00b7 11 words' || $('practice-queue-info').textContent.indexOf('11 words') >= 0, 'practice: QZ1 queue has 11 words', $('practice-queue-info').textContent);
      check($('btn-practice-start').disabled && $('practice-quiz-select').disabled && $('practice-mode-select').disabled, 'practice: config disabled during a session');
      check($('practice-item-info').textContent.indexOf('QZ1- 1') === 0, 'practice: starts on QZ1- 1', $('practice-item-info').textContent);
      st = getState();
      var qz1 = st.quizzes.QZ1;
      var targets = qz1.map(function (w) { return w.word + ' ' + VocaCore.getTypingSentence(w); });
      check($('prompt-text').querySelectorAll('.prompt-char').length === targets[0].length, 'practice: prompt shows every character of word + space + sentence');
      check(hasClass($('prompt-text').querySelectorAll('.prompt-char')[0], 'next'), 'practice: first untyped character is highlighted as next');

      setVal(targets[0].slice(0, 6));
      check($('prompt-text').querySelectorAll('.prompt-char.correct').length === 6, 'practice: typed prefix highlighted correct');
      check(hasClass($('prompt-text').querySelectorAll('.prompt-char')[6], 'next'), 'practice: next position moves with typing');

      setVal(targets[0] + 'Z');
      tc = $('prompt-text').querySelectorAll('.prompt-char');
      check(hasClass(tc[tc.length - 1], 'wrong') && hasClass(tc[tc.length - 1], 'extra') && tc[tc.length - 1].textContent === 'Z', 'practice: extra wrong character shown as wrong extra');
      check($('practice-item-info').textContent.indexOf('QZ1- 1') === 0, 'practice: extra character blocks auto-advance');
      check($('stat-accuracy').textContent !== '100%' && $('stat-accuracy').textContent.indexOf('99') === 0, 'practice: typo drops accuracy below 100% immediately', $('stat-accuracy').textContent);

      setVal(targets[0]);
      check($('practice-item-info').textContent.indexOf('QZ1- 2') === 0, 'practice: exact full prompt auto-advances without Enter', $('practice-item-info').textContent);
      check(inp.value === '', 'practice: input clears on auto-advance');
      st = getState();
      check(st.missed['QZ1- 1'] && st.missed['QZ1- 1'].count === 1, 'practice: missed word recorded after a typo');
      for (var i = 1; i < targets.length; i++) { setVal(targets[i]); }
      st = getState();
      check($('practice-label').textContent === 'Session summary' && $('practice-message').textContent.indexOf('Session complete') >= 0, 'practice: finishing queue shows session summary', $('practice-message').textContent);
      check(inp.disabled && !$('btn-practice-start').disabled, 'practice: controls re-enabled after completion');
      check(st.history.length === 1 && st.history[0].quizId === 'QZ1' && st.history[0].wordsTyped === 11 && st.history[0].charsTyped > 0 && st.history[0].accuracy < 100 && st.history[0].accuracy > 98, 'practice: session history saved with accuracy penalty for corrected typo', JSON.stringify(st.history[0]));

      // Words Only full queue on QZ2
      start('QZ2', 'words-only');
      check($('prompt-text').textContent === 'brisk', 'practice: Words Only starts with the word text', $('prompt-text').textContent);
      setVal('brisk'); setVal('candid'); setVal('lucid'); setVal('ephemeral');
      st = getState();
      check(st.history.length === 2 && st.history[1].mode === 'words-only' && st.history[1].wordsTyped === 4 && st.history[1].accuracy === 100, 'practice: Words Only queue completes and saves', JSON.stringify(st.history[1]));

      // Recall from clue with case-insensitive correct answer and wrong attempt
      start('QZ2', 'recall');
      check(hasClass($('prompt-text'), 'clue') && $('prompt-text').textContent === 'quick and energetic; lively', 'practice: Recall shows meaning clue', $('prompt-text').textContent);
      check(!hasClass($('practice-enter-hint'), 'hidden'), 'practice: Recall shows Enter hint');
      inp.value = 'Brisk'; fire(inp, 'input'); key(inp, 'Enter');
      check($('practice-item-info').textContent.indexOf('QZ2- 2') === 0 && $('stat-accuracy').textContent === '100%', 'practice: case-insensitive recall answer accepted at 100%', $('practice-item-info').textContent + ' ' + $('stat-accuracy').textContent);
      inp.value = 'wrongguess'; fire(inp, 'input'); key(inp, 'Enter');
      check($('practice-item-info').textContent.indexOf('QZ2- 2') === 0 && $('practice-message').textContent.indexOf('Not quite') >= 0, 'practice: wrong recall answer does not advance', $('practice-message').textContent);
      check($('stat-accuracy').textContent === '45.5%' && inp.value === '', 'practice: wrong recall attempt lowers accuracy and clears input', $('stat-accuracy').textContent);
      inp.value = '  CANDID  '; fire(inp, 'input'); key(inp, 'Enter');
      check($('practice-item-info').textContent.indexOf('QZ2- 3') === 0 && $('prompt-text').textContent === 'clear', 'practice: corrected recall answer advances', $('practice-item-info').textContent + ' | ' + $('prompt-text').textContent);
      check($('stat-accuracy').textContent === '64.7%' && $('stat-session').textContent === '2 words', 'practice: recall stats accumulate across completed items', $('stat-accuracy').textContent + ' | ' + $('stat-session').textContent);

      // Pause mid-session: save queue, current item, stats, and mistake list without recording history.
      $('btn-practice-pause').click();
      st = getState();
      check(!!st.pausedSession && st.pausedSession.quizId === 'QZ2' && st.pausedSession.mode === 'recall' && st.pausedSession.queue.length === 4 && st.pausedSession.index === 2 && st.pausedSession.itemsDone === 2, 'pause: snapshot keeps quiz, mode, queue, current index, and completed count', JSON.stringify(st.pausedSession));
      check(st.pausedSession.stats.typed === 17 && st.pausedSession.stats.correct === 11 && st.pausedSession.stats.errors === 1 && st.pausedSession.mistakes.length === 1 && st.pausedSession.mistakes[0].wordId === 'QZ2- 2', 'pause: snapshot keeps stats and unique session mistakes', JSON.stringify(st.pausedSession.stats) + ' | ' + JSON.stringify(st.pausedSession.mistakes));
      check(st.history.length === 2, 'pause: unfinished session is not recorded in history yet', st.history.length);
      check(!hasClass($('practice-paused-banner'), 'hidden') && $('practice-queue-info').textContent === 'Paused \u00b7 Quick Quiz 2 \u00b7 4 words' && $('practice-item-info').textContent === 'QZ2- 3 \u00b7 Item 3 of 4 \u00b7 paused', 'pause: paused banner and saved position shown', $('practice-queue-info').textContent + ' | ' + $('practice-item-info').textContent);
      check(inp.disabled && $('btn-practice-pause').disabled && $('btn-practice-start').disabled && $('practice-paused-info').textContent.indexOf('2 of 4 done') >= 0 && $('prompt-text').textContent.indexOf('Paused at QZ2- 3') >= 0, 'pause: paused preview shows remaining preview and locks session controls', $('practice-paused-info').textContent + ' | ' + $('prompt-text').textContent);
      check($('practice-input').placeholder.indexOf('Session paused') >= 0 && $('practice-message').textContent.indexOf('paused time does not count toward WPM') >= 0, 'pause: paused input placeholder and WPM note shown', $('practice-message').textContent);

      // Resume restores the exact paused session and excludes the pause from stats.
      $('btn-practice-resume').click();
      st = getState();
      check(hasClass($('practice-paused-banner'), 'hidden') && !inp.disabled && !$('btn-practice-pause').disabled && $('btn-practice-start').disabled, 'resume: paused banner hides and live controls lock again');
      check($('practice-queue-info').textContent === 'Quick Quiz 2 \u00b7 4 words (resumed)' && $('practice-item-info').textContent === 'QZ2- 3 \u00b7 Item 3 of 4' && $('practice-quiz-select').value === 'QZ2' && $('practice-mode-select').value === 'recall', 'resume: restores quiz, mode, remaining queue, and current word', $('practice-queue-info').textContent + ' | ' + $('practice-item-info').textContent);
      check($('prompt-text').textContent === 'clear' && $('stat-accuracy').textContent === '64.7%' && $('stat-session').textContent === '2 words', 'resume: restores clue, accuracy, and completed word count without recounting', $('prompt-text').textContent + ' | ' + $('stat-accuracy').textContent + ' | ' + $('stat-session').textContent);
      inp.value = 'lucid'; fire(inp, 'input'); key(inp, 'Enter');
      check($('practice-item-info').textContent.indexOf('QZ2- 4') === 0 && $('prompt-text').textContent === 'short-lived' && $('stat-accuracy').textContent === '72.7%', 'resume: next recall item continues from saved stats', $('practice-item-info').textContent + ' | ' + $('prompt-text').textContent + ' | ' + $('stat-accuracy').textContent);
      inp.value = 'ephemeral'; fire(inp, 'input'); key(inp, 'Enter');
      st = getState();
      check(st.history.length === 3 && st.history[2].quizId === 'QZ2' && st.history[2].mode === 'recall' && st.history[2].wordsTyped === 4 && st.history[2].accuracy === 80.6 && st.history[2].charsTyped === 31 && st.history[2].correctChars === 25, 'resume: completed session saved once with attempt-based accuracy 80.6% and 4 words', JSON.stringify(st.history[2]));
      check(st.pausedSession === null, 'resume: finishing the session clears the saved paused snapshot', JSON.stringify(st.pausedSession));
      check(!hasClass($('practice-summary-actions'), 'hidden') && $('btn-retry-session-mistakes').textContent.indexOf('(1)') >= 0 && $('practice-message').textContent.indexOf('Missed this session: 1 word') >= 0, 'practice: session summary offers retry for this session\u2019s missed word', $('btn-retry-session-mistakes').textContent + ' | ' + $('practice-message').textContent);
      document.querySelector('#main-nav .tab[data-view="progress"]').click();
      st = getState();
      check(st.history.length === 3 && st.pausedSession === null, 'practice: completed recall session stays saved when leaving Progress', JSON.stringify(st.pausedSession));

      // Review missed (mode remains Recall)
      document.querySelector('#main-nav .tab[data-view="practice"]').click();
      $('btn-practice-review').click();
      check($('practice-queue-info').textContent.indexOf('Review missed') >= 0, 'practice: Review missed starts', $('practice-queue-info').textContent);
      check($('practice-item-info').textContent.indexOf('QZ1- 1') === 0 && $('prompt-text').textContent === 'to make someone feel embarrassed or ashamed', 'practice: Review missed queues QZ1- 1 in recall mode', $('practice-item-info').textContent + ' | ' + $('prompt-text').textContent);
      inp.value = 'abash'; fire(inp, 'input'); key(inp, 'Enter');
      check($('practice-item-info').textContent.indexOf('QZ2- 2') === 0 && $('prompt-text').textContent === 'honest', 'practice: Review missed moves to QZ2- 2', $('practice-item-info').textContent + ' | ' + $('prompt-text').textContent);
      inp.value = 'candid'; fire(inp, 'input'); key(inp, 'Enter');
      st = getState();
      check(Object.keys(st.missed).length === 0, 'practice: review missed clears missed words', JSON.stringify(st.missed));
      check(st.history.length === 4 && st.history[3].quizId === 'MISSED' && st.history[3].mode === 'recall' && st.history[3].wordsTyped === 2 && st.history[3].accuracy === 100, 'practice: missed-review session saved as MISSED', JSON.stringify(st.history[3]));
      check(document.querySelector('#history-body tr').textContent.indexOf('Missed review') >= 0, 'practice: history table labels MISSED as Missed review', document.querySelector('#history-body tr').textContent);
      $('toast-root').innerHTML = '';

      // ---------------- Mastery check modal ----------------
      document.querySelector('#main-nav .tab[data-view="vocabulary"]').click();
      $('vocab-quiz-select').value = 'QZ1'; fire($('vocab-quiz-select'), 'change');
      document.querySelector('#vocab-list .vocab-row[data-id="QZ1- 1"] button[data-action="mastery"]').click();
      check(!!document.querySelector('#modal-root .modal'), 'mastery: modal opens for QZ1- 1');
      check($('mastery-passes').textContent === '0/3 clean passes', 'mastery: starts at 0/3', $('mastery-passes').textContent);
      var mi = $('mastery-input');
      var mt = targets[0];
      var pasteEv = new KeyboardEvent('paste', { bubbles: true, cancelable: true });
      mi.dispatchEvent(pasteEv);
      check(pasteEv.defaultPrevented && $('mastery-status').textContent.indexOf('Pasting is blocked') >= 0, 'mastery: paste is blocked', $('mastery-status').textContent);

      mi.value = 'wrong text'; fire(mi, 'input'); $('mastery-submit').click();
      st = getState();
      check($('mastery-status').textContent.indexOf('Passes unchanged at 0/3') >= 0 && st.quizzes.QZ1[0].masteryPasses === 0, 'mastery: failed attempt earns no pass', $('mastery-status').textContent);
      check(!!document.querySelector('#modal-root .modal'), 'mastery: modal stays open after failed attempt');

      $('mastery-reset').click();
      mi.value = mt; fire(mi, 'input'); $('mastery-submit').click();
      st = getState();
      check($('mastery-passes').textContent === '1/3 clean passes' && st.quizzes.QZ1[0].masteryPasses === 1 && st.quizzes.QZ1[0].status === 'active', 'mastery: clean pass 1 saved as 1/3 and stays active', $('mastery-passes').textContent);

      mi.value = mt.slice(0, mt.length - 1) + 'Z'; fire(mi, 'input');
      check($('mastery-status').textContent.indexOf('Typo detected') >= 0, 'mastery: typo during attempt detected immediately', $('mastery-status').textContent);
      mi.value = mt; fire(mi, 'input'); $('mastery-submit').click();
      st = getState();
      check($('mastery-status').textContent.indexOf('Passes unchanged at 1/3') >= 0 && st.quizzes.QZ1[0].masteryPasses === 1 && st.quizzes.QZ1[0].status === 'active', 'mastery: corrected typo attempt fails and keeps earlier pass', $('mastery-status').textContent);
      check(mi.value === '', 'mastery: input clears after failed attempt');

      mi.value = mt; fire(mi, 'input'); $('mastery-submit').click();
      st = getState();
      check($('mastery-passes').textContent === '2/3 clean passes' && st.quizzes.QZ1[0].masteryPasses === 2 && st.quizzes.QZ1[0].status === 'active', 'mastery: clean pass 2 saved as 2/3 and not archived yet', $('mastery-passes').textContent);

      mi.value = mt; fire(mi, 'input'); $('mastery-submit').click();
      st = getState();
      check(!document.querySelector('#modal-root .modal'), 'mastery: modal closes after third clean pass');
      check(st.quizzes.QZ1[0].status === 'archived' && st.quizzes.QZ1[0].id === 'QZ1- 1' && st.quizzes.QZ1[0].word === 'abash' && st.quizzes.QZ1[0].meaning === 'to make someone feel embarrassed or ashamed' && st.quizzes.QZ1[0].example.indexOf('The sudden applause') === 0, 'mastery: third pass archives and preserves id, word, meaning, example', JSON.stringify(st.quizzes.QZ1[0]));
      tc = document.querySelector('#vocab-list .vocab-row[data-id="QZ1- 1"]');
      check(hasClass(tc, 'archived') && tc.querySelectorAll('button[data-action="mastery"]').length === 0 && tc.querySelector('button[data-action="restore"]'), 'mastery: archived row shows Restore and no Mark as done');
      check(Array.prototype.some.call(document.querySelectorAll('#toast-root .toast'), function (t) { return t.textContent.indexOf('moved to Mastered Archive') >= 0; }), 'mastery: archive toast shown');
      $('toast-root').innerHTML = '';

      // Archive view + restore
      document.querySelector('#main-nav .tab[data-view="archive"]').click();
      rows = Array.prototype.map.call(document.querySelectorAll('#archive-list .archive-row'), function (r) { return r.getAttribute('data-id') + ':' + r.querySelector('.vocab-word').textContent; });
      check(rows.join(',') === 'QZ1- 1:abash', 'archive: archived word shown under its quiz', rows.join(','));
      check(document.querySelector('#archive-list .archive-group h3').textContent.indexOf('Quick Quiz 1') >= 0, 'archive: group heading shows quiz label');
      document.querySelector('#archive-list .archive-row[data-id="QZ1- 1"] button[data-action="restore"]').click();
      st = getState();
      check(st.quizzes.QZ1[0].status === 'active' && st.quizzes.QZ1[0].masteryPasses === 0 && st.quizzes.QZ1[0].id === 'QZ1- 1', 'archive: Restore returns word with original ID and 0/3 passes', JSON.stringify(st.quizzes.QZ1[0]));
      check($('archive-list').textContent.indexOf('No mastered words yet') >= 0 && document.querySelectorAll('#archive-list .archive-row').length === 0, 'archive: restored word leaves the archive list');
      $('toast-root').innerHTML = '';

      // ---------------- Progress: stats, calendar, native date, graphs, prediction ----------------
      document.querySelector('#main-nav .tab[data-view="progress"]').click();
      check($('stat-total-words').textContent === '18', 'progress: total words 18 (11 + 4 + 3)', $('stat-total-words').textContent);
      check($('stat-active-words').textContent === '18' && $('stat-mastered').textContent === '0', 'progress: active 18, mastered 0 after restore');
      check($('stat-total-typed').textContent === '21', 'progress: 21 words typed across 4 sessions', $('stat-total-typed').textContent);
      check($('stat-today-words').textContent === '21' && $('stat-streak').textContent === '1 day', 'progress: today 21 words, streak 1 day', $('stat-today-words').textContent + ' / ' + $('stat-streak').textContent);
      check($('stat-avg-accuracy').textContent !== '0%' && $('stat-avg-accuracy').textContent.indexOf('%') > 0, 'progress: average accuracy calculated', $('stat-avg-accuracy').textContent);
      tc = document.querySelector('#calendar-grid .cal-cell.today');
      check(!!tc && hasClass(tc, 'lvl-2') && tc.textContent.indexOf('21w') >= 0, 'progress: today calendar cell today + level + 21w', tc ? tc.className + ' | ' + tc.textContent : 'missing');
      check(document.querySelectorAll('#calendar-grid .cal-cell.lvl-2').length === 1, 'progress: calendar heat level reflects word count');
      var monthLabel = $('cal-month-label').textContent;
      $('btn-cal-prev').click();
      var prevLabel = $('cal-month-label').textContent;
      check(prevLabel !== monthLabel, 'progress: previous-month button changes calendar month', prevLabel);
      $('btn-cal-next').click();
      check($('cal-month-label').textContent === monthLabel, 'progress: next-month button returns to current month', $('cal-month-label').textContent);

      tc = document.querySelector('#calendar-grid .cal-cell.today');
      tc.click();
      check($('calendar-native-date').value === tc.getAttribute('data-date') && hasClass(document.querySelector('#calendar-grid .cal-cell.selected'), 'selected'), 'progress: clicking a day selects it and syncs native date input');
      check($('history-filter-info').textContent.indexOf('(4)') >= 0 && document.querySelectorAll('#history-body tr').length === 4, 'progress: clicking today filters history to 4 sessions', $('history-filter-info').textContent);
      check($('day-detail').textContent.indexOf('21 words typed') >= 0 && $('day-detail').textContent.indexOf('4 sessions') >= 0, 'progress: day detail shows 21 words typed in 4 sessions', $('day-detail').textContent);

      var nd = $('calendar-native-date');
      nd.value = '2020-01-15'; fire(nd, 'change');
      check($('cal-month-label').textContent === 'January 2020', 'progress: native date picker jumps to January 2020', $('cal-month-label').textContent);
      check(document.querySelector('#calendar-grid .cal-cell.selected').getAttribute('data-date') === '2020-01-15', 'progress: native date selection marks the right cell');
      check($('day-detail').textContent.indexOf('no practice recorded') >= 0 && $('history-body').textContent.indexOf('No sessions on 2020-01-15') >= 0, 'progress: empty day shows no-practice message and empty history', $('day-detail').textContent);
      $('btn-cal-today').click();
      check($('cal-month-label').textContent === monthLabel && $('calendar-native-date').value === tc.getAttribute('data-date') && $('history-filter-info').textContent.indexOf('(4)') >= 0, 'progress: Today button jumps back and filters to today', $('history-filter-info').textContent);
      $('btn-clear-date').click();
      check($('history-filter-info').textContent === 'All sessions (4)' && $('calendar-native-date').value === '' && document.querySelectorAll('#calendar-grid .cal-cell.selected').length === 0, 'progress: Show all history clears date filter', $('history-filter-info').textContent);
      check($('day-detail').textContent.indexOf('Showing all history') >= 0, 'progress: day detail resets to all history');

      // Graphs drawn on both canvases
      function nonWhite(id) {
        var c = $(id), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = 0;
        for (var k = 0; k < d.length; k += 4) { if (!(d[k] === 255 && d[k + 1] === 255 && d[k + 2] === 255)) { n++; } }
        return n;
      }
      check(nonWhite('graph-words') > 1000, 'progress: words-typed graph canvas has drawn content', nonWhite('graph-words'));
      check(nonWhite('graph-accuracy') > 1000, 'progress: accuracy graph canvas has drawn content', nonWhite('graph-accuracy'));
      var predText = $('prediction-card').textContent;
      check(predText.indexOf('Recent pace') >= 0 && predText.indexOf('words/day') >= 0 && predText.indexOf('Active words left18') >= 0 && predText.indexOf('Clean mastery passes left54') >= 0, 'progress: prediction card shows pace, 18 active words, 54 passes left', predText);
      check(predText.indexOf('Mastery ETA') >= 0 && /~[0-9]+ days/.test(predText) && predText.indexOf('202') >= 0, 'progress: prediction card shows mastery ETA and forecast', predText);
      $('toast-root').innerHTML = '';

      // ---------------- Live clock updates ----------------
      var clock1 = $('clock-time').textContent;
      var startWait = new Date().getTime();
      (function waitClock() {
        if ($('clock-time').textContent !== clock1 || new Date().getTime() - startWait > 2500) {
          check($('clock-time').textContent !== clock1, 'clock: displayed time ticks every second', clock1 + ' -> ' + $('clock-time').textContent);
          runImportTests(function () {
            runNewFeatureTests(function () {
              runSixFeatureTests(function () {
                check(errors.length === 0, 'browser: no uncaught runtime errors', errors.join('; '));
                report();
              });
            });
          });
          return;
        }
        setTimeout(waitClock, 100);
      }());
      return;
    } catch (e) {
      failures.push('EXCEPTION: ' + (e && e.message ? e.message : e));
      errors.push(String(e && e.stack ? e.stack : e));
    }
    report();
  }

  function runImportTests(done) {
    var origConfirm = window.confirm;
    try {
      var confirmCalls = [];
      var confirmAnswer = true;
      window.confirm = function (msg) { confirmCalls.push(String(msg)); return confirmAnswer; };
      var input = $('import-json-input');
      var msgEl = $('archive-msg');
      var originalBackup = JSON.stringify(window.VocaCore.exportBackupObject(getState()));

      function importText(text) {
        msgEl.textContent = '';
        msgEl.className = 'inline-msg';
        var dt = new DataTransfer();
        dt.items.add(new File([text], 'backup.json', { type: 'application/json' }));
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
      function waitUntil(cond, cb) {
        var start = new Date().getTime();
        (function poll() {
          if (cond()) { cb(true); return; }
          if (new Date().getTime() - start > 3000) { cb(false); return; }
          setTimeout(poll, 20);
        }());
      }
      function stateSnapshot() {
        var st = getState();
        return { total: $('stat-total-words').textContent, history: st.history.length, qz1: st.quizzes.QZ1.length, qz3: (st.quizzes.QZ3 || []).length, other: (st.quizzes.OTHER || []).length, missed: Object.keys(st.missed || {}).length };
      }

      // Open Archive view so the import message area is visible.
      document.querySelector('#main-nav .tab[data-view="archive"]').click();
      var before = stateSnapshot();

      // 1) Malformed JSON: rejected, nothing changed, no confirm.
      confirmCalls = [];
      importText('{ this is not valid json');
      waitUntil(function () { return msgEl.textContent.length > 0; }, function (ok) {
        check(ok && msgEl.className === 'inline-msg error' && msgEl.textContent.indexOf('not valid JSON') >= 0, 'import: malformed JSON rejected with error message', msgEl.textContent);
        check(confirmCalls.length === 0, 'import: malformed JSON does not ask to replace data');
        check(JSON.stringify(stateSnapshot()) === JSON.stringify(before), 'import: malformed JSON leaves state unchanged', JSON.stringify(stateSnapshot()));

        // 2) Newer backup version: rejected before confirm, nothing changed.
        confirmCalls = [];
        importText(JSON.stringify({ app: 'VocaTech I', format: 'vocatech-backup', version: 99, data: { quizzes: {} } }));
        waitUntil(function () { return msgEl.textContent.length > 0; }, function (ok2) {
          check(ok2 && msgEl.className === 'inline-msg error' && msgEl.textContent.indexOf('newer than this app supports') >= 0, 'import: newer backup version rejected', msgEl.textContent);
          check(confirmCalls.length === 0 && JSON.stringify(stateSnapshot()) === JSON.stringify(before), 'import: newer backup version leaves state unchanged');

          // 3) Valid backup + cancel: confirm shown, nothing changed.
          confirmCalls = [];
          confirmAnswer = false;
          importText(originalBackup);
          waitUntil(function () { return confirmCalls.length > 0 && msgEl.textContent.length > 0; }, function (ok3) {
            check(ok3 && confirmCalls.length === 1 && confirmCalls[0].indexOf('Valid VocaTech I backup: 18 words (0 archived), 4 history entries.') >= 0 && confirmCalls[0].indexOf('This will replace your current data') >= 0, 'import: valid v2 backup shows validation summary and replace confirm', confirmCalls[0]);
            check(ok3 && msgEl.textContent.indexOf('Import cancelled') >= 0 && JSON.stringify(stateSnapshot()) === JSON.stringify(before), 'import: cancelling confirm leaves state unchanged', msgEl.textContent);

            // 4) Legacy backup with unassigned + recycle-bin words, confirmed.
            confirmCalls = [];
            confirmAnswer = true;
            var legacy = JSON.stringify({
              words: [
                { word: 'importone', definition: 'first imported', sentence: 'Import one sentence.' },
                { word: 'importtwo', quiz: 'Quick Quiz 3', meaning: 'third quiz import', example: 'Third quiz sentence.' }
              ],
              recycleBin: [ { word: 'binword', meaning: 'recovered from bin' } ]
            });
            importText(legacy);
            waitUntil(function () { return confirmCalls.length > 0 && msgEl.textContent.indexOf('Imported backup') >= 0; }, function (ok4) {
              var st = getState();
              var qz1 = st.quizzes.QZ1 || [];
              var qz3 = st.quizzes.QZ3 || [];
              var other = st.quizzes.OTHER || [];
              check(ok4 && confirmCalls.length === 1 && confirmCalls[0].indexOf('Legacy VocabType backup recognized: 14 words (0 archived), 0 history entries.') >= 0, 'import: legacy backup summary shows 14 words and recovery note', confirmCalls[0]);
              check(ok4 && msgEl.className === 'inline-msg success' && msgEl.textContent.indexOf('Imported backup. Legacy VocabType backup recognized') >= 0 && $('stat-total-words').textContent === '14', 'import: confirmed legacy backup replaced data (14 words)', msgEl.textContent + ' | total=' + $('stat-total-words').textContent);
              check(qz1.length === 11 && qz1[0].id === 'QZ1- 1' && qz1[0].word === 'abash' && qz1[10].id === 'QZ1- 11' && qz1[10].word === 'absolve', 'import: legacy backup without QZ1 keeps Quick Quiz 1 intact', qz1.length + ':' + (qz1[0] && qz1[0].word));
              check(qz3.length === 1 && qz3[0].id === 'QZ3- 1' && qz3[0].word === 'importtwo' && qz3[0].meaning === 'third quiz import', 'import: legacy word assigned to Quick Quiz 3 gets QZ3- 1', JSON.stringify(qz3));
              check(other.length === 2 && other[0].id === 'OTHER- 1' && other[0].word === 'importone' && other[0].status === 'active' && other[1].id === 'OTHER- 2' && other[1].word === 'binword' && other[1].meaning === 'recovered from bin' && other[1].status === 'active', 'import: unassigned and recycle-bin words become active under Other words', JSON.stringify(other));
              check(st.history.length === 0 && Object.keys(st.missed || {}).length === 0, 'import: legacy backup starts with no history or missed words');
              check(Array.prototype.some.call(document.querySelectorAll('#toast-root .toast'), function (t) { return t.textContent.indexOf('Backup imported') >= 0; }), 'import: success toast shown after import');
              $('toast-root').innerHTML = '';

              // 5) Restore the original v2 backup: confirms replacement and brings everything back.
              confirmCalls = [];
              importText(originalBackup);
              waitUntil(function () { return confirmCalls.length > 0 && msgEl.textContent.indexOf('Imported backup') >= 0; }, function (ok5) {
                var st2 = getState();
                var qz3b = st2.quizzes.QZ3 || [];
                var otherB = st2.quizzes.OTHER || [];
                var qz2b = st2.quizzes.QZ2 || [];
                check(ok5 && confirmCalls.length === 1 && confirmCalls[0].indexOf('Valid VocaTech I backup: 18 words (0 archived), 4 history entries.') >= 0, 'import: v2 backup confirm reports 18 words and 4 history entries', confirmCalls[0]);
                check(ok5 && msgEl.className === 'inline-msg success' && $('stat-total-words').textContent === '18' && st2.history.length === 4 && qz3b.length === 3 && otherB.length === 0 && qz2b.length === 4 && Object.keys(st2.missed || {}).length === 0, 'import: confirmed v2 backup restores quizzes, history and archive state', 'total=' + $('stat-total-words').textContent + ' history=' + st2.history.length + ' qz3=' + qz3b.length + ' other=' + otherB.length);
                check(st2.quizzes.QZ1[0].id === 'QZ1- 1' && st2.quizzes.QZ1[0].status === 'active' && st2.quizzes.QZ1[0].masteryPasses === 0, 'import: v2 restore keeps QZ1- 1 original id and active status');
                window.confirm = origConfirm;
                done();
              });
            });
          });
        });
      });
    } catch (e) {
      failures.push('IMPORT EXCEPTION: ' + (e && e.message ? e.message : e));
      try { window.confirm = origConfirm; } catch (e2) {}
      done();
    }
  }

  function rgbLum(s) {
    var m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(s || ''));
    if (!m) { return -1; }
    return 0.2126 * parseInt(m[1], 10) + 0.7152 * parseInt(m[2], 10) + 0.0722 * parseInt(m[3], 10);
  }

  function runNewFeatureTests(done) {
    var origConfirm = window.confirm;
    var origMatchMedia = window.matchMedia;
    try {
      var st, rows, tc, i, p;
      var inp = $('practice-input');
      var sysDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      var sysResolved = sysDark ? 'dark' : 'light';
      st = getState();
      check($('stat-total-words').textContent === '18' && st.history.length === 4, 'new features: baseline restored 18 words and 4 history entries', $('stat-total-words').textContent + ' / ' + st.history.length);
      var restoredBackup = JSON.stringify(window.VocaCore.exportBackupObject(st));

      // ---------------- Unified Settings screen ----------------
      document.querySelector('#main-nav .tab[data-view="settings"]').click();
      check(!hasClass($('view-settings'), 'hidden') && hasClass($('view-practice'), 'hidden') && hasClass($('view-vocabulary'), 'hidden') && hasClass($('view-archive'), 'hidden') && hasClass($('view-progress'), 'hidden'), 'settings: Settings tab opens the unified Settings screen only');
      check(hasClass(document.querySelector('#main-nav .tab[data-view="settings"]'), 'active'), 'settings: Settings tab is marked active');
      check(document.querySelectorAll('#view-settings .settings-section').length === 3, 'settings: controls grouped into three labeled sections', String(document.querySelectorAll('#view-settings .settings-section').length));
      check($('settings-appearance').querySelector('h3').textContent === 'Appearance' && $('settings-practice').querySelector('h3').textContent === 'Practice Preferences' && $('settings-data').querySelector('h3').textContent === 'Data Management', 'settings: section headings are Appearance, Practice Preferences, Data Management');
      check(!!$('settings-appearance').querySelector('#theme-light') && !!$('settings-appearance').querySelector('#theme-dark') && !!$('settings-appearance').querySelector('#theme-sepia') && !!$('settings-appearance').querySelector('#theme-system'), 'settings: Appearance contains Light, Dark, Sepia, and System Default theme options');
      check(!!$('settings-practice').querySelector('#settings-quiz-select') && !!$('settings-practice').querySelector('#settings-mode-select') && !!$('settings-practice').querySelector('#practice-mode-select') === false, 'settings: Practice Preferences contains existing default quiz and mode customization options');
      check(!!$('settings-data').querySelector('#settings-export-json') && !!$('settings-data').querySelector('#settings-import-json') && !!$('settings-data').querySelector('#btn-clear-stats'), 'settings: Data Management contains Export, Import, and Clear All Stats');
      var themeLabels = Array.prototype.map.call(document.querySelectorAll('#settings-appearance .theme-option-title'), function (el) { return el.textContent; });
      check(themeLabels.join('|') === 'Light|Dark|Sepia|System Default', 'settings: theme options are labeled Light, Dark, Sepia, System Default', themeLabels.join('|'));

      // ---------------- Theme preference ----------------
      check($('theme-system').checked && document.documentElement.getAttribute('data-theme-preference') === 'system' && document.documentElement.getAttribute('data-theme') === sysResolved, 'theme: default System Default preference is selected and resolved from device setting', document.documentElement.getAttribute('data-theme'));
      check($('theme-status').textContent.indexOf('System Default') >= 0, 'theme: status describes System Default', $('theme-status').textContent);

      $('theme-light').click();
      check(getState().settings.theme === 'light' && document.documentElement.getAttribute('data-theme-preference') === 'light' && document.documentElement.getAttribute('data-theme') === 'light', 'theme: Light applies immediately and is saved', getState().settings.theme + ' / ' + document.documentElement.getAttribute('data-theme'));
      check($('theme-light').checked && hasClass(document.querySelector('.theme-option[data-theme-option="light"]'), 'selected'), 'theme: Light option shows selected');
      check($('theme-status').textContent.indexOf('Light') >= 0, 'theme: status describes active Light theme', $('theme-status').textContent);
      var lightBg = getComputedStyle(document.body).backgroundColor;
      var lightText = getComputedStyle(document.body).color;
      var lightCardBg = getComputedStyle($('settings-appearance')).backgroundColor;
      check(rgbLum(lightBg) > 200 && rgbLum(lightCardBg) > 200 && rgbLum(lightText) < 80, 'theme: Light uses bright surfaces and dark text', lightBg + ' | ' + lightCardBg + ' | ' + lightText);
      var lightGraphPx = $('graph-words').getContext('2d').getImageData(0, 0, 1, 1).data;
      check(lightGraphPx[0] > 220 && lightGraphPx[1] > 220 && lightGraphPx[2] > 220, 'theme: Light graph palette uses bright background', lightGraphPx[0] + ',' + lightGraphPx[1] + ',' + lightGraphPx[2]);

      $('theme-dark').click();
      check(getState().settings.theme === 'dark' && document.documentElement.getAttribute('data-theme-preference') === 'dark' && document.documentElement.getAttribute('data-theme') === 'dark', 'theme: Dark applies immediately and is saved', getState().settings.theme + ' / ' + document.documentElement.getAttribute('data-theme'));
      check($('theme-dark').checked && hasClass(document.querySelector('.theme-option[data-theme-option="dark"]'), 'selected') && !$('theme-light').checked, 'theme: Dark option shows selected');
      check($('theme-status').textContent.indexOf('Dark') >= 0, 'theme: status describes active Dark theme', $('theme-status').textContent);
      var darkBg = getComputedStyle(document.body).backgroundColor;
      var darkText = getComputedStyle(document.body).color;
      var darkCardBg = getComputedStyle($('settings-appearance')).backgroundColor;
      var darkHeaderBg = getComputedStyle(document.querySelector('.app-header')).backgroundColor;
      check(darkBg !== lightBg && rgbLum(darkBg) < 60, 'theme: Dark repaints page background dark', lightBg + ' -> ' + darkBg);
      check(rgbLum(darkCardBg) < 80 && rgbLum(darkHeaderBg) < 80, 'theme: Dark repaints cards and header dark', darkCardBg + ' | ' + darkHeaderBg);
      check(rgbLum(darkText) > 170 && darkText !== lightText, 'theme: Dark switches body text to light color', lightText + ' -> ' + darkText);
      var darkGraphPx = $('graph-words').getContext('2d').getImageData(0, 0, 1, 1).data;
      check(darkGraphPx[0] < 60 && darkGraphPx[1] < 60 && darkGraphPx[2] < 80, 'theme: Dark redraws graphs with dark palette', darkGraphPx[0] + ',' + darkGraphPx[1] + ',' + darkGraphPx[2]);

      document.querySelector('#main-nav .tab[data-view="vocabulary"]').click();
      $('vocab-quiz-select').value = 'QZ2'; fire($('vocab-quiz-select'), 'change');
      tc = document.querySelector('#vocab-list .vocab-row');
      check(!!tc && rgbLum(getComputedStyle(tc).backgroundColor) < 80, 'theme: Dark applies across other screens (Vocabulary rows dark)', tc ? getComputedStyle(tc).backgroundColor : 'missing');
      document.querySelector('#main-nav .tab[data-view="settings"]').click();
      check($('theme-dark').checked && document.documentElement.getAttribute('data-theme') === 'dark' && hasClass(document.querySelector('.theme-option[data-theme-option="dark"]'), 'selected'), 'theme: Settings still shows Dark selected after navigating away and back');

      $('theme-sepia').click();
      check(getState().settings.theme === 'sepia' && document.documentElement.getAttribute('data-theme-preference') === 'sepia' && document.documentElement.getAttribute('data-theme') === 'sepia', 'theme: Sepia applies immediately and is saved', getState().settings.theme + ' / ' + document.documentElement.getAttribute('data-theme'));
      check($('theme-sepia').checked && hasClass(document.querySelector('.theme-option[data-theme-option="sepia"]'), 'selected') && !$('theme-dark').checked && !$('theme-light').checked, 'theme: Sepia option shows selected');
      check($('theme-status').textContent.indexOf('Sepia') >= 0, 'theme: status describes active Sepia theme', $('theme-status').textContent);
      var sepiaBg = getComputedStyle(document.body).backgroundColor;
      var sepiaText = getComputedStyle(document.body).color;
      var sepiaCardBg = getComputedStyle($('settings-appearance')).backgroundColor;
      var sepiaHeaderBg = getComputedStyle(document.querySelector('.app-header')).backgroundColor;
      check(sepiaBg !== lightBg && sepiaBg !== darkBg && rgbLum(sepiaBg) > 150 && rgbLum(sepiaBg) < 240, 'theme: Sepia repaints page background with warm paper tones', sepiaBg);
      check(rgbLum(sepiaCardBg) > 200 && rgbLum(sepiaHeaderBg) > 200 && rgbLum(sepiaText) < 100 && sepiaText !== lightText, 'theme: Sepia uses warm light surfaces and dark text', sepiaBg + ' | ' + sepiaCardBg + ' | ' + sepiaText);
      var sepiaGraphPx = $('graph-words').getContext('2d').getImageData(0, 0, 1, 1).data;
      check(sepiaGraphPx[0] >= 250 && sepiaGraphPx[1] >= 248 && sepiaGraphPx[2] >= 240 && sepiaGraphPx[2] < sepiaGraphPx[1], 'theme: Sepia redraws graphs with warm paper palette', sepiaGraphPx[0] + ',' + sepiaGraphPx[1] + ',' + sepiaGraphPx[2]);

      document.querySelector('#main-nav .tab[data-view="vocabulary"]').click();
      tc = document.querySelector('#vocab-list .vocab-row');
      check(!!tc && rgbLum(getComputedStyle(tc).backgroundColor) > 200, 'theme: Sepia applies across other screens (Vocabulary rows warm light)', tc ? getComputedStyle(tc).backgroundColor : 'missing');
      document.querySelector('#main-nav .tab[data-view="settings"]').click();
      check($('theme-sepia').checked && document.documentElement.getAttribute('data-theme') === 'sepia' && hasClass(document.querySelector('.theme-option[data-theme-option="sepia"]'), 'selected'), 'theme: Settings still shows Sepia selected after navigating away and back');

      // System Default follows the device preference (emulate dark, then restore real setting).
      var mediaStubbed = false;
      try {
        window.matchMedia = function (query) {
          return {
            matches: String(query).indexOf('prefers-color-scheme: dark') >= 0,
            media: String(query),
            addEventListener: function () {},
            removeEventListener: function () {},
            addListener: function () {},
            removeListener: function () {}
          };
        };
        mediaStubbed = window.matchMedia('(prefers-color-scheme: dark)').matches === true;
      } catch (e) { mediaStubbed = false; }
      $('theme-light').click();
      $('theme-system').click();
      check(getState().settings.theme === 'system' && document.documentElement.getAttribute('data-theme-preference') === 'system' && $('theme-system').checked, 'theme: System Default selection saved and selected');
      check(mediaStubbed && document.documentElement.getAttribute('data-theme') === 'dark', 'theme: System Default resolves to dark when device prefers dark', 'stubbed=' + mediaStubbed + ' resolved=' + document.documentElement.getAttribute('data-theme'));
      try { window.matchMedia = origMatchMedia; } catch (e2) {}
      $('theme-light').click();
      $('theme-system').click();
      check(getState().settings.theme === 'system' && document.documentElement.getAttribute('data-theme') === sysResolved, 'theme: System Default follows the restored device setting', document.documentElement.getAttribute('data-theme'));
      $('toast-root').innerHTML = '';

      // ---------------- Practice Preferences in Settings ----------------
      $('settings-quiz-select').value = 'QZ2'; fire($('settings-quiz-select'), 'change');
      check(getState().settings.currentQuiz === 'QZ2' && $('practice-quiz-select').value === 'QZ2' && $('vocab-quiz-select').value === 'QZ2', 'settings: Default quiz change is saved and syncs Practice/Vocabulary selects', getState().settings.currentQuiz);
      check($('settings-practice-msg').textContent.indexOf('Quick Quiz 2') >= 0 && hasClass($('settings-practice-msg'), 'success'), 'settings: default quiz change confirmed in Practice Preferences', $('settings-practice-msg').textContent);
      $('settings-mode-select').value = 'words-only'; fire($('settings-mode-select'), 'change');
      check(getState().settings.mode === 'words-only' && $('practice-mode-select').value === 'words-only', 'settings: Default practice mode change is saved and syncs Practice select', getState().settings.mode);
      check($('settings-practice-msg').textContent.indexOf('Words only') >= 0, 'settings: default mode change confirmed in Practice Preferences', $('settings-practice-msg').textContent);

      document.querySelector('#main-nav .tab[data-view="practice"]').click();
      check($('practice-quiz-select').value === 'QZ2' && $('practice-mode-select').value === 'words-only', 'settings: Practice opens with saved default quiz and mode');
      check($('prompt-text').textContent.indexOf('Quick Quiz 2') >= 0 && $('prompt-text').textContent.indexOf('Words only') >= 0, 'settings: Practice idle message reflects saved defaults', $('prompt-text').textContent);

      // Existing Practice selectors stay in sync with Settings controls.
      $('practice-quiz-select').value = 'QZ3'; fire($('practice-quiz-select'), 'change');
      $('practice-mode-select').value = 'recall'; fire($('practice-mode-select'), 'change');
      document.querySelector('#main-nav .tab[data-view="settings"]').click();
      check($('settings-quiz-select').value === 'QZ3' && $('settings-mode-select').value === 'recall', 'settings: existing Practice selectors sync back into Settings controls');
      $('settings-quiz-select').value = 'QZ2'; fire($('settings-quiz-select'), 'change');
      $('settings-mode-select').value = 'words-only'; fire($('settings-mode-select'), 'change');

      // Use the saved defaults to run a real practice session (creates history + missed words for later tests).
      document.querySelector('#main-nav .tab[data-view="practice"]').click();
      $('btn-practice-start').click();
      check($('practice-queue-info').textContent.indexOf('4 words') >= 0 && $('practice-item-info').textContent.indexOf('QZ2- 1') === 0 && $('practice-mode-select').value === 'words-only', 'settings: saved defaults start a QZ2 Words Only practice session', $('practice-queue-info').textContent + ' | ' + $('practice-item-info').textContent);
      inp.value = 'x'; fire(inp, 'input');
      inp.value = ''; fire(inp, 'input');
      inp.value = 'brisk'; fire(inp, 'input');
      inp.value = 'c'; fire(inp, 'input');
      inp.value = 'cx'; fire(inp, 'input');
      inp.value = 'candid'; fire(inp, 'input');
      inp.value = 'l'; fire(inp, 'input');
      inp.value = 'lz'; fire(inp, 'input');
      inp.value = 'lucid'; fire(inp, 'input');
      inp.value = 'ephemeral'; fire(inp, 'input');
      st = getState();
      check(st.history.length === 5 && st.history[4].quizId === 'QZ2' && st.history[4].mode === 'words-only' && st.history[4].wordsTyped === 4, 'settings: practice session from saved defaults saved to history', JSON.stringify(st.history[4]));
      check(st.missed['QZ2- 1'] && st.missed['QZ2- 1'].count === 1 && st.missed['QZ2- 2'] && st.missed['QZ2- 2'].count === 1 && st.missed['QZ2- 3'] && st.missed['QZ2- 3'].count === 1 && !st.missed['QZ2- 4'], 'new features setup: missed records created for brisk, candid, lucid', JSON.stringify(st.missed));
      $('toast-root').innerHTML = '';

      // ---------------- Permanently delete a word ----------------
      document.querySelector('#main-nav .tab[data-view="vocabulary"]').click();
      $('vocab-quiz-select').value = 'QZ2'; fire($('vocab-quiz-select'), 'change');
      rows = Array.prototype.map.call(document.querySelectorAll('#vocab-list .vocab-row'), function (r) { return r.getAttribute('data-id'); });
      check(rows.join(',') === 'QZ2- 1,QZ2- 2,QZ2- 3,QZ2- 4', 'delete: QZ2 setup has four saved words', rows.join(','));
      check(document.querySelectorAll('#vocab-list .vocab-row details.word-menu button[data-action="delete-permanent"]').length === 4, 'delete: every saved word menu includes a Delete Permanently option');
      var menuItemLabels = Array.prototype.map.call(document.querySelectorAll('#vocab-list .vocab-row .word-menu-item'), function (b) { return b.textContent; });
      check(menuItemLabels.join('|') === 'Delete Permanently|Delete Permanently|Delete Permanently|Delete Permanently', 'delete: saved word menu option label is Delete Permanently', menuItemLabels.join('|'));

      var briskRow = document.querySelector('#vocab-list .vocab-row[data-id="QZ2- 1"]');
      var briskMenu = briskRow.querySelector('details.word-menu');
      briskMenu.querySelector('summary').click();
      check(briskMenu.hasAttribute('open'), 'delete: word More menu opens');
      briskRow.querySelector('button[data-action="delete-permanent"]').click();
      check(!!document.querySelector('#modal-root .modal'), 'delete: Delete Permanently opens a confirmation dialog');
      check($('delete-target-word').textContent === 'brisk' && $('delete-warning').textContent.indexOf('brisk') >= 0 && $('delete-warning').textContent.indexOf('QZ2- 1') >= 0, 'delete: confirmation dialog shows the word and ID', $('delete-target-word').textContent + ' | ' + $('delete-warning').textContent);
      check($('delete-warning').textContent.indexOf('cannot be undone') >= 0 && $('delete-warning').textContent.indexOf('permanently') >= 0, 'delete: confirmation explains deletion cannot be undone', $('delete-warning').textContent);
      $('delete-cancel').click();
      check(!document.querySelector('#modal-root .modal') && document.querySelectorAll('#vocab-list .vocab-row').length === 4, 'delete: Cancel closes dialog and keeps the word');
      st = getState();
      check(st.quizzes.QZ2.length === 4 && st.quizzes.QZ2[0].word === 'brisk' && !!st.missed['QZ2- 1'], 'delete: Cancel leaves word and associated data unchanged in storage');

      briskRow = document.querySelector('#vocab-list .vocab-row[data-id="QZ2- 1"]');
      briskRow.querySelector('details.word-menu summary').click();
      briskRow.querySelector('button[data-action="delete-permanent"]').click();
      $('delete-confirm').click();
      st = getState();
      check(!document.querySelector('#modal-root .modal'), 'delete: confirming closes the dialog');
      check(!document.querySelector('#vocab-list .vocab-row[data-id="QZ2- 1"]') && document.querySelectorAll('#vocab-list .vocab-row').length === 3, 'delete: confirmed word row disappears immediately');
      check($('quick-next-id').textContent === 'QZ2- 5', 'Quick Add follows the highest ID even with a gap');
      rows = Array.prototype.map.call(document.querySelectorAll('#vocab-list .vocab-row'), function (r) { return r.getAttribute('data-id') + ':' + r.querySelector('.vocab-word').textContent; });
      check(rows.join(',') === 'QZ2- 2:candid,QZ2- 3:lucid,QZ2- 4:ephemeral', 'delete: remaining words keep original IDs (no renumbering)', rows.join(','));
      check(st.quizzes.QZ2.length === 3 && st.quizzes.QZ2[0].id === 'QZ2- 2' && st.quizzes.QZ2[1].id === 'QZ2- 3' && st.quizzes.QZ2[2].id === 'QZ2- 4', 'delete: deleted word removed from saved quiz array without renumbering');
      check(st.missed['QZ2- 1'] === undefined && !!st.missed['QZ2- 2'] && !!st.missed['QZ2- 3'], 'delete: deleted word missed record removed and other missed records kept', JSON.stringify(st.missed));
      check(JSON.stringify(st).indexOf('brisk') < 0 && localStorage.getItem('vocatech_data_v2').indexOf('brisk') < 0, 'delete: word and associated data removed from localStorage (will not reappear after restart)');
      check(st.history.length === 5, 'delete: practice history kept');
      check(Array.prototype.some.call(document.querySelectorAll('#toast-root .toast'), function (t) { return t.textContent.indexOf('Permanently deleted QZ2- 1') >= 0; }), 'delete: toast confirms permanent deletion');
      $('toast-root').innerHTML = '';
      briskMenu = null;

      // Archive candid (no example sentence: mastery target is just the word), then delete it from the archive row's menu.
      document.querySelector('#vocab-list .vocab-row[data-id="QZ2- 2"] button[data-action="mastery"]').click();
      var mi2 = $('mastery-input');
      for (p = 0; p < 3; p++) {
        mi2.value = 'candid'; fire(mi2, 'input');
        $('mastery-submit').click();
      }
      st = getState();
      check(st.quizzes.QZ2[0].id === 'QZ2- 2' && st.quizzes.QZ2[0].status === 'archived' && st.quizzes.QZ2[0].masteryPasses === 3, 'delete archive setup: QZ2- 2 candid archived after 3 clean passes', JSON.stringify(st.quizzes.QZ2[0]));
      document.querySelector('#main-nav .tab[data-view="archive"]').click();
      var archRow = document.querySelector('#archive-list .archive-row[data-id="QZ2- 2"]');
      check(!!archRow && archRow.querySelector('.word-menu button[data-action="delete-permanent"]'), 'delete: archived word row menu also has Delete Permanently');
      archRow.querySelector('details.word-menu summary').click();
      archRow.querySelector('button[data-action="delete-permanent"]').click();
      check($('delete-target-word').textContent === 'candid' && $('delete-warning').textContent.indexOf('cannot be undone') >= 0, 'delete: archive delete dialog names candid and warns it cannot be undone');
      $('delete-confirm').click();
      st = getState();
      check(document.querySelectorAll('#archive-list .archive-row').length === 0 && $('archive-list').textContent.indexOf('No mastered words yet') >= 0, 'delete: archived word removed from Mastered Archive view');
      check(st.quizzes.QZ2.length === 2 && st.quizzes.QZ2[0].id === 'QZ2- 3' && st.quizzes.QZ2[0].word === 'lucid' && st.quizzes.QZ2[1].id === 'QZ2- 4' && st.quizzes.QZ2[1].word === 'ephemeral', 'delete: archived word removed and remaining IDs QZ2- 3/QZ2- 4 unchanged', JSON.stringify(st.quizzes.QZ2));
      check(st.missed['QZ2- 2'] === undefined && !!st.missed['QZ2- 3'], 'delete: archived word missed record removed, lucid missed record kept', JSON.stringify(st.missed));
      check(JSON.stringify(st).indexOf('candid') < 0, 'delete: archived word absent from saved storage');

      // Give lucid one clean mastery pass so Clear All Stats can prove mastery progress is kept.
      document.querySelector('#main-nav .tab[data-view="vocabulary"]').click();
      $('vocab-quiz-select').value = 'QZ2'; fire($('vocab-quiz-select'), 'change');
      document.querySelector('#vocab-list .vocab-row[data-id="QZ2- 3"] button[data-action="mastery"]').click();
      var lucidTarget = '';
      st = getState();
      for (i = 0; i < st.quizzes.QZ2.length; i++) {
        if (st.quizzes.QZ2[i].id === 'QZ2- 3') { lucidTarget = window.VocaCore.getMasteryTarget(st.quizzes.QZ2[i]); }
      }
      $('mastery-input').value = lucidTarget; fire($('mastery-input'), 'input');
      $('mastery-submit').click();
      check($('mastery-passes').textContent === '1/3 clean passes', 'clear stats setup: lucid earns 1/3 mastery pass', $('mastery-passes').textContent);
      $('mastery-close').click();
      $('toast-root').innerHTML = '';

      // ---------------- Clear All Stats ----------------
      document.querySelector('#main-nav .tab[data-view="settings"]').click();
      $('theme-dark').click();
      check(getState().settings.theme === 'dark', 'clear stats setup: dark theme active and saved');
      $('toast-root').innerHTML = '';
      $('btn-clear-stats').click();
      check(!!document.querySelector('#modal-root .modal'), 'clear stats: confirmation dialog opens from Settings > Data Management');
      var clearText = $('clear-stats-summary').textContent;
      check(clearText.indexOf('Practice history') >= 0 && clearText.indexOf('all 5 saved sessions') >= 0, 'clear stats: dialog states practice history and 5 sessions will be reset', clearText);
      check(clearText.indexOf('accuracy') >= 0 && clearText.indexOf('WPM') >= 0 && clearText.indexOf('words typed') >= 0 && clearText.indexOf('streak') >= 0, 'clear stats: dialog lists accuracy, WPM, words typed, and streak totals');
      check(clearText.indexOf('Activity calendar') >= 0 && clearText.indexOf('graphs') >= 0 && clearText.indexOf('pace predictions') >= 0, 'clear stats: dialog lists calendar, graphs, and pace predictions');
      check(clearText.indexOf('Missed-word counts') >= 0 && clearText.indexOf('1 missed-word record') >= 0, 'clear stats: dialog states missed-word counts that will be reset');
      check(clearText.indexOf('Saved words') >= 0 && clearText.indexOf('mastery progress') >= 0 && clearText.indexOf('Mastered Archive entries') >= 0 && clearText.indexOf('preferences') >= 0 && clearText.indexOf('will NOT be changed') >= 0, 'clear stats: dialog clearly states saved words, mastery, archive, and preferences are kept');
      $('clear-cancel').click();
      st = getState();
      check(!document.querySelector('#modal-root .modal') && st.history.length === 5 && Object.keys(st.missed).length === 1, 'clear stats: Cancel closes dialog and resets nothing');
      $('btn-clear-stats').click();
      $('clear-confirm').click();
      st = getState();
      check(!document.querySelector('#modal-root .modal'), 'clear stats: confirming closes dialog');
      check(st.history.length === 0 && Object.keys(st.missed).length === 0, 'clear stats: practice history and missed-word counts cleared in localStorage', 'history=' + st.history.length + ' missed=' + Object.keys(st.missed).length);
      check(st.quizzes.QZ1.length === 11 && st.quizzes.QZ2.length === 2 && st.quizzes.QZ3.length === 3, 'clear stats: saved words kept (11 + 2 + 3 = 16)', st.quizzes.QZ1.length + ' + ' + st.quizzes.QZ2.length + ' + ' + st.quizzes.QZ3.length);
      check(st.quizzes.QZ2[0].id === 'QZ2- 3' && st.quizzes.QZ2[0].word === 'lucid' && st.quizzes.QZ2[0].masteryPasses === 1 && st.quizzes.QZ2[0].status === 'active', 'clear stats: mastery progress kept (lucid 1/3 active)', JSON.stringify(st.quizzes.QZ2[0]));
      check(st.quizzes.QZ1[0].id === 'QZ1- 1' && st.quizzes.QZ1[0].word === 'abash' && st.quizzes.QZ1[0].example.indexOf('The sudden applause') === 0, 'clear stats: word meanings/examples kept (QZ1- 1 abash)');
      check(st.settings.theme === 'dark' && st.settings.currentQuiz === 'QZ2' && st.settings.mode === 'words-only', 'clear stats: preferences kept (dark theme, default QZ2, words-only)', JSON.stringify(st.settings));
      check(document.documentElement.getAttribute('data-theme') === 'dark' && $('theme-dark').checked, 'clear stats: active dark theme stays applied');
      check($('settings-msg').className === 'inline-msg success' && $('settings-msg').textContent.indexOf('Cleared all tracked statistics') >= 0, 'clear stats: success message shown in Settings Data Management', $('settings-msg').textContent);
      check(Array.prototype.some.call(document.querySelectorAll('#toast-root .toast'), function (t) { return t.textContent.indexOf('All tracked statistics cleared') >= 0; }), 'clear stats: toast confirms statistics cleared');
      $('toast-root').innerHTML = '';

      document.querySelector('#main-nav .tab[data-view="progress"]').click();
      check($('stat-total-words').textContent === '16' && $('stat-active-words').textContent === '16' && $('stat-mastered').textContent === '0', 'clear stats: Progress word counts stay accurate (16 total/active, 0 mastered)', $('stat-total-words').textContent + '/' + $('stat-active-words').textContent + '/' + $('stat-mastered').textContent);
      check($('stat-total-typed').textContent === '0' && $('stat-today-words').textContent === '0' && $('stat-streak').textContent === '0 days' && $('stat-avg-accuracy').textContent === '0%' && $('stat-avg-wpm').textContent === '0', 'clear stats: Progress stat cards reset to zero', [$('stat-total-typed').textContent, $('stat-today-words').textContent, $('stat-streak').textContent, $('stat-avg-accuracy').textContent, $('stat-avg-wpm').textContent].join(' | '));
      check(document.querySelectorAll('#calendar-grid .cal-cell[class*="lvl-"]').length === 0, 'clear stats: activity calendar has no heat levels');
      check($('history-body').textContent.indexOf('No practice history yet') >= 0 && $('history-filter-info').textContent === 'All sessions (0)', 'clear stats: session history table empty', $('history-filter-info').textContent);
      check($('prediction-card').textContent.indexOf('Not enough recent activity') >= 0, 'clear stats: pace prediction shows no-history note', $('prediction-card').textContent);
      check(getState().history.length === 0 && Object.keys(getState().missed).length === 0, 'clear stats: cleared statistics persisted after navigation');

      // ---------------- Settings import backup (message target + theme apply) ----------------
      document.querySelector('#main-nav .tab[data-view="settings"]').click();
      var confirmCalls = [];
      window.confirm = function (msg) { confirmCalls.push(String(msg)); return true; };
      var sInput = $('settings-import-json-input');
      $('settings-msg').textContent = '';
      $('settings-msg').className = 'inline-msg';
      var dt = new DataTransfer();
      dt.items.add(new File([restoredBackup], 'backup.json', { type: 'application/json' }));
      sInput.files = dt.files;
      sInput.dispatchEvent(new Event('change', { bubbles: true }));
      var startWait = new Date().getTime();
      (function waitSettingsImport() {
        if ((confirmCalls.length > 0 && $('settings-msg').textContent.indexOf('Imported backup') >= 0) || new Date().getTime() - startWait > 3000) {
          try { window.confirm = origConfirm; } catch (e3) {}
          var okImp = confirmCalls.length === 1 && $('settings-msg').textContent.indexOf('Imported backup') >= 0;
          st = getState();
          check(okImp && confirmCalls[0].indexOf('Valid VocaTech I backup: 18 words (0 archived), 4 history entries.') >= 0 && confirmCalls[0].indexOf('This will replace your current data') >= 0, 'settings import: valid backup asks replace confirmation with validation summary', confirmCalls.join(' | '));
          check(okImp && $('settings-msg').className === 'inline-msg success' && $('settings-msg').textContent.indexOf('Imported backup. Valid VocaTech I backup') >= 0, 'settings import: success message shown in Settings Data Management', $('settings-msg').textContent);
          check(okImp && $('stat-total-words').textContent === '18' && st.history.length === 4 && st.quizzes.QZ2.length === 4 && st.missed['QZ2- 1'] === undefined, 'settings import: backup replaces state and restores words/history', 'total=' + $('stat-total-words').textContent + ' history=' + st.history.length + ' qz2=' + st.quizzes.QZ2.length);
          check(st.settings.theme === 'system' && document.documentElement.getAttribute('data-theme') === sysResolved && $('theme-system').checked && hasClass(document.querySelector('.theme-option[data-theme-option="system"]'), 'selected'), 'settings import: imported theme preference applied immediately (System Default)', st.settings.theme + ' -> ' + document.documentElement.getAttribute('data-theme'));
          check(okImp && $('settings-quiz-select').value === st.settings.currentQuiz && $('settings-mode-select').value === st.settings.mode && $('practice-mode-select').value === st.settings.mode && $('vocab-quiz-select').value === st.settings.currentQuiz && st.settings.currentQuiz === 'QZ1' && st.settings.mode === 'recall', 'settings import: imported preferences synced into Settings and Practice/Vocabulary controls', [$('settings-quiz-select').value, $('settings-mode-select').value, $('practice-mode-select').value, $('vocab-quiz-select').value, JSON.stringify(st.settings)].join(','));
          check(Array.prototype.some.call(document.querySelectorAll('#toast-root .toast'), function (t) { return t.textContent.indexOf('Backup imported') >= 0; }), 'settings import: success toast shown');
          $('toast-root').innerHTML = '';
          done();
          return;
        }
        setTimeout(waitSettingsImport, 20);
      }());
      return;
    } catch (e) {
      failures.push('NEW FEATURE EXCEPTION: ' + (e && e.message ? e.message : e));
      errors.push(String(e && e.stack ? e.stack : e));
      try { window.confirm = origConfirm; } catch (e2) {}
      try { window.matchMedia = origMatchMedia; } catch (e2) {}
      done();
    }
  }

  function runSixFeatureTests(done) {
    var origConfirm = window.confirm;
    var finished = false;
    var inp = $('practice-input');
    var st, i, p;

    function finish() {
      if (finished) { return; }
      finished = true;
      try { window.confirm = origConfirm; } catch (e) {}
      done();
    }
    function fail(e, prefix) {
      failures.push((prefix || 'SIX FEATURE EXCEPTION') + ': ' + (e && e.message ? e.message : e));
      errors.push(String(e && e.stack ? e.stack : e));
      finish();
    }
    function tab(view) {
      document.querySelector('#main-nav .tab[data-view="' + view + '"]').click();
    }
    function setVal(el, v) { el.value = v; fire(el, 'input'); }
    function setCheck(id, checked) {
      var el = $(id);
      el.checked = !!checked;
      fire(el, 'change');
    }
    function findWord(quizId, wordId) {
      var s = getState(), q = s.quizzes[quizId] || [], k;
      for (k = 0; k < q.length; k++) { if (q[k].id === wordId) { return q[k]; } }
      return null;
    }
    function resultIds(prefix) {
      return Array.prototype.map.call(document.querySelectorAll('#' + prefix + '-search-results .search-result'), function (r) {
        return r.getAttribute('data-id');
      }).join(',');
    }
    function clearStatsNow() {
      tab('settings');
      $('toast-root').innerHTML = '';
      $('btn-clear-stats').click();
      $('clear-confirm').click();
    }
    function startMode(quiz, mode) {
      tab('practice');
      $('practice-quiz-select').value = quiz; fire($('practice-quiz-select'), 'change');
      $('practice-mode-select').value = mode; fire($('practice-mode-select'), 'change');
      $('btn-practice-start').click();
    }
    function archiveThroughModal(quizId, wordId, target) {
      tab('vocabulary');
      $('vocab-quiz-select').value = quizId; fire($('vocab-quiz-select'), 'change');
      document.querySelector('#vocab-list .vocab-row[data-id="' + wordId + '"] button[data-action="mastery"]').click();
      var k;
      for (k = 0; k < 3; k++) {
        var mi = $('mastery-input');
        mi.value = target; fire(mi, 'input');
        $('mastery-submit').click();
      }
    }
    function checkPartsAndPractice() {
      function labels(id) {
        return Array.prototype.map.call($(id).querySelectorAll('.part-label'), function (el) { return el.textContent; }).join(',');
      }
      function choose(id, part) { $(id).querySelector('input[value="' + part + '"]').click(); }
      function quiz(id) { $('vocab-quiz-select').value = id; fire($('vocab-quiz-select'), 'change'); }
      var options = 'Noun,Pronoun,Adjective,Verb,Adverb,Preposition,Conjunction,Interjection';
      var boxes, saved, before, parts = 'Noun,Adjective,Verb';
      tab('vocabulary');
      quiz('QZ4');
      boxes = $('quick-parts').querySelectorAll('input[type="checkbox"]');
      check(Array.prototype.map.call(boxes, function (el) { return el.value; }).join(',') === options &&
        !$('quick-parts').querySelector('input:checked'), 'parts: exactly eight unchecked options in Quick Add');
      $('quick-word').value = 'light';
      choose('quick-parts', 'Verb');
      choose('quick-parts', 'Noun');
      choose('quick-parts', 'Adjective');
      $('btn-add-practise').click();
      check(findWord('QZ4', 'QZ4- 1').partsOfSpeech.join(',') === parts && $('prompt-text').textContent === 'light',
        'parts: Add & practise saves all selections and keeps the typing target unchanged');
      setVal(inp, 'li');
      tab('vocabulary');
      before = JSON.stringify(getState().pausedSession);
      check($('quick-next-id').textContent === 'QZ4- 2' && $('quick-quiz-name').textContent === 'Quick Quiz 4',
        'Quick Add shows the next slot when returning from Add & practise');
      check(labels('vocab-list') === parts && !$('quick-parts').querySelector('input:checked'),
        'parts: Vocabulary shows saved labels and Quick Add resets after save');
      quiz('QZ5');
      $('quick-word').value = 'shine';
      choose('quick-parts', 'Verb');
      key($('quick-word'), 'Enter');
      check(findWord('QZ5', 'QZ5- 1').partsOfSpeech.join(',') === 'Verb' && labels('vocab-list') === 'Verb',
        'parts: Enter saves to the newly selected quiz even during paused practice');
      $('quick-word').value = 'shine';
      choose('quick-parts', 'Noun');
      $('btn-quick-add').click();
      check(!!$('quick-parts').querySelector('input:checked') && getState().quizzes.QZ5.length === 1,
        'parts: failed duplicate save preserves selections');
      $('quick-word').value = 'beam';
      $('btn-add-practise').click();
      check(findWord('QZ5', 'QZ5- 2').partsOfSpeech.join(',') === 'Noun' && JSON.stringify(getState().pausedSession) === before,
        'pause: Add & practise saves a new word without overwriting an unfinished session');
      $('quick-word').value = 'sun';
      $('btn-quick-add').click();
      check(findWord('QZ5', 'QZ5- 3').partsOfSpeech.length === 0, 'parts: ordinary Quick Add allows blank selections');
      $('vocab-list').querySelector('button[data-action="practise"]').click();
      check(JSON.stringify(getState().pausedSession) === before, 'pause: single practice preserves an unfinished session');
      $('bulk-input').value = 'rain | water | A | B\n | missing | keep this';
      $('btn-bulk-preview').click();
      $('btn-bulk-add').click();
      check(findWord('QZ5', 'QZ5- 4').example === 'A | B' && $('bulk-input').value.indexOf('keep this') >= 0 &&
        $('bulk-msg').textContent.indexOf('missing word') >= 0, 'bulk: incomplete lines are reported and kept for correction');
      tab('practice');
      $('btn-practice-resume').click();
      check(inp.value === 'li' && $('practice-quiz-select').value === 'QZ4', 'pause: earlier quiz and input resume intact');
      setVal(inp, 'light');
      saved = getState().history;
      check($('practice-quiz-select').value === 'QZ5' && String(saved[saved.length - 1].wpm) === $('stat-wpm').textContent,
        'practice: completion restores the saved default and displays the recorded WPM');
      tab('search');
      setVal($('global-search-input'), 'qz4-1');
      check(labels('global-search-results') === parts && $('global-search-results-count').textContent.indexOf('1 matching word') === 0,
        'parts: global search displays the exact entry, labels and count');
      $('global-search-results').querySelector('button[data-action="edit"]').click();
      check($('edit-parts').querySelectorAll('input:checked').length === 3 &&
        Array.prototype.map.call($('edit-parts').querySelectorAll('input'), function (el) { return el.value; }).join(',') === options,
        'parts: Edit loads all choices and preselects the saved ones');
      choose('edit-parts', 'Adjective');
      $('edit-save').click();
      check(labels('global-search-results') === 'Noun,Verb', 'parts: search updates after editing');
      archiveThroughModal('QZ4', 'QZ4- 1', 'light');
      tab('archive');
      check(labels('archive-list') === 'Noun,Verb', 'parts: archive shows labels after three clean passes');
      setVal($('archive-search-input'), 'qz4-1');
      check(labels('archive-search-results') === 'Noun,Verb', 'parts: archive search shows labels');
      tab('settings');
      $('settings-show-parts').click();
      saved = getState();
      check(!saved.settings.showPartsOfSpeech && saved.quizzes.QZ4[0].partsOfSpeech.join(',') === 'Noun,Verb' &&
        !labels('vocab-list') && !labels('global-search-results') && !labels('archive-list') && !labels('archive-search-results'),
        'parts: disabling the setting hides all labels without losing them');
      $('settings-show-parts').click();
      check(labels('archive-list') === 'Noun,Verb' && labels('global-search-results') === 'Noun,Verb' && labels('vocab-list') === 'Noun,Verb',
        'parts: enabling the setting immediately restores hidden labels');
      tab('archive');
      $('archive-search-clear').click();
      $('btn-practise-mastered').click();
      setVal(inp, 'x');
      setVal(inp, 'light');
      check(!getState().missed['QZ4- 1'], 'mastered: typos stay out of active Review missed');
      $('btn-retry-session-mistakes').click();
      check(getState().pausedSession.allowArchived && $('prompt-text').textContent === 'light',
        'mastered: retry starts a session for missed archived words');
      setVal(inp, 'light');
      tab('archive');
      $('archive-list').querySelector('button[data-action="edit"]').click();
      choose('edit-parts', 'Noun');
      choose('edit-parts', 'Verb');
      $('edit-save').click();
      saved = findWord('QZ4', 'QZ4- 1');
      check(!labels('archive-list') && saved.partsOfSpeech.length === 0 && saved.status === 'archived' && saved.masteryPasses === 3,
        'parts: clearing selections in Archive preserves ID and mastery');
    }

    function checkEnglishStudyTools() {
      function select(id, value) { $(id).value = value; fire($(id), 'change'); }
      function shortcut(el, keyName, ctrl, alt) {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, ctrlKey: ctrl, altKey: alt, bubbles: true, cancelable: true }));
      }
      tab('vocabulary');
      select('vocab-quiz-select', 'QZ8');
      shortcut($('vocab-quiz-select'), 'n', false, true);
      check(document.activeElement === $('quick-word'), 'keyboard: Alt+N focuses the word');
      setVal($('quick-word'), 'vivid');
      $('quick-details').setAttribute('open', '');
      $('quick-synonyms').value = 'vibrant, bright, BRIGHT';
      $('quick-antonyms').value = 'dull';
      $('quick-notes').value = 'A vivid memory.\nUse <color> & detail.';
      key($('quick-notes'), 'Enter');
      check(getState().quizzes.QZ8.length === 0, 'keyboard: Enter in notes does not submit the word');
      $('quick-parts').querySelector('input[value="Adjective"]').click();
      shortcut($('quick-notes'), 'Enter', true, false);
      var saved = findWord('QZ8', 'QZ8- 1');
      check(saved.synonyms.join(',') === 'vibrant,bright' && saved.antonyms[0] === 'dull' && saved.notes.indexOf('<color>') > 0 &&
        document.activeElement === $('quick-word') && !$('quick-word').value &&
        !hasClass($('view-vocabulary'), 'hidden'), 'keyboard: Ctrl+Enter saves details and focuses the next entry');
      check(!$('quick-synonyms').value && !$('quick-antonyms').value && !$('quick-notes').value, 'quick add resets optional details after save');
      check($('vocab-list').textContent.indexOf('<color> & detail.') > 0 && !$('vocab-list').querySelector('color'),
        'details: notes are rendered as literal text');
      setVal($('quick-word'), 'VIVID');
      check($('quick-add-msg').textContent.indexOf('QZ8- 1') >= 0, 'duplicate warning names the existing word ID while typing');
      setVal($('quick-word'), '');
      tab('search');
      $('global-search-clear').click();
      select('global-filter-quiz', 'QZ8');
      select('global-filter-part', 'Adjective');
      select('global-filter-mastery', '0');
      check(resultIds('global') === 'QZ8- 1' && hasClass($('global-search-empty'), 'hidden'), 'search: filter-only results use all three selectors');
      setVal($('global-search-input'), 'vibrant');
      check(resultIds('global') === 'QZ8- 1', 'search: synonym plus filters');
      select('global-filter-mastery', 'archived');
      check(!resultIds('global'), 'search: nonmatching mastery excludes entry');
      $('global-search-clear').click();
      check(!$('global-filter-part').value && !$('global-filter-quiz').value && !$('global-filter-mastery').value, 'search: Clear resets all three filters');
      setVal($('global-search-input'), 'dull');
      $('global-search-results').querySelector('button[data-action="edit"]').click();
      check($('edit-notes').value === saved.notes && $('edit-synonyms').value === 'vibrant, bright', 'Edit loads all English details');
      $('edit-antonyms').value = 'muted';
      shortcut($('edit-antonyms'), 'Enter', true, false);
      check(!resultIds('global') && findWord('QZ8', saved.id).antonyms[0] === 'muted', 'Ctrl+Enter saves edits and refreshes search results');
      tab('vocabulary');
      setVal($('bulk-input'), 'VIVID, bright, BRIGHT\nlucid | clear | Test.\n | blank | example');
      var original = JSON.stringify(getState());
      $('btn-bulk-preview').click();
      check(JSON.stringify(getState()) === original && $('bulk-rows').querySelectorAll('tr').length === 5 &&
        $('bulk-rows').querySelectorAll('.skip').length === 3 && $('btn-bulk-add').textContent === 'Add 2 words',
        'preview: saved duplicates, batch repeats and missing words are skipped before commit');
      $('btn-bulk-cancel').click();
      check(JSON.stringify(getState()) === original && $('bulk-input').value && hasClass($('bulk-preview'), 'hidden'),
        'preview: Back to editing keeps text and changes no entries');
      $('btn-bulk-preview').click();
      setVal($('bulk-input'), 'first, second');
      check($('btn-bulk-add').disabled && hasClass($('bulk-preview'), 'hidden'), 'preview: editing input cancels earlier preview');
      $('btn-bulk-preview').click();
      select('vocab-quiz-select', 'QZ9');
      check($('btn-bulk-add').disabled && hasClass($('bulk-preview'), 'hidden'), 'preview: quiz changes invalidate earlier preview');
      $('btn-bulk-preview').click();
      $('btn-bulk-add').click();
      check(getState().quizzes.QZ9.length === 2 && getState().quizzes.QZ8.length === 1, 'preview: only the confirmed quiz receives the batch');
      tab('settings');
      window.confirm = function () { return true; };
      $('btn-save-point').click();
      check(!$('btn-restore-point').disabled && $('recovery-info').textContent.indexOf('words') >= 0, 'local restore point saved with summary');
      tab('vocabulary');
      setVal($('quick-word'), 'third');
      $('btn-quick-add').click();
      tab('settings');
      window.confirm = function () { return false; };
      $('btn-restore-point').click();
      check(getState().quizzes.QZ9.length === 3, 'cancelled recovery preserves current data');
      window.confirm = function () { return true; };
      $('btn-restore-point').click();
      check(getState().quizzes.QZ9.length === 2 && findWord('QZ8', saved.id).notes === saved.notes,
        'recovery: previous words and notes restored');
      $('btn-restore-point').click();
      check(getState().quizzes.QZ9.length === 3, 'a second restore reverses recovery');
      $('btn-remove-point').click();
      check($('btn-restore-point').disabled && getState().quizzes.QZ9.length === 3, 'removing local restore point leaves current data intact');
      window.confirm = origConfirm;
    }

    function probeFreshReloadPaused(cb) {
      var frame = document.createElement('iframe');
      frame.setAttribute('title', 'standalone reload probe');
      frame.style.width = '1200px';
      frame.style.height = '900px';
      frame.style.position = 'absolute';
      frame.style.left = '-10000px';
      frame.style.top = '0';
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) { return; }
        settled = true;
        check(false, 'reload: standalone app page loads within timeout');
        try { if (frame.parentNode) { frame.parentNode.removeChild(frame); } } catch (e) {}
        cb();
      }, 5000);
      frame.addEventListener('load', function () {
        if (settled) { return; }
        settled = true;
        clearTimeout(timer);
        try {
          var w = frame.contentWindow, d = w.document;
          var banner = d.getElementById('practice-paused-banner');
          var pin = d.getElementById('practice-input');
          var qinfo = d.getElementById('practice-queue-info');
          var iinfo = d.getElementById('practice-item-info');
          var prompt = d.getElementById('prompt-text');
          var pinfo = d.getElementById('practice-paused-info');
          var raw = null;
          try { raw = JSON.parse(w.localStorage.getItem('vocatech_data_v2')); } catch (e3) {}
          check(!!w.VocaCore && !!banner && !!pin && !hasClass(banner, 'hidden') && pin.disabled,
            'reload: fresh standalone page loads the paused session from localStorage and shows the paused banner',
            banner ? (banner.className + ' | input disabled=' + pin.disabled) : 'missing banner');
          check(!!qinfo && qinfo.textContent === 'Paused \u00b7 Quick Quiz 3 \u00b7 4 words' &&
            !!iinfo && iinfo.textContent === 'QZ3- 2 \u00b7 Item 2 of 4 \u00b7 paused' &&
            !!prompt && prompt.textContent.indexOf('Paused at QZ3- 2') >= 0 &&
            !!pinfo && pinfo.textContent.indexOf('1 of 4 done') >= 0 && pinfo.textContent.indexOf('3 remaining') >= 0,
            'reload: paused preview restores quiz, current item, and remaining count after real page load',
            (qinfo ? qinfo.textContent : '') + ' | ' + (iinfo ? iinfo.textContent : '') + ' | ' + (prompt ? prompt.textContent : '') + ' | ' + (pinfo ? pinfo.textContent : ''));
          check(!!raw && !!raw.pausedSession && raw.pausedSession.quizId === 'QZ3' && raw.pausedSession.mode === 'words-only' &&
            raw.pausedSession.itemPrevInput === 'be' && raw.pausedSession.stats.typed === 7 && raw.pausedSession.stats.correct === 7,
            'reload: saved partial input and stats remain in localStorage for reload recovery',
            raw && raw.pausedSession ? JSON.stringify(raw.pausedSession) : 'none');
        } catch (e) {
          check(false, 'reload: standalone page probe threw', e && e.message ? e.message : e);
        }
        try { if (frame.parentNode) { frame.parentNode.removeChild(frame); } } catch (e2) {}
        cb();
      });
      frame.src = 'app.html';
      document.body.appendChild(frame);
    }

    try {
      // ============ Setup: clear tracked stats, keep words/mastery/preferences ============
      clearStatsNow();
      st = getState();
      check(st.history.length === 0 && Object.keys(st.missed || {}).length === 0 && st.quizzes.QZ1.length === 11 && st.quizzes.QZ2.length === 4 && st.quizzes.QZ3.length === 3 && !st.pausedSession,
        'six features setup: stats cleared, 18 words, 4/4/3 quizzes, no paused session', st.history.length + '/' + Object.keys(st.missed || {}).length + '/' + st.quizzes.QZ1.length + '/' + st.quizzes.QZ2.length + '/' + st.quizzes.QZ3.length);

      // ============ Cross-quiz search & missing-field filters (Vocabulary) ============
      tab('vocabulary');
      $('vocab-quiz-select').value = 'QZ1'; fire($('vocab-quiz-select'), 'change');
      setVal($('vocab-search-input'), 'brisk');
      var vres = document.querySelectorAll('#vocab-search-results .search-result');
      check(vres.length === 1 && vres[0].getAttribute('data-quiz') === 'QZ2' && vres[0].getAttribute('data-id') === 'QZ2- 1' && vres[0].getAttribute('data-status') === 'active' &&
        vres[0].querySelector('.vocab-word').textContent === 'brisk' && vres[0].querySelector('.quiz-chip').textContent.indexOf('Quick Quiz 2 (QZ2)') >= 0 &&
        vres[0].querySelector('.vocab-badge').textContent === 'Active' && vres[0].querySelectorAll('.badge-missing').length === 0 &&
        hasClass($('vocab-list'), 'hidden') && !hasClass($('vocab-search-results'), 'hidden') && $('vocab-results-count').textContent.indexOf('1 matching word across all quizzes') === 0,
        'vocab search: finds a word by spelling across quizzes even while browsing QZ1, showing quiz, ID, and active status', resultIds('vocab'));
      setVal($('vocab-search-input'), 'honest');
      vres = document.querySelectorAll('#vocab-search-results .search-result');
      check(vres.length === 1 && vres[0].getAttribute('data-id') === 'QZ2- 2' && vres[0].querySelector('.vocab-word').textContent === 'candid' &&
        vres[0].querySelectorAll('.badge-missing').length === 1 && vres[0].querySelector('.badge-missing').textContent === 'Missing example',
        'vocab search: finds word by meaning across quizzes and flags missing example', resultIds('vocab'));
      setVal($('vocab-search-input'), 'qz3-2');
      vres = document.querySelectorAll('#vocab-search-results .search-result');
      check(vres.length === 1 && vres[0].getAttribute('data-quiz') === 'QZ3' && vres[0].getAttribute('data-id') === 'QZ3- 2' && vres[0].querySelector('.vocab-word').textContent === 'beta' &&
        vres[0].querySelector('.quiz-chip').textContent.indexOf('Quick Quiz 3 (QZ3)') >= 0 && vres[0].querySelectorAll('.badge-missing').length === 2,
        'vocab search: finds word by compact ID ignoring spaces/case and shows both missing badges', resultIds('vocab'));
      vres[0].querySelector('button[data-action="open-entry"]').click();
      st = getState();
      p = findWord('QZ3', 'QZ3- 2');
      var openedRow = document.querySelector('#vocab-list .vocab-row[data-id="QZ3- 2"]');
      check(!hasClass($('view-vocabulary'), 'hidden') && $('vocab-quiz-select').value === 'QZ3' && $('vocab-search-input').value === '' && hasClass($('vocab-search-results'), 'hidden') && !hasClass($('vocab-list'), 'hidden') &&
        !!openedRow && hasClass(openedRow, 'search-highlight') && p && p.status === 'active' && p.masteryPasses === 0 && p.id === 'QZ3- 2' && st.settings.currentQuiz === 'QZ3',
        'vocab search: Open in quiz jumps to original entry without changing active status or ID', openedRow ? openedRow.className : 'missing row');
      check($('toast-root').textContent.indexOf('Opened QZ3- 2') >= 0 && $('toast-root').textContent.indexOf('Status unchanged (active)') >= 0,
        'vocab search: opening result confirms status unchanged', $('toast-root').textContent);
      $('toast-root').innerHTML = '';

      // Missing meaning filter across quizzes, direct edit refresh, whitespace counts as missing.
      $('vocab-quiz-select').value = 'QZ2'; fire($('vocab-quiz-select'), 'change');
      setCheck('vocab-filter-missing-meaning', true);
      check(resultIds('vocab') === 'QZ3- 1,QZ3- 2,QZ3- 3' && document.querySelectorAll('#vocab-search-results .search-result').length === 3 &&
        $('vocab-results-count').textContent.indexOf('3 matching words across all quizzes') === 0 && $('vocab-results-count').textContent.indexOf('missing meaning') >= 0 &&
        hasClass($('vocab-list'), 'hidden') && !hasClass($('vocab-search-results'), 'hidden'),
        'missing meaning: finds incomplete words across all quizzes regardless of selected QZ2', resultIds('vocab'));
      var allMeaningBadges = Array.prototype.every.call(document.querySelectorAll('#vocab-search-results .search-result'), function (r) {
        var badges = Array.prototype.map.call(r.querySelectorAll('.badge-missing'), function (b) { return b.textContent; });
        return r.getAttribute('data-quiz') === 'QZ3' && r.querySelector('.vocab-badge').textContent === 'Active' && badges.indexOf('Missing meaning') >= 0;
      });
      check(allMeaningBadges, 'missing meaning: every result shows its quiz, active status, and missing-meaning badge');
      document.querySelector('#vocab-search-results .search-result[data-id="QZ3- 1"] button[data-action="edit"]').click();
      check(!!document.querySelector('#modal-root .modal') && !!$('edit-variants'), 'missing meaning: direct Edit opens edit modal with accepted-spellings field');
      $('edit-meaning').value = 'first letter';
      $('edit-save').click();
      st = getState();
      var alpha = findWord('QZ3', 'QZ3- 1');
      check(alpha && alpha.meaning === 'first letter' && alpha.id === 'QZ3- 1' && alpha.example === '' && alpha.status === 'active',
        'missing meaning: direct edit saves meaning while preserving ID, blank example, and active status', JSON.stringify(alpha));
      check($('vocab-filter-missing-meaning').checked && $('vocab-search-input').value === '' && resultIds('vocab') === 'QZ3- 2,QZ3- 3' &&
        !document.querySelector('#vocab-search-results .search-result[data-id="QZ3- 1"]') && $('vocab-results-count').textContent.indexOf('2 matching words') === 0,
        'missing meaning: results refresh after edit without clearing the selected filter', resultIds('vocab'));
      $('toast-root').innerHTML = '';
      $('vocab-search-clear').click();
      check($('vocab-search-input').value === '' && !$('vocab-filter-missing-meaning').checked && hasClass($('vocab-search-results'), 'hidden') && !hasClass($('vocab-list'), 'hidden') &&
        document.querySelectorAll('#vocab-list .vocab-row').length === 4,
        'filters: Clear resets search and filter controls and restores the normal quiz list');

      // Whitespace-only meaning is normalized to missing and found across quizzes.
      document.querySelector('#vocab-list .vocab-row[data-id="QZ2- 4"] button[data-action="edit"]').click();
      $('edit-meaning').value = '   ';
      $('edit-save').click();
      st = getState();
      var ephemeral = findWord('QZ2', 'QZ2- 4');
      check(ephemeral && ephemeral.meaning === '' && ephemeral.id === 'QZ2- 4' && ephemeral.status === 'active',
        'missing meaning: whitespace-only meaning counts as missing and keeps ID/status', JSON.stringify(ephemeral));
      setCheck('vocab-filter-missing-meaning', true);
      check(resultIds('vocab') === 'QZ2- 4,QZ3- 2,QZ3- 3' && document.querySelectorAll('#vocab-search-results .search-result').length === 3,
        'missing meaning: whitespace-only meaning appears in results across QZ2 and QZ3', resultIds('vocab'));
      setVal($('vocab-search-input'), 'beta');
      check(resultIds('vocab') === 'QZ3- 2' && $('vocab-filter-missing-meaning').checked, 'filters: search query combines with missing-meaning filter across quizzes', resultIds('vocab'));
      setVal($('vocab-search-input'), 'brisk');
      check(document.querySelectorAll('#vocab-search-results .search-result').length === 0 && $('vocab-search-results').textContent.indexOf('No saved words match') >= 0 && $('vocab-filter-missing-meaning').checked,
        'filters: query excluded by active missing-field filter returns empty state while keeping filter');
      $('vocab-search-clear').click();

      // Missing example filter, whitespace example, refresh on edit, both filters AND semantics.
      $('vocab-quiz-select').value = 'QZ1'; fire($('vocab-quiz-select'), 'change');
      setCheck('vocab-filter-missing-example', true);
      check(resultIds('vocab') === 'QZ2- 2,QZ2- 4,QZ3- 1,QZ3- 2,QZ3- 3' && $('vocab-results-count').textContent.indexOf('5 matching words across all quizzes') === 0 && $('vocab-results-count').textContent.indexOf('missing example') >= 0,
        'missing example: finds blank examples across all quizzes regardless of selected QZ1', resultIds('vocab'));
      document.querySelector('#vocab-search-results .search-result[data-id="QZ2- 2"] button[data-action="edit"]').click();
      $('edit-example').value = '   ';
      $('edit-save').click();
      st = getState();
      var candid = findWord('QZ2', 'QZ2- 2');
      check(candid && candid.example === '' && candid.meaning === 'honest' && candid.id === 'QZ2- 2' && candid.status === 'active',
        'missing example: whitespace-only example counts as missing and keeps ID/status', JSON.stringify(candid));
      check($('vocab-filter-missing-example').checked && $('vocab-search-input').value === '' && resultIds('vocab') === 'QZ2- 2,QZ2- 4,QZ3- 1,QZ3- 2,QZ3- 3' &&
        $('vocab-results-count').textContent.indexOf('5 matching words') === 0 && document.querySelector('#vocab-search-results .search-result[data-id="QZ2- 2"]').textContent.indexOf('No example sentence saved yet') >= 0,
        'missing example: whitespace-only example remains in results after edit refresh without clearing the selected filter');
      document.querySelector('#vocab-search-results .search-result[data-id="QZ2- 2"] button[data-action="edit"]').click();
      $('edit-example').value = 'A candid answer.';
      $('edit-save').click();
      st = getState();
      candid = findWord('QZ2', 'QZ2- 2');
      check(candid && candid.example === 'A candid answer.' && candid.id === 'QZ2- 2', 'missing example: direct edit fills example while keeping ID', JSON.stringify(candid));
      check($('vocab-filter-missing-example').checked && resultIds('vocab') === 'QZ2- 4,QZ3- 1,QZ3- 2,QZ3- 3' && $('vocab-results-count').textContent.indexOf('4 matching words') === 0 &&
        !document.querySelector('#vocab-search-results .search-result[data-id="QZ2- 2"]'),
        'missing example: filling the example removes the word on refresh without clearing the filter', resultIds('vocab'));
      setCheck('vocab-filter-missing-meaning', true);
      check(resultIds('vocab') === 'QZ2- 4,QZ3- 2,QZ3- 3' && $('vocab-filter-missing-meaning').checked && $('vocab-filter-missing-example').checked &&
        $('vocab-results-count').textContent.indexOf('missing meaning') >= 0 && $('vocab-results-count').textContent.indexOf('missing example') >= 0,
        'filters: both missing filters combine to words missing meaning AND example', resultIds('vocab'));
      var bothBadgeOk = Array.prototype.every.call(document.querySelectorAll('#vocab-search-results .search-result'), function (r) {
        return r.querySelectorAll('.badge-missing').length === 2;
      });
      check(bothBadgeOk, 'filters: both-filter results each show both missing badges');
      $('vocab-search-clear').click();
      check(!$('vocab-filter-missing-meaning').checked && !$('vocab-filter-missing-example').checked && $('vocab-search-input').value === '' &&
        hasClass($('vocab-search-results'), 'hidden') && !hasClass($('vocab-list'), 'hidden') && document.querySelectorAll('#vocab-list .vocab-row').length === 11,
        'filters: Clear after both filters restores normal QZ1 list');

      // ============ Recall accepted spelling variants ============
      clearStatsNow();
      $('toast-root').innerHTML = '';
      tab('vocabulary');
      $('vocab-quiz-select').value = 'QZ3'; fire($('vocab-quiz-select'), 'change');
      $('quick-word').value = 'centre'; $('quick-meaning').value = 'middle point'; $('quick-example').value = 'The centre of the circle.';
      $('btn-quick-add').click();
      st = getState();
      var centre = findWord('QZ3', 'QZ3- 4');
      check($('quick-add-msg').textContent.indexOf('Added QZ3- 4') >= 0 && centre && centre.variants.length === 0,
        'variants: new QZ3- 4 centre added without variants', $('quick-add-msg').textContent);
      document.querySelector('#vocab-list .vocab-row[data-id="QZ3- 4"] button[data-action="edit"]').click();
      $('edit-variants').value = 'center, centre, CENTER ; middle';
      $('edit-save').click();
      st = getState();
      centre = findWord('QZ3', 'QZ3- 4');
      check(centre && centre.variants.join(',') === 'center,middle' && centre.id === 'QZ3- 4' && centre.word === 'centre' && centre.meaning === 'middle point' && centre.example === 'The centre of the circle.',
        'variants: edit modal normalizes accepted spellings and preserves ID, word, meaning, and example', JSON.stringify(centre));
      document.querySelector('#vocab-list .vocab-row[data-id="QZ3- 4"] button[data-action="edit"]').click();
      check($('edit-variants').value === 'center, middle', 'variants: edit modal reopens with saved accepted spellings', $('edit-variants').value);
      $('edit-cancel').click();

      // Recall accepts the variant ignoring case and surrounding spaces; wrong spelling is rejected and recorded as missed.
      tab('practice');
      $('practice-mode-select').value = 'recall'; fire($('practice-mode-select'), 'change');
      tab('vocabulary');
      document.querySelector('#vocab-list .vocab-row[data-id="QZ3- 4"] button[data-action="practise"]').click();
      st = getState();
      check($('practice-queue-info').textContent === 'Single word: centre \u00b7 1 word' && $('prompt-text').textContent === 'middle point' && $('practice-item-info').textContent.indexOf('QZ3- 4') === 0 && $('practice-mode-select').value === 'recall',
        'variants: Recall single-word practice shows meaning clue', $('practice-queue-info').textContent + ' | ' + $('prompt-text').textContent);
      inp.value = 'centres'; fire(inp, 'input'); key(inp, 'Enter');
      st = getState();
      check($('practice-item-info').textContent.indexOf('QZ3- 4') === 0 && $('practice-message').textContent.indexOf('Not quite') >= 0 && st.missed['QZ3- 4'] && st.missed['QZ3- 4'].count === 1 && st.history.length === 0,
        'variants: Recall rejects an unlisted spelling and keeps the same item', $('practice-message').textContent);
      inp.value = '  CENTER  '; fire(inp, 'input'); key(inp, 'Enter');
      st = getState();
      check(st.history.length === 1 && st.history[0].quizId === 'QZ3' && st.history[0].mode === 'recall' && st.history[0].wordsTyped === 1 && st.history[0].accuracy === 50 && st.pausedSession === null,
        'variants: Recall accepts saved variant ignoring case and surrounding spaces', JSON.stringify(st.history[0]));
      check(findWord('QZ3', 'QZ3- 4').status === 'active' && findWord('QZ3', 'QZ3- 4').id === 'QZ3- 4', 'variants: variant practice keeps word active with same ID');

      // Exact-match typing still requires the main spelling.
      clearStatsNow();
      tab('practice');
      $('practice-mode-select').value = 'words-only'; fire($('practice-mode-select'), 'change');
      tab('vocabulary');
      document.querySelector('#vocab-list .vocab-row[data-id="QZ3- 4"] button[data-action="practise"]').click();
      check($('prompt-text').textContent === 'centre' && $('practice-item-info').textContent.indexOf('QZ3- 4') === 0, 'variants: Words Only target remains main spelling centre', $('prompt-text').textContent);
      setVal(inp, 'center');
      st = getState();
      check($('practice-item-info').textContent.indexOf('QZ3- 4') === 0 && st.history.length === 0 && $('stat-accuracy').textContent !== '100%',
        'variants: exact-match Words Only rejects the recall variant spelling', $('stat-accuracy').textContent);
      setVal(inp, 'centre');
      st = getState();
      check(st.history.length === 1 && st.history[0].wordsTyped === 1 && st.history[0].mode === 'words-only' && st.history[0].accuracy < 100 && st.history[0].accuracy > 0,
        'variants: Words Only completes only on main spelling and keeps exact-match accuracy', JSON.stringify(st.history[0]));

      // Mastery exact match still rejects accepted spelling but accepts exact target.
      document.querySelector('#vocab-list .vocab-row[data-id="QZ3- 4"] button[data-action="mastery"]').click();
      check(!!document.querySelector('#modal-root .modal'), 'variants: mastery modal opens for centre');
      $('mastery-input').value = 'center The centre of the circle.'; fire($('mastery-input'), 'input');
      $('mastery-submit').click();
      centre = findWord('QZ3', 'QZ3- 4');
      check(centre.masteryPasses === 0 && centre.status === 'active' && $('mastery-status').textContent.indexOf('Passes unchanged at 0/3') >= 0,
        'variants: mastery exact-match check still rejects accepted recall spelling', $('mastery-status').textContent);
      $('mastery-input').value = 'centre The centre of the circle.'; fire($('mastery-input'), 'input');
      $('mastery-submit').click();
      centre = findWord('QZ3', 'QZ3- 4');
      check(centre.masteryPasses === 1 && centre.status === 'active' && centre.variants.join(',') === 'center,middle' && centre.id === 'QZ3- 4' && $('mastery-passes').textContent === '1/3 clean passes',
        'variants: mastery exact target earns a clean pass and preserves variants/ID', JSON.stringify(centre));
      $('mastery-close').click();

      // ============ Retry this session's mistakes ============
      clearStatsNow();
      tab('practice');
      $('practice-mode-select').value = 'words-only'; fire($('practice-mode-select'), 'change');
      startMode('QZ2', 'words-only');
      check($('practice-queue-info').textContent === 'Quick Quiz 2 \u00b7 4 words', 'retry setup: QZ2 Words Only session started', $('practice-queue-info').textContent);
      setVal(inp, 'brisx'); setVal(inp, 'brisk');
      check($('practice-item-info').textContent.indexOf('QZ2- 2') === 0 && getState().missed['QZ2- 1'] && getState().missed['QZ2- 1'].count === 1,
        'retry setup: brisk typo recorded and corrected word advances', $('practice-item-info').textContent);
      setVal(inp, 'candid');
      setVal(inp, 'lucix'); setVal(inp, 'lucid');
      setVal(inp, 'ephemeralx'); setVal(inp, 'ephemeral');
      st = getState();
      check(st.history.length === 1 && st.missed['QZ2- 1'] && st.missed['QZ2- 1'].count === 1 && st.missed['QZ2- 3'] && st.missed['QZ2- 3'].count === 1 && st.missed['QZ2- 4'] && st.missed['QZ2- 4'].count === 1 && !st.missed['QZ2- 2'],
        'retry setup: unique missed words recorded, clean candid not missed', JSON.stringify(st.missed));
      check(!hasClass($('practice-summary-actions'), 'hidden') && $('btn-retry-session-mistakes').textContent.indexOf('(3)') >= 0 && $('practice-message').textContent.indexOf('Missed this session: 3 words') >= 0,
        'retry: session summary offers Retry This Session\u2019s Mistakes with unique missed count', $('btn-retry-session-mistakes').textContent + ' | ' + $('practice-message').textContent);
      $('btn-retry-session-mistakes').click();
      check($('practice-queue-info').textContent === 'Retry this session\u2019s mistakes \u00b7 3 words' && $('practice-item-info').textContent.indexOf('QZ2- 1 \u00b7 Item 1 of 3') === 0 &&
        $('practice-mode-select').value === 'words-only' && $('prompt-text').textContent === 'brisk',
        'retry: starts only the unique missed words in the same practice mode', $('practice-queue-info').textContent + ' | ' + $('practice-item-info').textContent);
      st = getState();
      check(st.history.length === 1 && st.missed['QZ2- 1'].count === 1 && st.missed['QZ2- 3'].count === 1 && st.missed['QZ2- 4'].count === 1,
        'retry: starts without changing the Review missed queue or history');
      setVal(inp, 'brisk');
      check($('practice-item-info').textContent.indexOf('QZ2- 3 \u00b7 Item 2 of 3') === 0, 'retry: queue skips clean words and keeps missed order', $('practice-item-info').textContent);
      setVal(inp, 'lucid');
      check($('practice-item-info').textContent.indexOf('QZ2- 4 \u00b7 Item 3 of 3') === 0, 'retry: second missed word advances to third', $('practice-item-info').textContent);
      setVal(inp, 'ephemeral');
      st = getState();
      check(st.history.length === 2 && st.history[1].quizId === 'MISTAKES' && st.history[1].mode === 'words-only' && st.history[1].wordsTyped === 3 && st.history[1].accuracy === 100,
        'retry: retry session saved separately as MISTAKES in same mode', JSON.stringify(st.history[1]));
      check(st.missed['QZ2- 1'] && st.missed['QZ2- 1'].count === 1 && st.missed['QZ2- 3'] && st.missed['QZ2- 3'].count === 1 && st.missed['QZ2- 4'] && st.missed['QZ2- 4'].count === 1,
        'retry: clean retry does not clear or alter the Review missed queue', JSON.stringify(st.missed));
      check(hasClass($('practice-summary-actions'), 'hidden'), 'retry: clean retry session summary hides the retry action');
      $('btn-practice-review').click();
      check($('practice-queue-info').textContent === 'Review missed \u00b7 3 words' && $('practice-item-info').textContent.indexOf('QZ2- 1') === 0 && $('prompt-text').textContent === 'brisk',
        'retry: Review missed still queues the original three words independently', $('practice-queue-info').textContent + ' | ' + $('practice-item-info').textContent);
      setVal(inp, 'brisk'); setVal(inp, 'lucid'); setVal(inp, 'ephemeral');
      st = getState();
      check(st.history.length === 3 && st.history[2].quizId === 'MISSED' && st.history[2].wordsTyped === 3 && st.history[2].accuracy === 100 && Object.keys(st.missed || {}).length === 0,
        'retry: Review missed completes normally and clears its own queue', JSON.stringify(st.missed));
      $('toast-root').innerHTML = '';

      // ============ Practise mastered words without restoring ============
      clearStatsNow();
      tab('practice');
      $('practice-mode-select').value = 'words-only'; fire($('practice-mode-select'), 'change');
      archiveThroughModal('QZ2', 'QZ2- 3', 'lucid A lucid explanation.');
      archiveThroughModal('QZ3', 'QZ3- 1', 'alpha');
      st = getState();
      var lucid = findWord('QZ2', 'QZ2- 3');
      alpha = findWord('QZ3', 'QZ3- 1');
      check(lucid && lucid.status === 'archived' && lucid.masteryPasses === 3 && lucid.id === 'QZ2- 3' && alpha && alpha.status === 'archived' && alpha.masteryPasses === 3 && alpha.id === 'QZ3- 1' && !document.querySelector('#modal-root .modal'),
        'mastered setup: lucid (QZ2) and alpha (QZ3) archived with 3 passes', JSON.stringify([lucid, alpha]));
      tab('archive');
      var archRows = Array.prototype.map.call(document.querySelectorAll('#archive-list .archive-row'), function (r) {
        return r.getAttribute('data-quiz') + ':' + r.getAttribute('data-id') + ':' + r.querySelector('.vocab-word').textContent;
      });
      check(archRows.join(',') === 'QZ2:QZ2- 3:lucid,QZ3:QZ3- 1:alpha', 'archive: mastered practice setup shows both archived words under their quizzes', archRows.join(','));
      var archOpts = Array.prototype.map.call($('archive-practise-quiz-select').options, function (o) { return o.value; });
      check(archOpts.join(',') === 'ALL,QZ2,QZ3' && $('archive-practise-quiz-select').options[0].textContent === 'All mastered words (2)' &&
        $('archive-practise-info').textContent === '2 archived words available \u00b7 practising never restores them.',
        'mastered practice: Archive action offers all mastered words and per-quiz choices with counts', archOpts.join(',') + ' | ' + $('archive-practise-info').textContent);

      // Global Search tab (near Settings): one field across Vocabulary and Mastered Archive.
      var navLabels = Array.prototype.map.call(document.querySelectorAll('#main-nav .tab'), function (b) { return b.textContent; });
      check(navLabels.join('|') === 'Practice|Vocabulary|Mastered Archive|Progress|Search|Settings' && !!document.querySelector('#main-nav .tab[data-view="search"]'),
        'global search: Search tab sits next to Settings in the main navigation', navLabels.join('|'));
      tab('vocabulary');
      $('vocab-quiz-select').value = 'QZ1'; fire($('vocab-quiz-select'), 'change');
      tab('search');
      check(!hasClass($('view-search'), 'hidden') && hasClass($('view-practice'), 'hidden') && hasClass($('view-vocabulary'), 'hidden') && hasClass($('view-archive'), 'hidden') &&
        hasClass($('view-progress'), 'hidden') && hasClass($('view-settings'), 'hidden') && hasClass(document.querySelector('#main-nav .tab[data-view="search"]'), 'active'),
        'global search: Search tab opens only the Search across all quizzes view and is marked active');
      check(document.querySelectorAll('#view-search input').length === 1 && !!$('global-search-input') && !!$('global-search-clear') &&
        $('view-search').querySelector('h2').textContent === 'Search across all quizzes' && document.querySelectorAll('#view-search select').length === 3,
        'global search: view has a single search field, three filters, and a Clear button',
        String(document.querySelectorAll('#view-search input').length));
      check(!hasClass($('global-search-empty'), 'hidden') && hasClass($('global-search-results'), 'hidden') && $('global-search-input').value === '',
        'global search: empty state explains one search across every quiz before typing');
      setVal($('global-search-input'), 'brisk');
      var gres = document.querySelectorAll('#global-search-results .search-result');
      check(gres.length === 1 && gres[0].getAttribute('data-quiz') === 'QZ2' && gres[0].getAttribute('data-id') === 'QZ2- 1' && gres[0].getAttribute('data-status') === 'active' &&
        gres[0].querySelector('.vocab-word').textContent === 'brisk' && gres[0].querySelector('.quiz-chip').textContent.indexOf('Quick Quiz 2 (QZ2)') >= 0 &&
        gres[0].querySelector('.vocab-badge').textContent === 'Active' && hasClass($('global-search-empty'), 'hidden') && !hasClass($('global-search-results'), 'hidden') &&
        $('global-search-results-count').textContent.indexOf('1 matching word across all quizzes') === 0,
        'global search: finds word by spelling across quizzes regardless of the selected QZ1, showing quiz, ID, and active status', resultIds('global'));
      // Edit refresh from global search results keeps the query and rerenders current values.
      gres[0].querySelector('button[data-action="edit"]').click();
      check(!!document.querySelector('#modal-root .modal'), 'global search: Edit opens the edit modal from a global result');
      $('edit-meaning').value = 'lively and fast';
      $('edit-save').click();
      gres = document.querySelectorAll('#global-search-results .search-result');
      check(!hasClass($('view-search'), 'hidden') && $('global-search-input').value === 'brisk' && gres.length === 1 &&
        gres[0].querySelector('.vocab-meaning').textContent === 'lively and fast' && findWord('QZ2', 'QZ2- 1').meaning === 'lively and fast' && findWord('QZ2', 'QZ2- 1').status === 'active',
        'global search: saving an edit refreshes global results without clearing the query');
      setVal($('global-search-input'), 'middle point');
      gres = document.querySelectorAll('#global-search-results .search-result');
      check(gres.length === 1 && gres[0].getAttribute('data-quiz') === 'QZ3' && gres[0].getAttribute('data-id') === 'QZ3- 4' && gres[0].getAttribute('data-status') === 'active' &&
        gres[0].querySelector('.vocab-word').textContent === 'centre' && gres[0].querySelector('.quiz-chip').textContent.indexOf('Quick Quiz 3 (QZ3)') >= 0 &&
        gres[0].querySelector('.vocab-badge').textContent === 'Active',
        'global search: finds active word by meaning in another quiz and reports quiz, ID, and status', resultIds('global'));
      setVal($('global-search-input'), 'qz2-3');
      gres = document.querySelectorAll('#global-search-results .search-result');
      check(gres.length === 1 && gres[0].getAttribute('data-quiz') === 'QZ2' && gres[0].getAttribute('data-id') === 'QZ2- 3' && gres[0].getAttribute('data-status') === 'archived' &&
        gres[0].querySelector('.vocab-word').textContent === 'lucid' && gres[0].querySelector('.quiz-chip').textContent.indexOf('Quick Quiz 2 (QZ2)') >= 0 &&
        gres[0].querySelector('.vocab-badge').textContent === 'Mastered',
        'global search: finds mastered Archive word by compact ID and reports quiz, ID, and mastered status', resultIds('global'));
      // Open original archived entry from Search without changing status.
      gres[0].querySelector('button[data-action="open-entry"]').click();
      st = getState();
      lucid = findWord('QZ2', 'QZ2- 3');
      var globalArchRow = document.querySelector('#vocab-list .vocab-row[data-id="QZ2- 3"]');
      check(!hasClass($('view-vocabulary'), 'hidden') && $('vocab-quiz-select').value === 'QZ2' && !!globalArchRow && hasClass(globalArchRow, 'archived') && hasClass(globalArchRow, 'search-highlight') &&
        lucid && lucid.status === 'archived' && lucid.masteryPasses === 3 && lucid.id === 'QZ2- 3' && st.quizzes.QZ2.length === 4,
        'global search: Open in quiz opens the original mastered entry without changing its archived status, passes, quiz assignment, or ID');
      check($('toast-root').textContent.indexOf('Opened QZ2- 3') >= 0 && $('toast-root').textContent.indexOf('Status unchanged (archived)') >= 0,
        'global search: opening an archived result confirms status unchanged', $('toast-root').textContent);
      $('toast-root').innerHTML = '';
      tab('search');
      check($('global-search-input').value === 'qz2-3' && resultIds('global') === 'QZ2- 3' && document.querySelector('#global-search-results .search-result').getAttribute('data-status') === 'archived',
        'global search: returning to Search keeps the query and refreshed archived result');
      setVal($('global-search-input'), 'brisk');
      gres = document.querySelectorAll('#global-search-results .search-result');
      gres[0].querySelector('button[data-action="open-entry"]').click();
      st = getState();
      var globalActiveRow = document.querySelector('#vocab-list .vocab-row[data-id="QZ2- 1"]');
      check(!hasClass($('view-vocabulary'), 'hidden') && $('vocab-quiz-select').value === 'QZ2' && !!globalActiveRow && hasClass(globalActiveRow, 'search-highlight') &&
        !hasClass(globalActiveRow, 'archived') && findWord('QZ2', 'QZ2- 1').status === 'active' && findWord('QZ2', 'QZ2- 1').masteryPasses === 0 && findWord('QZ2', 'QZ2- 1').id === 'QZ2- 1',
        'global search: Open in quiz opens the original active entry without changing its active status, passes, or ID');
      check($('toast-root').textContent.indexOf('Status unchanged (active)') >= 0, 'global search: opening an active result confirms status unchanged', $('toast-root').textContent);
      $('toast-root').innerHTML = '';
      tab('search');
      $('global-search-clear').click();
      check($('global-search-input').value === '' && $('global-search-results-count').textContent === '' && hasClass($('global-search-results'), 'hidden') && !hasClass($('global-search-empty'), 'hidden'),
        'global search: Clear resets the single field and restores the empty hint');
      // Restore quiz browsing selection for later archive tests.
      tab('vocabulary');
      $('vocab-quiz-select').value = 'QZ3'; fire($('vocab-quiz-select'), 'change');

      // Archive cross-quiz search also covers mastered and active words, ID search, and opening original entry.
      setVal($('archive-search-input'), 'lucid');
      var ares = document.querySelectorAll('#archive-search-results .search-result');
      check(ares.length === 1 && ares[0].getAttribute('data-quiz') === 'QZ2' && ares[0].getAttribute('data-id') === 'QZ2- 3' && ares[0].getAttribute('data-status') === 'archived' &&
        ares[0].querySelector('.vocab-badge').textContent === 'Mastered' && ares[0].querySelector('.quiz-chip').textContent.indexOf('Quick Quiz 2 (QZ2)') >= 0 &&
        hasClass($('archive-list'), 'hidden') && !hasClass($('archive-search-results'), 'hidden') && $('archive-results-count').textContent.indexOf('1 matching word across all quizzes') === 0,
        'archive search: finds mastered word by spelling with quiz, ID, and mastered status', resultIds('archive'));
      setVal($('archive-search-input'), 'middle point');
      ares = document.querySelectorAll('#archive-search-results .search-result');
      check(ares.length === 1 && ares[0].getAttribute('data-quiz') === 'QZ3' && ares[0].getAttribute('data-id') === 'QZ3- 4' && ares[0].getAttribute('data-status') === 'active' &&
        ares[0].querySelector('.vocab-badge').textContent === 'Active' && ares[0].querySelector('.quiz-chip').textContent.indexOf('Quick Quiz 3 (QZ3)') >= 0,
        'archive search: finds active word in another quiz by meaning and reports active status', resultIds('archive'));
      setVal($('archive-search-input'), 'QZ3- 1');
      ares = document.querySelectorAll('#archive-search-results .search-result');
      check(ares.length === 1 && ares[0].getAttribute('data-id') === 'QZ3- 1' && ares[0].getAttribute('data-status') === 'archived' && ares[0].querySelector('.vocab-word').textContent === 'alpha' &&
        ares[0].querySelectorAll('.badge-missing').length === 1 && ares[0].querySelector('.badge-missing').textContent === 'Missing example',
        'archive search: finds archived word by ID and flags missing fields', resultIds('archive'));
      ares[0].querySelector('button[data-action="open-entry"]').click();
      st = getState();
      alpha = findWord('QZ3', 'QZ3- 1');
      var archOpenedRow = document.querySelector('#vocab-list .vocab-row[data-id="QZ3- 1"]');
      check(!hasClass($('view-vocabulary'), 'hidden') && $('vocab-quiz-select').value === 'QZ3' && $('archive-search-input').value === '' && $('vocab-search-input').value === '' &&
        !!archOpenedRow && hasClass(archOpenedRow, 'archived') && hasClass(archOpenedRow, 'search-highlight') && alpha && alpha.status === 'archived' && alpha.masteryPasses === 3 && alpha.id === 'QZ3- 1' && alpha.meaning === 'first letter',
        'archive search: Open in quiz opens original entry without changing archived status, passes, quiz assignment, or ID');
      check($('toast-root').textContent.indexOf('Status unchanged (archived)') >= 0, 'archive search: opening archived entry confirms status unchanged', $('toast-root').textContent);
      $('toast-root').innerHTML = '';
      $('vocab-quiz-select').value = 'QZ1'; fire($('vocab-quiz-select'), 'change');
      setVal($('vocab-search-input'), 'lucid');
      vres = document.querySelectorAll('#vocab-search-results .search-result');
      check(vres.length === 1 && vres[0].getAttribute('data-id') === 'QZ2- 3' && vres[0].getAttribute('data-status') === 'archived' && vres[0].querySelector('.vocab-badge').textContent === 'Mastered',
        'vocab search: also finds mastered words with archived status and quiz info', resultIds('vocab'));
      $('vocab-search-clear').click();
      $('vocab-quiz-select').value = 'QZ3'; fire($('vocab-quiz-select'), 'change');

      // Practise one quiz's mastered word.
      tab('archive');
      $('archive-practise-msg').textContent = '';
      $('archive-practise-quiz-select').value = 'QZ3';
      $('btn-practise-mastered').click();
      st = getState();
      check(!hasClass($('view-practice'), 'hidden') && $('practice-queue-info').textContent === 'Mastered practice \u2014 Quick Quiz 3 \u00b7 1 word' &&
        $('practice-item-info').textContent.indexOf('QZ3- 1 \u00b7 Item 1 of 1') === 0 && $('prompt-text').textContent === 'alpha' && $('practice-mode-select').value === 'words-only' && $('archive-practise-msg').textContent === '',
        'mastered practice: per-quiz action starts archived QZ3 word without restoring', $('practice-queue-info').textContent + ' | ' + $('practice-item-info').textContent);
      check(findWord('QZ3', 'QZ3- 1').status === 'archived' && findWord('QZ3', 'QZ3- 1').masteryPasses === 3 && findWord('QZ2', 'QZ2- 3').status === 'archived',
        'mastered practice: starting per-quiz mastered practice leaves archived records untouched');
      setVal(inp, 'alpha');
      st = getState();
      lucid = findWord('QZ2', 'QZ2- 3'); alpha = findWord('QZ3', 'QZ3- 1');
      check(st.history.length === 1 && st.history[0].quizId === 'MASTERED' && st.history[0].mode === 'words-only' && st.history[0].wordsTyped === 1 && st.history[0].accuracy === 100,
        'mastered practice: per-quiz run saved as MASTERED history', JSON.stringify(st.history[0]));
      check(lucid && lucid.status === 'archived' && lucid.masteryPasses === 3 && lucid.id === 'QZ2- 3' && lucid.word === 'lucid' && alpha && alpha.status === 'archived' && alpha.masteryPasses === 3 && alpha.id === 'QZ3- 1' && alpha.word === 'alpha' &&
        st.quizzes.QZ2.length === 4 && st.quizzes.QZ3.length === 4,
        'mastered practice: archived status, mastery passes, quiz assignment, and IDs stay unchanged');
      check(hasClass($('practice-summary-actions'), 'hidden'), 'mastered practice: clean mastered session hides retry action');

      // Practise all mastered words across quizzes.
      tab('archive');
      $('archive-practise-quiz-select').value = 'ALL';
      $('btn-practise-mastered').click();
      check($('practice-queue-info').textContent === 'Mastered practice \u2014 all archived words \u00b7 2 words' && $('practice-item-info').textContent.indexOf('QZ2- 3 \u00b7 Item 1 of 2') === 0 && $('prompt-text').textContent === 'lucid',
        'mastered practice: All mastered words queue includes archived words from QZ2 and QZ3', $('practice-queue-info').textContent + ' | ' + $('practice-item-info').textContent);
      setVal(inp, 'lucid');
      check($('practice-item-info').textContent.indexOf('QZ3- 1 \u00b7 Item 2 of 2') === 0 && $('prompt-text').textContent === 'alpha', 'mastered practice: all-quizzes queue advances to next quiz word', $('practice-item-info').textContent);
      setVal(inp, 'alpha');
      st = getState();
      check(st.history.length === 2 && st.history[1].quizId === 'MASTERED' && st.history[1].wordsTyped === 2 && st.history[1].accuracy === 100,
        'mastered practice: all-quizzes run saved as MASTERED with 2 words', JSON.stringify(st.history[1]));
      lucid = findWord('QZ2', 'QZ2- 3'); alpha = findWord('QZ3', 'QZ3- 1');
      check(lucid.status === 'archived' && lucid.masteryPasses === 3 && lucid.id === 'QZ2- 3' && alpha.status === 'archived' && alpha.masteryPasses === 3 && alpha.id === 'QZ3- 1' &&
        findWord('QZ2', 'QZ2- 3').word === 'lucid' && findWord('QZ3', 'QZ3- 1').word === 'alpha',
        'mastered practice: all-quizzes practice preserves archived status, mastery passes, quiz assignments, and IDs');

      // Existing Restore to practice still works and returns words with reset passes.
      tab('archive');
      document.querySelector('#archive-list .archive-row[data-id="QZ3- 1"] button[data-action="restore"]').click();
      st = getState();
      alpha = findWord('QZ3', 'QZ3- 1');
      check(alpha && alpha.status === 'active' && alpha.masteryPasses === 0 && alpha.id === 'QZ3- 1' && alpha.word === 'alpha' && st.quizzes.QZ3.length === 4 && findWord('QZ2', 'QZ2- 3').status === 'archived',
        'archive: Restore to practice returns alpha with original ID and 0/3 passes, leaving lucid archived', JSON.stringify(alpha));
      check(Array.prototype.map.call($('archive-practise-quiz-select').options, function (o) { return o.value; }).join(',') === 'ALL,QZ2' &&
        !!document.querySelector('#archive-list .archive-row[data-id="QZ2- 3"]') && !document.querySelector('#archive-list .archive-row[data-id="QZ3- 1"]'),
        'archive: Restore updates archive list and mastered-practice quiz choices');
      document.querySelector('#archive-list .archive-row[data-id="QZ2- 3"] button[data-action="restore"]').click();
      st = getState();
      lucid = findWord('QZ2', 'QZ2- 3');
      check(lucid && lucid.status === 'active' && lucid.masteryPasses === 0 && lucid.id === 'QZ2- 3' && lucid.word === 'lucid' && st.quizzes.QZ2.length === 4,
        'archive: Restore to practice still returns lucid with original ID and reset passes', JSON.stringify(lucid));
      check(document.querySelectorAll('#archive-list .archive-row').length === 0 && $('archive-list').textContent.indexOf('No mastered words yet') >= 0 &&
        $('archive-practise-quiz-select').options.length === 1 && $('archive-practise-quiz-select').options[0].textContent === 'All mastered words (0)' && $('archive-practise-info').textContent === 'No archived words yet.',
        'archive: empty archive state and mastered-practice select update after restoring all words');
      $('btn-practise-mastered').click();
      st = getState();
      check($('archive-practise-msg').textContent.indexOf('No mastered words to practise yet') >= 0 && hasClass($('archive-practise-msg'), 'error') && !hasClass($('view-archive'), 'hidden') && st.history.length === 2 && st.pausedSession === null,
        'mastered practice: empty archive shows error and does not start a session', $('archive-practise-msg').textContent);
      $('toast-root').innerHTML = '';
      $('archive-practise-msg').textContent = '';

      // ============ Pause auto-save on navigation/unload, reload recovery, discard, paused WPM exclusion ============
      clearStatsNow();
      tab('practice');
      $('practice-quiz-select').value = 'QZ3'; fire($('practice-quiz-select'), 'change');
      $('practice-mode-select').value = 'words-only'; fire($('practice-mode-select'), 'change');
      $('btn-practice-start').click();
      check($('practice-queue-info').textContent === 'Quick Quiz 3 \u00b7 4 words' && $('practice-item-info').textContent.indexOf('QZ3- 1') === 0 && $('prompt-text').textContent === 'alpha',
        'auto-save setup: QZ3 Words Only session starts with alpha, beta, gamma, centre', $('practice-queue-info').textContent + ' | ' + $('practice-item-info').textContent);
      setVal(inp, 'alpha');
      check($('practice-item-info').textContent.indexOf('QZ3- 2 \u00b7 Item 2 of 4') === 0, 'auto-save setup: alpha completes and advances to beta', $('practice-item-info').textContent);
      setVal(inp, 'be');
      st = getState();
      check(!!st.pausedSession && st.pausedSession.quizId === 'QZ3' && st.pausedSession.mode === 'words-only' && st.pausedSession.index === 1 && st.pausedSession.itemsDone === 1 &&
        st.pausedSession.itemPrevInput === 'be' && st.pausedSession.stats.typed === 7 && st.pausedSession.stats.correct === 7 && st.history.length === 0,
        'auto-save: every typed input persists a live snapshot with current input, index, completed count, and stats', JSON.stringify(st.pausedSession));
      tab('vocabulary');
      st = getState();
      check(!!st.pausedSession && st.pausedSession.index === 1 && st.pausedSession.itemsDone === 1 && st.pausedSession.itemPrevInput === 'be' && st.pausedSession.stats.typed === 7 && st.history.length === 0,
        'auto-pause: leaving Practice saves the unfinished session without recording history', JSON.stringify(st.pausedSession));
      tab('practice');
      check(!hasClass($('practice-paused-banner'), 'hidden') && $('practice-queue-info').textContent === 'Paused \u00b7 Quick Quiz 3 \u00b7 4 words' &&
        $('practice-item-info').textContent === 'QZ3- 2 \u00b7 Item 2 of 4 \u00b7 paused' && inp.disabled && $('btn-practice-pause').disabled && $('practice-paused-info').textContent === 'Quick Quiz 3 \u00b7 1 of 4 done \u00b7 3 remaining \u00b7 Words only' &&
        $('prompt-text').textContent.indexOf('Paused at QZ3- 2') >= 0,
        'auto-pause: returning to Practice shows saved paused preview with position and remaining count', $('practice-paused-info').textContent + ' | ' + $('prompt-text').textContent);
      var elapsedBefore = getState().pausedSession.elapsedMs;
      var pauseStart = new Date().getTime();
      setTimeout(function () {
        try {
          var waitElapsed = new Date().getTime() - pauseStart;
          var pausedNow = getState().pausedSession;
          check(waitElapsed >= 1200 && !!pausedNow && pausedNow.elapsedMs === elapsedBefore,
            'pause: paused/closed time is not added to saved active elapsed time', 'waited=' + waitElapsed + ' elapsed=' + (pausedNow ? pausedNow.elapsedMs : 'none') + ' before=' + elapsedBefore);
          probeFreshReloadPaused(function () {
            try {
              $('btn-practice-resume').click();
              st = getState();
              check(hasClass($('practice-paused-banner'), 'hidden') && !inp.disabled && inp.value === 'be' && $('stat-accuracy').textContent === '100%' && $('stat-session').textContent === '1 word' &&
                $('practice-item-info').textContent === 'QZ3- 2 \u00b7 Item 2 of 4' && $('practice-queue-info').textContent === 'Quick Quiz 3 \u00b7 4 words (resumed)' && $('practice-mode-select').value === 'words-only',
                'resume: restores partial typed input, item, quiz, mode, and stats after auto-pause', inp.value + ' | ' + $('practice-item-info').textContent + ' | ' + $('stat-accuracy').textContent);
              var charEls = $('prompt-text').querySelectorAll('.prompt-char');
              check(charEls.length === 4 && hasClass(charEls[0], 'correct') && hasClass(charEls[1], 'correct') && hasClass(charEls[2], 'next'),
                'resume: prompt highlights restored partial input and next position', $('prompt-text').textContent);
              setVal(inp, 'beta'); setVal(inp, 'gamma'); setVal(inp, 'centre');
              st = getState();
              check(st.history.length === 1 && st.history[0].quizId === 'QZ3' && st.history[0].wordsTyped === 4 && st.history[0].charsTyped === 20 && st.history[0].correctChars === 20 &&
                st.history[0].accuracy === 100 && st.history[0].mode === 'words-only' && st.pausedSession === null,
                'resume: finishing saves one complete session with completed items counted only once', JSON.stringify(st.history[0]));
              check(st.history[0].durationMs < waitElapsed && st.history[0].durationMs <= 1050,
                'resume: paused/closed time is excluded from session duration and WPM', 'durationMs=' + st.history[0].durationMs + ' pausedWall=' + waitElapsed);

              // beforeunload auto-pause.
              $('btn-practice-start').click();
              check($('practice-item-info').textContent.indexOf('QZ3- 1') === 0, 'unload setup: new QZ3 session starts after completion');
              setVal(inp, 'alpha');
              setVal(inp, 'b');
              window.dispatchEvent(new Event('beforeunload'));
              st = getState();
              check(!!st.pausedSession && st.pausedSession.quizId === 'QZ3' && st.pausedSession.index === 1 && st.pausedSession.itemsDone === 1 && st.pausedSession.itemPrevInput === 'b' &&
                st.pausedSession.stats.typed === 6 && st.pausedSession.stats.correct === 6 && st.history.length === 1 && !hasClass($('practice-paused-banner'), 'hidden') && inp.disabled,
                'unload: beforeunload auto-pauses and saves the latest partial input without recording history', JSON.stringify(st.pausedSession));
              // pagehide auto-pause after resume.
              $('btn-practice-resume').click();
              check(!inp.disabled && inp.value === 'b' && $('practice-item-info').textContent === 'QZ3- 2 \u00b7 Item 2 of 4', 'unload: resume restores partial input before pagehide test', inp.value);
              setVal(inp, 'be');
              window.dispatchEvent(new Event('pagehide'));
              st = getState();
              check(!!st.pausedSession && st.pausedSession.itemPrevInput === 'be' && st.pausedSession.stats.typed === 7 && st.pausedSession.stats.correct === 7 &&
                st.history.length === 1 && !hasClass($('practice-paused-banner'), 'hidden') && inp.disabled,
                'unload: pagehide auto-pauses and saves the newest mid-session input snapshot', JSON.stringify(st.pausedSession));

              // Discard paused session.
              $('btn-practice-resume').click();
              check(!inp.disabled && inp.value === 'be', 'discard setup: resumed pagehide snapshot restores input');
              $('btn-practice-pause').click();
              check(!hasClass($('practice-paused-banner'), 'hidden') && inp.disabled, 'discard setup: manual Pause shows paused banner');
              $('btn-practice-discard').click();
              st = getState();
              check(st.pausedSession === null && st.history.length === 1 && hasClass($('practice-paused-banner'), 'hidden') && inp.disabled && !$('btn-practice-start').disabled && $('btn-practice-pause').disabled &&
                $('practice-queue-info').textContent === 'No active session' && $('practice-item-info').textContent === '' && $('prompt-text').textContent.indexOf('Quick Quiz 3') >= 0 && $('prompt-text').textContent.indexOf('Words only') >= 0,
                'discard: Discard paused session clears the saved snapshot, unlocks controls, and records no history', $('prompt-text').textContent);
              $('toast-root').innerHTML = '';
              checkPartsAndPractice();
              checkEnglishStudyTools();
              finish();
            } catch (e) { fail(e, 'SIX FEATURE ASYNC EXCEPTION'); }
          });
        } catch (e2) { fail(e2, 'SIX FEATURE TIMER EXCEPTION'); }
      }, 1300);
    } catch (e) {
      fail(e, 'SIX FEATURE EXCEPTION');
    }
  }

  function report() {
    var pre = document.createElement('pre');
    pre.id = 'e2e-result';
    pre.textContent = JSON.stringify({ results: results, failures: failures, errors: errors, passed: results.length - failures.length, failed: failures.length });
    document.body.appendChild(pre);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(run, 0); });
  } else {
    setTimeout(run, 0);
  }
}());
