
// The loop.
let sink = 0, fill = 0, drops = null, next = null, turn = 1;          // fill 1: all streams are full at once, without the opening
const four = () => [luck(), luck(), luck(), luck()];
function step(prog, nums) { pass(prog, state[1], {S: state[0].t[0], landT, runT}, nums); state.reverse(); }
function advance(dt) {                                      // the water needs steps of a few thousandths of a second to stay calm
  const n = Math.max(steps, Math.ceil(dt / .0045)), h = dt / n, x = bub.x, y = bub.y, all = {grid: [gx, gy], cell, edge, rough};
  clock += dt;
  if (front < 1e5) front = clock * RUSH > 3400 ? 1e6 : clock * RUSH;
  swim(clock, dt);
  write(clock, dt);
  const b = [bub.x, bub.y, bub.r, bub.on], m = Math.round((bub.y + edge) / cell - .5) * gx + Math.round((bub.x + edge) / cell - .5);
  sink += ((phone ? .05 + .4 * bub.held : .95) * Math.min(1.1, Math.max(0, ground[4 * m + 3] || 0)) - sink) * Math.min(1, dt * 6);   // it presses deep water aside, on dry sand it only sits in a puddle; on phones it just floats until a finger holds it, or it would dam the narrow current
  step(P.carry, {...all, dt, front, bub: b, path: bub.born === clock ? [bub.x, bub.y, bub.x, bub.y] : [x, y, bub.x, bub.y],
    heal: Math.exp(-dt / 9), dig: bub.on, bring: .12 + .12 * Math.min(1, bub.speed / 200)});
  for (let i = 0; i < n; i++) {
    step(P.speed, {...all, dt: h, bub: b, pull: PULL, drag: .005, most: .24 * cell / h, sink});
    step(P.depth, {...all, dt: h, time: clock, front, fill, tap});
  }
  fill = 0;
  pass(P.view, look, {S: state[0].t[0], landT}, all);
  if (!next) next = four();
  if ((turn += dt / .45) >= 1) { turn %= 1; drops = next; next = four(); }                 // new grains twice a second, faded over: fast water draws them out long
  pass(P.traces, traces[1], {was: traces[0].t[0], viewA: look.t[0], noiseT}, {...all, res: [W, H], size: [traces[0].w, traces[0].h],
    dt, bub: b, luck: drops, next, turn: turn * turn * (3 - 2 * turn), vel: [bub.vx, bub.vy]});
  traces.reverse();
  spin({...all, dt, bub: b});
}
function draw() {
  lay();
  pass(P.scene, scene, {viewA: look.t[0], viewB: look.t[1], tracesT: traces[0].t[0], inkT: dye.t[0], noiseT}, {res: [W, H], grid: [gx, gy], cell, edge, ink: tint});
  pass(P.final, null, {sceneT: scene.t[0]}, {res: [W, H], dots, time: clock, wob: .008 + .45 * bub.lean, bub: [bub.x, bub.y, bub.r, bub.on], lean: [bub.lx, bub.ly, bub.lean]});
}

let off = false, stalls = 0;                                // off: given up, this device keeps the still picture
function judge(ms) {                                        // too slow for a while: fewer pixels. If that never helps: all of them
  if (ms > 400) { times.length = 0; return ++stalls < 6; }  // one long pause is another tab; six in a row is a device too weak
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
    if (mid > 50) return false;                             // under 20 a second even at half size: the still picture is better
    if (mid < .85 * slow[0]) return true;
    level = 0;
  }
  sharp();
  return true;
}
function frame(now) {
  raf = requestAnimationFrame(frame);
  const ms = last ? now - last : 16;
  if (ms < 10) return;                                      // 60 pictures a second are enough, also on faster screens
  last = now;
  if (!judge(ms)) return still();
  advance(Math.min(ms / 1000, .05));
  draw();
  box.classList.add('on');
}
function rest() { cancelAnimationFrame(raf); raf = 0; }
function still() { off = true; rest(); box.classList.remove('on'); box.classList.add('still'); }
function go() { if (!raf && !off) { last = 0; raf = requestAnimationFrame(frame); } }
function full() {                                           // all streams full at once, without the opening, and the bubble already in its place
  front = 1e6;
  fill = 1;
  quill.at = null;                                          // the bubble jumps to its place, so no line from the old one
  const q = goal.live ? goal : ride.path[ride.end];
  if (!goal.live || bub.born === Infinity) Object.assign(bub, {x: q.x, y: q.y, vx: 0, vy: 0, born: clock - 1});
}
function settle(s) { full(); for (let i = 0; i < 50 * s; i++) advance(1 / 50); }

function begin() {
  gl = canvas.getContext('webgl2', {alpha: false, antialias: false, depth: false, preserveDrawingBuffer: lab || calm});
  if (!gl) return still();
  if (!gl.getExtension('EXT_color_buffer_float') || ask.has('rough')) rough = 1;
  if (rough && !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return still();
  try { start(); } catch (e) { if (rough) throw e; rough = 1; start(); }                     // some chips promise 32-bit numbers but can't draw into them
  let wide = W, high = H, wait = 0;
  new ResizeObserver(() => {                                // a new size means new land, so the streams start full
    const b = box.getBoundingClientRect();
    if (off || gl.isContextLost() || lab || Math.abs(b.width - wide) < 1 && Math.abs(b.height - high) < 1) return;
    clearTimeout(wait);
    wait = setTimeout(() => { size(); wide = W; high = H; settle(calm ? 8 : 1.5); draw(); }, 140);
  }).observe(box);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); rest(); box.classList.remove('on'); });
  if (lab) return bench();
  if (calm) {                                               // people who ask for less motion get one picture, bubble included
    const pace = n => {
      for (let i = 0; i < n; i++) advance(1 / 50);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));               // waits until it is really done
      return performance.now();
    };
    full();
    const t = pace(1);
    if (pace(3) - t > 75) return still();                  // without a graphics chip the page would hang for a minute
    settle(8);                                              // long enough for the ink to reach the bottom
    draw();
    box.classList.add('on');
    return;
  }
  follow(page);
  canvas.addEventListener('webglcontextrestored', () => { start(); full(); go(); });
  new IntersectionObserver(([e]) => { e.isIntersecting ? go() : rest(); }).observe(box);
  if (ask.has('fps')) {
    const e = document.body.appendChild(document.createElement('p'));
    e.className = 'fps';
    setInterval(() => { e.textContent = off ? 'Live water is too slow on this device, so this is the still picture' : `${fps || '…'} frames per second, sharpness ${Math.round(100 * LEVELS[level])} %, ${canvas.width} × ${canvas.height}`; }, 500);
  }
}
