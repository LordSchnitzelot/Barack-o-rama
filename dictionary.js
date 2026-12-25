/* The words of the chat and their dictionary entries, found in code, with no AI (spec 3.2, Linking chat words
   to the dictionary). Reads the dictionary files as they are stored (docs/drills-data-format.md), and what the
   pack adds for a chat sentence (packs/.../chat.js). Plain code with no screen, tested by dictionary.test.mjs.

   wordsToTap is the main function: every word of a tutor sentence that can be tapped, with its translation from
   the dictionary. When a word has several entries, the AI picks the one that is meant (meanings.js). Only
   dictionary entries are saved to My words, and the AI translates only a word that is not in the dictionary. */
import { normalize, stripLabel, thirdForms, ear, sentenceReadings } from './answers.js';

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
  const owner = ['', ...list((pack.chat || {}).owner)];
  /* The other way round, for "How do I say it?": every spelling of a native entry, with its English entry (the most common
     word of that meaning, the first one in common). itself: this is the entry as people write it, and not a form of it, as טובה is of טוב. */
  const byNative = new Map(), common = new Map(target.groups.map(g => [g.id, g.words.map(w => w.id).sort((a, b) => more.get(a).rank - more.get(b).rank)]));
  for (const g of native.groups) {
    const [id] = common.get(g.id) || [];
    for (const w of id ? g.words : [])
      for (const f of new Set([stripLabel(w.text), ...(w.accepted || [])].map(normalize))) {
        const same = byNative.get(f) || byNative.set(f, new Map()).get(f);
        same.set(id, same.get(id) || f === plainSpelling(w));
      }
    const own = new Set(g.words.flatMap(w => [stripLabel(w.text), ...(w.accepted || [])]).map(normalize));
    partners.set(g.id, {
      text: g.words.map(w => w.text).join(', '), plain: g.words.map(plainSpelling), own, forms: new Set(g.words.flatMap(w => w.seenAs || []).map(normalize)),
      /* A noun of somebody or something: "my opinion" is דעתי, and "the bank of the river" is גדת הנהר. */
      owned: new Set(g.pos === 'noun' ? [...own].flatMap(w => owner.map(end => w.replace(/ה$/, 'ת') + end)).filter(w => !own.has(w)) : []),
    });
  }
  const verbs = target.groups.flatMap(g => g.words.map(w => ({ verbForm: g.verbForm, forms: w.accepted, seenAs: w.seenAs })));
  const helper = { third: thirdForms(verbs, hearing), owns: hearing.owns };
  for (const k of ['between', 'asks', 'articles', 'subjects']) helper[k] = set(hearing[k]);
  const C = pack.chat || {};
  const chat = {
    small: {}, also: {}, forms: {}, ...C, ...sets({ none: '', quiet: '', quietForms: '', names: '', nameWords: '', nameThen: '', language: '', vague: '', notThis: '', someone: '', things: '', between: '', trips: '', closes: '', then: '', goesOn: '', of: '', ...pick(C, 'none quiet quietForms names nameWords nameThen language vague notThis someone things between trips closes then goesOn of') }),
    do: sets({ forms: '', ...C.do }), inside: sets({ objects: '', starts: '', words: 0, ...C.inside }), notPhrase: sets(C.notPhrase), before: sets(C.before),
    after: sets(C.after), alone: phrases(C.alone), noObject: phrases(C.noObject), itself: phrases(C.itself), travel: phrases(C.travel), particles: new Set((pack.target && pack.target.particles) || []),
    write: hearing.write || {}, endings: Object.entries(hearing.endings || {}), infinitive: hearing.infinitive, fillers: set(hearing.fillers),
    attached: list(pack.native && (tables[pack.native.code] || {}).attached), verbAttached: list(C.verbAttached),
  };
  /* The brackets often name what a meaning goes with: "to wear (glasses)", "trunk (of a car)". Its nouns, for ranked. */
  const isNoun = w => (byForm.get(w) || []).some(e => e.pos === 'noun');
  for (const [id, m] of more) {
    const label = normalize((byId.get(id).text.match(/\(([^)]*)\)/) || [])[1] || '').split(' ');
    m.goesWith = label.some(w => chat.notThis.has(w)) ? [] : label.filter(w => isNoun(w) && !chat.vague.has(w));
    m.toSomeone = label.length === 2 && chat.someone.has(label[1]);
  }
  /* How speech recognition may write what was said in the native language: "3" is שלוש or שלושה. */
  const hears = pack.native && tables[pack.native.code] && ear({ hearing: tables }, pack.native.code);
  const heard = text => hears ? sentenceReadings(hears, text).map(words => words.join(' ')) : [normalize(text)];
  return { byForm, byId, partners, more, longest, withPerson, helper, chat, byNative, common, heard };
}
/* The same noun, also when one of them is plural: "a hat" and "hats". */
const sameNoun = (a, b) => [a, a + 's', a + 'es'].includes(b) || [b + 's', b + 'es'].includes(a);
const phrases = s => new Set((s || '').split(', ').map(normalize)), pick = (o, keys) => Object.fromEntries(list(keys).filter(k => k in o).map(k => [k, o[k]]));

/* A word as people write it, without the small signs: לְהִשָּׁמַע is להישמע. The dictionary has it first. */
const plainSpelling = w => (w.accepted || [])[0] || normalize(stripLabel(w.text));

/* What to send to the voice for a word on its own (spec 3.3, "say as"): the voice misreads some
   words when they stand alone, and those entries have a respelling. text is the word as shown, which
   may be the entry itself ("to read (a book)"), or the same word in a sentence ("read"). */
export function spokenWord(text, entry) {
  if (!entry || !entry.sayAs) return text;
  if (text === entry.text) return entry.sayAs;
  const bare = s => stripLabel(s).replace(/^to /i, '');
  return normalize(bare(text)) === normalize(bare(entry.text)) ? bare(entry.sayAs) : text;
}

const NONE = { text: '', plain: [], own: new Set(), forms: new Set(), owned: new Set() }, partner = (index, group) => index.partners.get(group) || NONE;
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

const WORD = /[\p{L}\p{M}'’]+/gu, STOP = /[.,;:?!]/, CAPITAL = /^\p{Lu}/u;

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
  if (alone.has(form) && !lastOf(part).stops) return [];
  if (chat.noObject.has(form) && !lastOf(part).stops && (chat.goesOn.has(tokens[i + n].form) || chat.trips.has(tokens[i + n].form))) return []; // "go on a trip"
  /* "To be late" is a verb in Hebrew, but only somebody can do it: "it is late" is the adjective. */
  return isBe(index, part) && !(aboutSomebody(index, tokens, i + 1) || (part[0].form === 'be' && part[0].first)) ? [...found, ...(index.byForm.get(part[1].form) || []).filter(e => e.pos === 'adjective')] : found;
}
/* A form of "be" with one word after it: "is late", "was wrong". */
const isBe = ({ chat }, part) => part.length === 2 && (chat.quietForms.has(part[0].form) || part[0].form === 'be') && !chat.particles.has(part[1].form);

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

/* Is this dictionary word somebody's name here: "my friend Mark", "Bill's car", "Miss Cohen"? At the start of a sentence
   every word has a capital letter, so there it is a name before another name, and when it is no thing without "a" or
   "the": "Mark is here", but "Hope is important". */
function isName({ chat: { names, nameWords, nameThen } }, tokens, i) {
  const t = tokens[i], next = tokens[i + 1], word = t.full[0];
  if (!CAPITAL.test(t.raw) || !(names.has(word) || nameWords.has(word))) return false;
  return !t.first || /['’]s$/.test(t.raw) || (!t.stops && !!next && ((next.form !== 'i' && CAPITAL.test(next.raw)) || (names.has(word) && nameThen.has(next.form))));
}

/* One word that is no part of a phrase, or a pair of small words. */
function oneWord(index, tokens, i, text) {
  const { byForm, chat } = index, t = tokens[i], small = smallWords(index, tokens, i), name = CAPITAL.test(t.raw) && (!t.first || /['’]s$/.test(t.raw));
  if (small && small.n > 1) return small;
  if ((chat.foreign && chat.foreign.test(t.raw)) || chat.fillers.has(t.form) || isName(index, tokens, i)) return { skip: true };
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

/* A capital letter inside a sentence, on a word that is not always written with one ("French"): a part of a name. */
const isCapital = (h, tokens) => h.n === 1 && !tokens[h.at].first && CAPITAL.test(h.text) && !(h.found || []).some(e => CAPITAL.test(e.text));

/* Reads a sentence from left to right and says what each word is, longest phrases first:
     { text, start, end, at, n }   as written, where it is, and its place among the words
   with one of:
     found    the dictionary entries spelled this way. not: with a "not" ("couldn't"); will: "I'll"; whole: the
              phrase it belongs to, "turn … on"; from: at its last word, where the phrase starts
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
    if (open && open.last === i) { hit = { found: open.found, whole: open.whole, from: open.from }; open = null; }
    for (let n = Math.min(index.longest, until - i); n > 1 && !hit; n--) {
      const found = phraseOf(index, tokens, i, n);
      if (found.length) hit = { n, found };
    }
    if (!hit && !open) {
      const split = splitPhrase(index, tokens, i);
      if (split && split.object) hit = split;
      else if (split) { // "turn" and "on" are the phrase, and "the light" between them has its own words
        const last = i + split.n - 1, whole = `${tokens[i].raw} … ${tokens[last].raw}`;
        open = { last, whole, found: split.found, from: start }; hit = { found: split.found, whole };
      }
    }
    hit = { n: 1, ...(hit || oneWord(index, tokens, i, text)) };
    const end = tokens[i + hit.n - 1].end;
    if (hit.found && hit.found[0] && hit.found[0].person && haveHelps(index, text.slice(0, start), text.slice(end))) { delete hit.found; hit.helper = true; }
    out.push({ ...hit, text: text.slice(start, end), start, end, at: i });
    i += hit.n;
  }
  /* A word with a capital letter next to a name is a part of it: "New York". */
  const capital = h => isCapital(h, tokens), besideName = i => [out[i - 1], out[i + 1]].some(x => x && x.skip && capital(x) && Math.abs(x.at - out[i].at) === 1);
  out.forEach((h, i) => { if (h.found && capital(h) && besideName(i)) { delete h.found; h.skip = true; } });
  return { tokens, words: out };
}

/* The dictionary words and phrases of a sentence: [ { text: 'gave up', start, end, found } ]. */
export const findInText = (index, text) => index ? scan(index, String(text)).words.filter(h => h.found && h.found.length) : [];

/* ---------- Which entry is meant ----------
   Several entries may be spelled the same: "right" is צוֹדֵק, נָכוֹן, יָמִינָה and זְכוּת. In a sentence of the tutor the AI
   picks one (meanings.js), and the code never looks for it in the Hebrew sentence: with two meanings in one sentence it
   could not tell them apart. The code only puts them in order, the likely one first, by the words around it ("a sound",
   "it sounds") and by how common each meaning is. The learner sees that when the AI does not answer.
   dictionary.test.mjs measures it on all the stored sentences, where every word is linked to its right entry.
   Only a word that stands alone is found by its Hebrew: inTranslation, for findEntry and linkedWords. */

const nativeWords = text => normalize(text || '').split(' ').filter(Boolean);
/* Is this word or phrase in the Hebrew? 1 when it is, a little less after attached letters (הספר for ספר), and 0
   when it is not. Few letters stand before a verb: מגדלים is "we grow tomatoes", not מ and גדלים. */
function isThere({ chat }, said, form, verb) {
  const attached = verb ? chat.verbAttached : chat.attached;
  const words = form.split(' '), last = words.length - 1;
  const same = (w = '', x, i) => w === x ? 1 : (i || x.length > 1) && attached.some(a => w === a + x) || (i && i === last && x.length === 1 && w.startsWith(x)) ? .9 : 0; // "ברגע ש" in "ברגע שאתה"
  return Math.max(0, ...said.map((_, at) => Math.min(...words.map((x, i) => same(said[at + i], x, i)))));
}
/* How surely an entry is in the translation: 3 for its own Hebrew, a little more when that is written as in the
   dictionary (צרפתית is "French", the language, and also the feminine of צרפתי), a little less for its other forms
   (תקווה is "hope", and also "she will hope"), 2 for the verb in another time, 1 for another right translation, and 0 when
   it is not there. */
function inTranslation(index, e, said) {
  const has = forms => Math.max(0, ...[...forms].map(f => isThere(index, said, f, e.pos === 'verb'))), { plain, own, forms, owned } = partner(index, e.group), found = has(own);
  if (found) return 2 + found + (has(plain) ? .2 : 0);
  if (has(forms) || has(owned)) return Math.max(has(forms) + 1.4, has(owned) + 1.2);
  return [].concat(e.otherForm ?? []).map(g => partner(index, g)).some(p => has(p.own) || has(p.forms)) ? 2 : has(index.more.get(e.id).also) ? 1 : 0;
}

/* What is said about somebody ("you are wrong", "is he right?") or about something ("that is wrong")? true, false, or
   nothing when the words before it do not tell. */
function aboutSomebody({ chat }, tokens, i) {
  let from = i;
  while (from > 0 && !tokens[from].first) from--;
  const said = tokens.slice(from, i).flatMap(t => t.full).filter(w => !chat.between.has(w)), is = w => chat.quietForms.has(w), who = is(lastOf(said)) ? said[said.length - 2] : is(said[said.length - 2]) && lastOf(said);
  return chat.do.subjects.has(who) || (chat.things.has(who) ? false : undefined);
}

/* Does this entry fit between the words around it? 1 when it does, less than 0 when it does not, and 0 for "cannot tell". */
function fitsHere(index, e, tokens, i, n) {
  const { before: B, after: A, of } = index.chat, { own, verbForm } = index.more.get(e.id), t = tokens[i], next = tokens[i + n], word = wordBefore(tokens, i);
  const is = (form, pos) => (index.byForm.get(form) || []).some(x => x.pos === pos), nextIs = pos => !!next && !t.stops && is(next.form, pos);
  const described = !t.first && !!B.noun && is(tokens[i - 1].form, 'adjective') && B.noun.has(wordBefore(tokens, i - 1)); // "a strange sound"
  const after = kind => !!B[kind] && (B[kind].has(word) || (kind === 'noun' && described));
  /* "The bank opens at nine" is נפתח, and "I open the door" is פותח: only a thing opens by itself. */
  if (e.pos === 'verb' && index.chat.itself.has((e.text.match(/\(([^,)]*)/) || [])[1]) && !after('noun')) {
    const { objects, starts } = index.chat.inside;
    return index.chat.do.subjects.has(word) || (!!next && !t.stops && (objects.has(next.form) || starts.has(next.form) || nextIs('noun'))) ? -1 : 1.5;
  }
  /* "We go to Eilat" is נוסעים, and "I go to the store" is הולך: a place with a name is further away. */
  if (e.pos === 'verb' && index.chat.travel.has((e.text.match(/\(([^,)]*)/) || [])[1]) && !after('noun')) {
    const place = tokens[i + n + 1];
    return !!place && next.form === 'to' && !t.stops && !next.stops && CAPITAL.test(place.raw) && !/['’]s$/.test(place.raw) ? 1.5 : 0; // "I went to Danny's house"
  }
  const verbHere = after('base') || after('verb'), other = !own.has(t.form), be = !!next && index.chat.quietForms.has(next.form);
  /* "Turkey" and "in May" have a capital letter inside a sentence, and "turkey" and "may" never do. */
  if (n === 1 && t.form !== 'i' && (!t.first || !CAPITAL.test(t.raw)) && CAPITAL.test(t.raw) !== CAPITAL.test(e.text)) return -2;
  if (e.pos === 'verb' && isBe(index, tokens.slice(i, i + n))) return aboutSomebody(index, tokens, i + 1) === false ? -1 : 0; // see phraseOf
  if (after('third') && other && /s$/.test(t.form)) return e.pos === 'verb' ? 1 : -1; // "that sounds", but "that sound"
  switch (e.pos) {
    case 'verb':
      if (after('noun')) return -1;
      if (t.first && be && !other) return -1; // "Hope is important"
      if (verbForm === 'infinitive') return verbHere || t.first || (other && /(s|ing)$/.test(t.form)) ? 1 : 0;
      return (after('base') && !index.helper.subjects.has(word)) || t.first || tokens[i - 1].stops ? -1 : .5; // "Okay, put it here"
    case 'noun': return verbHere ? -1 : after('noun') && !nextIs('noun') ? 1 : 0;
    case 'pronoun': return of.has(stripLabel(e.text)) && /\(possessive\)/.test(e.text) === (nextIs('noun') || nextIs('adjective')) ? 1 : 0; // "her heart"
    case 'adjective':
      if (index.chat.language.has(t.form)) return -1; // "an English lesson" is a lesson in English
      if (index.chat.person && e.text.endsWith(index.chat.person + ')')) return { true: 1.5, false: -1 }[aboutSomebody(index, tokens, i)] || 0; // "you are right"
      if ((after('adjective') && !(next && !t.stops && index.chat.goesOn.has(next.form))) || (after('noun') && nextIs('noun'))) return 1; // but not "it is on the table"
      return CAPITAL.test(e.text) && !nextIs('noun') ? -1 : 0; // "I speak French"
    case 'interjection': return t.first && lastOf(tokens.slice(i, i + n)).stops ? 1 : 0; // "Well, let's go"
    case 'preposition': return after('like') ? 1 : 0;
    case 'adverb': return after('noun') && !nextIs('adjective') ? -1 : t.first && t.stops ? .5 : 0; // but "the most expensive"; "First, wash your hands"
    case 'determiner': return after('notAmount') ? -2 : t.first || nextIs('noun') || (!!next && !!A.determiner && A.determiner.has(next.form)) ? 1 : 0; // "most people", but "the most"
    default: return 0;
  }
}
/* Is what the brackets of an entry name in the sentence? "I wear glasses" is "to wear (glasses)", and "it worries me" is "to
   worry (trouble someone)". But "certain foods make me sick" is not "to make (food)": there the verb has another object. */
function goesWith(index, e, tokens, { at, n }) {
  const { inside, someone, of } = index.chat, next = tokens[at + n], more = index.more.get(e.id), is = (t, pos) => !!t && (index.byForm.get(t.form) || []).some(x => x.pos === pos);
  if (more.toSomeone && [at + 1, at + n].some(k => tokens[k] && someone.has(tokens[k].form) && !(of.has(tokens[k].form) && !tokens[k].stops && (is(tokens[k + 1], 'noun') || is(tokens[k + 1], 'adjective'))))) return true;
  const from = e.pos === 'verb' && next && inside.objects.has(next.form) ? at : 0;
  return more.goesWith.some(w => tokens.some((t, k) => (k < at || k >= at + n) && k >= from && sameNoun(w, t.form)));
}
/* The entries of a word, the one that is meant first: [ { entry, fits } ], with fits as fitsHere gives it. */
const ranked = (index, hit, tokens) => hit.found.map(entry => {
  const fits = fitsHere(index, entry, tokens, hit.at, hit.n);
  const own = index.more.get(entry.id).own.has(formOf(tokens.slice(hit.at, hit.at + hit.n))) ? .4 : 0; // "glasses" are משקפיים before they are several כוסות
  const beside = goesWith(index, entry, tokens, hit) ? 1 : 0;
  return { entry, fits, score: (fits + own + beside) * 2 - Math.log(index.more.get(entry.id).rank) * .35 };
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
/* Is this one word, and is it "be" or another of the pack's words that are not underlined? "Friend's" is "friend". */
const isQuiet = (index, h, tokens) => h.n === 1 && !h.whole && index.chat.quietForms.has(tokens[h.at].full[0]);

/* Every word of a tutor sentence that can be tapped, in order, found in code. Each is { text, start, end } with one of:
     entry, meaning   its dictionary entry and what it means here. whole: the phrase it belongs to, "turn … on". When
                      it may be one of several entries, and nobody picked:
                        choices   these entries, the likely one first: [ { id, text: 'bat (animal)', native: 'עטלף' } ]
                        others    the other meanings that it may well have here
     meaning          alone: a small grammar word that is no entry
     helper           it only helps another word
     none             Hebrew does not say it
     unknown          it is not in the dictionary. meaning: what the AI said that it means, or ''
   quiet: a grammar word, which is not underlined.
   picks: what the AI said (meanings.js), by the place where a word starts: { 12: the id of its entry, or the
   translation of a word that is not in the dictionary }. */
export function wordsToTap(index, text, { picks = {} } = {}) {
  if (!index) return [];
  const { chat } = index, { tokens, words } = scan(index, String(text));
  return words.filter(h => !h.skip && (h.text.length > 1 || h.found || h.small || h.none)).map(h => {
    const word = { text: h.text, start: h.start, end: h.end }, pick = picks[h.from ?? h.start];
    if (h.helper || h.none) return { ...word, [h.helper ? 'helper' : 'none']: true, quiet: true };
    if (h.small) return { ...word, meaning: h.small, quiet: true };
    if (!h.found) return { ...word, unknown: true, meaning: pick || '' };
    const all = ranked(index, h, tokens), picked = all.find(x => x.entry.id === pick), best = picked || all[0], { entry } = best;
    const says = e => inForm(index, e, h, stripLabel(meaningOf(index, e))), quiet = chat.quiet.has(entry.pos) || isQuiet(index, h, tokens) || chat.quietForms.has(entry.text);
    const also = chat.also[entry.text] || '', meaning = also.includes('X') ? also.replace('X', says(entry)) : says(entry) + (also && ', ' + also), shown = new Set(meaning.split(', '));
    const rest = picked ? [] : all.filter(x => says(x.entry).split(', ').some(m => !shown.has(m)));
    /* The other meanings that are possible. But "can" is hardly ever פחית: only where a noun fits. */
    const grammar = e => chat.quiet.has(e.pos) || e.pos === 'modal', may = x => x.fits >= (grammar(entry) && !grammar(x.entry) ? 1 : 0);
    const others = [...new Set(rest.filter(may).map(x => says(x.entry)))];
    return { ...word, entry, meaning, ...(h.whole ? { whole: h.whole } : {}), ...(rest.length && h.from === undefined ? { choices: all.map(x => choice(index, x.entry, h)) } : {}), ...(others.length ? { others } : {}), ...(quiet ? { quiet } : {}) };
  });
}
/* An entry as the AI gets it: with its brackets, and its Hebrew as people write it, without nikkud. */
const choice = (index, e, h) => ({ id: e.id, text: e.text, native: inForm(index, e, h, partner(index, e.group).plain.join(', ')).replace(/[\u0591-\u05c7]/g, '') });

/* ---------- "How do I say it?" (spec 5.9) and saving words ---------- */

/* The dictionary entries that the learner said in Hebrew, the most common first, or none. It is one word, or an entry of
   more words (כאב ראש is "headache"). The microphone writes no nikkud, so ספר is "book", "told", "counted" and
   "hairdresser", and only the learner knows which one is meant.
   A form of another word is one of them only when that word is more common than the ones that are written like this:
   טובה is "favor" and also "good", but רכבת is "train" and not "rode". A past that is written like the present, such as
   בא, is also the verb itself: "came" and "to come". */
export function nativeEntries(index, said) {
  if (!index) return [];
  const { byNative, byId, more, common, chat } = index, all = new Map(), rank = id => more.get(id).rank;
  for (const f of index.heard(said)) for (const [id, itself] of byNative.get(f) || []) all.set(id, all.get(id) || itself);
  const best = Math.min(...[...all].filter(([, itself]) => itself).map(([id]) => rank(id))), ids = [...all].filter(([id, itself]) => itself || rank(id) < best).map(([id]) => id);
  const entries = ids.map(id => byId.get(id)), verbs = entries.filter(e => chat.past && meaningOf(index, e).includes('(' + chat.past)).flatMap(e => [].concat(e.otherForm ?? []));
  return unique(entries.concat(verbs.map(g => byId.get((common.get(g) || [])[0])).filter(Boolean))).sort((a, b) => rank(a.id) - rank(b.id));
}
/* The other words for the same meaning, the most common first: "boy" is also "kid (noun)" and "child". */
export const synonyms = (index, entry) => index.common.get(entry.group).filter(id => id !== entry.id).map(id => index.byId.get(id));

/* Did the learner say one word, and not a sentence? */
export const isOneWord = (index, said) => !!index && index.heard(said).some(f => f && !f.includes(' '));

/* DEFAULT: small grammar words are not saved from the English of the AI; "I would like a coffee" saves "coffee" and the
   verb, not "I" or "a". "The most expensive" saves "expensive". */
const SMALL = ['pronoun', 'determiner', 'preposition', 'conjunction'];
const isSmall = (index, e) => SMALL.includes(e.pos) || index.chat.quietForms.has(stripLabel(e.text));

/* The words of a sentence to save, all but the small ones. words: the list of wordsToTap with the picks of the AI. When it
   did not answer, a word that may be one of several entries is left out. */
export const wordsToSave = (index, words) => [...new Set(words.filter(w => w.entry && !w.others && !isSmall(index, w.entry)).map(w => w.entry))];

/* The words to save when the learner said one word that is no entry, and the AI translated it: those that the dictionary
   links with it. הולכים is "going", and לָלֶכֶת is "to go"; אוטו is another word for "car". None: the word is not in the
   dictionary, also when its English is ("saw" for משור is not רָאָה). */
export function linkedWords(index, text, said) {
  const word = nativeWords(said), rank = e => index.more.get(e.id).rank;
  const best = found => found.map(e => ({ e, sure: inTranslation(index, e, word) })).filter(x => x.sure && !isSmall(index, x.e)).sort((a, b) => b.sure - a.sure || rank(a.e) - rank(b.e))[0];
  return unique(findInText(index, text).map(h => best(h.found)).filter(Boolean).map(x => x.e));
}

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
