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
  assert.ok(p.includes('"sentences":[{"en":"one sentence in English","he":"its Hebrew translation"}]') && p.includes('"struggled"'));
  assert.ok(p.includes(pack.tutor.translate)); // the whole sentence, freely
  assert.ok(!/"words"|dictionary/.test(p)); // the tutor says nothing about single words: the app finds them (dictionary.js, meanings.js)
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
  const text = 'Sure! ```json\n{"sentences":[{"en":"Do you like ships?","he":"אתה אוהב ספינות?"},{"en":" Me too. ","he":" גם אני. "}],"struggled":[{"w":"ship","m":"ספינה"}]}\n```';
  assert.deepEqual(T.parseReply(pack, text), { sentences: [{ target: 'Do you like ships?', native: 'אתה אוהב ספינות?' }, { target: 'Me too.', native: 'גם אני.' }], struggled: [{ w: 'ship', m: 'ספינה' }] });
});

test('missing parts of a reply are tolerated, empty sentences are dropped', () => {
  const r = T.parseReply(pack, '{"sentences":["Hi.",{"he":"רק עברית"},"  ",null,7,{"en":"Ok?"}],"struggled":["ship",{"m":"no word"},{"w":"boat"}]}');
  assert.deepEqual(r, { sentences: [{ target: 'Hi.', native: '' }, { target: 'Ok?', native: '' }], struggled: [{ w: 'boat', m: '' }] }); // the translation is asked for later (meanings.js)
});

test('replies with nothing to say are refused', () => {
  assert.throws(() => T.parseReply(pack, 'no json here'), /expected format/);
  assert.throws(() => T.parseReply(pack, '{"sentences": [}'), /broken/);
  assert.throws(() => T.parseReply(pack, '{"sentences":[]}'), /empty/);
});

test('a reply survives the round trip into the conversation history', () => {
  const r = T.parseReply(pack, '{"sentences":[{"en":"Hi.","he":"היי."},{"en":"It is heavier.","he":"זה כבד יותר."}],"struggled":[{"w":"heavy","m":"כבד"}]}');
  assert.deepEqual(T.parseReply(pack, T.replyToHistory(pack, r)), r);
  assert.equal(T.replyToHistory(pack, r), JSON.stringify({ sentences: [{ en: 'Hi.', he: 'היי.' }, { en: 'It is heavier.', he: 'זה כבד יותר.' }], struggled: [{ w: 'heavy', m: 'כבד' }] })); // as the model wrote it, so it goes on like that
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
    assert.match(T.tutorPrompt(pack, {}, { corrections: 'live' }, mode), /\{"fix":"[^"]+","fix_he":/);
    assert.match(T.tutorPrompt(pack, {}, {}, mode), /\{"fix":/); // the default
    for (const corrections of ['end', 'off']) assert.ok(!T.tutorPrompt(pack, {}, { corrections }, mode).includes('"fix"'));
  }
  const r = T.parseReply(pack, '{"fix":" I went home. ","fix_he":"הלכתי הביתה.","sentences":["Was it late?"]}');
  assert.deepEqual(r.fix, { target: 'I went home.', native: 'הלכתי הביתה.' });
  assert.match(T.replyToHistory(pack, r), /^\{"fix":"I went home\.","fix_he":"הלכתי הביתה\."/); // kept in the history, still first
  assert.deepEqual(T.parseReply(pack, T.replyToHistory(pack, r)), r);
  const none = T.parseReply(pack, '{"fix":"","fix_he":"","sentences":["Hi."]}');
  assert.equal(none.fix, null);
  assert.match(T.replyToHistory(pack, none), /^\{"fix":"","fix_he":""/);
  assert.ok(!('fix' in T.parseReply(pack, '{"sentences":["Hi."]}')));
});

test('the app says the correction, only when there was a mistake, and only once', () => {
  const letters = x => x.toLowerCase().replace(/[^a-z]/g, ''), has = (a, b) => letters(a).includes(letters(b));
  const read = d => T.parseReply(pack, JSON.stringify(d)), ask = 'Was it late?';
  const kept = T.checkFix(read({ fix: 'I went home.', sentences: ['We say: I went home.', 'I went home, too.', ask] }), 'I goed home', has);
  assert.equal(T.weSay(pack, pack.target, kept.fix.target), 'We say: I went home.');
  assert.equal(T.weSay(pack, pack.native, 'הלכתי הביתה.'), 'אומרים: הלכתי הביתה.');
  assert.deepEqual(kept.sentences.map(s => s.target), ['I went home, too.', 'Was it late?']); // the tutor's own repeat is left out
  assert.match(T.transcriptText(pack, [{ role: 'assistant', content: T.replyToHistory(pack, kept) }]), /^Tutor: We say: I went home\. I went home, too\. Was it late\?$/);
  /* the model wrote the app's words itself */
  assert.deepEqual(read({ fix: 'We say: I went home', fix_he: 'אומרים: הלכתי הביתה', sentences: [ask] }).fix, { target: 'I went home.', native: 'הלכתי הביתה.' });
  /* the same sentence with a comma is not a correction, and neither is anything before the learner speaks */
  assert.equal(T.checkFix(read({ fix: 'I am fine, thank you.', sentences: [ask] }), 'I am fine thank you', has).fix, null);
  assert.equal(T.checkFix(read({ fix: 'I like it.', sentences: [ask] }), 'yes I like it it is good', has).fix, null); // only a part of it
  assert.equal(T.checkFix(read({ fix: 'Hello!', sentences: [ask] }), undefined, has).fix, null);
  /* a reply that is nothing but the correction still counts */
  assert.equal(T.checkFix(read({ fix: 'I went home.', sentences: [] }), 'I goed home', has).fix.target, 'I went home.');
  assert.throws(() => read({ fix: '', sentences: [] }), /empty/);
});

test('what shows which words the learner did not know', () => {
  const reply = d => ({ role: 'assistant', content: T.replyToHistory(pack, T.parseReply(pack, JSON.stringify(d))) }), said = content => ({ role: 'user', content });
  const { asked, fixed } = T.askedAndFixed(pack, [
    said('(The learner has just opened the app.) Start.'), reply({ fix: '', sentences: ['Hello! What is new?'] }),
    said('What means borrow'), reply({ fix: 'What does borrow mean?', sentences: ['To take something for a short time.'] }),
    said('how do you say the thing for the rain'), reply({ fix: '', sentences: ['It is an umbrella.'] }),
    said('I goed home'), reply({ fix: 'I went home.', sentences: ['When?'] }),
    said('at five'), reply({ sentences: ['Good.'] }),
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

test('Guide mode adds the teacher instructions and exercise types', () => {
  const chat = T.tutorPrompt(pack), guide = T.tutorPrompt(pack, {}, {}, 'guide');
  assert.ok(!chat.includes(pack.guide.role));
  assert.ok(guide.includes(pack.guide.role));
  for (const x of pack.guide.exercises) assert.ok(guide.includes(x.name));
});

test('a long conversation: the last replies are sent in full, and what came before as short text', () => {
  const reply = n => T.replyToHistory(pack, { sentences: [{ target: `Reply ${n}.`, native: `תשובה ${n}.` }], struggled: [] });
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
  assert.ok(!/תשובה/.test(T.recentMessages(pack, msgs)[0].content)); // the older ones only in English
});

test('the end-of-session summary: transcript, prompt and reply', () => {
  const msgs = [
    { role: 'user', content: '(The learner has just opened the app and is waiting for you.) Start.' },
    { role: 'assistant', content: '{"sentences":[{"en":"Hi!","he":"היי!"},{"en":"How are you?","he":"מה שלומך?"}]}' },
    { role: 'user', content: 'I am fine' },
  ];
  assert.equal(T.transcriptText(pack, msgs), 'Tutor: Hi! How are you?\nLearner: I am fine');
  assert.ok(T.summaryPrompt(pack, { corrections: 'end' }).includes('"corrections"'));
  assert.ok(T.summaryPrompt(pack, { corrections: 'off' }).includes('Leave "corrections" empty'));
  const s = T.parseSummary('{"summary":"Good!","corrections":[{"said":"I go","better":"I went"},{"said":""}],"weakSpots":[{"note":"past tense","kind":"speaking"},{"note":"idioms","kind":"other"},{"kind":"speaking"}],"words":[{"w":"went","m":"הָלַךְ"}]}');
  assert.deepEqual(s, {
    summary: 'Good!', corrections: [{ said: 'I go', better: 'I went' }],
    weakSpots: [{ note: 'past tense', kind: 'speaking' }, { note: 'idioms', kind: 'speaking' }],
    words: [{ w: 'went', m: 'הָלַךְ' }],
  });
});

test('only the newest weak spots are given to the tutor', () => {
  const p = T.tutorPrompt(pack, { weakSpots: Array.from({ length: 12 }, (_, i) => `spot${i};`) });
  assert.ok(p.includes('spot11;') && p.includes('spot4;'));
  assert.ok(!p.includes('spot3;'));
});
