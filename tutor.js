/* The tutor (spec 5.11): builds the instructions sent to the AI model from the language pack,
   the learner profile and the settings, and checks the model's replies.
   Plain code with no screen and no network, so Node can test it (tutor.test.mjs).

   profile = {
     level: 'beginner' | 'intermediate' | 'advanced',
     words: [ { w: 'ship', m: 'אוֹנִיָּה' } ],      // flagged and weak words, newest last
     weakSpots: [ 'past tense of irregular verbs' ], // from earlier sessions and Drills, newest last
   }
   settings = { corrections: 'live' | 'end' | 'off' }

   A tutor reply comes back as data (spec 3.2, Structured model replies). The JSON keys are the
   pack's language codes, so for English-for-Hebrew-speakers a sentence is {"en", "he", "words"}.
   parseReply turns it into the same shape for every pack:
     { fix: { target, native }, sentences: [ { target, native, words: [ { w, t, d, m } ] } ],
       struggled: [ { w, d, m } ] }
   fix is what the learner just said without its mistakes, or null when it had none. The model
   writes it first, so that it looks for mistakes before it answers, and the app says it ("We say:
   ..."), so a correction is never forgotten (checkFix, fixSentence). It is asked for, and in the
   reply, only when mistakes are corrected live.
   w is the word or phrase as written ("heavier"), t its translation as used in the sentence
   ("כבד יותר"), d its dictionary form ("heavy"; "to run" for "runs") and m its meaning in that same
   form ("כָּבֵד"). The app links d and m to a dictionary entry in
   code (spec 3.2, Linking chat words to the dictionary; see dictionary.js). */
import { t as uiText } from './strings.js';
import { normalize } from './answers.js';

/* DEFAULT: how many flagged words and weak spots the tutor is told about; the newest are kept. */
export const MAX_PROFILE_WORDS = 20, MAX_WEAK_SPOTS = 8;

/* mode: 'chat' (free conversation) or 'guide' (teacher-style lesson with exercises, spec 5.1). */
export function tutorPrompt(pack, profile = {}, settings = {}, mode = 'chat') {
  const T = pack.tutor, t = pack.target;
  const level = T.levels[profile.level] || T.levels.intermediate;
  const corrections = T.corrections[settings.corrections] || T.corrections.live;
  const words = (profile.words || []).slice(-MAX_PROFILE_WORDS);
  const spots = (profile.weakSpots || []).slice(-MAX_WEAK_SPOTS);
  const lines = [T.role, '', 'How to teach:', ...T.rules.map(r => '- ' + r), '- ' + corrections];
  if (mode === 'guide') {
    const G = pack.guide;
    lines.push('', G.role, 'Exercise types:', ...G.exercises.map(x => `- ${x.name}: ${x.how}`), ...G.rules.map(r => '- ' + r));
  }
  lines.push('', 'The learner:', '- ' + level);
  if (words.length) lines.push(`- Words they are practicing (${t.name}, with meaning). Bring a few of them into the conversation: ` +
    words.map(x => x.m ? `${x.w} (${x.m})` : x.w).join(', ') + '.');
  if (spots.length) lines.push('- Weak spots to work on: ' + spots.join('; ') + '.');
  if (!words.length && !spots.length) lines.push('- Nothing is known yet about their weak spots. Find out by talking.');
  lines.push('', replyFormat(pack, corrections === T.corrections.live));
  return lines.join('\n');
}

function replyFormat(pack, live) {
  const t = pack.target, n = pack.native;
  return `Reply ONLY with JSON, no other text:
{${live ? `"fix":"the learner's sentence without its mistakes, or empty","fix_${n.code}":"its ${n.name} translation, or empty",` : ''}"sentences":[{"${t.code}":"one sentence in ${t.name}","${n.code}":"its natural ${n.name} translation","words":[{"w":"word or phrase exactly as written in the sentence","t":"its ${n.name} translation exactly as used in this sentence","d":"its dictionary form","m":"its ${n.name} meaning in this sentence, in dictionary form"}]}],"struggled":[{"w":"${t.name} word or phrase","d":"its dictionary form","m":"${n.name} meaning, in dictionary form"}]}
${live ? `- Write "fix" first: check every word the learner just said for a wrong form, a missing word or a wrong word. If there is a mistake, "fix" is the whole sentence, corrected. If they said several sentences, it is only the one with the mistake. If all is right, "fix" is "". Punctuation, capital letters and short answers ("yes", "at home") are not mistakes.
` : ''}- One item in "sentences" per sentence you say: a short answer to what the learner said or asked; and always, last, a question or a task that lets the learner speak again.${live ? ' Do not repeat "fix" there: the app says it before your sentences.' : ''}
- In "words", list every content word of the sentence (skip words like a, the, is, and, to). Write ${n.name} meanings with nikkud if the language uses it.
- A phrase whose meaning is more than its words (such as a phrasal verb or an idiom) is ONE item: never list its parts ("gave", "up") as separate items. If other words sit inside the phrase ("give it up"), "w" is the whole stretch exactly as written. A phrase whose meaning is just its words ("last year") is split into its words.
- Dictionary form: ${pack.tutor.dictionaryForm}
- Example of one sentence: ${JSON.stringify(pack.tutor.example)}
- In "struggled", list only ${t.name} words or phrases the learner did not know: they asked about it, or used a wrong word instead of it. Never list a word because of a grammar mistake or a wrong ending, or when speech recognition may have misheard it. Usually empty.`;
}

export function howDoISayPrompt(pack) {
  return pack.howDoISay + `\nReply ONLY with JSON: {"phrase":"the ${pack.target.name} phrase"}`;
}

/* When a tapped word has several dictionary entries and the code cannot tell which one is meant
   (spec 3.2), the AI is asked once, for that word only. options: [ { text, meaning } ]. */
export function choosePrompt(pack) {
  return `The learner tapped a word in a ${pack.target.name} sentence. Pick the dictionary entry that matches its meaning in this sentence. ` +
    'Reply ONLY with JSON: {"choice": the number of the entry, or 0 if none fits}';
}
export const chooseMessage = (sentence, word, options) =>
  `Sentence: "${sentence}"\nWord: "${word}"\nEntries:\n` + options.map((o, i) => `${i + 1}. ${o.text} = ${o.meaning}`).join('\n');
/* Returns the chosen option's index, or -1 when none fits. */
export function parseChoice(text, count) {
  const n = Number(extractJSON(text).choice);
  return Number.isInteger(n) && n >= 1 && n <= count ? n - 1 : -1;
}

/* Finds the JSON object in the model's text (some models wrap it in prose or ``` fences). */
export function extractJSON(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error(uiText('ai.format'));
  try { return JSON.parse(m[0]); }
  catch (e) { throw new Error(uiText('ai.broken')); }
}

const str = v => typeof v === 'string' ? v.trim() : '';
const wordList = a => (Array.isArray(a) ? a : [])
  .map(x => Object.assign({ w: str(x && x.w), d: str(x && x.d) || str(x && x.w), m: str(x && x.m) }, str(x && x.t) ? { t: str(x.t) } : {}))
  .filter(x => x.w);

/* Checks a tutor reply and returns it in the shared shape. Throws if there is nothing to say. */
export function parseReply(pack, text) {
  const d = typeof text === 'string' ? extractJSON(text) : text;
  const t = pack.target.code, n = pack.native.code;
  const raw = Array.isArray(d && d.sentences) ? d.sentences : [];
  const sentences = raw
    .map(s => ({ target: str(s && s[t]), native: str(s && s[n]), words: wordList(s && s.words) }))
    .filter(s => s.target)
    .map(s => Object.assign(s, { words: joinSplitPhrases(s.target, s.words, pack.target.particles) }));
  const reply = { sentences, struggled: wordList(d.struggled) };
  if (typeof d.fix === 'string') {
    /* Some models write the app's "We say:" themselves, or leave out the full stop. */
    const tidy = (s, lang) => str(str(s).replace(pack.tutor.weSay[lang], '')).replace(/[^.?!]$/, '$&.');
    reply.fix = tidy(d.fix, t) ? { target: tidy(d.fix, t), native: tidy(d['fix_' + n], n) } : null;
  }
  if (!sentences.length && !reply.fix) throw new Error(uiText('ai.empty'));
  return reply;
}

export function parsePhrase(text) {
  const p = str(extractJSON(text).phrase);
  if (!p) throw new Error(uiText('ai.empty'));
  return p;
}

/* Turns a parsed reply back into the model's own JSON, to keep in the conversation history. */
export function replyToHistory(pack, reply) {
  const t = pack.target.code, n = pack.native.code;
  const out = { sentences: reply.sentences.map(s => ({ [t]: s.target, [n]: s.native, words: s.words })), struggled: reply.struggled };
  if (!('fix' in reply)) return JSON.stringify(out);
  const { target, native } = reply.fix || { target: '', native: '' };
  return JSON.stringify({ fix: target, ['fix_' + n]: native, ...out });
}

/* The correction as a sentence of the tutor: "We say: I always forget his name." */
export const fixSentence = (pack, fix) => {
  const say = lang => pack.tutor.weSay[lang.code] + ' ';
  return { target: say(pack.target) + fix.target, native: fix.native && say(pack.native) + fix.native, words: [] };
};
/* Keeps the correction only when there was a mistake. said is what the learner said, and has(text,
   part) says if a text has these words in it (answers.js, hasText): when the learner said the
   "correction" themselves, nothing was wrong. A sentence that only repeats the correction ("You can
   say: I went home.") is left out, since the app says it. */
export function checkFix(pack, reply, said, has) {
  const { fix } = reply;
  if (!fix) return reply;
  if (!said || has(said, fix.target)) return { ...reply, fix: null };
  const repeats = s => { const x = s.target.split(':').pop(); return has(x, fix.target) && has(fix.target, x); };
  return { ...reply, sentences: reply.sentences.filter(s => !repeats(s)) };
}

/* Splits a sentence into plain text and the words or phrases from its breakdown, so each can be
   tapped: [ { text }, { text: 'gave up', word: { w, d, m } }, ... ]. Longer phrases win, and only
   whole words match ("up" does not match inside "cup"). */
export function markWords(text, words) {
  const list = words.filter(x => x.w).slice().sort((a, b) => b.w.length - a.w.length);
  const low = text.toLowerCase(), out = [];
  const isLetter = c => !!c && /[\p{L}\p{M}'’]/u.test(c);
  let i = 0, plain = '';
  while (i < text.length) {
    const hit = !isLetter(text[i - 1]) && list.find(x => low.startsWith(x.w.toLowerCase(), i) && !isLetter(text[i + x.w.length]));
    if (hit) {
      if (plain) out.push({ text: plain });
      out.push({ text: text.slice(i, i + hit.w.length), word: hit });
      plain = ''; i += hit.w.length;
    } else plain += text[i++];
  }
  if (plain) out.push({ text: plain });
  return out;
}

/* A safety net for when the AI lists a phrasal verb as two items ("gave" and "up") despite the
   instructions. A particle ("up") that has the same meaning as a word up to 3 words before it is
   joined with that word into one phrase: "gave up", or "give it up" with "to give" -> "to give up".
   A particle with its own meaning ("up" = לְמַעְלָה) is left alone. */
export function joinSplitPhrases(text, words, particles = []) {
  const P = new Set(particles), low = s => s.toLowerCase();
  const tokens = [...text.matchAll(/[\p{L}\p{M}'’]+/gu)];
  const single = new Map(words.filter(x => !/\s/.test(x.w)).map(x => [low(x.w), x]));
  const joined = [], used = new Set();
  tokens.forEach((tk, k) => {
    const part = single.get(low(tk[0]));
    if (!part || !P.has(low(part.w)) || !part.m) return;
    for (let j = k - 1; j >= Math.max(0, k - 3); j--) {
      const head = single.get(low(tokens[j][0]));
      if (!head || head === part || P.has(low(head.w)) || head.m !== part.m) continue;
      const w = text.slice(tokens[j].index, tk.index + tk[0].length);
      if (!joined.some(x => x.w === w)) joined.push(Object.assign({ w, d: head.d + ' ' + low(part.w), m: head.m }, head.t ? { t: head.t } : {}));
      used.add(part);
      break;
    }
  });
  return joined.length ? words.filter(x => !used.has(x)).concat(joined) : words;
}

/* ---------- End of session (spec 5.13) ---------- */

/* What the learner said, without the message that asks the tutor to open the conversation. */
const isOpener = m => /^\(The learner has just opened/.test(m.content);
export const learnerSaid = msgs => msgs.filter(m => m.role === 'user' && !isOpener(m)).map(m => m.content);

/* What shows which words the learner did not know (dictionary.js, notKnown): their questions about a
   word, or the tutor's answer when they asked for one, and their corrected sentences. */
export function askedAndFixed(pack, msgs) {
  const asked = [], fixed = [], { about, wanted } = pack.tutor.asking;
  msgs.forEach((m, i) => {
    if (m.role !== 'user' || isOpener(m)) return;
    let d = {};
    try { d = JSON.parse(msgs[i + 1].content); } catch (e) { /* no answer yet */ }
    const text = normalize(m.content);
    if (about.test(text)) asked.push(m.content);
    if (wanted.test(text)) asked.push((d.sentences || []).map(s => s[pack.target.code]).join(' '));
    if (d.fix) fixed.push({ said: m.content, better: d.fix });
  });
  return { asked, fixed };
}

/* The conversation as plain text, for the summary. Tutor turns are stored as JSON. */
export function transcriptText(pack, msgs) {
  return msgs.map(m => {
    if (m.role === 'user') return isOpener(m) ? null : 'Learner: ' + m.content;
    try { const d = JSON.parse(m.content); return 'Tutor: ' + (d.fix ? `${pack.tutor.weSay[pack.target.code]} ${d.fix} ` : '') + d.sentences.map(s => s[pack.target.code]).join(' '); }
    catch (e) { return 'Tutor: ' + m.content; }
  }).filter(Boolean).join('\n');
}

/* DEFAULT: how much of the conversation the AI gets with every turn: the tutor's last replies in full,
   so it keeps the format, and before them this many messages as plain text. The replies hold every
   word's translation, and a free AI may read only so much per minute (Groq: 8,000 tokens). */
const FULL_REPLIES = 2, EARLIER = 60;
/* With live corrections, a reminder next to the learner's last words: far from them, in the
   instructions, smaller models forget to look for mistakes. */
const CHECK_FIRST = '(First "fix": is a word in this sentence wrong or missing? Then answer me in "sentences".)';
export function withReminder(msgs, settings = {}) {
  const last = msgs[msgs.length - 1];
  if (!last || last.role !== 'user' || isOpener(last) || /^(end|off)$/.test(settings.corrections)) return msgs;
  return [...msgs.slice(0, -1), { role: 'user', content: last.content + '\n' + CHECK_FIRST }];
}
export function recentMessages(pack, msgs) {
  const replies = msgs.flatMap((m, i) => m.role === 'assistant' ? [i] : []);
  if (replies.length <= FULL_REPLIES) return msgs;
  const from = replies[replies.length - FULL_REPLIES - 1] + 1, now = msgs[from];
  const earlier = transcriptText(pack, msgs.slice(0, from).slice(-EARLIER));
  return [{ role: now.role, content: `(Earlier in this conversation:\n${earlier}\nThen the learner said:)\n${now.content}` }, ...msgs.slice(from + 1)];
}

/* settings.corrections: with 'end' the summary lists the learner's mistakes; with 'off' it does not
   (spec 5.10). */
export function summaryPrompt(pack, settings = {}) {
  const t = pack.target, n = pack.native;
  const fix = settings.corrections === 'off' ? 'Leave "corrections" empty.'
    : 'In "corrections", list up to 5 of the learner\'s mistakes that matter most, each with what they said and a better way to say it. ' +
      'Speech recognition wrote down what they said: ignore punctuation, capital letters and spelling, and words it probably misheard.';
  return `You are an ${t.name} tutor. Below is a spoken conversation with a ${n.name}-speaking learner. Write a short end-of-session summary for the learner.
Reply ONLY with JSON: {"summary":"one or two encouraging sentences in ${t.name}, simple words","corrections":[{"said":"what the learner said","better":"a better way to say it"}],"weakSpots":[{"note":"a short note for the tutor's next session, such as a grammar pattern, a missing word or a topic to avoid","kind":"understanding or speaking"}],"words":[{"w":"${t.name} word or phrase","d":"its dictionary form","m":"its ${n.name} meaning, in dictionary form"}]}
- ${fix}
- "weakSpots": 0 to 3 notes about real, repeated problems. "kind" is "understanding" when the learner did not understand the tutor, and "speaking" when they could not say something.
- "words": up to 5 ${t.name} words or phrases the learner did not know: they asked about it, or used a wrong word instead of it. Not words they only made a grammar mistake with, and not words that only the tutor used. Often empty. Dictionary form: ${pack.tutor.dictionaryForm}`;
}

export function parseSummary(text) {
  const d = extractJSON(text);
  const arr = a => Array.isArray(a) ? a : [];
  return {
    summary: str(d.summary),
    corrections: arr(d.corrections).map(c => ({ said: str(c && c.said), better: str(c && c.better) })).filter(c => c.said && c.better),
    weakSpots: arr(d.weakSpots).map(w => ({ note: str(w && w.note), kind: str(w && w.kind) === 'understanding' ? 'understanding' : 'speaking' })).filter(w => w.note),
    words: wordList(d.words),
  };
}

/* ---------- Drills: checking a spoken sentence (spec 6.2) ----------
   Only for an answer that is not one of the sentence's stored right answers (answers.js). The AI
   lists the mistakes it finds, and the code decides: any real mistake makes the answer wrong, so a
   mistake in grammar cannot pass because the meaning is clear. */

/* lang: the pack language of the answer. In the learner's own language only the grammar that can be
   misheard is looked for, such as the tense. */
export function sentenceCheckPrompt(pack, lang) {
  const own = lang === pack.native;
  const kinds = Object.entries(pack.grammar).filter(([, g]) => !own || g.heard).map(([k, g]) => `- "${k}": ` + (own ? g.heard : `${g.about}. Example: ${g.example}`));
  return `You check a language learner's spoken translation. The learner heard a sentence and had to say the same thing in ${lang.name}. You get the sentence, some right answers, and what the learner said. In the right answers (a|b) means either one, [a] may be left out, and " / " separates whole answers.
The learner's answer is not on that list. The list is not complete, so the answer may be another right way to say the sentence, or it may have a mistake. ${own ? `You do not check their ${lang.name}, only whether they understood the sentence. First write in "means" exactly what the learner's words say. Then compare it with the sentence: the time, the people, one or many, "the", and every piece of information must be the same.
If they are, the answer is right, and "mistakes" is [].` : `Check two things:
1. Is it correct ${lang.name}? Every grammar mistake counts, however small, even when the meaning is clear.
2. Does it say the same as the sentence? The time, the people, one or many, "the", and every piece of information must be the same.
If both are true the answer is right, and "mistakes" is [].`} Words that are not on the list are not a mistake by themselves.
Rules:
- The answer was written down by speech recognition: punctuation, capital letters, spelling, short forms, hesitations, a word said twice and words that sound the same are never mistakes.
${pack.check[lang.code].map(r => '- ' + r + '\n').join('')}Kinds of mistakes:
${kinds.join('\n')}
- "word": a wrong, missing or extra word that changes the meaning${own ? '' : ` or is not correct ${lang.name}`}, when no kind above fits. "should_be" is then only the word that was needed.
- "other": any other mistake.
Reply ONLY with JSON: {${own ? `"means":"the learner's words in ${pack.target.name}, word for word, with their exact tense, person and number, and with \\"the\\" only where the learner said it",` : ''}"mistakes":[{"kind":"one of the kinds above","said":"the learner's words that are wrong","should_be":"the same words, corrected"}],"same_meaning":true or false,"note":"one short, friendly sentence in simple ${pack.target.name} that explains the main mistake"}
When there is no mistake, "mistakes" is [] and "note" is "".`;
}
/* sentence = { lang, text, answers } as stored; lang: the pack language of the answer. */
export const sentenceCheckMessage = (pack, sentence, answer, lang) =>
  `Sentence (${(lang === pack.target ? pack.native : pack.target).name}): ${sentence.text}\nRight answers (${lang.name}): ${sentence.answers}\nThe learner said (${lang.name}): ${answer}`;
/* Reads the AI's check: { correct, mistakes: [ { kind, said, better } ], note }. same(a, b) says if
   two texts sound the same or say the same (answers.js, sameText): then it is not a mistake. */
export function parseCheck(text, same = (a, b) => a === b) {
  const d = extractJSON(text);
  if (typeof d.same_meaning !== 'boolean' && !Array.isArray(d.mistakes)) throw new Error(uiText('ai.format'));
  /* "means" is asked for only with an answer in the learner's own language. When it says the same, a
     word that the AI would have chosen differently is not a mistake. */
  const understood = typeof d.means === 'string' && d.same_meaning === true;
  const mistakes = (Array.isArray(d.mistakes) ? d.mistakes : [])
    .map(m => ({ kind: str(m && m.kind).toLowerCase() || 'other', said: str(m && m.said), better: str(m && m.should_be).replace(/\s*\([^)]*\)/g, '') })) // "laughed (or were laughing)"
    .filter(m => (m.said || m.better) && !same(m.said, m.better) && !(understood && /^(word|other)$/.test(m.kind)));
  return { correct: d.same_meaning !== false && !mistakes.length, mistakes, note: str(d.note) };
}
