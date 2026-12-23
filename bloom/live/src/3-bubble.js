
// The bubble: a small body on a spring behind the pointer. With nobody there it keeps its place in the current, so the
// water can be seen to part around it. Fast moves leave curls behind, left and right in turn.
const EDDIES = 16, bub = {x: 0, y: 0, vx: 0, vy: 0, r: 46, on: 0, lx: 1, ly: 0, lean: 0, rx: 0, ry: 0, speed: 0};
const goal = {x: 0, y: 0, live: false, until: Infinity, pull: 1.6}, home = {x: 0, y: 0};
const eddy = new Float32Array(EDDIES * 4), glide = new Float32Array(EDDIES * 2), age = new Float32Array(EDDIES).fill(9);
const tap = new Float32Array(3);                           // a touch on the water: place and force
let born = 0, turn = 1, way = 0, wet = -9, plop = 0, ring = 3, words = [];   // words: the boxes the bubble keeps out of
function splash(x, y, force = 3500) { tap[0] = x; tap[1] = y; plop = force; wet = clock; }

const ease = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
function room(x, y) {                                      // 1 in open water, 0 over words and buttons
  let near = 1e9;
  for (const b of words) near = Math.min(near, Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])));
  return ease(.1, 1, near / bub.r);
}

function swim(t, dt) {
  if (goal.live && t > goal.until) goal.live = false;
  const bob = (t - wet) / .7;                              // a drop bobs for a moment and sends out a ring each time
  tap[2] = bob < 1 ? plop * Math.cos(14 * bob) * (1 - bob) ** 2 : 0;
  if (!goal.live && t > ring && bub.on > .9) { splash(bub.x, bub.y, 900); ring = t + 6; }    // a soft ring now and then
  if (!goal.live) {
    goal.x = home.x + .5 * bub.r * Math.cos(t * .13);      // to and fro along the channel
    goal.y = home.y + 1.5 * bub.r * Math.sin(t * .19);
  }
  goal.pull += ((goal.live ? 9 : 1.6) - goal.pull) * Math.min(1, dt * 2.5);
  const k = goal.pull, c = current(bub.x, bub.y), cu = c[0], cv = c[1];
  bub.vx += (k * k * (goal.x - bub.x) - 2 * k * bub.vx) * dt;
  bub.vy += (k * k * (goal.y - bub.y) - 2 * k * bub.vy) * dt;
  bub.x += bub.vx * dt;
  bub.y += bub.vy * dt;
  bub.on += (room(bub.x, bub.y) - bub.on) * Math.min(1, dt * 9);
  bub.rx = bub.vx - cu;                                    // how it moves through the water
  bub.ry = bub.vy - cv;
  const s = bub.speed = Math.hypot(bub.rx, bub.ry), f = Math.min(1, dt * 10);
  if (s > 1) {                                             // it stretches a little along its way
    bub.lx += (bub.rx / s - bub.lx) * f;
    bub.ly += (bub.ry / s - bub.ly) * f;
    const n = Math.hypot(bub.lx, bub.ly) || 1;
    bub.lx /= n;
    bub.ly /= n;
  }
  bub.lean += (Math.min(.06, s / 9000) - bub.lean) * f;

  way += s * dt;
  if (s > 110 && bub.on > .5 && way > 2.4 * bub.r) {       // a new curl breaks away behind it
    const u = bub.rx / s, v = bub.ry / s, r = bub.r, i = born++ % EDDIES;
    way = 0;
    turn = -turn;
    eddy[i * 4] = bub.x - .8 * r * u - .7 * r * turn * v;
    eddy[i * 4 + 1] = bub.y - .8 * r * v + .7 * r * turn * u;
    eddy[i * 4 + 2] = turn * .2 * r * Math.min(s, 800);
    eddy[i * 4 + 3] = .3 * r * r;
    glide[i * 2] = .1 * bub.vx;
    glide[i * 2 + 1] = .1 * bub.vy;
    age[i] = 0;
  }
  for (let i = 0; i < EDDIES; i++) {
    const j = i * 4;
    if (age[i] > 7) { eddy[j + 2] = 0; eddy[j + 3] = 1; continue; }
    const e = current(eddy[j], eddy[j + 1]), fade = Math.exp(-dt / 1.5);
    age[i] += dt;
    eddy[j] += (e[0] + glide[i * 2]) * dt;
    eddy[j + 1] += (e[1] + glide[i * 2 + 1]) * dt;
    eddy[j + 2] *= fade;
    eddy[j + 3] += 500 * dt;
    glide[i * 2] *= fade;
    glide[i * 2 + 1] *= fade;
  }
}

function follow(area) {                                    // the pointer, or a finger on the water
  const to = (x, y, until) => {
    if (!goal.live) goal.pull = 2.2;
    goal.live = true;
    goal.until = until;
    goal.x = x;
    goal.y = y;
  };
  area.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') to(e.pageX, e.pageY, Infinity); }, {passive: true});
  area.addEventListener('pointerdown', e => { if (!e.target.closest('a,summary')) splash(e.pageX, e.pageY); }, {passive: true});
  for (const kind of ['touchstart', 'touchmove'])          // touch events go on while the page scrolls, pointer events don't
    area.addEventListener(kind, e => { const f = e.changedTouches[0]; to(f.pageX, f.pageY, clock + 4); }, {passive: true});
  document.documentElement.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') goal.live = false; });
}
