/* Clicks through the whole app in a real (headless) browser, with a pretend AI and a pretend
   microphone, so every screen can be checked without API keys or speaking.
   This is a tool for whoever works on the code; the app itself does not use it.

   Needs Node and Playwright with Chromium (npm install playwright, then npx playwright install
   chromium). Run from the project folder:
     node tools/browser-check.mjs                  all checks, in the default look
     node tools/browser-check.mjs --look aurora    the same in another look (looks.js)
     node tools/browser-check.mjs --shots          also saves screenshots in tools/shots/<look>/
   Every look has the same screens and buttons, so after a change to a look or to index.html run it
   once for each look. They can run at the same time.

   What is faked:
   - The microphone: speech recognition "hears" whatever the test sets in window.__say.
   - The AI: requests to Groq get ready-made replies, picked by what the request asks for.
   - Phonon is replaced by a stand-in that makes a short beep for each sentence after a short
     wait, so the app's audio player is tested without downloading the real model. */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize as normPath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plainAnswer, checkSentenceAnswer, checkWordAnswer, stripLabel } from '../answers.js';
import { findMistakes } from '../mistakes.js';
import { toDrillsData } from '../drill-data.js';
import { t as uiText, STRINGS } from '../strings.js';
import { LOOKS, DEFAULT_LOOK } from '../looks.js';
import { FIXED_AFTER } from '../weak-spots.js';
import pack from '../packs/en-he/pack.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHOTS = process.argv.includes('--shots');
const LOOK = process.argv.includes('--look') ? process.argv[process.argv.indexOf('--look') + 1] : DEFAULT_LOOK;
if (!LOOKS[LOOK]) { console.error('There is no look with this name. The looks: ' + Object.keys(LOOKS).join(', ')); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

/* ---------- A small static server for the project folder ---------- */
function serve() {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normPath(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch (e) { res.writeHead(404).end('not found'); }
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server)));
}

/* ---------- The pretend AI ---------- */
/* The Hebrew is free, as from a real model: it says נעים for "nice", and a tap must show the dictionary's נחמד all the same.
   "Sandcastle" is not in the dictionary. */
const tutorReply = {
  sentences: [
    { en: 'Hello! That sounds nice.', he: 'שלום! זה נשמע נעים.' }, { en: 'Did you give up coffee?', he: 'ויתרת על קפה?' },
    { en: 'Your bag is heavier now, and I have seen that my friend has a bat and a sandcastle.', he: 'התיק שלך כבד יותר עכשיו, וראיתי שלחברה שלי יש עטלף וארמון חול.' },
  ],
  /* "goed" is a grammar mistake: the app must not save "to go" as a word the learner did not know. */
  struggled: [{ w: 'water', m: 'מים' }, { w: 'goed', m: 'ללכת' }],
};
/* The second question: what do the words mean? The bat is the animal, though the app thinks first of the one for sports. */
const isAboutWords = system => /^You help/.test(system);
const meansHere = { bat: 'bat (animal)', sandcastle: 'ארמון חול', '"Hello! That sounds nice."': 'שלום! זה נשמע נעים.' };
const pickMeanings = asked => Object.fromEntries([...asked.matchAll(/^(\d+)\. (.+?)(?:: (a\) .+)| = \?)$/gm)].map(([, n, word, choices]) =>
  [n, !choices ? meansHere[word] : meansHere[word] ? choices.match(/[a-z]\) [^;]+/g).find(c => c.includes(meansHere[word]))[0] : 'a']));
/* "How do I say it?": what the AI answers to what was said in Hebrew. A teaspoon is not in the dictionary, and "eating" is
   there as "to eat". */
const inEnglish = { 'אני רוצה מים': 'I want water', 'ראיתי עטלף': 'I saw a bat', 'אוכלים': 'eating', 'כפית': 'teaspoon' };
function aiReply(system, messages) {
  const last = messages[messages.length - 1].content;
  if (isAboutWords(system)) return pickMeanings(last);
  if (/end-of-session summary/.test(system)) return { summary: 'Good talk today.', corrections: [{ said: 'I goed home', better: 'I went home' }, { said: 'I have a big home', better: 'I have a big house' }], weakSpots: [{ note: 'past tense of go', kind: 'speaking' }], words: [{ w: 'house', m: 'בית' }, { w: 'plan', m: 'תוכנית' }] };
  if (/"phrase"/.test(system)) return { phrase: inEnglish[last] };
  /* A mistake: the tutor writes the corrected sentence in "fix", and the app says it. */
  if (/^I goed home yesterday\n/.test(last)) return { fix: 'I went home yesterday.', fix_he: 'הלכתי הביתה אתמול.', ...tutorReply };
  return /"fix"/.test(system) ? { fix: '', fix_he: '', ...tutorReply } : tutorReply;
}

/* ---------- The stand-in Phonon ----------
   Same interface as phonon-tts (load, addVoice, synthWav, dispose). Each sentence becomes a 0.3 s
   beep, made after 120 ms; window.__tts records what was asked, and window.__audio what played. */
const FAKE_PHONON = `
const log = (window.__tts = window.__tts || { loads: [], voices: [], synth: [] });
function beep(seconds) {
  const rate = 8000, n = Math.round(rate * seconds), v = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (o, x) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(3000 * Math.sin(i / 3)), true);
  return new Blob([v], { type: 'audio/wav' });
}
export class PhononTTS {
  static async load(o) { log.loads.push(JSON.stringify(o)); return new PhononTTS(); }
  async addVoice(name) { log.voices.push(name); }
  async synthWav(text, o = {}) { log.synth.push({ text, voice: o.voice || '', at: performance.now() }); await new Promise(r => setTimeout(r, 120)); return beep(0.3); }
  dispose() {}
}`;

/* ---------- The checks ---------- */
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log((ok ? 'ok    ' : 'FAIL  ') + name + (extra ? '  (' + extra + ')' : '')); };

/* Without internet (spec 3.2, PWA): the app is opened once, then the site is gone. It must open from the copy
   that the service worker keeps, in every look and in both interface languages, with its letters and its scene,
   and Drills must work. This runs beside the other checks, in a browser window and with a site of its own. */
async function checkOffline(browser) {
  const server = await serve(), missing = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
  await context.route(/^https:/, r => r.abort()); // nothing from outside ('https://**' would stop only addresses without a path)
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  const files = JSON.parse('[' + (await readFile(join(ROOT, 'sw.js'), 'utf8')).match(/const FILES = \[([\s\S]*?)\];/)[1].replace(/'/g, '"').replace(/,\s*$/, '') + ']');
  const unsaved = await page.evaluate(async list => {
    for (let tries = 0, left = list; ; tries++) {
      if (navigator.serviceWorker.controller) left = (await Promise.all(list.map(async f => await caches.match(f) ? '' : f))).filter(Boolean);
      if (!left.length || tries > 60) return left;
      await new Promise(r => setTimeout(r, 200));
    }
  }, files);
  server.closeAllConnections(); await new Promise(ok => server.close(ok));
  for (const id of unsaved.length ? [] : Object.keys(LOOKS)) for (const ui of ['en', 'he']) {
    await page.evaluate(s => localStorage.setItem('sp2_s', JSON.stringify(s)), { rk: 'test-key', look: id, ui });
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#home b').textContent);
    if (LOOKS[id].scene) await page.waitForFunction(() => document.querySelector('#scene').firstElementChild).catch(() => {});
    const is = await page.evaluate(async () => {
      await document.fonts.ready;
      const link = [...document.querySelectorAll('link[data-look]')].find(l => l.media === 'all'), fonts = [...document.fonts].map(f => f.status);
      return { look: document.documentElement.dataset.look, rules: !!link && !!link.sheet && link.sheet.cssRules.length > 9, letters: fonts.includes('loaded') && !fonts.includes('error'), scene: !!document.querySelector('#scene').firstElementChild };
    });
    if (is.look !== id || !is.rules || !is.letters || is.scene !== LOOKS[id].scene) missing.push(`${id} ${ui} ${JSON.stringify(is)}`);
  }
  let drill = false;
  if (!unsaved.length) {
    await page.click('[data-go="drills"]'); await page.click('#dgo');
    drill = await page.waitForSelector('#drills .prompt').then(() => true, () => false);
  }
  await context.close();
  return [
    ['Offline: a copy of every file is kept', !unsaved.length, unsaved.join(', ') || files.length + ' files'],
    ['Offline: the app opens in every look, with its letters and its scene', !unsaved.length && !missing.length, missing.join(' | ') || Object.keys(LOOKS).join(', ')],
    ['Offline: Drills work', drill],
  ];
}

async function main() {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: 'block', acceptDownloads: true });
  const aiCalls = [], busy = new Set(); // busy: the models that have reached their free limit
  const lastToTutor = () => aiCalls.filter(c => !isAboutWords(c.system)).pop();
  let second = ''; // what happens to the question about the words: 'silent', no answer comes, 'broken', or 'later', when goOn is called
  let goOn = null;
  let noHebrew = false; // the tutor leaves out the translation of its first sentence
  const seen = []; // what the learner saw and heard at the moment of that question
  await context.route('https://cdn.jsdelivr.net/npm/phonon-tts@0.5.0/+esm', r => r.fulfill({ body: FAKE_PHONON, headers: { 'content-type': 'text/javascript', 'access-control-allow-origin': '*' } }));
  await context.route('https://huggingface.co/**', r => r.abort());
  await context.route('https://api.groq.com/**', async r => {
    const url = r.request().url();
    if (url.endsWith('/models')) return r.fulfill({ json: { data: ['whisper-large-v3', 'llama-3.3-70b-versatile', 'openai/gpt-oss-120b'].map(id => ({ id })) } });
    const body = JSON.parse(r.request().postData());
    if (busy.has(body.model)) return r.fulfill({ status: 429, json: { error: { message: 'Rate limit reached for model ' + body.model + ' on tokens per minute (TPM): Limit 8000. Please try again in 1m7.5s.' } } });
    const system = body.messages[0].content, messages = body.messages.slice(1);
    aiCalls.push({ system, messages, model: body.model, temperature: body.temperature });
    if (isAboutWords(system)) {
      seen.push(await page.evaluate(() => ({ messages: document.querySelectorAll('.msg.tutor').length, dots: !!document.querySelector('.msg.wait'), played: window.__audio.filter(x => x === 'play').length })));
      if (second === 'silent') return;
      if (second === 'broken') return r.fulfill({ status: 500, json: { error: { message: 'out of order' } } });
      if (second === 'later') await new Promise(ok => { goOn = ok; });
    }
    let reply = aiReply(system, messages);
    if (noHebrew && reply.sentences) reply = { ...reply, sentences: reply.sentences.map((x, i) => i ? x : { en: x.en }) };
    return r.fulfill({ json: { choices: [{ message: { content: JSON.stringify(reply) } }] } });
  });
  /* The pretend microphone and voice, installed before the app's own code runs. */
  await context.addInitScript(() => {
    window.__say = ''; window.__micError = '';
    window.__phrases = null; // a list: a browser that stops by itself after every phrase, as on Android
    class FakeRecognition {
      start() {
        /* For hear(), below: a part of a sentence that is not finished yet. */
        window.__hear = said => this.onresult({ results: [Object.assign([{ transcript: said }], { isFinal: false })] });
        if (window.__micError) return void setTimeout(() => { this.onerror({ error: window.__micError }); this.onend(); }, 20);
        const phrases = window.__phrases, said = phrases ? phrases.shift() : window.__say;
        this.timer = setTimeout(() => {
          if (said !== undefined && this.onresult) this.onresult({ results: [Object.assign([{ transcript: said }], { isFinal: true })] });
          if (said !== undefined && phrases) this.stop();
        }, 30);
      }
      stop() { clearTimeout(this.timer); setTimeout(() => this.onend && this.onend(), 10); }
      abort() { this.stop(); }
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = FakeRecognition;
    window.__spoken = [];
    const synth = { speaking: false, pending: false, getVoices: () => [{ lang: 'he-IL', name: 'Hebrew' }, { lang: 'en-US', name: 'English' }], speak(u) { window.__spoken.push(u.text); setTimeout(() => u.onstart && u.onstart(), 1); setTimeout(() => u.onend && u.onend(), 5); }, cancel() {}, resume() {}, onvoiceschanged: null };
    Object.defineProperty(window, 'speechSynthesis', { value: synth });
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    /* What the audio player does: 'play'; 'end' when a sound reached its end; 'cut' when it
       stopped before the end; 'late end' for an "ended" signal that arrives after the next sound
       has already started (it must not stop that sound). At its end a sound sends "pause" and
       then "ended", and the browser may drop the "ended" once the next sound starts. */
    window.__audio = [];
    /* Listens to every audio player from the moment it is made, so it hears each signal before the
       app reacts to it (and perhaps starts the next sound). */
    const RealAudio = window.Audio;
    window.Audio = function (...args) {
      const el = new RealAudio(...args);
      const fin = ev => {
        if (el.__done) return;
        const atEnd = el.ended || (el.duration > 0 && el.currentTime >= el.duration - 0.05);
        if (atEnd) { el.__done = true; window.__audio.push('end'); }
        else if (ev.type === 'pause') { el.__done = true; window.__audio.push('cut'); }
        else window.__audio.push('late end');
      };
      el.addEventListener('pause', fin); el.addEventListener('ended', fin);
      return el;
    };
    window.Audio.prototype = RealAudio.prototype;
    /* Everything that <body> told the looks (looks.js): "drill=right", "mic=rec" and so on. And for every time that a
       turn of the learner began: what the audio player had done until then. */
    window.__told = new Set(); window.__turns = [];
    new MutationObserver(list => {
      for (const m of list.filter(m => m.target === document.body)) {
        const what = m.attributeName.slice(5), value = document.body.getAttribute(m.attributeName) || '';
        window.__told.add(what + '=' + value);
        if (what === 'turn' && value) window.__turns.push(window.__audio.slice());
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-view', 'data-mode', 'data-mic', 'data-drill', 'data-ask', 'data-voice', 'data-turn'] });
    const P = HTMLMediaElement.prototype, realPlay = P.play;
    P.play = function () { this.__done = false; window.__audio.push('play'); return realPlay.call(this); };
  });

  const page = await context.newPage();
  /* In some looks a window comes in with small jumps. Between two of them it seems to stand still, so wait for its end. */
  const click = page.click.bind(page);
  page.click = async (...a) => {
    await page.waitForFunction(() => !document.getAnimations().some(x => x.playState === 'running' && x.effect.target && x.effect.target.tagName === 'DIALOG'));
    return click(...a);
  };
  page.setDefaultTimeout(8000); // a check that is stuck stops soon
  const errors = [], offline = checkOffline(browser);
  page.on('pageerror', e => errors.push(e.message));
  if (process.env.DEBUG) page.on('console', m => console.log('  [page] ' + m.text()));
  page.on('console', m => { if (m.type() === 'error' && !/Phonon failed|net::ERR_FAILED|Failed to load resource|Failed to fetch dynamically imported module/.test(m.text())) errors.push(m.text()); });
  /* At every place where a screenshot can be taken, the texts must fit the screen in this look. */
  const misfits = [], still = () => page.waitForFunction(() => !document.documentElement.dataset.move); // no screen is moving
  const shot = async name => {
    await still();
    misfits.push(...(await page.evaluate(async () => {
      /* First everything that moves arrives at its place. */
      const moving = document.getAnimations().filter(a => a.effect.getComputedTiming().endTime !== Infinity);
      await Promise.race([Promise.allSettled(moving.map(a => a.finished)), new Promise(r => setTimeout(r, 1500))]);
      const root = [...document.querySelectorAll('dialog[open]')].pop() || document.body, out = [], W = innerWidth;
      if (document.documentElement.scrollWidth > W) out.push('the page scrolls sideways');
      for (const el of root.querySelectorAll('*')) {
        const text = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
        if (!text.length || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('option, svg')) continue;
        if (el.offsetWidth === 1) continue; // only for screen readers: a button that shows just its icon
        const range = document.createRange(); range.selectNodeContents(text[0]);
        const r = range.getBoundingClientRect(), size = parseFloat(getComputedStyle(el).fontSize), says = text[0].textContent.trim().slice(0, 24);
        if (r.width && (r.left < -1 || r.right > W + 1)) out.push(`outside the screen: "${says}"`);
        if (size < 13) out.push(`too small, ${size}px: "${says}"`);
      }
      return out;
    })).map(x => name + ': ' + x));
    if (SHOTS) { await mkdir(join(ROOT, 'tools/shots', LOOK), { recursive: true }); await page.screenshot({ path: join(ROOT, 'tools/shots', LOOK, name + '.png') }); }
  };
  /* Speaks a few words at a time, as a phone hears them. parts: [what was heard so far, the words that are new in it].
     A new word comes in with the effect of the look, after the one before it. The words that were there stay still,
     also when one of them is corrected. Returns what went wrong. */
  const hear = async (button, box, parts) => {
    const wrong = [];
    await page.evaluate(() => { window.__say = undefined; window.__words = []; });
    await page.click(button);
    for (const [said, fresh] of parts) {
      const is = await page.evaluate(([said, box]) => {
        window.__hear(said);
        const el = document.querySelector(box), words = [...el.children], now = words.filter(w => w.className === 'heard'), late = now.map(w => parseFloat(w.style.animationDelay));
        const still = window.__words.every((w, i) => !words[i] || words[i] === w);
        window.__words = words;
        return { text: el.textContent, fresh: now.map(w => w.textContent).join(' '), still, moves: now.every(w => w.getAnimations().length === 1), turns: late.every((x, i) => x <= 500 && (!i || x > late[i - 1])) };
      }, [said, box]);
      const done = await page.waitForFunction(() => !document.querySelector('.heard'), null, { timeout: 3000 }).then(() => true, () => false);
      if (is.text !== said || is.fresh !== fresh || !is.still || !is.moves || !is.turns || !done) wrong.push(JSON.stringify({ said, ...is, done }));
    }
    await page.click(button);
    return wrong;
  };
  /* The last card of "How do I say it?": what was said, the answer, the note, and the meanings to choose from. */
  const sayCard = () => page.evaluate(() => {
    const c = [...document.querySelectorAll('.msg.say')].pop(), text = x => (c.querySelector(x) || { textContent: '' }).textContent;
    return { native: text('.he-live'), big: text('.big'), also: text('.also'), note: text('.note'), picks: [...c.querySelectorAll('.pick')].map(b => [...b.children].map(x => x.textContent).join(' = ')) };
  });
  const noteSays = what => page.waitForFunction(([source]) => new RegExp(source).test([...document.querySelectorAll('.msg.say .note')].pop().textContent), [what.source], { timeout: 3000 }).then(() => true, () => false);
  /* Everything in one of the app's stores on the device. */
  const saved = store => page.evaluate(name => new Promise(ok => {
    const r = indexedDB.open('speaking-app');
    r.onsuccess = () => { const q = r.result.transaction(name).objectStore(name).getAll(); q.onsuccess = () => { r.result.close(); ok(q.result); }; };
  }), store);
  const speak = async (text, button) => { await page.evaluate(t => { window.__say = t; }, text); await page.click(button); await page.waitForTimeout(80); await page.click(button); };

  /* "How do I say it?" (spec 5.9): one word comes from the dictionary with no AI, and a sentence works like the chat. */
  async function checkHowToSay() {
    const ask = async (he, done = '.big, .pick') => { const n = await page.$$eval('.msg.say', x => x.length); await speak(he, '#say'); await page.waitForFunction(([n, done]) => { const all = document.querySelectorAll('.msg.say'); return all.length > n && all[all.length - 1].querySelector(done); }, [n, done]); return sayCard(); };
    const words = async () => (await saved('words')).filter(w => w.sources.some(s => s.source === 'how-do-I-say-it')).map(w => w.text), played = () => page.evaluate(() => window.__tts.synth[window.__tts.synth.length - 1].text);
    let calls = aiCalls.length;
    const table = await ask('שולחן'), tableSaid = await played(), headache = await ask('כאב ראש');
    check('How do I say it?: one word comes from the dictionary, without the AI, and is saved', table.big === 'table' && tableSaid === 'table' && headache.big === 'headache' && /My words: headache\./.test(headache.note) && ['table', 'headache'].every((w, i, all) => all.includes(w)) && (await words()).includes('table') && (await words()).includes('headache') && aiCalls.length === calls, `${table.note} | ${aiCalls.length - calls} questions`);
    const boy = await ask('ילד');
    /* "boyy" is the spelling that the voice reads right (say-as.txt). */
    const boySaid = await page.waitForFunction(() => window.__tts.synth[window.__tts.synth.length - 1].text === 'boyy', null, { timeout: 3000 }).then(() => true, () => false);
    check('How do I say it?: the other words for the same meaning are there too, and the voice says only the first', boy.big === 'boy' && boy.also === 'Also: kid (noun), child' && !table.also && boySaid, `${boy.also} | said: ${await played()}`);
    /* ספר has four meanings, and the microphone writes all of them in the same way. */
    const before = await words(), playedBefore = await played(), book = await ask('ספר');
    await shot('04b-meanings');
    check('How do I say it?: a word with several meanings shows all of them, and saves nothing yet', book.picks.join(' | ') === 'סִפֵּר = told (a story or news) | סֵפֶר = book (noun) | סָפַר = counted (numbers) | סַפָּר = hairdresser' && !book.big && (await words()).length === before.length && (await played()) === playedBefore, book.picks.join(' | '));
    check('How do I say it?: the microphone does not stand out while a meaning is to be chosen', await page.evaluate(() => document.body.dataset.turn !== 'yes'));
    await page.click('.pick:nth-child(2)');
    await page.waitForFunction(() => document.body.dataset.turn === 'yes', null, { timeout: 4000 }).catch(() => {});
    const chosen = await sayCard(), added = (await words()).filter(w => !before.includes(w));
    check('How do I say it?: the meaning that is tapped is said and saved, and no other', chosen.big === 'book' && chosen.native === 'סֵפֶר' && (await played()) === 'book' && added.join() === 'book (noun)' && !chosen.picks.length && await page.evaluate(() => document.body.dataset.turn === 'yes'), added.join());
    /* Not a word of the dictionary as it is: the AI translates it, and the word is saved only if the dictionary links the two. */
    calls = aiCalls.length;
    const eating = await ask('אוכלים'), spoon = await ask('כפית');
    check('How do I say it?: a word in another form is translated by the AI, and its dictionary word is saved', eating.big === 'eating' && /My words: to eat\./.test(eating.note) && (await words()).includes('to eat'), eating.note);
    check('How do I say it?: a word that is not in the dictionary is translated by the AI, and not saved', spoon.big === 'teaspoon' && /not in the dictionary/.test(spoon.note) && !/Saved/.test(spoon.note) && !(await words()).some(w => /spoon/.test(w)) && aiCalls.length === calls + 2, spoon.note);
    await shot('04c-not-in-dictionary');
    /* A sentence: it is there before the AI has said what its words mean, and nobody waits for that. */
    second = 'later';
    const early = await ask('ראיתי עטלף'), free = await page.$eval('#mic', b => !b.disabled), picks = aiCalls[aiCalls.length - 1];
    for (let i = 0; !goOn && i < 40; i++) await page.waitForTimeout(25);
    second = ''; goOn();
    const all = await noteSays(/saw, bat \(animal\)\./);
    check('How do I say it?: a sentence appears at once, and all its words are saved with the meanings that the AI picks', early.big === 'I saw a bat' && !/Saved/.test(early.note) && free && all && isAboutWords(picks.system) && picks.messages[0].content.startsWith('The learner said: "ראיתי עטלף"\n\nI saw a bat\n'), (await sayCard()).note);
    /* Without the picks, only a word with one meaning is certain. */
    second = 'broken';
    await ask('ראיתי עטלף'); const certain = await noteSays(/My words: saw\./);
    second = '';
    check('How do I say it?: without an answer about the words, only what is certain is saved', certain, (await sayCard()).note);
  }

  /* First visit: Settings opens because there is no key. */
  await page.goto(base);
  await page.waitForSelector('#set[open]', { timeout: 3000 }).catch(() => {});
  check('Settings opens on the first visit (no key yet)', await page.$eval('#set', d => d.open));
  await shot('01-settings');

  /* The looks: tapping a picture changes the app at once, and it is kept without Save. This run then goes on in LOOK. */
  const look = () => page.evaluate(() => ({
    shown: document.documentElement.dataset.look, files: [...document.querySelectorAll('link[data-look]')].filter(l => l.media === 'all').map(l => l.dataset.look).join(),
    kept: (JSON.parse(localStorage.getItem('sp2_s')) || {}).look, picked: (document.querySelector('#lk input:checked') || {}).value,
    bar: document.querySelector('meta[name="theme-color"]').content, scene: !!document.querySelector('#scene').firstElementChild, name: document.querySelector('#lk input:checked + svg + span').textContent,
  }));
  const pick = async id => {
    await page.click(`#lk label:has([value="${id}"])`);
    if (LOOKS[id].scene) await page.waitForFunction(() => document.querySelector('#scene').firstElementChild, null, { timeout: 5000 }).catch(() => {});
    return look();
  };
  check('Looks: a new learner gets the default look', (await look()).shown === DEFAULT_LOOK && (await look()).picked === DEFAULT_LOOK, DEFAULT_LOOK);
  const order = [...Object.keys(LOOKS).filter(id => id !== LOOK), LOOK], wrong = [];
  for (const id of order) {
    const is = await pick(id);
    if (is.shown !== id || is.files !== id || (is.kept || DEFAULT_LOOK) !== id || is.picked !== id || is.bar !== LOOKS[id].bar || is.scene !== LOOKS[id].scene || !is.name) wrong.push(id + ' ' + JSON.stringify(is));
  }
  check('Looks: tapping a picture changes the app at once, without Save', !wrong.length, wrong.join(' | ') || order.join(', '));
  await page.reload();
  await page.waitForSelector('#set[open]', { timeout: 3000 }).catch(() => {});
  check('Looks: the chosen look is still there after a reload', (await look()).shown === LOOK && (await look()).picked === LOOK);
  await page.fill('#rk', 'test-key');
  await page.click('#save');
  check('Saving Settings closes it', !(await page.$eval('#set', d => d.open)));
  check('The key is stored only in this browser', (await page.evaluate(() => localStorage.getItem('sp2_s'))).includes('test-key'));
  await shot('02-home');
  check('Home shows Chat, Guide and Drills', (await page.$$('[data-go]')).length === 3);

  /* Chat */
  await page.click('[data-go="chat"]');
  await page.evaluate(() => { window.__audio.length = 0; window.__turns.length = 0; });
  await page.click('#go');
  await page.waitForSelector('.msg.tutor', { timeout: 5000 });
  check('Chat: the tutor starts the conversation', (await page.$$('.msg.tutor .sent')).length === 3);
  check('Chat: a phrase of the dictionary is one word to tap ("give up")', await page.$$eval('.w', ws => ws.some(w => w.textContent === 'give up')));
  const line = () => page.$eval('.line.he', l => ({ hidden: l.classList.contains('hide') && !l.classList.contains('shown'), blurred: getComputedStyle(l.querySelector('.t')).filter !== 'none' || getComputedStyle(l.querySelector('.t')).color === 'rgba(0, 0, 0, 0)', text: l.querySelector('.t').textContent }));
  const covered = await line();
  await page.click('.line.he .t');
  const opened = await line();
  check('Chat: the Hebrew translation is hidden until it is tapped', covered.hidden && covered.blurred && !opened.hidden && !opened.blurred && opened.text === tutorReply.sentences[0].he, opened.text);
  const request = aiCalls.filter(c => isAboutWords(c.system));
  check('Chat: the AI picks the meaning of a word from the entries of the dictionary', request.length === 1 && request[0].temperature === 0 && /^\d+\. bat: a\) bat \(sports\) = מחבט; b\) bat \(animal\) = עטלף$/m.test(request[0].messages[0].content) && !/nice:/.test(request[0].messages[0].content), request.length + ' question');
  check('Chat: only then the message appears, and until then the dots are there', seen.length === 1 && seen[0].messages === 0 && seen[0].dots && seen[0].played === 0, JSON.stringify(seen[0]));
  /* The tutor's sentences play in full, one after the other, and the later ones are made while
     the first plays (spec 3.2, Streaming by sentence). */
  await page.waitForFunction(() => window.__audio.slice(window.__audio.indexOf('play')).filter(x => x === 'end').length >= 3, null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  const audio = await page.evaluate(() => ({ played: window.__audio.slice(), synth: window.__tts.synth.slice(-3) }));
  /* An "end" before the first "play" belongs to the moment of silence played by the first tap. */
  audio.played = audio.played.slice(audio.played.indexOf('play')).filter(x => x !== 'late end');
  check('Chat: every sentence plays to the end, in order', audio.played.join() === 'play,end,play,end,play,end', audio.played.join(', '));
  check('Chat: the later sentences are prepared while the first plays', audio.synth.map(x => x.text).join('|') === tutorReply.sentences.map(x => x.en).join('|') && audio.synth[2].at - audio.synth[0].at < 600);
  const turns = await page.evaluate(() => window.__turns);
  check('Chat: the learner\'s turn begins when the tutor has finished speaking', turns.length > 0 && turns.every(done => done.filter(x => x === 'play').length === 3 && done[done.length - 1] !== 'play'), turns.map(done => done.join(', ')).join(' | '));
  /* Two pictures of the microphone, with its turn and without. Nothing moves in them, as on a phone that asks for that. */
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const mic = await page.locator('#mic').boundingBox(), around = { x: mic.x - 30, y: mic.y - 30, width: mic.width + 60, height: mic.height + 30 };
  const micWith = async turn => { await page.evaluate(turn => { document.body.dataset.turn = turn; }, turn); await page.waitForTimeout(80); return (await page.screenshot({ clip: around })).toString('base64'); };
  /* How many dots of the first picture have another colour in the second. */
  const changed = (...two) => page.evaluate(async two => {
    const [a, b] = await Promise.all(two.map(async png => {
      const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d'); c.drawImage(img, 0, 0);
      return c.getImageData(0, 0, img.width, img.height).data;
    }));
    let n = a.length === b.length ? 0 : a.length;
    for (let i = 0; n < a.length && i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n += 4;
    return n / 4;
  }, two);
  const calm = await micWith(''), stands = await micWith('yes'), more = await changed(calm, stands), rest = await changed(calm, await micWith(''));
  check('Chat: the microphone stands out on the learner\'s turn, also when nothing may move', more > 400 && rest < 40, `${more} dots change, and ${rest} stay changed`);
  await micWith('yes'); await page.emulateMedia({ reducedMotion: null });
  /* Stopping: the mic stops the tutor, and a sentence still being made is not played afterwards. */
  /* The page itself makes the second tap, soon after the first: two clicks from here can be far apart on a busy computer. */
  await page.evaluate(() => {
    const play = document.querySelector('.sent .ic[data-a="target"]');
    window.__audio.length = 0;
    play.addEventListener('click', () => setTimeout(() => play.click(), 120), { once: true });
  });
  await page.click('.sent .ic[data-a="target"]');
  await page.waitForFunction(() => window.__audio.includes('end'), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  check('Chat: a quick double tap on play plays the sentence once, with no voice problem', (await page.evaluate(() => window.__audio.filter(x => x.startsWith('end')).length)) === 1 && !(await page.$eval('#toast', el => !el.hidden && /Voice problem/.test(el.textContent))));
  await shot('03-chat');
  /* Tapping a word: { mean: the big translation, all: everything the window says }. */
  const tapped = async w => {
    await page.locator('.w', { hasText: new RegExp('^' + w + '$') }).first().click(); await page.click('#wy'); await page.waitForSelector('#wp');
    await page.waitForTimeout(100);
    const said = await page.$eval('#wd', d => ({ mean: d.querySelector('.mean') ? d.querySelector('.mean').textContent : '', all: d.textContent.replace(/\s+/g, ' ') }));
    await shot('03b-' + w.replace(/\W+/g, '-')); await page.click('#wd .close');
    return said;
  };
  const calls = aiCalls.length, nice = await tapped('nice'), sounds = await tapped('sounds'), coffee = await tapped('coffee');
  check('Chat: a tapped word shows the translation of the dictionary, without the AI', nice.mean === 'נֶחְמָד' && !/נעים/.test(nice.all) && sounds.mean === 'לְהִשָּׁמַע' && /In the dictionary: to sound/.test(sounds.all) && coffee.mean === 'קָפֶה' && aiCalls.length === calls, `nice = ${nice.mean}, sounds = ${sounds.mean}`);
  check('Chat: a tapped word is saved for practice', [nice, sounds, coffee].every(x => /Saved to My words/.test(x.all)));
  const heavier = await tapped('heavier'), has = await tapped('has'), have = await tapped('have'), a = await tapped('a'), your = await tapped('Your');
  check('Chat: "heavier" is כבד יותר, and "heavy" in the dictionary', heavier.mean === 'כָּבֵד יוֹתֵר' && /heavy = כָּבֵד/.test(heavier.all), heavier.all.slice(0, 90));
  check('Chat: "has" saves "he has", and "have" in "I have seen" is only a helper', /he has/.test(has.all) && has.mean === 'יֵשׁ לוֹ' && /Saved to My words/.test(has.all) && /only helps another verb/.test(have.all) && !/Saved/.test(have.all), have.all.slice(0, 90));
  check('Chat: small words can be tapped, too', /no word for this/.test(a.all) && /^שֶׁלְּךָ/.test(your.mean), your.mean);
  const bat = await tapped('bat');
  check('Chat: a word with several meanings shows the one that the AI picked for this sentence', bat.mean === 'עֲטַלֵּף' && /bat \(animal\)|Saved to My words/.test(bat.all) && !/It can also mean/.test(bat.all), bat.all.slice(0, 90));
  const castle = await tapped('sandcastle');
  check('Chat: only a word that is not in the dictionary is translated by the AI, and it is not saved', castle.mean === 'ארמון חול' && /not in the dictionary/.test(castle.all) && !/Saved/.test(castle.all), castle.all.slice(0, 90));
  check('Chat: no tap asks the AI anything', aiCalls.length === calls, `${aiCalls.length - calls} questions`);
  const heard = await hear('#mic', '.user.live', [['I', 'I'], ['I go', 'go'], ['I goed to my', 'to my'], ['I goed', ''], ['I goed home yesterday', 'home yesterday']]);
  check('Chat: each new word comes in with the effect of the look, and the others stay still', !heard.length, heard.join(' | '));
  await page.waitForFunction(() => document.querySelectorAll('.msg.tutor').length === 2, null, { timeout: 5000 });
  const fixes = await page.$$eval('.sent.fix', els => els.map(e => [e.querySelector('.en .t').textContent, e.querySelector('.he .t').textContent, e.previousElementSibling === null, [...e.querySelectorAll('.w')].map(w => w.textContent).join(' ')].join(' | ')));
  check('Chat: a mistake is said right first, with words to tap', fixes.length === 1 && fixes[0] === 'We say: I went home yesterday. | אומרים: הלכתי הביתה אתמול. | true | We say I went home yesterday', fixes.join(' // '));
  await shot('03c-correction');
  check('Chat: what the learner said is sent to the tutor', aiCalls.some(c => c.messages.some(m => m.content.startsWith('I goed home yesterday'))));
  const heardHe = await hear('#say', '.say.live .he-live', [['אני', 'אני'], ['אני רוצה מים', 'רוצה מים']]);
  check('Chat: the Hebrew words of How do I say it? come in the same way', !heardHe.length, heardHe.join(' | '));
  await page.waitForSelector('.msg.say .big', { timeout: 5000 });
  check('Chat: How do I say it? shows the English phrase', (await page.textContent('.msg.say .big')) === 'I want water');
  await noteSays(/to want, water\./);
  await shot('04-howdoisay');
  await checkHowToSay();
  await page.click('#end');
  await page.waitForSelector('#sum[open]', { timeout: 5000 });
  check('Chat: End session shows the summary', (await page.textContent('#sum')).includes('Good talk today'));
  await shot('05-summary');
  await page.click('#sum .close');
  check('Chat: after the summary the app is back home', await page.evaluate(() => document.body.dataset.view === 'home'));

  /* My words */
  await page.click('#wb'); await page.waitForSelector('#wl[open]');
  const listed = await page.$$eval('#wl .row b', bs => bs.map(b => b.textContent));
  check('My words lists the saved words', listed.includes('coffee') && listed.length >= 3, listed.join(', '));
  check('My words does not blame a word for a grammar mistake ("goed")', listed.some(w => /^water\b/.test(w)) && !listed.some(w => /^to go\b/.test(w)), listed.join(', '));
  check('My words gets a word from the summary only when there is a reason', listed.includes('house') && !listed.some(w => /plan/.test(w)));
  await shot('06-mywords');
  await page.click('#wl .close');

  /* Guide */
  await page.click('[data-go="guide"]');
  await page.click('#go');
  await page.waitForSelector('.msg.tutor', { timeout: 5000 });
  check('Guide: the tutor gets the Guide instructions', /Guide lesson/.test(lastToTutor().system));
  check('Guide: the weak spot from the last session reaches the tutor', /past tense of go/.test(lastToTutor().system));
  await shot('07-guide');
  await page.click('#back');
  await page.waitForSelector('#sum[open]', { timeout: 5000 }).catch(() => {});
  if (await page.$eval('#sum', d => d.open)) await page.click('#sum .close');

  /* Drills */
  const json = async f => JSON.parse(await readFile(join(ROOT, 'packs/en-he/drills', f), 'utf8'));
  const dicts = { en: await json('dictionary-en.json'), he: await json('dictionary-he.json') }, { sentences } = await json('sentences.json');
  const keep = (store, record) => page.evaluate(([name, value]) => new Promise(ok => {
    const r = indexedDB.open('speaking-app');
    r.onsuccess = () => { const t = r.result.transaction(name, 'readwrite'); t.objectStore(name).put(value); t.oncomplete = () => { r.result.close(); ok(); }; };
  }), [store, record]);
  const text = sel => page.textContent(sel);
  /* The drill on screen: { kind: 'new', 'word' or 'sentence', lang, text }, or null on the last card. */
  const drill = async () => {
    await page.waitForSelector('#drills .prompt, #dagain', { timeout: 5000 });
    return page.evaluate(() => {
      const q = x => document.querySelector('#drills ' + x);
      if (q('#dagain')) return null;
      return { kind: q('#dknow') ? 'new' : q('.tok') ? 'sentence' : 'word', lang: q('.prompt').closest('[lang]').lang, text: q('.prompt').textContent };
    });
  };
  /* The group of a word on screen, in the other language, and a right answer to a drill. */
  const partners = d => dicts[d.lang === 'en' ? 'he' : 'en'].groups.find(x => x.id === dicts[d.lang].groups.find(g => g.words.some(w => w.text === d.text)).id).words;
  const rightAnswer = d => d.kind === 'sentence' ? plainAnswer(sentences.find(x => x.text === d.text).answers) : partners(d)[0].accepted[0];
  const answer = async said => { await speak(said, '#dmic'); await page.waitForSelector('#dres .verdict', { timeout: 5000 }); };
  const weakWords = async () => (await saved('words')).filter(w => [w.understand, w.say].some(r => r && r.weak)).map(w => w.text).sort().join();
  const settled = () => page.waitForTimeout(120); // the time to save a drill
  /* The right answer with one word left out, when that is one certain mistake in the grammar:
     { said, kind }, or undefined. */
  const drillsData = toDrillsData({ target: dicts.en, native: dicts.he, sentences: { sentences } }, pack.drills.hearing);
  const spoil = d => {
    const s = drillsData.sentences.find(x => x.text === d.text), words = rightAnswer(d).split(' ');
    return words.map((_, i) => words.filter((_, j) => j !== i).join(' ')).map(said => ({ said, found: findMistakes(drillsData, pack, s, said) }))
      .filter(x => !checkSentenceAnswer(drillsData, s, x.said) && x.found.sure && x.found.mistakes.length === 1 && (d.lang === 'he' || pack.grammar[x.found.mistakes[0].kind].heard))
      .map(x => ({ said: x.said, kind: x.found.mistakes[0].kind }))[0];
  };
  /* The answer for another meaning of the word on screen: "להפסיד" for "to lose (no longer have)", or undefined. */
  const otherMeaning = d => {
    const bare = stripLabel(d.text), { groups } = dicts[d.lang], own = groups.find(g => g.words.some(w => w.text === d.text));
    const prompt = { lang: d.lang, group: String(own.id), word: own.words.findIndex(w => w.text === d.text) };
    return bare === d.text ? undefined : groups.flatMap(g => g.words).filter(w => stripLabel(w.text) === bare)
      .flatMap(w => partners({ lang: d.lang, text: w.text }).map(p => p.accepted[0])).find(said => checkWordAnswer(drillsData, prompt, said).result === 'meaning');
  };
  let spoiled = null; // the mistake that was made, for the checks after Drills
  const callsBefore = aiCalls.length;

  /* What to try, one thing for each drill of its kind; every other drill is answered right. Each one
     ends by leaving the drill, and returns 'skipped' or 'known' when the drill was not tested. fits:
     which drills it can be tried on. */
  const todo = {
    new: [
      async d => {
        await shot('08-drill-new');
        check('Drills, new word: Next is the main button, and there is no test and no Skip', await page.$eval('#dnext', b => b.className === 'main') && !(await page.$('#dskip')), d.text);
        check('Drills: the most common words are not taught as new (intermediate level)', !/^(you|I|me|to be|was)\b/.test(d.text));
        await speak(d.text.replace(/ \(.*/, ''), '#dmic');
        await page.waitForSelector('#dv.ok', { timeout: 3000 });
        await page.click('#dnext'); await settled();
        const r = (await saved('words')).find(w => w.text === d.text), next = await drill();
        check('Drills, new word: Next marks it as learned, without testing it', !!r && r.understand.level === 1 && r.say.level === 1 && r.understand.right === 0 && next.text !== d.text);
      },
      async d => {
        await page.click('#dknow'); await settled();
        const r = (await saved('words')).find(w => w.text === d.text);
        check('Drills, new word: "I already know this word" moves it far ahead', !!r && r.understand.level === 4 && r.say.level === 4);
        return 'known';
      },
    ],
    word: [
      async d => {
        const before = JSON.stringify(await saved('words')), right = rightAnswer(d);
        await shot('09-drill-word');
        const heard = await hear('#dmic', '#dheard', [['xyz', 'xyz'], ['xyz abc', 'abc']]);
        check('Drills: the words of an answer come in the same way', !heard.length, heard.join(' | '));
        await page.waitForSelector('#dres .verdict', { timeout: 5000 });
        await shot('10-drill-wrong');
        const card = await text('#drills .card');
        check('Drills: a wrong answer is only called wrong, and the right one stays hidden', /Not quite/.test(card) && /xyz/.test(card) && partners(d).every(w => !card.includes(w.text)), `${d.text}: ${right}`);
        check('Drills: nothing is saved while the learner can still try again', JSON.stringify(await saved('words')) === before && !(await page.$('#dnext')));
        await answer(right);
        check('Drills: saying it again, right, counts as right', !!(await page.$('#dres .verdict.ok')));
        await shot('10b-drill-right');
        await page.click('#dnext'); await settled();
      },
      async d => {
        await answer('xyz');
        await page.click('#dshow');
        await shot('10c-drill-shown');
        check('Drills: Show the answer shows it', (await text('#dres')).includes(partners(d)[0].text));
        await page.click('#dnext'); await settled();
        check('Drills: moving on from a shown answer marks the word as weak', (await weakWords()).split(',').some(w => w === d.text || partners(d).some(p => p.text === w)));
        return 'wrong';
      },
      async d => {
        const before = JSON.stringify(await saved('words'));
        await page.click('#dskip'); await settled();
        const next = await drill();
        check('Drills: Skip moves on and saves nothing', JSON.stringify(await saved('words')) === before && (!next || next.text !== d.text));
        return 'skipped';
      },
      async () => {
        await page.click('#dshow');
        check('Drills: "I said it right" is only offered after an answer', !(await page.$('#dright')));
        await page.click('#dnext'); await settled();
        return 'wrong';
      },
      async () => {
        const before = await weakWords();
        await answer('xyz');
        await page.click('#dshow'); await page.click('#dright'); await settled();
        check('Drills: "I said it right" counts as right', (await weakWords()).split(',').every(w => before.split(',').includes(w)));
      },
      Object.assign(async d => {
        const said = otherMeaning(d);
        await answer(said);
        const card = await text('#dres');
        check('Drills: the answer for another meaning of the word says so', card.includes(uiText('drills.meaningTitle')) && card.includes(uiText('drills.meaning')), `${d.text} <- ${said}`);
        await shot('10d-drill-other-meaning');
        await answer(rightAnswer(d));
        await page.click('#dnext'); await settled();
      }, { fits: d => !!otherMeaning(d) }),
    ],
    sentence: [
      Object.assign(async d => {
        const before = await weakWords(), label = uiText('grammar.' + (spoiled = spoil(d)).kind);
        await shot('19-drill-sentence');
        await answer(spoiled.said);
        const card = await text('#drills .card');
        check('Drills, sentence: a grammar mistake makes it wrong, and nothing is given away yet', /Not quite/.test(card) && !card.includes(rightAnswer(d)) && !card.includes(label), `${d.text} <- ${spoiled.said}`);
        await page.click('#dshow');
        await shot('19b-drill-sentence-shown');
        const shown = await text('#dres');
        check('Drills, sentence: then the answer and what to practice are shown', shown.toLowerCase().includes(rightAnswer(d).toLowerCase()) && shown.includes(label), label);
        await page.click('#dnext'); await settled();
        const spot = (await saved('notes')).find(n => n.grammar === spoiled.kind);
        check('Drills, sentence: the grammar is saved as a weak spot, and no word is blamed', !!spot && spot.said === spoiled.said && (await weakWords()) === before);
        return 'wrong';
      }, { fits: d => !!spoil(d) }),
      async () => {
        const before = await weakWords(), notes = JSON.stringify(await saved('notes'));
        await answer('another way to say it');
        const card = await text('#dres');
        check('Drills, sentence: an answer in other words is not called wrong', /not the answer I have/.test(card) && !/Not quite/.test(card));
        await shot('19c-drill-sentence-other');
        await page.click('#dshow'); await page.click('#dright'); await settled();
        check('Drills, sentence: "I said it right" counts as right, and saves no weak spot', (await weakWords()).split(',').every(w => before.split(',').includes(w)) && JSON.parse(notes).length === (await saved('notes')).length);
      },
      async d => {
        await page.click('#drills .tok');
        await page.waitForSelector('#wd[open]', { timeout: 3000 });
        const mean = (await text('#wd .mean')).trim();
        await page.click('#wd .close');
        await settled();
        const tapped = (await saved('words')).sort((a, b) => b.modified - a.modified)[0].text;
        await answer(rightAnswer(d));
        await page.click('#dnext'); await settled();
        check('Drills, sentence: a tapped word shows its meaning, and counts as not known', !!mean && (await weakWords()).split(',').includes(tapped), `${tapped} = ${mean}`);
      },
    ],
  };
  await page.click('[data-go="drills"]');
  await page.click('#dgo');
  let sessions = 0, tested = 0, firstLength = 0;
  while (sessions < 25 && Object.values(todo).some(list => list.length)) {
    const count = { right: 0, wrong: 0, skipped: 0 };
    let d, length = 0;
    while ((d = await drill()) && length < 30) {
      const at = todo[d.kind].findIndex(x => !x.fits || x.fits(d)), step = at < 0 ? null : todo[d.kind].splice(at, 1)[0];
      let done = step ? await step(d) : null;
      if (!step) {
        if (d.kind !== 'new') { await answer(rightAnswer(d)); if (!(await page.$('#dres .verdict.ok'))) check('Drills: a right answer is marked right', false, `${d.text}: ${rightAnswer(d)}`); tested++; }
        await page.click('#dnext');
      }
      if (done === 'known') continue; // another drill takes its place
      length++;
      if (d.kind !== 'new') count[done || 'right']++;
    }
    sessions++;
    if (sessions === 1) {
      firstLength = length;
      await shot('11-drill-done');
      const end = await text('#drills .card');
      check('Drills: the last card counts only the drills that were tested', end.includes(`${count.right} of ${count.right + count.wrong} right`) && (!count.skipped || end.includes(`Skipped: ${count.skipped}`)), JSON.stringify(count));
    }
    await page.click('#dagain');
    await page.waitForSelector('#dagain', { state: 'detached' });
  }
  check('Drills: a session has 10 drills', firstLength === 10, String(firstLength));
  check('Drills: everything was tried, and right answers are marked right', Object.values(todo).every(list => !list.length), `${sessions} sessions, ${tested} more answers`);
  check('Drills: the AI was never asked', aiCalls.length === callsBefore, `${sessions} sessions`);
  check('Drills: the drill count is saved', (await saved('meta')).some(m => m.id === 'drills' && m.value > 0));
  check('Drills: the sentences asked are saved, so other ones come first next time', (await saved('meta')).some(m => m.id === 'asked' && Object.keys(m.value).length > 0));
  /* Three right answers in a row with the same grammar close a weak spot, and that may have happened
     above. Then it is not shown any more; it is opened again for the checks that follow. */
  const spot = (await saved('notes')).find(n => n.grammar === spoiled.kind);
  if (spot.right >= FIXED_AFTER) {
    await page.click('#back'); await page.click('#wb'); await page.waitForSelector('#wl[open]');
    check('My words: grammar that was practiced enough is not shown any more', !(await text('#wl')).includes(uiText('grammar.' + spoiled.kind)));
    await keep('notes', { ...spot, right: 0 });
    await page.click('#wl .close');
  } else { await page.click('#back'); await keep('notes', { ...spot, right: 0 }); }
  await page.click('#wb'); await page.waitForSelector('#wl[open]');
  const mine = await text('#wl');
  check('My words: Drills fill the score dots', mine.includes('●'));
  check('My words: shows the grammar to work on', mine.includes(uiText('grammar.' + spoiled.kind)) && mine.includes("The tutor's notes"));
  await shot('06b-mywords-grammar');
  await page.click('#wl .close');

  /* Drills need no API key. */
  await page.click('#sb'); await page.fill('#rk', ''); await page.click('#save');
  await page.click('[data-go="drills"]');
  await page.selectOption('#dm', 'sentences');
  await page.click('#dgo');
  for (let d, tries = 0; (d = await drill()) && tries < 12; tries++) {
    if (d.kind !== 'sentence') { if (d.kind === 'word') await answer(rightAnswer(d)); await page.click('#dnext'); continue; }
    await answer('something else');
    check('Drills, no key: an answer in other words is not called wrong', /not the answer I have/.test(await text('#dres')), (await text('#dres')).slice(0, 60));
    await shot('19d-drill-no-key');
    await answer(rightAnswer(d));
    check('Drills, no key: a stored answer is right', !!(await page.$('#dres .verdict.ok')));
    break;
  }
  await page.click('#back');
  await page.click('[data-go="drills"]');
  await page.selectOption('#dm', 'mixed');
  await page.click('#sb'); await page.fill('#rk', 'test-key'); await page.click('#save');

  /* Leaving at once, before the first drill is there: it must not start behind the home screen. */
  const spokenBefore = await page.evaluate(() => { const n = window.__spoken.length + window.__tts.synth.length; document.querySelector('#dgo').click(); document.querySelector('#back').click(); return n; });
  await page.waitForFunction(() => document.body.dataset.view === 'home'); await page.waitForTimeout(200);
  check('Drills: leaving while it loads starts nothing', await page.evaluate(n => document.querySelector('#drills').innerHTML === '' && window.__spoken.length + window.__tts.synth.length === n, spokenBefore));

  /* The microphone is blocked, or hears nothing: the message says which. */
  await page.click('[data-go="drills"]');
  await page.click('#dgo');
  await page.waitForSelector('#dmic');
  const micSays = async (error, mic) => {
    await page.evaluate(e => { window.__micError = e; document.querySelector('#toast').textContent = ''; }, error);
    await page.click(mic);
    await page.waitForFunction(() => document.querySelector('#toast').textContent);
    await page.waitForTimeout(60);
    await page.evaluate(() => { window.__micError = ''; });
    const said = await text('#toast');
    await page.click('#toast'); // a tap closes it; otherwise it lies over the Back button for some seconds
    return said;
  };
  const blocked = await micSays('not-allowed', '#dmic'), silent = await micSays('no-speech', '#dmic');
  check('Drills: a blocked microphone and an empty recording each get their own message', /Microphone blocked/.test(blocked) && /Didn't catch that/.test(silent), blocked + ' | ' + silent);

  /* After a pause the browser stops listening by itself: a word is then checked, a sentence waits for the tap. */
  const now = await drill();
  await page.evaluate(() => { window.__phrases = ['xyz']; });
  await page.click('#dmic');
  await page.waitForTimeout(200);
  check('Drills: a word ends the recording by itself, a sentence waits for the tap', await page.$eval('#dmic', b => b.classList.contains('rec')) === (now.kind === 'sentence'), now.kind);
  await page.evaluate(() => { window.__phrases = null; });
  await page.click('#back');
  await still();

  /* A finger close to the edge of a button, which moves when it is pressed. */
  const mode = await page.locator('[data-go="drills"]').boundingBox();
  await page.mouse.move(mode.x + mode.width / 2, mode.y + 3);
  await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up();
  const counted = await page.waitForFunction(() => document.body.dataset.view === 'drills', null, { timeout: 2000 }).then(() => true, () => false);
  check('Buttons: a tap at the edge of a button counts, although the button moves', counted);
  if (counted) await page.click('#back');
  await page.waitForFunction(() => document.body.dataset.view === 'home'); await still();

  /* A tap while the new screen is still coming in. Everything moves ten times slower here, so that the tap is in time. */
  const film = await context.newCDPSession(page), pace = playbackRate => film.send('Animation.setPlaybackRate', { playbackRate });
  await film.send('Animation.enable'); await pace(.1);
  await page.click('[data-go="drills"]');
  await page.waitForFunction(() => document.body.dataset.view === 'drills');
  const go = await page.locator('#dgo').boundingBox(), moving = await page.evaluate(() => document.documentElement.dataset.move);
  await page.mouse.click(go.x + go.width / 2, go.y + go.height / 2);
  const started = await page.waitForSelector('#drills .prompt', { timeout: 2000 }).then(() => true, () => false);
  await pace(1); await still();
  check('Moving between screens: a tap on a screen that is still coming in goes through', moving === 'in' && started, `moving: ${moving}, started: ${started}`);
  if (!started) await page.click('#dgo');

  /* Leaving while the microphone is on: what was heard must not reach the next screen. */
  await page.waitForSelector('#dmic');
  await page.evaluate(() => { window.__say = 'house'; });
  await page.click('#dmic');
  await page.click('#back');
  await still(); await page.waitForTimeout(150);
  check('Drills: leaving while recording answers nothing', await page.evaluate(() => document.body.dataset.view === 'home' && document.querySelector('#drills').innerHTML === ''));
  const before = aiCalls.length;
  await page.click('[data-go="chat"]');
  await page.click('#go');
  await page.waitForSelector('.msg.tutor', { timeout: 5000 });
  /* The free limit of one AI model is reached: the next one answers. When all are, the message says how long to wait. */
  const used = () => lastToTutor().model, first = used();
  busy.add('openai/gpt-oss-120b');
  await speak('hello again', '#mic');
  await page.waitForFunction(() => document.querySelectorAll('.msg.tutor').length === 2);
  check('Chat: when an AI model reaches its free limit, the next one answers', /gpt-oss-120b/.test(first) && /llama-3.3/.test(used()), first + ' | ' + used());
  busy.add('llama-3.3-70b-versatile');
  await speak('are you there', '#mic');
  await page.waitForFunction(() => /limit/.test(document.querySelector('#toast').textContent));
  check('Chat: when every model has, the message says how long to wait', /Try again in 68 seconds/.test(await text('#toast')), await text('#toast'));
  busy.clear();
  const chatMic = await micSays('network', '#mic');
  check('Chat: with no internet for the microphone, the message says so', /needs an internet connection/.test(chatMic) && !(await page.$('.live')), chatMic);
  await page.evaluate(() => { window.__phrases = ['I went', 'to the beach']; });
  await page.click('#mic');
  await page.waitForTimeout(250);
  const listening = await page.$eval('#mic', b => b.classList.contains('rec'));
  await page.click('#mic');
  await page.waitForFunction(() => document.querySelectorAll('.msg.tutor').length === 3);
  await page.evaluate(() => { window.__phrases = null; });
  check('Chat: a pause does not end the recording, and the parts are joined', listening && lastToTutor().messages.some(m => m.content.startsWith('I went to the beach\n')));
  await page.evaluate(() => { window.__say = 'this should not be sent'; });
  await page.click('#mic');
  await page.click('#back');
  await page.waitForTimeout(300);
  if (await page.$eval('#sum', d => d.open)) await page.click('#sum .close');
  check('Chat: the tutor is told about the grammar weak spot from Drills', [pack.grammar[spoiled.kind].about, pack.grammar[spoiled.kind].heard].some(x => x && aiCalls[before].system.includes(x)));
  check('Chat: leaving while recording sends nothing to the tutor', !aiCalls.slice(before).some(c => c.messages.some(m => m.content === 'this should not be sent')));

  /* Settings: the voice list, and the interface in Hebrew (spec 9). */
  await page.click('#sb');
  check('Settings: 25 tutor voices plus the default', (await page.$$('#vo option')).length === 26);
  await page.selectOption('#vo', 'Maeve');
  await page.click('#vtry');
  await page.waitForFunction(() => window.__tts.synth.some(x => x.voice === 'Maeve'), null, { timeout: 5000 }).catch(() => {});
  check('Settings: Try this voice speaks with the chosen voice', await page.evaluate(() => window.__tts.voices.includes('Maeve') && window.__tts.synth.some(x => x.voice === 'Maeve' && /English tutor/.test(x.text))));
  await page.selectOption('#vo', 'Harper');
  await page.selectOption('#ui', 'he');
  await shot('12-settings-en');
  await page.click('#save');
  check('Hebrew interface: the page turns right-to-left', await page.evaluate(() => document.documentElement.dir === 'rtl' && document.documentElement.lang === 'he'));
  check('Hebrew interface: the home screen is in Hebrew', (await page.textContent('#home')).includes('שיחה חופשית'));
  check('Hebrew interface: the voice choice is saved', await page.evaluate(() => JSON.parse(localStorage.getItem('sp2_s')).voice === 'Harper'));
  await shot('13-home-he');
  second = 'silent'; noHebrew = true;
  await page.click('[data-go="chat"]');
  await page.click('#go');
  const asked = Date.now(), came = await page.waitForSelector('.msg.tutor', { timeout: 9000 }).then(() => (Date.now() - asked) / 1000, () => 0);
  check('Chat: when the AI does not answer about the words, the message comes all the same, a few seconds later', came > 4 && came < 8, came.toFixed(1) + ' seconds');
  check('Hebrew interface: English sentences stay left-to-right', await page.$eval('.line.en', l => l.dir === 'ltr' && getComputedStyle(l).direction === 'ltr'));
  check('Hebrew interface: the buttons are in Hebrew', (await page.textContent('#say')) === 'איך אומרים?');
  /* Without the picks of the AI a word shows what the code thinks, and says what else it may be. */
  const guess = await tapped('bat'), none = await tapped('sandcastle');
  check('Chat: without the AI, a word with several meanings says what else it can mean', guess.mean === 'מַחְבֵּט' && guess.all.includes(STRINGS.he['word.others'] + ' עֲטַלֵּף') && !none.mean && none.all.includes(STRINGS.he['word.failed']), guess.all.slice(0, 90));
  /* A translation that did not arrive. The line says so when it is opened, and a tap asks for it again. */
  const says = said => page.waitForFunction(said => document.querySelector('.line.he .t').textContent === said, said).then(() => true, () => false);
  second = 'broken'; noHebrew = false;
  await page.click('.line.he .t');
  const toldSo = await says(STRINGS.he['talk.noTranslation']);
  await shot('14-chat-he');
  second = '';
  await page.click('.line.he .t');
  check('Chat: a translation that did not arrive comes after a tap', toldSo && await says(tutorReply.sentences[0].he), await text('.line.he .t'));
  await page.click('#back');
  await page.waitForTimeout(300);
  if (await page.$eval('#sum', d => d.open)) await page.click('#sum .close');
  await page.click('[data-go="drills"]');
  await shot('15-drills-he');
  await page.click('#dgo');
  await page.waitForSelector('#drills .card .kind', { timeout: 5000 });
  await shot('16-drill-he');
  check('Hebrew interface: no raw text keys on screen', !/\b(?:drills|talk|set|app|home|words|word|common|sum)\.[a-z][A-Za-z]+\b/.test(await page.evaluate(() => document.body.innerText)));
  await page.click('#back');
  await page.click('#sb');
  await shot('17-settings-he');

  /* The looks move with what happens in the app, so <body> must say all of it (looks.js). */
  const told = new Set(await page.evaluate(() => [...window.__told]));
  const untold = ['view=home', 'view=talk', 'view=drills', 'mode=chat', 'mode=guide', 'mic=rec', 'mic=say', 'mic=busy', 'mic=', 'voice=target', 'voice=native', 'voice=', 'turn=yes', 'turn=', 'ask=target', 'ask=native',
    ...['new', 'good', 'ask', 'rec', 'wrong', 'maybe', 'right', 'shown', ''].map(x => 'drill=' + x)].filter(x => !told.has(x));
  check('Looks: the page tells them everything that happens', !untold.length, untold.join(', '));

  /* Backup: save a file, empty the database, and restore it (spec 8). The look comes back too. */
  const wordsBefore = await page.evaluate(() => document.querySelector('#wb').textContent);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#bexp')]);
  const backupPath = join(tmpdir(), `speaking-backup-${process.pid}.json`);
  await download.saveAs(backupPath);
  const backup = JSON.parse(await readFile(backupPath, 'utf8'));
  check('Backup: the file holds the words and no API key', backup.words.length > 0 && !JSON.stringify(backup).includes('test-key'), backup.words.length + ' words');
  await page.evaluate(() => new Promise(ok => { const r = indexedDB.open('speaking-app'); r.onsuccess = () => { const t = r.result.transaction('words', 'readwrite'); t.objectStore('words').clear(); t.oncomplete = ok; }; }));
  await page.reload();
  await page.waitForTimeout(500);
  const emptied = await page.evaluate(() => document.querySelector('#wb').textContent);
  await page.click('#sb');
  await pick(order[0]);
  await page.setInputFiles('#bfile', backupPath);
  await page.waitForTimeout(500);
  check('Backup: restoring brings the words back', (await page.evaluate(() => document.querySelector('#wb').textContent)) === wordsBefore, `${wordsBefore} → ${emptied} → restored`);
  check('Backup: the restore message is shown', /שוחזרו|Restored/.test(await page.textContent('#toast')));
  const back = await look();
  check('Backup: restoring brings the look back', back.shown === LOOK && back.kept === LOOK && back.picked === LOOK, `${order[0]} → ${back.shown}`);
  await shot('18-restored');
  await page.setInputFiles('#bfile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await page.waitForTimeout(300);
  check('Backup: a file that is not a backup is refused', /אינו גיבוי|not a backup/.test(await page.textContent('#toast')));
  await rm(backupPath);

  /* A look that this version does not know, for example one that was taken out. */
  await page.evaluate(() => localStorage.setItem('sp2_s', JSON.stringify({ ...JSON.parse(localStorage.getItem('sp2_s')), look: 'no such look' })));
  await page.reload();
  await page.waitForFunction(() => document.querySelector('#lk input:checked'));
  check('Looks: with a look it does not know, the app shows the default one', (await look()).shown === DEFAULT_LOOK && (await look()).picked === DEFAULT_LOOK);

  check('Every text fits the screen, and is large enough to read', !misfits.length, [...new Set(misfits)].slice(0, 5).join(' | '));
  check('No errors in the page', errors.length === 0, errors.slice(0, 3).join(' | '));
  for (const result of await offline) check(...result);

  await browser.close();
  server.close();
  const failed = results.filter(r => !r.ok).length;
  console.log(failed ? `${failed} of ${results.length} checks failed.` : `All ${results.length} checks passed.`);
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
