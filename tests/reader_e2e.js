/* Injected only in the disposable browser context created by browser.cjs. */
(function () {
  var results = [], failures = [], errors = [];
  function check(ok, label) {
    results.push({ok: !!ok, label: label});
    if (!ok) { failures.push(label); }
  }
  function id(name) { return document.getElementById(name); }
  function tab(name) { document.querySelector('[data-view="' + name + '"]').click(); }
  function select(name, value) {
    id(name).value = value;
    id(name).dispatchEvent(new Event('change', {bubbles: true}));
  }
  window.addEventListener('error', function (event) { errors.push(event.message); });
  window.addEventListener('load', function () {
    try {
      check(id('stat-total-words').textContent === '899', 'All book memberships load');
      check(!id('view-vocabulary').classList.contains('hidden'), 'The reader opens first');
      check(id('manual-panel').contains(id('quick-word')), 'Entry belongs to Settings');
      select('vocab-quiz-select', 'QZ86');
      var rows = id('vocab-list').querySelectorAll('details');
      check(rows.length === 4 && rows[3].querySelector('strong').textContent === 'zealous', 'Final quiz is in book order');
      rows[3].querySelector('summary').click();
      var links = rows[3].querySelectorAll('.reader-lookups a');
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
      var story = VocaBook.stories.QZ1.text;
      function type(text) {
        id('practice-input').value = text;
        id('practice-input').dispatchEvent(new Event('input', {bubbles:true}));
      }
      check(id('prompt-text').textContent === story && id('prompt-text').querySelectorAll('strong').length === 11, 'One complete story with bold vocabulary');
      type('X');
      type(story.slice(0, 34));
      id('btn-practice-pause').click();
      var saved = JSON.parse(localStorage.getItem('vocatech_data_v2'));
      check(saved.pausedSession.queue.length === 1 && VocaCore.validateAndNormalizeImport(saved, null).ok, 'Paused story is valid saved data');
      id('btn-practice-resume').click();
      check(id('practice-input').value === story.slice(0, 34), 'Partial story resumes');
      type(story);
      saved = JSON.parse(localStorage.getItem('vocatech_data_v2'));
      check(saved.history[0].mode === 'story' && saved.history[0].wordsTyped === story.split(/\s+/).length &&
        !Object.keys(saved.missed).length && !saved.pausedSession, 'Story history and missed words stay separate');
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
    } catch (e) { errors.push(String(e)); failures.push(String(e)); }
    var output = document.createElement('pre');
    output.id = 'e2e-result';
    output.textContent = JSON.stringify({results: results, failures: failures, errors: errors, passed: results.length - failures.length, failed: failures.length});
    document.body.appendChild(output);
  });
}());
