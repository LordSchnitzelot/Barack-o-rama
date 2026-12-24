/* Automated tests for dictionary.js. Run with:  node --test
   Uses small made-up sample data in the stored file format (docs/drills-data-format.md). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex, findEntry, lookup, wordIn, findInText, phrasesInText, wordsInPhrase, wordsToTap, meaningOf, isPhrase, spokenWord, notKnown } from './dictionary.js';
import pack from './packs/en-he/pack.js';

const en = { groups: [
  { id: 1, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en1', text: 'to run', accepted: ['to run', 'run'] }] },
  { id: 2, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en2', text: 'to run (a business)', accepted: ['to run', 'run'] }] },
  { id: 3, pos: 'verb', verbForm: 'past', words: [{ id: 'en3', text: 'gave up', accepted: ['gave up'] }] },
  { id: 4, pos: 'noun', words: [{ id: 'en4', text: 'cigarette', accepted: ['cigarette'] }] },
  { id: 5, pos: 'adjective', words: [{ id: 'en5', text: 'big', accepted: ['big'] }, { id: 'en6', text: 'large', accepted: ['large'] }] },
  { id: 6, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en7', text: 'to take care', accepted: ['to take care', 'take care'] }] },
  { id: 7, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en8', text: 'to take', accepted: ['to take', 'take'] }] },
  { id: 8, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en9', text: 'to look up (search)', accepted: ['to look up', 'look up'] }] },
  { id: 9, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en10', text: 'to look up to', accepted: ['to look up to', 'look up to'] }] },
  { id: 10, pos: 'pronoun', words: [{ id: 'en11', text: 'I', accepted: ['i'] }] },
  { id: 11, pos: 'noun', words: [{ id: 'en12', text: 'coffee', accepted: ['coffee'] }] },
  { id: 12, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en13', text: 'to want', accepted: ['to want', 'want'] }] },
] };
const he = { groups: [
  { id: 1, words: [{ id: 'he1', text: 'לָרוּץ', accepted: ['לרוץ'] }] },
  { id: 2, words: [{ id: 'he2', text: 'לְנַהֵל', accepted: ['לנהל'] }] },
  { id: 3, words: [{ id: 'he3', text: 'וִיתֵּר', accepted: ['ויתר', 'ויתרה', 'ויתרתי'] }] },
  { id: 4, words: [{ id: 'he4', text: 'סִיגַרְיָה', accepted: ['סיגריה'] }] },
  { id: 5, words: [{ id: 'he5', text: 'גָּדוֹל', accepted: ['גדול'] }] },
  { id: 6, words: [{ id: 'he6', text: 'לִשְׁמוֹר', accepted: ['לשמור'] }] },
  { id: 7, words: [{ id: 'he7', text: 'לָקַחַת', accepted: ['לקחת'] }] },
  { id: 8, words: [{ id: 'he8', text: 'לְחַפֵּשׂ', accepted: ['לחפש'] }] },
  { id: 9, words: [{ id: 'he9', text: 'לְהַעֲרִיץ', accepted: ['להעריץ'] }] },
  { id: 10, words: [{ id: 'he10', text: 'אֲנִי', accepted: ['אני'] }] },
  { id: 11, words: [{ id: 'he11', text: 'קָפֶה', accepted: ['קפה'] }] },
  { id: 12, words: [{ id: 'he12', text: 'לִרְצוֹת', accepted: ['לרצות'] }] },
] };
const index = buildIndex(en, he);

test('a form with one entry links to it', () => {
  assert.deepEqual(findEntry(index, 'cigarette', 'סִיגַרְיָה'), { id: 'en4', text: 'cigarette', group: 4, pos: 'noun' });
  assert.equal(findEntry(index, 'Gave up', '').id, 'en3'); // letter case does not matter
  assert.equal(findEntry(index, 'a cigarette', '').id, 'en4'); // a leading article is ignored
  assert.equal(findEntry(index, 'large', '').id, 'en6'); // each synonym is its own word
});

test('several entries with the same form are told apart by the meaning', () => {
  assert.equal(findEntry(index, 'to run', 'לְנַהֵל').id, 'en2'); // nikkud does not matter
  assert.equal(findEntry(index, 'run', 'לרוץ').id, 'en1');
});

test('no clear match gives no link', () => {
  assert.equal(findEntry(index, 'to run', ''), null);
  assert.equal(findEntry(index, 'to run', 'לטוס'), null);
  assert.equal(findEntry(index, 'give up the ghost', 'מת'), null);
  assert.equal(findEntry(null, 'cigarette', ''), null); // dictionary not loaded
});

const read = f => JSON.parse(readFileSync(new URL('./packs/en-he/drills/' + f, import.meta.url)));
const ix = buildIndex(read('dictionary-en.json'), read('dictionary-he.json'), pack.drills.hearing.en); // the real dictionary

test('the starter dictionary loads and links', () => {
  assert.equal(findEntry(ix, 'to give', 'לָתֵת').text, 'to give');
  assert.equal(findEntry(ix, 'to know', 'לְהַכִּיר').text, 'to know (a person)');
  assert.equal(findEntry(ix, 'to know', 'לָדַעַת').text, 'to know (a fact)');
});

test('when the code cannot tell entries apart, it lists them for the AI to choose', () => {
  const r = lookup(index, 'to run', 'לָטוּס');
  assert.equal(r.entry, null);
  assert.deepEqual(r.candidates.map(e => e.text), ['to run', 'to run (a business)']);
  assert.deepEqual(r.candidates.map(e => meaningOf(index, e)), ['לָרוּץ', 'לְנַהֵל']);
  assert.deepEqual(lookup(index, 'smoking', ''), { entry: null, candidates: [] }); // not in the dictionary
});

test('dictionary phrases are found in a sentence, longest first', () => {
  const hits = findInText(index, 'Take care, and look up to your big brother!');
  assert.deepEqual(hits.map(h => h.text), ['Take care', 'look up to', 'big']);
  assert.ok(isPhrase({ text: 'to take care' }) && isPhrase({ text: 'look up (search)' }));
  assert.ok(!isPhrase({ text: 'to take' }) && !isPhrase({ text: 'bat (sports)' }));
});

test('phrases become tappable units, whatever the AI listed', () => {
  const ai = [{ w: 'Take', d: 'to take', m: 'לִשְׁמוֹר' }, { w: 'care', d: 'care', m: 'לִשְׁמוֹר' }];
  assert.deepEqual(phrasesInText(index, 'Take care of yourself.', ai), [{ w: 'Take care', d: 'to take care', m: 'לִשְׁמוֹר' }]);
  assert.deepEqual(phrasesInText(index, 'I take the bus.', []), []); // a single word is not added
  assert.deepEqual(phrasesInText(index, 'Look it up.', []), []); // a split phrase is left to the AI
});

test('How do I say it saves the dictionary words inside the answer', () => {
  const found = wordsInPhrase(index, 'I want a big coffee', 'אני רוצה קפה גדול');
  assert.deepEqual(found.map(e => e.text), ['to want', 'big', 'coffee']); // "I" is a pronoun, so it is skipped
  /* Several entries: the one whose meaning the learner said is kept; otherwise none. */
  assert.deepEqual(wordsInPhrase(index, 'I run a shop', 'אני מנהל חנות').map(e => e.text), []);
  assert.deepEqual(wordsInPhrase(index, 'I want to run', 'אני רוצה לנהל').map(e => e.text), ['to want', 'to run (a business)']);
});

test('the words of a correction can be tapped, though the tutor sent no list of them', () => {
  const words = wordsToTap(index, 'I want a big coffee.', 'אני רוצה קפה גדול.');
  assert.deepEqual(words.map(x => [x.w, x.d]), [['want', 'to want'], ['big', 'big'], ['coffee', 'coffee']]);
  assert.ok(words.every(x => x.m));
  /* a word with several entries: the translation chooses, and otherwise the tap asks */
  assert.deepEqual(wordsToTap(index, 'I run a shop.', 'אני רוצה לנהל').map(x => x.d), ['to run']);
  assert.deepEqual(wordsToTap(index, 'Run!', '').map(x => [x.w, x.d, x.m]), [['Run', 'run', '']]);
});

test('future and command forms ("seenAs") point at the infinitive, but are not answers', () => {
  const ix = buildIndex(
    { groups: [{ id: 1, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en1', text: 'to go', accepted: ['to go', 'go'] }] }] },
    { groups: [{ id: 1, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'he1', text: 'לָלֶכֶת', accepted: ['ללכת', 'הולך'], seenAs: ['אלך', 'לך'] }] }] });
  const he = buildIndex(
    { groups: [{ id: 1, words: [{ id: 'he1', text: 'לָלֶכֶת', accepted: ['ללכת'], seenAs: ['אלך'] }] }] },
    { groups: [{ id: 1, words: [{ id: 'en1', text: 'to go', accepted: ['to go'] }] }] });
  assert.deepEqual(findInText(he, 'אני אלך מחר').map(h => h.candidates[0].id), ['he1']);
  assert.equal(findEntry(ix, 'to go', 'אלך').id, 'en1'); // the meaning may be given in the future form
});

test('a word the voice misreads is sent to it in its other spelling (sayAs), only when it is that word', () => {
  const few = { text: 'few', sayAs: 'phew' }, read = { text: 'read (past tense)', sayAs: 'red (past tense)' }, dig = { text: 'to dig', sayAs: 'to dig!' };
  assert.equal(spokenWord('few', few), 'phew');
  assert.equal(spokenWord('Few', few), 'phew');
  assert.equal(spokenWord('fewer', few), 'fewer'); // another form is not respelled
  assert.equal(spokenWord('read (past tense)', read), 'red (past tense)');
  assert.equal(spokenWord('read', read), 'red'); // as written in a sentence, without the label
  assert.equal(spokenWord('dig', dig), 'dig!');
  assert.equal(spokenWord('dug', dig), 'dug');
  assert.equal(spokenWord('big', { text: 'big' }), 'big');
  assert.equal(spokenWord('big', undefined), 'big');
});

test('a word the learner used is not a word they did not know, unless they asked about it', () => {
  const verbs = buildIndex({ groups: [
    { id: 1, pos: 'verb', verbForm: 'infinitive', otherForm: 2, words: [{ id: 'en1', text: 'to go', accepted: ['to go', 'go'], seenAs: ['goes', 'going', 'gone'] }] },
    { id: 2, pos: 'verb', verbForm: 'past', otherForm: 1, words: [{ id: 'en2', text: 'went', accepted: ['went'] }] },
    { id: 3, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en3', text: 'to borrow', accepted: ['to borrow', 'borrow'], seenAs: ['borrowing'] }] },
    { id: 4, pos: 'preposition', words: [{ id: 'en4', text: 'from' }] },
  ] }, { groups: [] });
  const fixed = (id, w, said, better) => notKnown(verbs, verbs.byId.get(id), w, { asked: [], fixed: [{ said, better }] });
  assert.equal(fixed('en1', 'goed', 'I goed home yesterday', 'I went home yesterday.'), false); // the wrong form, as the AI wrote it
  assert.equal(fixed('en1', 'to go', 'she always going home', 'She always goes home.'), false); // another form of the word
  assert.equal(fixed('en2', 'went', 'yesterday I go home', 'Yesterday I went home.'), false); // the past was needed: grammar
  assert.equal(fixed('en3', 'borrow', 'I need to lend money from my brother', 'I need to borrow money from my brother.'), true);
  assert.equal(fixed('en4', 'from', 'I borrow it my brother', 'I borrow it from my brother.'), false); // a small word: grammar
  const asked = (w, ...asked) => notKnown(verbs, verbs.byId.get('en3'), w, { asked, fixed: [] });
  assert.equal(asked('borrowing', 'What means borrowing?'), true);
  assert.equal(asked('borrow', 'I don’t know borrow'), true);
  assert.equal(asked('borrow'), false); // no reason: only the AI says so
});

/* "Have", "has" and "had" are the entries "I have", "he has" and "I had" (spec 3.3, Verbs). */
test('"have", "has" and "had" are found in a sentence, but not where they only help another verb', () => {
  const found = text => findInText(ix, text).filter(h => h.candidates[0].person).map(h => `${h.text}: ${h.candidates[0].text}`);
  for (const [text, want] of [
    ['We have a problem.', 'have: I have'], ['My brother has a dog.', 'has: he has'], ['They had fun and I had a dream.', 'had: I had'], ['I want to have a dog.', 'to have: I have'],
    ['Do you have any questions?', 'have: I have'], ['Who has my keys?', 'has: he has'], ["She's got a new car.", "She's got: he has"], ['Have you got a minute?', 'Have: I have'],
    ['I have nothing left.', 'have: I have'], ['He had to have it.', 'have: I have'], ['Yes. I have one.', 'have: I have'],
  ]) assert.deepEqual(found(text), [want], text);
  for (const text of ['I have seen him.', 'I have never been there.', 'Have you ever eaten sushi?', 'How has your day been?', 'Where has your brother gone?', 'They have come home.', 'You had better go.',
    'I should have told you.', 'I have to go now.', "I've got to go.", 'We had to wait.', 'Have fun!', 'Have a nice day!'])
    assert.deepEqual(found(text), [], text);
  assert.deepEqual(findInText(ix, 'She has to work.').map(h => h.candidates[0].text), ['she', 'have to', 'to work']);
});

test('a tap on "has" opens the word as written, whatever dictionary form the AI gave', () => {
  const tap = (text, example, form = 'to have') => { const r = wordIn(ix, { text, form, meaning: '', example }); return r.entry ? r.entry.text : r.helper ? 'helper' : 'none'; };
  assert.equal(tap('has', 'My brother has a dog.'), 'he has');
  assert.equal(tap('had', 'We had a problem.', 'had'), 'I had');
  assert.equal(tap('have', 'She has a dog, and I have a cat.', 'he has'), 'I have');
  assert.equal(tap('have', 'I have seen him.'), 'helper');
  assert.equal(tap("She's got", "She's got a dog."), 'he has');
  assert.equal(tap('has to', 'She has to work.', 'to have to'), 'have to');
  assert.equal(tap('heavier', 'This one is heavier.', 'to be heavy'), 'heavy'); // any other word: as before
  assert.deepEqual(phrasesInText(ix, "She's got a dog, and I have a cat.").map(x => [x.w, x.d]), [["She's got", 'he has']]);
  assert.deepEqual(wordsInPhrase(ix, 'I have a headache.', 'יש לי כאב ראש').map(e => e.text), ['I have', 'headache']);
});

test('"she have a dog" is a grammar mistake, not a word the learner did not know', () => {
  const saved = (w, said, better) => { const { entry } = wordIn(ix, { text: w, form: 'to have', example: better }); return !!entry && notKnown(ix, entry, w, { asked: [], fixed: [{ said, better }] }); };
  assert.equal(saved('has', 'she have a dog', 'She has a dog.'), false);
  assert.equal(saved('had', 'I have a dream yesterday', 'I had a dream yesterday.'), false);
  assert.equal(saved('have', 'I seen him', 'I have seen him.'), false);
  assert.equal(saved('have', 'there is to me two sisters', 'I have two sisters.'), true);
});
