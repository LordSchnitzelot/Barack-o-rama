// Proves the validator catches broken data: each test breaks one rule in a
// copy of the real data and checks that the validator reports it.
// Run: node tools/test-validate-drills.js

'use strict';
const fs = require('fs');
const path = require('path');
const { validate } = require('./validate-drills.js');

const dir = path.join(__dirname, '..', 'packs', 'en-he', 'drills');
const original = {
  en: JSON.parse(fs.readFileSync(path.join(dir, 'dictionary-en.json'), 'utf8')),
  he: JSON.parse(fs.readFileSync(path.join(dir, 'dictionary-he.json'), 'utf8')),
  sentences: JSON.parse(fs.readFileSync(path.join(dir, 'sentences.json'), 'utf8')),
};

function fresh() { return JSON.parse(JSON.stringify(original)); }
function word(d, lang, text) {
  for (const g of d[lang].groups) for (const w of g.words) if (w.text === text) return { g, w };
  throw new Error('test data has no "' + text + '"');
}
function group(d, lang, id) { return d[lang].groups.find(g => g.id === id); }

const tests = [
  ['the real data is valid', d => d, null],
  ['a group with no partner in the other language', d => { d.he.groups.pop(); }, 'has no partner group'],
  ['two groups with the same id', d => { d.en.groups[1].id = d.en.groups[0].id; }, 'is used twice'],
  ['an empty group', d => { d.en.groups[5].words = []; }, 'at least one word'],
  ['the same word in two groups', d => { d.en.groups[3].words.push(d.en.groups[4].words[0]); }, 'used twice'],
  ['two entries with the same text', d => { word(d, 'en', 'bad').w.text = 'good'; }, 'same entry appears twice'],
  ['homonyms without a label', d => { word(d, 'en', 'you (one person)').w.text = 'you'; }, 'each needs a label'],
  ['a past form spelled like another group\'s answer, with no label', d => { word(d, 'en', 'put (past tense)').w.text = 'put'; }, 'needs a label'],
  ['an English label on a Hebrew word', d => { word(d, 'he', 'לֹא (תשובה)').w.text = 'לֹא (no)'; }, 'must be Hebrew'],
  ['a Hebrew label on an English word', d => { word(d, 'en', 'you (one person)').w.text = 'you (אחד)'; }, 'must be English'],
  ['Hebrew without nikkud', d => { word(d, 'he', 'כֶּלֶב').w.text = 'כסף'; }, 'has no nikkud'],
  ['English text in Hebrew dictionary', d => { word(d, 'he', 'כֶּלֶב').w.text = 'money'; }, 'Hebrew letters and nikkud only'],
  ['an English entry with "the"', d => { word(d, 'en', 'money').w.text = 'the money'; }, 'dictionary form'],
  ['a missing rank', d => { delete word(d, 'en', 'money').w.rank; }, '"rank"'],
  ['no accepted forms', d => { word(d, 'en', 'money').w.accepted = []; }, 'at least one accepted'],
  ['accepted form not normalized', d => { word(d, 'he', 'כֶּלֶב').w.accepted = ['כֶּסֶף']; }, 'stored normalized'],
  ['accepted forms missing the word itself', d => { word(d, 'en', 'money').w.accepted = ['cash']; }, 'include the word itself'],
  ['a Hebrew word whose first accepted form is another form', d => { word(d, 'he', 'גָּדוֹל').w.accepted.reverse(); }, 'must be the word itself, not'],
  ['infinitive without "to"', d => { const x = word(d, 'en', 'to go (somewhere)').w; x.text = 'go'; x.accepted = ['go']; }, 'starts with "to"'],
  ['infinitive that does not accept the bare verb', d => { word(d, 'en', 'to go (somewhere)').w.accepted = ['to go']; }, 'without "to"'],
  ['Hebrew past verb missing persons', d => { word(d, 'he', 'הָלַךְ').w.accepted = ['הלך', 'הלכה']; }, 'every person and gender'],
  ['Hebrew adjective missing forms', d => { word(d, 'he', 'גָּדוֹל').w.accepted = ['גדול']; }, 'every gender and number'],
  ['a verb group with no verbForm', d => { delete word(d, 'en', 'to go (somewhere)').g.verbForm; }, 'needs "verbForm"'],
  ['a past form paired with an infinitive', d => { word(d, 'he', 'הָלַךְ').g.verbForm = 'infinitive'; }, 'translates only to a past form'],
  ['otherForm pointing nowhere', d => { word(d, 'en', 'to go (somewhere)').g.otherForm = 99999; }, 'does not exist'],
  ['otherForm not pointing back', d => { const g = word(d, 'en', 'went (somewhere)').g; g.otherForm = word(d, 'en', 'to see').g.id; }, 'must point back'],
  ['a verb shown with a person that is an infinitive', d => { word(d, 'en', 'he has').g.verbForm = 'infinitive'; }, 'needs "verbForm": "present" or "past"'],
  ['"I have" pointing at only one of its other entries', d => { const g = word(d, 'en', 'I have').g; g.otherForm = [word(d, 'en', 'he has').g.id]; }, 'pointing at all the others'],
  ['"he has" that is not found by "has" alone', d => { const w = word(d, 'en', 'he has').w; w.seenAs = w.seenAs.filter(f => f !== 'has'); }, 'the verb without its person'],
  ['"person" on a noun', d => { word(d, 'en', 'money').g.person = true; }, 'only for a verb shown with a person'],
  ['empty "say as"', d => { word(d, 'en', 'read (past tense)').w.sayAs = ''; }, '"sayAs"'],
  ['an answer that is both accepted and only another form', d => { const w = word(d, 'en', 'money').w; w.seenAs = ['money']; }, 'already an accepted answer'],
  ['an also-right answer that is not normalized', d => { word(d, 'en', 'money').w.alsoRight = ['מָמוֹן']; }, 'must be stored normalized'],
  ['an also-right answer in the question\'s own language', d => { word(d, 'en', 'money').w.alsoRight = ['cash']; }, 'must be in the other language'],
  ['an also-right answer the partner group already accepts', d => { word(d, 'en', 'money').w.alsoRight = ['כסף']; }, 'already accepted by its partner group'],
  ['an other-kind answer that the partner group accepts', d => { word(d, 'en', 'money').w.otherKind = ['כסף']; }, 'is accepted by its partner group'],
  ['a sentence with no right answers', d => { delete d.sentences.sentences[0].answers; }, '"answers" must be non-empty'],
  ['right answers with a bracket left open', d => { d.sentences.sentences[0].answers = 'אני רוצה (ללכת הביתה'; }, 'bracket that is not closed'],
  ['right answers with brackets that cross', d => { d.sentences.sentences[0].answers = 'אני (רוצה [ללכת) הביתה]'; }, 'bracket that does not match'],
  ['right answers in the sentence\'s own language', d => { d.sentences.sentences[0].answers = 'I want to go home'; }, 'must be in the other language'],
  ['a typo in a field name', d => { const w = word(d, 'en', 'money').w; w.acepted = w.accepted; }, null, 'unknown field'],
  ['a tag pointing at a missing entry', d => { d.sentences.sentences[0].tags[0].word = 'en99999'; }, 'not in dictionary-en'],
  ['a tag pointing at the other language', d => { d.sentences.sentences[0].tags[0].word = 'he1'; }, 'not in dictionary-en'],
  ['a sentence word with no tag', d => { d.sentences.sentences[0].tags.pop(); }, 'has no tag'],
  ['tags out of order', d => { d.sentences.sentences[0].tags.reverse(); }, 'not found in the sentence'],
  ['a wrong difficulty', d => { d.sentences.sentences[0].difficulty = 5; }, '"difficulty" should be'],
  ['an unknown tense', d => { d.sentences.sentences[0].tenses = ['someday']; }, '"tenses"'],
  ['two sentences with the same id', d => { d.sentences.sentences[1].id = d.sentences.sentences[0].id; }, 'is used twice'],
];

let failed = 0;
for (const [name, breakIt, expectError, expectWarning] of tests) {
  const d = fresh();
  breakIt(d);
  const r = validate({ en: d.en, he: d.he }, d.sentences);
  let ok;
  if (expectError === null && !expectWarning) ok = r.errors.length === 0 && r.warnings.length === 0;
  else if (expectError === null) ok = r.errors.length === 0 && r.warnings.some(w => w.includes(expectWarning));
  else ok = r.errors.some(e => e.includes(expectError));
  if (!ok) {
    failed++;
    console.log('FAIL  ' + name);
    console.log('      errors: ' + JSON.stringify(r.errors.slice(0, 3)));
  } else {
    console.log('ok    ' + name);
  }
}
console.log(failed ? failed + ' test(s) failed.' : 'All ' + tests.length + ' tests passed.');
process.exit(failed ? 1 : 0);
