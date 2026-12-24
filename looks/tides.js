/* The moving seas of Two tides (tides.css says how a sea looks). On the home screen each mode has its own sea,
   without this file. Here:
   - Chat and Guide: the learner's sea is under the microphone. While they speak it rises, to carry the words they
     say: blue for English, orange for "How do I say it?". A little orange shows when a Hebrew voice speaks.
   - Drills: the edge of the sea is the edge between the two parts of the card, and "Right" covers the screen.
     The sea that covers the screen becomes the ground of the next card, or goes back down.
   A sea is moved only when something changes; between that, only its surface moves (CSS). */
const $ = s => document.querySelector(s);
const sea = (color, cls = '') => `<i class="sea ${color} ${cls}"><i></i></i>`;
/* A level above the top of the screen: the sea covers everything. */
const COVER = -40;

export function enter(scene) {
  const d = document.body.dataset, shore = $('#shore'), bar = $('meta[name="theme-color"]');
  scene.innerHTML = sea('sand') + sea('blue', 'front');
  shore.innerHTML = sea('sand') + sea('blue') + sea('sand');
  const [sand, blue] = scene.children, [voice, talk, say] = shore.children;
  const at = new Map(); // the level of each sea, in pixels from the top
  let front = blue, view = '', due = 0, timer = 0;

  /* Moves a sea to a level. still: at once, for scrolling, and for a sea that is out of sight. */
  function level(el, y, still) {
    y = Math.round(y);
    if (at.get(el) === y) return;
    at.set(el, y);
    if (still) el.classList.add('still');
    el.style.transform = `translateY(${y}px)`;
    if (still) { void el.offsetWidth; el.classList.remove('still'); }
  }
  function conversation(still) {
    const box = shore.getBoundingClientRect(), live = $('#chat .live'), under = box.height + 30;
    const foot = $('#talk footer').getBoundingClientRect().top - box.top - 26;
    const up = live ? Math.min(foot, Math.max(20, live.getBoundingClientRect().top - box.top - 4)) : foot;
    if (view !== 'talk') [voice, talk, say].forEach(x => level(x, under, true));
    level(talk, d.mic === 'rec' ? up : foot, still);
    level(say, d.mic === 'say' ? up : under, still);
    level(voice, d.voice === 'native' ? foot - 30 : foot + 40, still);
  }
  /* near is the sea to answer in, at level y; the other one is the ground, at level far. */
  function tide(near, y, far, still) {
    const other = near === blue ? sand : blue;
    if (front !== near) {
      /* The last sea first covers the screen, to become the ground. */
      if (at.get(front) > COVER) { level(front, COVER); clearTimeout(timer); timer = setTimeout(soon, 330); return; }
      level(near, innerHeight + 30, true);
      front.classList.remove('front'); near.classList.add('front');
      front = near;
    }
    level(other, far, still); level(near, y, still);
  }
  function drills(still) {
    const card = $('#drills .card');
    if (!card) return;
    if (view !== 'drills') [sand, blue].forEach(x => level(x, innerHeight + 30, true));
    const lower = card.querySelector('.do'), top = el => el.getBoundingClientRect().top;
    if (!lower) { const y = Math.min(top(card.querySelector('.main')) - 52, innerHeight - 60); tide(blue, y, y - 54, still); }
    else tide(d.ask === 'target' ? sand : blue, d.drill === 'right' ? COVER : top(lower) - 6, COVER, still);
    /* The phone's status bar follows the ground. */
    bar.content = !lower ? '#FFFFFF' : (d.ask === 'target') === (d.drill === 'right') ? '#FFB27A' : '#2A3FE5';
  }
  function draw(still) {
    if (d.view === 'talk') conversation(still); else if (d.view === 'drills') drills(still);
    if (view === 'drills' && d.view !== view) bar.content = '#FFFFFF';
    view = d.view;
  }
  function soon() { due = due || requestAnimationFrame(() => { due = 0; draw(false); }); }
  const scrolled = () => { if (!due) draw(true); };

  const watch = new MutationObserver(soon), chat = $('#chat'), box = $('#drills');
  watch.observe(document.body, { attributes: true });
  for (const el of [chat, box]) {
    watch.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    el.addEventListener('scroll', scrolled, { passive: true });
  }
  addEventListener('resize', scrolled);
  document.fonts.ready.then(soon); // the real letters may be taller than the first ones
  soon();
  return () => {
    watch.disconnect(); cancelAnimationFrame(due); clearTimeout(timer);
    for (const el of [chat, box]) el.removeEventListener('scroll', scrolled);
    removeEventListener('resize', scrolled);
    shore.replaceChildren();
  };
}
