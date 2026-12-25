/* Tests for the looks (looks.js). Run: node --test
   They check that every look has all its parts: its style file, its scene, its name in both languages, and its
   files in the list that the app keeps for offline use. How a look looks is checked by eye:
   node tools/browser-check.mjs --look <look> --shots */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { posix } from 'node:path';
import { LOOKS, DEFAULT_LOOK, isLook, picture } from './looks.js';
import { STRINGS } from './strings.js';

const html = readFileSync('index.html', 'utf8'), names = Object.keys(LOOKS);
const saved = new Set(JSON.parse('[' + readFileSync('sw.js', 'utf8').match(/const FILES = \[([\s\S]*?)\];/)[1].replace(/'/g, '"').replace(/,\s*$/, '') + ']'));
const css = name => readFileSync(`looks/${name}.css`, 'utf8');

test('the page has a style file for every look, the default one first and switched on', () => {
  const links = [...html.matchAll(/<link rel="stylesheet" href="looks\/([\w-]+)\.css" data-look="([\w-]+)"( media="not all")?>/g)];
  assert.deepEqual(links.map(m => m[2]), names);
  for (const [, file, look, off] of links) { assert.equal(file, look); assert.equal(!off, look === DEFAULT_LOOK, look); }
});

test('every look has a name in both languages, a picture and a status bar color', () => {
  for (const name of names) {
    for (const [lang, table] of Object.entries(STRINGS)) assert.ok(table['look.' + name], `look.${name} in ${lang}`);
    assert.match(picture(name), /^<svg[^>]*>.+<\/svg>$/);
    assert.match(LOOKS[name].bar, /^#[0-9A-F]{6}$/);
  }
});

test('only the names of the looks are looks (a backup file may hold anything)', () => {
  for (const name of names) assert.ok(isLook(name));
  for (const name of [undefined, '', 'retro', 'constructor', 0]) assert.ok(!isLook(name), String(name));
});

test('the status bar and the manifest have the colors of the default look', () => {
  assert.ok(html.includes(`<meta name="theme-color" content="${LOOKS[DEFAULT_LOOK].bar}">`));
  assert.equal(JSON.parse(readFileSync('manifest.webmanifest', 'utf8')).theme_color, LOOKS[DEFAULT_LOOK].bar);
});

test('every look opens offline: its style file, scene and fonts are saved', () => {
  const files = ['looks.js', 'looks/base.css'];
  for (const name of names) {
    files.push(`looks/${name}.css`);
    if (LOOKS[name].scene) files.push(`looks/${name}.js`);
    for (const m of css(name).matchAll(/url\(["']?(?!["']?data:)([^"')#]+)["']?\)/g)) files.push(posix.normalize('looks/' + m[1]));
  }
  for (const f of files) { assert.ok(existsSync(f), f + ' is missing'); assert.ok(saved.has(f), f + ' is not in the FILES of sw.js'); }
  /* And nothing in these folders is left over. */
  const used = new Set(files);
  for (const dir of ['looks', 'fonts']) for (const f of readdirSync(dir)) if (/\.(css|js|woff2)$/.test(f)) assert.ok(used.has(`${dir}/${f}`), `${dir}/${f} is used by no look`);
});

test('in every look, a new word that the learner says comes in with an effect', () => {
  for (const name of names) {
    const effect = css(name).match(/\.heard\{animation:([\w-]+) [^}]*backwards\}/);
    assert.ok(effect && css(name).includes(`@keyframes ${effect[1]}{`), name);
  }
});

/* That the microphone also stands out when nothing may move is checked with a picture, in tools/browser-check.mjs. */
test('in every look, the microphone stands out on the learner\'s turn, and the screens move', () => {
  for (const name of names) {
    assert.match(css(name), /\[data-turn=yes\] [^{}]*mic[^{}]*\{[^}]*animation:/, name);
    assert.match(css(name), /::view-transition-(old|new)\(root\)[^{}]*\{[^}]*animation:/, name);
  }
});

test('every movement in the style files is described there, and none is left over', () => {
  const words = /^(none|both|forwards|backwards|infinite|normal|reverse|alternate|alternate-reverse|linear|ease|ease-in|ease-out|ease-in-out)$/, base = css('base');
  const described = text => [...text.matchAll(/@keyframes ([\w-]+)\{/g)].map(m => m[1]);
  const used = text => [...text.matchAll(/[{;]animation(?:-name)?:([^;}]+)/g)].flatMap(m => m[1].replace(/[\w-]+\([^()]*(\([^()]*\)[^()]*)*\)/g, '').split(/[\s,]+/)).filter(x => /^[a-z][\w-]*$/.test(x) && !words.test(x));
  for (const name of ['base', ...names]) {
    const own = css(name), known = new Set(described(own + base));
    for (const x of used(own)) assert.ok(known.has(x), `${name}.css: no @keyframes ${x}`);
    const all = new Set(name === 'base' ? names.flatMap(n => used(css(n))).concat(used(own)) : used(own));
    for (const x of described(own)) assert.ok(all.has(x), `${name}.css: @keyframes ${x} is not used`);
  }
});

test('the license of every font is in the project', () => {
  const text = readFileSync('fonts/LICENSES.txt', 'utf8');
  for (const name of names) for (const m of css(name).matchAll(/@font-face\s*{[^}]*font-family:\s*["']?([^;"'}]+)/g)) assert.ok(text.includes(m[1].trim() + ': '), m[1]);
});

/* iPhones before the end of 2023 do not know rules written inside other rules, and would drop them. */
test('the style files have no rule inside another rule, and every bracket is closed', () => {
  for (const f of readdirSync('looks').filter(f => f.endsWith('.css'))) {
    const open = [];
    let at = '';
    for (const c of css(f.slice(0, -4)).replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"]*"/g, '""')) {
      if (c === '{') {
        const group = /^\s*@(media|supports|keyframes)/.test(at);
        assert.ok(group || !open.includes('rule'), `${f}: a rule inside a rule: ${at.trim().slice(-60)}`);
        open.push(group ? 'group' : 'rule'); at = '';
      } else if (c === '}') { assert.ok(open.length, `${f}: one } too many`); open.pop(); at = ''; } else at = c === ';' ? '' : at + c;
    }
    assert.deepEqual(open, [], f + ': a bracket is not closed');
  }
});
