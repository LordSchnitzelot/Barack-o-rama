/* Automated tests for mistakes.js: what is wrong in a sentence answer. Run with:  node --test
   They use the real dictionary and sentences. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as A from './answers.js';
import { findMistakes } from './mistakes.js';
import { toDrillsData } from './drill-data.js';
import { addMistakes } from './weak-spots.js';
import pack from './packs/en-he/pack.js';

const read = f => JSON.parse(readFileSync('packs/en-he/drills/' + f, 'utf8'));
const data = toDrillsData({ target: read('dictionary-en.json'), native: read('dictionary-he.json'), sentences: read('sentences.json') }, pack.drills.hearing);
const sentence = text => data.sentences.find(s => s.text === text) || assert.fail('no such sentence: ' + text);
/* { sure, kinds: the kinds of mistakes, blamed: the sentence's words that count as not known } */
function check(s, answer) {
  assert.ok(!A.checkSentenceAnswer(data, s, answer), `${s.text}: "${answer}" is right`);
  const { sure, mistakes } = findMistakes(data, pack, s, answer);
  return { sure, kinds: [...new Set(mistakes.map(m => m.kind))], blamed: A.missedTags(data, s, answer, mistakes.filter(m => m.kind === 'word').map(m => m.better)).map(t => t.text) };
}

/* [ the sentence, a wrong answer, the kinds that are fair ] */
const WRONG = [
  ['הבן שלי תינוק.', 'my son baby', 'be articles'], ['אני תמיד שוכח את השם שלו.', 'I always forgetting his name', 'present'],
  ['היא חברה שלי.', 'she my friend', 'be'], ['הוא אח שלי.', 'he is brother my', 'order'], ['אנחנו שמחים.', 'we is happy', 'be'],
  ['אמא שלי מורה.', 'my mother is teacher', 'articles'], ['אני אוהב קפה.', 'I loves coffee', 'agreement'],
  ['איפה השירותים?', 'where the bathroom', 'be'], ['אני לא יודע.', 'I not know', 'negatives'], ['אני לא מאמין.', 'I no believe it', 'negatives'],
  ['אני מכיר אותו.', 'I know he', 'pronouns'], ['היא שותה תה כל בוקר.', 'she drink tea every morning', 'agreement'],
  ['היא שותה תה כל בוקר.', 'she is drinking tea every morning', 'be present'], ['אכלנו פיצה אתמול.', 'we eat pizza yesterday', 'past'],
  ['הוא היה כועס מאוד.', 'he is very angry', 'be'], ['אני אתקשר מחר.', 'I call tomorrow', 'future'], ['אתם רוצים לבוא?', 'you want come', 'questions infinitives'],
  ['אני רוצה להודות לאמא שלי.', 'I want thank my mom', 'infinitives'], ['שמתי את המפתח על השולחן.', 'I put the key under the table', 'prepositions other'],
  ['זה היום הכי טוב בחיים שלי.', 'this is the most good day of my life', 'comparison other'], ['מתי אתה קם?', 'when you get up', 'questions'],
];
test('English answers: the kind of grammar mistake is named, and no word is blamed for it', () => {
  for (const [text, answer, fair] of WRONG) {
    const r = check(sentence(text), answer), kinds = fair.split(' ');
    assert.ok(r.kinds.length && r.kinds.every(k => kinds.includes(k)), `${text} <- ${answer}: ${r.kinds}`);
    assert.deepEqual(r.blamed, [], answer);
    if (!kinds.some(k => k === 'order' || k === 'other')) assert.ok(r.sure, answer);
  }
});

test('Hebrew answers: what was misunderstood', () => {
  const is = (text, answer, kinds, blamed = [], sure = !blamed.length) => assert.deepEqual(check(sentence(text), answer), { sure, kinds, blamed }, `${text} <- ${answer}`);
  is('This is my house.', 'זה בית שלי', ['articles']);
  is('They bought a new car.', 'הם קונים מכונית חדשה', ['past']);
  is('He was very angry.', 'הוא כועס מאוד', ['past']);
  is('I will help you.', 'עזרתי לך', ['future']);
  is('I lost my wallet.', 'איבדתי את הארנק שלו', ['pronouns']);
  is('I know where he lives.', 'אני יודע איפה היא גרה', ['pronouns']);
  is('The children play in the park.', 'הילד משחק בפארק', ['plurals']);
  is('We ate pizza yesterday.', 'אכלנו פיצה', ['word'], ['yesterday']);
  is('I need something to eat.', 'אני צריך משהו לשתות', ['word'], ['to eat']);
});

test('an answer in other words is not called wrong for certain', () => {
  for (const [text, answer] of [['ההורים שלי גרים בכפר.', 'my mom and dad live in a village'], ['אני מחפש את המפתח.', "I'm trying to find the key"], ['The store is closed.', 'החנות לא פתוחה'], ['תודה על העזרה.', 'I appreciate your help']])
    assert.equal(check(sentence(text), answer).sure, false, answer);
});

test('an answer that has little to do with the sentence names nothing', () => {
  for (const answer of ['hello', 'something else', 'the weather is nice today'])
    assert.deepEqual(check(sentence('הבן שלי תינוק.'), answer), { sure: false, kinds: [], blamed: [] }, answer);
  assert.deepEqual(findMistakes(data, pack, { lang: 'he', text: 'בלי תשובות' }, 'anything'), { sure: false, mistakes: [] });
});

test('every kind of mistake can become a weak spot, or is about a word', () => {
  const s = sentence('אני רוצה להודות לאמא שלי.'), { mistakes } = findMistakes(data, pack, s, 'I want thank my mom');
  const notes = addMistakes(pack, [], mistakes, { side: 'speaking', prompt: s.text, said: 'I want thank my mom', better: 'I want to thank my mom.' }, 1);
  assert.deepEqual(notes.map(n => n.grammar), ['infinitives']);
  for (const [text, answer] of WRONG) for (const m of findMistakes(data, pack, sentence(text), answer).mistakes) assert.ok(m.kind in pack.grammar || /^(word|other)$/.test(m.kind), m.kind);
});

/* One mistake at a time in the shown answer of every Hebrew sentence. A changed answer that is still
   right is left out. */
test('one mistake in any sentence: its kind is found, and grammar never blames a word', () => {
  const BE = /^(am|is|are|was|were)$/, SWAP = { he: 'she', she: 'he', we: 'they', they: 'we', his: 'her', my: 'your', your: 'my', him: 'them' };
  const past = new Map(), nouns = [];
  for (const g of Object.values(data.dicts.en)) for (const e of g) {
    const w = A.normalize(A.stripLabel(e.text)), others = e.verbForm === 'past' && e.otherForm !== undefined ? data.dicts.en[e.otherForm] : [];
    const other = others.map(o => A.normalize(A.stripLabel(o.text)).replace(/^to /, '')).find(o => !o.includes(' ')); // one word for one word
    if (other) past.set(w, other);
    if (e.pos === 'noun' && !w.includes(' ')) nouns.push(w);
  }
  let all = 0, found = 0, blamed = [], n = 0;
  const missed = [];
  for (const s of data.sentences.filter(x => x.lang === 'he')) {
    const words = A.normalize(A.plainAnswer(s.answers)).split(' '), question = /\?\s*$/.test(s.text);
    const one = (i, now, ...fair) => {
      const answer = [...words.slice(0, i), ...now, ...words.slice(i + 1)].join(' ');
      if (A.checkSentenceAnswer(data, s, answer)) return;
      const r = check(s, answer);
      all++;
      if (r.kinds.some(k => fair.includes(k))) found++; else missed.push(`${s.text} <- ${answer}: ${r.kinds}`);
      if (r.blamed.length && !fair.includes('word')) blamed.push(`${s.text} <- ${answer}: ${r.blamed}`);
    };
    words.forEach((w, i) => {
      if (BE.test(w)) one(i, [], 'be', 'present'); // "the children playing in the park" is one or the other
      if (/^(a|an|the)$/.test(w)) one(i, [], 'articles');
      if (/^(in|on|at|for|from|of|with|about)$/.test(w)) one(i, [], 'prepositions');
      if (w === 'to') one(i, [], 'prepositions', 'infinitives');
      if (SWAP[w]) one(i, [SWAP[w]], 'pronouns');
      if (/^(not|never)$/.test(w)) one(i, [], 'negatives');
      if (w === 'will') one(i, [], 'future');
      if (/^(do|does|did)$/.test(w) && question) one(i, [], 'questions');
      if (past.has(w) && past.get(w) !== w && !BE.test(w)) one(i, [past.get(w)], 'past');
      if (nouns.includes(w)) { one(i, [nouns[(n += 97) % nouns.length]], 'word'); if (words.length > 3) one(i, [], 'word'); }
    });
  }
  assert.ok(all > 300 && found / all > 0.97, `${found} of ${all}\n` + missed.join('\n'));
  assert.deepEqual(blamed, []);
});
