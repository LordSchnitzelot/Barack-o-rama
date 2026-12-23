/* Automated tests for tutor.js. Run with:  node --test */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './tutor.js';
import pack from './packs/en-he/pack.js';

test('the pack names both languages and a voice for each', () => {
  assert.equal(pack.target.code, 'en');
  assert.equal(pack.native.code, 'he');
  assert.ok(pack.target.voice && pack.native.voice);
  for (const k of ['beginner', 'intermediate', 'advanced']) assert.ok(pack.tutor.levels[k]);
  for (const k of ['live', 'end', 'off']) assert.ok(pack.tutor.corrections[k]);
});

test('the tutor prompt includes the rules, level, corrections and reply format', () => {
  const p = T.tutorPrompt(pack, { level: 'beginner' }, { corrections: 'off' });
  assert.ok(p.includes(pack.tutor.rules[0]));
  assert.ok(p.includes(pack.tutor.levels.beginner));
  assert.ok(p.includes(pack.tutor.corrections.off));
  assert.ok(!p.includes(pack.tutor.corrections.live));
  assert.ok(p.includes('"en":') && p.includes('"he":') && p.includes('"struggled"'));
  assert.ok(p.includes('Nothing is known yet'));
});

test('unknown or missing settings fall back to the defaults', () => {
  const p = T.tutorPrompt(pack);
  assert.ok(p.includes(pack.tutor.levels.intermediate));
  assert.ok(p.includes(pack.tutor.corrections.live));
});

test('the tutor is told about the newest flagged words and weak spots', () => {
  const words = Array.from({ length: 30 }, (_, i) => ({ w: 'word' + i, m: 'מילה' }));
  const p = T.tutorPrompt(pack, { words, weakSpots: ['past tense'] });
  assert.ok(p.includes('word29 (מילה)'));
  assert.ok(p.includes('word10'));
  assert.ok(!p.includes('word9 '));
  assert.ok(p.includes('past tense'));
  assert.ok(!p.includes('Nothing is known yet'));
});

test('a reply is read into the shared shape', () => {
  const text = 'Sure! ```json\n{"sentences":[{"en":"Do you like ships?","he":"אתה אוהב ספינות?","words":[{"w":"like","d":"to like","m":"לֶאֱהוֹב"},{"w":"ships","d":"ship","m":"סְפִינָה"}]}],"struggled":[{"w":"ship","m":"ספינה"}]}\n```';
  const r = T.parseReply(pack, text);
  assert.deepEqual(r, {
    sentences: [{ target: 'Do you like ships?', native: 'אתה אוהב ספינות?', words: [{ w: 'like', d: 'to like', m: 'לֶאֱהוֹב' }, { w: 'ships', d: 'ship', m: 'סְפִינָה' }] }],
    struggled: [{ w: 'ship', d: 'ship', m: 'ספינה' }], // a missing dictionary form falls back to the word as written
  });
});

test('missing parts of a reply are tolerated, empty sentences are dropped', () => {
  const r = T.parseReply(pack, '{"sentences":[{"en":"Hi."},{"he":"רק עברית"},{"en":"  "},{"en":"Ok?","words":[{"m":"no word"},"bad"]}]}');
  assert.deepEqual(r.sentences, [{ target: 'Hi.', native: '', words: [] }, { target: 'Ok?', native: '', words: [] }]);
  assert.deepEqual(r.struggled, []);
});

test('replies with nothing to say are refused', () => {
  assert.throws(() => T.parseReply(pack, 'no json here'), /expected format/);
  assert.throws(() => T.parseReply(pack, '{"sentences": [}'), /broken/);
  assert.throws(() => T.parseReply(pack, '{"sentences":[]}'), /empty/);
});

test('a reply survives the round trip into the conversation history', () => {
  const c = T.parseReply(pack, '{"sentences":[{"en":"It is heavier.","he":"זה כבד יותר.","words":[{"w":"heavier","t":"כבד יותר","d":"heavy","m":"כָּבֵד"}]}]}');
  assert.deepEqual(c.sentences[0].words, [{ w: 'heavier', t: 'כבד יותר', d: 'heavy', m: 'כָּבֵד' }]); // t: the translation as used
  assert.match(T.tutorPrompt(pack), /"heavier".*become "heavy"/); // comparatives use the plain adjective
  const r = T.parseReply(pack, '{"sentences":[{"en":"Hi.","he":"היי.","words":[{"w":"Hi","d":"hi","m":"היי"}]}]}');
  assert.deepEqual(T.parseReply(pack, T.replyToHistory(pack, r)), r);
});

test('with live corrections a reminder to look for mistakes stands next to the learner\'s words', () => {
  const opener = { role: 'user', content: '(The learner has just opened the app in the evening and is waiting for you.) Start.' };
  const said = [opener, { role: 'assistant', content: '{}' }, { role: 'user', content: 'okay I ready' }];
  const sent = T.withReminder(said, { corrections: 'live' });
  assert.match(sent[2].content, /^okay I ready\n\(.*"fix"/);
  assert.equal(said[2].content, 'okay I ready'); // the conversation itself stays as it was
  assert.deepEqual(T.withReminder(said, { corrections: 'end' }), said);
  assert.deepEqual(T.withReminder([opener], { corrections: 'live' }), [opener]); // nothing said yet
});

test('with live corrections the tutor writes the corrected sentence first', () => {
  for (const mode of ['chat', 'guide']) {
    assert.match(T.tutorPrompt(pack, {}, { corrections: 'live' }, mode), /\{"fix":/);
    assert.match(T.tutorPrompt(pack, {}, {}, mode), /\{"fix":/); // the default
    for (const corrections of ['end', 'off']) assert.ok(!T.tutorPrompt(pack, {}, { corrections }, mode).includes('"fix"'));
  }
  const r = T.parseReply(pack, '{"fix":" I went home. ","fix_he":"הלכתי הביתה.","sentences":[{"en":"Was it late?","he":"היה מאוחר?"}]}');
  assert.deepEqual(r.fix, { target: 'I went home.', native: 'הלכתי הביתה.' });
  assert.match(T.replyToHistory(pack, r), /^\{"fix":"I went home\.","fix_he":"הלכתי הביתה\."/); // kept in the history, still first
  assert.deepEqual(T.parseReply(pack, T.replyToHistory(pack, r)), r);
  const none = T.parseReply(pack, '{"fix":"","fix_he":"","sentences":[{"en":"Hi."}]}');
  assert.equal(none.fix, null);
  assert.match(T.replyToHistory(pack, none), /^\{"fix":""/);
  assert.ok(!('fix' in T.parseReply(pack, '{"sentences":[{"en":"Hi."}]}')));
});

test('the app says the correction, only when there was a mistake, and only once', () => {
  const letters = x => x.toLowerCase().replace(/[^a-z]/g, ''), has = (a, b) => letters(a).includes(letters(b));
  const read = d => T.parseReply(pack, JSON.stringify(d)), ask = { en: 'Was it late?', he: 'היה מאוחר?' };
  const kept = T.checkFix(pack, read({ fix: 'I went home.', fix_he: 'הלכתי הביתה.', sentences: [{ en: 'We say: I went home.', he: '' }, { en: 'I went home, too.', he: '' }, ask] }), 'I goed home', has);
  assert.deepEqual(T.fixSentence(pack, kept.fix), { target: 'We say: I went home.', native: 'אומרים: הלכתי הביתה.', words: [] });
  assert.deepEqual(kept.sentences.map(s => s.target), ['I went home, too.', 'Was it late?']); // the tutor's own repeat is left out
  assert.match(T.transcriptText(pack, [{ role: 'assistant', content: T.replyToHistory(pack, kept) }]), /^Tutor: We say: I went home\. I went home, too\. Was it late\?$/);
  /* the model wrote the app's words itself */
  assert.deepEqual(read({ fix: 'We say: I went home', fix_he: 'אומרים: הלכתי הביתה.', sentences: [ask] }).fix, { target: 'I went home.', native: 'הלכתי הביתה.' });
  /* the same sentence with a comma is not a correction, and neither is anything before the learner speaks */
  assert.equal(T.checkFix(pack, read({ fix: 'I am fine, thank you.', sentences: [ask] }), 'I am fine thank you', has).fix, null);
  assert.equal(T.checkFix(pack, read({ fix: 'I like it.', sentences: [ask] }), 'yes I like it it is good', has).fix, null); // only a part of it
  assert.equal(T.checkFix(pack, read({ fix: 'Hello!', sentences: [ask] }), undefined, has).fix, null);
  /* a reply that is nothing but the correction still counts */
  assert.equal(T.checkFix(pack, read({ fix: 'I went home.', sentences: [] }), 'I goed home', has).fix.target, 'I went home.');
  assert.throws(() => read({ fix: '', sentences: [] }), /empty/);
});

test('what shows which words the learner did not know', () => {
  const reply = d => ({ role: 'assistant', content: T.replyToHistory(pack, T.parseReply(pack, JSON.stringify(d))) }), said = content => ({ role: 'user', content });
  const { asked, fixed } = T.askedAndFixed(pack, [
    said('(The learner has just opened the app.) Start.'), reply({ fix: '', sentences: [{ en: 'Hello! What is new?' }] }),
    said('What means borrow'), reply({ fix: 'What does borrow mean?', sentences: [{ en: 'To take something for a short time.' }] }),
    said('how do you say the thing for the rain'), reply({ fix: '', sentences: [{ en: 'It is an umbrella.' }] }),
    said('I goed home'), reply({ fix: 'I went home.', sentences: [{ en: 'When?' }] }),
    said('at five'), reply({ sentences: [{ en: 'Good.' }] }),
  ]);
  assert.deepEqual(asked, ['What means borrow', 'It is an umbrella.']); // a word asked for is in the answer
  assert.deepEqual(fixed, [{ said: 'What means borrow', better: 'What does borrow mean?' }, { said: 'I goed home', better: 'I went home.' }]);
  for (const v of ['to be', 'was', 'could']) assert.match(v, pack.tutor.helpers);
  for (const v of ['to borrow', 'to believe', 'handle']) assert.doesNotMatch(v, pack.tutor.helpers);
});

test('How do I say it: prompt and reply', () => {
  assert.ok(T.howDoISayPrompt(pack).includes('"phrase"'));
  assert.equal(T.parsePhrase('{"phrase":" I would like a coffee "}'), 'I would like a coffee');
  assert.throws(() => T.parsePhrase('{"phrase":""}'), /empty/);
});

test('the reply format asks for dictionary forms and phrases', () => {
  const p = T.tutorPrompt(pack);
  assert.ok(p.includes('"d":"its dictionary form"'));
  assert.ok(p.includes(pack.tutor.dictionaryForm));
  assert.ok(p.includes('phrasal verb'));
});

test('words and phrases are marked in the sentence', () => {
  const words = [{ w: 'up', d: 'up', m: '' }, { w: 'gave up', d: 'gave up', m: 'וִיתֵּר' }, { w: 'cigarettes', d: 'cigarette', m: 'סִיגַרְיָה' }];
  const parts = T.markWords('I gave up cigarettes. Cup up!', words);
  assert.deepEqual(parts.map(p => p.word ? '[' + p.text + ']' : p.text).join(''), 'I [gave up] [cigarettes]. Cup [up]!');
  assert.equal(parts[1].word.d, 'gave up');
  assert.deepEqual(T.markWords('Gave Up.', words).map(p => p.text), ['Gave Up', '.']); // any letter case
  assert.deepEqual(T.markWords('No words here.', []), [{ text: 'No words here.' }]);
});

test('the reply format shows a worked example, and the example follows its own rules', () => {
  assert.ok(T.tutorPrompt(pack).includes(JSON.stringify(pack.tutor.example)));
  const r = T.parseReply(pack, JSON.stringify({ sentences: [pack.tutor.example] }));
  const marked = T.markWords(r.sentences[0].target, r.sentences[0].words).filter(p => p.word).map(p => p.text);
  assert.deepEqual(marked, pack.tutor.example.words.map(x => x.w)); // every word is found in the sentence, in order
});

test('a phrasal verb the AI split in two is joined back into one phrase', () => {
  const P = pack.target.particles;
  const r = T.parseReply(pack, JSON.stringify({ sentences: [{ en: 'You gave up coffee, so why not give it up again?', he: '', words: [
    { w: 'gave', d: 'gave', m: 'וִיתַּרְתָּ' }, { w: 'up', d: 'up', m: 'וִיתַּרְתָּ' }, { w: 'coffee', d: 'coffee', m: 'קָפֶה' }, { w: 'give', d: 'to give', m: 'לְוַתֵּר' }] }] }));
  const words = r.sentences[0].words;
  assert.deepEqual(words.map(x => x.w), ['gave', 'coffee', 'give', 'gave up']); // "up" with the meaning of "gave" is gone
  assert.deepEqual(words[3], { w: 'gave up', d: 'gave up', m: 'וִיתַּרְתָּ' });
  const marked = T.markWords(r.sentences[0].target, words).filter(p => p.word).map(p => p.text);
  assert.deepEqual(marked, ['gave up', 'coffee', 'give']);

  const split = T.joinSplitPhrases('Give it up!', [{ w: 'Give', d: 'to give', m: 'לְוַתֵּר' }, { w: 'up', d: 'up', m: 'לְוַתֵּר' }], P);
  assert.deepEqual(split, [{ w: 'Give', d: 'to give', m: 'לְוַתֵּר' }, { w: 'Give it up', d: 'to give up', m: 'לְוַתֵּר' }]);
  assert.deepEqual(T.markWords('Give it up!', split).filter(p => p.word).map(p => p.text), ['Give it up']);
});

test('a particle with its own meaning is left alone', () => {
  const words = [{ w: 'looked', d: 'looked', m: 'הִסְתַּכֵּל' }, { w: 'up', d: 'up', m: 'לְמַעְלָה' }];
  assert.deepEqual(T.joinSplitPhrases('She looked up at the sky.', words, pack.target.particles), words);
  const far = [{ w: 'gave', d: 'gave', m: 'נָתַן' }, { w: 'up', d: 'up', m: 'נָתַן' }];
  assert.deepEqual(T.joinSplitPhrases('I gave my old red bike up.', far, pack.target.particles), far); // more than 3 words apart
});

test('asking the AI which entry is meant', () => {
  assert.ok(T.choosePrompt(pack).includes('"choice"'));
  const m = T.chooseMessage('She runs a shop.', 'to run', [{ text: 'to run', meaning: 'לָרוּץ' }, { text: 'to run (a business)', meaning: 'לְנַהֵל' }]);
  assert.ok(m.includes('1. to run = לָרוּץ') && m.includes('2. to run (a business) = לְנַהֵל'));
  assert.equal(T.parseChoice('{"choice": 2}', 2), 1);
  assert.equal(T.parseChoice('{"choice": 0}', 2), -1);
  assert.equal(T.parseChoice('{"choice": 7}', 2), -1);
});

test('Guide mode adds the teacher instructions and exercise types', () => {
  const chat = T.tutorPrompt(pack), guide = T.tutorPrompt(pack, {}, {}, 'guide');
  assert.ok(!chat.includes(pack.guide.role));
  assert.ok(guide.includes(pack.guide.role));
  for (const x of pack.guide.exercises) assert.ok(guide.includes(x.name));
});

test('a long conversation: the last replies are sent in full, and what came before as short text', () => {
  const reply = n => T.replyToHistory(pack, { sentences: [{ target: `Reply ${n}.`, native: 'שלום', words: [{ w: 'reply', d: 'reply', m: 'תְּשׁוּבָה' }] }], struggled: [] });
  const msgs = [{ role: 'user', content: '(The learner has just opened the app and is waiting for you.) Start.' }];
  for (let n = 1; n <= 40; n++) {
    msgs.push({ role: 'assistant', content: reply(n) }, { role: 'user', content: `Answer ${n}` });
    const sent = T.recentMessages(pack, msgs);
    if (n <= 2) { assert.deepEqual(sent, msgs); continue; }
    assert.equal(sent.length, 5);
    assert.deepEqual(sent.slice(1), msgs.slice(-4)); // the last two replies, and the answers to them
    assert.match(sent[0].content, new RegExp(`Tutor: Reply ${n - 2}\\.\\nThen the learner said:\\)\\nAnswer ${n - 2}$`));
    assert.equal(sent[0].content.includes('Learner: Answer 1\n'), n > 3 && n <= 33); // very old messages are left out
    assert.ok(!sent[0].content.includes('just opened'));
  }
  assert.ok(JSON.stringify(T.recentMessages(pack, msgs)).length < 3000);
});

test('the end-of-session summary: transcript, prompt and reply', () => {
  const msgs = [
    { role: 'user', content: '(The learner has just opened the app and is waiting for you.) Start.' },
    { role: 'assistant', content: '{"sentences":[{"en":"Hi!","he":"היי!"},{"en":"How are you?"}]}' },
    { role: 'user', content: 'I am fine' },
  ];
  assert.equal(T.transcriptText(pack, msgs), 'Tutor: Hi! How are you?\nLearner: I am fine');
  assert.ok(T.summaryPrompt(pack, { corrections: 'end' }).includes('"corrections"'));
  assert.ok(T.summaryPrompt(pack, { corrections: 'off' }).includes('Leave "corrections" empty'));
  const s = T.parseSummary('{"summary":"Good!","corrections":[{"said":"I go","better":"I went"},{"said":""}],"weakSpots":[{"note":"past tense","kind":"speaking"},{"note":"idioms","kind":"other"},{"kind":"speaking"}],"words":[{"w":"went","d":"went","m":"הָלַךְ"}]}');
  assert.deepEqual(s, {
    summary: 'Good!', corrections: [{ said: 'I go', better: 'I went' }],
    weakSpots: [{ note: 'past tense', kind: 'speaking' }, { note: 'idioms', kind: 'speaking' }],
    words: [{ w: 'went', d: 'went', m: 'הָלַךְ' }],
  });
});

test('only the newest weak spots are given to the tutor', () => {
  const p = T.tutorPrompt(pack, { weakSpots: Array.from({ length: 12 }, (_, i) => `spot${i};`) });
  assert.ok(p.includes('spot11;') && p.includes('spot4;'));
  assert.ok(!p.includes('spot3;'));
});

test('Drills: the instructions for checking a sentence', () => {
  const en = T.sentenceCheckPrompt(pack, pack.target), he = T.sentenceCheckPrompt(pack, pack.native);
  for (const [kind, g] of Object.entries(pack.grammar)) {
    assert.ok(en.includes(`"${kind}": ${g.about}`), kind);
    assert.equal(he.includes(`"${kind}":`), !!g.heard, kind + ' in a Hebrew answer');
  }
  for (const p of [en, he]) assert.ok(p.includes('"mistakes"') && p.includes('"same_meaning"') && p.includes('"word"'));
  assert.ok(en.includes(pack.check.en[0]) && !en.includes(pack.check.he[0]));
  assert.ok(he.includes(pack.check.he[0]) && !he.includes(pack.check.en[0]));
  const m = T.sentenceCheckMessage(pack, { lang: 'he', text: 'הבן שלי תינוק.', answers: 'My son is a baby' }, 'my son baby', pack.target);
  assert.equal(m, 'Sentence (Hebrew): הבן שלי תינוק.\nRight answers (English): My son is a baby\nThe learner said (English): my son baby');
});

test('Drills: any real mistake makes a sentence wrong, even when the AI says the meaning is the same', () => {
  const letters = x => x.toLowerCase().replace(/[^\p{L}]/gu, ''), same = (a, b) => letters(a) === letters(b);
  const read = d => T.parseCheck(JSON.stringify(d), same);
  assert.deepEqual(read({ mistakes: [{ kind: 'present', said: 'forgetting', should_be: 'forget' }], same_meaning: true, note: ' Use "forget". ' }),
    { correct: false, mistakes: [{ kind: 'present', said: 'forgetting', better: 'forget' }], note: 'Use "forget".' });
  /* a missing word has nothing in "said" */
  assert.deepEqual(read({ mistakes: [{ kind: 'be', said: '', should_be: 'is' }], same_meaning: false }).mistakes, [{ kind: 'be', said: '', better: 'is' }]);
  /* a second way in brackets is left out, so the word can be found */
  assert.equal(read({ mistakes: [{ kind: 'word', said: 'cried', should_be: 'laughed (or were laughing)' }], same_meaning: false }).mistakes[0].better, 'laughed');
  assert.equal(read({ mistakes: [], same_meaning: true, note: '' }).correct, true);
  assert.equal(read({ mistakes: [], same_meaning: false, note: 'Another meaning.' }).correct, false);
  /* an answer in the learner's own language is about the meaning, not about the choice of words */
  const word = { kind: 'word', said: 'אתן לך צלצול', should_be: 'אתקשר' }, past = { kind: 'past', said: 'התקשרתי', should_be: 'אתקשר' };
  assert.equal(read({ means: 'I will give you a call', mistakes: [word], same_meaning: true }).correct, true);
  assert.equal(read({ means: 'I will give you a call', mistakes: [word], same_meaning: false }).correct, false);
  assert.equal(read({ means: 'I called you', mistakes: [past], same_meaning: true }).correct, false);
  assert.equal(read({ mistakes: [word], same_meaning: true }).correct, false); // in the language being learned the words count
  /* capital letters and punctuation are not mistakes */
  assert.deepEqual(read({ mistakes: [{ kind: 'other', said: 'how are you', should_be: 'How are you?' }], same_meaning: true }), { correct: true, mistakes: [], note: '' });
});

test('Drills: a check that cannot be read is an error, not a right or wrong answer', () => {
  assert.throws(() => T.parseCheck('Looks good to me!'), /expected format/);
  assert.throws(() => T.parseCheck('{"answer":"yes"}'), /expected format/);
  assert.equal(T.parseCheck('{"mistakes":[{"kind":"word"},null,"bad"],"same_meaning":true}').correct, true); // empty items say nothing
});
