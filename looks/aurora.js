/* The night behind Aurora glass: a sky with northern lights, snowy mountains, and a lake that mirrors the sky.
   The lights are calm on purpose. They are painted once, when the look opens. After that they only drift and fade
   into each other, very slowly (aurora.css), and nothing flickers. When someone speaks, or an answer is right, the
   sky gets a little brighter, and then dark again.
   The shore stands at a different height on each screen, so opening a screen feels like looking up. */
const $ = s => document.querySelector(s);
const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
/* Always the same numbers, so the sky and the mountains look the same every time. */
const some = n => { const x = Math.sin(n * 91.7 + 47.3) * 24634.633; return x - Math.floor(x); };
const wave = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return some(i) * (1 - u) + some(i + 1) * u; };

/* One curtain of light, painted point by point. Its foot follows a line with folds (foot, rise and bend), and its
   rays go up from there (tall). colors go from the foot to the top, and light says how bright it is from left to
   right. soft is how gently it ends at the foot. In the water (upside down) everything is softer. */
function curtain({ colors, light, foot, rise, bend, tall, seed, soft = .02 }, w, h, water) {
  const c = make(w, h), x = c.getContext('2d'), picture = x.createImageData(w, h), p = picture.data;
  for (let i = 0; i < w; i++) {
    const u = i / w, line = h * (foot - rise * u + bend * (Math.sin(u * 7.2 + seed) + .45 * Math.sin(u * 15 + seed * 2)));
    const top = h * tall * (.62 + .5 * wave(u * 6 + seed)), edge = h * (water ? Math.max(.09, soft) : soft);
    const at = u * (light.length - 1), k = Math.floor(at), f = at - k, l = light[k] + (light[k + 1] - light[k]) * f * f * (3 - 2 * f);
    const rays = water ? .7 : .42 + .58 * (.62 * wave(u * 26 + seed * 5) + .38 * wave(u * 58 + seed * 9));
    for (let j = 0; j < h; j++) {
      const up = (line - j) / top, near = (line - j + edge) / (2 * edge); // up: 0 at the foot, 1 at the top of a ray
      if (up > 1 || near < 0) continue;
      const q = Math.max(0, Math.min(.999, up)) * (colors.length - 1), n = Math.floor(q), o = 4 * ((water ? h - 1 - j : j) * w + i);
      for (let m = 0; m < 3; m++) p[o + m] = colors[n][m] + (colors[n + 1][m] - colors[n][m]) * (q - n);
      p[o + 3] = 255 * l * rays * (near < 1 ? near * near * (3 - 2 * near) : 1) * Math.min(1, 1 - up) ** 1.9 * Math.min(1, j / (h * .3));
    }
  }
  x.putImageData(picture, 0, 0);
  return c;
}
/* The colors of real northern lights: green, with blue above it and violet at the top. The two green ones slowly
   take turns (aurora.css). */
const GREEN = [[126, 255, 190], [44, 240, 160], [30, 206, 190], [58, 132, 255], [122, 74, 255], [120, 60, 240]];
const LIGHTS = [
  { colors: [[214, 110, 255], [164, 92, 255], [122, 76, 255], [96, 64, 240]], light: [.3, .75, .5, .55, .8], foot: .72, rise: .2, bend: .03, tall: .84, seed: 4, soft: .24 },
  { colors: [[60, 220, 226], [46, 168, 246], [70, 110, 255], [96, 70, 250]], light: [.5, .3, .45, .6, .4], foot: .86, rise: .22, bend: .03, tall: .7, seed: 2.2, soft: .2 },
  { colors: GREEN, light: [.8, .72, .8, 1, .85], foot: .95, rise: .42, bend: .045, tall: .84, seed: .6 },
  { colors: GREEN, light: [.55, .95, .7, .75, 1], foot: .9, rise: .3, bend: .06, tall: .8, seed: 5.1 },
];

/* The mountains on the far shore, as wide as the screen, with snow, a line of trees and one small house. */
function shore(width) {
  const size = Math.min(1.5, Math.max(1, width / 520)), y = 130 * size, end = width + 20, pt = p => p.map(v => v.toFixed(1)).join(' ');
  const far = [], peaks = [];
  for (let x = -10; x <= end; x += 5 * size) { const q = x / size; far.push([x, y - size * (10 + 58 * wave(q * .021 + 14) ** 1.5 + 13 * wave(q * .09 + 6) + 3 * some(Math.round(q) + 2))]); }
  for (let i = 2; i < far.length - 3; i++) if (far[i][1] < far[i - 1][1] && far[i][1] < far[i + 1][1] && far[i][1] < y - 26 * size) peaks.push(i);
  /* Snow on every peak: along the ridge on both sides, with an uneven lower edge. The left side is in the shade. */
  const snow = side => peaks.map(i => {
    const [x, top] = far[i], d = y - top, run = [far[i]];
    for (let k = 1; k <= 1 + Math.round(d / (17 * size)); k++) { const q = far[i + k * side]; if (!q || q[1] < run[run.length - 1][1]) break; run.push(q); }
    const [ex, ey] = run[run.length - 1];
    for (const k of [1, 2, 3, 4]) run.push([ex + (x - ex) * k / 4, ey + (top + d * .3 - ey) * k / 4 + (k % 2 ? d * .13 : -d * .05) * (.7 + .6 * some(i + k))]);
    return 'M' + run.map(pt).join('L') + 'Z';
  }).join('');
  const trees = Array.from({ length: Math.ceil(end / (5 * size)) + 2 }, (_, i) => pt([(-4 + i * 5) * size, y - size * (5 + 11 * wave(i * .1 + 1.6) + (i % 2 ? 6 * some(i + 2) : 0))]));
  const hx = Math.round(width * .72), hy = y - 21 * size;
  return `<svg width="${width}" height="${y + 24 * size}" aria-hidden="true"><defs><linearGradient id="rock" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4C78A4"/><stop offset="1" stop-color="#142B55"/></linearGradient></defs>
    <path d="M-10 ${y}L${far.map(pt).join('L')}L${end} ${y}Z" fill="url(#rock)"/><path d="${snow(1)}" fill="#E2F7FF" opacity=".8"/><path d="${snow(-1)}" fill="#9CC4E6" opacity=".6"/>
    <path d="M-4 ${y + 1}L${trees.join('L')}L${end} ${y + 1}Z" fill="#081230"/>
    <g transform="translate(${hx} ${hy}) scale(${size})"><path d="M0 8L13-1L26 8V22H0Z" fill="#050B22"/><path d="M-3 9.5L13-2.5L29 9.5" stroke="#CFEFFF" stroke-width="1.8" fill="none"/><path d="M8 11h5v5H8zM15 11h5v5h-5z" fill="#FFD27A"/><path d="M9 24h11l-1.5 20h-8z" fill="#FFD27A" opacity=".3"/></g></svg>`;
}
const stars = width => `<svg width="${width}" height="640" aria-hidden="true" fill="#fff">${Array.from({ length: Math.round(width / 4.4) }, (_, i) =>
  `<circle cx="${(some(i + 2) * width).toFixed(1)}" cy="${(some(i * 3 + 5) * 640).toFixed(1)}" r="${(.5 + .9 * some(i * 7) ** 3).toFixed(2)}" opacity="${(.3 + .6 * some(i * 11)).toFixed(2)}"/>`).join('')}</svg>`;

/* The sky in the glass ball: upside down, as in a real one. */
function ball(sky) {
  const c = make(200, 200), x = c.getContext('2d'), g = x.createLinearGradient(0, 200, 0, 0);
  for (const [at, color] of [[0, '#060a24'], [.45, '#0c2350'], [.74, '#286a7c'], [.75, '#081230'], [1, '#0c1d48']]) g.addColorStop(at, color);
  x.fillStyle = g; x.fillRect(0, 0, 200, 200);
  x.translate(0, 200); x.scale(1, -1);
  for (const l of sky.slice(0, 3)) x.drawImage(l, 50, 20, 200, 160, 0, 10, 200, 142);
  return `url(${c.toDataURL()})`;
}
/* Frost, as it grows on a window: ferns from two corners. It covers a new message, and melts (aurora.css). */
function frost() {
  const at = v => v.toFixed(1);
  const fern = (x, y, turn, long, deep) => {
    const n = deep ? 9 : 5, step = long / n;
    let d = '';
    for (let i = 1; i <= n; i++) {
      turn += (some(x + y + i) - .5) * .16;
      const x2 = x + step * Math.cos(turn), y2 = y + step * Math.sin(turn);
      d += `M${at(x)} ${at(y)}L${at(x2)} ${at(y2)}`;
      if (deep) for (const s of [-1, 1]) d += fern(x2, y2, turn + s * 1.02, long * (.42 - .032 * i), deep - 1);
      x = x2; y = y2;
    }
    return d;
  };
  const all = fern(310, 280, -2.5, 300, 2) + fern(310, 150, -2.9, 190, 2) + fern(120, 280, -1.9, 190, 2) + fern(-6, 276, -1.25, 170, 2);
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="304" height="270" viewBox="0 0 304 270" fill="none" stroke="#fff" stroke-linecap="round"><path d="${all}" stroke-width="1.1" opacity=".9"/></svg>`)}")`;
}

export function enter(scene) {
  scene.innerHTML = `<div class="night"><div class="sky"><div class="stars"></div><div class="lights"></div></div><div class="far"></div><div class="lake"><div class="lights"></div></div></div>`;
  const [sky, far, lake, dots] = ['.sky .lights', '.far', '.lake .lights', '.stars'].map(s => scene.querySelector(s)), night = scene.firstChild;
  const root = document.documentElement.style, lit = LIGHTS.map(l => curtain(l, 270, 180));
  sky.append(...lit); lake.append(...LIGHTS.map(l => curtain(l, 90, 60, true))); // the lake shows the same lights upside down
  root.setProperty('--ball', ball(lit)); root.setProperty('--frost', frost());

  /* Where the shore is: on the home screen above the first mode, in Chat and Guide where the glass at the bottom
     begins, and in Drills below the card. */
  let width = 0, at = 0, seen = '';
  function place() {
    if (innerWidth !== width) { width = innerWidth; far.innerHTML = shore(width); dots.innerHTML = stars(width); }
    const view = document.body.dataset.view, el = view === 'home' ? $('.mode') : view === 'talk' ? $('#talk footer') : null;
    const y = el ? el.parentElement.getBoundingClientRect().top + el.offsetTop + (view === 'home' ? -26 : 4) : innerHeight * .68;
    /* Only opening a screen moves the shore slowly. */
    if (Math.round(y) !== at) { night.classList.toggle('still', view === seen || !seen); night.style.transform = `translateY(${at = Math.round(y)}px)`; }
    seen = view;
  }
  const watch = new MutationObserver(place), resized = new ResizeObserver(place);
  watch.observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  for (const el of [document.body, $('.mode')]) resized.observe(el); // the texts change with the interface language
  document.fonts.ready.then(place);
  place();
  return () => { watch.disconnect(); resized.disconnect(); root.removeProperty('--ball'); root.removeProperty('--frost'); };
}
