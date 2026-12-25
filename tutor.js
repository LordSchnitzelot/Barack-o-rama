/* The tutor (spec 5.11): builds the instructions sent to the AI model from the language pack,
   the learner profile and the settings, and checks the model's replies.
   Plain code with no screen and no network, so Node can test it (tutor.test.mjs).

   profile = {
     level: 'beginner' | 'intermediate' | 'advanced',
     words: [ { w: 'ship', m: 'אוֹנִיָּה' } ],      // flagged and weak words, newest last
     weakSpots: [ 'past tense of irregular verbs' ], // from earlier sessions and Drills, newest last
   }
   settings = { corrections: 'live' | 'end' | 'off' }

   A tutor reply comes back as data (spec 3.2, Structured model replies), each sentence with its translation. The
   keys are the pack's language codes:
     { "fix": "I went home.", "fix_he": "...", "sentences": [ { "en": "Was it late?", "he": "..." } ],
       "struggled": [ { "w": "borrow", "m": "..." } ] }
   fix is what the learner just said without its mistakes, or empty when it had none. The model
   writes it first, so that it looks for mistakes before it answers, and the app says it ("We say:
   ..."), so a correction is never forgotten (checkFix, weSay). It is asked for, and in the
   reply, only when mistakes are corrected live.

   The model translates the whole sentence freely, and says nothing about its single words: the app finds them in the
   dictionary by itself (dictionary.js), and a second question picks the right entry for a word that has several
   (meanings.js). */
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
{${live ? `"fix":"the learner's sentence without its mistakes, or empty","fix_${n.code}":"its ${n.name} translation, or empty",` : ''}"sentences":[{"${t.code}":"one sentence in ${t.name}","${n.code}":"its ${n.name} translation"}],"struggled":[{"w":"${t.name} word or phrase","m":"its ${n.name} meaning"}]}
${live ? `- Write "fix" first: check every word the learner just said for a wrong form, a missing word or a wrong word. If there is a mistake, "fix" is the whole sentence, corrected. If they said several sentences, it is only the one with the mistake. If all is right, "fix" is "". Punctuation, capital letters and short answers ("yes", "at home") are not mistakes.
` : ''}- One item in "sentences" per sentence you say: a short answer to what the learner said or asked; and always, last, a question or a task that lets the learner speak again.${live ? ' Do not repeat "fix" there: the app says it before your sentences.' : ''}
- The ${n.name} translation is for the learner to read under your sentence. ${pack.tutor.translate}
- In "struggled", list only ${t.name} words or phrases the learner did not know: they asked about it, or used a wrong word instead of it. Never list a word because of a grammar mistake or a wrong ending, or when speech recognition may have misheard it. Usually empty.`;
}

export function howDoISayPrompt(pack) {
  return pack.howDoISay + `\nReply ONLY with JSON: {"phrase":"the ${pack.target.name} phrase"}`;
}

/* Finds the JSON object in the model's text (some models wrap it in prose or ``` fences). */
export function extractJSON(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) throw new Error(uiText('ai.format'));
  try { return JSON.parse(m[0]); }
  catch (e) { throw new Error(uiText('ai.broken')); }
}

export const str = v => typeof v === 'string' ? v.trim() : '';
const wordList = a => (Array.isArray(a) ? a : []).map(x => ({ w: str(x && x.w), m: str(x && x.m) })).filter(x => x.w);

/* Checks a tutor reply: { fix, sentences, struggled: [ { w, m } ] }. A sentence, and fix, is { target, native }, with
   native empty when the model left the translation out. fix is null when there was no mistake. Throws if there is
   nothing to say. */
export function parseReply(pack, text) {
  const d = typeof text === 'string' ? extractJSON(text) : text, t = pack.target.code, n = pack.native.code;
  const sentences = (Array.isArray(d && d.sentences) ? d.sentences : []).map(s => ({ target: str(s) || str(s && s[t]), native: str(s && s[n]) })).filter(s => s.target);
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
export function replyToHistory(pack, { fix, sentences, struggled }) {
  const t = pack.target.code, n = pack.native.code, { target, native } = fix || { target: '', native: '' };
  return JSON.stringify({ ...(fix === undefined ? {} : { fix: target, ['fix_' + n]: native }), sentences: sentences.map(s => ({ [t]: s.target, [n]: s.native })), struggled });
}

/* The correction as a sentence of the tutor, "We say: I always forget his name.", or its translation (lang is the
   pack's target or native). */
export const weSay = (pack, lang, text) => pack.tutor.weSay[lang.code] + ' ' + text;
/* Keeps the correction only when there was a mistake. said is what the learner said, and has(text,
   part) says if a text has these words in it (answers.js, hasText): when the learner said the
   "correction" themselves, nothing was wrong. A sentence that only repeats the correction ("You can
   say: I went home.") is left out, since the app says it. */
export function checkFix(reply, said, has) {
  const { fix } = reply;
  if (!fix) return reply;
  if (!said || has(said, fix.target)) return { ...reply, fix: null };
  const repeats = s => { const x = s.target.split(':').pop(); return has(x, fix.target) && has(fix.target, x); };
  return { ...reply, sentences: reply.sentences.filter(s => !repeats(s)) };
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
    try { const d = JSON.parse(m.content); return 'Tutor: ' + (d.fix ? weSay(pack, pack.target, d.fix) + ' ' : '') + d.sentences.map(s => s[pack.target.code]).join(' '); }
    catch (e) { return 'Tutor: ' + m.content; }
  }).filter(Boolean).join('\n');
}

/* DEFAULT: how much of the conversation the AI gets with every turn: the tutor's last replies in full,
   so it keeps the format, and before them this many messages as plain text. A free AI may read only so
   much per minute (Groq: 8,000 tokens). */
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
Reply ONLY with JSON: {"summary":"one or two encouraging sentences in ${t.name}, simple words","corrections":[{"said":"what the learner said","better":"a better way to say it"}],"weakSpots":[{"note":"a short note for the tutor's next session, such as a grammar pattern, a missing word or a topic to avoid","kind":"understanding or speaking"}],"words":[{"w":"${t.name} word or phrase","m":"its ${n.name} meaning"}]}
- ${fix}
- "weakSpots": 0 to 3 notes about real, repeated problems. "kind" is "understanding" when the learner did not understand the tutor, and "speaking" when they could not say something.
- "words": up to 5 ${t.name} words or phrases the learner did not know: they asked about it, or used a wrong word instead of it. Not words they only made a grammar mistake with, and not words that only the tutor used. Often empty.`;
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
