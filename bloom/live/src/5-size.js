
// The loop: sizes, the passes in their order, and fewer pixels where a device can't keep up.
const page = document.querySelector('.open'), box = page.querySelector('.sea'), canvas = box.querySelector('canvas'), photo = box.querySelector('img');
const ask = new URLSearchParams(location.search), lab = ask.has('lab');
const calm = !lab && matchMedia('(prefers-reduced-motion: reduce)').matches;
const LIFE = 9, LEVELS = [1, .8, .64, .5], TILES = 8, SW = 1600, SH = 1751, times = [], slow = [];
let P, flowT, noiseT, seaT, streaks, ripples, push, drift, water, done, veil, dots = 1, level = 0, locked = false, fps = 0, ready = false, raf = 0, last = 0;

function start() {
  P = {streaks: program(STREAKS), ripples: program(RIPPLES), push: program(PUSH), drift: program(DRIFT), water: program(WATER), show: program(SHOW)};
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const grains = new Uint8Array(4 << 16);
  let s = 7;
  for (let i = 0; i < grains.length; i++) {                // the same noise for everyone, so the still matches
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    grains[i] = t >>> 24;
  }
  flowT = sheet(NX, NY, gl.RG16F, gl.RG, gl.FLOAT, V);
  noiseT = sheet(256, 256, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, grains, gl.REPEAT);
  seaT = sheet(0, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, photo, gl.MIRRORED_REPEAT);
  streaks = target(SW, SH, 1, true, gl.MIRRORED_REPEAT);
  ripples = target(512, 512, 1, false, gl.REPEAT);
  pass(P.ripples, ripples, {}, {});
  done = new Uint8Array(TILES * TILES);
  push = drift = water = null;
  size();
  bub.x = W * (W <= 760 ? 1.2 : -.07);                     // it swims in from the side and leaves its first wake
  bub.y = H * (W <= 760 ? .13 : .17);
}

function size() {
  const b = box.getBoundingClientRect(), phone = b.width <= 760;
  W = b.width;
  H = b.height;
  const [ax, ay, wide] = phone ? [.56, .27, 2100] : [.69, .39, 4300];      // where the spiral stands, how much sea shows
  const z = Math.min(wide / W, 3200 / (ax * W), 2100 / ((1 - ax) * W), 1600 / (ay * H), 4200 / ((1 - ay) * H));
  view = [3200 - ax * W * z, 1600 - ay * H * z, z];
  pace = phone ? 20 : 26;
  bub.r = phone ? 34 : Math.min(60, Math.max(42, W / 30));
  home.x = ax * W - 650 / z;                               // it rests over the dark channel beside the spiral
  home.y = Math.max(ay * H - 190 / z, 60 + 2 * bub.r);
  const rect = e => { const q = e.getBoundingClientRect(); return [q.left + scrollX, q.top + scrollY, q.right + scrollX, q.bottom + scrollY]; };
  words = [...document.querySelectorAll('h1,.say,.btn,.cap,.name,.links,.menu')].filter(e => e.getClientRects().length).map(rect);
  const top = rect(document.querySelector('h1'))[1];
  veil = [top - .26 * H, top + 10, .92, phone ? 84 : 120];
  if (push) push.forEach(drop);
  drop(drift);
  push = [0, 1].map(() => target(Math.round(W / 3), Math.round(H / 3), 2));   // the push, and the ripples
  drift = target(Math.round(W / 8), Math.round(H / 8), 2);
  ready = false;                                           // other parts of the sea may be in view now
  sharp();
}
function sharp() {
  const r = devicePixelRatio || 1, fine = Math.min(r, 1.5) * LEVELS[level];
  dots = Math.min(r, 2) * LEVELS[level];
  canvas.width = Math.round(W * dots);
  canvas.height = Math.round(H * dots);
  drop(water);
  water = target(Math.round(W * fine), Math.round(H * fine), 1);
}
function tile(most) {                                      // draws the streaks piece by piece, only where they can be seen
  const [x, y, z] = view, m = 260, in01 = (a, b, i) => (i + 1) / TILES > a && i / TILES < b;
  let n = 0;
  gl.enable(gl.SCISSOR_TEST);
  for (let k = 0; k < done.length && n < most; k++) {
    const i = k % TILES, j = k / TILES | 0;
    if (done[k] || !in01((x - m * z) / 5300, (x + (W + m) * z) / 5300, i) || !in01((y - m * z) / 5800, (y + (H + m) * z) / 5800, j)) continue;
    gl.scissor(Math.floor(i * SW / TILES), Math.floor(j * SH / TILES), Math.ceil(SW / TILES) + 1, Math.ceil(SH / TILES) + 1);
    pass(P.streaks, streaks, {flowT, noiseT}, {});
    done[k] = 1;
    n++;
  }
  gl.disable(gl.SCISSOR_TEST);
  return n < most;
}
