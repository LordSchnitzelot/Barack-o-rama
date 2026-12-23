/* Grammar weak spots (spec 8): the kinds of mistakes the learner makes in Drills sentences, such as
   a missing "is" or a wrong tense. They are kept with the tutor's own notes (store.js), so the tutor
   in Chat and Guide works on them too, and they are shown in My words and at the end of a session.
   Plain code with no screen, tested by weak-spots.test.mjs.

   One record for each kind of mistake (the pack's grammar table) and each side:
     { id: 'grammar:be:speaking', grammar: 'be', kind: 'speaking' | 'understanding',
       note,           // what the tutor is told
       said, better,   // the last mistake: "my son baby", "My son is a baby."
       count,          // how many sentences had this mistake
       right,          // right sentences with the same grammar since then, in a row
       created, modified } */

/* DEFAULT: a grammar weak spot is over after this many right sentences in a row that use it. */
export const FIXED_AFTER = 3;
/* Still something to work on? The tutor's own notes always are. */
export const isOpen = note => !note.grammar || note.right < FIXED_AFTER;

/* After a sentence answered wrong: the records to save.
   notes: all saved notes. mistakes: [ { kind } ] from the AI's check (tutor.js, parseCheck).
   drill = { side, prompt, said, better }: side is 'speaking' when the answer was in the language
   being learned, and 'understanding' when it was in the learner's own; prompt is the sentence that
   was asked. A mistake in the learner's own language shows a weak spot only for grammar that can be
   misunderstood, such as the tense (heard, in the pack). */
export function addMistakes(pack, notes, mistakes, { side, prompt, said, better }, now) {
  const kinds = [...new Set(mistakes.map(m => m.kind))].filter(k => Object.hasOwn(pack.grammar, k) && (side === 'speaking' || pack.grammar[k].heard));
  return kinds.map(grammar => {
    const id = `grammar:${grammar}:${side}`, old = notes.find(n => n.id === id);
    const g = pack.grammar[grammar];
    return {
      id, grammar, kind: side,
      note: side === 'speaking' ? `${g.about} (they said "${said}" for "${better}")` : `${g.heard} (they misunderstood "${prompt}")`,
      said, better, count: (old ? old.count : 0) + 1, right: 0, created: old ? old.created : now, modified: now,
    };
  });
}

/* After a sentence answered right: the records to save, one step closer to fixed for each open weak
   spot whose grammar the sentence uses. sentence = { text, tenses }: in the language being learned. */
export function addRight(pack, notes, side, sentence, now) {
  const uses = u => typeof u === 'string' ? (sentence.tenses || []).includes(u) : u.test(sentence.text);
  return notes.filter(n => n.grammar && n.kind === side && isOpen(n) && Object.hasOwn(pack.grammar, n.grammar) && uses(pack.grammar[n.grammar].uses))
    .map(n => Object.assign({}, n, { right: n.right + 1, modified: now }));
}
