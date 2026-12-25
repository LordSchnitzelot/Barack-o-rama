/* The looks: what the app can look like (Settings, "Look"). Every look has a style file, looks/<look>.css,
   on top of the layout they all share (looks/base.css). Some also have a scene behind the screens, such as
   the sea or the northern lights, made by looks/<look>.js. All the screens and buttons are the same in every
   look; only the drawing changes.

   What a look can follow, on <body>:
   data-view    home, talk or drills            data-mode   chat or guide
   data-mic     in Chat and Guide: rec (listening), say (listening for "How do I say it?"), busy (the tutor
                is thinking), or empty
   data-drill   in Drills: new, good, ask, rec, wrong, maybe, right, shown, or empty
   data-ask     in Drills: the side of the language on the card, target or native
   data-voice   whose sentence is being played, target or native, or empty
   data-turn    yes while the app waits for the learner to speak: the microphone button stands out then, also
                on phones that ask for less movement, so not only by moving
   On <html>, while the app goes from one screen to another (move, in app.js):
   data-move    in (from the home screen) or out (back to it), for the ::view-transition of the look
   And through a class in what the learner is saying (showHeard, in shell.js):
   .heard       a word that was just heard: it comes in with the effect of the look, and is then like the others

   To add a look: its name in LOOKS and in strings.js ("look.<name>"), its files here, in index.html and in
   the FILES of sw.js. looks.test.mjs checks that nothing was forgotten. */

/* The first one is what a new learner gets. bar: the color of the phone's status bar. scene: has a scene. */
export const LOOKS = {
  tides: { bar: '#FFFFFF', scene: true },
  scrapbook: { bar: '#B98048', scene: true },
  aurora: { bar: '#060A24', scene: true },
  brutal: { bar: '#B9A3FF', scene: false },
};
export const DEFAULT_LOOK = Object.keys(LOOKS)[0];
export const isLook = name => Object.keys(LOOKS).includes(name);

let leave = null, turn = 0;
/* Switches the whole app to a look, at once. Returns the look that is shown: the default one when the name
   is not known (for example from a backup of a newer version). */
export function showLook(name) {
  const id = isLook(name) ? name : DEFAULT_LOOK, my = ++turn;
  window.useLook(id); // in index.html, because it also runs before the page is drawn
  document.querySelector('meta[name="theme-color"]').content = LOOKS[id].bar;
  if (leave) leave();
  leave = null;
  document.querySelector('#scene').replaceChildren();
  /* A scene is only decoration: without it (a file that did not load) the app works as usual. */
  if (LOOKS[id].scene) import(`./looks/${id}.js`)
    .then(m => { if (my === turn) leave = m.enter(document.querySelector('#scene')) || null; })
    .catch(e => console.warn('The scene did not load', e));
  return id;
}

/* The small pictures of the looks in Settings. */
const PICTURES = {
  tides: `<rect width="72" height="96" fill="#fff"/><path d="M9 22h30" stroke="#15123A" stroke-width="7" stroke-linecap="round"/><path d="M0 40q9-7 18 0t18 0 18 0 18 0v56H0z" fill="#2A3FE5"/><path d="M0 58q9-6 18 0t18 0 18 0 18 0v38H0z" fill="#C6D0FF"/><path d="M0 74q9-6 18 0t18 0 18 0 18 0v22H0z" fill="#2A3FE5"/><path d="M36 74q9-6 18 0t18 0v22H34q5-5 1-11t1-11z" fill="#FFB27A"/>`,
  scrapbook: `<rect width="72" height="96" fill="#B98048"/><path d="M6 6l60-2 1 88-62 1z" fill="#FFFDF4"/><path d="M8 20h57M8 30h57M8 40h57M8 50h57M8 60h57M8 70h57M8 80h57" stroke="#BFD6EE" stroke-width="1"/><path d="M12 15q5-8 9-1t9-1 9 0 10-1" stroke="#2440B8" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M10 26l50-2 1 17-51 2z" fill="#FBCF58"/><path d="M13 46l50 2-1 16-50-1z" fill="#8FD0C4"/><path d="M9 70l51-3 2 17-52 2z" fill="#F2A08F"/><path d="M27 21l16-1 1 6-17 1z" fill="#A9CBE4"/>`,
  aurora: `<defs><linearGradient id="lka" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#060A24"/><stop offset=".55" stop-color="#0E3B5C"/><stop offset="1" stop-color="#07102E"/></linearGradient><linearGradient id="lkb" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#4BF0B4" stop-opacity=".9"/><stop offset="1" stop-color="#8E5BFF" stop-opacity="0"/></linearGradient></defs><rect width="72" height="96" fill="url(#lka)"/><path d="M0 34q18 10 36 0t36-6V4q-18 8-36 14T0 8z" fill="url(#lkb)"/><path d="M0 48l10-9 8 7 12-11 11 10 9-6 22 11v8H0z" fill="#152750"/><g fill="#BFE6FF" fill-opacity=".2" stroke="#DDF6FF" stroke-opacity=".55" stroke-width=".8"><rect x="7" y="54" width="58" height="10" rx="4"/><rect x="7" y="67" width="58" height="10" rx="4"/><rect x="7" y="80" width="58" height="10" rx="4"/></g>`,
  brutal: `<rect width="72" height="96" fill="#B9A3FF"/><path d="M7 9h58v15H7z" fill="#0B0B0B"/><path d="M0 28h72v6H0z" fill="#0B0B0B"/><g stroke="#0B0B0B" stroke-width="2"><path d="M11 43h55v14H11zM11 61h55v14H11zM11 79h55v13H11z" fill="#0B0B0B"/><path d="M8 40h55v14H8z" fill="#D2FF3C"/><path d="M8 58h55v14H8z" fill="#fff"/><path d="M8 76h55v13H8z" fill="#FF5C35"/></g>`,
};
export const picture = id => `<svg viewBox="0 0 72 96" aria-hidden="true">${PICTURES[id]}</svg>`;
