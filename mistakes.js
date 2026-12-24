/* What is wrong in a sentence answer of Drills, in code with no AI (spec 6.2, 6.7). The answer is
   compared, word by word, with the stored right answer that is nearest to it. Each difference is a
   kind of grammar mistake (the pack's grammar table), or a word that is missing or another one.
   Plain code with no screen, tested by mistakes.test.mjs. */
import { ear, otherLang, sentenceReadings, asksYou, isQuestion, storedWays, sameWord, acceptedForms, normalize, stripLabel, onlyThe } from './answers.js';

/* DEFAULT: how much a difference counts when the nearest right answer is looked for: a word left out
   or added, another form of the same word ("go" for "went", "he" for "she"), and another word. */
const LEFT_OUT = 1, FORM = 0.6, OTHER = 1.4;
/* DEFAULT: with more missed words than this, or with less than half of the right answer said, the
   answer is too far off to tell what the mistake was (or it was misheard), so nothing is named.
   With more kinds of small differences than MAX_SURE it may be another way to say the sentence. */
const MAX_MISSED = 2, MAX_SURE = 2;

/* ---------- The words of one language ---------- */

/* Which entry of a verb's other group is the same verb: "talked" is "to talk", and "spoke" is "to
   speak". The two that begin most alike go together. Returns the place of each past verb's base. */
export function sameVerbs(bases, pasts) {
  const text = e => normalize(stripLabel(e.text)).replace(/^to /, '');
  const alike = (a, b) => { let i = 0; while (a[i] && a[i] === b[i]) i++; return i; };
  const all = pasts.flatMap((p, i) => bases.map((b, j) => [alike(text(p), text(b)), i, j])).sort((a, b) => b[0] - a[0]), out = [];
  for (const [, i, j] of all) if (out[i] === undefined && !out.includes(j)) out[i] = j;
  return out;
}
/* What each written form is in the dictionary: "went" -> [{ word: the verb "to go", pos, past }]. Two
   words of one group, such as "talk" and "speak", are two words. "I have", "he has" and "I had" are three
   entries of one verb, and its form is the word without the person: יש in יש לי. persons: those words. */
const lexicons = new WeakMap();
function lexicon(data, lang, persons) {
  if (!lexicons.has(data)) lexicons.set(data, {});
  const all = lexicons.get(data);
  if (all[lang]) return all[lang];
  const E = ear(data, lang), out = all[lang] = new Map(), dict = data.dicts[lang];
  for (const [group, entries] of Object.entries(dict)) for (const [i, e] of entries.entries()) {
    const past = e.verbForm === 'past', bases = past && !e.person && dict[e.otherForm];
    const word = e.person ? [+group, ...e.otherForm].sort().join() : bases ? e.otherForm + ':' + sameVerbs(bases, entries)[i] : group + ':' + i;
    const is = { word, pos: e.pos, person: e.person, past };
    for (const form of new Set([...acceptedForms(E, e, lang), ...(e.seenAs || []).map(normalize)])) {
      const f = e.person ? form.split(' ').filter(w => !persons.has(w)).join(' ') : form;
      if (!f || f.includes(' ') || (e.person && f === E.owns)) continue; // "it's got" makes no form of "got"
      const seen = out.get(f) || [];
      if (!seen.some(x => x.word === is.word && x.past === past)) out.set(f, [...seen, is]);
    }
  }
  return out;
}

/* Everything needed to compare the answers of one sentence. lang: the language they are in. */
function tools(data, pack, lang, sentence) {
  const E = ear(data, lang), G = pack.grammar, memo = new Map(), small = {};
  for (const [kind, g] of Object.entries(G)) small[kind] = new Set(((g.words || {})[lang] || '').split(' ').filter(Boolean));
  const L = lexicon(data, lang, small.pronouns);
  /* The dictionary words a written form belongs to, also with attached letters (לבית), or with an
     ending of its own that is not in the dictionary ("goed", "childs"). */
  const look = w => {
    if (memo.has(w)) return memo.get(w);
    let is = L.get(w) || [];
    if (!is.length) is = E.attached.filter(p => w.length > p.length + 1 && w.startsWith(p)).flatMap(p => L.get(w.slice(p.length)) || []);
    if (!is.length) is = E.grown.filter(x => w.length > x.length + 1 && w.endsWith(x)).flatMap(x => L.get(w.slice(0, -x.length)) || L.get(w.slice(0, -x.length) + 'e') || []);
    memo.set(w, is);
    return is;
  };
  /* The word two forms share, when there is one: went, go -> the verb "to go". Two forms may share several
     words ("question" and "questions": the noun or the verb): then the one the sentence is tagged with. past:
     can the form be a past form, and can it be another one? (גרה is "she lives" and "she lived") */
  const tagged = new Set((sentence.tags || []).flatMap(tag => [tag.group, ...[].concat(((data.dicts[lang][tag.group] || [])[0] || {}).otherForm ?? [])]).map(String));
  const shared = (a, b) => {
    const all = look(a).flatMap(x => look(b).filter(y => y.word === x.word).map(y => [x, y]));
    if (!all.length) return null;
    const here = all.filter(p => p[0].word.split(/[:,]/).some(g => tagged.has(g))), found = here.length ? here : all;
    const can = i => ({ past: found.some(p => p[i].past), other: found.some(p => !p[i].past) });
    const { pos, person } = (found.find(p => p[0].pos === 'verb') || found[0])[0];
    return { pos, person, said: can(0), want: can(1) };
  };
  /* The kind of small word that both are ("he", "she"), or that one is when the other is missing. */
  const kindOf = (a, b) => Object.keys(small).find(k => (!a || small[k].has(a)) && (!b || small[k].has(b)));
  return { E, G, L, lang, small, shared, kindOf };
}

/* ---------- The nearest right answer ---------- */

/* The words said next to the words of the nearest right answer: [ [said, wanted] ], where '' is a
   word that is missing on that side. ways: the stored answers as a tree (answers.js, parse). */
function nearest(T, ways, words) {
  const { E } = T, n = words.length;
  const add = (from, cost, said, want) => ({ cost: from.cost + cost, pair: [said, want], from });
  const price = (a, b) => sameWord(E, b, a) ? 0 : T.shared(a, b) || T.kindOf(a, b) ? FORM : OTHER;
  /* at[i]: the cheapest way to have used up the first i words said. */
  const keep = (at, i, s) => { if (!at[i] || s.cost < at[i].cost) at[i] = s; };
  const extra = at => { for (let i = 0; i < n; i++) if (at[i]) keep(at, i + 1, add(at[i], LEFT_OUT, words[i], '')); return at; };
  const read = (ways, start) => {
    const out = [];
    for (const parts of ways) {
      let at = start;
      for (const p of parts) {
        if (p.word === '') continue; // punctuation on its own
        const next = [];
        if (p.ways) read(p.ways, at).concat().forEach((s, i) => s && keep(next, i, s));
        else at.forEach((s, i) => {
          keep(next, i, add(s, LEFT_OUT, '', p.word));
          if (i < n) keep(next, i + 1, add(s, price(words[i], p.word), words[i], p.word));
        });
        if (p.optional) at.forEach((s, i) => keep(next, i, s));
        at = p.ways ? next : extra(next);
      }
      at.forEach((s, i) => keep(out, i, s));
    }
    return out;
  };
  let s = read(ways, extra([{ cost: 0 }]))[n];
  const cost = s.cost, pairs = [];
  for (; s.from; s = s.from) pairs.unshift(s.pair);
  return { cost, pairs };
}

/* ---------- What the differences are ---------- */

/* Two forms of one word: the grammar they differ in. tenses: the sentence's; tense: the one that is
   not past, if there is one. */
function formKind(T, is, [said, want], before, tenses, tense) {
  if (is.pos === 'noun') return 'plurals';
  if (is.pos !== 'verb') return 'comparison';
  const past = form => form.past && (tenses.includes('past') || !form.other);
  /* הלכתי, הלכת: who did it. But היה לי, הייתה לי is the same person, with a thing of another kind. */
  const who = is.person ? 'agreement' : 'pronouns';
  if (past(is.want)) return past(is.said) ? who : 'past';
  if (past(is.said)) return T.small.infinitives.has(before) ? 'infinitives' : tense; // I want to went, I did not went
  const form = kind => (T.G[kind].form || {})[T.lang], differ = kind => !!form(kind) && form(kind).test(said) !== form(kind).test(want);
  if (differ('infinitives')) return 'infinitives'; // ללכת, הולך
  if (differ('present')) return T.small.infinitives.has(before) ? 'infinitives' : tense; // forgetting, forget
  if (differ('future')) return tense; // אלך, הולך
  if (differ('plurals')) return 'plurals'; // הולך, הולכים
  return form('future') ? who : 'agreement'; // אלך, תלך; want, wants
}

/* The mistakes in a wrong answer to a sentence. sentence = { lang, text, tenses, answers }. Returns
     { sure, mistakes: [ { kind, said, better } ] }
   kind is one of the pack's kinds of grammar, 'word' for a word that is missing or another one
   (better: the word that was needed), or 'other' for a word too many. sure: only small words and
   forms differ, so the answer is wrong for certain. When it is not sure, the answer may also be
   another right way to say the sentence. */
export function findMistakes(data, pack, sentence, answer) {
  const nothing = { sure: false, mistakes: [] };
  if (!sentence.answers) return nothing;
  if (onlyThe(data, sentence, answer)) return { sure: true, mistakes: [{ kind: 'articles', said: '', better: '' }] };
  const lang = otherLang(data, sentence.lang), T = tools(data, pack, lang, sentence), { E } = T, ways = storedWays(E, sentence.answers);
  let best = null;
  for (const words of sentenceReadings(E, answer, asksYou(E, sentence))) {
    const x = nearest(T, ways, words);
    if (!best || x.cost < best.cost) best = x;
  }
  if (!best) return nothing;
  const question = isQuestion(sentence), tenses = sentence.tenses || [], tense = tenses.find(x => T.G[x] && x !== 'past') || (tenses.includes('past') ? 'past' : 'present');
  const wanted = best.pairs.map(p => p[1]).filter(Boolean);
  const near = best.pairs.filter(([a, b]) => a && b && (sameWord(E, b, a) || T.shared(a, b) || T.kindOf(a, b))).length;
  if (near * 2 < wanted.length) return nothing;

  /* All the right words, in another order. */
  const wrong = best.pairs.filter(([a, b]) => !(a && b && sameWord(E, b, a))), side = i => wrong.map(p => p[i]).filter(Boolean).sort().join(' ');
  if (wrong.length && side(0) === side(1)) return { sure: false, mistakes: [{ kind: question ? 'questions' : 'order', said: normalize(answer), better: wanted.join(' ') }] };

  const mistakes = [];
  let sure = true, missed = 0;
  const say = (kind, said, better) => mistakes.push({ kind, said, better });
  /* A small word that is missing or one too many. "to" before a verb is one kind, and before a noun
     another; "do" makes questions and negatives. */
  const smallKind = (said, want, next) => {
    const kind = T.kindOf(said, want), g = kind && T.G[kind];
    if (!g || !g.otherwise) return kind;
    return (g.before ? (T.L.get(next) || []).some(x => x.pos === g.before) : question) ? kind : g.otherwise;
  };
  best.pairs.forEach(([said, want], i) => {
    if (said && want && sameWord(E, want, said)) return;
    const next = (best.pairs.slice(i + 1).find(p => p[1]) || [])[1], before = (best.pairs.slice(0, i).reverse().find(p => p[1]) || [])[1];
    const both = said && want ? T.shared(said, want) : null, small = said && want && T.kindOf(said, want);
    if (small === 'be' || (small && !both)) return say(small, said, want);
    const letter = both && attachedOnly(E, said, want, both.pos);
    if (both) return say(letter ? (E.the.has(letter) ? 'articles' : 'prepositions') : formKind(T, both, [said, want], before, tenses, tense), said, want);
    const needed = want && smallKind('', want, next), added = said && smallKind(said, '', next);
    if (needed) say(needed, '', want);
    else if (want) { sure = false; missed++; return say('word', said, want); }
    if (added) say(added, said, '');
    else if (said) { sure = false; say('other', said, ''); }
  });
  return missed > MAX_MISSED ? nothing : { sure: sure && new Set(mistakes.map(m => m.kind)).size <= MAX_SURE, mistakes };
}
/* The letter that is attached to only one of two forms of the same word: הבית, בית -> ה. Two forms of a
   noun may also have another letter each: הבית, לבית -> הל. */
function attachedOnly(E, a, b, pos) {
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  const one = E.attached.find(p => long === p + short);
  if (one || pos !== 'noun') return one || '';
  const base = (w, p) => w.startsWith(p) && w.length > p.length + 1 ? w.slice(p.length) : '';
  for (const p of E.attached) for (const q of E.attached) if (p !== q && base(a, p) && base(a, p) === base(b, q)) return p + q;
  return '';
}
