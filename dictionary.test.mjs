/* Automated tests for dictionary.js. Run with:  node --test
   Uses small made-up sample data in the stored file format (docs/drills-data-format.md). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex, findEntry, findInText, nativeEntries, synonyms, isOneWord, linkedWords, wordsToSave, wordsToTap, meaningOf, spokenWord, notKnown } from './dictionary.js';
import { plainAnswer, stripLabel } from './answers.js';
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
const ix = buildIndex(read('dictionary-en.json'), read('dictionary-he.json'), pack); // the real dictionary

test('the starter dictionary loads and links', () => {
  assert.equal(findEntry(ix, 'to give', 'לָתֵת').text, 'to give');
  assert.equal(findEntry(ix, 'to know', 'לְהַכִּיר').text, 'to know (a person)');
  assert.equal(findEntry(ix, 'to know', 'לָדַעַת').text, 'to know (a fact)');
});

/* ---------- "How do I say it?" ---------- */

const asked = said => nativeEntries(ix, said).map(e => e.text);

test('How do I say it?: one Hebrew word is found in the dictionary, however it is written', () => {
  for (const [said, want] of [['עטלף', 'bat (animal)'], ['עֲטַלֵּף', 'bat (animal)'], ['אמא', 'mother'], ['אימא', 'mother'], ['ללכת', 'to go (somewhere)'], ['כאב ראש', 'headache'], ['בית ספר', 'school'], ['מה שלומך?', 'how are you'],
    ['3', 'three'], ['סופש', 'weekend'], ['אממ עטלף', 'bat (animal)'], ['אני', 'I'], ['יש לי', 'I have']]) assert.deepEqual(asked(said), [want], said);
  assert.equal(nativeEntries(index, 'גדול')[0].text, 'big'); // "big" and "large" are one meaning, and the first one is the more common
  assert.deepEqual(nativeEntries(null, 'עטלף'), []); // dictionary not loaded
});

test('How do I say it?: a word with several meanings gives all of them, the common ones first', () => {
  assert.deepEqual(asked('ספר'), ['told (a story or news)', 'book (noun)', 'counted (numbers)', 'hairdresser']);
  assert.deepEqual(asked('לשמור'), ['to keep (not give away)', 'to guard', 'to watch (look after)']);
  /* A form of another word counts when that word is more common: "good" for טובה, but not "you rode" for רכבת. */
  assert.deepEqual([asked('טובה'), asked('לבנה'), asked('רכבת'), asked('כבשה')], [['good', 'favor'], ['white', 'brick'], ['train (noun)'], ['sheep']]);
  assert.deepEqual([asked('גדולה'), asked('הלכתי')], [['big'], ['went (somewhere)']]);
  /* A past that is written like the present is also the verb itself. A command is not: פתח is only "opened". */
  assert.deepEqual([asked('בא'), asked('גר'), asked('פתח')], [['to come', 'came'], ['to live (have a home)', 'lived (have a home)'], ['opened (something)']]);
});

test('How do I say it?: the other words for the same meaning, the common ones first', () => {
  const also = (said, n = 0) => synonyms(ix, nativeEntries(ix, said)[n]).map(e => e.text);
  assert.deepEqual([also('הרבה'), also('ללמוד'), also('עטלף'), also('כמה', 1)], [['a lot', 'many', 'plenty', 'lots of'], ['to study'], [], ['how many']]);
});

test('How do I say it?: every Hebrew entry is found by its own spelling, and the list stays short', () => {
  const lost = [], lengths = [];
  for (const g of read('dictionary-he.json').groups) for (const w of g.words) {
    const found = nativeEntries(ix, w.accepted[0]);
    if (!found.some(e => e.group === g.id)) lost.push(w.text);
    lengths.push(found.length);
  }
  assert.deepEqual(lost, []);
  assert.ok(Math.max(...lengths) <= 4 && lengths.filter(n => n === 1).length / lengths.length > .85, Math.max(...lengths) + ' meanings at most');
});

test('How do I say it?: anything else is for the AI, and one word is not a sentence', () => {
  for (const said of ['הולכים', 'אוטו', 'כפית', 'הספר', 'אני רעב', 'שטויות במיץ', '']) assert.deepEqual(asked(said), [], said);
  assert.deepEqual(['עטלף', 'הולכים', '25', 'אממ כפית', 'אני רעב', 'כאב ראש', ''].map(x => isOneWord(ix, x)), [true, true, true, true, false, false, false]);
  assert.equal(isOneWord(null, 'עטלף'), false);
});

test('How do I say it?: one word that the AI translated is saved when the dictionary links the two', () => {
  const saved = (said, text) => linkedWords(ix, text, said).map(e => e.text);
  for (const [said, text, ...want] of [['הולכים', 'we are going', 'to go (somewhere)'], ['הולכים', 'walking', 'to walk'], ['אוטו', 'a car', 'car'], ['סבבה', 'cool', 'cool (great)'], ['סבבה', 'okay', 'okay'], ['הספר', 'the book', 'book (noun)'],
    ['עטלפים', 'bats', 'bat (animal)'], ['נעליים', 'shoes', 'shoe'], ['מתגעגע', 'I miss you', 'to miss (feel sad without)']]) assert.deepEqual(saved(said, text), want, said + ' = ' + text);
  /* Not in the dictionary, also when the English word is there with another meaning. And small words are not saved. */
  for (const [said, text] of [['כפית', 'teaspoon'], ['משור', 'saw'], ['מברג', 'screwdriver'], ['אליי', 'to me']]) assert.deepEqual(saved(said, text), [], said + ' = ' + text);
});

test('How do I say it?: all the words of a sentence are saved, except the small ones', () => {
  const saved = (index, text, picks) => wordsToSave(index, wordsToTap(index, text, { picks })).map(e => e.text);
  assert.deepEqual(saved(index, 'I want a big coffee'), ['to want', 'big', 'coffee']); // "I" is a pronoun, so it is skipped
  assert.deepEqual(saved(ix, 'I want the most expensive bag.'), ['to want', 'expensive', 'bag']); // "most" is a small word, like "more"
  assert.deepEqual(saved(ix, 'I have a headache.'), ['I have', 'headache']);
  /* A word that may be one of several entries is the one that the AI picked. Without a pick it is not saved. */
  assert.deepEqual(saved(index, 'I want to run'), ['to want']);
  assert.deepEqual(saved(index, 'I want to run', { 7: 'en2' }), ['to want', 'to run (a business)']);
});

/* ---------- The words of the tutor's sentences ---------- */

/* The words of a sentence, after a pretend AI has picked. It knows the Hebrew of the sentence, and picks the entry whose Hebrew
   is in it. Without the Hebrew nobody picks, and these are the words as the code sees them. */
function wordsOf(text, native) {
  const picks = {};
  if (native) for (const w of wordsToTap(ix, text)) { const e = w.choices && findEntry(ix, w.whole || w.text, native); if (e) picks[w.start] = e.id; }
  return wordsToTap(ix, text, { picks });
}
/* What each of them means: { sounds: 'לְהִשָּׁמַע', ... }. Grammar words are left out, unless all is true. */
const taps = (text, native, all) => Object.fromEntries(wordsOf(text, native).filter(w => all || !w.quiet).map(w => [w.whole || w.text, w.helper ? 'helper' : w.none ? 'none' : w.unknown ? 'AI' : w.meaning]));

test('a word has the translation of the dictionary', () => {
  assert.deepEqual(taps('That sounds nice!'), { sounds: 'לְהִשָּׁמַע', nice: 'נֶחְמָד' });
  const [that, sounds, nice] = wordsToTap(ix, 'That sounds nice!');
  assert.deepEqual([that.text, that.start, that.end, that.meaning, that.quiet], ['That', 0, 4, 'זֶה, הַהוּא, שֶׁ־', true]); // a small word: all that it can be
  assert.deepEqual([sounds.start, sounds.end, sounds.entry.text, sounds.others], [5, 11, 'to sound', undefined]);
  assert.deepEqual(nice, { text: 'nice', start: 12, end: 16, entry: nice.entry, meaning: 'נֶחְמָד' }); // one entry: nobody has to choose
});

test('a word with several meanings: all its entries are the choices, and the pick decides', () => {
  const choices = (text, word) => { const w = wordsToTap(ix, text).find(x => x.text === word); return w.choices && w.choices.map(c => `${c.text} = ${c.native}`); };
  assert.deepEqual(choices('That sounds nice!', 'sounds'), ['to sound = להישמע', 'sound (noun) = צליל']); // the likely one first, without nikkud
  assert.deepEqual(choices('He bought a bat.', 'bat'), ['bat (sports) = מחבט', 'bat (animal) = עטלף']);
  assert.deepEqual(choices('It is stranger.', 'stranger').sort(), ['strange = מוזר יותר', 'stranger (person) = זר']); // in the form of the sentence
  assert.equal(choices('Are you ready?', 'you'), undefined); // אתה, את and אתם are all shown, so there is nothing to choose
  assert.equal(choices('That is my friend.', 'That'), undefined);
  /* The same word twice, with two meanings: each place has a pick of its own. */
  const text = 'A bat flew over the boy who held a bat.', [animal, sports] = ['bat (animal)', 'bat (sports)'].map(x => findEntry(ix, 'bat', x === 'bat (animal)' ? 'עטלף' : 'מחבט').id);
  const bats = picks => wordsToTap(ix, text, { picks }).filter(w => w.text === 'bat');
  const [first, second] = bats();
  assert.ok(first.choices && second.choices && first.others && second.others); // nobody picked: the learner is told what else it may be
  assert.deepEqual(bats({ [first.start]: animal, [second.start]: sports }).map(w => [w.meaning, w.choices, w.others]), [['עֲטַלֵּף', undefined, undefined], ['מַחְבֵּט', undefined, undefined]]);
  assert.deepEqual(bats({ [first.start]: 'en0', [second.start]: 'שטויות' }).map(w => w.meaning), bats().map(w => w.meaning)); // no such entry
  /* A phrase with a word inside it has one pick, for both its parts. */
  const pick = id => wordsToTap(ix, 'Can you pick my brother up?', { picks: id ? { 8: id } : {} }).filter(w => w.whole);
  assert.deepEqual(pick().map(w => [w.text, !!w.choices]), [['pick', true], ['up', false]]); // asked about once
  const collect = pick()[0].choices.find(c => /collect/.test(c.text)).id;
  assert.deepEqual(pick(collect).map(w => w.meaning), ['לֶאֱסֹף', 'לֶאֱסֹף']);
  /* A word that is not in the dictionary has what the AI said that it means. */
  const castle = picks => wordsToTap(ix, 'A sandcastle!', { picks })[1];
  assert.deepEqual([castle().unknown, castle().meaning, castle({ 2: 'ארמון חול' }).meaning, castle({ 2: 'ארמון חול' }).entry], [true, '', 'ארמון חול', undefined]);
});

test('every word of a sentence can be tapped, except names, numbers and Hebrew', () => {
  assert.deepEqual(wordsToTap(ix, 'In 2020 Dana went to New York with חבר, um, and her dog.').map(w => w.text), ['In', 'went', 'to', 'with', 'and', 'her', 'dog']);
  assert.deepEqual(taps('The dog is in a sandcastle.', '', true), { The: 'הַ־', dog: 'כֶּלֶב', is: 'לִהְיוֹת', in: 'בְּ־', a: 'none', sandcastle: 'AI' });
  assert.deepEqual(wordsToTap(null, 'No dictionary yet.'), []);
  assert.deepEqual(taps('We speak English on Monday.'), { speak: 'לְדַבֵּר', English: 'אַנְגְּלִית', Monday: 'יוֹם שֵׁנִי' }); // capital letters of their own
});

test('short forms are never read as another word: "I\'ll" is not "ill"', () => {
  assert.deepEqual(taps("I'll go and we'll see, but they won't.", '', true), { "I'll": 'אֲנִי (בֶּעָתִיד)', go: 'לָלֶכֶת', and: 'וְ־', "we'll": 'אֲנַחְנוּ (בֶּעָתִיד)', see: 'לִרְאוֹת', but: 'אֲבָל', they: 'הֵם', "won't": 'לֹא' });
  assert.deepEqual(taps("I couldn't find it, and I can't wait.", 'לא יכולתי למצוא את זה, ואני לא יכול לחכות'), { "couldn't": 'לֹא הָיָה יָכוֹל', find: 'לִמְצוֹא', "can't": 'לֹא יָכוֹל', wait: 'לְחַכּוֹת' });
  assert.equal(taps("That's kinda funny.", '', true)["That's"], 'זֶה, הַהוּא, שֶׁ־');
  assert.equal(taps("That's kinda funny.").kinda, taps('It is kind of funny.')['kind of']);
  assert.equal(taps("My friend's name is Dana.").friend, undefined);
  assert.equal(taps("My friend's name is Dana.")["friend's"], 'חָבֵר');
});

test('small words and pairs: "there is", "I would like", "used to"', () => {
  assert.equal(taps("There's a park here.", '', true)["There's"], 'יֵשׁ');
  assert.equal(taps('Is there a park here?', '', true)['Is there'], 'יֵשׁ');
  assert.equal(taps("Isn't there a better way?", '', true)["Isn't there"], 'אֵין');
  assert.equal(taps('My bag is there.')['is there'], undefined);
  assert.equal(taps("I'd like a coffee.", '', true)["I'd like"], pack.chat.small['would like']);
  assert.equal(taps('What would you like to do?', '', true)['would you like'], pack.chat.small['would you like']);
  assert.equal(taps('I used to live here.', '', true)['used to'], pack.chat.small['used to']);
});

test('"heavier" is one word, and "more careful" and "the most expensive" are two', () => {
  assert.deepEqual(taps('This one is heavier, and that one is the most expensive.').heavier, 'כָּבֵד יוֹתֵר');
  const all = (text, native) => taps(text, native, true);
  for (const [text, first, second] of [['Be more careful.', { more: 'יוֹתֵר' }, { careful: 'זָהִיר' }], ['It is the most expensive bag.', { most: 'הֲכִי' }, { expensive: 'יָקָר' }],
    ['It is less expensive.', { less: 'פָּחוֹת' }, { expensive: 'יָקָר' }], ['It is the least expensive bag.', { least: 'הֲכִי פָּחוֹת' }, { expensive: 'יָקָר' }]])
    for (const [word, meaning] of Object.entries({ ...first, ...second })) assert.equal(all(text)[word], meaning, text);
  assert.equal(all('At least you tried.')['At least'], 'לְפָחוֹת');
  assert.equal(wordsToTap(ix, 'This one is heavier.').find(w => w.text === 'heavier').entry.text, 'heavy');
});

test('a phrase is one word to tap, also with other words inside it', () => {
  assert.equal(taps('I gave up coffee.')['gave up'], 'וִתֵּר');
  assert.equal(taps('Did you give it up?')['give it up'], 'לְוַתֵּר');
  assert.equal(taps('Can you pick me up at eight?', 'אתה יכול לאסוף אותי בשמונה?')['pick me up'], 'לֶאֱסֹף');
  /* with a noun inside, the noun keeps a tap of its own */
  const light = wordsToTap(ix, 'Please turn the light on now.').filter(w => !w.quiet).map(w => [w.text, w.whole, w.meaning]);
  assert.deepEqual(light, [['Please', undefined, 'בְּבַקָּשָׁה'], ['turn', 'turn … on', 'לְהַדְלִיק'], ['light', undefined, 'אוֹר'], ['on', 'turn … on', 'לְהַדְלִיק'], ['now', undefined, 'עַכְשָׁו']]);
  /* the small word belongs to something else */
  assert.equal(taps('Put it on the table.', 'שים את זה על השולחן').Put, 'לָשִׂים');
  assert.equal(taps('I put my book on Dana.', 'שמתי את הספר שלי על דנה')['put … on'], undefined);
  assert.equal(taps('What kind of music do you like?', 'איזה סוג מוזיקה אתה אוהב?').kind, 'סוּג');
  assert.equal(taps('I want to thank you.', 'אני רוצה להודות לך').thank, 'לְהוֹדוֹת');
  assert.equal(taps('I see a bird.', 'אני רואה ציפור').see, 'לִרְאוֹת');
  assert.equal(taps('I see.')['I see'], 'הֵבַנְתִּי');
});

test('"do" is a helper in questions and before "not", and a verb elsewhere', () => {
  const dos = text => wordsToTap(ix, text).filter(w => /^(do|does|did)$/i.test(w.text)).map(w => w.helper ? 'helper' : w.entry.text).join();
  for (const [text, want] of [['Do you like it?', 'helper'], ['What do you do on Sunday?', 'helper,to do'], ['How long does the movie last?', 'helper'], ['What does this mean?', 'helper'], ['How often does your brother call?', 'helper'], ['I do not know.', 'helper'],
    ['Do it again.', 'to do'], ['Who did this?', 'did'], ['What should I do?', 'to do'], ['How can I do the work?', 'to do'], ['I did my homework.', 'did']]) assert.equal(dos(text), want, text);
});

test('without a pick: the entry that fits between the words', () => {
  const entry = (word, text, native) => wordsOf(text, native).find(x => x.text === word).entry.text;
  assert.equal(entry('right', 'You are right.', 'אתה צודק'), 'right (correct, of a person)');
  assert.equal(entry('light', 'The bag is light.', 'התיק קל'), 'light (not heavy)');
  assert.equal(entry('light', 'I see a light.', 'אני רואה אור'), 'light (noun)');
  assert.equal(entry('sound', 'What a strange sound!'), 'sound (noun)');
  assert.equal(entry('sounds', 'It sounds strange.'), 'to sound');
  assert.equal(entry('hope', 'There is still hope.', 'עדיין יש תקווה'), 'hope (noun)'); // תקווה is also "she will hope"
  assert.deepEqual(wordsToTap(ix, 'Turn right.').find(x => x.text === 'right').others.length > 0, true); // the code is not sure, and says what else it may be
  /* "Most (of)" is רוב, and "the most" is הכי, also with no Hebrew at all. */
  for (const [text, native] of [['Most people like music.', 'רוב האנשים אוהבים מוזיקה'], ['I was at home most of the day.', 'הייתי בבית רוב היום'], ['Most of them are nice.', 'רובם נחמדים'], ['Do most children like it?', 'רוב הילדים אוהבים את זה?']])
    for (const he of [native, '']) assert.equal(entry(/^Most/.test(text) ? 'Most' : 'most', text, he), 'most (of)', text);
  for (const [text, native] of [['It is the most beautiful place.', 'זה המקום הכי יפה'], ['He has the most money.', 'יש לו הכי הרבה כסף'], ['I like this one the most.', 'את זה אני הכי אוהב'], ['My most important meeting is today.', 'הפגישה הכי חשובה שלי היום'], ['What do you like most?', 'מה אתה הכי אוהב?']])
    for (const he of [native, '']) assert.equal(entry('most', text, he), 'most (the most)', text);
  /* Every word of the stored sentences is linked to its right entry, so they show how good the code is by itself, and
     that the AI can always pick the right one. */
  const he = e => stripLabel(meaningOf(ix, e)), n = { words: 0, alone: 0, offered: 0 };
  for (const s of read('sentences.json').sentences.filter(x => x.language === 'en')) {
    const alone = wordsToTap(ix, s.text); let from = 0;
    for (const tag of s.tags) {
      const at = s.text.indexOf(tag.text, from), here = x => x.entry && x.end === at + tag.text.length, w = alone.find(here), want = he(ix.byId.get(tag.word)); from = at + tag.text.length;
      if (!w) continue; // "there" in "there is", and a helping "did"
      n.words++;
      if (he(w.entry) === want) n.alone++;
      if ((w.choices || [w.entry]).some(c => he(ix.byId.get(c.id)) === want)) n.offered++;
    }
  }
  assert.ok(n.words > 3000 && n.alone / n.words > .95 && n.offered / n.words > .995, JSON.stringify(n));
});

/* tools/meanings-test.txt has everyday sentences for the meanings of words that have several. */
test('every meaning of a word is one of the choices that the AI gets, and its Hebrew tells it apart from the others', () => {
  const byText = new Map([...ix.byId.values()].map(e => [e.text, e])), wrong = [], notOffered = [], groups = read('dictionary-en.json').groups;
  const groupOf = new Map(groups.flatMap(g => g.words.map(w => [w.id, g.id]))), tried = new Set(read('sentences.json').sentences.flatMap(s => s.tags.map(t => groupOf.get(t.word))));
  for (const line of readFileSync(new URL('./tools/meanings-test.txt', import.meta.url), 'utf8').split('\n').filter(l => l && l[0] !== '#')) {
    const [want, text, native] = line.split(' | '), e = byText.get(want);
    assert.ok(e, 'not in the dictionary: ' + want);
    [e.group].concat(e.otherForm ?? []).forEach(g => tried.add(g));
    const same = x => !!x && (x.id === e.id || [].concat(e.otherForm ?? []).includes(x.group));
    if (!wordsToTap(ix, text).some(w => w.choices ? w.choices.some(c => same(ix.byId.get(c.id))) : same(w.entry))) notOffered.push(line);
    if (![...wordsOf(text, native), ...wordsOf(text)].some(w => same(w.entry))) wrong.push(line); // איטלקית alone is the language first, and "Italian restaurant" needs no Hebrew
  }
  assert.deepEqual([notOffered, wrong], [[], []]);

  /* And every meaning has a sentence, there or among the stored ones. A past has the sentence of its verb. */
  const bySpelling = new Map();
  for (const g of groups) for (const w of g.words) { const k = w.text.replace(/\s*\([^)]*\)/g, '').toLowerCase(); bySpelling.set(k, [...(bySpelling.get(k) || []), { g, text: w.text }]); }
  const several = [...bySpelling.values()].filter(list => new Set(list.map(x => x.g.id)).size > 1).flat();
  assert.ok(several.length > 800, several.length + ' entries share a spelling');
  assert.deepEqual(several.filter(x => x.g.verbForm !== 'past' && !tried.has(x.g.id)).map(x => x.text), []);
});

test('a comparative that is spelled like another word: "stranger" and "cleaner"', () => {
  const tap = (word, text, native) => { const w = wordsOf(text, native).find(x => x.text === word); return [w.entry.text, w.meaning]; };
  assert.deepEqual(tap('stranger', 'Do not talk to a stranger.', 'אל תדבר עם זר'), ['stranger (person)', 'זָר']);
  assert.deepEqual(tap('stranger', 'This one is stranger than the last one.', 'זה מוזר יותר מהקודם'), ['strange', 'מוּזָר יוֹתֵר']);
  assert.deepEqual(tap('cleaner', 'The cleaner comes on Monday.', 'המנקה בא ביום שני'), ['cleaner (person)', 'מְנַקֶּה']);
  assert.deepEqual(tap('cleaner', 'The kitchen is cleaner now.', 'המטבח נקי יותר עכשיו'), ['clean (adjective)', 'נָקִי יוֹתֵר']);
  assert.deepEqual(wordsToTap(ix, 'It is stranger.')[2].others, ['זָר']); // both are possible
});

test('"First, …" is קודם, and "go to Eilat" is לנסוע', () => {
  const means = (word, text) => taps(text, '')[word], goes = text => ['going', 'went', 'go'].map(w => means(w, text)).find(Boolean);
  assert.equal(means('First', 'First, wash your hands.'), 'קֹדֶם');
  assert.equal(means('first', 'This is my first day.'), 'רִאשׁוֹן');
  assert.equal(means('Well', 'Well, that is a good question.'), 'וּבְכֵן');
  for (const text of ['We go to Eilat every summer.', 'Are you going to London?']) assert.equal(goes(text), 'לִנְסֹעַ', text);
  assert.equal(goes('We went to Paris.'), 'נָסַע');
  for (const [text, want] of [['I go to the store.', 'לָלֶכֶת'], ["I went to Danny's house.", 'הָלַךְ'], ['Did you go to school?', 'לָלֶכֶת'], ['I went on Monday.', 'הָלַךְ']]) assert.equal(goes(text), want, text);
});

test('the brackets name what a meaning goes with, and that decides', () => {
  const entry = (text, word) => wordsToTap(ix, text).find(w => (w.whole || w.text) === word).entry.text;
  for (const [text, word, want] of [
    ['I wear glasses.', 'wear', 'to wear (glasses)'], ['He always wears a hat.', 'wears', 'to wear (a hat)'], ['She wears a dress.', 'wears', 'to wear (clothes)'],
    ['We sat on the bank of the river.', 'bank', 'bank (of a river)'], ['The bank is closed today.', 'bank', 'bank (for money)'],
    ['I have to wash my clothes.', 'wash', 'to wash (clothes)'], ['I have to wash my hands.', 'wash', 'to wash (not clothes)'],
    ['Certain foods make me sick.', 'make', 'to make (do or create)'], // the food is not what is made
    ['It worries me.', 'worries', 'to worry (trouble someone)'], ['She worries a lot.', 'worries', 'to worry (think about problems)'],
    ['Can you drive me home?', 'drive', 'to drive (take someone)'], ['Can you drive her car?', 'drive', 'to drive (a car)'],
  ]) assert.equal(entry(text, word), want, text);
});

test('names, capital letters and languages', () => {
  const shown = (text, native) => Object.keys(taps(text, native));
  assert.deepEqual(shown('My friend Mark has a dog.', 'לחבר שלי מארק יש כלב'), ['friend', 'has', 'dog']);
  assert.deepEqual(shown('Mark is here.', 'מארק כאן'), ['here']);
  assert.deepEqual(shown('Hope is important.', 'תקווה היא דבר חשוב'), ['Hope', 'important']);
  assert.equal(taps('We went to Turkey in May.', 'נסענו לטורקיה במאי').Turkey, 'טוּרְקִיָּה');
  assert.equal(taps('We went to Turkey in May.').May, 'מַאי');
  assert.equal(taps('We eat turkey.').turkey, 'הוֹדוּ');
  assert.equal(taps('I speak French.').French, 'צָרְפָתִית');
  assert.equal(taps('He is a French actor.', 'הוא שחקן צרפתי').French, 'צָרְפָתִי');
  assert.equal(taps('I have an English lesson.').English, 'אַנְגְּלִית');
});

test('said of a person or of a thing: "you are right" and "that is right"', () => {
  const entry = (word, text) => wordsToTap(ix, text).find(x => x.text === word || x.whole === word).entry.text;
  assert.equal(entry('right', 'You are right.'), 'right (correct, of a person)');
  assert.equal(entry('right', 'That is right.'), 'right (correct, of an answer)');
  assert.equal(entry('is wrong', 'I think she is wrong.'), 'to be wrong');
  assert.equal(entry('is wrong', 'That is wrong.'), 'wrong (not correct)');
  assert.equal(entry('are late', 'You are late.'), 'to be late');
  assert.match(entry('is late', 'It is late.'), /^late/);
});

test('"he needs help" is "need", and "go on a trip" is not "go on"', () => {
  assert.equal(wordsToTap(ix, 'He needs help.').find(w => w.text === 'needs').meaning, 'צָרִיךְ');
  assert.equal(taps('We want to go on a trip.', 'אנחנו רוצים לצאת לטיול')['go on'], undefined);
  assert.equal(taps('Please go on.', 'תמשיך בבקשה')['go on'], 'לְהַמְשִׁיךְ');
  assert.equal(taps('The bank opens at nine.')['opens'], 'לְהִפָּתַח');
  assert.equal(taps('She opens the door.')['opens'], 'לִפְתֹּחַ');
});

test('future and command forms ("seenAs") point at the infinitive, but are not answers', () => {
  const ix = buildIndex(
    { groups: [{ id: 1, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'en1', text: 'to go', accepted: ['to go', 'go'] }] }] },
    { groups: [{ id: 1, pos: 'verb', verbForm: 'infinitive', words: [{ id: 'he1', text: 'לָלֶכֶת', accepted: ['ללכת', 'הולך'], seenAs: ['אלך', 'לך'] }] }] });
  const he = buildIndex(
    { groups: [{ id: 1, words: [{ id: 'he1', text: 'לָלֶכֶת', accepted: ['ללכת'], seenAs: ['אלך'] }] }] },
    { groups: [{ id: 1, words: [{ id: 'en1', text: 'to go', accepted: ['to go'] }] }] });
  assert.deepEqual(findInText(he, 'אני אלך מחר').map(h => h.found[0].id), ['he1']);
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
  const found = text => findInText(ix, text).filter(h => h.found[0].person).map(h => `${h.text}: ${h.found[0].text}`);
  for (const [text, want] of [
    ['We have a problem.', 'have: I have'], ['My brother has a dog.', 'has: he has'], ['They had fun and I had a dream.', 'had: I had'], ['I want to have a dog.', 'have: I have'],
    ['Do you have any questions?', 'have: I have'], ['Who has my keys?', 'has: he has'], ["She's got a new car.", "She's got: he has"], ['Have you got a minute?', 'Have: I have'],
    ['I have nothing left.', 'have: I have'], ['He had to have it.', 'have: I have'], ['Yes. I have one.', 'have: I have'],
  ]) assert.deepEqual(found(text), [want], text);
  for (const text of ['I have seen him.', 'I have never been there.', 'Have you ever eaten sushi?', 'How has your day been?', 'Where has your brother gone?', 'They have come home.', 'You had better go.',
    'I should have told you.', 'I have to go now.', "I've got to go.", 'We had to wait.', 'Have fun!', 'Have a nice day!'])
    assert.deepEqual(found(text), [], text);
  assert.deepEqual(findInText(ix, 'She has to work.').map(h => h.text), ['She', 'has to', 'work']);
});

test('a tap on "has" is the entry "he has", and in "I have seen" the word is only a helper', () => {
  const tap = (text, sentence) => { const w = wordsToTap(ix, sentence).find(x => x.text === text); return w.helper ? 'helper' : w.entry.text; };
  assert.equal(tap('has', 'My brother has a dog.'), 'he has');
  assert.equal(tap('had', 'We had a problem.'), 'I had');
  assert.equal(tap('have', 'She has a dog, and I have a cat.'), 'I have');
  assert.equal(tap('have', 'I have seen him.'), 'helper');
  assert.equal(tap("She's got", "She's got a dog."), 'he has');
  assert.equal(tap('has to', 'She has to work.'), 'have to');
});

test('"she have a dog" is a grammar mistake, not a word the learner did not know', () => {
  const saved = (w, said, better) => { const entry = findEntry(ix, w); return !!entry && notKnown(ix, entry, w, { asked: [], fixed: [{ said, better }] }); };
  assert.equal(saved('has', 'she have a dog', 'She has a dog.'), false);
  assert.equal(saved('had', 'I have a dream yesterday', 'I had a dream yesterday.'), false);
  assert.equal(saved('have', 'I seen him', 'I have seen him.'), false);
  assert.equal(saved('have', 'there is to me two sisters', 'I have two sisters.'), true);
});
