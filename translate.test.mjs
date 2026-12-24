/* Automated tests for translate.js. Run with:  node --test */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { translatePrompt, translateMessage, parseTranslation, createTranslator } from './translate.js';
import { buildIndex, dictionaryWords } from './dictionary.js';
import pack from './packs/en-he/pack.js';

const read = f => JSON.parse(readFileSync(new URL('./packs/en-he/drills/' + f, import.meta.url), 'utf8'));
const ix = buildIndex(read('dictionary-en.json'), read('dictionary-he.json'), pack);

/* A pretend AI: it answers with the next of these replies, and keeps what it was asked. */
const ai = (...replies) => {
  const asked = [], next = () => { const r = replies.shift(); if (r instanceof Error) throw r; return typeof r === 'string' ? r : JSON.stringify(r); };
  return { asked, translator: createTranslator(pack, { dict: () => ix, ask: async (system, messages) => { asked.push(messages[0].content); return next(); } }) };
};

test('the AI is told the dictionary\'s word for every word of the sentence', () => {
  assert.match(translatePrompt(pack), /exactly that Hebrew word/);
  assert.ok(translatePrompt(pack).includes(pack.tutor.translate));
  const words = text => ({ text, words: dictionaryWords(ix, text) });
  assert.equal(translateMessage(pack, [words('That sounds nice!'), words('Is it?')]), '1. That sounds nice!\n   (sounds = להישמע / צליל; nice = נחמד)\n2. Is it?');
  /* a word that is not in the dictionary: the AI says how it translated it */
  assert.match(translateMessage(pack, [words('A sandcastle!')]), /^1\. A sandcastle!\nAdd to the JSON "words".*\{"sandcastle":"\.\.\."\}$/);
});

test('the reply of the AI: a translation for each sentence, or nothing', () => {
  assert.deepEqual(parseTranslation('Here: {"1":" שלום! ","3":7,"words":{"Sandcastle":"ארמון חול","x":""}}', 3), { sentences: ['שלום!', '', ''], words: { sandcastle: 'ארמון חול' } });
  assert.deepEqual(parseTranslation('{"1":"שלום"}', 1), { sentences: ['שלום'], words: {} });
  assert.throws(() => parseTranslation('sorry', 1), /expected format/);
});

test('a translation with the words of the dictionary is asked for once, and kept', async () => {
  const { asked, translator } = ai({ 1: 'זה נשמע נחמד!', 2: 'לאן אתה הולך?' }, { 1: 'שלום!' });
  assert.deepEqual(await translator.sentences(['That sounds nice!', 'Where are you going?']), ['זה נשמע נחמד!', 'לאן אתה הולך?']);
  assert.equal(asked.length, 1);
  assert.deepEqual(await translator.sentences(['Hello!', 'That sounds nice!']), ['שלום!', 'זה נשמע נחמד!']); // the same sentence, the same translation
  assert.equal(asked.length, 2);
  assert.ok(!asked[1].includes('nice'));
});

test('when a word of the dictionary is missing, the AI tries once more, and the better translation is kept', async () => {
  const better = ai({ 1: 'זה נשמע נעים!', 2: 'שלום!' }, { 1: 'זה נשמע נחמד!' });
  assert.deepEqual(await better.translator.sentences(['That sounds nice!', 'Hello!']), ['זה נשמע נחמד!', 'שלום!']);
  assert.match(better.asked[1], /^1\. That sounds nice!\n.*\n   Your last translation was "זה נשמע נעים!"\. Write it again with this: nice = נחמד\. [^\n]*$/); // only the sentence that needs it
  const same = ai({ 1: 'זה נשמע נעים!' }, { 1: 'אני שומע משהו נעים' });
  assert.deepEqual(await same.translator.sentences(['That sounds nice!']), ['זה נשמע נעים!']);
  assert.equal(same.asked.length, 2); // and not a third time
  const broken = ai({ 1: 'זה נשמע נעים!' }, new Error('out of order'));
  assert.deepEqual(await broken.translator.sentences(['That sounds nice!']), ['זה נשמע נעים!']);
});

test('a translation that did not arrive can be asked for again', async () => {
  const { translator } = ai(new Error('no internet'), { 1: 'שלום!' });
  await assert.rejects(translator.sentences(['Hello!']), /no internet/);
  assert.deepEqual(await translator.sentences(['Hello!']), ['שלום!']);
  const empty = ai({}, {});
  assert.deepEqual(await empty.translator.sentences(['Hello!']), ['']);
});

test('only a word that is not in the dictionary gets its meaning from the AI', async () => {
  const text = 'We made a sandcastle.', { asked, translator } = ai({ 1: 'עשינו ארמון חול.', words: { sandcastle: 'ארמון חול' } }, { words: { sandcastle: 'טירת חול' } });
  await translator.sentences([text]);
  assert.equal(await translator.word(text, 'sandcastle'), 'ארמון חול'); // it came with the sentence
  assert.equal(asked.length, 1);
  const late = ai({ words: { sandcastle: 'ארמון חול' } });
  assert.equal(await late.translator.word(text, 'sandcastle'), 'ארמון חול'); // the sentence was never translated
  assert.equal(await late.translator.word(text, 'sandcastle'), 'ארמון חול');
  assert.equal(late.asked.length, 1);
});
