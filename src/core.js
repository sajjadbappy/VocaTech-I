/* VocaTech I core logic - pure data/logic helpers shared by the UI and tests. */
(function (global) {
  'use strict';

  var QUIZ_COUNT = 86;
  var OTHER_QUIZ = 'OTHER';
  var STORAGE_VERSION = 2;
  var APP_NAME = 'VocaTech I';
  var LEGACY_APP_NAME = 'VocaTech';
  var MODES = ['word-sentence', 'words-only', 'definitions', 'sentences-only', 'recall', 'story'];
  var STORY_WORD_ID = 'STORY';
  var THEMES = ['system', 'light', 'dark', 'sepia'];
  var PARTS_OF_SPEECH = ['Noun', 'Pronoun', 'Adjective', 'Verb', 'Adverb', 'Preposition', 'Conjunction', 'Interjection'];

  // Resolve a stored theme preference ('system' | 'light' | 'dark' | 'sepia')
  // to the concrete theme that should be displayed. Unknown values fall back
  // to System Default.
  function resolveTheme(preference, systemPrefersDark) {
    if (preference === 'dark') { return 'dark'; }
    if (preference === 'light') { return 'light'; }
    if (preference === 'sepia') { return 'sepia'; }
    return systemPrefersDark ? 'dark' : 'light';
  }

  var QZ1_STARTERS = [
    { word: 'abash', meaning: 'to make someone feel embarrassed or ashamed', example: 'The sudden applause seemed to abash the shy speaker, who stared at the podium in silence.', usage: 'Her elder cousins abashed her by commenting on her shyness.' },
    { word: 'abate', meaning: 'to lessen in force or intensity', example: 'By midnight the howling wind began to abate, and the shutters stopped rattling.', usage: 'By the weekend, the storms had abated.' },
    { word: 'abdicate', meaning: 'to give up a throne, duty, or responsibility formally', example: 'Rather than face a rebellion, the aging king chose to abdicate and retire to a quiet coastal estate.', usage: 'She abdicated all responsibility for the project.' },
    { word: 'aberration', meaning: 'a temporary departure from what is normal or expected', example: 'The warm spell in December was an aberration that confused the garden\'s early bulbs.', usage: 'I\'m sorry I\'m late - I had a mental aberration and forgot we had a meeting today.' },
    { word: 'abhor', meaning: 'to dislike something intensely', example: 'She abhors the waste of fresh water and refuses to leave the tap running.', usage: 'His opponent abhors the death penalty.' },
    { word: 'abject', meaning: 'extremely bad or severe; without dignity', example: 'After losing his job, he fell into abject poverty and slept in the station.', usage: 'They live in abject poverty.' },
    { word: 'abnegate', meaning: 'to give up or deny oneself something desired', example: 'To finish the novel, he had to abnegate his evening habit of watching television.', usage: 'We would be abnegating our responsibilities.' },
    { word: 'abortive', meaning: 'unsuccessful or cut short before completion', example: 'Their abortive attempt to build a raft ended with two soaked volunteers on the riverbank.', usage: 'He made two abortive attempts on the French throne.' },
    { word: 'abridge', meaning: 'to shorten a text while keeping its main points', example: 'The publisher decided to abridge the long memoir for readers who prefer a shorter edition.', usage: 'The book was abridged for children.' },
    { word: 'absolute', meaning: 'complete and without limits or exceptions', example: 'The captain had absolute authority over the vessel once it left the harbor.', usage: 'His room is an absolute dump!' },
    { word: 'absolve', meaning: 'to clear someone of blame or guilt', example: 'The review board voted to absolve the engineer of any fault in the accident.', usage: 'He was absolved of all wrongdoing.' }
  ];

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isList(value) {
    return Object.prototype.toString.call(value) === '[object Array]';
  }

  function trim(s) {
    return String(s === null || s === undefined ? '' : s).replace(/^\s+|\s+$/g, '');
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function makeId(prefix, len) {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = prefix || '';
    var i;
    for (i = 0; i < (len || 8); i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  function pad2(n) {
    n = String(n);
    return n.length < 2 ? '0' + n : n;
  }

  function quizIdForNumber(n) {
    return 'QZ' + n;
  }

  function quizNumber(quizId) {
    if (quizId === OTHER_QUIZ) { return null; }
    var m = /^QZ(\d+)$/.exec(String(quizId || ''));
    return m ? parseInt(m[1], 10) : null;
  }

  function quizLabel(quizId) {
    if (quizId === OTHER_QUIZ) { return 'Other words'; }
    if (quizId === 'MISSED') { return 'Missed review'; }
    if (quizId === 'MASTERED') { return 'Mastered practice'; }
    if (quizId === 'MISTAKES') { return 'Session mistakes retry'; }
    var n = quizNumber(quizId);
    return n ? 'Quick Quiz ' + n : String(quizId);
  }

  function displayQuizLabel(quizId, state) {
    var names = state && state.settings && state.settings.quizNames;
    var label = quizLabel(quizId);
    return names && names[quizId] ? label + ' · ' + names[quizId] : label;
  }

  function normalizeSessionQuizId(raw) {
    if (raw === 'MISSED') { return 'MISSED'; }
    if (raw === 'MASTERED') { return 'MASTERED'; }
    if (raw === 'MISTAKES') { return 'MISTAKES'; }
    return normalizeQuizKey(raw);
  }

  function wordIdFor(quizId, n) {
    return quizId + '- ' + n;
  }

  function parseWordNumber(id) {
    var m = /-\s*(\d+)\s*$/.exec(String(id || ''));
    return m ? parseInt(m[1], 10) : 0;
  }

  function getQuizIds(state) {
    var ids = [];
    var i;
    for (i = 1; i <= QUIZ_COUNT; i++) { ids.push(quizIdForNumber(i)); }
    if (state && state.quizzes) Object.keys(state.quizzes).filter(function(k){return /^QZ[1-9]\d*$/.test(k) && ids.indexOf(k)<0;}).sort(function(a,b){return quizNumber(a)-quizNumber(b);}).forEach(function(k){ids.push(k);});
    ids.push(OTHER_QUIZ);
    return ids;
  }

  function normalizeQuizKey(raw) {
    if (raw === null || raw === undefined) { return OTHER_QUIZ; }
    var s = trim(raw);
    if (!s) { return OTHER_QUIZ; }
    var upper = s.toUpperCase().replace(/\s+/g, ' ');
    if (upper === 'OTHER' || upper === 'OTHER WORDS' || upper === 'UNASSIGNED' || upper === 'LEGACY') {
      return OTHER_QUIZ;
    }
    var m = /^QZ\s*0*(\d+)$/.exec(upper);
    if (!m) { m = /^QUICK\s+QUIZ\s+0*(\d+)$/.exec(upper); }
    if (!m) { m = /^QUIZ\s+0*(\d+)$/.exec(upper); }
    if (!m && /^\d+$/.test(s)) {
      var only = parseInt(s, 10);
      if (only >= 1 && Number.isSafeInteger(only)) { return quizIdForNumber(only); }
    }
    if (m) {
      var n = parseInt(m[1], 10);
      if (n >= 1 && Number.isSafeInteger(n)) { return quizIdForNumber(n); }
    }
    return OTHER_QUIZ;
  }

  function createEmptyState() {
    var st = {
      version: STORAGE_VERSION,
      quizzes: {},
      history: [],
      missed: {},
      pausedSession: null,
      settings: { currentQuiz: 'QZ1', mode: 'word-sentence', theme: 'system', showPartsOfSpeech: true }
    };
    var ids = getQuizIds();
    var i;
    for (i = 0; i < ids.length; i++) { st.quizzes[ids[i]] = []; }
    return st;
  }

  function createDefaultState() {
    var st = createEmptyState();
    var i, item;
    for (i = 0; i < QZ1_STARTERS.length; i++) {
      item = {
        id: wordIdFor('QZ1', i + 1),
        word: QZ1_STARTERS[i].word,
        meaning: QZ1_STARTERS[i].meaning,
        example: QZ1_STARTERS[i].example,
        usage: QZ1_STARTERS[i].usage,
        variants: [],
        partsOfSpeech: [],
        masteryPasses: 0,
        status: 'active'
      };
      st.quizzes.QZ1.push(item);
    }
    return st;
  }

  // Merge the book by spelling within each quiz. An installed index can be
  // edited or deleted without reappearing on the next load.
  function installBook(state) {
    if (state.settings.bookEdition === 2) { return false; }
    var upgrade = state.settings.bookEdition === 1;
    global.VocaBook.quizzes.forEach(function (words, index) {
      var quizId = quizIdForNumber(index + 1);
      var quiz = state.quizzes[quizId];
      words.forEach(function (word, position) {
        var existing = findWordIndexByWord(quiz, word);
        if (upgrade && (existing < 0 || !quiz[existing].bookNumber)) { return; }
        var item = existing < 0 ? addWord(state, quizId, word).item : quiz[existing];
        item.bookNumber = position + 1;
        var study = global.VocaBook.study[word];
        if (!item.meaning) { item.meaning = study[0]; }
        if (!item.example) { item.example = study[1]; }
      });
      quiz.sort(function (a, b) {
        return (a.bookNumber || Infinity) - (b.bookNumber || Infinity);
      });
    });
    state.settings.bookEdition = 2;
    return true;
  }

  // One-time backfill of blank Quick Quiz 1 starter fields in existing saved
  // data. Saved meanings, examples, and usage sentences are never replaced,
  // and fields cleared later stay cleared once the backfill has run.
  function fillQuickQuiz1StarterFields(state) {
    if (!state || !state.settings || state.settings.qz1SentencesEdition === 1) { return false; }
    state.settings.qz1SentencesEdition = 1;
    var quiz = state.quizzes && state.quizzes.QZ1;
    if (!isList(quiz)) { return true; }
    var starters = {};
    var i, starter, item, word;
    for (i = 0; i < QZ1_STARTERS.length; i++) {
      starters[QZ1_STARTERS[i].word.toLowerCase()] = QZ1_STARTERS[i];
    }
    for (i = 0; i < quiz.length; i++) {
      item = quiz[i];
      if (!item || typeof item !== 'object') { continue; }
      word = trim(item.word).toLowerCase();
      starter = starters[word];
      if (!starter) { continue; }
      if (!trim(item.example)) { item.example = starter.example; }
      if (!trim(item.usage)) { item.usage = starter.usage; }
    }
    return true;
  }

  function dictionaryEntry(word) {
    var entries = global.VocaBook && global.VocaBook.entries;
    var key = trim(word).toLowerCase();
    return entries && has(entries, key) ? entries[key] : null;
  }

  // ---------- Markdown book content helpers ----------
  // Stories are keyed by quiz ID (one memory story per quiz), typing rows by
  // quiz ID and numbered position, and dictionary notes by quiz ID. The index
  // key (quiz number, position) stays separate from saved app word IDs.
  function getBookMeta() {
    var meta = global.VocaBook && global.VocaBook.meta;
    return meta && typeof meta === 'object' ? meta : null;
  }

  function getStory(quizId) {
    var stories = global.VocaBook && global.VocaBook.stories;
    var id = normalizeQuizKey(quizId);
    return stories && has(stories, id) && stories[id] && typeof stories[id] === 'object' ? stories[id] : null;
  }

  function getStoryText(quizId) {
    var story = getStory(quizId);
    if (!story) { return ''; }
    var text = typeof story.text === 'string' ? story.text : '';
    return text || parseStoryMarkdown(story.markdown || '').text;
  }

  function getStoryTypingTarget(quizId) {
    return singleLine(getStoryText(quizId));
  }

  // Return the story prompt pieces used by Story practice: plain typing target
  // (headwords and all) plus bold character ranges for visual emphasis.
  function getStoryPrompt(quizId) {
    var story = getStory(quizId);
    if (!story) { return null; }
    var markdown = typeof story.markdown === 'string' && story.markdown ? story.markdown : getStoryText(quizId);
    var parsed = parseStoryMarkdown(markdown);
    return {
      title: typeof story.title === 'string' ? story.title : '',
      text: singleLine(parsed.text),
      boldRanges: parsed.boldRanges
    };
  }

  // Split the limited Markdown used in memory stories (**bold** target words)
  // into plain text plus bold character ranges for the typing prompt.
  function parseStoryMarkdown(markdown) {
    var parts = String(markdown === null || markdown === undefined ? '' : markdown).split('**');
    var text = '';
    var ranges = [];
    var i, chunk;
    for (i = 0; i < parts.length; i++) {
      chunk = parts[i];
      if (!chunk) { continue; }
      if (i % 2 === 1) {
        ranges.push({ start: text.length, end: text.length + chunk.length });
      }
      text += chunk;
    }
    return { text: text, boldRanges: ranges };
  }

  function getTypingRow(quizId, position) {
    var typing = global.VocaBook && global.VocaBook.typing;
    var rows = typing ? typing[normalizeQuizKey(quizId)] : null;
    var pos = parseInt(position, 10);
    if (!rows || !isList(rows) || isNaN(pos) || pos < 1 || pos > rows.length) { return null; }
    return rows[pos - 1];
  }

  function getTypingRowForItem(item) {
    if (!item || typeof item !== 'object') { return null; }
    if (!Number.isSafeInteger(item.bookNumber)) { return null; }
    var row = getTypingRow(quizIdFromWordId(item.id), item.bookNumber);
    if (!row) { return null; }
    if (trim(row.word).toLowerCase() !== trim(item.word).toLowerCase()) { return null; }
    return row;
  }

  function getTypingSentence(item) {
    if (!item || typeof item !== 'object') { return ''; }
    var row = getTypingRowForItem(item);
    if (row && trim(row.sentence)) { return trim(row.sentence); }
    return trim(item.example);
  }

  function getLookupLinks(item) {
    var row = getTypingRowForItem(item);
    if (!row || !row.links) { return []; }
    var out = [];
    if (row.links.cambridge) { out.push({ label: 'Cambridge', url: row.links.cambridge }); }
    if (row.links.oxford) { out.push({ label: 'Oxford', url: row.links.oxford }); }
    if (row.links.wiktionary) { out.push({ label: 'Wiktionary', url: row.links.wiktionary }); }
    return out;
  }

  function getUsageNotes(quizId) {
    var usage = global.VocaBook && global.VocaBook.usage;
    var notes = usage ? usage[normalizeQuizKey(quizId)] : null;
    return isList(notes) ? notes.slice() : [];
  }

  function quizIdFromWordId(id) {
    var m = /^(.+)-\s*\d+$/.exec(trim(id));
    return m ? normalizeQuizKey(m[1]) : '';
  }

  // Optional alternate spellings accepted only in Recall from clue. Accepts
  // an array or a comma/semicolon/newline separated string. Trims, removes
  // blanks, removes the main spelling, and de-duplicates case-insensitively.
  function normalizeVariants(raw, mainWord) {
    var list = [];
    var i;
    if (Object.prototype.toString.call(raw) === '[object Array]') {
      for (i = 0; i < raw.length; i++) { list.push(raw[i]); }
    } else if (typeof raw === 'string') {
      list = raw.split(/[,;\r\n]+/);
    } else if (raw !== null && raw !== undefined) {
      list.push(raw);
    }
    var mainLower = trim(mainWord).toLowerCase();
    var out = [];
    var seen = {};
    if (mainLower) { seen[':' + mainLower] = true; }
    for (i = 0; i < list.length; i++) {
      var v = trim(list[i]);
      if (!v) { continue; }
      var lower = v.toLowerCase();
      if (seen[':' + lower]) { continue; }
      seen[':' + lower] = true;
      out.push(v);
    }
    return out;
  }

  function normalizePartsOfSpeech(raw) {
    if (!isList(raw)) { return []; }
    return PARTS_OF_SPEECH.filter(function (part) { return raw.indexOf(part) >= 0; });
  }

  // Keep optional study details separate from accepted Recall answers.
  // Omitted fields survive older edit calls. Empty values explicitly clear them.
  function setStudyDetails(item, details) {
    if (!details) { return; }
    ['synonyms', 'antonyms'].forEach(function (key) {
      if (!has(details, key)) { return; }
      var list = normalizeVariants(details[key], item.word);
      if (list.length) { item[key] = list; }
      else { delete item[key]; }
    });
    if (has(details, 'notes')) {
      var notes = trim(details.notes);
      if (notes) { item.notes = notes; }
      else { delete item.notes; }
    }
    if (has(details, 'usage')) {
      var usage = trim(details.usage);
      if (usage) { item.usage = usage; }
      else { delete item.usage; }
    }
  }

  function savedWordNumber(raw, quizId) {
    var id = trim(raw && raw.id);
    var num = parseWordNumber(id);
    return num <= 9007199254740990 && /^[A-Za-z0-9]+-\s*\d+$/.test(id) &&
      normalizeQuizKey(id.split('-')[0]) === quizId ? num : 0;
  }

  function wordText(entry) {
    if (!entry || typeof entry !== 'object') { return ''; }
    if (entry.word !== undefined) { return entry.word; }
    if (entry.term !== undefined) { return entry.term; }
    return entry.text !== undefined ? entry.text : entry.name;
  }

  function normalizeWordItem(raw, quizId, usedNumbers, reserved) {
    var item = {};
    var word = trim(wordText(raw));
    if (!word) { return null; }
    var num = savedWordNumber(raw, quizId);
    if (!num || usedNumbers[num]) {
      num = 1;
      while (usedNumbers[num] || reserved[num]) { num++; }
    }
    usedNumbers[num] = true;
    item.id = wordIdFor(quizId, num);
    item.word = word;
    if (Number.isSafeInteger(raw.bookNumber) && raw.bookNumber > 0) { item.bookNumber = raw.bookNumber; }
    item.meaning = trim(raw.meaning !== undefined ? raw.meaning : (raw.definition !== undefined ? raw.definition : raw.def));
    item.example = trim(raw.example !== undefined ? raw.example : (raw.sentence !== undefined ? raw.sentence : raw.exampleSentence));
    var usage = trim(raw.usage !== undefined ? raw.usage : raw.usageSentence);
    if (usage) { item.usage = usage; }
    item.variants = normalizeVariants(raw.variants !== undefined ? raw.variants : (raw.acceptedSpellings !== undefined ? raw.acceptedSpellings : raw.accepted), item.word);
    item.partsOfSpeech = normalizePartsOfSpeech(raw.partsOfSpeech);
    var passes = parseInt(raw.masteryPasses, 10);
    if (isNaN(passes) || passes < 0) { passes = 0; }
    if (passes > 3) { passes = 3; }
    item.masteryPasses = passes;
    var status = raw.status === 'archived' || raw.archived === true ? 'archived' : 'active';
    if (status === 'archived' && item.masteryPasses < 3) { item.masteryPasses = 3; }
    item.status = status;
    setStudyDetails(item, raw);
    return item;
  }

  function rebuildMissed(state) {
    var missed = {};
    var keys = Object.keys(state.quizzes || {});
    var i, j, q, item, src;
    for (i = 0; i < keys.length; i++) {
      q = state.quizzes[keys[i]];
      if (!q) { continue; }
      for (j = 0; j < q.length; j++) {
        item = q[j];
        if (item.status !== 'active') { continue; }
        src = state.missed && (state.missed[item.id] || state.missed[keys[i] + '::' + item.word]);
        var count = src && parseInt(src.count, 10);
        if (count > 0 && isFinite(count)) {
          missed[item.id] = { quizId: keys[i], wordId: item.id, word: item.word, count: count };
        }
      }
    }
    state.missed = missed;
  }

  function normalizeState(raw) {
    var st = createEmptyState();
    if (!raw || typeof raw !== 'object') { return st; }
    var sourceQuizzes = raw.quizzes || raw.vocabulary || {};
    var isArrayQuizzes = Object.prototype.toString.call(sourceQuizzes) === '[object Array]';
    var keys = isArrayQuizzes ? null : Object.keys(sourceQuizzes);
    var ids = getQuizIds();
    var i, j, quizId, rawQuiz, rawWords, item, used, normalized;
    var quizBuckets = {};
    for (i = 0; i < ids.length; i++) { quizBuckets[ids[i]] = []; }
    if (isArrayQuizzes) {
      for (i = 0; i < sourceQuizzes.length; i++) {
        rawQuiz = sourceQuizzes[i] || {};
        quizId = normalizeQuizKey(rawQuiz.id !== undefined ? rawQuiz.id : (rawQuiz.quizId !== undefined ? rawQuiz.quizId : rawQuiz.quiz));
        rawWords = rawQuiz.words || rawQuiz.items || [];
        if (!quizBuckets[quizId]) { quizBuckets[quizId] = []; st.quizzes[quizId] = []; ids.push(quizId); }
        quizBuckets[quizId] = quizBuckets[quizId].concat(rawWords);
      }
    } else {
      for (i = 0; i < keys.length; i++) {
        quizId = normalizeQuizKey(keys[i]);
        rawQuiz = sourceQuizzes[keys[i]];
        rawWords = Object.prototype.toString.call(rawQuiz) === '[object Array]' ? rawQuiz : (rawQuiz && (rawQuiz.words || rawQuiz.items) || []);
        if (!quizBuckets[quizId]) { quizBuckets[quizId] = []; st.quizzes[quizId] = []; ids.push(quizId); }
        quizBuckets[quizId] = quizBuckets[quizId].concat(rawWords);
      }
    }
    for (i = 0; i < ids.length; i++) {
      quizId = ids[i];
      rawWords = quizBuckets[quizId];
      used = {};
      // An unnumbered legacy entry must not take a later word's saved ID.
      var reserved = {};
      for (j = 0; j < rawWords.length; j++) {
        var number = savedWordNumber(rawWords[j], quizId);
        if (number) { reserved[number] = true; }
      }
      for (j = 0; j < rawWords.length; j++) {
        item = rawWords[j];
        if (typeof item === 'string') { item = { word: item }; }
        if (!item || typeof item !== 'object') { continue; }
        normalized = normalizeWordItem(item, quizId, used, reserved);
        if (normalized) {
          var dup = false;
          var k;
          for (k = 0; k < st.quizzes[quizId].length; k++) {
            if (st.quizzes[quizId][k].word.toLowerCase() === normalized.word.toLowerCase()) { dup = true; break; }
          }
          if (!dup) { st.quizzes[quizId].push(normalized); }
        }
      }
    }
    // history
    if (Object.prototype.toString.call(raw.history) === '[object Array]') {
      for (i = 0; i < raw.history.length; i++) {
        var h = raw.history[i];
        if (!h || typeof h !== 'object') { continue; }
        var rec = {
          id: trim(h.id) || makeId('H', 10),
          timestamp: typeof h.timestamp === 'number' ? h.timestamp : 0,
          date: trim(h.date) || '',
          time: trim(h.time) || '',
          quizId: normalizeSessionQuizId(h.quizId),
          mode: MODES.indexOf(h.mode) >= 0 ? h.mode : 'word-sentence',
          wordsTyped: parseInt(h.wordsTyped, 10) || 0,
          charsTyped: parseInt(h.charsTyped, 10) || 0,
          correctChars: parseInt(h.correctChars, 10) || 0,
          accuracy: Math.round((parseFloat(h.accuracy) || 0) * 10) / 10,
          wpm: parseInt(h.wpm, 10) || 0,
          durationMs: parseInt(h.durationMs, 10) || 0
        };
        if (!rec.date && rec.timestamp) {
          var dd = new Date(rec.timestamp);
          rec.date = formatDate(dd);
          rec.time = formatTime(dd);
        }
        st.history.push(rec);
      }
    }
    if (raw.missed && typeof raw.missed === 'object') {
      st.missed = {};
      var mk = Object.keys(raw.missed);
      for (i = 0; i < mk.length; i++) {
        st.missed[mk[i]] = raw.missed[mk[i]];
      }
    }
    if (raw.settings && typeof raw.settings === 'object') {
      if (raw.settings.bookEdition === 1 || raw.settings.bookEdition === 2) { st.settings.bookEdition = raw.settings.bookEdition; }
      if (raw.settings.qz1SentencesEdition === 1) { st.settings.qz1SentencesEdition = 1; }
      if (raw.settings.currentQuiz) { st.settings.currentQuiz = normalizeQuizKey(raw.settings.currentQuiz); }
      st.settings.mode = MODES.indexOf(raw.settings.mode) >= 0 ? raw.settings.mode : 'word-sentence';
      st.settings.theme = THEMES.indexOf(raw.settings.theme) >= 0 ? raw.settings.theme : 'system';
      if (typeof raw.settings.showPartsOfSpeech === 'boolean') {
        st.settings.showPartsOfSpeech = raw.settings.showPartsOfSpeech;
      }
    }
    st.settings.quizNames = {};
    Object.keys((raw.settings && raw.settings.quizNames) || {}).forEach(function(k){if(st.quizzes[k] && typeof raw.settings.quizNames[k] === "string") st.settings.quizNames[k]=raw.settings.quizNames[k].slice(0,80);});
    if (!st.quizzes[st.settings.currentQuiz]) st.settings.currentQuiz="QZ1";
    rebuildMissed(st);
    st.pausedSession = normalizePausedSession(raw.pausedSession, st);
    return st;
  }

  // Normalize the list of unique words missed during one session.
  function normalizeSessionMistakes(raw, state, storyQuiz) {
    var out = [];
    var seen = {};
    var list = Object.prototype.toString.call(raw) === '[object Array]' ? raw : [];
    var i, e, qid, wid, quiz, idx, key;
    for (i = 0; i < list.length; i++) {
      e = list[i];
      if (!e || typeof e !== 'object') { continue; }
      qid = normalizeQuizKey(e.quizId);
      wid = trim(e.wordId);
      if (wid === STORY_WORD_ID) {
        if (qid !== storyQuiz || !getStory(qid)) { continue; }
        key = qid + '::' + wid;
        if (seen[key]) { continue; }
        seen[key] = true;
        out.push({ quizId: qid, wordId: wid });
        continue;
      }
      if (storyQuiz) { continue; }
      quiz = state && state.quizzes ? state.quizzes[qid] : null;
      if (!quiz) { continue; }
      idx = findWordIndexById(quiz, wid);
      if (idx < 0) { continue; }
      key = qid + '::' + quiz[idx].id;
      if (seen[key]) { continue; }
      seen[key] = true;
      out.push({ quizId: qid, wordId: quiz[idx].id });
    }
    return out;
  }

  // Normalize an auto-saved / paused unfinished practice session. Invalid queue
  // entries (for example, a word deleted while paused) are dropped; if no
  // remaining work is valid, the paused session is discarded.
  function normalizePausedSession(raw, state) {
    if (!raw || typeof raw !== 'object' || !state) { return null; }
    var rawQueue = Object.prototype.toString.call(raw.queue) === '[object Array]' ? raw.queue : [];
    var queue = [];
    var i, e, qid, wid, quiz, idx;
    var oldIndex = parseInt(raw.index, 10);
    if (isNaN(oldIndex) || oldIndex < 0) { oldIndex = 0; }
    var validBefore = 0, sameItem = false;
    var quizId = normalizeSessionQuizId(raw.quizId);
    var mode = MODES.indexOf(raw.mode) >= 0 ? raw.mode : 'word-sentence';
    var allowArchived = raw.allowArchived === true || quizId === 'MASTERED';
    for (i = 0; i < rawQueue.length; i++) {
      e = rawQueue[i];
      if (!e || typeof e !== 'object') { continue; }
      qid = normalizeQuizKey(e.quizId);
      wid = trim(e.wordId);
      if (wid === STORY_WORD_ID) {
        // Story practice has one story item per quiz; the sentinel ID is kept
        // separate from saved word IDs and only valid in Story mode.
        if (mode !== 'story' || !getStory(qid)) { continue; }
        if (i === oldIndex) { sameItem = true; }
        queue.push({ quizId: qid, wordId: STORY_WORD_ID });
        if (i < oldIndex) { validBefore++; }
        continue;
      }
      if (mode === 'story') { continue; }
      quiz = state.quizzes ? state.quizzes[qid] : null;
      if (!quiz) { continue; }
      idx = findWordIndexById(quiz, wid);
      if (idx < 0) { continue; }
      if (i >= oldIndex && (quiz[idx].status === 'archived') !== allowArchived) { continue; }
      if (i === oldIndex) { sameItem = true; }
      queue.push({ quizId: qid, wordId: quiz[idx].id });
      if (i < oldIndex) { validBefore++; }
    }
    if (!queue.length || validBefore >= queue.length) { return null; }
    if (mode === 'story') {
      if (rawQueue.length !== 1 || queue[0].wordId !== STORY_WORD_ID) { return null; }
      quizId = queue[0].quizId;
    }
    var statsRaw = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
    var stats = {};
    var statNames = ['typed', 'correct', 'errors'];
    var n;
    for (i = 0; i < statNames.length; i++) {
      n = parseInt(statsRaw[statNames[i]], 10);
      stats[statNames[i]] = (!isNaN(n) && n > 0) ? n : 0;
    }
    var itemsDone = parseInt(raw.itemsDone, 10);
    if (isNaN(itemsDone) || itemsDone < 0 || mode === 'story') { itemsDone = 0; }
    // A completed word may have been deleted since its keystrokes were counted.
    var elapsedMs = parseFloat(raw.elapsedMs);
    if (isNaN(elapsedMs) || elapsedMs < 0) { elapsedMs = 0; }
    elapsedMs = Math.round(elapsedMs);
    var label = trim(raw.label) || quizLabel(quizId);
    return {
      queue: queue,
      index: validBefore,
      quizId: quizId,
      mode: mode,
      label: label,
      stats: stats,
      itemsDone: itemsDone,
      elapsedMs: elapsedMs,
      itemPrevInput: sameItem && typeof raw.itemPrevInput === 'string' ? raw.itemPrevInput : '',
      // Pre-story snapshots used the editable example. Finish that partial
      // prompt before switching to the new sentence table.
      storySentences: raw.storySentences === true || !sameItem || !raw.itemPrevInput,
      itemHadMistake: sameItem && !!raw.itemHadMistake,
      itemMistakeRecorded: sameItem && !!raw.itemMistakeRecorded,
      mistakes: normalizeSessionMistakes(raw.mistakes, state, mode === 'story' ? quizId : null),
      allowArchived: allowArchived,
      preserveMissed: raw.preserveMissed === true || quizId === 'MISTAKES'
    };
  }

  function nextWordNumber(quiz) {
    var max = quiz.reservedNumber || 0;
    var i, n;
    for (i = 0; i < quiz.length; i++) {
      n = parseWordNumber(quiz[i].id);
      if (n > max) { max = n; }
    }
    return max + 1;
  }

  function findWordIndexByWord(quiz, word) {
    var lower = trim(word).toLowerCase();
    var i;
    for (i = 0; i < quiz.length; i++) {
      if (trim(quiz[i].word).toLowerCase() === lower) { return i; }
    }
    return -1;
  }

  function findWordIndexById(quiz, id) {
    var i;
    for (i = 0; i < quiz.length; i++) {
      if (quiz[i].id === id) { return i; }
    }
    return -1;
  }

  function addWord(state, quizId, word, meaning, example, variants, partsOfSpeech, details) {
    quizId = normalizeQuizKey(quizId);
    if (!state.quizzes[quizId]) { state.quizzes[quizId] = []; }
    var quiz = state.quizzes[quizId];
    var w = trim(word);
    if (!w) { return { ok: false, reason: 'empty', message: 'Enter a word first.' }; }
    if (findWordIndexByWord(quiz, w) >= 0) {
      return { ok: false, reason: 'duplicate', message: 'Duplicate word in ' + quizLabel(quizId) + ': ' + w };
    }
    var num = nextWordNumber(quiz);
    var item = {
      id: wordIdFor(quizId, num),
      word: w,
      meaning: trim(meaning),
      example: trim(example),
      variants: normalizeVariants(variants, w),
      partsOfSpeech: normalizePartsOfSpeech(partsOfSpeech),
      masteryPasses: 0,
      status: 'active'
    };
    setStudyDetails(item, details);
    quiz.push(item);
    return { ok: true, item: item, quizId: quizId };
  }

  function editWord(state, quizId, wordId, word, meaning, example, variants, partsOfSpeech, details) {
    quizId = normalizeQuizKey(quizId);
    var quiz = state.quizzes[quizId];
    if (!quiz) { return { ok: false, message: 'Quiz not found.' }; }
    var idx = findWordIndexById(quiz, wordId);
    if (idx < 0) { return { ok: false, message: 'Word not found.' }; }
    var w = trim(word);
    if (!w) { return { ok: false, message: 'Word cannot be empty.' }; }
    var lower = w.toLowerCase();
    var i;
    for (i = 0; i < quiz.length; i++) {
      if (i !== idx && trim(quiz[i].word).toLowerCase() === lower) {
        return { ok: false, message: 'Duplicate word in ' + quizLabel(quizId) + ': ' + w };
      }
    }
    var paused = state.pausedSession;
    var current = paused && paused.queue[paused.index];
    var editingCurrent = current && current.quizId === quizId && current.wordId === wordId;
    var oldTarget = editingCurrent && getTypingTarget(quiz[idx], paused.mode, paused.storySentences);
    quiz[idx].word = w;
    quiz[idx].meaning = trim(meaning);
    quiz[idx].example = trim(example);
    quiz[idx].variants = normalizeVariants(variants !== undefined ? variants : quiz[idx].variants, w);
    if (partsOfSpeech !== undefined) { quiz[idx].partsOfSpeech = normalizePartsOfSpeech(partsOfSpeech); }
    setStudyDetails(quiz[idx], details);
    if (state.missed[wordId]) { state.missed[wordId].word = w; }
    if (editingCurrent && getTypingTarget(quiz[idx], paused.mode, paused.storySentences) !== oldTarget) {
      paused.itemPrevInput = '';
      if (paused.label.indexOf('Single word: ') === 0) { paused.label = 'Single word: ' + w; }
    }
    return { ok: true, item: quiz[idx] };
  }

  function parseBulkEntries(text) {
    var entries = [];
    var lines = String(text || '').split(/\r?\n/);
    var i, j, line, parts, words, w;
    for (i = 0; i < lines.length; i++) {
      line = trim(lines[i]);
      if (!line) { continue; }
      if (line.indexOf('|') >= 0) {
        parts = line.split('|');
        entries.push({
          word: trim(parts[0]),
          meaning: trim(parts[1] || ''),
          example: trim(parts.slice(2).join('|'))
        });
      } else if (line.indexOf(',') >= 0) {
        words = line.split(',');
        for (j = 0; j < words.length; j++) {
          w = trim(words[j]);
          if (w) { entries.push({ word: w, meaning: '', example: '' }); }
        }
      } else {
        entries.push({ word: line, meaning: '', example: '' });
      }
    }
    return entries;
  }

  function previewBulk(state, quizId, text) {
    quizId = normalizeQuizKey(quizId);
    var seen = {};
    var plan = { quizId: quizId, rows: parseBulkEntries(text), ready: 0, incomplete: 0, duplicates: [], empty: 0 };
    (state.quizzes[quizId] || []).forEach(function (item) {
      seen[':' + item.word.toLowerCase()] = 'saved';
    });
    plan.rows.forEach(function (row) {
      var key = ':' + row.word.toLowerCase();
      if (!row.word) {
        row.issue = 'missing-word';
        plan.empty++;
      } else if (seen[key]) {
        row.issue = seen[key];
        plan.duplicates.push(row.word);
      } else {
        seen[key] = 'repeated';
        plan.ready++;
        if (!row.meaning || !row.example) { plan.incomplete++; }
      }
    });
    return plan;
  }

  function bulkAdd(state, quizId, text) {
    var plan = previewBulk(state, quizId, text);
    var added = [];
    plan.rows.forEach(function (row) {
      if (row.issue) { return; }
      var res = addWord(state, plan.quizId, row.word, row.meaning, row.example);
      if (res.ok) { added.push(res.item); }
    });
    return { ok: true, parsed: plan.rows.length, added: added, duplicates: plan.duplicates, empty: plan.empty, quizId: plan.quizId };
  }

  // ---------- Mastery ----------
  function getMasteryTarget(item) {
    return getTypingTarget(item, 'word-sentence');
  }

  function masterySubmit(state, quizId, wordId, input, hadTypo) {
    quizId = normalizeQuizKey(quizId);
    var quiz = state.quizzes[quizId];
    if (!quiz) { return { ok: false, message: 'Quiz not found.' }; }
    var idx = findWordIndexById(quiz, wordId);
    if (idx < 0) { return { ok: false, message: 'Word not found.' }; }
    var item = quiz[idx];
    if (item.status === 'archived') {
      return { ok: false, message: 'This word is already in the Mastered Archive.', archived: true };
    }
    var target = getMasteryTarget(item);
    var clean = (input === target) && !hadTypo;
    if (!clean) {
      return {
        ok: true, pass: false, passes: item.masteryPasses, archived: false, item: item,
        message: input === target ? 'Typo detected during the attempt - no pass earned. Try again cleanly.' : 'Exact match required - no pass earned. Try again.'
      };
    }
    item.masteryPasses = (item.masteryPasses || 0) + 1;
    var archived = false;
    if (item.masteryPasses >= 3) {
      item.masteryPasses = 3;
      item.status = 'archived';
      delete state.missed[item.id];
      state.pausedSession = normalizePausedSession(state.pausedSession, state);
      archived = true;
    }
    return {
      ok: true, pass: true, passes: item.masteryPasses, archived: archived, item: item,
      message: archived ? 'Third clean pass - moved to Mastered Archive.' : 'Clean pass! ' + item.masteryPasses + '/3'
    };
  }

  function restoreWord(state, quizId, wordId) {
    quizId = normalizeQuizKey(quizId);
    var quiz = state.quizzes[quizId];
    if (!quiz) { return { ok: false, message: 'Quiz not found.' }; }
    var idx = findWordIndexById(quiz, wordId);
    if (idx < 0) { return { ok: false, message: 'Word not found.' }; }
    quiz[idx].status = 'active';
    quiz[idx].masteryPasses = 0;
    state.pausedSession = normalizePausedSession(state.pausedSession, state);
    return { ok: true, item: quiz[idx], quizId: quizId };
  }

  // ---------- Permanent word deletion / statistics reset ----------
  function deleteWord(state, quizId, wordId) {
    quizId = normalizeQuizKey(quizId);
    var quiz = state.quizzes[quizId];
    if (!quiz) { return { ok: false, message: 'Quiz not found.' }; }
    var idx = findWordIndexById(quiz, wordId);
    if (idx < 0) { return { ok: false, message: 'Word not found.' }; }
    var item = quiz[idx];
    var hadMissed = !!(state.missed && state.missed[item.id]);
    var missedCount = hadMissed ? (state.missed[item.id].count || 0) : 0;
    var removed = {
      id: item.id,
      word: item.word,
      meaning: item.meaning,
      example: item.example,
      usage: item.usage,
      status: item.status,
      masteryPasses: item.masteryPasses
    };
    // Remove the word itself; remaining words keep their existing IDs.
    quiz.splice(idx, 1);
    // Remove the word's associated missed-word tracking record (including any
    // older qz::word key that might still exist in memory).
    if (state.missed && typeof state.missed === 'object') {
      delete state.missed[item.id];
      var legacyMissedKey = quizId + '::' + item.word;
      if (state.missed[legacyMissedKey]) { delete state.missed[legacyMissedKey]; }
    }
    state.pausedSession = normalizePausedSession(state.pausedSession, state);
    return { ok: true, item: removed, quizId: quizId, hadMissed: hadMissed, missedCount: missedCount };
  }

  function clearStats(state) {
    var sessions = Object.prototype.toString.call(state.history) === '[object Array]' ? state.history.length : 0;
    var missedWords = state.missed && typeof state.missed === 'object' ? Object.keys(state.missed).length : 0;
    var missedCounts = 0;
    var i, keys;
    if (missedWords && state.missed) {
      keys = Object.keys(state.missed);
      for (i = 0; i < keys.length; i++) {
        missedCounts += (state.missed[keys[i]] && state.missed[keys[i]].count) || 0;
      }
    }
    // A paused session also contains statistics that would reappear on resume.
    // Quizzes (words, IDs, meanings, examples, mastery passes, archive status) and
    // preferences (settings: theme, current quiz, practice mode) are untouched.
    state.history = [];
    state.missed = {};
    state.pausedSession = null;
    return { ok: true, sessions: sessions, missedWords: missedWords, missedCounts: missedCounts };
  }

  function getArchivedByQuiz(state) {
    var groups = [];
    var ids = getQuizIds(state);
    var i, j, quiz, item, group;
    for (i = 0; i < ids.length; i++) {
      quiz = state.quizzes[ids[i]] || [];
      group = { quizId: ids[i], label: displayQuizLabel(ids[i], state), items: [] };
      for (j = 0; j < quiz.length; j++) {
        item = quiz[j];
        if (item.status === 'archived') { group.items.push(item); }
      }
      group.items.sort(function (a, b) {
        return parseWordNumber(a.id) - parseWordNumber(b.id);
      });
      if (group.items.length > 0) { groups.push(group); }
    }
    return groups;
  }

  // ---------- Search, missing fields, recall variants, mastered practice ----------
  function hasMeaning(item) {
    return !!(item && trim(item.meaning));
  }

  function hasExample(item) {
    return !!(item && trim(item.example));
  }

  function isMissingField(item, field) {
    if (!item) { return false; }
    if (field === 'meaning') { return !hasMeaning(item); }
    if (field === 'example') { return !hasExample(item); }
    return false;
  }

  // Search every saved word (active and mastered) across all quizzes. With no
  // query and no filters selected, returns an empty list.
  function searchWords(state, query, options) {
    options = options || {};
    var q = trim(query).toLowerCase();
    var qCompact = q.replace(/[^a-z0-9]+/g, '');
    var fullId = /^(qz\d+|other)\s*-\s*(\d+)$/.exec(q);
    var missingMeaning = !!options.missingMeaning;
    var missingExample = !!options.missingExample;
    var out = [];
    var part = options.partOfSpeech;
    var mastery = options.mastery;
    if (!q && !missingMeaning && !missingExample && !options.quizId && !part && !mastery) { return out; }
    var ids = getQuizIds(state);
    var i, j, quizId, quiz, item, hay, idCompact, variants;
    for (i = 0; i < ids.length; i++) {
      quizId = ids[i];
      if (options.quizId && options.quizId !== quizId) { continue; }
      quiz = (state.quizzes && state.quizzes[quizId]) || [];
      for (j = 0; j < quiz.length; j++) {
        item = quiz[j];
        if (missingMeaning && hasMeaning(item)) { continue; }
        if (missingExample && hasExample(item)) { continue; }
        var entry = dictionaryEntry(item.word);
        var parts = (item.partsOfSpeech || []).slice();
        if (entry) {
          entry.parts.forEach(function (partName) {
            if (parts.indexOf(partName) < 0) { parts.push(partName); }
          });
        }
        if (part && (part === 'none' ? parts.length : parts.indexOf(part) < 0)) { continue; }
        if (mastery === 'active' || mastery === 'archived') {
          if (item.status !== mastery) { continue; }
        } else if (mastery && (item.status !== 'active' || String(item.masteryPasses || 0) !== mastery)) {
          continue;
        }
        if (fullId) {
          if (item.id.toLowerCase() !== wordIdFor(fullId[1], fullId[2])) { continue; }
        } else if (q) {
          variants = item.variants || [];
          hay = [item.word || '', item.meaning || '', item.usage || '', item.id || '', item.notes || '']
            .concat(variants, item.synonyms || [], item.antonyms || [], entry ? entry.synonyms : [], entry ? entry.antonyms : []).join('\n').toLowerCase();
          idCompact = String(item.id || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
          if (hay.indexOf(q) < 0 && !(qCompact && idCompact.indexOf(qCompact) >= 0)) { continue; }
        }
        out.push({
          quizId: quizId,
          quizLabel: displayQuizLabel(quizId, state),
          wordId: item.id,
          id: item.id,
          word: item.word,
          meaning: item.meaning,
          example: item.example,
          usage: item.usage || '',
          variants: (item.variants || []).slice(),
          partsOfSpeech: (item.partsOfSpeech || []).slice(),
          synonyms: (item.synonyms || []).slice(),
          antonyms: (item.antonyms || []).slice(),
          notes: item.notes || '',
          status: item.status,
          masteryPasses: item.masteryPasses || 0,
          missingMeaning: !hasMeaning(item),
          missingExample: !hasExample(item)
        });
      }
    }
    return out;
  }

  function getMissingWords(state, field) {
    if (field !== 'meaning' && field !== 'example') { return []; }
    return searchWords(state, '', {
      missingMeaning: field === 'meaning',
      missingExample: field === 'example'
    });
  }

  // Recall accepts the main spelling or any saved accepted spelling, ignoring
  // case and surrounding spaces. Exact-match typing modes never use this.
  function isRecallAnswerCorrect(item, input) {
    if (!item) { return false; }
    var answer = trim(input).toLowerCase();
    if (!answer) { return false; }
    if (answer === trim(item.word).toLowerCase()) { return true; }
    var variants = item.variants || [];
    var i;
    for (i = 0; i < variants.length; i++) {
      if (answer === trim(variants[i]).toLowerCase()) { return true; }
    }
    return false;
  }

  // Queue of archived words for a quiz, or all quizzes when quizId is null/'ALL'.
  // Practising these words never changes their archived status or mastery passes.
  function getMasteredPracticeQueue(state, quizId) {
    var filter = null;
    if (quizId && quizId !== 'ALL') { filter = normalizeQuizKey(quizId); }
    var ids = getQuizIds(state);
    var queue = [];
    var i, j, quizIdLoop, quiz, item;
    for (i = 0; i < ids.length; i++) {
      quizIdLoop = ids[i];
      if (filter && quizIdLoop !== filter) { continue; }
      quiz = (state.quizzes && state.quizzes[quizIdLoop]) || [];
      for (j = 0; j < quiz.length; j++) {
        item = quiz[j];
        if (item.status === 'archived') {
          queue.push({ quizId: quizIdLoop, wordId: item.id });
        }
      }
    }
    return queue;
  }

  // ---------- Practice text helpers ----------
  // Enter submits a response and Tab moves focus. Keep the original saved
  // text for editing and export, but use ordinary spaces in typing prompts.
  function singleLine(text) {
    return text.replace(/[ \t]*[\r\n\t]+[ \t\r\n]*/g, ' ');
  }

  function getDisplayText(item, mode) {
    if (mode === 'recall') { return item.meaning || item.example || item.word; }
    return getTypingTarget(item, mode);
  }

  function getTypingTarget(item, mode, storySentences) {
    if (mode === 'story') { return item.text || ''; }
    if (mode === 'words-only' || mode === 'recall') { return singleLine(item.word); }
    if (mode === 'definitions') { return singleLine(item.meaning || item.word); }
    var sentence = storySentences === false ? item.example : getTypingSentence(item);
    if (mode === 'sentences-only') { return singleLine(sentence || item.word); }
    return singleLine(sentence ? item.word + ' ' + sentence : item.word);
  }

  function applyTypingInput(stats, prevInput, newInput, target) {
    // stats: { typed, correct, errors } mutated in place. Returns delta info.
    var prev = String(prevInput || '');
    var next = String(newInput || '');
    var i, deltaTyped = 0, deltaCorrect = 0;
    // Ignore unchanged text on both sides of a selection or cursor edit.
    // Removing text does not refund an earlier error or add a keystroke.
    var start = 0, oldEnd = prev.length, end = next.length;
    while (start < oldEnd && start < end && prev.charAt(start) === next.charAt(start)) { start++; }
    while (oldEnd > start && end > start && prev.charAt(oldEnd - 1) === next.charAt(end - 1)) {
      oldEnd--;
      end--;
    }
    for (i = start; i < end; i++) {
      deltaTyped++;
      if (i < target.length && next.charAt(i) === target.charAt(i)) { deltaCorrect++; }
      else { stats.errors = (stats.errors || 0) + 1; }
    }
    stats.typed = (stats.typed || 0) + deltaTyped;
    stats.correct = (stats.correct || 0) + deltaCorrect;
    return {
      deltaTyped: deltaTyped,
      deltaCorrect: deltaCorrect,
      hadMistake: next !== target.slice(0, next.length)
    };
  }

  function accuracyFromStats(stats) {
    if (!stats || !stats.typed) { return 100; }
    // One decimal so a corrected typo is always visible (never rounds up to 100%).
    var rounded = Math.round((stats.correct / stats.typed) * 1000) / 10;
    return stats.correct < stats.typed ? Math.min(99.9, rounded) : 100;
  }

  function computeWpm(charsTyped, durationMs) {
    if (!charsTyped || !durationMs || durationMs < 1) { return 0; }
    var minutes = durationMs / 60000;
    return Math.max(0, Math.round((charsTyped / 5) / minutes));
  }

  // ---------- Dates & statistics ----------
  function formatDate(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatTime(d) {
    d = d || new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  // 12-hour display clock (used only for the UI; stored history times stay 24-hour).
  function formatClock12(d) {
    d = d || new Date();
    var h = d.getHours();
    var suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) { h = 12; }
    return h + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + ' ' + suffix;
  }

  function isoNow() {
    var d = new Date();
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) + 'T' +
      pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ':' + pad2(d.getUTCSeconds()) + 'Z';
  }

  function parseDate(dateStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
    if (!m) { return null; }
    return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  }

  function addDays(date, days) {
    var d = new Date(date.getTime());
    d.setDate(d.getDate() + days);
    return d;
  }

  function daysBetween(a, b) {
    var da = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
    var db = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
    return Math.round((db - da) / 86400000);
  }

  function monthMatrix(year, month) {
    // month: 0-11. Returns array of 42 cell objects {dateStr, day, inMonth}.
    var first = new Date(year, month, 1);
    var startOffset = first.getDay(); // Sunday = 0
    var start = new Date(year, month, 1 - startOffset);
    var cells = [];
    var i, d;
    for (i = 0; i < 42; i++) {
      d = addDays(start, i);
      cells.push({
        dateStr: formatDate(d),
        day: d.getDate(),
        inMonth: d.getMonth() === month,
        year: d.getFullYear(),
        month: d.getMonth()
      });
    }
    return cells;
  }

  function recordSession(state, quizId, mode, wordsTyped, stats, durationMs) {
    var d = new Date();
    var charsTyped = stats.typed || 0;
    var correctChars = stats.correct || 0;
    var rec = {
      id: makeId('H', 10) + d.getTime().toString(36),
      timestamp: d.getTime(),
      date: formatDate(d),
      time: formatTime(d),
      quizId: normalizeSessionQuizId(quizId),
      mode: MODES.indexOf(mode) >= 0 ? mode : 'word-sentence',
      wordsTyped: wordsTyped,
      charsTyped: charsTyped,
      correctChars: correctChars,
      accuracy: accuracyFromStats(stats),
      wpm: computeWpm(charsTyped, durationMs),
      durationMs: durationMs
    };
    state.history.push(rec);
    return rec;
  }

  function getDailyStats(history) {
    var map = {};
    var i, rec, day;
    for (i = 0; i < history.length; i++) {
      rec = history[i];
      if (!parseDate(rec.date)) { continue; }
      if (!map[rec.date]) {
        map[rec.date] = { date: rec.date, wordsTyped: 0, sessions: 0, charsTyped: 0, correctChars: 0, accuracy: 0, wpmSum: 0, wpmCount: 0, durationMs: 0 };
      }
      day = map[rec.date];
      day.wordsTyped += rec.wordsTyped || 0;
      day.sessions += 1;
      day.charsTyped += rec.charsTyped || 0;
      day.correctChars += rec.correctChars || 0;
      day.wpmSum += rec.wpm || 0;
      day.wpmCount += 1;
      day.durationMs += rec.durationMs || 0;
    }
    var keys = Object.keys(map);
    for (i = 0; i < keys.length; i++) {
      day = map[keys[i]];
      day.accuracy = day.charsTyped > 0 ? accuracyFromStats({ typed: day.charsTyped, correct: day.correctChars }) : 0;
      day.avgWpm = day.wpmCount > 0 ? Math.round(day.wpmSum / day.wpmCount) : 0;
    }
    return map;
  }

  function getOverallStats(state) {
    var ids = getQuizIds(state);
    var i, j, q, item, totalWords = 0, activeWords = 0, masteredWords = 0, remainingPasses = 0;
    for (i = 0; i < ids.length; i++) {
      q = state.quizzes[ids[i]] || [];
      for (j = 0; j < q.length; j++) {
        item = q[j];
        totalWords++;
        if (item.status === 'archived') { masteredWords++; }
        else {
          activeWords++;
          remainingPasses += Math.max(0, 3 - (item.masteryPasses || 0));
        }
      }
    }
    var history = state.history || [];
    var charsTyped = 0, correctChars = 0, wordsTyped = 0, wpmWeighted = 0, wpmChars = 0;
    for (i = 0; i < history.length; i++) {
      charsTyped += history[i].charsTyped || 0;
      correctChars += history[i].correctChars || 0;
      wordsTyped += history[i].wordsTyped || 0;
      wpmWeighted += (history[i].wpm || 0) * (history[i].charsTyped || 0);
      wpmChars += history[i].charsTyped || 0;
    }
    var daily = getDailyStats(history);
    var today = formatDate(new Date());
    var streak = 0;
    var cursor = new Date();
    if (!daily[today]) { cursor = addDays(cursor, -1); }
    while (daily[formatDate(cursor)]) {
      streak++;
      cursor = addDays(cursor, -1);
    }
    return {
      totalWords: totalWords,
      activeWords: activeWords,
      masteredWords: masteredWords,
      otherWords: (state.quizzes[OTHER_QUIZ] || []).length,
      remainingPasses: remainingPasses,
      avgAccuracy: charsTyped > 0 ? accuracyFromStats({ typed: charsTyped, correct: correctChars }) : 0,
      avgWpm: wpmChars > 0 ? Math.round(wpmWeighted / wpmChars) : 0,
      totalWordsTyped: wordsTyped,
      totalSessions: history.length,
      todayWords: daily[today] ? daily[today].wordsTyped : 0,
      streakDays: streak,
      daily: daily
    };
  }

  function getLastNDays(daily, n, endDate) {
    var end = endDate || new Date();
    var out = [];
    var i, d, key, day;
    for (i = n - 1; i >= 0; i--) {
      d = addDays(end, -i);
      key = formatDate(d);
      day = daily[key];
      out.push({
        date: key,
        label: (d.getMonth() + 1) + '/' + d.getDate(),
        wordsTyped: day ? day.wordsTyped : 0,
        accuracy: day && day.charsTyped > 0 ? day.accuracy : null,
        sessions: day ? day.sessions : 0,
        charsTyped: day ? day.charsTyped : 0
      });
    }
    return out;
  }

  function linearRegression(values) {
    // values in chronological order, y = a + b*x
    var n = values.length;
    if (n < 2) { return { slope: 0, intercept: values[0] || 0 }; }
    var sumX = 0, sumY = 0, sumXY = 0, sumXX = 0, i;
    for (i = 0; i < n; i++) {
      sumX += i;
      sumY += values[i];
      sumXY += i * values[i];
      sumXX += i * i;
    }
    var denom = (n * sumXX - sumX * sumX);
    var slope = denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
    var intercept = (sumY - slope * sumX) / n;
    return { slope: slope, intercept: intercept };
  }

  function getPrediction(state) {
    var overall = getOverallStats(state);
    var today = new Date();
    var last7 = getLastNDays(overall.daily, 7, today);
    var sum7 = 0, activeDays = 0, i;
    var wordsSeries = [];
    for (i = 0; i < last7.length; i++) {
      sum7 += last7[i].wordsTyped;
      if (last7[i].wordsTyped > 0) { activeDays++; }
      wordsSeries.push(last7[i].wordsTyped);
    }
    var avgPerDay = sum7 / 7;
    var reg = linearRegression(wordsSeries);
    var labels14 = getLastNDays(overall.daily, 14, today);
    var series14 = [];
    for (i = 0; i < labels14.length; i++) { series14.push(labels14[i].wordsTyped); }
    var reg14 = linearRegression(series14);
    var forecastNext7 = 0;
    for (i = series14.length; i < series14.length + 7; i++) {
      var f = reg14.intercept + reg14.slope * i;
      forecastNext7 += Math.max(0, f);
    }
    var result = {
      avgPerDay7: Math.round(avgPerDay * 10) / 10,
      activeDaysLast7: activeDays,
      activeWords: overall.activeWords,
      remainingPasses: overall.remainingPasses,
      trendSlope14: Math.round(reg14.slope * 10) / 10,
      forecastNext7: Math.round(forecastNext7),
      daysToTypeActiveOnce: null,
      daysToMasterAll: null,
      etaMasteryDate: null,
      note: ''
    };
    if (avgPerDay >= 0.1) {
      result.daysToTypeActiveOnce = Math.max(1, Math.ceil(overall.activeWords / avgPerDay));
      // wordsTyped counts words typed; mastery requires 3 clean passes per word, each pass types the word.
      result.daysToMasterAll = Math.max(1, Math.ceil(overall.remainingPasses / avgPerDay));
      result.etaMasteryDate = formatDate(addDays(today, result.daysToMasterAll));
    } else {
      result.note = 'Not enough recent activity for a prediction yet. Complete a practice session to start the forecast.';
    }
    return result;
  }

  // ---------- Backup / restore ----------
  function exportBackupObject(state) {
    return {
      app: APP_NAME,
      format: 'vocatech-backup',
      version: STORAGE_VERSION,
      exportedAt: isoNow(),
      data: clone(state)
    };
  }

  // Validate lists before normalizing. Treating a flat vocabulary list as
  // quiz groups would silently turn every word into an empty quiz.
  function readBackupQuizzes(raw) {
    var groups = raw.quizzes !== undefined ? raw.quizzes : raw.vocabulary;
    var quizzes = {};
    var i, keys, group, bucket, quizKey;

    function addEntry(entry, key) {
      var word = typeof entry === 'string' ? entry : wordText(entry);
      if (typeof word !== 'string' || !trim(word)) { return false; }
      var id = normalizeQuizKey(key);
      if (!quizzes[id]) { quizzes[id] = []; }
      quizzes[id].push(entry);
      return true;
    }

    function addList(list, key, flat) {
      if (!isList(list)) { return false; }
      var id = normalizeQuizKey(key);
      if (!flat && !quizzes[id]) { quizzes[id] = []; }
      for (var j = 0; j < list.length; j++) {
        if (!addEntry(list[j], flat ? legacyQuizKey(list[j]) : key)) { return false; }
      }
      return true;
    }

    if (isList(groups)) {
      for (i = 0; i < groups.length; i++) {
        group = groups[i];
        if (group && (has(group, 'words') || has(group, 'items'))) {
          quizKey = group.id !== undefined ? group.id : legacyQuizKey(group);
          if (!addList(has(group, 'words') ? group.words : group.items, quizKey, false)) { return null; }
        } else if (raw.quizzes !== undefined || !addEntry(group, legacyQuizKey(group))) {
          return null;
        }
      }
    } else if (groups && typeof groups === 'object') {
      keys = Object.keys(groups);
      for (i = 0; i < keys.length; i++) {
        bucket = groups[keys[i]];
        if (bucket && !isList(bucket)) { bucket = has(bucket, 'words') ? bucket.words : bucket.items; }
        if (!addList(bucket, keys[i], false)) { return null; }
      }
    } else if (groups === undefined) {
      var flat = isList(raw) ? raw : (raw.words || raw.items || raw.entries);
      if (flat && !isList(flat) && flat.items) { flat = flat.items; }
      if (flat !== undefined && !addList(flat, null, true)) { return null; }
    } else {
      return null;
    }
    return quizzes;
  }

  function legacyQuizKey(entry) {
    if (!entry || typeof entry !== 'object') { return OTHER_QUIZ; }
    if (entry.quizId !== undefined) { return entry.quizId; }
    if (entry.quiz !== undefined) { return entry.quiz; }
    return entry.list !== undefined ? entry.list : entry.category;
  }

  function recoverRecycleIntoState(st, raw) {
    var recovered = 0, skipped = 0;
    var bins = [raw.recycleBin, raw.recycle_bin, raw.trash, raw.deleted, raw.deletedWords, raw.bin];
    var i, j, bin, list, e, word, quizKey, res;
    for (i = 0; i < bins.length; i++) {
      bin = bins[i];
      if (!bin) { continue; }
      list = Object.prototype.toString.call(bin) === '[object Array]' ? bin : (bin.items || []);
      if (Object.prototype.toString.call(list) !== '[object Array]') { continue; }
      for (j = 0; j < list.length; j++) {
        e = list[j];
        if (typeof e === 'string') {
          word = trim(e);
          if (!word) { continue; }
          res = addWord(st, OTHER_QUIZ, word, '', '');
          if (res.ok) { recovered++; } else { skipped++; }
          continue;
        }
        if (!e || typeof e !== 'object') { continue; }
        word = trim(wordText(e));
        if (!word) { continue; }
        quizKey = legacyQuizKey(e);
        res = addWord(st, normalizeQuizKey(quizKey), word, trim(e.meaning !== undefined ? e.meaning : (e.definition !== undefined ? e.definition : e.def)), trim(e.example !== undefined ? e.example : (e.sentence !== undefined ? e.sentence : e.exampleSentence)));
        if (res.ok) { recovered++; } else { skipped++; }
      }
    }
    return { recovered: recovered, skipped: skipped };
  }

  // Reject damaged v2 records before normalization can silently discard data.
  // Missing optional fields from earlier releases are valid.
  function checkBackupRecords(data, quizzes) {
    var ids = Object.keys(quizzes);
    var i, j, k, item, field, value, seen, num;
    var lists = ['variants', 'synonyms', 'antonyms', 'partsOfSpeech'];
    var texts = ['meaning', 'example', 'usage', 'notes'];
    for (i = 0; i < ids.length; i++) {
      seen = {};
      for (j = 0; j < quizzes[ids[i]].length; j++) {
        item = quizzes[ids[i]][j];
        if (typeof item === 'string') { continue; }
        var where = ' in ' + quizLabel(ids[i]) + ' at entry ' + (j + 1) + '.';
        if (has(item, 'bookNumber') && (!Number.isSafeInteger(item.bookNumber) || item.bookNumber < 1 ||
            (global.VocaBook && !getTypingRow(ids[i], item.bookNumber)))) {
          return 'Invalid book position' + where;
        }
        if (item.id) {
          num = savedWordNumber(item, ids[i]);
          if (!num || seen[num]) { return 'Invalid or repeated word ID' + where; }
          seen[num] = true;
        }
        if (item.status != null && item.status !== 'active' && item.status !== 'archived') {
          return 'Invalid mastery status' + where;
        }
        if (item.masteryPasses != null && !/^[0-3]$/.test(String(item.masteryPasses))) {
          return 'Invalid mastery progress' + where;
        }
        for (k = 0; k < texts.length; k++) {
          field = texts[k];
          if (item[field] != null && typeof item[field] !== 'string') { return 'Invalid ' + field + where; }
        }
        for (k = 0; k < lists.length; k++) {
          field = lists[k];
          value = item[field];
          if (value == null || (field !== 'partsOfSpeech' && typeof value === 'string')) { continue; }
          if (!isList(value)) { return 'Invalid ' + field + where; }
          for (var n = 0; n < value.length; n++) {
            if (typeof value[n] !== 'string' || (field === 'partsOfSpeech' && PARTS_OF_SPEECH.indexOf(value[n]) < 0)) {
              return 'Invalid ' + field + where;
            }
          }
        }
      }
    }
    var prefs = data.settings || {};
    if (has(prefs, 'quizNames')) {
      var names = prefs.quizNames;
      if (!names || typeof names !== 'object' || isList(names)) { return 'Invalid category names.'; }
      var keys = Object.keys(names);
      for (i = 0; i < keys.length; i++) {
        if (typeof names[keys[i]] !== 'string' || names[keys[i]].length > 80) {
          return 'Invalid category name.';
        }
      }
    }
    if ((prefs.mode != null && MODES.indexOf(prefs.mode) < 0) ||
        (prefs.theme != null && THEMES.indexOf(prefs.theme) < 0) ||
        (prefs.showPartsOfSpeech != null && typeof prefs.showPartsOfSpeech !== 'boolean')) {
      return 'Invalid practice or display preferences.';
    }
    var missed = data.missed || {};
    var missedIds = Object.keys(missed);
    for (i = 0; i < missedIds.length; i++) {
      item = missed[missedIds[i]];
      value = item && item.count;
      // Older backups can store an integer as text.
      if (!item || (typeof value !== 'number' && typeof value !== 'string') ||
          !/^\d+$/.test(String(value)) || Number(value) > 9007199254740991) {
        return 'Invalid missed-word count at entry ' + (i + 1) + '.';
      }
    }
    var history = data.history || [];
    var numbers = ['wordsTyped', 'charsTyped', 'correctChars', 'accuracy', 'wpm', 'durationMs'];
    for (i = 0; i < history.length; i++) {
      item = history[i];
      var error = 'Invalid practice history at entry ' + (i + 1) + '.';
      if (!item || typeof item !== 'object' || isList(item) || !Object.keys(item).length) { return error; }
      if (item.mode != null && MODES.indexOf(item.mode) < 0) { return error; }
      for (j = 0; j < numbers.length; j++) {
        value = item[numbers[j]];
        if (value != null && (typeof value !== 'number' || !isFinite(value) || value < 0)) { return error; }
      }
      if (item.accuracy > 100 || item.correctChars > item.charsTyped) { return error; }
    }
    var paused = data.pausedSession;
    if (paused != null) {
      if (typeof paused !== 'object' || isList(paused)) { return 'Invalid paused practice queue.'; }
      if (paused.mode != null && MODES.indexOf(paused.mode) < 0) { return 'Invalid paused practice mode.'; }
      if (!isList(paused.queue) || !paused.queue.length ||
          (paused.index != null && (!/^\d+$/.test(String(paused.index)) || paused.index >= paused.queue.length))) {
        return 'Invalid paused practice queue.';
      }
      var pausedMode = paused.mode == null ? 'word-sentence' : paused.mode;
      for (i = 0; i < paused.queue.length; i++) {
        item = paused.queue[i];
        if (!item || typeof item !== 'object' || isList(item)) { return 'Invalid paused word reference.'; }
        if (typeof item.quizId !== 'string' || !trim(item.quizId) ||
            typeof item.wordId !== 'string' || !trim(item.wordId)) {
          return 'Invalid paused word reference.';
        }
        if (trim(item.wordId) === STORY_WORD_ID) {
          if (pausedMode !== 'story' || !getStory(item.quizId)) { return 'Invalid paused story reference.'; }
        } else if (pausedMode === 'story') {
          return 'Invalid paused story queue.';
        }
      }
      if (pausedMode === 'story') {
        if (paused.queue.length !== 1 || trim(paused.queue[0].wordId) !== STORY_WORD_ID ||
            (paused.quizId != null && normalizeSessionQuizId(paused.quizId) !== normalizeQuizKey(paused.queue[0].quizId))) {
          return 'Invalid paused story queue.';
        }
      }
    }
    return '';
  }

  function validateAndNormalizeImport(raw, existingState) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'Backup is not a JSON object.' };
    }
    var wrapped = (raw.app === APP_NAME || raw.app === LEGACY_APP_NAME) && has(raw, 'data');
    if (wrapped && raw.format != null && raw.format !== 'vocatech-backup') {
      return { ok: false, error: 'Unrecognized VocaTech backup format.' };
    }
    var candidate = wrapped ? raw.data : raw;
    if (!candidate || typeof candidate !== 'object') {
      return { ok: false, error: 'Backup has no quiz data.' };
    }
    if (raw.version > STORAGE_VERSION || candidate.version > STORAGE_VERSION) {
      var version = raw.version > STORAGE_VERSION ? raw.version : candidate.version;
      return { ok: false, error: 'Backup version ' + version + ' is newer than this app supports.' };
    }
    var current = wrapped || (Number(candidate.version) === STORAGE_VERSION && has(candidate, 'quizzes'));
    // Validate before normalization can turn a future edition into a first install.
    var prefs = candidate.settings || {};
    if ((has(prefs, 'bookEdition') && prefs.bookEdition !== 1 && prefs.bookEdition !== 2) ||
        (has(prefs, 'qz1SentencesEdition') && prefs.qz1SentencesEdition !== 1)) {
      return { ok: false, error: 'Unsupported vocabulary edition. Keep the original file for recovery.' };
    }
    var source = current ? 'vocatech-backup' : 'legacy';
    if (current && !candidate.quizzes && !candidate.vocabulary) {
      return { ok: false, error: 'Backup has no quiz data.' };
    }
    var quizzes = readBackupQuizzes(candidate);
    if (!quizzes || (current && !Object.keys(quizzes).length)) {
      return { ok: false, error: 'Unrecognized backup format or invalid quiz data. Check that each list contains valid words.' };
    }
    if (current && ((candidate.history != null && !isList(candidate.history)) ||
        (candidate.settings != null && (typeof candidate.settings !== 'object' || isList(candidate.settings))) ||
        (candidate.missed != null && (typeof candidate.missed !== 'object' || isList(candidate.missed))))) {
      return { ok: false, error: 'Invalid practice history, missed words or settings in backup.' };
    }
    var error = current && checkBackupRecords(candidate, quizzes);
    if (error) { return { ok: false, error: error }; }
    var st = normalizeState({
      quizzes: quizzes, history: candidate.history, missed: candidate.missed,
      settings: candidate.settings, pausedSession: candidate.pausedSession
    });
    if (current && candidate.pausedSession && !st.pausedSession) {
      return { ok: false, error: 'Paused practice has no resumable entries.' };
    }
    if (!current) {
      // Legacy lists can omit QZ1 entirely. On first load there is no live state to inherit.
      if (!has(quizzes, 'QZ1')) {
        st.quizzes.QZ1 = existingState && existingState.quizzes && existingState.quizzes.QZ1
          ? clone(existingState.quizzes.QZ1) : createDefaultState().quizzes.QZ1;
      }
      var recovery = recoverRecycleIntoState(st, candidate);
      if (!Object.keys(quizzes).length && !recovery.recovered) {
        return { ok: false, error: 'Unrecognized backup format or no recoverable words.' };
      }
    }
    var counts = { total: 0, archived: 0, history: st.history.length };
    var ids = getQuizIds(st);
    var k, q, j;
    for (k = 0; k < ids.length; k++) {
      q = st.quizzes[ids[k]] || [];
      if (current && quizzes[ids[k]] && quizzes[ids[k]].length !== q.length) {
        return { ok: false, error: 'Duplicate words in ' + quizLabel(ids[k]) + '. Check the backup before restoring.' };
      }
      for (j = 0; j < q.length; j++) {
        counts.total++;
        // Book positions prove installation even when the marker was lost.
        if (!st.settings.bookEdition && q[j].bookNumber) { st.settings.bookEdition = 2; }
        if (q[j].status === 'archived') { counts.archived++; }
      }
    }
    return {
      ok: true,
      state: st,
      meta: {
        source: source,
        counts: counts,
        summary: source === 'vocatech-backup'
          ? 'Valid VocaTech I backup: ' + counts.total + ' words (' + counts.archived + ' archived), ' + counts.history + ' history entries.'
          : 'Legacy VocabType backup recognized: ' + counts.total + ' words (' + counts.archived + ' archived), ' + counts.history + ' history entries. Unassigned words are in Other words and recycle-bin entries were recovered as active.'
      }
    };
  }

  // ---------- DOCX archive export ----------
  function xmlEscape(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function buildArchiveDocumentXml(state) {
    var groups = getArchivedByQuiz(state);
    var out = [];
    out.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
    out.push('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>');
    out.push('<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>VocaTech I - Mastered Archive</w:t></w:r></w:p>');
    var total = 0, i, j, g, item;
    for (i = 0; i < groups.length; i++) { total += groups[i].items.length; }
    if (total === 0) {
      out.push('<w:p><w:r><w:t>No mastered words in the archive yet.</w:t></w:r></w:p>');
    }
    for (i = 0; i < groups.length; i++) {
      g = groups[i];
      out.push('<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>' + xmlEscape(g.label + ' (' + g.quizId + ')') + '</w:t></w:r></w:p>');
      for (j = 0; j < g.items.length; j++) {
        item = g.items[j];
        out.push('<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>' + xmlEscape(item.id + ' \u2014 ' + item.word) + '</w:t></w:r></w:p>');
        out.push('<w:p><w:r><w:t xml:space="preserve">Meaning: ' + xmlEscape(item.meaning || '(none)') + '</w:t></w:r></w:p>');
        out.push('<w:p><w:r><w:t xml:space="preserve">Example: ' + xmlEscape(item.example || '(none)') + '</w:t></w:r></w:p>');
        if (item.usage) {
          out.push('<w:p><w:r><w:t xml:space="preserve">Usage: ' + xmlEscape(item.usage) + '</w:t></w:r></w:p>');
        }
      }
    }
    out.push('<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>');
    out.push('</w:body></w:document>');
    return out.join('');
  }

  function buildContentTypesXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '</Types>';
  }

  function buildRelsXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';
  }

  function buildDocumentRelsXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';
  }

  function buildStylesXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/><w:color w:val="1F4E79"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="2E75B6"/></w:rPr></w:style>' +
      '</w:styles>';
  }

  function utf8Bytes(str) {
    var s = String(str);
    var bytes = [];
    var i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) { bytes.push(c); }
      else if (c < 0x800) {
        bytes.push(0xC0 | (c >> 6));
        bytes.push(0x80 | (c & 0x3F));
      } else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        var c2 = s.charCodeAt(i + 1);
        var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
        i++;
        bytes.push(0xF0 | (cp >> 18));
        bytes.push(0x80 | ((cp >> 12) & 0x3F));
        bytes.push(0x80 | ((cp >> 6) & 0x3F));
        bytes.push(0x80 | (cp & 0x3F));
      } else {
        bytes.push(0xE0 | (c >> 12));
        bytes.push(0x80 | ((c >> 6) & 0x3F));
        bytes.push(0x80 | (c & 0x3F));
      }
    }
    return bytes;
  }

  var CRC_TABLE = null;
  function makeCrcTable() {
    var table = [];
    var c, n, k;
    for (n = 0; n < 256; n++) {
      c = n;
      for (k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    return table;
  }

  function crc32(bytes) {
    if (!CRC_TABLE) { CRC_TABLE = makeCrcTable(); }
    var crc = 0xFFFFFFFF;
    var i;
    for (i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function writeUint16(arr, v) {
    arr.push(v & 0xFF, (v >>> 8) & 0xFF);
  }

  function writeUint32(arr, v) {
    arr.push(v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF);
  }

  function buildZip(entries) {
    // entries: [{name:'...', data:'string'}], stored (no compression).
    var out = [];
    var central = [];
    var offset = 0;
    var dosTime = 0x6000; // 12:00:00
    var dosDate = 0x58A5; // 2024-05-05 (arbitrary valid date)
    var i, e, nameBytes, dataBytes, crc, local, j;
    for (i = 0; i < entries.length; i++) {
      e = entries[i];
      nameBytes = utf8Bytes(e.name);
      dataBytes = utf8Bytes(e.data);
      crc = crc32(dataBytes);
      local = [];
      writeUint32(local, 0x04034B50);
      writeUint16(local, 20);
      writeUint16(local, 0x0800);
      writeUint16(local, 0); // stored
      writeUint16(local, dosTime);
      writeUint16(local, dosDate);
      writeUint32(local, crc);
      writeUint32(local, dataBytes.length);
      writeUint32(local, dataBytes.length);
      writeUint16(local, nameBytes.length);
      writeUint16(local, 0);
      local = local.concat(nameBytes).concat(dataBytes);
      for (j = 0; j < local.length; j++) { out.push(local[j]); }
      central.push({
        nameBytes: nameBytes,
        crc: crc,
        size: dataBytes.length,
        offset: offset
      });
      offset += local.length;
    }
    var centralStart = offset;
    var cd = [];
    var c;
    for (i = 0; i < central.length; i++) {
      c = central[i];
      writeUint32(cd, 0x02014B50);
      writeUint16(cd, 20);
      writeUint16(cd, 20);
      writeUint16(cd, 0x0800);
      writeUint16(cd, 0);
      writeUint16(cd, dosTime);
      writeUint16(cd, dosDate);
      writeUint32(cd, c.crc);
      writeUint32(cd, c.size);
      writeUint32(cd, c.size);
      writeUint16(cd, c.nameBytes.length);
      writeUint16(cd, 0);
      writeUint16(cd, 0);
      writeUint16(cd, 0);
      writeUint16(cd, 0);
      writeUint32(cd, 0);
      writeUint32(cd, c.offset);
      for (j = 0; j < c.nameBytes.length; j++) { cd.push(c.nameBytes[j]); }
    }
    for (j = 0; j < cd.length; j++) { out.push(cd[j]); }
    // End of central directory
    writeUint32(out, 0x06054B50);
    writeUint16(out, 0);
    writeUint16(out, 0);
    writeUint16(out, central.length);
    writeUint16(out, central.length);
    writeUint32(out, cd.length);
    writeUint32(out, centralStart);
    writeUint16(out, 0);
    return out;
  }

  function buildArchiveDocxBytes(state) {
    var entries = [
      { name: '[Content_Types].xml', data: buildContentTypesXml() },
      { name: '_rels/.rels', data: buildRelsXml() },
      { name: 'word/document.xml', data: buildArchiveDocumentXml(state) },
      { name: 'word/styles.xml', data: buildStylesXml() },
      { name: 'word/_rels/document.xml.rels', data: buildDocumentRelsXml() }
    ];
    return buildZip(entries);
  }

  var api = {
    QUIZ_COUNT: QUIZ_COUNT,
    OTHER_QUIZ: OTHER_QUIZ,
    STORAGE_VERSION: STORAGE_VERSION,
    MODES: MODES,
    STORY_WORD_ID: STORY_WORD_ID,
    THEMES: THEMES,
    PARTS_OF_SPEECH: PARTS_OF_SPEECH,
    resolveTheme: resolveTheme,
    QZ1_STARTERS: QZ1_STARTERS,
    quizIdForNumber: quizIdForNumber,
    quizNumber: quizNumber,
    quizLabel: quizLabel,
    displayQuizLabel: displayQuizLabel,
    normalizeSessionQuizId: normalizeSessionQuizId,
    normalizeVariants: normalizeVariants,
    normalizePausedSession: normalizePausedSession,
    normalizeSessionMistakes: normalizeSessionMistakes,
    wordIdFor: wordIdFor,
    parseWordNumber: parseWordNumber,
    getQuizIds: getQuizIds,
    normalizeQuizKey: normalizeQuizKey,
    createEmptyState: createEmptyState,
    createDefaultState: createDefaultState,
    installBook: installBook,
    fillQuickQuiz1StarterFields: fillQuickQuiz1StarterFields,
    dictionaryEntry: dictionaryEntry,
    getBookMeta: getBookMeta,
    getStory: getStory,
    getStoryText: getStoryText,
    getStoryTypingTarget: getStoryTypingTarget,
    getStoryPrompt: getStoryPrompt,
    parseStoryMarkdown: parseStoryMarkdown,
    getTypingRow: getTypingRow,
    getTypingRowForItem: getTypingRowForItem,
    getTypingSentence: getTypingSentence,
    getLookupLinks: getLookupLinks,
    getUsageNotes: getUsageNotes,
    quizIdFromWordId: quizIdFromWordId,
    normalizeState: normalizeState,
    nextWordNumber: nextWordNumber,
    findWordIndexByWord: findWordIndexByWord,
    findWordIndexById: findWordIndexById,
    addWord: addWord,
    editWord: editWord,
    parseBulkEntries: parseBulkEntries,
    previewBulk: previewBulk,
    bulkAdd: bulkAdd,
    getMasteryTarget: getMasteryTarget,
    masterySubmit: masterySubmit,
    restoreWord: restoreWord,
    deleteWord: deleteWord,
    clearStats: clearStats,
    getArchivedByQuiz: getArchivedByQuiz,
    hasMeaning: hasMeaning,
    hasExample: hasExample,
    isMissingField: isMissingField,
    searchWords: searchWords,
    getMissingWords: getMissingWords,
    isRecallAnswerCorrect: isRecallAnswerCorrect,
    getMasteredPracticeQueue: getMasteredPracticeQueue,
    getDisplayText: getDisplayText,
    getTypingTarget: getTypingTarget,
    applyTypingInput: applyTypingInput,
    accuracyFromStats: accuracyFromStats,
    computeWpm: computeWpm,
    formatDate: formatDate,
    formatTime: formatTime,
    formatClock12: formatClock12,
    isoNow: isoNow,
    parseDate: parseDate,
    addDays: addDays,
    daysBetween: daysBetween,
    monthMatrix: monthMatrix,
    recordSession: recordSession,
    getDailyStats: getDailyStats,
    getOverallStats: getOverallStats,
    getLastNDays: getLastNDays,
    linearRegression: linearRegression,
    getPrediction: getPrediction,
    exportBackupObject: exportBackupObject,
    validateAndNormalizeImport: validateAndNormalizeImport,
    buildArchiveDocumentXml: buildArchiveDocumentXml,
    buildArchiveDocxBytes: buildArchiveDocxBytes,
    xmlEscape: xmlEscape,
    clone: clone
  };

  if (global) { global.VocaCore = api; }
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
}(typeof window !== 'undefined' ? window : this));
