/* Drills logic (spec sections 3.3, 6 and 8), as plain code with no AI and no screen.
   It chooses the drills and keeps the scores; answers.js checks the answers, and drill-screen.js
   is the screen. Tested by drills.test.mjs.

   Where the spec leaves a question open, the simple choice made here is marked
   "DEFAULT (open question)" so it is easy to find and change.

   Data shapes (illustrative; real dictionaries follow spec 3.3). Group IDs are only labels:
   any text or number works, as long as paired English and Hebrew groups share one.
     data = {
       target: 'en', native: 'he',
       dicts: {                       // one dictionary per language, groups by shared ID
         en: { '2': [ { text: 'big', rank: 30, forms: [] }, { text: 'large', rank: 300 } ] },
         he: { '2': [ { text: 'גָּדוֹל', rank: 25, forms: ['גְּדוֹלָה', 'גְּדוֹלִים', 'גְּדוֹלוֹת'] } ] },
       },
       sentences: [ { id: 's1', lang: 'en', text: 'The dog is big.', difficulty: 1,
                      tags: [ { group: '1', word: 0 }, { group: '2', word: 0 } ] } ],
     }
   A word is referred to as { group, word }: the group ID and the word's index inside it.
   Progress is stored per target-language word, per direction:
     profile = { progress: { '2:0': { understand: Record, say: Record } } }
   "understand" is hearing the target language and answering in the native one;
   "say" is hearing the native language and answering in the target one. */

/* The text to send to the voice: the "say as" respelling if the entry has one (spec 3.3). */
export const spokenText = entry => entry.sayAs || entry.text;

/* ---------- Spaced repetition (spec 8): per word and per direction ---------- */

/* How many drills to wait before the next review, by level. Time is counted in drills
   answered, not in days (the owner's choice): profile.count is the number of drills answered
   so far, and a word is due when profile.count reaches its "due".
   DEFAULT: the steps. A wrong answer goes back to level 0 (due again at once, so it comes
   back soon). The last step repeats forever, so a word that is always right still gets a
   rare check and is never retired (spec 6.5). */
export const INTERVALS = [0, 3, 10, 30, 100, 300, 1000];
/* DEFAULT: a weak word stops being weak after this many right answers in a row. */
export const WEAK_EXIT_STREAK = 2;

/* DEFAULT (not in the spec; the owner asked that Drills not start from zero): where Drills start,
   by the learner's level in Settings. Words more common than this frequency rank are assumed
   known: they are not taught as new words, and only come up now and then as a quick check. A
   miss makes the word weak, like any other. */
export const PLACEMENT = { beginner: 100, intermediate: 400, advanced: 1000 };
/* DEFAULT: a word the learner already knows (an assumed word answered right, or "I already know
   this word") goes straight to this level of the review ladder, so it next comes back after
   INTERVALS[KNOWN_LEVEL] drills instead of 3 and then 10. */
export const KNOWN_LEVEL = 4;

export const wordKey = ref => ref.group + ':' + ref.word;

/* now is the time (for "modified", so sync can be added later); due is a drill count. */
export function newRecord(now) {
  return { level: 0, due: 0, streak: 0, right: 0, wrong: 0, weak: false, flags: [], modified: now };
}

export function getRecord(profile, ref, dir) {
  return (profile.progress[wordKey(ref)] || {})[dir] || null;
}

function ensureRecord(profile, ref, dir, now) {
  const p = (profile.progress[wordKey(ref)] ||= {});
  return (p[dir] ||= newRecord(now));
}

/* Updates one word in one direction after an answer. count: drills answered so far. */
export function review(record, correct, now, count = 0) {
  if (correct) {
    record.level = Math.min(record.level + 1, INTERVALS.length - 1);
    record.streak++;
    record.right++;
    if (record.streak >= WEAK_EXIT_STREAK) record.weak = false;
  } else {
    record.level = 0;
    record.streak = 0;
    record.wrong++;
    record.weak = true; // "add the gap to the profile" (spec 6.7)
  }
  record.due = count + INTERVALS[record.level];
  record.modified = now;
  return record;
}

/* Flags a word from Chat or Guide (spec 6.4, 8). source: 'tapped' or 'model-detected'
   point at understanding; 'how-do-I-say-it' at speaking.
   DEFAULT: those sources pick the direction; any other source flags both. */
export const flagDirections = source =>
  source === 'how-do-I-say-it' ? ['say'] : /^(tapped|model-detected)$/.test(source) ? ['understand'] : ['understand', 'say'];

/* Marks one direction's record as weak and due now. */
export function markFlagged(record, source, now) {
  record.weak = true;
  record.streak = 0;
  record.due = 0;
  record.flags.push({ source, time: now });
  record.modified = now;
  return record;
}

export function flagWord(profile, ref, source, now) {
  for (const dir of flagDirections(source)) markFlagged(ensureRecord(profile, ref, dir, now), source, now);
}

/* ---------- Word states ---------- */

/* A word is "ready for sentences" once it was answered right at least once, in either direction
   (spec 6.5: a new word is tested alone first), or the learner said they know it. A new word that
   was only shown is not ready yet. */
export function isReady(profile, ref) {
  const p = profile.progress[wordKey(ref)];
  const ready = r => !!r && (r.right > 0 || r.level >= KNOWN_LEVEL);
  return !!p && (ready(p.understand) || ready(p.say));
}

/* A new word that was introduced (learnWord) and still waits for its first test. */
function isWaiting(p) {
  const untested = r => !r || (r.right === 0 && r.wrong === 0 && r.level === 1 && !r.weak);
  return !!p && !!(p.understand || p.say) && untested(p.understand) && untested(p.say);
}

/* The target-language entry at a { group, word } reference. */
export const entryAt = (data, ref) => (data.dicts[data.target][ref.group] || [])[ref.word];

/* Within the placement (see PLACEMENT): more common than the session's starting rank. */
function placed(s, ref) {
  const e = entryAt(s.data, ref);
  return !!s.placement && !!e && (e.rank ?? Infinity) <= s.placement;
}
/* Assumed known: within the placement and never drilled in either direction. */
const isAssumed = (s, ref) => placed(s, ref) && !s.profile.progress[wordKey(ref)];
/* Ready for sentences (spec 6.5): answered right once, or assumed known. */
const readyIn = (s, ref) => isReady(s.profile, ref) || isAssumed(s, ref);

export function targetWords(data) {
  const out = [];
  for (const [group, words] of Object.entries(data.dicts[data.target]))
    words.forEach((e, word) => out.push({ group, word, rank: e.rank ?? Infinity }));
  return out.sort((a, b) => a.rank - b.rank);
}

/* ---------- Choosing the next drill (spec 6.3, 6.4, 6.5) ---------- */

/* Starting values from spec 6.4. */
export const MIX = { new: 0.4, weak: 0.4, known: 0.2 };
export const SESSION_SIZE = 10;
/* DEFAULT: how often a new word skips ahead to a less common one, and how far. */
export const RARE_NEW_CHANCE = 0.15, RARE_NEW_WINDOW = 20;
/* DEFAULT: in Mixed, how often a sentence is used when one fits. */
export const SENTENCE_CHANCE = 0.5;
/* DEFAULT: the same word is not asked again within this many drills. */
export const REPEAT_GAP = 3;
/* DEFAULT: at most this many introduced words may wait for their first test. Until one is tested, no
   other new word is introduced. */
export const MAX_WAITING = 4;
/* DEFAULT: a sentence comes back only after this many drills, so the learner meets many different
   ones. Until then, a word with no other sentence is asked on its own. */
export const SENTENCE_GAP = 100;

export const MODES = ['mixed', 'words', 'sentences', 'comprehension', 'speaking'];

/* rng: a function returning numbers in [0, 1), like Math.random (tests pass a fixed one).
   now: a function returning the time in milliseconds (kept as "modified" on each record).
   profile.count: the number of drills answered so far; recordAnswer adds one.
   profile.asked: which sentences were asked, { sentence id: the drill count at that time }. */
/* placement: the frequency rank up to which words are assumed known (PLACEMENT), or 0. */
export function startSession(data, profile, { mode = 'mixed', size = SESSION_SIZE, rng = Math.random, now = Date.now, placement = 0 } = {}) {
  if (!MODES.includes(mode)) throw new Error('Unknown mode: ' + mode);
  const quota = { new: Math.round(size * MIX.new), weak: Math.round(size * MIX.weak) };
  quota.known = size - quota.new - quota.weak;
  return { data, profile, mode, size, rng, now, placement, quota, used: { new: 0, weak: 0, known: 0 }, history: [], skipped: new Set() };
}

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

function recentKeys(s) {
  return new Set(s.history.slice(-REPEAT_GAP).map(d => wordKey(d.item)));
}

/* Words in each bucket for one direction, best first. The new bucket is for the first test of the
   words introduced lately, and then for the next new word. "assumed" are the words the placement
   assumes known; they fill the known bucket's quick checks when no review is due. */
export function candidates(s, dir) {
  const { data, profile } = s, count = profile.count || 0, recent = recentKeys(s);
  const all = targetWords(data).filter(w => !recent.has(wordKey(w)) && !s.skipped.has(wordKey(w)));
  const fresh = [], first = [], weak = [], known = [], assumed = [], other = [];
  for (const w of all) {
    const r = getRecord(profile, w, dir);
    /* Not drilled in this direction: assumed known within the placement; started only in the
       other direction: not new again (no second intro), just due here; otherwise new. */
    if (!r) (placed(s, w) ? assumed : profile.progress[wordKey(w)] ? other : fresh).push(w);
    else if (r.weak) weak.push(w); // weak words come up whether due or not, until fixed
    else if (r.due <= count) (isWaiting(profile.progress[wordKey(w)]) ? first : known).push(w);
  }
  const lvl = w => getRecord(profile, w, dir);
  weak.sort((a, b) => lvl(a).level - lvl(b).level || lvl(a).due - lvl(b).due);
  for (const list of [first, known]) list.sort((a, b) => lvl(a).due - lvl(b).due); // most overdue first
  const waiting = Object.values(profile.progress).filter(isWaiting).length;
  return { new: first.length ? first : waiting < MAX_WAITING ? fresh : [], fresh, weak, known: known.concat(other), assumed };
}

function pickNew(list, rng) {
  if (list.length > 1 && rng() < RARE_NEW_CHANCE) return list[1 + Math.floor(rng() * Math.min(RARE_NEW_WINDOW, list.length - 1))];
  return list[0];
}

/* The target-language words that a sentence tag stands for: the word itself for a
   target-language sentence; for a native-language sentence, the words of the paired group. */
function tagTargets(data, sentence, tag) {
  if (sentence.lang === data.target) return [{ group: tag.group, word: tag.word }];
  return (data.dicts[data.target][tag.group] || []).map((_, word) => ({ group: tag.group, word }));
}

/* The stored sentences by language and word, easiest first, built once per data: 'lang|word key'
   -> [{ x: the sentence, tags: the target words each tag stands for }]. Picking a drill asks for
   a word's sentences many times, so they are looked up instead of searched for. */
const sentenceIndexes = new WeakMap();
function sentenceIndex(data) {
  let ix = sentenceIndexes.get(data);
  if (ix) return ix;
  ix = new Map();
  for (const x of [...data.sentences].sort((a, b) => (a.difficulty ?? 0) - (b.difficulty ?? 0))) {
    const tags = x.tags.map(tag => tagTargets(data, x, tag));
    for (const k of new Set(tags.flat().map(wordKey))) {
      const id = x.lang + '|' + k;
      if (!ix.has(id)) ix.set(id, []);
      ix.get(id).push({ x, tags });
    }
  }
  sentenceIndexes.set(data, ix);
  return ix;
}

/* Stored sentences that can drill this word in this direction (spec 6.5): in the right language,
   containing the word, with every other word already ready, and not asked in this session or lately
   (SENTENCE_GAP; "Sentences only" has nothing else to ask, so there they only come last). */
function fitting(s, ref, dir) {
  const { data, profile } = s, count = profile.count || 0, before = profile.asked || {};
  const lang = dir === 'understand' ? data.target : data.native;
  const now = new Set(s.history.filter(d => d.sentence).map(d => d.sentence.id));
  const rested = x => before[x.id] === undefined || s.mode === 'sentences' || count - before[x.id] >= SENTENCE_GAP;
  const ok = ({ x, tags }) => !now.has(x.id) && rested(x) && tags.every(refs => refs.some(r => readyIn(s, r)));
  return { all: sentenceIndex(data).get(lang + '|' + wordKey(ref)) || [], ok };
}
const neverAsked = (s, x) => (s.profile.asked || {})[x.id] === undefined;
const hasSentence = (s, ref, dir) => { const { all, ok } = fitting(s, ref, dir); return all.some(ok); };
const hasNewSentence = (s, ref, dir) => { const { all, ok } = fitting(s, ref, dir); return all.some(y => neverAsked(s, y.x) && ok(y)); };
/* The same sentences in the order to ask them: the ones never asked before, easiest first, and then the
   one asked longest ago. */
export function sentencesFor(s, ref, dir) {
  const { all, ok } = fitting(s, ref, dir), before = s.profile.asked || {}, last = x => before[x.id] ?? -1;
  return all.filter(ok).map(({ x }) => x).sort((a, b) => last(a) - last(b));
}

/* Picks the next drill, or returns null when the session is over.
   Order (spec 6.3): exercise type and direction first, then the item.
   DEFAULT (open question: random or repetitive): the direction is random, 50/50, which
   keeps comprehension and speaking equal (spec 6.1). */
export function nextDrill(s) {
  if (s.history.length >= s.size) return null;
  const { data, profile, rng, mode } = s;
  const dir = mode === 'comprehension' ? 'understand' : mode === 'speaking' ? 'say' : rng() < 0.5 ? 'understand' : 'say';
  const c = candidates(s, dir);
  const wantSentence = mode === 'sentences' || (mode !== 'words' && rng() < SENTENCE_CHANCE);

  /* Buckets still under their quota, weighted by how much quota is left. When the quotas are used
     up or their buckets are empty, the place goes to a review or a quick check, and to one more
     new word only if there is nothing else, so the session still has its full length. New words
     are tested alone first, so they never go straight into a sentence. */
  const pool = b => b === 'known' && !c.known.length ? c.assumed : c[b];
  const bucketsFor = sentence => {
    const ok = b => pool(b).some(w => !sentence || hasSentence(s, w, dir));
    const open = ['new', 'weak', 'known'].filter(b => (!sentence || b !== 'new') && ok(b));
    const left = open.filter(b => s.used[b] < s.quota[b]), old = open.filter(b => b !== 'new');
    return left.length ? left : old.length ? old : open;
  };
  let sentence = wantSentence, buckets = bucketsFor(true);
  if (!wantSentence || !buckets.length) { sentence = false; buckets = bucketsFor(false); }
  /* DEFAULT: in "Sentences only", when no sentence fits yet, a word drill is used so new
     words can become ready. */
  if (!buckets.length && c.fresh.length) { c.new = c.fresh; buckets = ['new']; } // rather one more new word than a short session
  if (!buckets.length) return null; // nothing left to drill at all

  const weights = buckets.map(b => Math.max(s.quota[b] - s.used[b], 0) || 1);
  let r = rng() * weights.reduce((a, b) => a + b, 0), bucket = buckets[0];
  for (let i = 0; i < buckets.length; i++) if ((r -= weights[i]) < 0) { bucket = buckets[i]; break; }

  let list = pool(bucket);
  const assumed = list === c.assumed;
  if (sentence) {
    /* DEFAULT: words that have a sentence the learner has not met yet come first. */
    const open = list.filter(w => hasSentence(s, w, dir)), unmet = open.filter(w => hasNewSentence(s, w, dir));
    list = unmet.length ? unmet : open;
  }
  /* Quick checks of assumed words are picked at random, so they are not always "I" and "you". */
  const item = bucket === 'new' && !profile.progress[wordKey(list[0])] ? pickNew(list, rng) : assumed ? pick(list, rng) : list[0];
  const { group, word } = item, ref = { group, word };

  const drill = { type: sentence ? 'sentence' : 'word', dir, bucket, item: ref, intro: false, assumed };
  if (sentence) {
    drill.sentence = sentencesFor(s, ref, dir)[0];
    drill.prompt = { lang: drill.sentence.lang, text: drill.sentence.text, speak: drill.sentence.text };
  } else if (dir === 'understand') {
    const e = data.dicts[data.target][group][word];
    drill.prompt = { lang: data.target, group, word, text: e.text, speak: spokenText(e) };
  } else {
    /* DEFAULT: the native-language prompt is a random word from the paired group. */
    const g = data.dicts[data.native][group] || [];
    const w = Math.floor(rng() * g.length), e = g[w];
    drill.prompt = { lang: data.native, group, word: w, text: e.text, speak: spokenText(e) };
  }
  /* A word seen for the first time is only shown (spec 6.4): the learner hears it, sees the
     translation, repeats it and moves on (learnWord). Its first test comes a few drills later. */
  drill.intro = bucket === 'new' && !profile.progress[wordKey(ref)];
  s.used[bucket]++;
  s.history.push(drill);
  return drill;
}

/* A new word was heard, repeated and passed with Next: it is learned, one step up the review ladder
   in both directions. DEFAULT: its first test comes after INTERVALS[1] drills in this drill's
   direction, and after INTERVALS[2] in the other. */
export function learnWord(s, drill) {
  const { profile } = s, t = s.now(), count = profile.count = (profile.count || 0) + 1;
  for (const dir of ['understand', 'say']) {
    const r = ensureRecord(profile, drill.item, dir, t);
    r.level = Math.max(r.level, 1);
    r.due = count + INTERVALS[dir === drill.dir ? 1 : 2];
    r.modified = t;
  }
}

/* The target words to mark for one word of the drill's sentence (a tag) that the learner did not
   know: the ones already started in this direction, or else the most common one. */
export function wordsToMark(s, drill, tag) {
  const refs = tagTargets(s.data, drill.sentence, tag), started = refs.filter(r => getRecord(s.profile, r, drill.dir));
  if (started.length) return started;
  const rank = r => entryAt(s.data, r).rank ?? Infinity;
  return refs.slice().sort((a, b) => rank(a) - rank(b)).slice(0, 1);
}

/* Saves the outcome of a drill.
   Word drill:     { correct, matched } where matched is checkWordAnswer's matched word.
   Sentence drill: { correct, hinted, missed }, both lists of the sentence's tags: hinted are the
                   words tapped for a hint (spec 6.6), missed the words the learner got wrong
                   (answers.js, missedTags).
   DEFAULT: in a word drill, a right answer credits the drilled word and also the word
   actually said, if it was a different word of the same group ("large" when asked for
   "big").
   DEFAULT: a word the user needed a hint for counts like a wrong answer for that word, so
   it becomes weak, even if the sentence was right.
   DEFAULT: a wrong sentence counts as wrong only for the words that were missed or needed a hint.
   When the mistake was elsewhere, such as in the grammar, no word is marked; the drilled word
   keeps its score and comes back later in another sentence.
   DEFAULT: a native-language sentence credits, for each tag, the target words of its
   group that the user has already started in that direction. */
export function recordAnswer(s, drill, { correct, matched = null, hinted = [], missed = [] }) {
  const { data, profile } = s, t = s.now(), dir = drill.dir, item = wordKey(drill.item);
  const count = profile.count = (profile.count || 0) + 1;
  /* An assumed word answered right is known in both directions (KNOWN_LEVEL). */
  if (drill.assumed && correct && drill.type === 'word') return markKnown(profile, drill.item, t, count);
  if (drill.type === 'word') {
    review(ensureRecord(profile, drill.item, dir, t), !!correct, t, count);
    if (correct && matched && drill.dir === 'say' && wordKey(matched) !== item)
      review(ensureRecord(profile, matched, dir, t), true, t, count);
    return;
  }
  const { sentence } = drill, unknown = new Map();
  (profile.asked ||= {})[sentence.id] = count;
  for (const tag of [...hinted, ...missed])
    for (const ref of wordsToMark(s, drill, tag)) unknown.set(wordKey(ref), ref);
  for (const ref of unknown.values()) review(ensureRecord(profile, ref, dir, t), false, t, count);
  if (!correct) {
    const r = getRecord(profile, drill.item, dir);
    if (r && !unknown.has(item)) { r.due = count + Math.max(INTERVALS[1], INTERVALS[r.level]); r.modified = t; }
    return;
  }
  const hintedKeys = new Set(hinted.flatMap(tag => tagTargets(data, sentence, tag).map(wordKey))), done = new Set();
  for (const ref of sentence.tags.flatMap(tag => tagTargets(data, sentence, tag))) {
    const k = wordKey(ref);
    if (done.has(k) || hintedKeys.has(k)) continue;
    if (!getRecord(profile, ref, dir) && k !== item && sentence.lang !== data.target) continue;
    done.add(k);
    /* A common word the placement assumes known, said right inside a sentence: known. */
    if (!getRecord(profile, ref, dir) && placed(s, ref)) markKnown(profile, ref, t, count);
    else review(ensureRecord(profile, ref, dir, t), true, t, count);
  }
}

/* The learner already knows this word (an assumed word answered right, or "I already know this
   word" on a new word's intro): both directions go to KNOWN_LEVEL, so it comes back only as a
   rare check, after INTERVALS[KNOWN_LEVEL] drills. A direction where the word is weak (missed
   before) stays weak: a right answer the other way does not fix it. */
export function markKnown(profile, ref, now, count = profile.count || 0) {
  for (const dir of ['understand', 'say']) {
    const r = ensureRecord(profile, ref, dir, now);
    if (r.level >= KNOWN_LEVEL || r.weak) continue;
    r.level = KNOWN_LEVEL; r.due = count + INTERVALS[KNOWN_LEVEL]; r.modified = now;
  }
}

/* Takes back a drill that was shown but not done ("I already know this word"), so the session
   still has its full number of drills. */
export function skipDrill(s, drill) {
  const i = s.history.lastIndexOf(drill);
  if (i < 0) return;
  s.history.splice(i, 1);
  s.used[drill.bucket]--;
}

/* "Skip": something was in the way (no sound, no microphone), so nothing is saved and the word is
   not asked again this session. The drill keeps its place, so the session moves on. */
export function passDrill(s, drill) {
  s.skipped.add(wordKey(drill.item));
  s.used[drill.bucket]--;
}
