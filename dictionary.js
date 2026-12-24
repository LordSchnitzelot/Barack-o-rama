/* The words of the chat and their dictionary entries, found in code, with no AI (spec 3.2, Linking chat words
   to the dictionary). Reads the dictionary files as they are stored (docs/drills-data-format.md), and what the
   pack adds for a chat sentence (packs/.../chat.js). Plain code with no screen, tested by dictionary.test.mjs.

   wordsToTap is the main function: every word of a tutor sentence that can be tapped, with its translation from
   the dictionary. Only dictionary entries are saved to My words, and the AI translates only a word that is not
   in the dictionary. */
import { normalize, stripLabel, thirdForms } from './answers.js';

const list = s => (s || '').split(' ').filter(Boolean), set = s => new Set(list(s));
/* The same object, with each of its lists of words as a set. */
const sets = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, typeof v === 'string' ? set(v) : v]));
const unique = entries => [...new Map(entries.map(e => [e.id, e])).values()];
const lastOf = a => a[a.length - 1];

/* target and native are the parsed dictionary files, such as dictionary-en.json and dictionary-he.json.
   pack: the language pack, for its short forms and helper verbs (hearing.js) and its chat tables (chat.js). */
export function buildIndex(target, native, pack = {}) {
  const tables = (pack.drills && pack.drills.hearing) || {}, hearing = (pack.target && tables[pack.target.code]) || {};
  const byForm = new Map(), byId = new Map(), partners = new Map(), more = new Map();
  /* "I have" is an entry shown with a person. In a sentence it is found by its verb ("we have"), so that
     "I have to go" is "I", "have to" and "go". */
  const withPerson = new Set();
  let longest = 1;
  for (const g of target.groups)
    for (const w of g.words) {
      const entry = Object.assign({ id: w.id, text: w.text, group: g.id, pos: g.pos }, g.otherForm ? { otherForm: g.otherForm } : {}, g.person ? { person: true } : {}, w.sayAs ? { sayAs: w.sayAs } : {});
      const own = new Set([stripLabel(w.text), ...(w.accepted || [])].map(normalize));
      byId.set(w.id, entry);
      /* What helps to choose between entries with the same spelling: the word's own forms (not "sounds" for
         "to sound"), how common it is, its verb form, and its other right translations. */
      more.set(w.id, { own, rank: w.rank || 1e4, verbForm: g.verbForm, also: new Set((w.alsoRight || []).map(normalize)) });
      for (const f of new Set([...own, ...(w.seenAs || []).map(normalize)])) {
        /* "More careful" is two words to tap, "more" and "careful" (the owner's decision). Drills knows it as a form of
           "careful", for the hint "Right word, wrong form". "Heavier" is one word, and stays a form of "heavy". */
        if (!f || (g.pos === 'adjective' && own.has(f.replace(/^\S+ /, '')) && !own.has(f))) continue;
        if (!byForm.has(f)) byForm.set(f, []);
        byForm.get(f).push(entry);
        longest = Math.max(longest, f.split(' ').length);
        if (g.person && !(w.seenAs || []).includes(f)) withPerson.add(f);
      }
    }
  for (const g of native.groups)
    partners.set(g.id, {
      text: g.words.map(w => w.text).join(', '),
      plain: g.words.map(plainSpelling),
      own: new Set(g.words.flatMap(w => [stripLabel(w.text), ...(w.accepted || [])]).map(normalize)),
      forms: new Set(g.words.flatMap(w => w.seenAs || []).map(normalize)),
    });
  const verbs = target.groups.flatMap(g => g.words.map(w => ({ verbForm: g.verbForm, forms: w.accepted, seenAs: w.seenAs })));
  const helper = { third: thirdForms(verbs, hearing), owns: hearing.owns };
  for (const k of ['between', 'asks', 'articles', 'subjects']) helper[k] = set(hearing[k]);
  const C = pack.chat || {};
  const chat = {
    small: {}, also: {}, forms: {}, ...C, ...sets({ none: '', quiet: '', quietForms: '', loose: '', closes: '', then: '', goesOn: '', of: '', ...pick(C, 'none quiet quietForms loose closes then goesOn of') }),
    do: sets({ forms: '', ...C.do }), inside: sets({ objects: '', starts: '', words: 0, ...C.inside }), notPhrase: sets(C.notPhrase), before: sets(C.before),
    after: sets(C.after), alone: new Set((C.alone || '').split(', ').map(normalize)), particles: new Set((pack.target && pack.target.particles) || []),
    write: hearing.write || {}, endings: Object.entries(hearing.endings || {}), infinitive: hearing.infinitive, fillers: set(hearing.fillers),
    attached: list(pack.native && (tables[pack.native.code] || {}).attached), owner: list(C.owner),
  };
  return { byForm, byId, partners, more, longest, withPerson, helper, chat };
}
const pick = (o, keys) => Object.fromEntries(list(keys).filter(k => k in o).map(k => [k, o[k]]));

/* A word as people write it, without the small signs: לְהִשָּׁמַע is להישמע. The dictionary has both spellings, and
   the one with more vowel letters is the usual one. */
function plainSpelling(w) {
  const bare = normalize(stripLabel(w.text)), fuller = new RegExp('^' + [...bare].join('[וי]?') + '$');
  return (w.accepted || []).filter(a => fuller.test(a)).reduce((a, b) => b.length > a.length ? b : a, bare);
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

const NONE = { text: '', plain: [], own: new Set(), forms: new Set() }, partner = (index, group) => index.partners.get(group) || NONE;
/* The meaning of an entry, from its partner group: "לְנַהֵל" for "to run (a business)". */
export const meaningOf = (index, entry) => partner(index, entry.group).text;

/* The entry of a word that stands alone, such as "to run" or "gave up", or null. meaning is its translation: it
   decides when several entries are spelled this way, and when it does not, there is no clear entry. */
export function findEntry(index, form, meaning) {
  if (!index) return null;
  const f = normalize(form), found = unique(index.byForm.get(f) || index.byForm.get(f.replace(/^(a|an|the) /, '')) || []);
  if (found.length < 2) return found[0] || null;
  const said = nativeWords(meaning), sure = found.map(e => inTranslation(index, e, said)), best = Math.max(...sure);
  return best && sure.filter(x => x === best).length === 1 ? found[sure.indexOf(best)] : null;
}

/* ---------- Reading a sentence ---------- */

const WORD = /[\p{L}\p{M}'’]+/gu, STOP = /[.,;:?!]/;

/* The words that a short form stands for: "I'm" is i am, "couldn't" is could not. Any other word is itself. */
function inFull({ byForm, chat: { write, endings } }, raw) {
  const w = raw.toLowerCase().replace(/[’‘`]/g, "'").replace(/^'+|'+$/g, '');
  if (Object.hasOwn(write, w) && (w.includes("'") || !byForm.has(w))) return write[w].split('/')[0].split(' ');
  const [ending, full] = endings.find(([x]) => w.length > x.length && w.endsWith(x)) || [];
  return ending ? (w.slice(0, -ending.length) + full.split('/')[0]).split(' ').map(normalize) : [normalize(w)];
}

/* A sentence, word by word: { raw, start, end, form, full, first, stops }. first: it opens the sentence;
   stops: a comma or the end of the sentence comes after it. */
const read = (index, text) => [...text.matchAll(WORD)].map((m, i, all) => {
  const end = m.index + m[0].length, before = i && text.slice(all[i - 1].index + all[i - 1][0].length, m.index);
  return { raw: m[0], start: m.index, end, form: normalize(m[0]), full: inFull(index, m[0]), first: !i || /[.?!:]/.test(before),
    stops: !all[i + 1] || STOP.test(text.slice(end, all[i + 1].index)) };
});
const formOf = tokens => tokens.map(t => t.form).join(' ');
/* The word before this one in the sentence, in full: "i will" for "I'll" gives "will". */
const wordBefore = (tokens, i) => tokens[i].first ? '' : lastOf(tokens[i - 1].full);

/* The entries spelled like these words. A short form is an entry only if the entry is written as one, too
   ("can't"): "I'll" is not "ill". */
function entriesOf(index, tokens) {
  const form = formOf(tokens), found = index.withPerson.has(form) ? [] : index.byForm.get(form) || [];
  return unique(tokens.length > 1 || !/['’]/.test(tokens[0].raw) ? found : found.filter(e => /['’]/.test(e.text)));
}

/* The entries of these words together, when they are a phrase here. "To work" is not one: it is found by its
   verb, which may also be a noun ("back to work"). */
function phraseOf(index, tokens, i, n) {
  const { chat } = index, part = tokens.slice(i, i + n), found = entriesOf(index, part), form = formOf(part), before = wordBefore(tokens, i);
  if (!found.length || (part[0].form === chat.infinitive && index.byForm.has(formOf(part.slice(1))))) return [];
  const { notPhrase, before: { base }, alone } = chat;
  if (notPhrase[form] && notPhrase[form].has(before)) return [];
  if (base && base.has(before) && found.every(e => e.pos === 'interjection')) return []; // "I want to thank you"
  return alone.has(form) && !lastOf(part).stops ? [] : found;
}

/* A phrase with something inside it: "give it up", "turn the light on". It is a verb, somebody or something, and
   the small word that ends the phrase. Returns { n, found } or null. */
function splitPhrase(index, tokens, i) {
  const { inside: I, particles, closes, then, goesOn } = index.chat, next = tokens[i + 1], object = next && I.objects.has(next.form);
  if (!object && !(next && I.starts.has(next.form))) return null;
  for (let j = i + 2; j <= i + (object ? 2 : 2 + I.words) && j < tokens.length && !tokens[j - 1].stops; j++) {
    const end = tokens[j], after = !end.stops && tokens[j + 1].form;
    if (!particles.has(end.form)) continue;
    if (after && (goesOn.has(after) || !(closes.has(end.form) || then.has(after)))) return null;
    const found = (index.byForm.get(tokens[i].form + ' ' + end.form) || []).filter(e => e.pos === 'verb');
    return found.length ? { n: j - i + 1, found: unique(found), object } : null;
  }
  return null;
}

/* The small grammar words and pairs of the pack ("in", "there is", "I'd like"), read in full. Returns { n, small }
   or null. A pair may begin inside a short form: "I'd like" is "I would like". */
function smallWords({ chat: { small } }, tokens, i) {
  const words = tokens.slice(i, i + 4).flatMap((t, k) => t.full.map((w, j) => ({ w, k, ends: j === t.full.length - 1 })));
  for (const from of tokens[i].full.length > 1 ? [0, 1] : [0])
    for (let n = Math.min(4, words.length - from); n >= (from ? 2 : 1); n--) {
      const part = words.slice(from, from + n), { k, ends } = lastOf(part), form = part.map(x => x.w).join(' ');
      if (!ends || (from && !k)) continue; // the whole of the last word, and not only a piece of the first
      const meaning = small[form] || (tokens[i].first && small['^' + form]);
      if (meaning) return { n: k + 1, small: meaning };
    }
  return null;
}

/* Does "do" only help another verb here? "Do you like it?", "How long does the movie last?", "I do not know". But not
   in "How can I do the work?", where another helper came first. */
function doHelps(index, tokens, i, text) {
  const D = index.chat.do, t = tokens[i], next = tokens[i + 1];
  if (!D.forms.has(t.form) || !next) return false;
  if (next.form === 'not') return true;
  if (!/^[^.!?]*\?/.test(text.slice(t.end))) return false; // no question
  if (t.first || D.subjects.has(next.form)) return true;
  let from = i;
  while (!tokens[from].first) from--;
  return D.asks.has(tokens[from].full[0]) && !tokens.slice(from, i).some(x => x.full.some(w => D.forms.has(w) || D.helpers.has(w)));
}

/* Does "have" only help another verb here ("I have never seen him")? Then it is not the entry "I have". That
   verb follows it, in its past or its third form. In a question somebody may stand between the two ("How has
   your day been?"). before and after: the text on both sides of "have".
   DEFAULT: in a question the verb is looked for in this many words. */
const ASKED = 6;
function haveHelps({ helper: H }, before, after) {
  const words = (after.split(/[.?!]/)[0].match(WORD) || []).map(normalize), is = w => H.third.has(w) && w !== H.owns;
  const next = words.findIndex(w => !H.between.has(w)), last = (before.match(/[\p{L}\p{M}'’]+(?=\s*$)/u) || [''])[0];
  if (next < 0) return false;
  return is(words[next]) || ((!last || H.asks.has(normalize(last))) && !H.articles.has(words[next]) && words.slice(next, next + ASKED).some(is));
}

/* One word that is no part of a phrase, or a pair of small words. */
function oneWord(index, tokens, i, text) {
  const { byForm, chat } = index, t = tokens[i], small = smallWords(index, tokens, i), name = /^\p{Lu}/u.test(t.raw) && (!t.first || /['’]s$/.test(t.raw));
  if (small && small.n > 1) return small;
  if ((chat.foreign && chat.foreign.test(t.raw)) || chat.fillers.has(t.form)) return { skip: true };
  if (doHelps(index, tokens, i, text)) return { helper: true };
  const own = entriesOf(index, [t]);
  if (own.length) return { found: own };
  if (small) return small;
  if (chat.none.has(t.form)) return { none: true };
  /* A short form is its first word: "I'm" is "I", and "Dana's" is Dana. But "don't" is "not", and "couldn't" is
     "could" with a "not". A few are a phrase: "kinda" is "kind of". */
  const entries = w => unique(byForm.get(chat.forms[w] || w) || []), [w, next] = t.full, whole = next ? entries(t.full.join(' ')) : [], main = entries(w), not = next === 'not';
  if (whole.length) return { found: whole };
  if (not && !(main[0] && main[0].pos === 'modal')) return { found: entries('not') };
  if (main.length) return { found: main, not, will: next === 'will' };
  return chat.small[w] ? { small: chat.small[w] } : { skip: name };
}

/* Reads a sentence from left to right and says what each word is, longest phrases first:
     { text, start, end, at, n }   as written, where it is, and its place among the words
   with one of:
     found    the dictionary entries spelled this way. not: with a "not" ("couldn't"); will: "I'll"; whole: the
              phrase it belongs to, "turn … on"
     small    one of the pack's small words: its meaning
     helper   it only helps another verb
     none     Hebrew does not say it
     skip     not a word to translate, such as a name
     nothing of these: a word that is not in the dictionary. */
function scan(index, text) {
  const tokens = read(index, text), out = [];
  let open = null; // a phrase with a few words inside it, still waiting for its last word
  for (let i = 0; i < tokens.length;) {
    const until = open ? open.last : tokens.length, start = tokens[i].start;
    let hit = null;
    if (open && open.last === i) { hit = { found: open.found, whole: open.whole }; open = null; }
    for (let n = Math.min(index.longest, until - i); n > 1 && !hit; n--) {
      const found = phraseOf(index, tokens, i, n);
      if (found.length) hit = { n, found };
    }
    if (!hit && !open) {
      const split = splitPhrase(index, tokens, i);
      if (split && split.object) hit = split;
      else if (split) { // "turn" and "on" are the phrase, and "the light" between them has its own words
        const last = i + split.n - 1, whole = `${tokens[i].raw} … ${tokens[last].raw}`;
        open = { last, whole, found: split.found }; hit = { found: split.found, whole };
      }
    }
    hit = { n: 1, ...(hit || oneWord(index, tokens, i, text)) };
    const end = tokens[i + hit.n - 1].end;
    if (hit.found && hit.found[0] && hit.found[0].person && haveHelps(index, text.slice(0, start), text.slice(end))) { delete hit.found; hit.helper = true; }
    out.push({ ...hit, text: text.slice(start, end), start, end, at: i });
    i += hit.n;
  }
  /* A word with a capital letter next to a name is a part of it: "New York". */
  const capital = h => h.n === 1 && !tokens[h.at].first && /^\p{Lu}/u.test(h.text), besideName = i => [out[i - 1], out[i + 1]].some(x => x && x.skip && capital(x) && Math.abs(x.at - out[i].at) === 1);
  out.forEach((h, i) => { if (h.found && capital(h) && !h.found.some(e => /^\p{Lu}/u.test(e.text)) && besideName(i)) { delete h.found; h.skip = true; } });
  return { tokens, words: out };
}

/* The dictionary words and phrases of a sentence: [ { text: 'gave up', start, end, found } ]. */
export const findInText = (index, text) => index ? scan(index, String(text)).words.filter(h => h.found && h.found.length) : [];

/* ---------- Which entry is meant ----------
   Several entries may be spelled the same: "right" is צוֹדֵק, נָכוֹן, יָמִינָה and זְכוּת. The code picks the one whose
   Hebrew is in the translation of the sentence. When that does not decide, the words around it do ("a sound", "it
   sounds"), and how common each meaning is. dictionary.test.mjs measures this on all the stored sentences, where
   every word is linked to its right entry. */

const nativeWords = text => normalize(text || '').split(' ').filter(Boolean);
/* Is this word or phrase in the translation, also after attached letters (הספר for ספר)? */
function isThere({ chat: { attached } }, said, form) {
  const [first, ...rest] = form.split(' '), same = (w, x) => w === x || attached.some(a => w === a + x);
  return said.some((w, i) => (first.length > 1 ? same(w, first) : w === first) && rest.every((x, j) => said[i + 1 + j] && same(said[i + 1 + j], x)));
}
/* How surely an entry is in the translation: 3 for its own Hebrew, a little less for its other forms (תקווה is
   "hope", and also "she will hope"), 2 for the verb in another time, 1 for another right translation, and 0 when
   it is not there. */
function inTranslation(index, e, said) {
  const has = forms => said.length && [...forms].some(f => isThere(index, said, f)), { own, forms } = partner(index, e.group);
  return has(own) ? 3 : has(forms) ? 2.5 : [].concat(e.otherForm ?? []).map(g => partner(index, g)).some(p => has(p.own) || has(p.forms)) ? 2 : has(index.more.get(e.id).also) ? 1 : 0;
}

/* Does this entry fit between the words around it? 1 when it does, less than 0 when it does not, and 0 for "cannot tell". */
function fitsHere(index, e, tokens, i, n) {
  const { before: B, after: A, of } = index.chat, { own, verbForm } = index.more.get(e.id), t = tokens[i], next = tokens[i + n], word = wordBefore(tokens, i);
  const is = (form, pos) => (index.byForm.get(form) || []).some(x => x.pos === pos), nextIs = pos => !!next && !t.stops && is(next.form, pos);
  const described = !t.first && !!B.noun && is(tokens[i - 1].form, 'adjective') && B.noun.has(wordBefore(tokens, i - 1)); // "a strange sound"
  const after = kind => !!B[kind] && (B[kind].has(word) || (kind === 'noun' && described));
  const verbHere = after('base') || after('verb'), other = !own.has(t.form);
  if (after('third') && other && /s$/.test(t.form)) return e.pos === 'verb' ? 1 : -1; // "that sounds", but "that sound"
  switch (e.pos) {
    case 'verb':
      if (after('noun')) return -1;
      if (verbForm === 'infinitive') return verbHere || t.first || (other && /(s|ing)$/.test(t.form)) ? 1 : 0;
      return after('base') && !index.helper.subjects.has(word) ? -1 : .5;
    case 'noun': return verbHere ? -1 : after('noun') && !nextIs('noun') ? 1 : 0;
    case 'pronoun': return of.has(stripLabel(e.text)) && /\(possessive\)/.test(e.text) === (nextIs('noun') || nextIs('adjective')) ? 1 : 0; // "her heart"
    case 'adjective': return after('adjective') || (after('noun') && nextIs('noun')) ? 1 : 0;
    case 'preposition': return after('like') ? 1 : 0;
    case 'adverb': return after('noun') && !nextIs('adjective') ? -1 : 0; // but "the most expensive"
    case 'determiner': return after('notAmount') ? -2 : t.first || nextIs('noun') || (!!next && !!A.determiner && A.determiner.has(next.form)) ? 1 : 0; // "most people", but "the most"
    default: return 0;
  }
}
/* The entries of a word, the one that is meant first: [ { entry, sure } ], with sure as inTranslation gives it. */
const ranked = (index, hit, tokens, said) => hit.found.map(entry => {
  const sure = inTranslation(index, entry, said);
  return { entry, sure, score: sure * 2 + fitsHere(index, entry, tokens, hit.at, hit.n) * 2 - Math.log(index.more.get(entry.id).rank) * .35 };
}).sort((a, b) => b.score - a.score);

/* ---------- What a word means in its sentence ---------- */

/* The dictionary's translation for a word of a sentence, given in base. "Heavier", "couldn't" and "I'll" are said
   with the pack's "X יוֹתֵר", "לֹא X" and "X (בֶּעָתִיד)". */
function inForm(index, entry, { text, not, will }, base) {
  const { chat } = index, form = normalize(text), say = how => how.replace('X', base);
  if (not) return say(chat.not);
  if (will) return say(chat.will);
  if (/^(adjective|adverb)$/.test(entry.pos) && !index.more.get(entry.id).own.has(form)) {
    if (chat.most && /st$/.test(form)) return say(chat.most);
    if (chat.more && /r$/.test(form)) return say(chat.more);
  }
  return base;
}
/* The same meanings, those that are in the translation first: "זֶה, הוּא, הִיא" for "it". */
function inOrder(index, meanings, said) {
  const all = meanings.split(', '), here = all.filter(m => isThere(index, said, normalize(m)));
  return [...here, ...all.filter(m => !here.includes(m))].join(', ');
}

/* Is this one word, and is it "be" or another of the pack's words that are not underlined? "Friend's" is "friend". */
const isQuiet = (index, h, tokens) => h.n === 1 && !h.whole && index.chat.quietForms.has(tokens[h.at].full[0]);

/* Every word of a tutor sentence that can be tapped, in order, found in code. native: its translation, or
   nothing while it is not there yet. Each is { text, start, end } with one of:
     entry, meaning   its dictionary entry and what it means here. others: the other meanings it may have here, when
                      the code is not sure. whole: the phrase it belongs to, "turn … on"
     meaning          alone: a small grammar word that is no entry
     helper           it only helps another word
     none             Hebrew does not say it
     unknown          it is not in the dictionary, so the AI translates it
   quiet: a grammar word, which is not underlined. */
export function wordsToTap(index, text, native) {
  if (!index) return [];
  const { chat } = index, { tokens, words } = scan(index, String(text)), said = nativeWords(native);
  return words.filter(h => !h.skip && (h.text.length > 1 || h.found || h.small || h.none)).map(h => {
    const word = { text: h.text, start: h.start, end: h.end };
    if (h.helper || h.none) return { ...word, [h.helper ? 'helper' : 'none']: true, quiet: true };
    if (h.small) return { ...word, meaning: inOrder(index, h.small, said), quiet: true };
    if (!h.found) return { ...word, unknown: true };
    const [best, ...rest] = ranked(index, h, tokens, said), { entry } = best, plain = e => stripLabel(meaningOf(index, e));
    let meaning = inForm(index, entry, h, plain(entry));
    if (chat.also[entry.text]) meaning = inOrder(index, meaning + ', ' + chat.also[entry.text], said);
    const others = [...new Set(rest.filter(x => x.sure >= best.sure).map(x => plain(x.entry)))].filter(m => !meaning.includes(m));
    const quiet = chat.quiet.has(entry.pos) || isQuiet(index, h, tokens) || chat.quietForms.has(entry.text);
    return { ...word, entry, meaning, ...(h.whole ? { whole: h.whole } : {}), ...(others.length ? { others } : {}), ...(quiet ? { quiet } : {}) };
  });
}

/* ---------- The translation of a whole sentence ----------
   The AI writes it (translate.js), because the words change with the sentence: גדול, גדולה, גדולים. But it gets the
   dictionary's words for it, and the code checks that it used them. */

/* The words that must be in a translation. A grammar word is said in many ways, or not at all. */
const mustBe = (index, h, tokens) => h.found && h.found.length && !h.not && !h.found[0].person && /^(noun|verb|adjective|number)$/.test(h.found[0].pos) &&
  !isQuiet(index, h, tokens) && !(h.n === 1 && index.chat.loose.has(tokens[h.at].form));
/* The dictionary's words for a sentence: [ { word: 'sounds', native: ['להישמע'] } ], with the Hebrew of every entry it
   may be. native is empty for a word that is not in the dictionary. */
export function dictionaryWords(index, text) {
  if (!index) return [];
  const { tokens, words } = scan(index, String(text)), out = new Map();
  for (const h of words) {
    const word = h.whole || h.text;
    if (!h.found && !h.skip && !h.small && !h.helper && !h.none && h.text.length > 1) out.set(word, []);
    else if (mustBe(index, h, tokens))
      out.set(word, [...new Set(ranked(index, h, tokens, []).map(x => inForm(index, x.entry, h, partner(index, x.entry.group).plain.join(', '))).map(m => m.replace(/[\u0591-\u05c7]/g, '')))]);
  }
  return [...out].map(([word, native]) => ({ word, native }));
}
/* Is the dictionary's word for this entry in a translation? Any form of it is fine (חברה for "friend", חבר, and אחותי for
   "my sister", אחות), but another word is not, even a right one: נעים for "nice" is not what a tap on the word shows. */
function isUsed(index, e, said) {
  const own = [...partner(index, e.group).own], there = forms => forms.some(f => isThere(index, said, f));
  return inTranslation(index, e, said) > 1 || there([...index.more.get(e.id).also].filter(a => own.some(o => a.includes(o)))) ||
    (e.pos === 'noun' && there(own.flatMap(o => index.chat.owner.map(end => o.replace(/ה$/, 'ת') + end))));
}
/* The dictionary's words that a translation left out, as dictionaryWords gives them. */
export function leftOut(index, text, native) {
  if (!index) return [];
  const said = nativeWords(native), { tokens, words } = scan(index, String(text));
  const missing = new Set(words.filter(h => mustBe(index, h, tokens) && !h.found.some(e => isUsed(index, e, said))).map(h => h.whole || h.text));
  return dictionaryWords(index, text).filter(x => x.native.length && missing.has(x.word));
}

/* ---------- Saving words ---------- */

/* DEFAULT: small grammar words are not saved from "How do I say it?" answers; "I would like a
   coffee" saves "coffee" and the verb, not "I" or "a". "The most expensive" saves "expensive". */
const SMALL = ['pronoun', 'determiner', 'preposition', 'conjunction'];

/* The dictionary words inside a "How do I say it?" answer (spec 5.9), to save as "can't say yet". native is what
   the learner said. A word that may be one of several entries is saved only when the code is sure. */
export const wordsInPhrase = (index, text, native) =>
  [...new Set(wordsToTap(index, text, native).filter(w => w.entry && !w.others && !SMALL.includes(w.entry.pos) && !index.chat.quietForms.has(stripLabel(w.entry.text))).map(w => w.entry))];

/* Is there a reason to think the learner did not know this word? The AI lists words too easily, so
   its word is saved only when the learner asked about it, or said another word in its place ("I need
   to lend money from him" for "borrow"). "I goed home" and "she always forgetting" are grammar
   mistakes, and grammar is a weak spot, not a word to practice (spec 8).
   word is the word as the AI wrote it; asked: texts with the words the learner asked about; fixed:
   their corrected sentences, [ { said, better } ] (both from tutor.js, askedAndFixed). */
export function notKnown(index, entry, word, { asked, fixed }) {
  const w = ' ' + normalize(word || '') + ' ', others = [].concat(entry.otherForm);
  const has = text => (!entry.person && w.trim() && (' ' + normalize(text) + ' ').includes(w)) ||
    findInText(index, text).some(h => h.found.some(c => c.id === entry.id || others.includes(c.group)));
  return !SMALL.includes(entry.pos) && (asked.some(has) || fixed.some(f => has(f.better) && !has(f.said)));
}
