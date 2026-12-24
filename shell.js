/* What every screen shares: settings, messages to the user, the services (AI, voices), the
   dictionary and My words. The screens (talk.js, drill-screen.js) and app.js import from here. */
import pack from './packs/en-he/pack.js';
import { createAI, createSpeech } from './services.js';
import { buildIndex, findEntry, meaningOf, spokenWord } from './dictionary.js';
import * as Words from './words.js';
import * as store from './store.js';
import { isListed } from './drill-data.js';
import { isOpen } from './weak-spots.js';
import { normalize, stripLabel } from './answers.js';
import { t, setUiLang, setLanguages, applyStrings } from './strings.js';
import { showLook } from './looks.js';

export { pack };
export const $ = s => document.querySelector(s);
export const ld = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
export const sv = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
/* The lang and dir attributes for content in one of the pack's languages, given its code ('en') or
   the pack language itself, so it keeps its own direction inside the interface. */
export const attrs = lang => { const L = typeof lang === 'string' ? langOf(lang) : lang; return `lang="${L.code}" dir="${L.dir}"`; };
/* The pack language with this code. */
export const langOf = code => code === pack.target.code ? pack.target : pack.native;
export const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- Settings (spec 9) ----------
   en, he: subtitles for the target and native language, 'show' or 'hide' (a hidden line is
   revealed by tapping it; spec 5.6). corrections: 'live' (as we go), 'end' or 'off' (spec 5.10).
   level: DEFAULT (not in the spec): a starting level the tutor uses until it knows the learner.
   ui: the interface language, 'en' or 'he' (spec 9; English by default). voice: the tutor's
   Phonon voice, a name from pack.target.voices, or '' for the model's default voice.
   look: how the app looks, one of LOOKS (looks.js). v: the version of these settings. */
const saved = ld('sp2_s', {});
export const S = Object.assign({ pv: 'groq', rk: '', gm: '', gk: '', model: 'gemini-3.8-flash', level: 'intermediate', en: 'show', he: 'hide', speed: '1', rateBy: 'phonon', corrections: 'live', ui: 'en', voice: '', look: 'tides' }, saved);
if (/2\.5/.test(S.model)) S.model = 'gemini-3.8-flash';
/* The first demo stored subtitles as on / tap / hidden. */
for (const k of ['en', 'he']) if (!['show', 'hide'].includes(S[k])) S[k] = S[k] === 'on' ? 'show' : 'hide';
/* Since version 2 the translation is hidden until it is tapped (the owner's decision). Older settings, also from a
   backup, say "show" only because that was the default, so that is not kept. */
export const isOld = settings => !(settings.v >= 2);
if (isOld(S)) Object.assign(S, { he: 'hide', v: 2 });
export const saveSettings = changes => { Object.assign(S, changes); sv('sp2_s', S); };

/* ---------- Interface language (spec 3.2, Localized UI) ---------- */
setLanguages(pack.target.code, pack.native.code);
export function applyUiLang() { setUiLang(S.ui); applyStrings(); }
applyUiLang();
S.look = showLook(S.look);

/* ---------- Small pieces of the screens ----------
   The looks draw the icons (looks/base.css): play, slow, mic, next and so on. */
export const icon = k => `<i class="i ${k}"></i>`;
/* A microphone button. Its text is changed with label(), so the drawing in it stays. */
export const micButton = (id, text, cls = '') => `<button class="mic ${cls}" id="${id}"><span class="knob">${icon('mic')}<i class="vu"></i></span><span class="lb">${esc(text)}</span></button>`;
export const label = (button, text) => { button.querySelector('.lb').textContent = text; };
/* What the learner says, while the microphone listens. The browser sends the whole text again and again, each time
   with a few more words, and it may correct the ones before. So every word has its own element: a new word comes in
   with the effect of the look (.heard in looks/<look>.css), and the words that were already there stay still. */
let lastIn = 0; // when the newest word comes in
export function showHeard(el, text, empty = '') {
  const words = text.split(/\s+/).filter(Boolean), shown = el.children, now = performance.now();
  if (!words.length || !shown.length) el.textContent = words.length ? '' : empty;
  while (shown.length > words.length) { el.lastChild.remove(); el.lastChild.remove(); } // a word, and the space before it
  words.forEach((word, i) => {
    if (shown[i]) { if (shown[i].textContent !== word) shown[i].textContent = word; return; }
    const w = document.createElement('span');
    w.className = 'heard'; w.textContent = word;
    /* Words that are heard together come in one after the other, but never more than half a second late. */
    lastIn = Math.min(Math.max(now, lastIn + 70), now + 500);
    w.style.animationDelay = Math.round(lastIn - now) + 'ms';
    w.onanimationend = () => w.removeAttribute('class'); // or it would come in again when the look changes
    el.append(...(i ? [' ', w] : [w]));
  });
}

export const setStatus = text => { const el = $('#st'); if (el) el.textContent = text; };
/* A short message over the screen: red for problems, green with good: true.
   The message is a popover where the browser supports it, so it shows above an open dialog
   (Settings) instead of behind it. */
export function toast(m, { good = false } = {}) {
  const el = $('#toast');
  el.textContent = m; el.className = good ? 'good' : ''; el.hidden = false;
  if (el.showPopover) try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } catch (e) {}
  clearTimeout(toast.timer);
  toast.timer = setTimeout(hideToast, 5000);
}
export function hideToast() {
  const el = $('#toast');
  el.hidden = true;
  if (el.hidePopover) try { el.hidePopover(); } catch (e) {}
}
export function needKey() { $('#sb').click(); toast(t('common.needKey')); }

/* ---------- Services ---------- */
export const ai = createAI(() => S);
/* body[data-voice] says whose sentence is being played, "target" or "native", so a look can move with it. */
let lastVoice = 0; // when the last sentence started to play
const sound = who => { document.body.dataset.voice = who; if (who) lastVoice = performance.now(); };
export const speech = createSpeech({ settings: () => S, status: setStatus, toast, sound, target: pack.target, voices: pack.target.voices });

/* side is 'target' or 'native'. slow plays the target language more slowly (spec 5.6). */
let seq = 0;
export function stopAudio() { seq++; speech.stop(); }
export const play = (text, side, slow) => speech.speak(text, pack[side], { slow });
/* Plays the tutor's sentences one after another. All of them start generating at once, so the
   next one is ready when the one before it ends (spec 3.2, Streaming by sentence). */
export async function playAll(texts) {
  const id = ++seq;
  speech.prepare(texts, pack.target);
  for (const text of texts) { if (id !== seq) return; await play(text, 'target'); }
}

/* ---------- Whose turn it is ----------
   body[data-turn] is "yes" while the app waits for the learner to speak, and then every look makes the microphone
   button stand out. after: the sound that comes first, such as the tutor's words. The turn begins when it has ended.
   A voice that does not come, for example because it is still being downloaded, is not waited for. */
let turns = 0;
export async function yourTurn(yes, after) {
  const id = ++turns, from = performance.now(), tell = () => { if (id === turns) document.body.dataset.turn = yes ? 'yes' : ''; };
  if (!yes || !after) return tell();
  document.body.dataset.turn = '';
  await Promise.race([after, new Promise(r => setTimeout(() => { if (lastVoice < from) r(); }, VOICE_WAIT))]);
  tell();
}
/* DEFAULT: how long the turn waits for a voice to start, in milliseconds. */
const VOICE_WAIT = 6000;

/* ---------- Dictionary ---------- */
let dict = null;
export const getDict = () => dict;
/* The raw dictionary files and sentences, for Drills. */
export const data = {};
export const dictReady = Promise.all([
  ...[pack.target.code, pack.native.code].map(c => fetch(pack.drills.dictionaries[c]).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })),
  fetch(pack.drills.sentences).then(r => r.ok ? r.json() : null).catch(() => null),
]).then(([tg, nt, sn]) => { data.target = tg; data.native = nt; data.sentences = sn; dict = buildIndex(tg, nt, pack); })
  .catch(e => { console.warn('Dictionary not loaded', e); toast(t('store.noDict')); });
export const link = (form, meaning) => findEntry(dict, form, meaning);
export const meaning = entry => meaningOf(dict, entry);
/* Plays a saved word (a My words record). */
export const playWord = r => { stopAudio(); play(spokenWord(r.text, dict && dict.byId.get(r.entry)), 'target'); };

/* ---------- My words: saved on the device with scores (spec 8) ----------
   Only dictionary entries are saved (spec 3.2); anything else is shown in the chat only. */
export const W = new Map(); // id -> record, including words only practiced in Drills
/* My words lists the flagged words and weak spots (spec 6), newest first. */
export const byNewest = () => [...W.values()].filter(isListed).sort((a, b) => b.modified - a.modified);
export const countWords = () => { const b = $('#wb'), n = byNewest().length; if (!b) return; b.innerHTML = `${icon('star')}<span>${esc(t('words.title'))}</span> <b>${n}</b>`; b.setAttribute('aria-label', t('app.words', { n })); };
countWords();
/* Loads the saved words, and carries over the first demo's list (kept in localStorage) once.
   Words saved before only dictionary words were kept are removed. */
export const wordsReady = (async () => {
  const all = await store.allWords();
  all.filter(r => r.entry).forEach(r => W.set(r.id, r));
  const gone = all.filter(r => !r.entry).map(r => r.id);
  if (gone.length) await store.deleteWords(gone);
  const old = ld('sp_w', null);
  if (old) {
    await dictReady;
    const moved = Words.fromOldList(old, link, pack.target.code).filter(r => !W.has(r.id));
    await store.putWords(moved);
    moved.forEach(r => W.set(r.id, r));
    try { localStorage.removeItem('sp_w'); } catch (e) {}
  }
  if (!(await store.available())) toast(t('store.private'));
  countWords();
})().catch(e => { console.error(e); toast(t('store.loadFailed', { e: e.message })); });

/* Saves a dictionary entry to My words. info = { meaning, example, source }. */
export async function flag(entry, info) {
  await wordsReady;
  const id = Words.wordId(entry.text, entry);
  const r = Words.flag(W.get(id), Object.assign({ text: entry.text, entry, lang: pack.target.code }, info), Date.now());
  await saveWords([r]);
  return r;
}
/* Saves My words records, in one database write (for example the words of a sentence drill). */
export async function saveWords(rs) {
  if (!rs.length) return;
  for (const r of rs) W.set(r.id, r);
  countWords();
  try { await store.putWords(rs); } catch (e) { toast(t('store.saveFailed', { e: e.message })); }
  keepData();
}
/* Once there is progress worth keeping, asks the browser not to clear this site's data when space
   runs low (spec 12, risk 10: iPhone can clear data after a week of non-use). Chrome and Safari
   decide by themselves, mostly by whether the app is installed; Firefox may ask the learner. */
let askedToKeep = false;
function keepData() {
  if (askedToKeep || !navigator.storage || !navigator.storage.persist) return;
  askedToKeep = true;
  navigator.storage.persisted().then(yes => yes || navigator.storage.persist()).catch(() => {});
}

/* Tapping a word (spec 5.8, 6.6): asks "Show its translation?" first. On yes, it shows the translation from the
   dictionary, found in code, and saves the word for practice. The AI is asked only about a word that is not in
   the dictionary: then the window says so, and nothing is saved.
   info = { word: an item of wordsToTap (dictionary.js), look(): the same item, once the translation of the sentence
   is there to tell its meanings apart, ask(): the AI's translation of the word, example: the sentence }.
   onFlag(entry) is called once saved. */
export function openWord(info, onFlag) {
  const box = $('#wd'), { word } = info;
  box.innerHTML = `<h3 ${attrs(pack.target)}>${esc(word.whole || word.text)}</h3><p class="note">${esc(t(word.entry ? 'word.ask' : 'word.askOnly'))}</p><div class="btns"><button class="pill yes" id="wy">${esc(t('word.show'))}</button><button class="pill" id="wnx">${esc(t('word.notNow'))}</button></div>`;
  $('#wnx').onclick = () => box.close();
  $('#wy').onclick = () => reveal(info, onFlag).catch(e => { if (box.open) toast(e.message); });
  box.showModal();
}
async function reveal(info, onFlag) {
  const box = $('#wd'), mine = box.firstChild, open = () => box.open && box.contains(mine);
  /* The word as written, its translation in big letters, and what there is to say about it. */
  const show = (word, big, lines) => {
    const { entry, whole } = word, name = whole || word.text;
    box.replaceChildren(mine);
    mine.insertAdjacentHTML('afterend', (big ? `<p ${attrs(pack.native)} class="mean">${esc(big)}</p>` : '') + lines.map(x => `<p class="note">${x}</p>`).join('') +
      `<button class="pill" id="wp">${icon('play')}${esc(t('common.hear'))}</button><button class="close" onclick="this.closest('dialog').close()">${esc(t('common.close'))}</button>`);
    $('#wp').onclick = () => { stopAudio(); play(whole ? spokenWord(stripLabel(entry.text).replace(/^to /, ''), entry) : spokenWord(name, entry), 'target'); };
  };
  $('#wy').disabled = true;
  const word = await info.look(), { entry } = word;
  if (!open()) return;
  if (entry) {
    const own = stripLabel(meaningOf(dict, entry)), lines = [], native = m => `<span ${attrs(pack.native)}>${esc(m)}</span>`;
    /* "sounds" is "to sound" in the dictionary, and "heavier" is "heavy" = כָּבֵד. */
    if (normalize(stripLabel(entry.text)) !== normalize(word.text)) lines.push(`${esc(t('word.inDict'))} <b ${attrs(pack.target)}>${esc(entry.text)}</b>` + (word.meaning.includes(own) && word.meaning !== own ? ` = ${native(own)}` : ''));
    if (word.others) lines.push(`${esc(t('word.others'))} ${native(word.others.join(', '))}`);
    show(word, word.meaning, [...lines, esc(t('word.saved'))]);
    flag(entry, { meaning: meaningOf(dict, entry), example: info.example, source: 'tapped' });
    if (onFlag) onFlag(entry);
  } else if (!word.unknown) show(word, word.meaning, [esc(t(word.helper ? 'word.helper' : word.none ? 'word.none' : 'word.small'))]);
  else {
    show(word, '…', [esc(t('word.notInDict'))]);
    const meaning = await info.ask().catch(e => { if (open()) toast(e.message); return ''; });
    if (open()) $('#wd .mean').textContent = meaning || t('word.failed');
  }
}

/* ---------- Weak spots (spec 8), oldest first ----------
   The notes the tutor writes after each session, and the grammar missed in Drills (weak-spots.js)
   until it is fixed. */
export async function weakSpots() { return (await store.allNotes()).filter(isOpen).sort((a, b) => a.modified - b.modified); }
