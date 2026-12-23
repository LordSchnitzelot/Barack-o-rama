/* The Drills screen (spec 6): spoken translation drills for words and sentences, both ways.
   drills.js chooses the drills and keeps the scores. answers.js checks the answers in code; only a
   sentence answer that is not one of the stored right answers goes to the AI (tutor.js). Progress is
   saved in My words (drill-data.js), and grammar mistakes as weak spots (weak-spots.js).

   One drill: the learner answers by voice. A wrong answer is only called wrong, so they can say it
   again (speech recognition may have misheard them) or tap "Show the answer". Nothing is saved until
   they get it right, or move on from the shown answer. */
import * as D from './drills.js';
import * as DD from './drill-data.js';
import * as A from './answers.js';
import { addMistakes, addRight } from './weak-spots.js';
import { sentenceCheckPrompt, sentenceCheckMessage, parseCheck } from './tutor.js';
import { listen, canListen } from './services.js';
import { pack, langOf, $, esc, attrs, S, saveSettings, toast, ai, stopAudio, play, dictReady, data as files, W, wordsReady, saveWords, flag } from './shell.js';
import { t, langName } from './strings.js';
import * as store from './store.js';

/* With a shown answer, the AI also explains the mistake in one sentence. To remove these
   explanations, change true to false; nothing else depends on them. */
const SHOW_AI_NOTE = true;

let data = null, session = null, rec = null;
/* The drill on screen: the words tapped for a hint, and the last wrong answer:
   { heard, mistakes, note, unsure } (unsure: the AI could not check it). */
let drill = null, hinted = [], last = null;
/* The session so far, for its last card. */
let tally = null;
/* What to practice (spec 6.1): Mixed by default; the last choice is remembered (S.drillMode). */
let mode = 'mixed';
const box = () => $('#drills');
const side = lang => lang === pack.target.code ? 'target' : 'native';

/* ---------- Start and end ---------- */
export async function openDrills() {
  stopAudio(); session = null;
  mode = D.MODES.includes(S.drillMode) ? S.drillMode : 'mixed';
  box().innerHTML = `<div class="card"><b>${esc(t('drills.title'))}</b><p class="note">${esc(t('drills.intro'))}</p>
    <label for="dm">${esc(t('drills.what'))}</label><select id="dm">${D.MODES.map(k => `<option value="${k}"${k === mode ? ' selected' : ''}>${esc(t('drills.' + k))}</option>`).join('')}</select>
    <div class="center"><button class="mic" id="dgo">${esc(t('drills.start'))}</button></div></div>`;
  $('#dm').onchange = e => { mode = e.target.value; saveSettings({ drillMode: mode }); };
  $('#dgo').onclick = start;
}
/* A recording still running is thrown away, so it cannot answer a drill that is gone. */
function dropRec() { if (rec) { rec.cancel(); rec = null; } }
/* Leaving in the middle: a drill whose answer was already shown counts as not known.
   save: false leaves it out (a restored backup must not be overwritten). */
export function closeDrills({ save = true } = {}) {
  stopAudio(); dropRec();
  if (save && drill && drill.shown) settle(false);
  session = null; drill = null;
  box().innerHTML = '';
}
/* After the interface language changes: redraws the start card (a drill in progress keeps its texts
   until the next drill). */
export function relabelDrills() { if (!session && document.body.dataset.view === 'drills' && $('#dgo')) openDrills(); }

async function start() {
  const card = box().firstElementChild;
  await dictReady; await wordsReady;
  const count = await store.getMeta('drills', 0);
  if (!card.isConnected) return; // the learner left while the dictionary was loading
  if (!files.target) return toast(t('drills.noDict'));
  if (!data) data = DD.toDrillsData(files, pack.drills.hearing);
  const profile = DD.progressFromWords(data, [...W.values()], count);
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
  box().innerHTML = `<div class="card"><b>${esc(t('drills.done'))}</b>
    ${tally.total ? `<p class="verdict ok">${esc(t('drills.score', { right: tally.right, total: tally.total }))}</p>` : ''}
    ${counts.length ? `<p class="note">${esc(counts.join(' · '))}</p>` : ''}
    ${list(t('drills.again'), [...tally.words.values()].map(w => `<span ${attrs(data.target)}>${esc(w)}</span>`))}
    ${list(t('drills.grammar'), [...tally.grammar].map(k => esc(t('grammar.' + k))))}
    <button class="main" id="dagain">${esc(t('drills.another'))}</button>
    <div class="center"><button class="quiet" id="dhome">${esc(t('drills.home'))}</button></div></div>`;
  $('#dagain').onclick = start;
  $('#dhome').onclick = () => $('#back').click();
  session = null; drill = null;
}

/* ---------- One drill ---------- */
const partner = group => data.dicts[data.native][group] || [];
/* A drill is answered in the language its prompt is not in. */
const answerLang = () => A.otherLang(data, drill.prompt.lang);
const progress = () => `<p class="progress">${esc(t('drills.progress', { i: session.history.length, n: session.size }))}</p>`;
/* The prompt text follows the subtitle settings: a hidden line is revealed by tapping it (spec 6). */
function promptLine() {
  const p = drill.prompt, hidden = (p.lang === data.target ? S.en : S.he) === 'hide';
  let text = esc(p.text);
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
  return `<div class="line ${hidden ? 'hide' : ''}" ${attrs(p.lang)}><span class="t prompt">${text}</span></div>`;
}
function kindText() {
  const to = langName(answerLang());
  return t(drill.type === 'sentence' ? 'drills.saySentence' : 'drills.sayWord', { lang: to }) + (drill.bucket === 'weak' ? t('drills.weak') : drill.assumed ? t('drills.check') : '');
}
function playPrompt(slow) { stopAudio(); play(drill.prompt.speak || drill.prompt.text, side(drill.prompt.lang), slow); }
const playButtons = slow => `<div class="center"><button class="ic" id="dp" aria-label="${esc(t('drills.play'))}">▶</button>${slow ? `<button class="ic" id="ds" aria-label="${esc(t('talk.slower'))}">🐢</button>` : ''}</div>`;

/* A new word (spec 6.4): hear it, see the translation, repeat it. Next marks it as learned, and it
   comes back for its first test a few drills later. */
function showIntro() {
  const e = DD.entryAt(data, drill.item), mean = partner(drill.item.group).map(x => x.text).join(', ');
  box().innerHTML = `${progress()}<div class="card"><span class="kind">${esc(t('drills.newWord'))}</span>
    <p class="prompt" ${attrs(data.target)}>${esc(e.text)}</p><p class="prompt" ${attrs(data.native)}>${esc(mean)}</p>
    ${playButtons(true)}
    <p class="note">${esc(t('drills.listenRepeat'))}</p>
    <div class="center"><button class="mic soft" id="dmic">${esc(t('drills.repeat'))}</button></div>
    <p class="verdict" id="dv" role="status" dir="auto"></p>
    <button class="main" id="dnext">${esc(t('drills.next'))}</button>
    <div class="center"><button class="quiet" id="dknow">${esc(t('drills.knowIt'))}</button></div></div>`;
  const say = slow => { stopAudio(); play(D.spokenText(e), 'target', slow); };
  $('#dp').onclick = () => say(false); $('#ds').onclick = () => say(true);
  $('#dmic').onclick = () => { $('#dv').textContent = ''; record(pack.target, heard => {
    const ok = A.saidEntry(data, data.target, e, heard);
    $('#dv').className = 'verdict ' + (ok ? 'ok' : 'maybe');
    $('#dv').textContent = ok ? t('drills.good') : t('drills.heard', { t: heard });
  }); };
  $('#dnext').onclick = () => { if (settle(null, { learn: D.learnWord })) { tally.learned++; next(); } };
  /* The learner already knows it: no early reviews, and the next drill takes its place. */
  $('#dknow').onclick = () => { if (settle(null, { learn: (s, d) => { D.markKnown(s.profile, d.item, Date.now()); D.skipDrill(s, d); } })) next(); };
  say(false);
}

function showDrill() {
  box().innerHTML = `${progress()}<div class="card"><span class="kind">${esc(kindText())}</span>${promptLine()}
    ${playButtons(drill.prompt.lang === data.target)}
    <div class="center" id="dask"><button class="mic" id="dmic">${esc(t('drills.answer'))}</button></div>
    <div id="dsaid" hidden><p class="note">${esc(t('drills.iHeard'))}</p><p class="he-live" id="dheard" ${attrs(answerLang())}></p></div>
    <div id="dres" role="status"></div>
    <div class="btns ends" id="dlow"><button class="quiet" id="dshow">${esc(t('drills.show'))}</button><button class="quiet" id="dskip">${esc(t('drills.skip'))}</button></div></div>`;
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
  playPrompt(false);
}

/* A word tapped in the sentence: its meaning, a play button, and a flag. It then counts as not
   known, even if the sentence is said correctly (spec 6.6). */
function hint(tag) {
  if (!hinted.includes(tag)) hinted.push(tag);
  const lang = drill.sentence.lang, e = data.dicts[lang][tag.group][tag.word];
  const other = (data.dicts[A.otherLang(data, lang)][tag.group] || []).map(x => x.text).join(', ');
  const d = $('#wd');
  d.innerHTML = `<h3 ${attrs(lang)}>${esc(e.text)}</h3><p ${attrs(A.otherLang(data, lang))} class="mean">${esc(other)}</p><button class="pill" id="wp">${esc(t('common.hear'))}</button><p class="note" style="margin-top:12px">${esc(t('word.saved'))}</p><button class="close" onclick="this.closest('dialog').close()">${esc(t('common.close'))}</button>`;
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
  const stopped = () => { rec = null; mic.classList.remove('rec'); mic.textContent = before; };
  mic.classList.add('rec'); mic.textContent = t('talk.sayDone');
  if (live) { live.textContent = ''; $('#dres').innerHTML = ''; $('#dsaid').hidden = true; }
  try {
    rec = listen(lang, {
      once: drill.type === 'word',
      onText: text => { if (live) { live.textContent = text; $('#dsaid').hidden = !text; } },
      onError: toast,
      onEnd: heard => { stopped(); if (heard) done(heard); },
    });
  } catch (e) { stopped(); toast(e.message); }
}

/* ---------- Checking (spec 6.2) ---------- */
async function check(heard) {
  if (drill.type === 'word') {
    const r = A.checkWordAnswer(data, drill.prompt, heard);
    if (r.result === 'right') return right({ matched: r.matched });
    return wrong({ heard, mistakes: [] }, r.result === 'form' ? t('drills.formTitle') : '', r.want ? formHint(r.want) : '');
  }
  if (A.checkSentenceAnswer(data, drill.sentence, heard)) return right();
  if (A.onlyThe(data, drill.sentence, heard)) return wrong({ heard, mistakes: [{ kind: 'articles', said: '', better: '' }] });
  if (!ai.hasKey()) return wrong({ heard, mistakes: [], unsure: true }, t('drills.unsure'), t('drills.needAi'));
  const asked = drill, lang = langOf(answerLang());
  waiting(true);
  let c = null;
  try {
    c = parseCheck(await ai.complete(sentenceCheckPrompt(pack, lang), [{ role: 'user', content: sentenceCheckMessage(pack, drill.sentence, heard, lang) }]),
      (a, b) => A.sameText(data, lang.code, a, b));
  } catch (e) { if (asked === drill) toast(e.message); }
  if (asked !== drill) return; // skipped, or left, while the answer was checked
  waiting(false);
  if (!c) return wrong({ heard, mistakes: [], unsure: true }, t('drills.unsure'), t('drills.notChecked'));
  c.correct ? right({ otherWay: true }) : wrong({ heard, mistakes: c.mistakes, note: c.note });
}
/* While the AI checks an answer only Skip works. */
function waiting(on) {
  $('#dmic').disabled = $('#dshow').disabled = on;
  $('#dres').innerHTML = on ? `<p class="note">${esc(t('drills.checking'))}</p>` : '';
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
  $('#dmic').textContent = t('drills.tryAgain');
  $('#dshow').className = 'pill';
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
  /* A sentence said in another right way also shows the usual one. */
  const show = drill.type === 'word' ? list.map(x => x.text).join(', ') : info.otherWay ? list[0].text : '';
  card(`<p class="verdict ok">${esc(t('drills.right'))}</p>
    ${show ? `${info.otherWay ? `<p class="note">${esc(t('drills.usual'))}</p>` : ''}<p class="note answer" ${attrs(lang)}>${esc(show)}</p>` : ''}
    <button class="main" id="dnext">${esc(t('drills.next'))}</button>`);
  $('#dnext').onclick = next;
}
/* "Show the answer": the right answer is shown and played. Next counts the drill as not known. "I said
   it right" is for an answer that was misheard: it counts as right. */
function reveal() {
  dropRec();
  drill.shown = true;
  const list = answers(), lang = answerLang(), practice = toPractice();
  const words = practice.words.map(r => `<span ${attrs(data.target)}>${esc(DD.entryAt(data, r).text)}</span>`).concat(practice.grammar.map(k => esc(t('grammar.' + k))));
  card(`<p class="note">${esc(t('drills.answerIs'))}</p>
    <div class="line"><p class="prompt t" ${attrs(lang)}>${esc(list.map(x => x.text).join(', '))}</p><button class="ic" id="dpc" aria-label="${esc(t('drills.playRight'))}">▶</button></div>
    ${SHOW_AI_NOTE && last && last.note ? `<p class="note" ${attrs(data.target)}>${esc(last.note)}</p>` : ''}
    ${drill.type === 'sentence' && words.length ? `<p class="note">${esc(t('drills.toPractice'))} ${words.join(', ')}</p>` : ''}
    ${drill.type === 'sentence' ? `<p class="note">${esc(t('drills.tapWords'))}</p>` : ''}
    <button class="main" id="dnext">${esc(t('drills.next'))}</button>
    ${last ? `<div class="center"><button class="quiet" id="dright">${esc(t('drills.saidRight'))}</button></div>` : ''}`);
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
/* What a wrong sentence shows the learner has to practice: the words the AI found wrong or missing,
   and the kinds of grammar mistakes. A word is never blamed for a mistake in the grammar. */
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
/* Saves to My words the words whose progress changed since now, and the drill count. */
async function saveProgress(s, now) {
  const keys = Object.keys(s.profile.progress).filter(k => Object.values(s.profile.progress[k]).some(r => r && r.modified >= now));
  const meaningOf = e => partner(data.where[e.id].group).map(x => x.text)[0] || '';
  store.setMeta('drills', s.profile.count);
  await saveWords(DD.wordsFromProgress(data, s.profile, W, keys, meaningOf, now));
}
async function saveGrammar(correct, mistakes, drilled, sentence, now) {
  try {
    const notes = await store.allNotes();
    await store.putNotes(correct ? addRight(pack, notes, drilled.side, sentence, now) : addMistakes(pack, notes, mistakes, drilled, now));
  } catch (e) { toast(t('store.saveFailed', { e: e.message })); }
}
