/* The translation under the tutor's sentences (spec 5.6). Plain code with no screen, tested by
   translate.test.mjs.

   A whole sentence cannot be looked up in a dictionary, because its words change with it (גדול, גדולה, גדולים).
   So the AI translates it, but the app tells it the dictionary's word for every word (dictionaryWords), and
   the code checks that they are there (leftOut). Without this the AI chose its own words, each time others:
   "nice" was נחמד once and נעים the next time.

   It is a request of its own, after the tutor's reply: only then the app knows which words the sentence has. */
import { extractJSON, str } from './tutor.js';
import { dictionaryWords, leftOut } from './dictionary.js';

export function translatePrompt(pack) {
  const t = pack.target.name, n = pack.native.name;
  return `You translate what an ${t} tutor says to a ${n}-speaking learner. ${pack.tutor.translate}
Below each sentence are its words, each with its ${n} from the learner's dictionary. Use exactly that ${n} word, in the form that the sentence needs, so the learner meets the same word every time. When " / " separates several, use the one that is right in this sentence. Only when none of them would be right there, use another word.
Reply ONLY with JSON, no other text: the number of each sentence with its translation, such as {"1":"...","2":"..."}`;
}

/* sentences: [ { text, words, last, left } ], with words from dictionaryWords. last and left, the second time: the first
   translation, and the words that it left out. */
export function translateMessage(pack, sentences) {
  const say = x => `${x.word} = ${x.native.join(' / ')}`, unknown = [...new Set(sentences.flatMap(s => s.words.filter(x => !x.native.length).map(x => x.word)))];
  const lines = sentences.map((s, i) => {
    const known = s.words.filter(x => x.native.length);
    return `${i + 1}. ${s.text}` + (known.length ? `\n   (${known.map(say).join('; ')})` : '') +
      (s.last ? `\n   Your last translation was "${s.last}". Write it again with this: ${s.left.map(say).join('; ')}. If that would be wrong there, write it exactly as it was.` : '');
  });
  if (unknown.length) lines.push(`Add to the JSON "words", with the ${pack.native.name} of these words as you used it: ${JSON.stringify(Object.fromEntries(unknown.map(w => [w, '...'])))}`);
  return lines.join('\n');
}

/* { sentences: [ the translation, or '' ], words: { sandcastle: 'ארמון חול' } } */
export function parseTranslation(text, count) {
  const d = extractJSON(text), words = d.words && typeof d.words === 'object' ? d.words : {};
  return {
    sentences: Array.from({ length: count }, (_, i) => str(d[i + 1])),
    words: Object.fromEntries(Object.entries(words).map(([w, m]) => [w.toLowerCase(), str(m)]).filter(([, m]) => m)),
  };
}

/* Makes the translator of a conversation. dict() is the dictionary's index, and ask(system, messages) the AI.
   It keeps every sentence that it translated, so the same sentence always has the same translation.
     sentences(texts)   translates them together: [ the translation, or '' ]
     word(text, word)   the meaning of a word that is not in the dictionary, in its sentence: the only words
                        that the AI translates */
export function createTranslator(pack, { dict, ask }) {
  const done = new Map(), words = new Map();
  const request = async sentences => {
    const got = parseTranslation(await ask(translatePrompt(pack), [{ role: 'user', content: translateMessage(pack, sentences) }]), sentences.length);
    sentences.forEach(s => { for (const x of s.words) if (!x.native.length && got.words[x.word.toLowerCase()]) words.set(s.text + '|' + x.word.toLowerCase(), got.words[x.word.toLowerCase()]); });
    return got.sentences;
  };
  return {
    async sentences(texts) {
      const todo = [...new Set(texts)].filter(x => !done.has(x)).map(text => ({ text, words: dictionaryWords(dict(), text) }));
      if (todo.length) {
        const first = await request(todo);
        /* The code looks for the dictionary's words in the translation. When some are missing, the AI gets one more
           try, and the translation with more of them is kept. */
        const check = (s, native) => ({ native, left: native ? leftOut(dict(), s.text, native) : s.words.filter(x => x.native.length) });
        const best = todo.map((s, i) => check(s, first[i])), again = todo.map((s, i) => ({ ...s, i, last: first[i], left: best[i].left })).filter(s => s.left.length || !s.last);
        if (again.length) {
          const second = await request(again).catch(e => { if (first.some(Boolean)) return []; throw e; });
          again.forEach((s, k) => { const next = check(s, second[k]); if (next.native && (!best[s.i].native || next.left.length < best[s.i].left.length)) best[s.i] = next; });
        }
        todo.forEach((s, i) => { if (best[i].native) done.set(s.text, best[i].native); });
      }
      return texts.map(x => done.get(x) || '');
    },
    async word(text, word) {
      const key = text + '|' + word.toLowerCase();
      if (!words.has(key)) await request([{ text, words: [{ word, native: [] }] }]);
      return words.get(key) || '';
    },
  };
}
