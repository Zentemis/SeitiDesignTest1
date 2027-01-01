
// Sizes: the grid, the land round the words, and fewer pixels where a device can't keep up.
const page = document.querySelector('.open'), box = page.querySelector('.sea'), canvas = box.querySelector('canvas');
const ask = new URLSearchParams(location.search), lab = ask.has('lab');
const calm = !lab && matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = matchMedia('(max-width:760px) and (orientation:portrait),(max-width:560px)');      // the phone layout, the same line as in style.css
const LEVELS = [1, .8, .64, .5], RUSH = 400, times = [], slow = [];     // RUSH: how fast the first water comes in, px per second
let phone = false, P, streams, ground, noiseT, landT, runT, state, traces, look, scene, yarn, dye, luck, steps = 4, front = 0, dots = 1, level = 0, locked = false, fps = 0, raf = 0, last = 0;

function start() {
  P = {carry: program(CARRY), speed: program(SPEED), depth: program(DEPTH), view: program(VIEW), traces: program(TRACES),
    copy: program(COPY), spin: program(SPIN), thread: program(STAIN, LINE), scene: program(SCENE), final: program(FINAL)};
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const r = dice(7);                                        // the same noise for everyone, so the still picture matches
  noiseT = sheet(256, 256, 'plain', Uint8Array.from({length: 4 << 16}, () => 256 * r()), gl.REPEAT);
  luck = dice(9);
  landT = runT = state = traces = look = scene = yarn = dye = null;
  bub.born = Infinity;                                      // not there yet, see swim()
  size();
}

function lines(e) {                                         // the boxes of a text, line by line
  const r = document.createRange();
  r.selectNodeContents(e);
  return [...r.getClientRects()].filter(q => q.width > 2);
}
function size() {
  const b = box.getBoundingClientRect(), dx = scrollX, dy = scrollY;
  phone = narrow.matches;
  W = b.width;
  H = b.height;
  cell = phone ? 2.4 : Math.max(3, Math.sqrt(W * H / 160000));
  steps = phone ? 5 : 4;
  gx = Math.ceil((W + 2 * edge) / cell);
  gy = Math.ceil((H + 2 * edge) / cell);
  bub.full = phone ? 22 : Math.min(60, Math.max(42, W / 30));

  const round = q => [q.left + dx, q.top + dy, q.right + dx, q.bottom + dy], about = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  const seen = s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length);
  const head = seen('h1').flatMap(lines).map(round), rest = [...seen('.say').flatMap(lines), ...seen('.btn').map(e => e.getBoundingClientRect())].map(round);
  const pull = (head[0][3] - head[0][1]) * .13;             // the letters are lower than their boxes
  for (const q of head) { q[1] += pull; q[3] -= pull; }
  const bar = seen('.name,.links,.menu summary').map(e => round(e.getBoundingClientRect()));
  words = [...head, ...rest, ...bar];

  streams = network([head.reduce(about), [...head, ...rest].reduce(about)], phone, [bar[0][2], bar[1][0], bar[0][3], bar[1][3]]);
  const made = shape(streams, words);
  ride.path = streams[0];
  ride.end = Math.round(.72 * (streams[0].length - 1));
  gl.deleteTexture(landT);
  gl.deleteTexture(runT);
  if (state) { state.forEach(drop); traces.forEach(drop); yarn.forEach(drop); }
  drop(look);
  traces = null;
  ground = made.out;
  landT = sheet(gx, gy, 'land', ground);
  runT = sheet(gx, gy, 'land', made.run);
  state = [0, 1].map(() => target(gx, gy, 1, 'state'));
  look = target(gx, gy, 2, 'soft');
  yarn = [0, 1].map(() => target(LONG, 3, 2, 'state'));     // on new land the ink starts anew, too
  Object.assign(quill, {at: null, born: Infinity});
  sharp();
}
function sharp() {                                          // how many pixels everything gets; the water itself always keeps its grid
  const r = devicePixelRatio || 1, fine = Math.min(r, 1.5) * LEVELS[level], old = traces;
  const k = (phone ? Math.min(1.5, r) : Math.min(1, Math.sqrt(1.7e6 / (W * H)))) * LEVELS[level];
  dots = Math.min(r, 2) * LEVELS[level];
  canvas.width = Math.round(W * dots);
  canvas.height = Math.round(H * dots);
  drop(scene);
  drop(dye);
  [scene, dye] = [0, 1].map(() => target(Math.round(W * fine), Math.round(H * fine), 1, 'plain'));
  traces = [0, 1].map(() => target(Math.round(W * k), Math.round(H * k), 1, 'soft'));
  if (!old) return;
  pass(P.copy, traces[0], {was: old[0].t[0]}, {});
  old.forEach(drop);
}
