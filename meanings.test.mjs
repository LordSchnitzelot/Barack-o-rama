/* Automated tests for meanings.js. Run with:  node --test */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { meaningsPrompt, meaningsMessage, questions, parseMeanings, findMeanings } from './meanings.js';
import { buildIndex, wordsToTap } from './dictionary.js';
import pack from './packs/en-he/pack.js';

const read = f => JSON.parse(readFileSync(new URL('./packs/en-he/drills/' + f, import.meta.url), 'utf8'));
const ix = buildIndex(read('dictionary-en.json'), read('dictionary-he.json'), pack);

/* The sentences of a message, as talk.js makes them: [ English, Hebrew ]. */
const message = (...rows) => rows.map(([text, native = '']) => ({ text, target: text, native }));
/* A pretend AI: it answers with the next of these replies, and keeps what it was asked. */
const ai = (...replies) => {
  const asked = [], ask = async (system, [{ content }]) => { asked.push({ system, content }); const r = replies.shift(); if (r instanceof Error) throw r; return typeof r === 'string' ? r : JSON.stringify(r); };
  return { asked, find: (sentences, { index = ix, ...about } = {}) => findMeanings(pack, index, sentences, ask, about).then(() => sentences) };
};
/* What a tap on this word shows. */
const tap = (s, word, place = 0) => s.words.filter(w => w.text === word)[place];

test('the AI gets the words with several meanings, with their entries and the sentence, and picks one for each', async () => {
  const { asked, find } = ai({ 1: 'a', 2: 'b' });
  const [first, second] = await find(message(['That sounds nice!', 'זה נשמע נחמד!'], ['Did you see the bat?', 'ראית את העטלף?']));
  assert.equal(asked.length, 1); // one question for the whole message
  assert.equal(asked[0].content, 'That sounds nice!\n1. sounds: a) to sound = להישמע; b) sound (noun) = צליל\n\nDid you see the bat?\n2. bat: a) bat (sports) = מחבט; b) bat (animal) = עטלף'); // without the Hebrew of the sentence
  assert.deepEqual([tap(first, 'sounds').meaning, tap(second, 'bat').meaning, tap(second, 'bat').entry.text], ['לְהִשָּׁמַע', 'עֲטַלֵּף', 'bat (animal)']);
  assert.ok([first, second].every(s => s.words.every(w => !w.choices && !w.others))); // everything is decided
  assert.equal(tap(first, 'nice').meaning, 'נֶחְמָד'); // one entry: nothing to ask
  assert.equal(first.native, 'זה נשמע נחמד!'); // the translation stays as the tutor wrote it
});

test('the learner\'s own words come with it, because they may tell what is meant', async () => {
  const { asked, find } = ai({ 1: 'a' });
  await find(message(['Is it a big bat?', 'זה מחבט גדול?']), { said: 'I play baseball' });
  assert.match(asked[0].content, /^The learner said: "I play baseball"\n\nIs it a big bat\?\n1\. bat: /);
});

test('"How do I say it?" asks the same about its sentence, and nothing is translated', async () => {
  const { asked, find } = ai({ 1: 'b' });
  const [s] = await find(message(['He saw a bat in the sandcastle.', 'הוא ראה עטלף בארמון החול']), { said: 'הוא ראה עטלף בארמון החול', howToSay: true });
  assert.equal(asked[0].content, 'The learner said: "הוא ראה עטלף בארמון החול"\n\nHe saw a bat in the sandcastle.\n1. bat: a) bat (sports) = מחבט; b) bat (animal) = עטלף');
  assert.match(asked[0].system, /They said something in Hebrew, and below it is how to say that in English/);
  assert.doesNotMatch(asked[0].system, /tutor/);
  assert.equal(tap(s, 'bat').entry.text, 'bat (animal)');
  /* Nothing to pick: no question, also when a word is not in the dictionary. */
  const none = ai();
  await none.find(message(['A sandcastle!', 'ארמון חול!']), { said: 'ארמון חול!', howToSay: true });
  assert.equal(none.asked.length, 0);
});

test('two meanings of one word in the same sentence', async () => {
  const text = 'A bat flew over the boy who held a bat.', { asked, find } = ai({ 1: 'b', 2: 'b', 3: 'a', 4: 'a' });
  const [s] = await find(message([text, 'עטלף עף מעל הילד שהחזיק מחבט.']));
  assert.match(asked[0].content, /\n1\. bat \(in "A bat"\): a\).*\n4\. bat \(in "held a bat"\): a\)/s); // the AI is told which one is which
  assert.deepEqual([tap(s, 'bat', 0).meaning, tap(s, 'bat', 1).meaning], ['עֲטַלֵּף', 'מַחְבֵּט']);
});

test('a message with nothing to choose is not sent at all', async () => {
  const { asked, find } = ai();
  const [s] = await find(message(['Hello! What is your name?', 'שלום! איך קוראים לך?']));
  assert.equal(asked.length, 0);
  assert.equal(tap(s, 'name').meaning, 'שֵׁם');
});

test('a word that is not in the dictionary, and a sentence without a translation, come from the AI in the same question', async () => {
  const { asked, find } = ai({ 1: 'a', 2: 'ארמון חול', 3: 'איך היה?' });
  const [castle, how] = await find(message(['We made a sandcastle.', 'בנינו ארמון חול.'], ['How was it?']));
  assert.match(asked[0].content, /\n2\. sandcastle = \?\n\nHow was it\?\n3\. "How was it\?" = \?$/);
  assert.ok(asked[0].system.includes(pack.tutor.translate));
  assert.deepEqual([tap(castle, 'sandcastle').unknown, tap(castle, 'sandcastle').meaning, how.native], [true, 'ארמון חול', 'איך היה?']);
  /* The app's "We say:" stands before the translation of a correction, too. */
  const fix = { text: 'I went home.', target: 'We say: I went home.', native: '', fix: true }, one = ai({ 1: 'a', 2: 'הלכתי הביתה.' });
  await one.find([fix]);
  assert.match(one.asked[0].content, /^We say: I went home\.\n1\. went: [^\n]*\n2\. "I went home\." = \?$/);
  assert.equal(fix.native, 'אומרים: הלכתי הביתה.');
});

test('the AI is told only what this message needs', () => {
  const kinds = rows => { const s = message(...rows).map(x => ({ ...x, words: wordsToTap(ix, x.text) })), p = meaningsPrompt(pack, questions(s)); return [/the letter/.test(p), p.includes(pack.tutor.translate)]; };
  assert.deepEqual(kinds([['He bought a bat.', 'הוא קנה מחבט.']]), [true, false]);
  assert.deepEqual(kinds([['How was it?']]), [false, true]);
  assert.deepEqual(kinds([['He bought a bat.']]), [true, true]);
});

test('the answers: a letter or a translation, and anything else is no answer', () => {
  const bat = { choices: [{ id: 'sports' }, { id: 'animal' }] }, castle = {};
  const said = (q, answer) => parseMeanings(pack, JSON.stringify({ 1: answer }), [q])[0];
  for (const [answer, want] of [['a', 'sports'], ['b', 'animal'], ['B', 'animal'], ['b) bat (animal) = עטלף', 'animal'], ['(b)', 'animal'], ['c', ''], ['bat', ''], ['', ''], [2, ''], [null, '']]) assert.equal(said(bat, answer), want, String(answer));
  for (const [answer, want] of [[' ארמון חול ', 'ארמון חול'], ['a', ''], ['castle', ''], [undefined, '']]) assert.equal(said(castle, answer), want, String(answer));
  assert.deepEqual(parseMeanings(pack, 'Here you are:\n```json\n{"2":"ארמון חול"}\n```', [bat, castle]), ['', 'ארמון חול']);
  assert.throws(() => parseMeanings(pack, 'sorry', [bat]), /expected format/);
});

test('without an answer the words have what the code thinks by itself, and say what else they may be', async () => {
  const sentences = message(['He bought a bat, and a sandcastle.', 'הוא קנה מחבט, וארמון חול.']);
  await assert.rejects(ai(new Error('no internet')).find(sentences), /no internet/);
  const [s] = sentences;
  assert.deepEqual([tap(s, 'bat').meaning, tap(s, 'bat').others, tap(s, 'sandcastle').meaning], ['מַחְבֵּט', ['עֲטַלֵּף'], '']);
  /* A part of the answers: the others stay open. */
  const part = ai({ 2: 'ארמון חול' });
  await part.find(sentences);
  assert.deepEqual([tap(s, 'bat').others, tap(s, 'sandcastle').meaning], [['עֲטַלֵּף'], 'ארמון חול']);
  /* Asked again, only what is missing is asked about, and what was there stays. */
  const again = ai({ 1: 'b' });
  await again.find(sentences);
  assert.match(again.asked[0].content, /\n1\. bat: [^\n]*$/);
  assert.deepEqual([tap(s, 'bat').meaning, tap(s, 'bat').others, tap(s, 'sandcastle').meaning], ['עֲטַלֵּף', undefined, 'ארמון חול']);
});

test('while the dictionary is not there, a missing translation still arrives', async () => {
  const { find } = ai({ 1: 'שלום!' });
  assert.deepEqual((await find(message(['Hello!']), { index: null })).map(s => [s.native, s.words]), [['שלום!', []]]);
});
