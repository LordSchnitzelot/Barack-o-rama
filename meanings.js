/* What the words of the tutor's sentences mean (spec 3.2, Linking chat words to the dictionary). Plain code with no
   screen, tested by meanings.test.mjs.

   The code finds every word in the dictionary by itself (dictionary.js), but a word with several meanings has several
   entries: "bat" is מחבט and עטלף. So before the learner sees a message, the AI gets these words with the sentence and
   with their entries, and it picks the right one for each. In the same question it translates a word that is not in the
   dictionary, and a sentence that the tutor's reply left without a translation. Then every word has its meaning when
   the message appears, and a tap only shows it.

   "How do I say it?" (spec 5.9) asks the same about the sentence that it shows, so the app knows which entries to save. There
   the AI only picks (howToSay): nothing is translated, because nothing of it is shown.

   A message with nothing to pick needs no question at all. */
import { extractJSON, str, weSay } from './tutor.js';
import { wordsToTap } from './dictionary.js';

/* asked: the questions of this message, because the AI is only told about the kinds that are in it. */
export function meaningsPrompt(pack, asked, howToSay) {
  const t = pack.target.name, n = pack.native.name;
  return [`You help a ${n} speaker who is learning ${t}. ${howToSay ? `They said something in ${n}, and below it is how to say that in ${t}. Under it` : 'Below is what their tutor says, one sentence after another. Under a sentence'} are words from it, each with a number. Say what each of them means in that sentence.`,
    ...(asked.some(q => q.choices) ? ['- A word with a list of meanings: answer with the letter of the meaning that it has in that sentence.'] : []),
    ...(asked.some(q => !q.choices) ? [`- A word or a sentence with "?": answer with the ${n} translation of only that. ${pack.tutor.translate}`] : []),
    'Reply ONLY with JSON, no other text: each number with its answer, such as {"1":"...","2":"..."}.'].join('\n');
}

/* What the AI is asked about these sentences, in order: [ { at, start, word, choices } ]. at is the place of the
   sentence and start the place of the word in it; without a start, it is about the whole sentence. choices: the
   entries to pick from, or none when it has to translate. */
export const questions = sentences => sentences.flatMap((s, at) => [
  ...s.words.filter(w => w.choices || (w.unknown && !w.meaning)).map(w => ({ at, start: w.start, word: nameOf(s.target, w), choices: w.choices })),
  ...(s.native ? [] : [{ at, word: `"${s.text}"` }]),
]);
/* A word that is in the sentence more than once gets the words before it, so the AI knows which one is meant:
   'bat (in "and a bat")'. */
function nameOf(text, w) {
  const word = w.whole || w.text, times = text.toLowerCase().split(w.text.toLowerCase()).length - 1;
  return times < 2 ? word : `${word} (in "${text.slice(0, w.start).split(/\s+/).slice(-3).join(' ')}${text.slice(w.start, w.end)}")`;
}

/* The tutor's message with the questions in it. said: the learner's words that it answers, because they may tell what is
   meant ("Is it a big bat?" after "I play baseball"). The translation of a sentence is not there: the AI would follow
   it, also when it is wrong. */
export function meaningsMessage(sentences, asked, said) {
  const line = (q, i) => `${i + 1}. ${q.word}` + (q.choices ? ': ' + q.choices.map((c, k) => `${letterOf(k)}) ${c.text} = ${c.native}`).join('; ') : ' = ?');
  return [...(said ? [`The learner said: "${said}"`] : []), ...sentences.map((s, at) => [s.target, ...asked.map(line).filter((_, i) => asked[i].at === at)].join('\n'))].join('\n\n');
}
const letterOf = i => String.fromCharCode(97 + i);

/* The answers, in the order of the questions: the id of an entry, a translation, or '' when there is no good answer. */
export function parseMeanings(pack, text, asked) {
  const d = extractJSON(text);
  return asked.map(({ choices }, i) => {
    const said = str(d[i + 1]), [, letter] = /^\W?([a-z])\b/i.exec(said) || [];
    if (!choices) return pack.chat.foreign.test(said) ? said : '';
    const picked = choices.find((_, k) => letterOf(k) === (letter || '').toLowerCase());
    return picked ? picked.id : '';
  });
}

/* Finds what the words of these sentences mean. sentences: [ { text, target, native, fix } ], as talk.js makes them.
   Each gets words, the list of wordsToTap (dictionary.js), and its native when it had none. index is the dictionary,
   ask(system, messages) the AI, said what the learner said before, and howToSay is for "How do I say it?". The words are there at once, with what the code
   thinks by itself, and with the picks of the AI as soon as it has answered. Asked again, it asks only about what is
   still missing. */
export async function findMeanings(pack, index, sentences, ask, { said, howToSay } = {}) {
  const read = s => { s.words = wordsToTap(index, s.target, { picks: s.picks }); };
  sentences.forEach(read);
  const asked = questions(sentences).filter(q => q.choices || !howToSay);
  if (!asked.length) return;
  const answers = parseMeanings(pack, await ask(meaningsPrompt(pack, asked, howToSay), [{ role: 'user', content: meaningsMessage(sentences, asked, said) }]), asked);
  asked.forEach(({ at, start }, i) => {
    const s = sentences[at], answer = answers[i];
    if (!answer) return;
    if (start === undefined) s.native = s.fix ? weSay(pack, pack.native, answer) : answer;
    else s.picks = { ...s.picks, [start]: answer };
  });
  sentences.forEach(read);
}
