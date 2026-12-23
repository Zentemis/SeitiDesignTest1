
function advance(dt) {                                     // small steps, so a fast bubble still pushes all the water it meets
  const n = Math.min(5, Math.max(1, Math.ceil(dt / .02), Math.ceil(Math.hypot(bub.vx, bub.vy) * dt / (.4 * bub.r))));
  for (let i = 0; i < n; i++) {
    const h = dt / n, on = bub.on;
    clock += h;
    swim(clock, h);
    pass(P.push, push[1], {flowT, pushT: push[0].t[0], waveT: push[0].t[1]}, {res: [W, H], view, pace, dt: h, heal: Math.exp(-h / 2.2),
      foam: .5 * on * Math.min(1, Math.max(0, bub.speed - 60) / 500), bow: 700 * on * Math.min(1, bub.speed / 400),
      bub: [bub.x, bub.y, bub.r], vel: [bub.rx * on, bub.ry * on], tap, eddy});
    push.reverse();
  }
}
function draw() {
  const ago = [], share = [], all = {res: [W, H], view, pace};
  for (let i = 0; i < 3; i++) {                            // three ages of water; each fades out before it starts again
    const f = (clock / LIFE + i / 3) % 1;
    ago.push((f - .5) * LIFE);
    share.push(.5 - .5 * Math.cos(2 * Math.PI * f));
  }
  pass(P.drift, drift, {flowT}, {...all, ago});
  Object.assign(all, {seen: bub.on, bub: [bub.x, bub.y, bub.r]});
  pass(P.water, water, {flowT, pushT: push[0].t[0], driftA: drift.t[0], driftB: drift.t[1], seaT, streakT: streaks.t[0]}, {...all, share});
  pass(P.show, null, {waterT: water.t[0], waveT: push[0].t[1], rippleT: ripples.t[0]}, {...all, dots, time: clock, wob: .008 + .45 * bub.lean, lean: [bub.lx, bub.ly, bub.lean], veil});
}
let stalls = 0;
function judge(ms) {                                       // too slow for a while: fewer pixels. If that never helps: all of them
  if (ms > 400) { times.length = 0; return ++stalls < 6; } // one long pause is another tab; six in a row is a device too weak
  stalls = 0;
  times.push(ms);
  if (times.length < 50 && (times.length < 8 || times.reduce((a, b) => a + b) < 1500)) return true;
  const mid = times.sort((a, b) => a - b)[times.length >> 1];
  times.length = 0;
  fps = Math.round(1000 / mid);
  if (locked || mid < 21) return true;
  slow[level] = mid;
  if (level < LEVELS.length - 1) level = Math.min(LEVELS.length - 1, level + (mid > 60 ? 2 : 1));   // far too slow: skip a step
  else {
    locked = true;
    if (mid > 50) return false;                            // under 20 a second even at half size: the still picture is better
    if (mid < .85 * slow[0]) return true;
    level = 0;
  }
  sharp();
  return true;
}
function frame(now) {
  raf = requestAnimationFrame(frame);
  if (!ready) { ready = tile(4); return; }
  const ms = last ? now - last : 16;
  if (ms < 10) return;                                     // 60 pictures a second are enough, also on faster screens
  last = now;
  if (!judge(ms)) { off = true; rest(); box.classList.remove('on'); return; }
  advance(Math.min(ms / 1000, .05));
  draw();
  box.classList.add('on');
}
function rest() { cancelAnimationFrame(raf); raf = 0; }
let off = false;                                           // given up: this device keeps the still picture
function go() { if (!raf && !off) { last = 0; raf = requestAnimationFrame(frame); } }

function begin() {
  gl = canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false, preserveDrawingBuffer: lab || calm});
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return;
  start();
  const quiet = () => {                                    // people who ask for less motion get one picture, bubble included
    tile(99);
    bub.x = home.x; bub.y = home.y;
    for (let i = 0; i < 200; i++) advance(1 / 50);
    draw();
    box.classList.add('on');
  };
  let first = true, wait = 0;
  const again = () => {                                    // a new size: draw at once, an emptied canvas would flash black
    if (off || gl.isContextLost()) return;
    clearTimeout(wait);
    if (calm) { wait = setTimeout(() => { size(); quiet(); }, 120); return; }
    size();
    if (!box.classList.contains('on')) return;             // not shown yet: the loop gets there piece by piece
    ready = tile(99);
    draw();
  };
  new ResizeObserver(() => { if (first) first = false; else again(); }).observe(box);
  if (document.fonts) document.fonts.ready.then(again);
  if (!calm) follow(page);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); rest(); box.classList.remove('on'); });
  if (lab) {
    window.lab = {bub, goal, home, current, advance, draw, size, info: () => ({W, H, view, veil, words, clock, level, error: gl.getError()}),
      to(x, y) { goal.live = true; goal.until = Infinity; goal.x = x; goal.y = y; }, free() { goal.live = false; }, tap(x, y) { splash(x, y); },
      async run(s) {                                       // in small slices: a test browser without a graphics chip is slow
        const px = new Uint8Array(4), sync = () => {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          return new Promise(r => setTimeout(r));
        };
        while (!tile(1)) await sync();
        for (let i = 1; i <= Math.round(s * 60); i++) { advance(1 / 60); if (i % 6 === 0) await sync(); }
        draw();
        await sync();
        box.classList.add('on');
        return gl.getError();
      }};
    return;
  }
  if (calm) return;
  canvas.addEventListener('webglcontextrestored', () => { start(); go(); });
  new IntersectionObserver(([e]) => { e.isIntersecting ? go() : rest(); }).observe(box);
  if (ask.has('fps')) {
    const e = document.body.appendChild(document.createElement('p'));
    e.className = 'fps';
    setInterval(() => { e.textContent = off ? 'Live water is too slow on this device, so this is the still picture' : `${fps || '…'} frames per second, sharpness ${Math.round(100 * LEVELS[level])} %, ${canvas.width} × ${canvas.height}`; }, 500);
  }
}
photo.decode().then(begin).catch(e => { console.warn('The water stays still:', e); rest(); box.classList.remove('on'); });
})();
