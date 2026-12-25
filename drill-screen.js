/* The Drills screen (spec 6): spoken translation drills for words and sentences, both ways.
   drills.js chooses the drills and keeps the scores. Everything is checked in code, with no AI:
   answers.js says if an answer is right, and mistakes.js what is wrong in a sentence. Progress is
   saved in My words (drill-data.js), and grammar mistakes as weak spots (weak-spots.js).

   One drill: the learner answers by voice. A wrong answer is only called wrong, so they can say it
   again (speech recognition may have misheard them) or tap "Show the answer". Nothing is saved until
   they get it right, or move on from the shown answer. */
import * as D from './drills.js';
import * as DD from './drill-data.js';
import * as A from './answers.js';
import { addMistakes, addRight } from './weak-spots.js';
import { findMistakes } from './mistakes.js';
import { listen, canListen } from './services.js';
import { pack, langOf, $, esc, attrs, icon, label, showHeard, micButton, S, saveSettings, toast, stopAudio, play, dictReady, data as files, W, wordsReady, saveWords, flag, yourTurn } from './shell.js';
import { t, langName } from './strings.js';
import * as store from './store.js';

let data = null, session = null, rec = null;
/* The drill on screen: the words tapped for a hint, and the last answer that was not right:
   { heard, mistakes } (mistakes.js). */
let drill = null, hinted = [], last = null;
/* The session so far, for its last card. */
let tally = null;
/* What to practice (spec 6.1): Mixed by default; the last choice is remembered (S.drillMode). */
let mode = 'mixed';
const box = () => $('#drills');
const side = lang => lang === pack.target.code ? 'target' : 'native';
/* What is happening, for the looks (looks.js): the state of the drill, the side of the language on its card, and if it
   is the learner's turn to speak. after: the sound to be heard first. */
const SPEAK = ['new', 'ask', 'wrong', 'maybe'];
function stage(state, ask, after) { const d = document.body.dataset; d.drill = state; if (ask !== undefined) d.ask = ask; yourTurn(SPEAK.includes(state), after); }

/* ---------- Start and end ---------- */
export async function openDrills() {
  stopAudio(); session = null; visit++;
  mode = D.MODES.includes(S.drillMode) ? S.drillMode : 'mixed';
  stage('', '');
  box().innerHTML = `<div class="card first"><p class="lead">${esc(t('drills.intro'))}</p>
    <div><label for="dm">${esc(t('drills.what'))}</label><select id="dm">${D.MODES.map(k => `<option value="${k}"${k === mode ? ' selected' : ''}>${esc(t('drills.' + k))}</option>`).join('')}</select></div>
    <button class="main" id="dgo">${esc(t('drills.start'))}${icon('next')}</button></div>`;
  $('#dm').onchange = e => { mode = e.target.value; saveSettings({ drillMode: mode }); };
  $('#dgo').onclick = start;
}
/* A recording still running is thrown away, so it cannot answer a drill that is gone. */
function dropRec() { if (rec) { rec.cancel(); rec = null; } }
/* Leaving in the middle: a drill whose answer was already shown counts as not known.
   save: false leaves it out (a restored backup must not be overwritten).
   It ends at once, and stays on the screen until clearDrills, so that it can be seen moving away. */
export function closeDrills({ save = true } = {}) {
  stopAudio(); dropRec();
  if (save && drill && drill.shown) settle(false);
  session = null; drill = null; visit++;
}
export function clearDrills() { stage('', ''); box().innerHTML = ''; }
/* After the interface language changes: redraws the start card (a drill in progress keeps its texts
   until the next drill). */
export function relabelDrills() { if (!session && document.body.dataset.view === 'drills' && $('#dgo')) openDrills(); }

let visit = 0; // a new number each time the learner comes or leaves
async function start() {
  const card = box().firstElementChild, here = visit;
  await dictReady; await wordsReady;
  const count = await store.getMeta('drills', 0), asked = await store.getMeta('asked', {});
  if (here !== visit || !card.isConnected) return; // the learner left, or tapped twice, while the dictionary was loading
  if (!files.target) return toast(t('drills.noDict'));
  if (!data) data = DD.toDrillsData(files, pack.drills.hearing);
  const profile = DD.progressFromWords(data, [...W.values()], count, asked);
  /* Drills start at the learner's level from Settings (D.PLACEMENT): more common words are assumed known. */
  session = D.startSession(data, profile, { mode, placement: D.PLACEMENT[S.level] ?? D.PLACEMENT.intermediate });
  tally = { right: 0, total: 0, learned: 0, skipped: 0, words: new Map(), grammar: new Set() };
  next();
}
function next() {
  stopAudio(); dropRec();
  if (!session) return;
  drill = D.nextDrill(session); hinted = []; last = null;
  if (!drill) return finish();
  drill.intro ? showIntro() : showDrill();
}
/* The last card: the score, and what to work on. */
function finish() {
  const list = (title, items) => items.length ? `<p class="note">${esc(title)}</p><p>${items.join(', ')}</p>` : '';
  const counts = [tally.learned && t('drills.learned', { n: tally.learned }), tally.skipped && t('drills.skipped', { n: tally.skipped })].filter(Boolean);
  stage('', '');
  box().innerHTML = `<div class="card last"><h2>${esc(t('drills.done'))}</h2>
    ${tally.total ? `<p class="verdict ok score">${esc(t('drills.score', { right: tally.right, total: tally.total }))}</p>` : ''}
    ${counts.length ? `<p class="note">${esc(counts.join(' · '))}</p>` : ''}
    ${list(t('drills.again'), [...tally.words.values()].map(w => `<span ${attrs(data.target)}>${esc(w)}</span>`))}
    ${list(t('drills.grammar'), [...tally.grammar].map(k => esc(t('grammar.' + k))))}
    <button class="main" id="dagain">${esc(t('drills.another'))}${icon('next')}</button>
    <div class="center"><button class="quiet" id="dhome">${esc(t('drills.home'))}</button></div></div>`;
  $('#dagain').onclick = start;
  $('#dhome').onclick = () => $('#back').click();
  session = null; drill = null;
}

/* ---------- One drill ---------- */
const partner = group => data.dicts[data.native][group] || [];
/* A drill is answered in the language its prompt is not in. */
const answerLang = () => A.otherLang(data, drill.prompt.lang);
/* "4 of 10", with a mark for each drill of the session: done, this one, or still to come. */
function progress() {
  const i = session.history.length, n = session.size;
  return `<div class="prog"><span class="pips" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<i class="${k < i - 1 ? 'did' : k === i - 1 ? 'now' : ''}"></i>`).join('')}</span><span class="progress">${esc(t('drills.progress', { i, n }))}</span></div>`;
}
/* A word of the dictionary. Its brackets only say which meaning is asked for, so they are smaller than the word:
   "bat (sports)". SMALL is their size beside the word, as in looks/base.css (.which). */
const SMALL = .5, BRACKETS = /\([^)]*\),?/g;
const wordHtml = text => esc(text).replace(BRACKETS, x => `<span class="which">${x}</span>`);
/* The size of a prompt: --w is the letters of its longest word, so that word stays on one line, and --n all its
   letters, so a long sentence is smaller (looks/base.css). The vowel points of Hebrew take no room. */
function sized(text) {
  const plain = text.replace(/[\u0591-\u05C7]/g, ''), which = (plain.match(BRACKETS) || []).join(' '), word = plain.replace(BRACKETS, '');
  const longest = s => Math.max(...s.split(/\s+/).map(w => w.length));
  return ` style="--w:${Math.max(longest(word), Math.ceil(longest(which) * SMALL))};--n:${Math.round(word.length + which.length * SMALL)}"`;
}
/* The prompt text follows the subtitle settings: a hidden line is revealed by tapping it (spec 6). */
function promptLine() {
  /* Only an English question can be hidden. A Hebrew one is the question itself, not the translation of anything. */
  const p = drill.prompt, hidden = p.lang === data.target && S.en === 'hide';
  let text = wordHtml(p.text);
  if (drill.type === 'sentence') {
    /* Any word can be tapped for its meaning (spec 6.6). */
    let rest = p.text, html = '';
    for (const [i, tag] of drill.sentence.tags.entries()) {
      const at = rest.indexOf(tag.text);
      if (at < 0) continue;
      html += esc(rest.slice(0, at)) + `<span class="tok" data-tag="${i}">${esc(tag.text)}</span>`;
      rest = rest.slice(at + tag.text.length);
    }
    text = html + esc(rest);
  }
  return `<div class="line ${hidden ? 'hide' : ''}" ${attrs(p.lang)}><span class="t prompt"${sized(p.text)}>${text}</span></div>`;
}
function kindText() {
  const to = langName(answerLang());
  return t(drill.type === 'sentence' ? 'drills.saySentence' : 'drills.sayWord', { lang: to }) + (drill.bucket === 'weak' ? t('drills.weak') : drill.assumed ? t('drills.check') : '');
}
function playPrompt(slow) { stopAudio(); return play(drill.prompt.speak || drill.prompt.text, side(drill.prompt.lang), slow); }
/* On the side where the prompt starts. */
const playButtons = (slow, lang) => `<div class="plays" dir="${lang.dir}"><button class="ic" id="dp" aria-label="${esc(t('drills.play'))}">${icon('play')}</button>${slow ? `<button class="ic" id="ds" aria-label="${esc(t('talk.slower'))}">${icon('slow')}</button>` : ''}</div>`;
const nextButton = () => `<button class="main" id="dnext">${esc(t('drills.next'))}${icon('next')}</button>`;

/* A new word (spec 6.4): hear it, see the translation, repeat it. Next marks it as learned, and it
   comes back for its first test a few drills later. */
function showIntro() {
  const e = DD.entryAt(data, drill.item), mean = partner(drill.item.group).map(x => x.text).join(', ');
  box().innerHTML = `${progress()}<div class="card drill new"><div class="ask"><span class="kind">${esc(t('drills.newWord'))}</span>
    <p class="prompt" ${attrs(data.target)}${sized(e.text)}>${wordHtml(e.text)}</p>
    ${playButtons(true, pack.target)}<p class="note">${esc(t('drills.listenRepeat'))}</p></div>
    <div class="do"><p class="prompt" ${attrs(data.native)}${sized(mean)}>${wordHtml(mean)}</p>
    <p class="verdict" id="dv" role="status" dir="auto"></p>
    ${micButton('dmic', t('drills.repeat'), 'soft')}
    <div class="ends"><button class="quiet" id="dknow">${esc(t('drills.knowIt'))}</button>${nextButton()}</div></div></div>`;
  const say = slow => { stopAudio(); return play(D.spokenText(e), 'target', slow); };
  $('#dp').onclick = () => say(false); $('#ds').onclick = () => say(true);
  $('#dmic').onclick = () => { $('#dv').textContent = ''; record(pack.target, heard => {
    const ok = A.saidEntry(data, data.target, e, heard);
    $('#dv').className = 'verdict ' + (ok ? 'ok' : 'maybe');
    $('#dv').innerHTML = ok ? icon('check') + esc(t('drills.good')) : esc(t('drills.heard', { t: heard }));
    if (ok) stage('good');
    $('#dnext').scrollIntoView({ block: 'nearest' }); // on a small screen this line pushes the buttons down
  }); };
  $('#dnext').onclick = () => { if (settle(null, { learn: D.learnWord })) { tally.learned++; next(); } };
  /* The learner already knows it: no early reviews, and the next drill takes its place. */
  $('#dknow').onclick = () => { if (settle(null, { learn: (s, d) => { D.markKnown(s.profile, d.item, Date.now()); D.skipDrill(s, d); } })) next(); };
  stage('new', side(data.target), say(false));
}

function showDrill() {
  box().innerHTML = `${progress()}<div class="card drill ${drill.type}"><div class="ask"><span class="kind">${esc(kindText())}</span>${promptLine()}
    ${playButtons(drill.prompt.lang === data.target, langOf(drill.prompt.lang))}</div>
    <div class="do"><div id="dsaid" hidden><p class="note">${esc(t('drills.iHeard'))}</p><p class="he-live" id="dheard" ${attrs(answerLang())}></p></div>
    <div id="dres" role="status"></div>
    <div id="dask">${micButton('dmic', t('drills.answer'))}</div>
    <div class="ends" id="dlow"><button class="quiet" id="dshow">${esc(t('drills.show'))}</button><button class="quiet" id="dskip">${esc(t('drills.skip'))}${icon('next')}</button></div></div></div>`;
  $('#dp').onclick = () => playPrompt(false);
  const slow = $('#ds'); if (slow) slow.onclick = () => playPrompt(true);
  box().querySelector('.line').onclick = e => {
    const l = e.currentTarget;
    if (l.classList.contains('hide') && !l.classList.contains('shown')) { l.classList.add('shown'); return; }
    const tok = e.target.closest('.tok');
    if (tok) hint(drill.sentence.tags[+tok.dataset.tag]);
  };
  $('#dmic').onclick = () => record(langOf(answerLang()), check);
  $('#dshow').onclick = reveal;
  /* Something is in the way (no sound, no microphone): on to the next drill, and nothing is saved. */
  $('#dskip').onclick = () => { D.passDrill(session, drill); tally.skipped++; next(); };
  stage('ask', side(drill.prompt.lang), playPrompt(false));
}

/* A word tapped in the sentence: its meaning, a play button, and a flag. It then counts as not
   known, even if the sentence is said correctly (spec 6.6). */
function hint(tag) {
  if (!hinted.includes(tag)) hinted.push(tag);
  const lang = drill.sentence.lang, e = data.dicts[lang][tag.group][tag.word];
  const other = (data.dicts[A.otherLang(data, lang)][tag.group] || []).map(x => x.text).join(', ');
  const d = $('#wd');
  d.innerHTML = `<h3 ${attrs(lang)}>${esc(e.text)}</h3><p ${attrs(A.otherLang(data, lang))} class="mean">${esc(other)}</p><button class="pill" id="wp">${icon('play')}${esc(t('common.hear'))}</button><p class="note">${esc(t('word.saved'))}</p><button class="close" onclick="this.closest('dialog').close()">${esc(t('common.close'))}</button>`;
  $('#wp').onclick = () => { stopAudio(); play(D.spokenText(e), side(lang)); };
  d.showModal();
  /* A word of a sentence to say in the language being learned is one they cannot say yet. */
  for (const ref of D.wordsToMark(session, drill, tag)) {
    const word = DD.entryAt(data, ref);
    flag({ id: word.id, text: word.text }, { meaning: partner(ref.group).map(x => x.text)[0] || '', example: drill.sentence.text, source: drill.dir === 'say' ? 'how-do-I-say-it' : 'tapped' })
      .then(r => { if (session) Object.assign(session.profile.progress, DD.progressFromWords(data, [r]).progress); });
  }
  box().querySelector(`.tok[data-tag="${drill.sentence.tags.indexOf(tag)}"]`).classList.add('hinted');
}

/* Push-to-talk (spec 6.6): recording starts only when the mic is tapped, and stops on the next tap. */
function record(lang, done) {
  if (!canListen) return toast(t('common.noMic'));
  const mic = $('#dmic');
  if (rec) { rec.stop(); return; }
  stopAudio();
  const before = mic.textContent, live = $('#dheard');
  const stopped = () => { rec = null; mic.classList.remove('rec'); label(mic, before); stage(drill.intro ? 'new' : 'ask'); };
  mic.classList.add('rec'); label(mic, t('talk.sayDone')); stage('rec');
  if (live) { live.textContent = ''; $('#dres').innerHTML = ''; $('#dsaid').hidden = true; }
  try {
    rec = listen(lang, {
      once: drill.type === 'word',
      onText: text => { if (live) { showHeard(live, text); $('#dsaid').hidden = !text; } },
      onError: toast,
      onEnd: heard => { stopped(); if (heard) done(heard); },
    });
  } catch (e) { stopped(); toast(e.message); }
}

/* ---------- Checking (spec 6.2) ---------- */
function check(heard) {
  if (drill.type === 'word') {
    const r = A.checkWordAnswer(data, drill.prompt, heard);
    if (r.result === 'right') return right({ matched: r.matched });
    if (r.result === 'meaning') return wrong({ heard, mistakes: [] }, t('drills.meaningTitle'), t('drills.meaning'));
    return wrong({ heard, mistakes: [] }, r.result === 'form' ? t('drills.formTitle') : '', r.want ? formHint(r.want) : '');
  }
  if (A.checkSentenceAnswer(data, drill.sentence, heard)) return right();
  const { sure, mistakes } = findMistakes(data, pack, drill.sentence, heard);
  /* When other words were used, it may be one more right way to say it, so it is not called wrong. */
  sure ? wrong({ heard, mistakes }) : wrong({ heard, mistakes }, t('drills.unsure'), t('drills.sayOther'));
}
/* What to change in "the right word, in another form" (answers.js, checkWordAnswer). */
function formHint(want) {
  const lang = answerLang(), forms = pack.drills.forms[want];
  return t('drills.form.' + want, { example: want === 'noThe' ? pack.drills.hearing[lang].the : forms ? forms[lang] : '' });
}

/* ---------- Feedback (spec 6.7) ---------- */
/* A wrong answer is only called wrong: the learner can say it again, or see the answer. */
function wrong(answer, title, more = '') {
  last = answer;
  $('#dres').innerHTML = `<p class="verdict ${title ? 'maybe' : 'bad'}">${esc(title || t('drills.wrong'))}</p>${more ? `<p class="note">${esc(more)}</p>` : ''}`;
  label($('#dmic'), t('drills.tryAgain'));
  $('#dshow').className = 'pill';
  stage(title ? 'maybe' : 'wrong');
  $('#dlow').scrollIntoView({ block: 'nearest' }); // here, too
}
/* The right answers to show: { text, speak }, the first one to be played. */
function answers() {
  if (drill.type === 'word') return (data.dicts[answerLang()][drill.prompt.group] || []).map(e => ({ text: e.text, speak: D.spokenText(e) }));
  const text = A.plainAnswer(drill.sentence.answers), end = (drill.sentence.text.match(/[?!.]$/) || [''])[0];
  return [{ text: text[0].toUpperCase() + text.slice(1) + end, speak: text + end }];
}
function right(info = {}) {
  const list = answers(), lang = answerLang();
  settle(true, info);
  const show = drill.type === 'word' ? list.map(x => x.text).join(', ') : '';
  stage('right');
  card(`<p class="verdict ok">${icon('check')}${esc(t('drills.right'))}</p>
    ${show ? `<p class="note answer" ${attrs(lang)}>${esc(show)}</p>` : ''}
    ${nextButton()}`);
  $('#dnext').onclick = next;
}
/* "Show the answer": the right answer is shown and played. Next counts the drill as not known. "I said
   it right" is for an answer that was misheard: it counts as right. */
function reveal() {
  dropRec();
  drill.shown = true;
  const list = answers(), lang = answerLang(), practice = toPractice();
  const words = practice.words.map(r => `<span ${attrs(data.target)}>${esc(DD.entryAt(data, r).text)}</span>`).concat(practice.grammar.map(k => esc(t('grammar.' + k))));
  stage('shown');
  card(`<p class="note">${esc(t('drills.answerIs'))}</p>
    <div class="line"><p class="prompt t" ${attrs(lang)}${sized(list.map(x => x.text).join(', '))}>${wordHtml(list.map(x => x.text).join(', '))}</p><button class="ic" id="dpc" aria-label="${esc(t('drills.playRight'))}">${icon('play')}</button></div>
    ${drill.type === 'sentence' && words.length ? `<p class="note">${esc(t('drills.toPractice'))} ${words.join(', ')}</p>` : ''}
    ${drill.type === 'sentence' ? `<p class="note">${esc(t('drills.tapWords'))}</p>` : ''}
    <div class="ends">${last ? `<button class="quiet" id="dright">${esc(t('drills.saidRight'))}</button>` : ''}${nextButton()}</div>`);
  const say = () => { stopAudio(); play(list[0].speak, side(lang)); };
  $('#dpc').onclick = say; say();
  $('#dnext').onclick = () => { settle(false); next(); };
  if (last) $('#dright').onclick = () => { settle(true); next(); };
}
/* The end of a drill: no more answering, the prompt in full, and what comes instead of the buttons. */
function card(html) {
  $('#dask').remove(); $('#dlow').remove();
  box().querySelector('.line').classList.add('shown');
  $('#dres').innerHTML = html;
  $('#dnext').scrollIntoView({ block: 'nearest' });
}

/* ---------- Saving ---------- */
/* What a wrong sentence shows the learner has to practice: the words that were wrong or missing, and
   the kinds of grammar mistakes. A word is never blamed for a mistake in the grammar. */
function toPractice() {
  if (drill.type === 'word' || !last) return { tags: [], words: [], grammar: [] };
  const named = last.mistakes.filter(m => m.kind === 'word').map(m => m.better).filter(Boolean);
  const tags = A.missedTags(data, drill.sentence, last.heard, named);
  return { tags, words: tags.flatMap(tag => D.wordsToMark(session, drill, tag)), grammar: addMistakes(pack, [], last.mistakes, about(), 0).map(n => n.grammar) };
}
/* This sentence, for the grammar weak spots (weak-spots.js). */
const about = () => ({ side: drill.dir === 'say' ? 'speaking' : 'understanding', prompt: drill.sentence.text, said: last ? last.heard : '', better: answers()[0].text });

/* Saves the outcome of the drill, once, even if a button is tapped twice. correct: true, false, or
   null for a new word, where learn(session, drill) changes the progress. Returns false when it was
   already saved. */
function settle(correct, { matched = null, learn } = {}) {
  if (!drill || drill.saved) return false;
  drill.saved = true;
  const now = Date.now();
  if (learn) learn(session, drill);
  else {
    const practice = correct ? { tags: [], words: [], grammar: [] } : toPractice();
    D.recordAnswer(session, drill, { correct, matched, hinted, missed: practice.tags });
    tally.total++; if (correct) tally.right++;
    const unknown = drill.type === 'word' ? (correct ? [] : [drill.item]) : hinted.flatMap(tag => D.wordsToMark(session, drill, tag)).concat(practice.words);
    for (const ref of unknown) tally.words.set(D.wordKey(ref), DD.entryAt(data, ref).text);
    practice.grammar.forEach(k => tally.grammar.add(k));
    if (drill.type === 'sentence') saveGrammar(correct, last ? last.mistakes : [], about(), { text: drill.dir === 'say' ? about().better : drill.sentence.text, tenses: drill.sentence.tenses }, now);
  }
  saveProgress(session, now);
  return true;
}
/* Saves to My words the words whose progress changed since now, the drill count and the sentences asked. */
async function saveProgress(s, now) {
  const keys = Object.keys(s.profile.progress).filter(k => Object.values(s.profile.progress[k]).some(r => r && r.modified >= now));
  const meaningOf = e => partner(data.where[e.id].group).map(x => x.text)[0] || '';
  store.setMeta('drills', s.profile.count);
  store.setMeta('asked', s.profile.asked);
  await saveWords(DD.wordsFromProgress(data, s.profile, W, keys, meaningOf, now));
}
async function saveGrammar(correct, mistakes, drilled, sentence, now) {
  try {
    const notes = await store.allNotes();
    await store.putNotes(correct ? addRight(pack, notes, drilled.side, sentence, now) : addMistakes(pack, notes, mistakes, drilled, now));
  } catch (e) { toast(t('store.saveFailed', { e: e.message })); }
}
