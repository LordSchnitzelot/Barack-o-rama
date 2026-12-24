/* Tests for weak-spots.js, the grammar the learner gets wrong in Drills. Run: node --test */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addMistakes, addRight, isOpen, FIXED_AFTER } from './weak-spots.js';
import { plainAnswer } from './answers.js';
import pack from './packs/en-he/pack.js';

const spoken = { side: 'speaking', prompt: 'הבן שלי תינוק.', said: 'my son baby', better: 'My son is a baby.' };
const text = (text, tenses = ['present']) => ({ text, tenses });

test('a grammar mistake becomes a weak spot that tells the tutor what to work on', () => {
  const [note, ...rest] = addMistakes(pack, [], [{ kind: 'be' }], spoken, 5);
  assert.equal(rest.length, 0);
  assert.deepEqual([note.id, note.grammar, note.kind, note.count, note.right, note.created, note.modified], ['grammar:be:speaking', 'be', 'speaking', 1, 0, 5, 5]);
  assert.match(note.note, /to be/);
  assert.match(note.note, /my son baby/);
  assert.equal(isOpen(note), true);
});

test('the same mistake again is counted on the same weak spot, with the newest example', () => {
  const [old] = addMistakes(pack, [], [{ kind: 'be' }], spoken, 5);
  const [note] = addMistakes(pack, [Object.assign(old, { right: 2 })], [{ kind: 'be' }, { kind: 'be' }], { ...spoken, said: 'she tired', better: 'She is tired.' }, 9);
  assert.deepEqual([note.count, note.right, note.created, note.modified, note.said], [2, 0, 5, 9, 'she tired']);
});

test('a wrong word, or a kind the pack does not know, is not a grammar weak spot', () => {
  assert.deepEqual(addMistakes(pack, [], [{ kind: 'word' }, { kind: 'other' }, { kind: 'constructor' }, { kind: 'xyz' }], spoken, 1), []);
});

test('in a Hebrew answer only grammar that can be misunderstood counts', () => {
  const heard = { side: 'understanding', prompt: 'We ate at home.', said: 'אנחנו אוכלים בבית', better: 'אכלנו בבית' };
  const notes = addMistakes(pack, [], [{ kind: 'past' }, { kind: 'articles' }, { kind: 'be' }], heard, 1);
  assert.deepEqual(notes.map(n => n.id), ['grammar:past:understanding']);
  assert.match(notes[0].note, /We ate at home/);
});

test('a weak spot is over after enough right sentences in a row that use it', () => {
  let notes = addMistakes(pack, [], [{ kind: 'be' }], spoken, 1);
  assert.deepEqual(addRight(pack, notes, 'speaking', text('I want water.'), 2), []); // no "to be" here
  assert.deepEqual(addRight(pack, notes, 'understanding', text('She is tired.'), 2), []); // the other side
  for (let i = 1; i <= FIXED_AFTER; i++) {
    assert.equal(isOpen(notes[0]), true);
    notes = addRight(pack, notes, 'speaking', text('She is tired.'), 2 + i);
    assert.equal(notes[0].right, i);
  }
  assert.equal(isOpen(notes[0]), false);
  assert.deepEqual(addRight(pack, notes, 'speaking', text('She is tired.'), 9), []); // nothing more to do
  /* and a new mistake opens it again */
  assert.equal(isOpen(addMistakes(pack, notes, [{ kind: 'be' }], spoken, 10)[0]), true);
});

test('tenses are read from the sentence, not guessed from its words', () => {
  const notes = addMistakes(pack, [], [{ kind: 'past' }], spoken, 1);
  assert.equal(addRight(pack, notes, 'speaking', text('We ate at home.', ['past']), 2).length, 1);
  assert.equal(addRight(pack, notes, 'speaking', text('We eat at home.', ['present']), 2).length, 0);
});

test("the tutor's own notes stay as they are", () => {
  const note = { id: 'n1', note: 'past tense of go', kind: 'speaking', created: 1, modified: 1 };
  assert.equal(isOpen(note), true);
  assert.deepEqual(addRight(pack, [note], 'speaking', text('I went home.', ['past']), 2), []);
});

test('every kind of grammar can be fixed: enough stored sentences use it', () => {
  const { sentences } = JSON.parse(readFileSync('packs/en-he/drills/sentences.json', 'utf8'));
  /* The English side: the sentence itself, or the answer to a Hebrew sentence. */
  const english = s => ({ text: s.language === 'en' ? s.text : plainAnswer(s.answers) + s.text.slice(-1), tenses: s.tenses });
  for (const [kind, g] of Object.entries(pack.grammar)) {
    for (const [side, lang] of [['speaking', 'he'], ['understanding', 'en']]) {
      if (side === 'understanding' && !g.heard) continue;
      const notes = addMistakes(pack, [], [{ kind }], { ...spoken, side }, 1);
      const n = sentences.filter(s => s.language === lang && addRight(pack, notes, side, english(s), 2).length).length;
      assert.ok(n >= 3, `${kind}, ${side}: ${n} sentences`);
    }
  }
});
