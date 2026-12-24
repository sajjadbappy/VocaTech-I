/* Run from any directory with node tests/test_book.cjs. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const context = vm.createContext({});
context.window = context;
for (const name of ['book.js', 'core.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'src', name), 'utf8'), context);
}
const core = context.VocaCore;
const state = core.createDefaultState();
const legacy = core.addWord(state, 'QZ2', 'custom', 'my definition').item;
const saved = core.addWord(state, 'QZ2', 'abstract', 'personal meaning').item;
saved.status = 'archived';
saved.masteryPasses = 3;
assert.ok(core.installBook(state));
const index = fs.readFileSync(path.join(root, 'Vocabulary-Index.md'), 'utf8')
  .split(/^### Quick Quiz .+$/m).slice(1)
  .map(group => [...group.matchAll(/^\d+\. (.+)$/gm)].map(m => m[1].trim()));
assert.equal(index.length, 86);
assert.equal(index.flat().length, 899);
const source = fs.readFileSync(path.join(root, 'Vocabulary-Index.md'), 'utf8').replace(/\r\n/g, '\n');
const sections = source.split(/^### Quick Quiz .+$/m);
const meta = core.getBookMeta();
assert.equal(meta.applicationNotes.length, 6);
assert.equal(meta.practiceSources.length, 4);
for (const note of [...meta.applicationNotes, ...meta.practiceSources, ...meta.sourceNotes]) assert.ok(sections[0].includes(note));
assert.equal(Object.keys(context.VocaBook.stories).length, 86);
assert.equal(Object.values(context.VocaBook.usage).flat().length, 26);
assert.equal(core.getStory('OTHER'), null);
for (const [quiz, expected] of index.entries()) {
  const id = 'QZ' + (quiz + 1);
  const section = sections[quiz + 1];
  const story = core.getStory(id);
  const prompt = core.getStoryPrompt(id);
  assert.ok(section.includes(`#### Memory story: ${story.title}\n\n${story.markdown}\n`), id);
  assert.equal(prompt.text, story.markdown.replaceAll('**', ''));
  assert.equal(prompt.text, core.getStoryTypingTarget(id));
  assert.equal(core.getUsageNotes(id).join('\n'), (section.split('#### Dictionary-checked usage')[1] || '').trim());
  const words = state.quizzes['QZ' + (quiz + 1)].filter(w => w.bookNumber);
  assert.equal(context.VocaBook.typing[id].length, words.length);
  for (const [i, item] of words.entries()) {
    const row = core.getTypingRowForItem(item);
    assert.equal(row.word, expected[i]);
    assert.ok(prompt.text.includes(row.sentence));
    assert.equal(core.getTypingTarget(item, 'word-sentence'), row.word + ' ' + row.sentence);
    assert.equal(core.getTypingTarget(item, 'sentences-only'), row.sentence);
    const links = core.getLookupLinks(item);
    assert.equal(links.length, 3);
    const lookups = links.map(l => `[${l.label}](${l.url})`).join(' · ');
    assert.ok(section.includes(`| ${i+1} | ${row.word} | ${row.sentence} | ${lookups} |`), id + ' ' + row.word);
  }
  assert.equal(JSON.stringify(words.map(w => w.word)), JSON.stringify(expected));
  assert.equal(JSON.stringify(words.map(w => w.bookNumber)), JSON.stringify(expected.map((_, i) => i + 1)));
}
assert.equal(legacy.id, 'QZ2- 1');
assert.equal(core.getTypingRowForItem(legacy), null);
const oldPause = core.normalizePausedSession({
  mode:'word-sentence', quizId:'QZ1', queue:[{quizId:'QZ1', wordId:'QZ1- 1'}], itemPrevInput:'abash The sudden'
}, state);
const first = state.quizzes.QZ1[0];
assert.equal(core.getTypingTarget(first, oldPause.mode, oldPause.storySentences), first.word + ' ' + first.example);
const paused = core.exportBackupObject(state);
const ref = {quizId:'QZ84',wordId:'STORY'};
paused.data.pausedSession = {mode:'story',quizId:'QZ84',queue:[ref],itemPrevInput:'A venal',mistakes:[ref]};
const round = core.validateAndNormalizeImport(paused, null);
assert.ok(round.ok);
assert.equal(round.state.pausedSession.itemPrevInput, 'A venal');
assert.equal(round.state.pausedSession.mistakes[0].wordId, 'STORY');
for (const queue of [[], [ref,ref], [{...ref,quizId:'OTHER'}], [{...ref,wordId:'QZ84- 1'}]]) {
  paused.data.pausedSession.queue = queue;
  assert.equal(core.validateAndNormalizeImport(paused, null).ok, false);
}
console.log('Verified 86 stories, 899 sentence rows, 2697 lookup links, notes and Story backups');
assert.equal(saved.id, 'QZ2- 2');
assert.equal(saved.meaning, 'personal meaning');
assert.equal(saved.status, 'archived');
assert.equal(state.quizzes.QZ2.at(-1), legacy);
const lookup = core.dictionaryEntry(' ABATE ');
assert.ok(lookup.parts.includes('Verb') && lookup.synonyms.includes('decrease') && lookup.antonyms.includes('increase'));
assert.equal(core.dictionaryEntry('constructor'), null);
assert.ok(core.searchWords(state, 'diminish', {partOfSpeech:'Verb'}).some(item => item.word === 'abate'));
for (const entry of Object.values(context.VocaBook.entries)) {
  for (const [key, url] of Object.entries(entry)) {
    if (['source','dictionary','antonymsSource','synonymsSource'].includes(key)) {
      assert.ok(['dictionary.cambridge.org','www.oxfordlearnersdictionaries.com'].includes(new URL(url).hostname));
    }
  }
}
state.quizzes.QZ86.pop();
const result = core.validateAndNormalizeImport(core.exportBackupObject(state), null);
assert.ok(result.ok);
assert.equal(core.installBook(result.state), false);
assert.equal(result.state.quizzes.QZ86.length, 3);
assert.equal(result.state.quizzes.QZ2.find(w => w.id === saved.id).bookNumber, 2);
console.log('Passed quiz order, source domains, lookup, ID collision, archive preservation, import and deletion checks.');
const fresh = core.createDefaultState();
core.installBook(fresh);
const all = Object.values(fresh.quizzes).flat();
assert.equal(all.length,899);
assert.equal(new Set(all.map(w => w.word)).size, 893);
const rows = context.VocaBook.quizzes.flatMap((words, i) => {
  const quiz = `QZ${i+1}`;
  return words.map((word, j) => {
    const item = fresh.quizzes[quiz][j];
    assert.equal(item.word, word);
    return [quiz, item.id, item.bookNumber, item.word];
  });
});
const sha256 = text => require('node:crypto').createHash('sha256').update(text).digest('hex');
assert.equal(sha256(JSON.stringify(rows)), '4bf37089491a3d69ba36f047940f12a1f53e00f2f020bc3ffb17dc7a2d5fb323');
assert.equal(sha256(fs.readFileSync(path.join(root, 'src/book.js'), 'utf8').replace(/\r\n/g, '\n')),
  'f37eb90ef863e71f7149bae7d83ed303fdb643b074c50979cc3f1f1a67b2a4c6');
const installed = core.clone(fresh);
core.fillQuickQuiz1StarterFields(installed);
assert.equal(sha256(JSON.stringify([context.VocaBook,core.QZ1_STARTERS,installed.quizzes])),
  '5d4e5320a17841b46367cba7f18b66fc074d4da511dd66637be55591a07e234b');

// Unsupported markers must never become a first installation during startup.
const partial = core.clone(fresh);
core.deleteWord(partial, 'QZ86', 'QZ86- 4');
for (const edition of [99, 0, null, '2', false]) {
  const backup = core.exportBackupObject(partial);
  backup.data.settings.bookEdition = edition;
  for (const input of [backup, backup.data]) {
    assert.equal(core.validateAndNormalizeImport(input, null).ok, false, `edition ${edition}`);
  }
}
for (const field of ['bookEdition', 'qz1SentencesEdition']) {
  assert.equal(core.validateAndNormalizeImport({words:['abash'], settings:{[field]:99}}, null).ok, false);
}
for (const mutate of [
  s => s.settings.qz1SentencesEdition = 2,
  s => s.settings.quizNames = {QZ1: 42},
  s => s.quizzes.QZ1[0].bookNumber = 'invalid',
  s => s.history = [{mode:'unknown'}],
  s => s.pausedSession = {queue:[{quizId:'QZ86',wordId:'QZ86- 4'}]}
]) {
  const input = core.clone(partial);
  mutate(input);
  assert.equal(core.validateAndNormalizeImport(input, null).ok, false);
}
delete partial.settings.bookEdition;
const unmarked = core.validateAndNormalizeImport(partial, null);
assert.ok(unmarked.ok);
core.installBook(unmarked.state);
assert.equal(unmarked.state.quizzes.QZ86.length, 3);
console.log('Passed ordered ID digest and damaged record safeguards');
for(const w of all){
 assert.ok(w.meaning.trim() && w.example.toLowerCase().includes(w.word.toLowerCase()), w.word);
 assert.ok(core.dictionaryEntry(w.word).parts.length,w.word);
}
fresh.settings.bookEdition=1;
fresh.quizzes.QZ86.pop();
const sample=fresh.quizzes.QZ2[0];
sample.meaning='mine';
sample.example='';
sample.masteryPasses=2;
const restored=core.validateAndNormalizeImport(core.exportBackupObject(fresh),null).state;
assert.ok(core.installBook(restored));
assert.equal(restored.quizzes.QZ86.length,3);
assert.equal(restored.quizzes.QZ2[0].meaning,'mine');
assert.equal(restored.quizzes.QZ2[0].masteryPasses,2);
assert.ok(restored.quizzes.QZ2[0].example);
console.log('Passed content and edition upgrade tests');

const starters = core.createDefaultState().quizzes.QZ1;
assert.equal(starters.length, 11);
for (const starter of core.QZ1_STARTERS) {
  assert.ok(starter.example.trim() && starter.usage.trim(), starter.word + ' has example and usage');
}
const backfill = core.createDefaultState();
for (const item of backfill.quizzes.QZ1) { delete item.usage; }
backfill.quizzes.QZ1[0].example = '';
backfill.quizzes.QZ1[1].usage = 'Custom saved usage kept.';
backfill.settings.bookEdition = 2;
assert.equal(core.fillQuickQuiz1StarterFields(backfill), true);
assert.equal(backfill.settings.qz1SentencesEdition, 1);
assert.equal(backfill.quizzes.QZ1[0].example, core.QZ1_STARTERS[0].example);
assert.equal(backfill.quizzes.QZ1[1].usage, 'Custom saved usage kept.');
for (const item of backfill.quizzes.QZ1) { assert.ok(item.example.trim() && item.usage.trim(), item.word); }
backfill.quizzes.QZ1[0].usage = '';
assert.equal(core.fillQuickQuiz1StarterFields(backfill), false);
assert.equal(backfill.quizzes.QZ1[0].usage, '', 'one-time backfill leaves later edits alone');

const usageState = core.createDefaultState();
const usageItem = core.addWord(usageState, 'QZ2', 'sentence word', 'meaning', 'example', undefined, [], {usage: 'First usage sentence.'}).item;
assert.equal(usageItem.usage, 'First usage sentence.');
core.editWord(usageState, 'QZ2', usageItem.id, 'sentence word', 'meaning', 'example', undefined, undefined, {usage: 'Updated usage sentence.'});
assert.equal(usageState.quizzes.QZ2[0].usage, 'Updated usage sentence.');
const usageRound = core.validateAndNormalizeImport(core.exportBackupObject(usageState), null);
assert.equal(usageRound.ok, true);
assert.equal(usageRound.state.quizzes.QZ2[0].usage, 'Updated usage sentence.');
const badUsage = core.exportBackupObject(usageState);
badUsage.data.quizzes.QZ2[0].usage = 42;
assert.equal(core.validateAndNormalizeImport(badUsage, null).ok, false);
usageState.quizzes.QZ1[0].usage = 'Saved starter usage.';
const starterRound = core.validateAndNormalizeImport(core.exportBackupObject(usageState), null);
assert.equal(starterRound.state.quizzes.QZ1[0].usage, 'Saved starter usage.');
const installedBase = core.createDefaultState();
assert.equal(core.installBook(installedBase), true);
assert.equal(core.getOverallStats(installedBase).totalWords, 899);
const legacyOverInstalled = core.validateAndNormalizeImport({ words: ['abash'], trash: ['abate'] }, installedBase);
assert.equal(legacyOverInstalled.ok, true);
assert.equal(legacyOverInstalled.state.settings.bookEdition, undefined);
assert.equal(core.installBook(legacyOverInstalled.state), true);
assert.equal(core.getOverallStats(legacyOverInstalled.state).totalWords, 901);
assert.equal(legacyOverInstalled.state.quizzes.QZ1.filter(w => w.word === 'abash').length, 1);
assert.equal(legacyOverInstalled.state.quizzes.QZ2.length, context.VocaBook.quizzes[1].length);
assert.equal(legacyOverInstalled.state.quizzes.OTHER.map(w => w.word).join(','), 'abash,abate');
console.log('Passed legacy import completes the installed book without losing recovered words');
console.log('Passed Quick Quiz 1 example/usage backfill and round-trip tests');
