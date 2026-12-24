/* Automated tests for answers.js, the answer checking of Drills. Run with:  node --test
   The first part uses small made-up data; the second part uses the real dictionary and sentences. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as A from './answers.js';
import { toDrillsData } from './drill-data.js';
import pack from './packs/en-he/pack.js';

const sample = () => ({
  target: 'en', native: 'he', hearing: pack.drills.hearing,
  dicts: {
    en: {
      1: [{ text: 'dog', pos: 'noun', seenAs: ['dogs'] }],
      2: [{ text: 'big', pos: 'adjective', seenAs: ['bigger'] }, { text: 'large', pos: 'adjective' }],
      3: [{ text: 'bat (animal)', pos: 'noun' }],
      4: [{ text: 'bat (sports)', pos: 'noun' }],
      5: [{ text: 'went', pos: 'verb', verbForm: 'past', otherForm: 6 }],
      6: [{ text: 'to go', pos: 'verb', verbForm: 'infinitive', otherForm: 5, seenAs: ['goes', 'going'] }],
      7: [{ text: 'son', pos: 'noun', seenAs: ['sons'], alsoRight: ['ילד'] }],
      8: [{ text: 'goodbye', pos: 'interjection' }],
      9: [{ text: 'three', pos: 'number' }],
      10: [{ text: 'work (noun)', pos: 'noun', otherKind: ['לעבוד'] }],
      11: [{ text: 'to work', pos: 'verb', verbForm: 'infinitive', otherKind: ['עבודה'] }],
    },
    he: {
      1: [{ text: 'כֶּלֶב', pos: 'noun', forms: ['כלב'], seenAs: ['כלבים'] }],
      2: [{ text: 'גָּדוֹל', pos: 'adjective', forms: ['גדול', 'גדולה', 'גדולים', 'גדולות'], alsoRight: ['great'] }],
      3: [{ text: 'עֲטַלֵּף', pos: 'noun', forms: ['עטלף'] }],
      4: [{ text: 'אַלָּה', pos: 'noun', forms: ['אלה'] }],
      5: [{ text: 'הָלַךְ', pos: 'verb', verbForm: 'past', otherForm: 6, forms: ['הלך', 'הלכה', 'הלכתי', 'הלכנו'] }],
      6: [{ text: 'לָלֶכֶת', pos: 'verb', verbForm: 'infinitive', otherForm: 5, forms: ['ללכת'], seenAs: ['הולך', 'הולכת', 'ילך'] }],
      7: [{ text: 'בֵּן', pos: 'noun', forms: ['בן'] }],
      8: [{ text: 'לְהִתְרָאוֹת', pos: 'interjection', forms: ['להתראות'] }],
      9: [{ text: 'שָׁלוֹשׁ', pos: 'number', forms: ['שלוש', 'שלושה'] }],
      10: [{ text: 'עֲבוֹדָה', pos: 'noun', forms: ['עבודה'] }],
      11: [{ text: 'לַעֲבֹד', pos: 'verb', verbForm: 'infinitive', forms: ['לעבוד'] }],
    },
  },
});
const en = (group, word = 0) => ({ lang: 'en', group: String(group), word });
const he = (group, word = 0) => ({ lang: 'he', group: String(group), word });
/* 'right', 'wrong' or 'form:past' */
const checker = d => (prompt, answer) => { const r = A.checkWordAnswer(d, prompt, answer); return r.result + (r.want ? ':' + r.want : ''); };

test('normalize: lowercase, punctuation and nikkud removed', () => {
  assert.equal(A.normalize('Big!'), 'big');
  assert.equal(A.normalize('  Hello,   WORLD?? '), 'hello world');
  assert.equal(A.normalize("Don't."), 'dont');
  assert.equal(A.normalize('הָלַךְ'), 'הלך');
  assert.equal(A.normalize('בֵּית־סֵפֶר'), 'בית ספר'); // maqaf becomes a space
  assert.equal(A.normalize('שׁלוֹם'), 'שלום'); // ready-made pointed shin
  assert.equal(A.normalize('צה״ל'), 'צהל');
  assert.equal(A.normalize('ice-cream'), 'ice cream');
  assert.equal(A.stripLabel('bat (sports)'), 'bat');
});

test('words: labels, synonyms and accepted forms', () => {
  const c = checker(sample());
  assert.equal(c(en(4), 'אלה'), 'right');
  assert.equal(c(en(4), 'עטלף'), 'meaning'); // the other "bat"
  assert.equal(c(he(4), 'bat'), 'right'); // the label is not needed
  assert.equal(c(en(2, 1), 'גדולות'), 'right'); // any gender and number
  assert.equal(c(en(5), 'הלכתי'), 'right'); // any person
  assert.deepEqual(A.checkWordAnswer(sample(), he(2), 'Large.').matched, { group: '2', word: 1 });
  assert.equal(c(he(2), 'big, large'), 'right'); // both answers in one breath
  assert.equal(c(he(2), ''), 'wrong');
  assert.equal(c(he(1), 'elephant'), 'wrong');
});

test('words: an answer that is right only for this question', () => {
  const c = checker(sample());
  assert.equal(c(he(2), 'great'), 'right');
  assert.equal(c(en(7), 'ילד'), 'right');
  assert.equal(A.checkWordAnswer(sample(), he(2), 'great').matched, null);
});

test('words: the right word in another form is not accepted, and says what to change', () => {
  const c = checker(sample());
  assert.equal(c(en(6), 'הולך'), 'form:infinitive'); // "to go" is not חוזר / הולך
  assert.equal(c(en(6), 'הלכתי'), 'form:infinitive');
  assert.equal(c(he(6), 'going'), 'form:infinitive');
  assert.equal(c(he(6), 'went'), 'form:infinitive');
  assert.equal(c(he(6), 'go'), 'right');
  assert.equal(c(he(5), 'to go'), 'form:past');
  assert.equal(c(en(5), 'ללכת'), 'form:past');
  assert.equal(c(he(5), 'he went'), 'right');
  assert.equal(c(en(5), 'אני הלכתי'), 'right');
  assert.equal(c(he(1), 'dogs'), 'form:singular');
  assert.equal(c(he(2), 'bigger'), 'form:basic');
});

test('words: a verb for a noun, or a noun for a verb, is the right word in another form', () => {
  const c = checker(sample());
  assert.equal(c(en(10), 'לעבוד'), 'form:notVerb');
  assert.equal(c(en(11), 'עבודה'), 'form:infinitive');
  assert.equal(c(he(10), 'to work'), 'form:notVerb');
  assert.equal(c(he(10), 'work'), 'right');
  assert.equal(c(he(11), 'work'), 'right');
  assert.equal(c(en(10), 'ללכת'), 'wrong');
});

test('words: "a book" is fine, "the book" is another word', () => {
  const c = checker(sample());
  assert.equal(c(he(1), 'a dog'), 'right');
  assert.equal(c(he(1), 'the dog'), 'form:noThe');
  assert.equal(c(en(1), 'הכלב'), 'form:noThe');
  assert.equal(c(en(5), 'הלך'), 'right'); // this ה is part of the word
});

test('words: a Hebrew "the" in the second word (בית הספר) is asked for without it too', () => {
  const d = sample();
  d.dicts.en[90] = [{ text: 'school', pos: 'noun' }];
  d.dicts.he[90] = [{ text: 'בֵּית סֵפֶר', pos: 'noun', forms: ['בית ספר'] }];
  d.dicts.en[91] = [{ text: 'cell phone', pos: 'noun' }];
  d.dicts.he[91] = [{ text: 'טֵלֵפוֹן נַיָּד', pos: 'noun', forms: ['טלפון נייד'] }];
  const c = checker(d);
  assert.equal(c(en(90), 'בית ספר'), 'right');
  assert.equal(c(en(90), 'בית הספר'), 'form:noThe');
  assert.equal(c(en(91), 'הטלפון הנייד'), 'form:noThe');
  assert.equal(c(en(90), 'בית החולים'), 'wrong');
});

test('words: the way speech recognition writes things', () => {
  const c = checker(sample());
  assert.equal(c(he(7), 'sun'), 'right'); // sounds the same as "son"
  assert.equal(c(he(9), '3'), 'right');
  assert.equal(c(en(9), '3'), 'right');
  assert.equal(c(he(8), 'good bye'), 'right');
  assert.equal(c(he(8), 'um, goodbye'), 'right');
  assert.equal(c(he(9), 'tree'), 'wrong'); // close, but another word
});

test('repeating a new word: only that word counts', () => {
  const d = sample();
  assert.equal(A.saidEntry(d, 'en', d.dicts.en[2][0], 'Big'), true);
  assert.equal(A.saidEntry(d, 'en', d.dicts.en[2][0], 'large'), false);
  assert.equal(A.saidEntry(d, 'en', d.dicts.en[7][0], 'sun'), true);
});

/* ---------- Sentences ---------- */

const says = (lang, answers) => a => A.checkSentenceAnswer(sample(), { lang, answers }, a);

test('sentences: one of these, may be left out, and whole answers', () => {
  const ok = says('en', '(אני|) (הלכתי|חזרתי) [כבר] (הביתה|לבית) / הלכתי לי הביתה');
  for (const a of ['אני הלכתי הביתה', 'הלכתי הביתה', 'חזרתי כבר לבית', 'הלכתי לי הביתה.']) assert.ok(ok(a), a);
  for (const a of ['אני הלכתי', 'הביתה הלכתי', 'אתה הלכתי הביתה', 'הלכתי הביתה כבר', '']) assert.ok(!ok(a), a);
  assert.equal(A.plainAnswer('(אני|) (הלכתי|חזרתי) [כבר] (הביתה|לבית) / הלכתי לי הביתה'), 'אני הלכתי הביתה');
  assert.equal(A.plainAnswer('(Yes|Yeah), I [really] know'), 'Yes, I know');
  assert.throws(() => A.plainAnswer('(a|b'), /Missing/);
  assert.throws(() => A.plainAnswer('a) b'), /Unmatched/);
});

test('sentences: short forms, digits and words that sound the same', () => {
  const ok = says('he', '(It is|That is) not my son / I (would like|had) (two|three) coffees');
  for (const a of ["It's not my son", "It isn't my son", "That's not my sun", 'its not my son', "I'd like 2 coffees", 'I would like to coffees', 'I had 3 coffees']) assert.ok(ok(a), a);
  for (const a of ['It not my son', "It's my son", 'I like two coffees']) assert.ok(!ok(a), a);
  assert.ok(says('he', 'I am going to go')("I'm gonna go"));
  assert.ok(says('he', 'I do not know')('I dunno'));
  assert.ok(says('he', 'My friend is here')("My friend's here"));
  assert.ok(says('en', 'הוא בא עם אמא')('הוא בא אם אימא'));
});

test('sentences: a word said twice, a sound while thinking, or the whole sentence twice', () => {
  const ok = says('he', 'My son is a baby');
  for (const a of ['um my son is a a baby', 'my my son is a baby', 'My son is a baby. My son is a baby.']) assert.ok(ok(a), a);
  for (const a of ['my son a a baby', 'my son is a baby my son', 'my son my son']) assert.ok(!ok(a), a);
});

test('sentences: another spelling, also after attached letters', () => {
  const right = (answers, said) => A.checkSentenceAnswer(sample(), { lang: 'en', answers }, said);
  assert.ok(right('איפה השירותים', 'איפה השרותים'));
  assert.ok(right('אימי מורה', 'אמי מורה'));
  assert.ok(!right('הוא דיבר', 'הוא דובר'));
  assert.ok(A.checkSentenceAnswer(sample(), { lang: 'he', answers: 'I work every day, all right' }, 'I work everyday alright'));
});

test('sentences: a short form in a stored answer is shown as written, and stands for the words in full', () => {
  const ok = says('he', "Let's go home / I can't (go|dance)");
  for (const a of ["Let's go home", 'lets go home', 'Let us go home', "I can't go", 'I cannot dance', 'I can not dance']) assert.ok(ok(a), a);
  for (const a of ['Let go home', 'I can go', "I don't dance"]) assert.ok(!ok(a), a);
  assert.equal(A.plainAnswer("Let's (go|walk) home"), "Let's go home");
});

test('sentences: times, numbers with an attached letter, and Hebrew abbreviations', () => {
  const he = (answers, said) => A.checkSentenceAnswer(sample(), { lang: 'en', answers }, said);
  for (const a of ['ההופעה מתחילה ב-9', 'ההופעה מתחילה ב9', 'ההופעה מתחילה ב 9', 'ההופעה מתחילה ב-9:00']) assert.ok(he('ההופעה מתחילה (בתשע|בשעה תשע)', a), a);
  assert.ok(!he('ההופעה מתחילה (בתשע|בשעה תשע)', 'ההופעה מתחילה ב-8'));
  assert.ok(he('נדבר אחר כך', 'נדבר אח"כ'));
  assert.ok(he('היא כל כך יפה', 'היא כ״כ יפה'));
  assert.ok(says('he', 'The show starts at nine')('The show starts at 9:00'));
  assert.ok(says('he', 'I do not smoke anymore')("I don't smoke any more"));
});

test('sentences: everyday short forms in both languages, and the bookish Hebrew "not"', () => {
  const he = (answers, said) => A.checkSentenceAnswer(sample(), { lang: 'en', answers }, said);
  assert.ok(says('he', 'I (must|have got to) go now')('I gotta go now'));
  assert.ok(says('he', 'You have got to see this')("You've gotta see this"));
  assert.ok(says('he', 'Get out of here')('Get outta here'));
  assert.ok(!says('he', 'I have got to go')('I gonna go'));
  assert.ok(he('אני הולך לבית הספר', 'אני הולך לביה"ס'));
  assert.ok(he('נתראה בסוף השבוע', 'נתראה בסופ"ש'));
  assert.ok(he('הוא אדם טוב / הוא בן אדם טוב', 'הוא בנאדם טוב'));
  for (const [answers, said] of [['אני לא יודע', 'אינני יודע'], ['הוא לא בבית', 'הוא אינו בבית'], ['היא לא בבית', 'איננה בבית']]) assert.ok(he(answers, said), said);
  for (const [answers, said] of [['אני יודע', 'אינני יודע'], ['הוא לא בבית', 'אינני בבית'], ['היא בבית', 'היא אינה בבית']]) assert.ok(!he(answers, said), said);
});

test('sentences: a word may be written without one י, unless that is another word', () => {
  const he = (text, said) => A.checkSentenceAnswer(real, sentence(text), said);
  assert.ok(he('I waited a whole week.', 'חיכיתי שבוע שלם'));
  assert.ok(he('I waited a whole week.', 'חכיתי שבוע שלם'));
  assert.ok(!A.checkSentenceAnswer(real, { lang: 'en', answers: 'לימדתי מילה' }, 'למדתי מילה')); // "I taught", "I learned"
  assert.ok(!he('I waited a whole week.', 'חכיתי שבוע')); // still a whole sentence
  /* a single word is stricter: כתיבה is writing, not "she wrote" */
  assert.equal(A.checkWordAnswer(real, question('en', 'wrote'), 'כתבה').result, 'right');
  assert.notEqual(A.checkWordAnswer(real, question('en', 'wrote'), 'כתיבה').result, 'right');
});

test('sentences: a word for "some" that everyday Hebrew adds is not a mistake', () => {
  const right = (answers, said) => A.checkSentenceAnswer(sample(), { lang: 'en', answers }, said);
  assert.ok(right('ראיתי סרט טוב', 'ראיתי איזה סרט טוב'));
  assert.ok(right('נפגשנו במסיבה', 'נפגשנו באיזו מסיבה'));
  assert.ok(right('אני צריך משהו לאכול', 'אני צריך איזה משהו לאכול'));
  /* "a key" is still not "the key", and a question with "which" needs its word */
  assert.ok(!right('היא מצאה את המפתח', 'היא מצאה איזה מפתח'));
  assert.ok(A.onlyThe(sample(), { lang: 'en', answers: 'היא מצאה את המפתח' }, 'היא מצאה איזה מפתח'));
  assert.ok(!right('איזה ספר אתה רוצה', 'ספר אתה רוצה'));
  assert.ok(right('איזה ספר אתה רוצה', 'איזה ספר אתה רוצה'));
});

test('sentences: a Hebrew question may leave out who is asked', () => {
  const ask = (text, answers, said) => A.checkSentenceAnswer(sample(), { lang: 'en', text, answers }, said);
  const wine = '[האם] (אתה שותה|את שותה|אתם שותים|אתן שותות) יין';
  for (const said of ['שותה יין', 'שותים יין', 'אתה שותה יין']) assert.ok(ask('Do you drink wine?', wine, said), said);
  assert.ok(!ask('You drink wine.', wine, 'שותה יין')); // not a question
  assert.ok(!ask('Do you drink wine?', wine, 'שותה מים'));
  assert.ok(!ask('Who cares?', 'את מי זה מעניין', 'מי זה מעניין')); // nobody is asked with "you"
  assert.ok(!A.checkSentenceAnswer(sample(), { lang: 'he', text: 'אתה שותה יין?', answers: 'do you drink wine' }, 'drink wine'));
  /* the את of "you" is not the small word before "the" */
  assert.ok(!A.onlyThe(sample(), { lang: 'en', answers: '(אתה יכול|את יכולה) להישאר' }, 'יכולה להישאר'));
});

test('sentences: right but for "the" or "a" is wrong for certain', () => {
  const he = (answers, said) => A.onlyThe(sample(), { lang: 'en', answers }, said), en = (answers, said) => A.onlyThe(sample(), { lang: 'he', answers }, said);
  assert.ok(he('זה (הבית שלי|ביתי)', 'זה בית שלי'));
  assert.ok(he('היא מצאה את המפתח', 'היא מצאה מפתח'));
  assert.ok(he('אני אוהב קפה', 'אני אוהב את הקפה'));
  assert.ok(!he('זה (הבית שלי|ביתי)', 'זה הבית שלי')); // right
  assert.ok(!he('זה (הבית שלי|ביתי)', 'זה הבית שלו')); // another mistake
  assert.ok(!he('הספר הזה טוב', 'ספר זה טוב')); // another way to say it
  assert.ok(en('my son is a baby', 'my son is baby'));
  assert.ok(en('life is good', 'the life is good'));
  assert.ok(!en('my son is a baby', 'my son baby')); // "is" is missing too
  assert.ok(!en('my son is a baby', 'my son is a baby'));
});

test('words said somewhere in a longer text', () => {
  const has = (text, part) => A.hasText(sample(), 'en', text, part);
  assert.ok(has("yes I'm fine thank you", 'I am fine.'));
  assert.ok(has('I went home', 'I went home.'));
  assert.ok(!has('okay I ready', 'Okay, I am ready.'));
  assert.ok(!has('he go to the store', 'He goes to the store.'));
  assert.ok(!has('I am', 'I am fine'));
});

/* ---------- The real dictionary and sentences ---------- */

const read = f => JSON.parse(readFileSync('packs/en-he/drills/' + f, 'utf8'));
const real = toDrillsData({ target: read('dictionary-en.json'), native: read('dictionary-he.json'), sentences: read('sentences.json') }, pack.drills.hearing);
/* The question for an English entry, asked in English or in Hebrew. */
function question(lang, text) {
  for (const [group, words] of Object.entries(real.dicts.en)) {
    const word = words.findIndex(w => w.text === text);
    if (word >= 0) return { lang, group, word: lang === 'en' ? word : 0 };
  }
  throw new Error('not in the dictionary: ' + text);
}
const sentence = text => real.sentences.find(s => s.text === text) || assert.fail('no such sentence: ' + text);
const right = (text, answer) => A.checkSentenceAnswer(real, sentence(text), answer);

test('words: the answer for another meaning of a word is not right, and says so', () => {
  const c = checker(real), ask = question;
  assert.equal(c(ask('en', 'to lose (no longer have)'), 'להפסיד'), 'meaning');
  assert.equal(c(ask('en', 'to lose (no longer have)'), 'לאבד'), 'right');
  assert.equal(c(ask('en', 'lost (not win)'), 'איבדנו'), 'meaning');
  assert.equal(c(ask('en', 'to play (music)'), 'לשחק'), 'meaning');
  assert.equal(c(ask('en', 'free (not busy)'), 'חופשי'), 'right'); // both words say it
  assert.equal(c(ask('he', 'well (in a good way)'), 'good'), 'meaning'); // טוֹב (תואר הפועל)
  /* The brackets say which "bat", "more" or "turkey" is asked for. The noun "stranger" is a person, and never "more strange". */
  for (const [text, right, other] of [['bat (animal)', 'עטלף', 'מחבט'], ['bat (sports)', 'מחבט', 'עטלף'], ['more (than)', 'יותר', 'עוד'], ['more (one more)', 'עוד', 'יותר'], ['turkey (the bird)', 'תרנגול הודו', 'טורקיה'],
    ['Turkey (the country)', 'טורקיה', 'הודו'], ['change (money back)', 'עודף', 'שינוי'], ['trunk (of a car)', 'תא מטען', 'גזע']]) {
    assert.equal(c(ask('en', text), right), 'right', text);
    assert.equal(c(ask('en', text), other), 'meaning', text);
  }
  for (const [text, right, other] of [['stranger (person)', 'זר', 'מוזר יותר'], ['cleaner (person)', 'מנקה', 'נקי יותר']]) {
    assert.equal(c(ask('en', text), right), 'right', text);
    assert.equal(c(ask('en', text), other), 'wrong', text);
  }
  assert.equal(c(ask('en', 'to lose (no longer have)'), 'לשתות'), 'wrong');
});

test('words: "most (of)" and "the most" are two words, and "least" is הכי פחות', () => {
  const c = checker(real);
  for (const [lang, text, answer, result] of [
    ['en', 'most (of)', 'רוב', 'right'], ['en', 'most (of)', 'הכי', 'meaning'], ['en', 'most (the most)', 'הכי', 'right'], ['en', 'most (the most)', 'רוב', 'meaning'],
    ['he', 'most (of)', 'most of', 'right'], ['he', 'most (the most)', 'the most', 'right'], ['he', 'most (the most)', 'more', 'wrong'],
    ['en', 'least', 'הכי פחות', 'right'], ['en', 'least', 'פחות', 'wrong'], ['en', 'least', 'לפחות', 'wrong'], ['he', 'least', 'the least', 'right'], ['he', 'least', 'less', 'wrong'],
  ]) assert.equal(c(question(lang, text), answer), result, `${text}: ${answer}`);
});

test('words: a verb or an adjective may be said with the small word that follows it', () => {
  const c = checker(real), all = (want, list) => { for (const [lang, text, ...answers] of list) for (const a of answers) assert.equal(c(question(lang, text), a), want, `${text}: ${a}`); };
  all('right', [
    ['he', 'to agree', 'to agree with'], ['he', 'to help', 'to help with', 'to help someone'], ['he', 'to pay', 'pay for'], ['he', 'to escape', 'to run away from'],
    ['en', 'to help', 'לעזור ל', 'לעזור למישהו'], ['en', 'to touch', 'לגעת ב'], ['en', 'to choose', 'לבחור ב'], ['en', 'to look (at something)', 'להסתכל על', 'להסתכל על משהו'],
    ['he', 'looked (at something)', 'looked at'], ['en', 'ready', 'מוכן ל'], ['he', 'proud', 'proud of'], ['he', 'piece', 'a piece of'],
  ]);
  /* ...but not when the two are another word, or when nothing else was right */
  all('wrong', [
    ['he', 'to look (at something)', 'to look for', 'to look on'], ['he', 'looked (at something)', 'looked for'], ['he', 'to give', 'to give up'], ['he', 'to try', 'to try on'],
    ['en', 'to go out', 'לצאת עם'], ['en', 'to return (come back)', 'לחזור על'], ['he', 'nice', 'kind of'], ['he', 'piece', 'piece for', 'of'], ['en', 'to help', 'לשתות ל'],
  ]);
  all('form:infinitive', [['en', 'to help', 'עוזר ל']]);
});

test('words: "invited" said as מוזמן is the right verb in another form', () => {
  const c = checker(real);
  for (const [text, ...answers] of [['invited', 'מוזמן', 'הוזמנתי'], ['arrested', 'נעצר', 'עצור'], ['bought', 'קנוי', 'נקנה'], ['glued', 'מודבק'], ['fixed', 'מתוקן', 'תוקנו']])
    for (const a of answers) assert.equal(c(question('en', text), a), 'form:past', `${text}: ${a}`);
  /* another verb with the same root letters, and words that only look like such a form */
  for (const [text, a] of [['ate', 'האכיל'], ['was', 'מוות'], ['told (say to someone)', 'מונית']]) assert.equal(c(question('en', text), a), 'wrong', `${text}: ${a}`);
});

test('words: "I have", "he has" and "I had" are three entries, and each asks for its own person', () => {
  const c = checker(real), all = (want, list) => { for (const [lang, text, ...answers] of list) for (const a of answers) assert.equal(c(question(lang, text), a), want, `${text}: ${a}`); };
  all('right', [
    ['en', 'I have', 'יש לי', 'לי יש'], ['he', 'I have', 'I have', "I've got", "I've"], ['en', 'he has', 'יש לו', 'לו יש'], ['he', 'he has', 'he has', "he's got", 'it has'],
    ['en', 'I had', 'היה לי', 'הייתה לי', 'היו לי'], ['he', 'I had', 'I had', 'I used to have'],
  ]);
  all('form:person', [
    ['en', 'I have', 'יש לנו', 'יש לו', 'היה לי', 'יש'], ['he', 'I have', 'we have', 'I has', 'I had', 'to have'], ['en', 'he has', 'יש לה', 'יש לי', 'היה לו'],
    ['he', 'he has', 'he have', 'she has', 'he had', 'has'], ['en', 'I had', 'היה לנו', 'יש לי'], ['he', 'I had', 'I have', 'he had', 'had'],
  ]);
  all('wrong', [
    ['en', 'I have', 'אין לי', 'חייב'], ['he', 'I have', 'I have to', 'I got'], ['he', 'he has', "he's", 'he has to', 'he is', 'his'], ['en', 'he has', 'אין לו', 'הוא'], ['he', 'I had', 'I had to', "I'd", 'I was'],
  ]);
});

test('sentences: "she\'s" is "she has" only when a helper verb fits there', () => {
  assert.ok(right('יש לה עבודה חדשה.', "She's got a new job"));
  assert.ok(!right('יש לה עבודה חדשה.', "She's a new job"));
  assert.ok(!right('יש לו כלב.', "He's a dog"));
  assert.ok(right('המלחמה נגמרה.', "The war's ended"));
  assert.ok(right('המלחמה נגמרה.', "The war's over"));
  assert.ok(!right('הייתה לנו בעיה.', "We'd a problem"));
});

test('sentences: a word with a hyphen may be written as two words or as one', () => {
  for (const shirt of ['T-shirt', 't shirt', 'tshirt', 'shirt']) assert.ok(right('יש דם על החולצה שלך.', 'There is blood on your ' + shirt), shirt);
});

test('words: a Hebrew past that looks like the present says so', () => {
  const he = real.dicts.he, past = Object.values(he).flat().filter(w => w.verbForm === 'past').map(w => w.text);
  for (const text of ['גָּר (עבר)', 'בָּא (עבר)', 'נִכְנַס (עבר)', 'נִשְׁאַר (עבר)']) assert.ok(past.includes(text), text);
  for (const text of ['הָלַךְ', 'נָפַל', 'נִצֵּחַ', 'כָּתַב']) assert.ok(past.includes(text), text);
});

test('every shown answer of every sentence is accepted', () => {
  for (const s of real.sentences) for (const a of A.plainAnswers(s.answers, 50)) assert.ok(A.checkSentenceAnswer(real, s, a), `${s.text}: ${a}`);
});

test('every word of the dictionary is a right answer to its partners', () => {
  const bad = [];
  for (const lang of ['en', 'he']) for (const [group, words] of Object.entries(real.dicts[lang]))
    words.forEach((w, word) => {
      for (const p of real.dicts[lang === 'en' ? 'he' : 'en'][group])
        for (const a of [p.text, ...(p.forms || [])]) if (A.checkWordAnswer(real, { lang, group, word }, A.stripLabel(a)).result !== 'right') bad.push(`${w.text} = ${a}`);
    });
  assert.deepEqual(bad, []);
});

test('the problems the owner found while trying the app', () => {
  assert.ok(right('This is my house.', 'זה הבית שלי'));
  assert.ok(!right('This is my house.', 'זה בית שלי'));
  assert.ok(right('הבן שלי תינוק.', 'my son is a baby'));
  assert.ok(right('הבן שלי תינוק.', "My son's a baby"));
  assert.ok(!right('הבן שלי תינוק.', 'my son baby'));
  assert.ok(right('אני תמיד שוכח את השם שלו.', 'I always forget his name'));
  assert.ok(!right('אני תמיד שוכח את השם שלו.', 'I always forgetting his name'));
  const c = checker(real);
  assert.equal(c(question('en', 'to go back'), 'חוזר'), 'form:infinitive');
  assert.equal(c(question('en', 'to go back'), 'לחזור'), 'right');
});

test('the sentences for the new words: another tense, person or small word is a mistake', () => {
  const good = [
    ['הרכבת הגיעה בזמן.', 'the train came on time'], ['אין לנו זמן.', "we don't have any time"], ['הוא נכנס לחדר.', 'he walked into the room'],
    ['בוא נלך הביתה.', "let's go home"], ['ההופעה מתחילה בתשע.', 'the show starts at 9:00'], ['של מי התיק הזה?', "whose bag is this"],
    ['We are on the way.', 'אנחנו בדרך'], ['He is always late.', 'הוא תמיד מאחר'], ['The dog ran away.', 'הכלב ברח'], ['I will pay.', 'אני אשלם'],
    ['You will get used to it.', 'את תתרגלי לזה'], ['They are in love.', 'הן מאוהבות'], ['I have to go now.', 'אני צריכה ללכת עכשיו'], ['But I want to stay.', 'אולם אני רוצה להישאר'],
    ['אני חייב ללכת עכשיו.', 'I gotta go now'], ['סוף סוף הבנתי.', 'I finally realized'], ['אתה תתרגל לזה.', "you'll become accustomed to it"], ['אין מצב!', 'absolutely not'],
  ];
  const bad = [
    ['הרכבת הגיעה בזמן.', 'the train arrives on time'], ['הרכבת הגיעה בזמן.', 'train arrived on time'], ['אין לנו זמן.', "they don't have time"],
    ['הכלב ברח.', 'a dog ran away'], ['הוא יותר גבוה ממני.', 'he is tall than me'], ['הוא יותר גבוה ממני.', 'he is more tall than me'],
    ['קיבלתי את ההודעה שלך.', 'I gotten your message'], ['תביא מים, בבקשה.', 'bring the water please'], ['הבחור הזה חבר שלי.', 'that guy is my friend'],
    ['We are on the way.', 'אנחנו בדרך שלנו הביתה'], ['He is always late.', 'הוא תמיד איחר'], ['The dog ran away.', 'כלב ברח'], ['I will pay.', 'שילמתי'], ['Those are my keys.', 'אלה מפתחות שלי'],
    ['You will get used to it.', 'אתה תתרגלי לזה'], ['They are in love.', 'הם מאוהבות'], ['When will you arrive?', 'מתי את תגיע'], ['How are you?', 'איך אתה מרגישה'],
    ['He went into the house.', 'הוא נכנס לתוך בית'], ['She asked me a question.', 'היא שאלה אותי את השאלה'], ['אל תברח.', 'do not run'], ['הלכנו לאיבוד בעיר.', 'we lost in the city'],
  ];
  for (const [text, a] of good) assert.ok(right(text, a), `${text} = ${a}`);
  for (const [text, a] of bad) assert.ok(!right(text, a), `${text} is not ${a}`);
});

test('a mistake in the grammar blames no word; a word named as wrong is blamed only if it was not said', () => {
  const missed = (text, answer, ...named) => A.missedTags(real, sentence(text), answer, named).map(t => t.text);
  assert.deepEqual(missed('הבן שלי תינוק.', 'my son baby', 'is'), []);
  assert.deepEqual(missed('הבן שלי תינוק.', 'my son is a boy', 'baby'), ['תינוק']);
  assert.deepEqual(missed('הבן שלי תינוק.', 'my sun is a baby', 'son'), []); // it was said, only written differently
  assert.deepEqual(missed('My father works in an office.', 'אבא שלי עובד בבית', 'משרד'), ['office']);
  assert.deepEqual(missed('My father works in an office.', 'אבא שלי במשרד', 'עובד'), ['works']);
});
