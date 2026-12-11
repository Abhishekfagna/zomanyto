import { BY_CAT, NAMES, PHOTOS, photoUrl } from './photos.js';
import { createVoid } from './void.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage'), phoneWrap = $('phoneWrap'), phone = $('phone'), screen = $('screen'), app = $('app');
const search = $('search'), caret = $('caret'), canvas = $('void'), ring = $('ring'), hud = $('hud');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeInCubic = (p) => p * p * p;
const easeInQuart = (p) => p * p * p * p;
const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const isPhone = () => window.matchMedia('(max-width: 540px)').matches;

/* ---------- home screen content ---------- */
$('bannerImg').src = photoUrl(BY_CAT.thali[0], 360);

const CATS = [['Biryani', 'biryani', 0], ['Pizza', 'pizza', 0], ['Burger', 'burger', 1], ['Dosa', 'dosa', 0], ['Momos', 'momos', 0], ['Cake', 'cake', 1], ['Noodles', 'noodles', 0], ['Chai', 'chai', 2]];
$('cats').innerHTML = CATS.map(([label, cat, i]) =>
  `<div class="cat" data-s><img src="${photoUrl(BY_CAT[cat][i], 140)}" alt="" loading="eager">${label}</div>`).join('');

const RESTAURANTS = [
  { name: 'Dum & Dumber Biryani', sub: 'Biryani · Mughlai · Kebabs', img: BY_CAT.biryani[4], rate: '4.4', time: '25–30 min', dist: '2.1 km', price: '₹250 for one', offer: 'Flat ₹125 OFF above ₹249' },
  { name: 'Crust Issues Pizzeria', sub: 'Pizza · Italian · Pasta', img: BY_CAT.pizza[0], rate: '4.2', time: '30–35 min', dist: '3.4 km', price: '₹300 for one', offer: '50% OFF up to ₹100' },
  { name: 'Bun Intended', sub: 'Burgers · Fast Food · Shakes', img: BY_CAT.burger[6], rate: '4.5', time: '20–25 min', dist: '1.2 km', price: '₹200 for one', offer: 'Items at ₹129' },
  { name: 'Dosa Dynasty', sub: 'South Indian · Filter Coffee', img: BY_CAT.dosa[0], rate: '4.3', time: '15–20 min', dist: '0.8 km', price: '₹150 for one', offer: 'Free delivery' },
];
$('cards').innerHTML = RESTAURANTS.map((r) => `
  <article class="card" data-s>
    <div class="card-media">
      <img src="${photoUrl(r.img, 720, 400)}" alt="">
      <span class="card-heart"><svg width="17" height="17" viewBox="0 0 24 24"><path d="M12 20s-7-4.300-7-9.500A4 4 0 0 1 12 8a4 4 0 0 1 7 2.500C19 15.700 12 20 12 20Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></span>
      <span class="card-tag">${r.offer}</span>
      <span class="card-time">${r.time}</span>
    </div>
    <div class="card-body">
      <div class="card-row"><div class="card-name">${r.name}</div><div class="card-rate">${r.rate} ★</div></div>
      <div class="card-sub"><span>${r.sub}</span><span>${r.price}</span></div>
      <div class="card-sub"><span>Indecision Nagar, ${r.dist}</span></div>
    </div>
  </article>`).join('');

const KEYS = ['qwertyuiop', 'asdfghjkl', '⇧zxcvbnm⌫'];
$('kb').innerHTML = KEYS.map((row) => `<div class="kb-row">${[...row].map((k) =>
  `<span class="key${'⇧⌫'.includes(k) ? ' fn' : ''}" data-s>${k}</span>`).join('')}</div>`).join('') +
  `<div class="kb-row"><span class="key fn" data-s>123</span><span class="key space" data-s>space</span><span class="key go" data-s>search</span></div>`;

// rotating placeholder, like every food app
const WORDS = ['"biryani"', '"pizza"', '"butter chicken"', '"something light"', '"masala dosa"', '"anything, honestly"'];
let wordI = 0;
const phWord = $('phWord');
const wordTimer = setInterval(() => {
  if (state !== 'idle') return;
  phWord.textContent = WORDS[++wordI % WORDS.length];
  phWord.classList.remove('swap'); void phWord.offsetWidth; phWord.classList.add('swap');
}, 2400);

/* ---------- fit the phone to the window ---------- */
let fit = 1;
function layout() {
  fit = isPhone() ? 1 : Math.min(1, (window.innerHeight - 56) / 844, (window.innerWidth - 40) / 390);
  phoneWrap.style.setProperty('--fit', fit);
}
window.addEventListener('resize', layout);
layout();

/* ---------- launch: a splash that tracks what is really loading ---------- */
const splash = $('splash'), splashBar = $('splashBar'), splashMsg = $('splashMsg');
const homeImgs = [...screen.querySelectorAll('img')];
let homeDone = 0, atlasShare = 0, atlasEnough;
const atlasReady = new Promise((r) => { atlasEnough = r; });
const paintProgress = () => {
  const p = 0.06 + 0.4 * (homeDone / homeImgs.length) + 0.54 * Math.min(1, atlasShare / 0.7);
  splashBar.style.setProperty('--p', Math.min(1, p).toFixed(3));
};
const homeReady = Promise.all(homeImgs.map((img) =>
  (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = r; }))
    .then(() => { homeDone++; paintProgress(); })));
const MSGS = ['Finding restaurants near you', 'Finding more restaurants', 'Adding even more options', 'Still adding options'];
let msgI = 0;
const msgTimer = setInterval(() => {
  splashMsg.textContent = MSGS[Math.min(++msgI, MSGS.length - 1)];
  splashMsg.classList.remove('swap'); void splashMsg.offsetWidth; splashMsg.classList.add('swap');
}, 1100);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function reveal() {
  clearInterval(msgTimer);
  splashBar.style.setProperty('--p', 1);
  setTimeout(() => {
    splash.classList.add('out');
    document.body.classList.add('ready');
    const top = screen.getBoundingClientRect().top;
    for (const el of screen.querySelectorAll('[data-s]')) {
      if (el.closest('.kb')) continue;
      const y = (el.getBoundingClientRect().top - top) / fit;
      if (y > 900) continue;
      el.animate([{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }],
        { duration: 760, delay: 260 + y * 0.55, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    }
    setTimeout(() => { splash.remove(); state = 'idle'; }, 1150);
  }, 320);
}
// Wait for the things you would notice missing, but never longer than 7 seconds.
Promise.race([
  Promise.all([homeReady, atlasReady, document.fonts ? document.fonts.ready : null, wait(Math.max(0, 1700 - performance.now()))]),
  wait(7000),
]).then(reveal);

/* ---------- the void ---------- */
const dish = $('dish'), dishAdd = $('dishAdd'), toast = $('toast');
let cart = 0, toastTimer = 0;
const world = createVoid(canvas, PHOTOS, {
  onArrive() {
    hud.classList.add('on');
  },
  onProgress(share) { atlasShare = share; paintProgress(); if (share >= 0.7) atlasEnough(); },
  onInteract() { hud.classList.add('used'); },
  onSelect(hit) {
    if (!hit) { dish.classList.remove('on'); return; }
    const names = NAMES[hit.photo.cat];
    const h = (hit.index * 2654435761) >>> 0;
    $('dishName').textContent = names[h % names.length];
    const price = 99 + (h % 37) * 10;
    const mins = 18 + (h % 29);
    const rating = (3.8 + ((h >>> 5) % 11) / 10).toFixed(1);
    $('dishMeta').innerHTML = `₹${price} &nbsp;·&nbsp; ${mins} min &nbsp;·&nbsp; <i>${rating} ★</i>`;
    dishAdd.classList.remove('done');
    dishAdd.innerHTML = 'ADD <span>+</span>';
    dish.classList.add('on');
    hud.classList.add('used');
  },
});
$('hudCount').textContent = world.count.toLocaleString('en-IN');
$('hudHint').textContent = isPhone() ? 'drag or tilt · pinch · tap a dish' : 'drag to look around · scroll to drift · tap a dish';

dishAdd.addEventListener('click', () => {
  if (dishAdd.classList.contains('done')) return;
  cart++;
  dishAdd.classList.add('done');
  dishAdd.textContent = 'ADDED ✓';
  toast.textContent = `Added. Only ${(world.count - cart).toLocaleString('en-IN')} more to consider.`;
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), 2600);
});

/* ---------- the tap ---------- */
let state = 'loading'; // loading → idle → focus → suck → void → exit
let hole = { x: 0, y: 0, max: 0 }, targets = [], t0 = 0;
// ?freeze=1.2 stops the transition at that second, for checking a single frame.
const freezeAt = parseFloat(new URLSearchParams(location.search).get('freeze')) || 0;

search.addEventListener('click', () => {
  if (state !== 'idle') return;
  state = 'focus';
  // For half a second everything behaves: focus ring, caret, keyboard.
  search.classList.add('focused');
  screen.classList.add('kb-open');
  world.prime();
  setTimeout(startSuck, 640);
});

function startSuck() {
  state = 'suck';
  app.style.overflow = 'hidden';
  // Scrolling rows clip their children, which would cut tiles off mid-flight.
  for (const row of [$('cats'), $('chips')]) row.style.overflow = 'visible';
  const c = caret.getBoundingClientRect();
  hole.x = c.left + c.width / 2;
  hole.y = c.top + c.height / 2;
  const W = window.innerWidth, H = window.innerHeight;
  hole.max = Math.max(Math.hypot(hole.x, hole.y), Math.hypot(W - hole.x, hole.y), Math.hypot(hole.x, H - hole.y), Math.hypot(W - hole.x, H - hole.y)) + 80;

  let far = 1;
  targets = [...document.querySelectorAll('[data-s]')].map((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < -80 || r.top > H + 80) return null;
    const dx = hole.x - (r.left + r.width / 2), dy = hole.y - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    far = Math.max(far, d);
    const k = el.closest('.phone') ? fit : 1;
    return { el, dx: dx / k, dy: dy / k, d, rot: (Math.random() - 0.5) * 150, swirl: (Math.random() - 0.5) * 0.9 };
  }).filter(Boolean);
  for (const t of targets) {
    t.delay = 0.1 + (t.d / far) * 0.72;
    t.dur = 0.58 + Math.random() * 0.12;
    t.el.style.willChange = 'transform, opacity';
  }

  const pr = phone.getBoundingClientRect();
  phone.style.transformOrigin = `${(hole.x - pr.left) / fit}px ${(hole.y - pr.top) / fit}px`;
  ring.style.opacity = 1;
  t0 = performance.now();
  world.enter();
  requestAnimationFrame(tick);
}

function setHole(R) {
  canvas.style.clipPath = `circle(${R.toFixed(1)}px at ${hole.x}px ${hole.y}px)`;
  ring.style.width = ring.style.height = `${R * 2}px`;
  ring.style.transform = `translate(${hole.x - R}px, ${hole.y - R}px)`;
}

function tick(now) {
  if (state !== 'suck') return;
  let t = (now - t0) / 1000;
  if (freezeAt && t >= freezeAt) { t = freezeAt; state = 'frozen'; }

  // Everything on screen gets pulled into the caret, nearest things first.
  for (const g of targets) {
    const p = clamp((t - g.delay) / g.dur);
    const e = easeInCubic(p);
    const tension = 0.045 * easeInOut(clamp(t / (g.delay + 0.05))) * (1 - e);
    const m = tension + e;
    // a slight sideways arc, so things spiral in rather than slide
    const arc = Math.sin(p * Math.PI) * g.swirl * 0.22;
    const x = g.dx * m - g.dy * arc, y = g.dy * m + g.dx * arc;
    g.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(g.rot * e).toFixed(1)}deg) scale(${(1 - 0.97 * e).toFixed(3)})`;
    g.el.style.opacity = p > 0.82 ? (1 - (p - 0.82) / 0.18).toFixed(2) : 1;
  }

  // The hole: opens to a small pupil, holds while it feeds, then swallows the screen.
  const HOLD = 1.0, OPEN = 0.9;
  let R;
  if (t < HOLD) R = 46 * easeOutCubic(clamp(t / 0.55)) + Math.sin(t * 9) * 1.5 * clamp(t * 2);
  else R = 46 + (hole.max - 46) * easeInQuart(clamp((t - HOLD) / OPEN));
  setHole(R);
  ring.style.opacity = clamp(1 - (R - 160) / 420).toFixed(2);

  // The room goes dark as it empties.
  const dark = clamp((t - 0.15) / 0.9);
  const v = Math.round(243 * (1 - dark)), b = Math.round(248 * (1 - dark));
  screen.style.background = `rgb(${v},${Math.round(v * 1.004)},${b})`;
  const nav = screen.querySelector('.nav'), kb = $('kb');
  nav.style.background = kb.style.background = `rgba(${v},${v},${b},${(1 - dark).toFixed(2)})`;
  nav.style.borderColor = 'transparent';

  // The phone itself leans in at the end.
  const q = easeInCubic(clamp((t - 0.8) / 1.0));
  phone.style.transform = `scale(${(1 - 0.3 * q).toFixed(3)}) rotate(${(9 * q).toFixed(2)}deg)`;

  if (t < HOLD + OPEN) return requestAnimationFrame(tick);
  state = 'void';
  canvas.style.clipPath = 'none';
  ring.style.opacity = 0;
  stage.style.visibility = 'hidden';
  document.body.classList.add('in-void');
}

/* ---------- climbing back out ---------- */
function exit() {
  if (state !== 'void') return;
  state = 'exit';
  hud.classList.remove('on', 'used');
  dish.classList.remove('on');
  toast.classList.remove('on');
  document.body.classList.remove('in-void');
  world.deselect();
  stage.style.visibility = '';
  search.classList.remove('focused');
  screen.classList.remove('kb-open');
  screen.style.background = '';
  const nav = screen.querySelector('.nav'), kb = $('kb');
  nav.style.background = nav.style.borderColor = kb.style.background = '';
  for (const g of targets) {
    g.el.style.transition = `transform .9s cubic-bezier(.16,1,.3,1) ${(g.delay * 0.35).toFixed(2)}s, opacity .5s ${(g.delay * 0.35).toFixed(2)}s`;
    g.el.style.transform = '';
    g.el.style.opacity = '';
  }
  phone.style.transition = 'transform .9s cubic-bezier(.16,1,.3,1)';
  phone.style.transform = '';
  ring.style.opacity = 1;
  const start = performance.now();
  (function close(now) {
    const p = clamp((now - start) / 800);
    setHole(hole.max * (1 - easeInOut(p)));
    if (p < 1) return requestAnimationFrame(close);
    ring.style.opacity = 0;
    canvas.style.clipPath = 'circle(0px at 50% 50%)';
    world.stop();
    setTimeout(() => {
      for (const g of targets) { g.el.style.transition = ''; g.el.style.willChange = ''; }
      phone.style.transition = '';
      app.style.overflow = '';
      for (const row of [$('cats'), $('chips')]) row.style.overflow = '';
      state = 'idle';
    }, 500);
  })(start);
}
$('hudX').addEventListener('click', exit);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') exit(); });
window.addEventListener('pagehide', () => clearInterval(wordTimer));
