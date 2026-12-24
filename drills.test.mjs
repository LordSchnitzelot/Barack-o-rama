/* Automated tests for drills.js. Run with:  node --test
   Uses small made-up sample data, not real dictionary content. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from './drills.js';
import { checkWordAnswer } from './answers.js';

/* A fixed random number generator, so every run picks the same drills. */
function seeded(seed = 1) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const always = v => () => v;
const clock = (t = 1_000_000) => { const c = () => c.t; c.t = t; return c; };

const sample = () => ({
  target: 'en', native: 'he',
  dicts: {
    en: {
      1: [{ text: 'dog', rank: 2 }],
      2: [{ text: 'big', rank: 5 }, { text: 'large', rank: 50 }],
      3: [{ text: 'bat (animal)', rank: 40 }],
      4: [{ text: 'bat (sports)', rank: 41 }],
      5: [{ text: 'went', rank: 10 }],
      6: [{ text: 'to go', rank: 12 }],
      7: [{ text: 'book', rank: 8 }],
      8: [{ text: 'these', rank: 3 }, { text: 'those', rank: 20 }],
      9: [{ text: 'read (past tense)', rank: 30, sayAs: 'red' }],
    },
    he: {
      1: [{ text: 'כֶּלֶב', rank: 2 }],
      2: [{ text: 'גָּדוֹל', rank: 5, forms: ['גְּדוֹלָה', 'גְּדוֹלִים', 'גְּדוֹלוֹת'] }],
      3: [{ text: 'עֲטַלֵּף', rank: 40 }],
      4: [{ text: 'אַלָּה', rank: 41 }],
      5: [{ text: 'הָלַךְ', rank: 10, forms: ['הָלְכָה', 'הָלַכְתִּי', 'הָלַכְתָּ', 'הָלְכוּ'] }],
      6: [{ text: 'לָלֶכֶת', rank: 12 }],
      7: [{ text: 'סֵפֶר', rank: 8 }],
      8: [{ text: 'אֵלֶּה', rank: 3 }],
      9: [{ text: 'קָרָא', rank: 30 }],
    },
  },
  sentences: [
    { id: 'en1', lang: 'en', text: 'The dog is big.', difficulty: 1, tags: [{ group: '1', word: 0 }, { group: '2', word: 0 }] },
    { id: 'he1', lang: 'he', text: 'הַכֶּלֶב גָּדוֹל.', difficulty: 1, tags: [{ group: '1', word: 0 }, { group: '2', word: 0 }] },
    { id: 'en2', lang: 'en', text: 'These dogs went.', difficulty: 2, tags: [{ group: '8', word: 0 }, { group: '1', word: 0 }, { group: '5', word: 0 }] },
  ],
});
const fresh = () => ({ progress: {} });
const ref = (group, word = 0) => ({ group: String(group), word });

test('spokenText: the "say as" spelling for the voice', () => {
  assert.equal(D.spokenText({ text: 'read (past tense)', sayAs: 'red' }), 'red');
  assert.equal(D.spokenText({ text: 'bat (sports)' }), 'bat (sports)'); // labels are spoken as written
});

/* ---------- Spaced repetition ---------- */

test('spaced repetition: right answers wait longer, a wrong one comes back at once', () => {
  /* due is counted in drills answered */
  const r = D.newRecord(0);
  D.review(r, true, 0);
  assert.equal(r.due, D.INTERVALS[1]);
  D.review(r, true, 0);
  D.review(r, true, 0);
  assert.equal(r.level, 3);
  assert.equal(r.due, D.INTERVALS[3]);
  D.review(r, false, 100, 100);
  assert.equal(r.level, 0);
  assert.equal(r.due, 100);
  assert.equal(r.weak, true);
});

test('spaced repetition: weak until right twice in a row; never retired', () => {
  const r = D.newRecord(0);
  D.review(r, false, 0);
  D.review(r, true, 0);
  assert.equal(r.weak, true);
  D.review(r, true, 0);
  assert.equal(r.weak, false);
  for (let i = 0; i < 20; i++) D.review(r, true, 0);
  assert.equal(r.level, D.INTERVALS.length - 1);
  assert.equal(r.due, D.INTERVALS[D.INTERVALS.length - 1]); // still comes back, every 1,000 drills
});

test('progress is kept per word and per direction', () => {
  const d = sample(), p = fresh(), now = clock();
  const s = D.startSession(d, p, { mode: 'comprehension', size: 1, rng: always(0.9), now });
  const dr = D.nextDrill(s);
  D.recordAnswer(s, dr, { correct: false });
  assert.equal(D.getRecord(p, dr.item, 'understand').weak, true);
  assert.equal(D.getRecord(p, dr.item, 'say'), null);
  assert.equal(D.getRecord(p, ref(2, 1), 'understand'), null); // "large" untouched when "big" is missed
});

test('flagWord: source picks the direction', () => {
  const p = fresh();
  D.flagWord(p, ref(7), 'tapped', 5);
  D.flagWord(p, ref(1), 'how-do-I-say-it', 5);
  assert.equal(D.getRecord(p, ref(7), 'understand').weak, true);
  assert.equal(D.getRecord(p, ref(7), 'say'), null);
  assert.equal(D.getRecord(p, ref(1), 'say').weak, true);
  assert.equal(D.getRecord(p, ref(1), 'say').flags[0].source, 'how-do-I-say-it');
});

/* ---------- Item selection mix ---------- */

/* 30 made-up words: 10 weak, 10 known and due, 10 never seen. */
function bigSetup() {
  const d = { target: 'en', native: 'he', dicts: { en: {}, he: {} }, sentences: [] };
  for (let i = 0; i < 30; i++) {
    d.dicts.en[i + 1] = [{ text: 'word' + i, rank: i }];
    d.dicts.he[i + 1] = [{ text: 'מילה' + i, rank: i }];
  }
  const p = fresh(), now = clock();
  for (let i = 0; i < 20; i++)
    for (const dir of ['understand', 'say']) {
      const r = D.newRecord(0);
      D.review(r, true, 0);
      if (i < 10) D.review(r, false, 0); // weak
      p.progress[i + 1 + ':0'] = { ...(p.progress[i + 1 + ':0'] || {}), [dir]: r };
    }
  p.count = 5; // the known words are due
  return { d, p, now };
}

test('selection mix: 4 new, 4 weak, 2 known in a session of 10', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { d, p, now } = bigSetup();
    const s = D.startSession(d, p, { mode: 'words', rng: seeded(seed), now });
    const count = { new: 0, weak: 0, known: 0 };
    let dr;
    while ((dr = D.nextDrill(s))) count[dr.bucket]++;
    assert.deepEqual(count, { new: 4, weak: 4, known: 2 }, 'seed ' + seed);
  }
});

test('selection mix: known words come up only when due', () => {
  const { d, p, now } = bigSetup();
  p.count = 0; // nothing known is due yet
  const s = D.startSession(d, p, { mode: 'words', rng: seeded(3), now });
  let dr;
  while ((dr = D.nextDrill(s))) assert.notEqual(dr.bucket, 'known');
  assert.equal(s.history.length, 10); // the session is still full
});

test('selection mix: an empty bucket is filled from the others', () => {
  const d = sample(), p = fresh(), now = clock();
  const s = D.startSession(d, p, { mode: 'words', size: 5, rng: seeded(2), now });
  const got = [];
  let dr;
  while ((dr = D.nextDrill(s))) { got.push(dr.bucket); D.recordAnswer(s, dr, { correct: true }); }
  assert.equal(got.length, 5); // the session is still full, with no weak words to use
  assert.ok(!got.includes('weak'));
  assert.equal(got[0], 'new');
});

test('a word learned in one direction is not new again in the other', () => {
  const d = sample(), p = fresh(), now = clock();
  const s = D.startSession(d, p, { mode: 'words', rng: seeded(2), now });
  const first = D.nextDrill(s);
  D.recordAnswer(s, first, { correct: true });
  const other = first.dir === 'say' ? 'understand' : 'say';
  const c = D.candidates(D.startSession(d, p, { now }), other); // a new session: the word is not recent
  assert.ok(!c.new.some(w => D.wordKey(w) === D.wordKey(first.item)));
  assert.ok(c.known.some(w => D.wordKey(w) === D.wordKey(first.item)));
});

test('placement: common words are assumed known and come up only as quick checks', () => {
  const d = sample(), p = fresh(), now = clock();
  const s = D.startSession(d, p, { mode: 'comprehension', rng: always(0.9), now, placement: 10 });
  const c = D.candidates(s, 'understand');
  const texts = list => list.map(w => d.dicts.en[w.group][w.word].text);
  assert.deepEqual(texts(c.assumed).sort(), ['big', 'book', 'dog', 'these', 'went']); // rank 10 or less
  assert.ok(!texts(c.new).includes('dog'));
  let dr;
  while ((dr = D.nextDrill(s)) && dr.bucket !== 'new') D.recordAnswer(s, dr, { correct: true });
  assert.equal(d.dicts.en[dr.item.group][dr.item.word].text, 'to go'); // new words start after rank 10
  /* With no review due, the known slots check an assumed word, and a right answer makes it known. */
  let check;
  while ((check = D.nextDrill(s)) && !check.assumed) D.recordAnswer(s, check, { correct: true });
  assert.ok(check && check.assumed && check.intro === false);
  D.recordAnswer(s, check, { correct: true });
  assert.equal(D.getRecord(p, check.item, 'understand').level, D.KNOWN_LEVEL);
  assert.equal(D.getRecord(p, check.item, 'say').level, D.KNOWN_LEVEL);
});

test('placement: an assumed word that is missed becomes weak', () => {
  const d = sample(), p = fresh(), now = clock();
  const s = D.startSession(d, p, { mode: 'comprehension', rng: always(0.9), now, placement: 50 });
  let dr;
  while ((dr = D.nextDrill(s)) && !dr.assumed) D.recordAnswer(s, dr, { correct: true });
  D.recordAnswer(s, dr, { correct: false });
  assert.equal(D.getRecord(p, dr.item, 'understand').weak, true);
});

test('placement: a word missed one way stays weak when it is right the other way', () => {
  const d = sample(), p = fresh(), now = clock();
  const s = D.startSession(d, p, { mode: 'comprehension', rng: always(0.9), now, placement: 50 });
  let dr;
  while ((dr = D.nextDrill(s)) && !dr.assumed) D.recordAnswer(s, dr, { correct: true });
  D.recordAnswer(s, dr, { correct: false }); // missed in Understand
  /* The same word as a quick check in Say, answered right. */
  D.recordAnswer(s, { type: 'word', dir: 'say', bucket: 'known', item: dr.item, assumed: true }, { correct: true });
  assert.equal(D.getRecord(p, dr.item, 'say').level, D.KNOWN_LEVEL);
  assert.equal(D.getRecord(p, dr.item, 'understand').weak, true);
});

test('placement: sentences with assumed words are ready for drills', () => {
  const d = sample(), p = fresh(), now = clock();
  const dog = { group: '1', word: 0 };
  let s = D.startSession(d, p, { now });
  assert.equal(D.sentencesFor(s, dog, 'understand').length, 0);
  s = D.startSession(d, p, { now, placement: 10 }); // dog (2) and big (5) are assumed known
  assert.deepEqual(D.sentencesFor(s, dog, 'understand').map(x => x.id), ['en1', 'en2']); // these, dog, went, big
});

test('"I already know this word": both directions known, and the session keeps its length', () => {
  const d = sample(), p = fresh(), now = clock();
  const s = D.startSession(d, p, { mode: 'words', rng: always(0.9), now });
  const dr = D.nextDrill(s);
  assert.equal(dr.intro, true);
  D.markKnown(p, dr.item, now());
  D.skipDrill(s, dr);
  assert.equal(s.history.length, 0);
  assert.equal(s.used.new, 0);
  for (const dir of ['understand', 'say']) {
    const r = D.getRecord(p, dr.item, dir);
    assert.equal(r.level, D.KNOWN_LEVEL);
    assert.equal(r.due, D.INTERVALS[D.KNOWN_LEVEL]);
  }
  assert.notDeepEqual(D.nextDrill(s).item, dr.item); // the next drill is another word
});

test('new words come most common first, with an occasional less common one', () => {
  const d = sample();
  let s = D.startSession(d, fresh(), { mode: 'comprehension', rng: always(0.9), now: clock() });
  assert.equal(D.nextDrill(s).prompt.text, 'dog'); // rank 2
  s = D.startSession(d, fresh(), { mode: 'comprehension', rng: always(0), now: clock() });
  assert.equal(D.nextDrill(s).prompt.text, 'these'); // skipped ahead to the next one
});

test('a word seen for the first time gets an intro', () => {
  const d = sample(), p = fresh();
  const s = D.startSession(d, p, { mode: 'comprehension', rng: always(0.9), now: clock() });
  const first = D.nextDrill(s);
  assert.equal(first.intro, true);
  D.recordAnswer(s, first, { correct: true });
  const s2 = D.startSession(d, p, { mode: 'speaking', rng: always(0.9), now: clock() });
  const again = D.nextDrill(s2);
  assert.deepEqual(again.item, first.item); // new in the speaking direction...
  assert.equal(again.intro, false); // ...but already introduced
});

/* ---------- Next-drill algorithm ---------- */

test('modes: comprehension and speaking pick the direction and prompt language', () => {
  const d = sample();
  let s = D.startSession(d, fresh(), { mode: 'comprehension', rng: seeded(4), now: clock() });
  let dr;
  while ((dr = D.nextDrill(s))) { assert.equal(dr.dir, 'understand'); assert.equal(dr.prompt.lang, 'en'); D.recordAnswer(s, dr, { correct: true }); }
  s = D.startSession(d, fresh(), { mode: 'speaking', rng: seeded(4), now: clock() });
  while ((dr = D.nextDrill(s))) { assert.equal(dr.dir, 'say'); assert.equal(dr.prompt.lang, 'he'); D.recordAnswer(s, dr, { correct: true }); }
});

test('mixed: comprehension and speaking come up about equally', () => {
  const n = { understand: 0, say: 0 }, rng = seeded(7);
  for (let i = 0; i < 200; i++) {
    const { d, p, now } = bigSetup();
    const s = D.startSession(d, p, { rng, now });
    n[D.nextDrill(s).dir]++;
  }
  assert.ok(Math.abs(n.understand - n.say) < 40, JSON.stringify(n));
});

test('the same word is not asked again within 3 drills', () => {
  const { d, p, now } = bigSetup();
  const s = D.startSession(d, p, { mode: 'words', size: 10, rng: seeded(5), now });
  const keys = [];
  let dr;
  while ((dr = D.nextDrill(s))) { keys.push(D.wordKey(dr.item)); D.recordAnswer(s, dr, { correct: false }); }
  for (let i = 0; i < keys.length; i++) assert.ok(!keys.slice(Math.max(0, i - 3), i).includes(keys[i]), keys.join(' '));
});

test('the session ends after its size', () => {
  const { d, p, now } = bigSetup();
  const s = D.startSession(d, p, { size: 3, rng: seeded(1), now });
  assert.ok(D.nextDrill(s) && D.nextDrill(s) && D.nextDrill(s));
  assert.equal(D.nextDrill(s), null);
});

test('speaking prompt uses the "say as" text only for the voice', () => {
  const d = sample(), p = fresh();
  const later = () => ({ understand: { ...D.newRecord(0), due: 9e15 } }); // seen, not due
  for (const g of ['1', '2', '8', '5', '6', '7', '3', '4']) p.progress[g + ':0'] = later();
  p.progress['2:1'] = later();
  p.progress['8:1'] = later();
  const s = D.startSession(d, p, { mode: 'comprehension', rng: always(0.9), now: clock() });
  const dr = D.nextDrill(s);
  assert.equal(dr.prompt.text, 'read (past tense)');
  assert.equal(dr.prompt.speak, 'red');
});

test('a new word passed with Next is learned, and is tested a few drills later', () => {
  const d = sample(), p = fresh();
  const s = D.startSession(d, p, { mode: 'comprehension', rng: always(0.9), now: clock() });
  const dr = D.nextDrill(s);
  assert.equal(dr.intro, true);
  D.learnWord(s, dr);
  assert.equal(p.count, 1);
  const { understand, say } = p.progress[D.wordKey(dr.item)];
  assert.deepEqual([understand.level, understand.due, understand.right, understand.weak], [1, 1 + D.INTERVALS[1], 0, false]);
  assert.deepEqual([say.level, say.due], [1, 1 + D.INTERVALS[2]]); // the other direction waits longer
  assert.equal(D.isReady(p, dr.item), false); // shown, but not yet answered: no sentences with it
  const later = [];
  let x;
  while ((x = D.nextDrill(s))) { later.push(x); x.intro ? D.learnWord(s, x) : D.recordAnswer(s, x, { correct: true }); }
  const at = later.findIndex(y => D.wordKey(y.item) === D.wordKey(dr.item));
  assert.ok(at >= D.REPEAT_GAP - 1, 'tested ' + (at + 1) + ' drills later');
  assert.equal(later[at].intro, false);
  assert.equal(D.isReady(p, dr.item), true);
});

test('spare places in a session go to reviews before more new words', () => {
  const { d, p, now } = bigSetup();
  for (const k of Object.keys(p.progress)) for (const r of Object.values(p.progress[k])) r.weak = false; // nothing is weak
  for (let seed = 1; seed <= 10; seed++) {
    const s = D.startSession(d, structuredClone(p), { mode: 'words', rng: seeded(seed), now });
    let dr, intros = 0;
    while ((dr = D.nextDrill(s))) if (dr.intro) intros++;
    assert.equal(intros, 4, 'seed ' + seed);
  }
});

test('Skip saves nothing, uses one place, and does not ask the word again this session', () => {
  const { d, p, now } = bigSetup();
  const before = structuredClone(p);
  const s = D.startSession(d, p, { mode: 'words', rng: seeded(3), now });
  const asked = [];
  let dr;
  while ((dr = D.nextDrill(s))) { asked.push(D.wordKey(dr.item)); D.passDrill(s, dr); }
  assert.equal(asked.length, 10);
  assert.equal(new Set(asked).size, 10);
  assert.deepEqual(p, before);
});

/* ---------- Progression from words to sentences ---------- */

test('progression: a new word is tested alone first', () => {
  const d = sample();
  const s = D.startSession(d, fresh(), { mode: 'sentences', rng: seeded(1), now: clock() });
  const dr = D.nextDrill(s);
  assert.equal(dr.type, 'word'); // no sentence fits yet, so a word drill is used
  assert.equal(dr.bucket, 'new');
});

test('progression: sentences once every word in them is ready', () => {
  const d = sample(), p = fresh(), now = clock();
  const dog = ref(1), big = ref(2);
  const r = D.review(D.newRecord(0), true, 0);
  p.progress['1:0'] = { understand: { ...r } };
  let s = D.startSession(d, p, { mode: 'sentences', rng: seeded(1), now });
  assert.equal(D.sentencesFor(s, dog, 'understand').length, 0); // "big" not ready yet
  p.progress['2:0'] = { understand: { ...r } };
  s = D.startSession(d, p, { mode: 'sentences', rng: seeded(1), now });
  assert.deepEqual(D.sentencesFor(s, dog, 'understand').map(x => x.id), ['en1']);
  assert.deepEqual(D.sentencesFor(s, big, 'say').map(x => x.id), ['he1']); // ready in either direction counts
});

test('variety: a sentence never asked comes first, and one that was asked rests for a while', () => {
  const d = sample(), p = fresh(), now = clock(), dog = ref(1);
  const ids = (mode = 'mixed') => D.sentencesFor(D.startSession(d, p, { mode, now, placement: 10 }), dog, 'understand').map(x => x.id);
  p.count = 20;
  assert.deepEqual(ids(), ['en1', 'en2']); // the easiest first
  /* Answering a sentence is what counts, not skipping it. */
  const s = D.startSession(d, p, { mode: 'sentences', now, placement: 10 });
  D.recordAnswer(s, { type: 'sentence', dir: 'understand', item: dog, sentence: d.sentences[0] }, { correct: true });
  assert.deepEqual(p.asked, { en1: 21 });
  assert.deepEqual(ids(), ['en2']);
  p.asked.en2 = 15;
  assert.deepEqual(ids(), []); // then the word is asked on its own
  assert.deepEqual(ids('sentences'), ['en2', 'en1']); // "Sentences only": the one asked longest ago
  p.count = 21 + D.SENTENCE_GAP;
  assert.deepEqual(ids(), ['en2', 'en1']);
});

/* Many words, for whole sessions. */
const manyWords = n => {
  const list = lang => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, [{ text: lang + (i + 1), rank: i + 1 }]]));
  return { target: 'en', native: 'he', dicts: { en: list('w'), he: list('m') }, sentences: [] };
};

test('a new word gets its first test soon, before many more new words', () => {
  const d = manyWords(300), p = fresh(), rng = seeded(3), now = clock(), born = {}, wait = [];
  for (let n = 0; n < 30; n++) {
    const s = D.startSession(d, p, { rng, now, placement: 100 });
    let dr, untested = 0;
    while ((dr = D.nextDrill(s))) {
      const k = D.wordKey(dr.item);
      if (dr.intro) { D.learnWord(s, dr); born[k] = p.count; } else {
        if (born[k]) { assert.equal(dr.type, 'word'); wait.push(p.count - born[k]); delete born[k]; }
        D.recordAnswer(s, dr, { correct: rng() < 0.85 });
      }
      untested = Math.max(untested, Object.keys(born).length);
    }
    assert.ok(untested <= D.MAX_WAITING, `${untested} words wait`);
    assert.equal(s.history.length, D.SESSION_SIZE);
  }
  assert.ok(wait.length > 30, `${wait.length} words tested`);
  assert.ok(Math.min(...wait) >= 3 && Math.max(...wait) <= 30, `first test after ${Math.min(...wait)} to ${Math.max(...wait)} drills`);
});

test('when there is nothing else to ask, a new word comes rather than a short session', () => {
  const d = manyWords(30), p = fresh(), s = D.startSession(d, p, { mode: 'comprehension', rng: always(0.9), now: clock(), size: 12 });
  let dr;
  while ((dr = D.nextDrill(s))) dr.intro ? D.learnWord(s, dr) : D.recordAnswer(s, dr, { correct: true });
  assert.equal(s.history.length, 12);
});

test('progression: a right sentence credits every word in it; a hint does not', () => {
  const d = sample(), p = fresh(), now = clock();
  p.count = 5;
  for (const k of ['1:0', '2:0', '8:0', '5:0']) p.progress[k] = { understand: D.review(D.newRecord(0), true, 0) };
  const s = D.startSession(d, p, { mode: 'sentences', size: 1, rng: always(0.1), now }); // 0.1: comprehension
  const dr = D.nextDrill(s);
  assert.equal(dr.type, 'sentence');
  assert.equal(dr.sentence.lang, 'en');
  const others = dr.sentence.tags.map(t => t.group + ':' + t.word).filter(k => k !== D.wordKey(dr.item));
  const hinted = dr.sentence.tags.filter(t => t.group + ':' + t.word === others[0]);
  D.recordAnswer(s, dr, { correct: true, hinted });
  assert.equal(D.getRecord(p, dr.item, 'understand').level, 2);
  const [h, ...rest] = others;
  assert.equal(p.progress[h].understand.weak, true); // needed a hint
  for (const k of rest) assert.equal(p.progress[k].understand.level, 2);
});

/* A session of one comprehension sentence, "The dog is big.", with "dog" and "big" at level 1. */
function dogIsBig(answer) {
  const d = sample(), p = fresh(), now = clock();
  p.count = 5;
  for (const k of ['1:0', '2:0']) p.progress[k] = { understand: D.review(D.newRecord(0), true, 0) };
  const s = D.startSession(d, p, { mode: 'sentences', size: 1, rng: always(0.1), now });
  const dr = D.nextDrill(s);
  assert.equal(dr.sentence.id, 'en1');
  D.recordAnswer(s, dr, answer(dr.sentence.tags));
  return { p, item: D.wordKey(dr.item), dog: p.progress['1:0'].understand, big: p.progress['2:0'].understand };
}

test('a wrong sentence blames no word when the mistake is in the grammar', () => {
  const { p, item, dog, big } = dogIsBig(() => ({ correct: false }));
  for (const r of [dog, big]) { assert.equal(r.weak, false); assert.equal(r.level, 1); assert.equal(r.wrong, 0); }
  assert.equal(p.progress[item].understand.due, p.count + D.INTERVALS[1]); // it comes back later
});

test('a wrong sentence counts only against the words that were missed', () => {
  const { dog, big } = dogIsBig(tags => ({ correct: false, missed: [tags[1]] }));
  assert.equal(big.weak, true);
  assert.equal(big.level, 0);
  assert.equal(dog.weak, false);
  assert.equal(dog.level, 1);
});

test('a word that needed a hint is marked in a wrong sentence too', () => {
  const { dog, big } = dogIsBig(tags => ({ correct: false, hinted: [tags[0]] }));
  assert.equal(dog.weak, true);
  assert.equal(big.weak, false);
});

test('a missed word of a Hebrew sentence marks the English word already started, or the most common one', () => {
  const d = sample(), p = fresh();
  const s = D.startSession(d, p, { now: clock() });
  const drill = { type: 'sentence', dir: 'say', bucket: 'known', item: ref(1), sentence: d.sentences[1] };
  const texts = () => D.wordsToMark(s, drill, drill.sentence.tags[1]).map(r => d.dicts.en[r.group][r.word].text);
  assert.deepEqual(texts(), ['big']);
  p.progress['2:1'] = { say: D.newRecord(0) };
  assert.deepEqual(texts(), ['large']);
});

test('progression: a Hebrew sentence credits the English words already started', () => {
  const d = sample(), p = fresh(), now = clock();
  p.count = 5;
  p.progress['1:0'] = { say: D.review(D.newRecord(0), true, 0) };
  p.progress['2:0'] = { say: D.review(D.newRecord(0), true, 0) }; // "big" started, "large" not
  const s = D.startSession(d, p, { mode: 'sentences', size: 1, rng: always(0.9), now });
  const dr = D.nextDrill(s);
  assert.equal(dr.sentence.id, 'he1');
  assert.equal(dr.prompt.lang, 'he');
  D.recordAnswer(s, dr, { correct: true });
  assert.equal(p.progress['1:0'].say.level, 2);
  assert.equal(p.progress['2:0'].say.level, 2);
  assert.equal(p.progress['2:1'], undefined);
});

test('word drill: saying a synonym also credits the synonym', () => {
  const d = sample(), p = fresh(), now = clock();
  p.progress['2:0'] = { say: { ...D.newRecord(0), right: 1, level: 1 } };
  const s = D.startSession(d, p, { mode: 'speaking', size: 1, rng: always(0.9), now });
  const dr = { type: 'word', dir: 'say', bucket: 'known', item: ref(2, 0), prompt: { lang: 'he', group: '2', word: 0 } };
  const c = checkWordAnswer(d, dr.prompt, 'large');
  D.recordAnswer(s, dr, { correct: c.result === 'right', matched: c.matched });
  assert.equal(p.progress['2:0'].say.level, 2);
  assert.equal(p.progress['2:1'].say.level, 1);
});

test('counting drills: every answer adds one, and a known word waits that many drills', () => {
  const d = sample(), p = fresh();
  const s = D.startSession(d, p, { mode: 'comprehension', size: 2, rng: always(0.9), now: clock() });
  const dr = D.nextDrill(s);
  D.recordAnswer(s, dr, { correct: true });
  assert.equal(p.count, 1);
  assert.equal(D.getRecord(p, dr.item, 'understand').due, 1 + D.INTERVALS[1]);
  D.recordAnswer(s, D.nextDrill(s), { correct: false });
  assert.equal(p.count, 2);
});
