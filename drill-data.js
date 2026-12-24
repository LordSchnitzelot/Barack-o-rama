/* Connects drills.js to the stored files and to My words.
   - The dictionary files (docs/drills-data-format.md) become the data shape drills.js uses.
   - Progress lives in the My words records (words.js), one per target-language entry, so a word
     flagged in Chat comes up in Drills as a weak word, and Drills scores show in My words.
   Plain code with no screen, tested by drill-data.test.mjs. */
import { wordKey, entryAt } from './drills.js';

/* files = { target, native, sentences } as stored; target and native are the dictionary files.
   hearing: the pack's table of how speech recognition writes things (answers.js). */
export function toDrillsData(files, hearing = {}) {
  const T = files.target.language, N = files.native.language;
  const dicts = { [T]: {}, [N]: {} }, where = {};
  for (const [lang, file] of [[T, files.target], [N, files.native]]) {
    for (const g of file.groups) {
      dicts[lang][g.id] = g.words.map((w, i) => {
        where[w.id] = { group: String(g.id), word: i };
        return { id: w.id, text: w.text, rank: w.rank, forms: w.accepted, seenAs: w.seenAs, alsoRight: w.alsoRight, otherKind: w.otherKind, sayAs: w.sayAs, pos: g.pos, verbForm: g.verbForm, otherForm: g.otherForm, person: g.person };
      });
    }
  }
  const sentences = ((files.sentences && files.sentences.sentences) || []).map(s => ({
    id: s.id, lang: s.language, text: s.text, difficulty: s.difficulty, tenses: s.tenses, answers: s.answers,
    tags: s.tags.filter(t => where[t.word]).map(t => Object.assign({ text: t.text, id: t.word }, where[t.word])),
  }));
  return { target: T, native: N, dicts, sentences, where, hearing };
}

export { entryAt };

/* Records saved before Drills counted in drills stored "due" as a time; those are due now. */
const countBased = rec => rec.due > 1e9 ? Object.assign({}, rec, { due: 0 }) : rec;

/* My words records -> drills.js profile ({ progress: { 'group:word': { understand, say } }, count, asked }).
   count: drills answered so far; asked: the sentences asked so far (both stored separately). */
export function progressFromWords(data, records, count = 0, asked = {}) {
  const progress = {};
  for (const r of records) {
    const at = r.entry && data.where[r.entry];
    if (!at || !data.dicts[data.target][at.group]) continue;
    const p = {};
    if (r.understand) p.understand = countBased(r.understand);
    if (r.say) p.say = countBased(r.say);
    progress[wordKey(at)] = p;
  }
  return { progress, count, asked };
}

/* After a drill: the My words records to save for the words whose progress changed.
   existing: Map id -> record. meaningOf(entry) gives the native-language meaning for a new record. */
export function wordsFromProgress(data, profile, existing, keys, meaningOf, now) {
  const out = [];
  for (const k of keys) {
    const p = profile.progress[k];
    if (!p) continue;
    const [group, word] = k.split(':');
    const e = entryAt(data, { group, word: +word });
    if (!e) continue;
    const old = existing.get(e.id);
    const r = old ? Object.assign({}, old) : {
      id: e.id, lang: data.target, text: e.text, meaning: meaningOf(e), example: '', entry: e.id,
      sources: [], understand: null, say: null, created: now,
    };
    r.understand = p.understand || r.understand || null;
    r.say = p.say || r.say || null;
    r.modified = now;
    out.push(r);
  }
  return out;
}

/* Which words My words lists: the ones flagged somewhere, and weak spots (spec 6: "the list of
   flagged words and weak spots, with their scores"). Words only ever drilled and known are kept
   for Drills but not listed. */
export const isListed = r => (r.sources && r.sources.length > 0) || !!(r.understand && r.understand.weak) || !!(r.say && r.say.weak);
