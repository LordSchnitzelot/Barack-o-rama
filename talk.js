/* The conversation screen, shared by Chat and Guide (spec 5): tap to talk, the tutor's sentences
   with subtitles, replay and slower buttons, tap-to-flag, "How do I say it?", and the summary at
   the end of a session (spec 5.13). */
import { tutorPrompt, howDoISayPrompt, parseReply, parsePhrase, replyToHistory, recentMessages, withReminder, checkFix, weSay, summaryPrompt, parseSummary, transcriptText, learnerSaid, askedAndFixed } from './tutor.js';
import { createTranslator } from './translate.js';
import { listen, canListen } from './services.js';
import { findEntry, wordsInPhrase, wordsToTap, spokenWord, notKnown } from './dictionary.js';
import { hasText, stripLabel } from './answers.js';
import { t } from './strings.js';
import * as store from './store.js';
import { pack, $, esc, attrs, icon, label, showHeard, S, setStatus, toast, needKey, ai, stopAudio, play, playAll, getDict, link, meaning, flag, byNewest, openWord, weakSpots, yourTurn } from './shell.js';

let mode = 'chat', msgs = [], rec = null, liveEl = null;
/* What happened this session, for the summary: words saved, and what the learner said. */
let session = null;
/* Counts sessions. Work still running when a session ends (a reply on its way, the microphone)
   checks this and is dropped, so nothing arrives into the next screen. */
let talkId = 0;
/* The work running (talking to the AI), by the session it belongs to: only the current session's
   work makes the buttons wait. */
const working = [];
const isBusy = () => working.includes(talkId);
/* The sound of the last words of the tutor: when it ends, it is the learner's turn. */
let spoken = null;
const T = pack.target, N = pack.native;

export function openTalk(m) {
  mode = m; msgs = []; session = { flagged: new Map(), turns: 0 }; talkId++; translator = newTranslator(); spoken = null;
  stopAudio();
  document.body.dataset.mode = m;
  title(); showEmpty();
  ui();
}
const title = () => { $('#title').textContent = t(mode === 'guide' ? 'talk.guide' : 'talk.chat'); };
function showEmpty() {
  $('#chat').innerHTML = `<div class="empty" id="empty"><p>${esc(t(mode === 'guide' ? 'talk.guideIntro' : 'talk.chatIntro'))}</p><p>${esc(t('talk.orStart'))}</p><button class="main" id="go">${esc(t('talk.start'))}</button></div>`;
  $('#go').onclick = start;
}
const isOpen = () => document.body.dataset.view === 'talk';
/* After the interface language changes: the texts that are not part of the conversation. */
export function relabelTalk() {
  if (!session) return;
  if (isOpen()) title();
  if ($('#empty')) showEmpty();
  ui();
}

/* ---------- Rendering ---------- */
const toEnd = () => { $('#chat').scrollTop = 1e9; };
function add(el) { const e = $('#empty'); if (e) e.remove(); $('#chat').appendChild(el); toEnd(); return el; }
function addUser(text, live) { const d = document.createElement('div'); d.className = 'msg user' + (live ? ' live' : ''); d.dir = 'auto'; d.lang = T.code; d.textContent = text; return add(d); }
/* Every word of a sentence that has a translation can be tapped. It is found in code, and its place in the sentence
   is all that the screen keeps: the tap looks the word up again, when the translation of the sentence may be there. */
function wrap(text) {
  let html = '', at = 0;
  for (const w of wordsToTap(getDict(), text)) {
    html += esc(text.slice(at, w.start)) + `<span class="w${w.quiet ? ' small' : ''}" data-at="${w.start}">${esc(w.text)}</span>`;
    at = w.end;
  }
  return html + esc(text.slice(at));
}
/* The tutor's sentences on the screen, by their element: { text, target, native, fix, box, state, ready }. text is the
   sentence, and target what is shown and said, "We say: ..." for a correction. native is its translation, once
   it is there; state is 'waiting', 'ready' or 'failed'; ready ends when the waiting does. */
const shown = new WeakMap();
function addTutor(sentences) {
  const box = document.createElement('div'); box.className = 'msg tutor';
  sentences.forEach(s => {
    const d = s.box = document.createElement('div'); d.className = 'sent' + (s.fix ? ' fix' : '');
    d.innerHTML = `<div class="line en ${S.en}" ${attrs(T)}><span class="t">${wrap(s.target)}</span><button class="ic" data-a="target" aria-label="${esc(t('talk.replay'))}">${icon('play')}</button><button class="ic" data-a="slow" aria-label="${esc(t('talk.slower'))}">${icon('slow')}</button></div>` +
      `<div class="line he ${S.he}" ${attrs(N)}><span class="t"></span><button class="ic" data-a="native" aria-label="${esc(t('talk.playNative'))}">${icon('play')}</button></div>`;
    shown.set(d, s); showNative(s);
    box.appendChild(d);
  });
  add(box);
}
/* The line under a sentence: its translation, or that it is on its way, or that it did not arrive. A hidden line
   that is still waiting gets letters of the same length, so nothing moves when the translation comes. */
function showNative(s) {
  const line = s.box.querySelector('.he'), text = line.querySelector('.t'), chat = $('#chat'), atEnd = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
  const hidden = line.classList.contains('hide') && !line.classList.contains('shown');
  text.textContent = s.state === 'ready' ? s.native : hidden ? s.target.replace(/[^\s]+/g, w => 'ם'.repeat(Math.ceil(w.length * .8))) : s.state === 'failed' ? t('talk.noTranslation') : '…';
  text.setAttribute('aria-hidden', hidden);
  line.querySelector('.ic').disabled = s.state !== 'ready';
  if (atEnd) toEnd();
}
$('#chat').addEventListener('click', e => {
  const sent = e.target.closest('.sent'), s = shown.get(sent), b = e.target.closest('.ic');
  if (b) {
    stopAudio();
    if (b.dataset.a === 'native') play(s.native, 'native');
    else play(sent.dataset.say || s.target, 'target', b.dataset.a === 'slow');
    return;
  }
  const l = e.target.closest('.line');
  if (!l || !s) return;
  const native = l.classList.contains('he');
  /* A hidden subtitle is revealed by tapping it (spec 5.6), and a translation that did not arrive is asked for again. */
  if (l.classList.contains('hide') && !l.classList.contains('shown')) { l.classList.add('shown'); if (native) { showNative(s); if (s.state === 'failed') translate([s]); } return; }
  if (native) { if (s.state === 'failed') translate([s]); return; }
  const w = e.target.closest('.w');
  if (!w) return;
  const at = +w.dataset.at, look = () => wordsToTap(getDict(), s.target, s.native).find(x => x.start === at), open = session;
  openWord({
    word: look(), example: s.text,
    /* A word with several meanings: the translation of the sentence tells which one it is, so it may be worth a short wait. */
    async look() { if (look().others && s.state === 'waiting') await Promise.race([s.ready, new Promise(r => setTimeout(r, PATIENCE))]); return look(); },
    ask: () => translator.word(s.text, look().text),
  }, entry => open && open.flagged.set(entry.id, entry));
});
/* DEFAULT: how long a tapped word waits for the translation of its sentence, in milliseconds. */
const PATIENCE = 2500;
/* The translations come after the sentences, in a request of their own (translate.js), while the tutor speaks. */
let translator = null;
const newTranslator = () => createTranslator(pack, { dict: getDict, ask: (system, messages) => ai.complete(system, messages, { steady: true }) });
function translate(sentences) {
  const from = translator;
  sentences.forEach(s => { s.state = 'waiting'; showNative(s); });
  const ready = from.sentences(sentences.map(s => s.text)).catch(e => { console.warn('No translation', e); return []; }).then(found => {
    sentences.forEach((s, i) => {
      s.state = found[i] ? 'ready' : 'failed';
      if (found[i]) s.native = s.fix ? weSay(pack, N, found[i]) : found[i];
      showNative(s);
    });
  });
  sentences.forEach(s => { s.ready = ready; });
}

/* ---------- Talking with the tutor ---------- */
async function profile() {
  return { level: S.level, words: byNewest().reverse().map(r => ({ w: r.text, m: r.meaning })), weakSpots: (await weakSpots()).map(n => n.note) };
}
function ui() {
  const m = rec && rec.mode, busy = isBusy();
  document.body.dataset.mic = m === 'talk' ? 'rec' : m === 'say' ? 'say' : busy ? 'busy' : '';
  $('#mic').classList.toggle('rec', m === 'talk');
  label($('#mic'), t(m === 'talk' ? 'talk.send' : busy ? 'talk.thinking' : 'talk.talk'));
  $('#say').classList.toggle('rec', m === 'say');
  label($('#say'), t(m === 'say' ? 'talk.sayDone' : 'talk.say'));
  $('#mic').disabled = busy || m === 'say';
  $('#say').disabled = busy || m === 'talk';
  $('#end').disabled = busy || !!m;
  const go = $('#go'); if (go) go.disabled = busy || !!m;
  /* On the first card the learner chooses who begins, so it is nobody's turn yet. */
  yourTurn(!!session && isOpen() && !busy && !m && !$('#empty'), spoken);
}
/* Runs a piece of work for the current session, so its buttons wait for it. A problem is shown
   only if the session is still open. */
async function run(task, id = talkId) {
  working.push(id); ui();
  try { await task(); }
  catch (e) { if (id === talkId) { toast(e.message); setStatus(t('talk.stopped', { e: e.message })); } }
  working.splice(working.indexOf(id), 1); ui();
}
/* Three dots while the tutor thinks. The Start card steps aside for them, and comes back after a problem. */
function thinking() {
  const card = $('#empty'), dots = document.createElement('div');
  dots.className = 'msg wait'; dots.setAttribute('aria-hidden', 'true'); dots.innerHTML = '<i></i><i></i><i></i>';
  if (card) card.hidden = true;
  $('#chat').appendChild(dots); toEnd();
  return () => { dots.remove(); if (card) card.hidden = false; };
}
/* Sends the conversation to the tutor, then shows and speaks its reply. */
async function askTutor(id) {
  setStatus(t('talk.asking', { ai: ai.name() })); const t0 = Date.now();
  const done = thinking();
  let text;
  try { text = await ai.complete(tutorPrompt(pack, await profile(), S, mode), withReminder(recentMessages(pack, msgs), S)); }
  finally { done(); }
  if (id !== talkId) return; // the session ended while the tutor was answering
  const said = learnerSaid(msgs.slice(-1));
  const reply = checkFix(parseReply(pack, text), said[0], (words, part) => hasText({ hearing: pack.drills.hearing }, T.code, words, part));
  setStatus(t('talk.replied', { ai: ai.label(), s: ((Date.now() - t0) / 1000).toFixed(1) }));
  msgs.push({ role: 'assistant', content: replyToHistory(reply) });
  saveUnknown(reply.struggled, askedAndFixed(pack, msgs.slice(-2)), session);
  if (!isOpen()) return;
  const sentences = reply.sentences.map(text => ({ text, target: text, native: '', state: 'waiting' }));
  if (reply.fix) sentences.unshift({ text: reply.fix, target: weSay(pack, T, reply.fix), native: '', state: 'waiting', fix: true });
  addTutor(sentences); translate(sentences); spoken = playAll(sentences.map(s => s.target));
}
/* Words the AI says the learner did not know, from the conversation or its summary. They are saved
   only when the code finds them in the dictionary, and finds the reason in what was said. */
function saveUnknown(words, reasons, s) {
  words.forEach(x => {
    const e = findEntry(getDict(), x.w, x.m);
    if (!e || (e.pos === 'verb' && pack.tutor.helpers.test(stripLabel(e.text))) || !notKnown(getDict(), e, x.w, reasons)) return;
    flag(e, { meaning: meaning(e), source: 'model-detected' }); s.flagged.set(e.id, e);
  });
}
function toggle(kind) {
  if (isBusy()) return;
  if (!canListen) return toast(t('common.noMic'));
  if (!ai.hasKey()) return needKey();
  if (rec) { rec.stop(); return; }
  stopAudio();
  if (kind === 'talk') liveEl = addUser('…', true);
  else {
    liveEl = document.createElement('div'); liveEl.className = 'msg say live';
    liveEl.innerHTML = `<p class="note">${esc(t('talk.sayPrompt', { done: t('talk.sayDone') }))}</p><p class="he-live" ${attrs(N)}>…</p>`;
    add(liveEl);
  }
  const id = talkId;
  try {
    rec = listen(kind === 'say' ? N : T, {
      onText: text => { showHeard(liveEl.querySelector('.he-live') || liveEl, text, '…'); toEnd(); },
      onError: toast,
      onEnd: heard => { rec = null; if (id !== talkId) return; run(() => kind === 'say' ? sayFlow(heard, id) : talkFlow(heard, id)); },
    });
    rec.mode = kind;
  } catch (e) { rec = null; liveEl.remove(); toast(e.message); }
  ui(); toEnd();
}
async function talkFlow(text, id) {
  if (!text) return liveEl.remove();
  liveEl.classList.remove('live');
  msgs.push({ role: 'user', content: text });
  session.turns++;
  try { await askTutor(id); }
  catch (e) { if (id === talkId) { msgs.pop(); session.turns--; } throw e; } // so the next try does not send the same words twice
}
async function sayFlow(he, id) {
  const c = liveEl;
  if (!he) return c.remove();
  c.classList.remove('live');
  c.querySelector('.note').textContent = t('talk.finding');
  let en;
  try { en = parsePhrase(await ai.complete(howDoISayPrompt(pack), [{ role: 'user', content: he }])); }
  catch (e) { c.remove(); throw e; }
  if (id !== talkId) return;
  /* The dictionary words inside the answer are saved as "can't say yet" (spec 5.9). */
  const found = wordsInPhrase(getDict(), en, he);
  found.forEach(e => { flag(e, { meaning: meaning(e), example: en, source: 'how-do-I-say-it' }); session.flagged.set(e.id, e); });
  /* An answer that is one word on its own may need a respelling for the voice. */
  const say = spokenWord(en, link(en, he));
  const note = found.length ? t('talk.savedList', { list: found.map(e => e.text).join(', ') }) : t('talk.nothingSaved');
  c.innerHTML = `<p class="he-live" ${attrs(N)}>${esc(he)}</p><div class="sent" data-say="${esc(say)}"><div class="line en" ${attrs(T)}><span class="t big">${esc(en)}</span><button class="ic" data-a="target" aria-label="${esc(t('talk.playPhrase'))}">${icon('play')}</button><button class="ic" data-a="slow" aria-label="${esc(t('talk.slower'))}">${icon('slow')}</button></div></div><p class="note">${esc(note + ' ' + t('talk.nowSay'))}</p>`;
  toEnd(); spoken = play(say, 'target');
}
/* Starting a session (spec 5.3): the tutor opens, using the learner profile. */
function start() {
  if (isBusy() || rec) return;
  if (!ai.hasKey()) return needKey();
  stopAudio();
  const id = talkId;
  /* With the time of day, so the tutor does not say "Good morning" at night. */
  const h = new Date().getHours(), when = h >= 5 && h < 12 ? 'in the morning' : h >= 12 && h < 18 ? 'in the afternoon' : h >= 18 && h < 22 ? 'in the evening' : 'late in the evening';
  msgs.push({ role: 'user', content: `(The learner has just opened the app ${when} and is waiting for you.) ` + (mode === 'guide' ? pack.guide.opener : pack.tutor.opener) });
  run(async () => { try { await askTutor(id); } catch (e) { if (id === talkId) msgs.pop(); throw e; } });
}
$('#mic').onclick = () => toggle('talk');
$('#say').onclick = () => toggle('say');

/* ---------- End of session (spec 5.13) ----------
   A short summary of new words and things to work on. The AI writes weak-spot notes (spec 8),
   which are kept; the transcript is then discarded. Leaving always works: if the summary cannot
   be written (no internet, a problem with the AI), the words are already saved and the app goes
   home with a message. */
export function endTalk(goHome) {
  stopAudio();
  if (rec) { rec.cancel(); rec = null; if (liveEl) liveEl.remove(); }
  const s = session, history = msgs;
  session = null; msgs = [];
  const endId = ++talkId;
  ui();
  if (!s || !s.turns || !ai.hasKey()) return goHome();
  /* The summary is written while the conversation stays on screen, its buttons waiting. Tapping
     back meanwhile goes home at once; the summary still arrives there, but never over a new
     conversation or Drills. */
  const stillHere = () => endId === talkId;
  setStatus(t('talk.summarizing'));
  run(async () => {
    try {
      const sum = parseSummary(await ai.complete(summaryPrompt(pack, S), [{ role: 'user', content: transcriptText(pack, history) }]));
      const now = Date.now();
      await store.putNotes(sum.weakSpots.map(w => ({ id: 'n' + now + Math.random().toString(36).slice(2, 6), note: w.note, kind: w.kind, created: now, modified: now })));
      await store.trimNotes(MAX_NOTES);
      const { asked, fixed } = askedAndFixed(pack, history);
      saveUnknown(sum.words, { asked, fixed: fixed.concat(sum.corrections) }, s);
      if (stillHere() || document.body.dataset.view === 'home') { showSummary(sum, [...s.flagged.values()]); setStatus(t('talk.ended')); }
    } catch (e) {
      if (stillHere()) { toast(e.message); setStatus(t('talk.stopped', { e: e.message })); }
    } finally {
      if (stillHere() && isOpen()) goHome();
    }
  }, endId);
}
/* DEFAULT: how many weak-spot notes are kept; the oldest are dropped. */
export const MAX_NOTES = 30;

function showSummary(sum, words) {
  const list = (title, items) => items.length ? `<h3>${esc(title)}</h3><ul>${items.join('')}</ul>` : '';
  $('#sum').innerHTML = `<h2>${esc(t('sum.title'))}</h2>` +
    (sum.summary ? `<p ${attrs(T)}>${esc(sum.summary)}</p>` : '') +
    list(t('sum.words'), words.map(e => `<li><b ${attrs(T)}>${esc(e.text)}</b> <span ${attrs(N)}>${esc(meaning(e))}</span></li>`)) +
    list(t('sum.better'), sum.corrections.map(c => `<li ${attrs(T)}><s>${esc(c.said)}</s><br><b>${esc(c.better)}</b></li>`)) +
    list(t('sum.work'), sum.weakSpots.map(w => `<li><span ${attrs(T)}>${esc(w.note)}</span> <small class="sc">(${esc(t(w.kind === 'speaking' ? 'sum.speaking' : 'sum.understanding'))})</small></li>`)) +
    `<button class="close" onclick="this.closest('dialog').close()">${esc(t('sum.done'))}</button>`;
  $('#sum').showModal();
  $('#sum').scrollTop = 0; // the browser scrolls to the button at the end
}
