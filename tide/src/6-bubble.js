
// The bubble: a small body on a spring behind the pointer. It presses the water aside and digs a furrow into the sand (see
// CARRY and SPEED). With nobody there it forms in the current once the water has come, and the water parts around it.
const bub = {x: 0, y: 0, vx: 0, vy: 0, r: 46, full: 46, held: 0, born: Infinity, on: 0, lx: 1, ly: 0, lean: 0, speed: 0};
const goal = {x: 0, y: 0, live: false, until: Infinity, pull: 1.6}, ride = {path: [], end: 0};   // ride: the current's own course, and the bubble's place in it
const tap = [0, 0, 0];                                      // a click pours out some water: place and amount
let clock = 0, poured = -9, words = [];                     // words: the boxes the bubble keeps out of

const ease = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
function room(x, y) {                                       // 1 in the open, 0 over words and buttons
  let near = 1e9;
  for (const b of words) near = Math.min(near, Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])));
  return ease(.1, 1, near / bub.r);
}
function splash(x, y) {
  if (room(x, y) < .95) return;
  tap[0] = x;
  tap[1] = y;
  poured = clock;
}

function swim(t, dt) {
  if (goal.live && t > goal.until) goal.live = false;
  tap[2] = t - poured < .32 ? 5 : 0;
  const home = ride.path[ride.end];
  if (!goal.live) {                                         // at home it sways a little, up and down the current
    const s = .9 * bub.full * Math.sin(t * .23);
    goal.x = home.x + home.dx * s;
    goal.y = home.y + home.dy * s;
  }
  if (bub.born === Infinity && (goal.live || front > home.late + 240)) Object.assign(bub, {born: t, x: goal.x, y: goal.y, vx: 0, vy: 0});
  const age = Math.min(1, Math.max(0, (t - bub.born) / .7));                                 // it forms where it is needed: small first, then full size
  bub.held += ((phone && goal.live ? 1 : 0) - bub.held) * Math.min(1, dt * 6);               // on a phone it grows under a finger, or the finger would hide it
  bub.r = bub.full * (1 + .5 * bub.held) * (1 - .7 * (1 - age) ** 3);
  goal.pull += ((goal.live ? 9 : 1.6) - goal.pull) * Math.min(1, dt * 2.5);
  const k = goal.pull;
  bub.vx += (k * k * (goal.x - bub.x) - 2 * k * bub.vx) * dt;
  bub.vy += (k * k * (goal.y - bub.y) - 2 * k * bub.vy) * dt;
  bub.x += bub.vx * dt;
  bub.y += bub.vy * dt;
  bub.on += ((t < bub.born ? 0 : room(bub.x, bub.y)) - bub.on) * Math.min(1, dt * 9);
  const s = bub.speed = Math.hypot(bub.vx, bub.vy), f = Math.min(1, dt * 10);
  if (s > 1) {                                              // it stretches a little along its way
    bub.lx += (bub.vx / s - bub.lx) * f;
    bub.ly += (bub.vy / s - bub.ly) * f;
    const n = Math.hypot(bub.lx, bub.ly) || 1;
    bub.lx /= n;
    bub.ly /= n;
  }
  bub.lean += (Math.min(.06, s / 9000) - bub.lean) * f;
}

function follow(area) {                                     // the pointer, or a finger on the water
  const to = (x, y, until) => {
    if (!goal.live) goal.pull = 2.2;
    goal.live = true;
    goal.until = until;
    goal.x = x;
    goal.y = y;
  };
  area.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') to(e.pageX, e.pageY, Infinity); }, {passive: true});
  area.addEventListener('pointerdown', e => { if (!e.target.closest('a,summary')) splash(e.pageX, e.pageY); }, {passive: true});
  for (const kind of ['touchstart', 'touchmove'])           // touch events go on while the page scrolls, pointer events don't
    area.addEventListener(kind, e => { const f = e.changedTouches[0]; to(f.pageX, f.pageY, clock + 4); }, {passive: true});
  document.documentElement.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') goal.live = false; });
}
