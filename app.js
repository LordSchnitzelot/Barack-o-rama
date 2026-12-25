/* The app's entry: the home screen with its three modes (spec 4), Settings (spec 9) and My words.
   The screens live in talk.js (Chat and Guide) and drill-screen.js (Drills); what they share
   lives in shell.js. */
import { $, esc, attrs, icon, S, isOld, saveSettings, speech, stopAudio, playWord, ai, wordsReady, byNewest, W, pack, toast, hideToast, applyUiLang, countWords, setStatus, weakSpots } from './shell.js';
import { t } from './strings.js';
import { LOOKS, isLook, showLook, picture } from './looks.js';
import * as Words from './words.js';
import * as Backup from './backup.js';
import { MODES } from './drills.js';
import * as store from './store.js';
import { openTalk, endTalk, relabelTalk, MAX_NOTES } from './talk.js';
import { openDrills, closeDrills, clearDrills, relabelDrills } from './drill-screen.js';

speech.load();

/* ---------- Moving between screens ---------- */
/* Where the browser can (View Transitions), the old screen and the new one move together, each look in its own way:
   ::view-transition in looks/<look>.css. <html data-move> says which way: in, or out, back to the home screen.
   Without it, and behind an open window, the new screen is just there. */
const html = document.documentElement;
let moves = null, leaving = false; // leaving: the old screen is still there, until the browser has its picture
function move(way, change) {
  if (!document.startViewTransition || document.querySelector('dialog[open]') || matchMedia('(prefers-reduced-motion:reduce)').matches) return change();
  html.dataset.move = way; leaving = true;
  const moving = document.startViewTransition(() => { leaving = false; change(); }), end = () => { if (moves === moving) { moves = null; delete html.dataset.move; } };
  moves = moving;
  moving.ready.catch(() => {}); // the browser may skip the movement, for example when the app is not in sight
  moving.finished.then(end, end);
}
/* A moving screen is only a picture, so the page itself gets the tap. It ends the movement and goes to what is there. */
html.addEventListener('click', e => {
  if (!moves || e.target !== html) return;
  moves.skipTransition();
  const at = document.elementFromPoint(e.clientX, e.clientY), button = at && at.closest('button');
  if (button) button.click();
});
/* A button moves when it is pressed (looks/<look>.css), so a finger at its edge may not be on it any more when it is
   lifted. The tap still belongs to the button that was pressed. DEFAULT: this far from it, in pixels. */
const EDGE = 16;
let pressed = null;
addEventListener('pointerdown', e => { pressed = e.target.closest('button'); }, true);
addEventListener('click', e => {
  const stop = () => { e.stopPropagation(); e.preventDefault(); };
  if (leaving) return stop();
  if (!pressed || !e.detail || pressed.contains(e.target)) return; // no detail: not from a finger
  const box = pressed.getBoundingClientRect();
  if (!box.width || e.clientX < box.left - EDGE || e.clientX > box.right + EDGE || e.clientY < box.top - EDGE || e.clientY > box.bottom + EDGE) return;
  stop(); pressed.click();
}, true);
const TITLES = { home: 'app.title', drills: 'drills.title' }; // the conversation screen names itself Chat or Guide
function show(view) {
  document.body.dataset.view = view;
  if (TITLES[view]) $('#title').textContent = t(TITLES[view]);
  /* My words and Settings: at the end of the home screen, and at the top of the others. */
  $(view === 'home' ? '#home' : 'header').append($('#tools'));
}
function goHome() { closeDrills(); move('out', () => { clearDrills(); show('home'); }); }
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => move('in', () => {
  const m = b.dataset.go;
  if (m === 'drills') { show('drills'); openDrills(); }
  else { show('talk'); openTalk(m); }
}));
$('#back').onclick = () => document.body.dataset.view === 'talk' ? endTalk(goHome) : goHome();
$('#end').onclick = () => endTalk(goHome);
show('home');

/* ---------- My words ---------- */
const T = pack.target, N = pack.native;
const dots = rec => { const n = Words.score(rec); return '●'.repeat(n) + '○'.repeat(Words.MAX_SCORE - n); };
const scoreHtml = rec => `<span aria-label="${esc(t('words.of', { n: Words.score(rec), max: Words.MAX_SCORE }))}">${dots(rec)}</span>`;
$('#wb').onclick = async () => {
  await wordsReady;
  const list = byNewest();
  /* Weak spots (spec 6, 8): the grammar missed in Drills, and the tutor's notes, newest first. */
  const spots = (await weakSpots().catch(() => [])).reverse(), grammar = spots.filter(n => n.grammar), notes = spots.filter(n => !n.grammar);
  const both = g => g.kind === 'speaking' ? `<br><small ${attrs(T)}><s>${esc(g.said)}</s> → ${esc(g.better)}</small>` : '';
  const section = (title, help, items) => items.length ? `<h3>${esc(title)}</h3>${help ? `<p class="note">${esc(help)}</p>` : ''}<ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>` : '';
  $('#wl').innerHTML = section(t('words.grammar'), t('words.grammarHelp'), grammar.map(g => `${esc(t('grammar.' + g.grammar))} <small class="sc">(${esc(t(g.kind === 'speaking' ? 'sum.speaking' : 'sum.understanding'))})</small>${both(g)}`)) +
    section(t('words.notes'), '', notes.map(n => `<span ${attrs(T)}>${esc(n.note)}</span>`)) +
    `<h3>${esc(t('words.title'))}</h3>` + (list.length
    ? `<p class="note">${esc(t('words.help'))}</p>` +
      list.map(x => `<div class="row"><span><b ${attrs(T)}>${esc(x.text)}</b><br><small ${attrs(N)}>${esc(x.meaning)}</small><br><small class="sc">${esc(t('words.understands'))} ${scoreHtml(x.understand)} · ${esc(t('words.canSay'))} ${scoreHtml(x.say)}</small></span><button class="ic" data-id="${esc(x.id)}" aria-label="${esc(t('words.hear', { w: x.text }))}">${icon('play')}</button></div>`).join('')
    : `<p class="note">${esc(t('words.empty'))}</p>`) +
    `<button class="close" onclick="this.closest('dialog').close()">${esc(t('common.close'))}</button>`;
  $('#wl').querySelectorAll('.ic').forEach(b => b.onclick = () => playWord(W.get(b.dataset.id)));
  $('#wl').showModal();
  $('#wl').scrollTop = 0; // the browser scrolls to the first button, past the notes
};

/* ---------- Settings (spec 9) ---------- */
const FIELDS = { ui: 'ui', pv: 'pv', rk: 'rk', gm: 'gm', gk: 'gk', mo: 'model', lv: 'level', se: 'en', sh: 'he', co: 'corrections', sp2: 'speed', vo: 'voice', rb: 'rateBy' };
/* The tutor voices: the model's own, then Phonon's American and British voices. */
function fillVoices() {
  const V = T.voices || { list: [] };
  const group = accent => V.list.filter(v => v.accent === accent)
    .map(v => `<option value="${esc(v.name)}">${esc(v.name)} · ${esc(t(v.gender === 'male' ? 'set.man' : 'set.woman'))}</option>`).join('');
  $('#vo').innerHTML = `<option value="">${esc(t('set.voiceDefault'))}</option>` +
    `<optgroup label="${esc(t('set.voiceUS'))}">${group('US')}</optgroup><optgroup label="${esc(t('set.voiceUK'))}">${group('UK')}</optgroup>`;
}
function fill() { for (const [id, k] of Object.entries(FIELDS)) $('#' + id).value = S[k]; $('#sp').value = S.speed; }
async function fillStats() {
  await wordsReady;
  $('#dstats').textContent = t('drills.stats', { n: await store.getMeta('drills', 0), words: W.size });
}
/* After the interface language changes: every screen's texts (spec 9, UI language). */
function relabel() {
  applyUiLang();
  setStatus('');
  show(document.body.dataset.view);
  countWords(); fillVoices(); fillLooks(); relabelTalk(); relabelDrills(); fillStats();
}
/* The look: a picture for each one. Tapping it changes the app at once, and it is kept without Save. */
function fillLooks() {
  $('#lk').innerHTML = Object.keys(LOOKS).map(id => `<label><input type="radio" name="look" value="${id}"${id === S.look ? ' checked' : ''}>${picture(id)}<span>${esc(t('look.' + id))}</span></label>`).join('');
}
$('#lk').onchange = e => saveSettings({ look: showLook(e.target.value) });
fillVoices(); fillLooks();
$('#sb').onclick = () => { fill(); fillStats(); $('#set').showModal(); };
$('#save').onclick = () => {
  const c = {};
  for (const [id, k] of Object.entries(FIELDS)) c[k] = $('#' + id).value.trim();
  c.model = c.model || S.model;
  applySettings(c); $('#set').close();
};
/* Saves changed settings and updates what depends on them: the look, the interface language and the voice. */
function applySettings(c) {
  const relang = c.ui && c.ui !== S.ui, relook = c.look && c.look !== S.look;
  saveSettings(c);
  if (relook) { showLook(S.look); fillLooks(); }
  if (relang) relabel();
  fill(); speech.load();
}
$('#sp').onchange = e => { saveSettings({ speed: e.target.value }); speech.load(); };
/* Plays a short sentence in the voice picked in the list, before it is saved. */
$('#vtry').onclick = () => { stopAudio(); speech.speak(T.voices.sample, T, { voice: $('#vo').value }); };
fill();
if (!ai.hasKey()) setTimeout(() => $('#sb').click(), 300);

/* ---------- Backup export and import (spec 8, 9) ---------- */
$('#bexp').onclick = async () => {
  try {
    const [words, notes, meta] = await Promise.all([store.allWords(), store.allNotes(), store.allMeta()]);
    const name = Backup.fileName();
    const file = new File([JSON.stringify(Backup.makeBackup({ words, notes, meta, settings: S }), null, 1)], name, { type: 'application/json' });
    /* An app opened from the iPhone home screen cannot download files, so it offers the share sheet
       ("Save to Files"). Everywhere else the file is downloaded. */
    if (standalone() && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); }
      catch (e) { if (e.name === 'AbortError') return; throw e; }
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    toast(t('backup.saved', { file: name }), { good: true });
  } catch (e) { toast(e.message); }
};
/* The settings from a backup that this version of Settings can show: a choice must be one of its
   list's options, and a typed value must be text. Anything else keeps its current value. */
function validSettings(incoming) {
  const out = {};
  for (const [id, k] of Object.entries(FIELDS)) {
    const v = incoming[k], el = $('#' + id);
    if (!(k in incoming) || typeof v !== 'string') continue; // readBackup already left out the API keys
    if (k === 'he' && isOld(incoming)) continue; // from before the translation was hidden (shell.js)
    if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) continue;
    out[k] = v;
  }
  if (MODES.includes(incoming.drillMode)) out.drillMode = incoming.drillMode; // chosen on the Drills screen
  if (isLook(incoming.look)) out.look = incoming.look; // chosen by its picture
  return out;
}
$('#bimp').onclick = () => $('#bfile').click();
$('#bfile').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const b = Backup.readBackup(await f.text());
    await wordsReady;
    const [allWords, allNotes, allMeta] = await Promise.all([store.allWords(), store.allNotes(), store.allMeta()]);
    const words = Backup.newer(allWords, b.words), notes = Backup.newer(allNotes, b.notes), meta = Backup.mergeMeta(allMeta, b.meta);
    await Promise.all([store.putWords(words), store.putNotes(notes), store.putMetas(meta)]);
    await store.trimNotes(MAX_NOTES);
    words.forEach(r => W.set(r.id, r));
    countWords();
    /* The settings come back too, except the API keys, which stay as they are on this device. */
    applySettings(validSettings(b.settings)); fillStats();
    /* An open Drills session would write its older progress back over the restored one, so it
       starts again from the Drills start card. */
    if (document.body.dataset.view === 'drills') { closeDrills({ save: false }); openDrills(); }
    toast(words.length || notes.length ? t('backup.restored', { words: words.length, notes: notes.length }) : t('backup.nothingNew'), { good: true });
  } catch (err) {
    if (!(err instanceof Backup.BackupError)) console.error(err);
    toast(err instanceof Backup.BackupError ? t('backup.' + err.code) : t('backup.failed', { e: err.message }));
  }
};

/* ---------- Installing to the home screen (spec 3.2, PWA) ---------- */
function standalone() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
function showInstall() { $('#iyes').hidden = !standalone(); $('#ino').hidden = standalone(); }
let installPrompt = null;
/* Chrome and Edge offer their own install prompt; it is kept so Settings can show an Install button. */
window.addEventListener('beforeinstallprompt', e => { installPrompt = e; $('#ibtnrow').hidden = false; });
window.addEventListener('appinstalled', () => { installPrompt = null; $('#ibtnrow').hidden = true; showInstall(); });
$('#ibtn').onclick = async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice.catch(() => {});
  installPrompt = null; $('#ibtnrow').hidden = true;
};
showInstall();

/* The service worker keeps a copy of the app's files, so it opens without a connection (Drills
   word practice then still works). It always asks the network first, so a new version on the
   site is used as soon as it is there. */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service worker not registered', e));
}
$('#toast').onclick = hideToast;
