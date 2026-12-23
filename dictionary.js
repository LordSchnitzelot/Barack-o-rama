/* Links words from the chat to dictionary entries, in code (spec 3.2, Linking chat words to the
   dictionary). Reads the dictionary files as they are stored (docs/drills-data-format.md).
   Plain code with no screen, tested by dictionary.test.mjs. Only words found here are saved to
   My words; anything else is shown in the chat and not saved. */
import { normalize, stripLabel } from './answers.js';

const dropArticle = t => t.replace(/^(a|an|the) /, '');
const unique = list => [...new Map(list.map(e => [e.id, e])).values()];

/* target and native are the parsed dictionary files, such as dictionary-en.json and
   dictionary-he.json. */
export function buildIndex(target, native) {
  const byForm = new Map(), partners = new Map(), byId = new Map();
  let longest = 1;
  for (const g of target.groups)
    for (const w of g.words) {
      const entry = Object.assign({ id: w.id, text: w.text, group: g.id, pos: g.pos }, g.otherForm ? { otherForm: g.otherForm } : {}, w.sayAs ? { sayAs: w.sayAs } : {});
      byId.set(w.id, entry);
      for (const f of new Set([stripLabel(w.text), ...(w.accepted || []), ...(w.seenAs || [])].map(normalize))) {
        if (!f) continue;
        if (!byForm.has(f)) byForm.set(f, []);
        byForm.get(f).push(entry);
        longest = Math.max(longest, f.split(' ').length);
      }
    }
  for (const g of native.groups)
    partners.set(g.id, {
      text: g.words.map(w => w.text).join(', '),
      forms: new Set(g.words.flatMap(w => [stripLabel(w.text), ...(w.accepted || []), ...(w.seenAs || [])]).map(normalize)),
    });
  return { byForm, partners, byId, longest };
}

/* What to send to the voice for a word on its own (spec 3.3, "say as"): the voice misreads some
   words when they stand alone, and those entries have a respelling. text is the word as shown, which
   may be the entry itself ("to read (a book)"), or the same word in a sentence ("read"). */
export function spokenWord(text, entry) {
  if (!entry || !entry.sayAs) return text;
  if (text === entry.text) return entry.sayAs;
  const bare = s => stripLabel(s).replace(/^to /i, '');
  return normalize(bare(text)) === normalize(bare(entry.text)) ? bare(entry.sayAs) : text;
}

/* The meaning of an entry, from its partner group: "לְנַהֵל" for "to run (a business)". */
export const meaningOf = (index, entry) => (index.partners.get(entry.group) || { text: '' }).text;

const fits = (index, entry, meaning) => (index.partners.get(entry.group) || { forms: new Set() }).forms.has(meaning);

/* form: a word's dictionary form, such as "to run" or "gave up"; meaning: its meaning in the
   native language. Returns { entry, candidates }: entry is the clear match or null, and
   candidates are all entries spelled this way. Several candidates and no entry means the code
   could not tell them apart, and the AI may be asked (spec 3.2). */
export function lookup(index, form, meaning) {
  if (!index) return { entry: null, candidates: [] };
  const f = normalize(form);
  const candidates = unique(index.byForm.get(f) || index.byForm.get(dropArticle(f)) || []);
  if (candidates.length <= 1) return { entry: candidates[0] || null, candidates };
  /* Several entries share this form ("to run" and "to run (a business)"): keep the one whose
     partner group in the other language holds the meaning. */
  const m = normalize(meaning || '');
  const fit = m ? candidates.filter(e => fits(index, e, m)) : [];
  return { entry: fit.length === 1 ? fit[0] : null, candidates };
}

export const findEntry = (index, form, meaning) => lookup(index, form, meaning).entry;

/* Finds dictionary words and phrases in a sentence, longest first, left to right:
   [ { text: 'gave up', start, end, candidates } ], with start and end positions in the text. */
export function findInText(index, text) {
  if (!index) return [];
  const tokens = [...String(text).matchAll(/[\p{L}\p{M}'’]+/gu)];
  const out = [];
  for (let i = 0; i < tokens.length;) {
    let hit = null;
    for (let n = Math.min(index.longest, tokens.length - i); n >= 1 && !hit; n--) {
      const form = normalize(tokens.slice(i, i + n).map(t => t[0]).join(' '));
      const c = index.byForm.get(form);
      if (c) hit = { n, candidates: unique(c) };
    }
    if (!hit) { i++; continue; }
    const start = tokens[i].index, last = tokens[i + hit.n - 1];
    out.push({ text: text.slice(start, last.index + last[0].length), start, end: last.index + last[0].length, candidates: hit.candidates });
    i += hit.n;
  }
  return out;
}

/* Is there a reason to think the learner did not know this word? The AI lists words too easily, so
   its word is saved only when the learner asked about it, or said another word in its place ("I need
   to lend money from him" for "borrow"). "I goed home" and "she always forgetting" are grammar
   mistakes, and grammar is a weak spot, not a word to practice (spec 8).
   word is the word as the AI wrote it; asked: texts with the words the learner asked about; fixed:
   their corrected sentences, [ { said, better } ] (both from tutor.js, askedAndFixed). */
export function notKnown(index, entry, word, { asked, fixed }) {
  const w = ' ' + normalize(word || '') + ' ';
  const has = text => (w.trim() && (' ' + normalize(text) + ' ').includes(w)) ||
    findInText(index, text).some(h => h.candidates.some(c => c.id === entry.id || c.group === entry.otherForm));
  return !SKIP_IN_PHRASES.includes(entry.pos) && (asked.some(has) || fixed.some(f => has(f.better) && !has(f.said)));
}

/* A dictionary entry made of several words ("give up", "take care"), not counting the "to" of
   an infinitive. */
export const isPhrase = entry => / /.test(stripLabel(entry.text).replace(/^to /, ''));

/* The dictionary phrases in a sentence, to show each as one tappable unit whatever the AI did.
   Returns word items like the tutor's: { w, d, m }. A phrase spelled like two entries keeps the
   AI's meaning for its first word, so the tap can tell them apart. */
export function phrasesInText(index, text, words = []) {
  return findInText(index, text)
    .filter(h => h.candidates.some(isPhrase))
    .map(h => {
      const first = h.text.split(/\s+/)[0].toLowerCase();
      const ai = words.find(x => x.w.toLowerCase() === h.text.toLowerCase()) || words.find(x => x.w.toLowerCase() === first);
      const only = h.candidates.length === 1 ? h.candidates[0] : null;
      return { w: h.text, d: only ? stripLabel(only.text) : h.text.toLowerCase(), m: ai ? ai.m : only ? meaningOf(index, only) : '' };
    });
}

/* DEFAULT: small grammar words are not saved from "How do I say it?" answers; "I would like a
   coffee" saves "coffee" and the verb, not "I" or "a". */
export const SKIP_IN_PHRASES = ['pronoun', 'determiner', 'preposition', 'conjunction'];

/* The dictionary words of a text and which entry each one is: [ { text, entry } ]. nativeText is the
   same text in the learner's own language: when a word has several entries, the one whose meaning
   appears there is chosen, and otherwise entry is null. */
function entriesInText(index, text, nativeText) {
  const said = ' ' + normalize(nativeText || '') + ' ';
  return findInText(index, text).flatMap(h => {
    const cands = h.candidates.filter(e => !SKIP_IN_PHRASES.includes(e.pos));
    const fit = cands.length > 1 ? cands.filter(e => [...(index.partners.get(e.group) || { forms: [] }).forms].some(f => said.includes(' ' + f + ' '))) : cands;
    return cands.length ? [{ text: h.text, entry: fit.length === 1 ? fit[0] : null }] : [];
  });
}

/* The dictionary words inside a "How do I say it?" answer (spec 5.9), to save as "can't say yet". */
export const wordsInPhrase = (index, text, nativeText) =>
  [...new Set(entriesInText(index, text, nativeText).map(x => x.entry).filter(Boolean))];

/* The words of a sentence that came without the tutor's list of words (a correction), so each one can
   be tapped: { w, d, m }. A word the code cannot tell apart has no meaning yet; the tap finds it. */
export const wordsToTap = (index, text, nativeText) =>
  entriesInText(index, text, nativeText).map(({ text: w, entry }) => entry
    ? { w, d: stripLabel(entry.text), m: meaningOf(index, entry) } : { w, d: w.toLowerCase(), m: '' });
