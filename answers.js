/* Checking what the learner said in Drills, in code (spec 3.3, Word answers; 6.2). Plain code with
   no AI and no screen, tested by answers.test.mjs. What is wrong in a wrong sentence: mistakes.js.

   What was said arrives as text from speech recognition, which may write it in several ways ("I'm",
   "3", "sun" for "son"). The language pack lists those ways (packs/.../hearing.js); here they are
   all read as the same answer.

   A stored answer to a sentence is a pattern that covers every right way to say it:
     (a|b)   one of these        [a]   may be left out        " / "   between whole answers
     "[אני] הלכתי (לבית הספר|לבית ספר)"
   Its first way is the one shown to the learner. A short form in it ("Let's go") also stands for the
   words in full ("Let us go"). */

/* Hebrew vowel points and cantillation marks. Leaves out the Hebrew punctuation in the same
   Unicode block (maqaf, paseq, sof pasuq, nun hafukha), which is handled as punctuation. */
const NIKKUD = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/g;

/* Lowercase, remove punctuation and nikkud, and tidy spaces. Apostrophes and Hebrew
   geresh/gershayim are dropped without a space ("don't" -> "dont", צה״ל -> צהל); other
   punctuation, including hyphens and the maqaf, becomes a space. */
export function normalize(text) {
  return String(text)
    .normalize('NFD') // splits ready-made pointed letters (such as שׁ) into letter + point
    .replace(NIKKUD, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/['’‘`׳״"]/g, '')
    .replace(/[\p{P}\p{S}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* "bat (sports)" -> "bat". Labels are shown and spoken, but never part of an answer. */
export const stripLabel = text => String(text).replace(/\s*\([^)]*\)/g, '').trim();

/* ---------- Reading what speech recognition wrote ---------- */

const list = s => (s || '').split(' ').filter(Boolean);
/* One language's table from the pack, prepared for quick lookups. */
const ears = new WeakMap();
export function ear(data, lang) {
  const T = (data.hearing && data.hearing[lang]) || {}, key = data.dicts || (data.hearing ? T : data), twins = new Map();
  if (!ears.has(key)) ears.set(key, {});
  const made = ears.get(key);
  if (made[lang]) return made[lang];
  for (const g of (T.same || '').split(',')) {
    const words = list(g.trim()).map(normalize);
    for (const w of words) twins.set(w, new Set([...(twins.get(w) || []), ...words]));
  }
  const phrases = Object.keys(T.write || {}).filter(k => k.includes(' '));
  const e = made[lang] = {
    twins, phrases, write: T.write || {}, endings: Object.entries(T.endings || {}), numbers: T.numbers || {},
    fillers: new Set(list(T.fillers)), subjects: new Set(list(T.subjects)), asked: list(T.asked),
    articles: new Set(list(T.articles)), the: new Set(list(T.the)), infinitive: T.infinitive, attached: list(T.attached),
    grown: list(T.grown), small: new Set(list(T.small)), pointing: new Set(list(T.pointing)), some: new Set(list(T.some)),
    links: new Set(list(T.links)), of: new Set(list(T.of)), objects: new Set(list(T.objects)), another: null,
    passive: (T.passive || []).map(([form, before = '', after = '']) => ({ form: new RegExp(`^${form}(?:${list(T.ends).join('|')})?$`), before, after })),
    silent: list(T.silent), finals: new Map(list(T.finals).map(x => [x[0], x[1]])),
    helpers: list(T.helpers), owns: T.owns, helped: helpedVerbs(data, lang, T),
    stored: new Map(),
  };
  /* For whole sentences, where a word may be written without a vowel letter (respelled)... */
  e.whole = { ...e, vowels: T.vowels || '', knows: knownWords(data, lang, e.attached) };
  /* ...and for comparing two sentences without their "a" and "the" (onlyThe). */
  e.apart = { ...e.whole, noThe: true };
  return e;
}
/* The verb forms that come after a helper: "seen" and "called" in "I have seen him" and "Has she called?".
   entries: { verbForm, forms, seenAs } each; T: their language's table in hearing.js. */
export function thirdForms(entries, T) {
  const never = list(T.notThird);
  return new Set(list(T.third).concat(entries.flatMap(e => e.verbForm === 'past' ? [...(e.forms || []), ...(e.seenAs || [])]
    : e.verbForm === 'infinitive' ? (e.seenAs || []).filter(f => !never.some(x => f.endsWith(x))) : [])));
}
/* May the word after "he's" follow the helper "has"? Not when it begins the thing somebody has: a noun, "a", "two",
   "my", or nothing at all. A word that is not in the dictionary may be a verb. */
function helpedVerbs(data, lang, T) {
  let yes, no;
  return word => {
    if (!data.dicts) return true;
    if (!yes) {
      const all = Object.values(data.dicts[lang] || {}).flat(), things = all.filter(e => /^(noun|pronoun|determiner|number)$/.test(e.pos));
      yes = new Set([...list(T.between), ...thirdForms(all, T)]);
      no = new Set(['', ...list(T.small), ...things.flatMap(e => [...(e.forms || []), ...(e.seenAs || [])])]);
    }
    return yes.has(word) || !(no.has(word) || /\d/.test(word));
  };
}
/* What a word can be: the dictionary entries that have it in any form, or itself when it is only in the
   stored answers, also after attached letters (הבת). */
function knownWords(data, lang, attached) {
  let all;
  return w => {
    if (!all) {
      all = new Map();
      const add = (texts, key) => { for (const x of texts.flatMap(f => normalize(f).split(' '))) all.set(x, (all.get(x) || new Set()).add(key)); };
      Object.values((data.dicts || {})[lang] || {}).flat().forEach((e, i) => add([stripLabel(e.text), ...(e.forms || []), ...(e.seenAs || [])], i));
      for (const s of data.sentences || []) if (s.lang !== lang) for (const x of (s.answers || '').match(/[^\s()[\]|/]+/g) || []) add([x], x);
    }
    return new Set(['', ...attached].filter(p => w.startsWith(p)).flatMap(p => [...(all.get(w.slice(p.length)) || [])].map(k => p + ' ' + k)));
  };
}

/* The same word to the ear, or in another spelling (מעניין, מענין), also after the same attached
   letters (השירותים, השרותים). */
const single = w => w.replace(/יי/g, 'י').replace(/וו/g, 'ו');
/* A word of a sentence written without one of its vowel letters: חכיתי for חיכיתי. Not when that can be
   something else: למדתי ("I learned") is not לימדתי ("I taught"). */
function respelled(E, stored, said) {
  if (!E.vowels || said.length < 3 || stored.length !== said.length + 1) return false;
  let i = 0;
  while (stored[i] === said[i]) i++;
  if (i === 0 || i === said.length || !E.vowels.includes(stored[i]) || stored.slice(i + 1) !== said.slice(i)) return false;
  const same = E.knows(stored);
  return [...E.knows(said)].every(x => same.has(x));
}
export function sameWord(E, a, b) { // a: the stored word, b: what the learner said
  if (E.noThe) { a = withoutThe(E, a); b = withoutThe(E, b); }
  if (a === b) return true;
  const twins = (x, y) => { const t = E.twins.get(x); return !!t && t.has(y); };
  return twins(a, b) || single(a) === single(b) ||
    E.attached.some(p => a.startsWith(p) && b.startsWith(p) && twins(a.slice(p.length), b.slice(p.length))) || respelled(E, a, b);
}

/* הבית -> בית, where "the" is a letter of the word itself. */
const withoutThe = (E, w) => E.pointing.has(w) || w.length < 3 ? w : w.slice(([...E.the].find(x => E.attached.includes(x) && w.startsWith(x)) || '').length);

/* DEFAULT: how many ways to read one answer are tried ("he's gone" is "he is gone" or "he has gone"). */
const MAX_READINGS = 64;
/* Every way to read the text, each a list of words: "He's gone" -> [he is gone], [he has gone]... A time
   on the hour is its number (8:00), and a number keeps its attached letter: ב-9 is בתשע. stored: the text is
   one word of a stored answer, so what follows it is not known. */
function readings(E, text, stored) {
  let s = String(text).normalize('NFD').replace(NIKKUD, '').normalize('NFC').toLowerCase().replace(/[’‘`׳]/g, "'").replace(/[״"]/g, '');
  for (const p of E.phrases) s = s.split(p).join(E.write[p]);
  s = s.replace(/(\d):00(?!\d)/g, '$1');
  const parts = [...s.matchAll(/1\/2|\d+(?:[.,]\d{3})*(?:st|nd|rd|th)?|[½%$]|[\p{L}\p{M}']+/gu)];
  let out = [[]], before = '';
  for (const [n, { 0: raw, index }] of parts.entries()) {
    const next = parts[n + 1], gap = next && /[\d½]/.test(next[0][0]) && E.attached.includes(raw) ? next.index - index - raw.length : -1;
    if (gap === 0 || (gap > 0 && (raw.length === 1 || s[index + raw.length] === '-'))) { before = raw; continue; }
    const w = raw.replace(/^'+(?!cause$)|'+$/g, '').replace(/(\d)[.,](?=\d{3})/g, '$1');
    if (!w || E.fillers.has(normalize(w))) continue;
    const ending = E.endings.find(([x]) => w.length > x.length && w.endsWith(x));
    let ways = Object.hasOwn(E.write, w) ? E.write[w].split('/')
      : Object.hasOwn(E.numbers, w) ? [w, ...E.numbers[w].split('/')]
        : ending ? ending[1].split('/').map(x => w.slice(0, -ending[0].length) + x) : [w];
    if (ways.length > 1 && !stored && !E.helped(next ? normalize(next[0]) : '')) ways = ways.filter(x => !E.helpers.some(h => x.endsWith(' ' + h)));
    out = out.flatMap(r => ways.map(x => r.concat(normalize(before + x).split(' ').filter(Boolean)))).slice(0, MAX_READINGS);
    before = '';
  }
  return out.filter(r => r.length);
}

/* The ways to read a whole sentence: also without a word for "some" that everyday speech adds, as in
   ראיתי איזה סרט טוב, נפגשנו באיזו מסיבה. A question with "which" keeps its איזה in the stored answers.
   you: everyday Hebrew leaves out who is asked, so שותה יין? is also אתה שותה יין? (asksYou) */
export function sentenceReadings(E, text, you = false) {
  const all = readings(E, text).flatMap(words => {
    const out = [];
    let before = '';
    words.forEach((w, i) => {
      const p = i < words.length - 1 ? ['', ...E.attached].find(x => w.startsWith(x) && E.some.has(w.slice(x.length))) : undefined;
      if (p === undefined) { out.push(before + w); before = ''; } else before += p;
    });
    return out.length < words.length ? [words, out] : [words];
  });
  return you ? all.concat(E.asked.flatMap(who => all.map(words => [who, ...words]))) : all;
}
export const isQuestion = sentence => /\?\s*$/.test(sentence.text || '');
/* Is "you" asked something? The stored answers have the first word of "asked" (אתה) then. */
export const asksYou = (E, sentence) => isQuestion(sentence) && !!E.asked[0] && sentence.answers.includes(E.asked[0]);

/* ---------- Stored answers ---------- */

/* A pattern as a tree: a list of ways, each a list of parts: { word, text }, or { ways, optional }. */
const parsed = new Map();
export function parse(pattern) {
  let tree = parsed.get(pattern);
  if (tree) return tree;
  const tokens = pattern.match(/[()[\]|/]|[^\s()[\]|/]+/g) || [];
  let i = 0;
  const readWays = close => {
    const ways = [[]];
    while (i < tokens.length) {
      const tk = tokens[i++];
      if (tk === close) return ways;
      if (tk === '|' || tk === '/') ways.push([]);
      else if (tk === '(') ways[ways.length - 1].push({ ways: readWays(')') });
      else if (tk === '[') ways[ways.length - 1].push({ ways: readWays(']'), optional: true });
      else if (tk === ')' || tk === ']') throw new Error('Unmatched ' + tk + ' in: ' + pattern);
      else ways[ways.length - 1].push({ word: normalize(tk), text: tk });
    }
    if (close) throw new Error('Missing ' + close + ' in: ' + pattern);
    return ways;
  };
  tree = readWays(null);
  parsed.set(pattern, tree);
  return tree;
}

/* The pattern for comparing with what was said: its short forms are read as the learner's are, and a word
   with a hyphen may be written as two words or as one ("T-shirt", "t shirt", "tshirt"). who: the
   את of (אתה רוצה|את רוצה) is "you", and not the small word before "the". */
export function storedWays(E, pattern) {
  if (!E.stored.has(pattern)) {
    const read = ways => {
      const who = ways.some(([p]) => p && E.subjects.has(p.word) && !E.small.has(p.word));
      return ways.map(parts => parts.map((p, i) => p.ways ? { ...p, ways: read(p.ways) }
        : p.text.includes("'") ? { ways: readings(E, p.text, true).map(r => r.map(word => ({ word, text: word }))) }
          : p.word.includes(' ') ? { ways: [p.word.split(' '), [p.word.replace(/ /g, '')]].map(r => r.map(word => ({ word, text: word }))) }
            : who && !i ? { ...p, who } : p));
    };
    E.stored.set(pattern, read(parse(pattern)));
  }
  return E.stored.get(pattern);
}

/* The positions in words where a match that starts at from can end. */
function endsOf(E, ways, words, from) {
  const out = new Set();
  for (const parts of ways) {
    let at = new Set([from]);
    for (const p of parts) {
      if (p.word === '' || (E.noThe && E.small.has(p.word) && !p.who)) continue; // punctuation on its own
      const next = new Set(p.optional ? at : []);
      for (const i of at) {
        if (p.ways) for (const e of endsOf(E, p.ways, words, i)) next.add(e);
        else if (i < words.length && sameWord(E, p.word, words[i])) {
          let e = i + 1;
          next.add(e);
          while (words[e] === words[i]) next.add(++e); // a word said twice: "is a, a baby"
        } else if (i + 1 < words.length && p.word === words[i] + words[i + 1]) next.add(i + 2); // "any more"
      }
      at = next;
    }
    for (const e of at) out.add(e);
  }
  return out;
}

/* Do the words hold nothing but these ways, one of them or several ("big, large"; the same sentence
   said twice)? */
function covers(E, ways, words) {
  const seen = new Set(), todo = [0];
  while (todo.length) {
    for (const e of endsOf(E, ways, words, todo.pop())) {
      if (e === words.length) return true;
      if (!seen.has(e)) { seen.add(e); todo.push(e); }
    }
  }
  return false;
}

/* The first way to say a stored answer, for showing and speaking: "הלכתי לבית הספר". */
export function plainAnswer(pattern) {
  const first = ways => ways[0].filter(p => !p.optional).map(p => p.ways ? first(p.ways) : p.text).filter(Boolean).join(' ');
  return first(parse(pattern)).replace(/ ([,.!?])/g, '$1');
}
/* The first way of each whole answer in the pattern ("... / ..."), at most max of them. */
export const plainAnswers = (pattern, max = 5) => [...new Set(pattern.split(' / ').map(plainAnswer))].slice(0, max);

/* Does the answer to a sentence match its stored answers? sentence = { lang, answers }. */
export function checkSentenceAnswer(data, sentence, answer) {
  if (!sentence.answers) return false;
  const E = ear(data, otherLang(data, sentence.lang)).whole, ways = storedWays(E, sentence.answers);
  return sentenceReadings(E, answer, asksYou(E, sentence)).some(words => covers(E, ways, words));
}

/* Is the answer right but for "a" and "the", as זה בית שלי is for "This is my house"? The stored answers
   have "the" wherever it may be, so such an answer is wrong for certain. */
export function onlyThe(data, sentence, answer) {
  if (!sentence.answers || checkSentenceAnswer(data, sentence, answer)) return false;
  const E = ear(data, otherLang(data, sentence.lang)), ways = storedWays(E, sentence.answers);
  return sentenceReadings(E, answer).some(words => covers(E.apart, ways, words.filter((w, i) => !E.small.has(w) || (!i && E.subjects.has(w)))));
}

/* ---------- Words ---------- */

export const otherLang = (data, lang) => lang === data.target ? data.native : data.target;

/* Every answer accepted for one entry, read the same way as what the learner says ("you're welcome"
   is "you are welcome"): the word without its label, plus its listed forms. An English infinitive
   "to go" also accepts "go" (spec 3.3, Verbs). */
export function acceptedForms(E, entry, lang) {
  const out = new Set();
  for (const f of [stripLabel(entry.text), ...(entry.forms || [])]) {
    for (const n of [normalize(f), ...readings(E, f).map(w => w.join(' '))]) {
      if (!n) continue;
      out.add(n);
      if (lang === 'en' && n.startsWith('to ')) out.add(n.slice(3));
    }
  }
  return [...out];
}

/* Is the whole answer made of these forms? Written as one word or two is the same ("good bye"). */
function madeOf(E, forms, words) {
  const ways = [...forms].map(f => f.split(' ').map(word => ({ word })));
  if (!ways.length) return false;
  const joined = words.join('');
  return [...forms].some(f => f.split(' ').join('') === joined) || covers(E, ways, words);
}

/* Checks a spoken word answer by code (spec 6.2). prompt = { lang, group, word }: the entry that
   was asked. Returns { result, matched, want }:
     right   it is an accepted answer of the paired group, or one of the entry's other right
             answers (alsoRight). matched: the { group, word } that was said, when it is in the group.
     form    the right word in another form: want says which one is asked for ('infinitive', 'past',
             'singular', 'basic', 'person' for "he have" or "I had" where "he has" was asked, 'notVerb' for a
             verb where another kind of word was asked (לעבוד for "work (noun)"), or 'noThe' for a word said
             with "the").
     meaning the answer for another meaning of the word: להפסיד for "to lose (no longer have)". The
             brackets on screen say which meaning is asked for.
     wrong   anything else.
   "a" and "an" are ignored ("a book" is סֵפֶר); "the" is another form, since "the book" is הַסֵּפֶר.
   The same goes for ה in Hebrew. No AI is asked about a word. */
export function checkWordAnswer(data, prompt, answer) {
  const first = checkWord(data, prompt, answer);
  const short = first.result === 'right' ? null : withoutLink(data, prompt, answer);
  if (!short) return first;
  const then = checkWord(data, prompt, short);
  return then.result === 'right' || first.result === 'wrong' ? then : first;
}
/* "to talk to" for לדבר, "מוכן ל" for "ready", "to help someone": a verb or an adjective may be said with
   the small word that usually follows it, unless the two are a word of their own: "to look for" is not
   "to look". Returns the answer without it, or null. */
function withoutLink(data, prompt, answer) {
  const lang = otherLang(data, prompt.lang), E = ear(data, lang), dict = data.dicts[lang];
  const entry = (dict[prompt.group] || [])[0] || {}, { pos, verbForm, person } = entry, any = ['verb', 'adjective', 'modal'].includes(pos);
  const words = normalize(answer).split(' '), last = () => words[words.length - 1];
  const object = any && words.length > 1 && ['', ...E.attached].some(p => last().startsWith(p) && E.objects.has(last().slice(p.length)));
  if (object) words.pop();
  if (words.length < 2 || !(any ? E.links : E.of).has(last())) return object ? words.join(' ') : null;
  const base = verbForm === 'past' ? otherForms(dict, entry).flatMap(e => acceptedForms(E, e, lang)) : [];
  /* "To look for" is "look for", and "I have to" is "have to". */
  const pairs = E.another || (E.another = pairsIn(data, lang)), said = words[0] === E.infinitive || (person && E.subjects.has(words[0])) ? words.slice(1) : words;
  if ([said.join(' '), ...base.map(b => b + ' ' + last())].some(p => pairs.has(p))) return null;
  return words.slice(0, -1).join(' ');
}
/* The verb's other entries: "went" for "to go". "I have", "he has" and "I had" are three entries of one verb. */
export const otherForms = (dict, entry = {}) => [].concat(entry.otherForm ?? []).flatMap(g => dict[g] || []);
/* The entries of several words ("look for", without "to"), and the pack's list of such pairs. */
function pairsIn(data, lang) {
  const E = ear(data, lang), list = (((data.hearing || {})[lang] || {}).another || '').split(',').map(normalize);
  const several = Object.values(data.dicts[lang]).flat().filter(e => stripLabel(e.text).split(' ').filter((w, i) => i || w !== E.infinitive).length > 1);
  return new Set(list.concat(several.flatMap(e => acceptedForms(E, e, lang).concat(e.seenAs || []))));
}
function checkWord(data, prompt, answer) {
  const lang = otherLang(data, prompt.lang), E = ear(data, lang);
  const group = data.dicts[lang][prompt.group] || [];
  const asked = (data.dicts[prompt.lang][prompt.group] || [])[prompt.word] || {};
  const { pos, verbForm, person } = group[0] || {};
  const said = readings(E, answer);
  /* What was said without its first word, when that is one of these words. */
  const after = first => said.filter(w => w.length > 1 && first.has(w[0])).map(w => w.slice(1));
  /* "a book", and "he went" for a past verb. */
  const plain = said.concat(after(E.articles), verbForm === 'past' ? after(E.subjects) : []);
  const forms = group.map(e => acceptedForms(E, e, lang));
  for (let word = 0; word < group.length; word++)
    if (plain.some(w => madeOf(E, forms[word], w))) return { result: 'right', matched: { group: prompt.group, word }, want: null };
  const right = new Set(forms.flat().concat(asked.alsoRight || []));
  if (plain.some(w => madeOf(E, right, w))) return { result: 'right', matched: null, want: null };

  const form = want => ({ result: 'form', matched: null, want });
  /* "the book", and הספר, where "the" is a letter of the word itself. It may also be in a later word:
     בית הספר, הטלפון הנייד. */
  const letters = [...E.the].filter(x => E.attached.includes(x));
  const without = words => words.reduce((ways, w) => ways.flatMap(way => [w, ...letters.filter(x => w.startsWith(x) && w !== x).map(x => w.slice(x.length))].map(x => [...way, x])), [[]]).slice(1);
  if (after(E.the).concat(said.flatMap(w => w.length > 4 ? [] : without(w))).some(w => madeOf(E, right, w))) return form('noThe');
  const near = new Set(group.flatMap(e => e.seenAs || []).concat(otherForms(data.dicts[lang], group[0]).flatMap(e => acceptedForms(E, e, lang).concat(e.seenAs || []))));
  if (plain.concat(after(E.subjects)).some(w => madeOf(E, near, w))) return form(person ? 'person' : verbForm || (pos === 'noun' ? 'singular' : 'basic'));
  if (verbForm === 'past' && said.some(w => w.length === 1 && passiveOf(E, w[0], group))) return form(verbForm);
  /* The same English word as another kind of word: לעבוד for "work (noun)", עבודה for "to work",
     "to help" for עֶזְרָה. And יש for "I have", without the person. */
  if (plain.some(w => madeOf(E, new Set(asked.otherKind || []), w))) return form(person ? 'person' : verbForm || 'notVerb');
  if (!verbForm && after(new Set([E.infinitive])).some(w => madeOf(E, right, w))) return form('notVerb');
  const bare = stripLabel(asked.text || ''), same = e => stripLabel(e.text).toLowerCase() === bare.toLowerCase(); // Turkey and turkey sound the same
  if (bare !== asked.text) for (const [g, entries] of Object.entries(data.dicts[prompt.lang])) {
    if (!entries.some(same)) continue;
    const others = new Set((data.dicts[lang][g] || []).flatMap(e => acceptedForms(E, e, lang)));
    if (plain.some(w => madeOf(E, others, w))) return { result: 'meaning', matched: null, want: null };
  }
  return { result: 'wrong', matched: null, want: null };
}

/* Is this one of the verbs, said without who did it? "Invited" alone may also be מוזמן or הוזמן. The verbs
   are compared by their root letters: מוזמן and הזמין are both זמנ. */
function passiveOf(E, word, verbs) {
  const root = w => [...w].filter(x => !E.silent.includes(x)).map(x => E.finals.get(x) || x).join('');
  return E.passive.some(({ form, before, after }) => {
    const m = word.match(form), letters = m ? root(m.slice(1).join('') + after) : '';
    return letters.length > 1 && verbs.map(e => normalize(stripLabel(e.text))).some(v => v.startsWith(before) && root(v.slice(before.length)) === letters);
  });
}

/* Was this very entry said? For repeating a new word, where a synonym is not what was asked. */
export const saidEntry = (data, lang, entry, answer) => {
  const E = ear(data, lang), forms = new Set(acceptedForms(E, entry, lang));
  return readings(E, answer).some(w => madeOf(E, forms, w));
};

/* Are these words said somewhere in the text, one after the other? */
export function hasText(data, lang, text, part) {
  const E = ear(data, lang), parts = readings(E, part);
  return readings(E, text).some(words => parts.some(p => words.some((_, i) => p.every((w, j) => i + j < words.length && sameWord(E, w, words[i + j])))));
}

/* ---------- Which words of a sentence were missed ---------- */

/* Do these words hold the form somewhere, also with attached letters (לבית for בית)? */
function holds(E, words, form) {
  const f = form.split(' ');
  for (let i = 0; i + f.length <= words.length; i++) {
    if (!f.slice(1).every((x, j) => sameWord(E, x, words[i + 1 + j]))) continue;
    const w = words[i];
    if (sameWord(E, f[0], w) || E.attached.some(p => w.startsWith(p) && sameWord(E, f[0], w.slice(p.length)))) return true;
  }
  return false;
}
/* The sentence's words the learner did not know: the ones that were missing or said wrong (named: the
   words that were needed, in the answer's language; mistakes.js), when none of the word's translations
   is in the answer. A mistake in grammar, or a word that was in fact said, never blames a word (spec
   6.7). Returns the sentence's tags. */
export function missedTags(data, sentence, answer, named) {
  const lang = otherLang(data, sentence.lang), E = ear(data, lang);
  const said = readings(E, answer), should = named.flatMap(n => readings(E, n));
  return sentence.tags.filter(tag => {
    const group = data.dicts[lang][tag.group] || [], asked = (data.dicts[sentence.lang][tag.group] || [])[tag.word] || {};
    const forms = [...new Set(group.concat(otherForms(data.dicts[lang], group[0])).flatMap(e => acceptedForms(E, e, lang).concat(e.seenAs || [])).concat(asked.alsoRight || [], (group[0] || {}).person ? asked.otherKind || [] : []))].filter(Boolean); // יש, without the person
    const inside = lists => lists.some(w => forms.some(f => holds(E, w, f)));
    return inside(should) && !inside(said);
  });
}
