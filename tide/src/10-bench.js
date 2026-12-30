
// Only for tests (?lab): time passes by hand, in small slices, because a browser without a graphics chip is slow.
function bench() {
  const px = new Uint8Array(4), sync = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return new Promise(r => setTimeout(r));
  };
  follow(page);                                             // real mouse and finger events can be tested too
  window.lab = {bub, goal, ride, advance, draw, size, settle,
    info: () => ({W, H, gx, gy, cell, steps, rough, words, clock, front, level, path: ride.path.length, error: gl.getError()}),
    to(x, y) { goal.live = true; goal.until = Infinity; goal.x = x; goal.y = y; }, free() { goal.live = false; }, tap(x, y) { splash(x, y); },
    full,                                                   // skip the opening
    clear: () => words.map(b => Math.round(Math.min(...streams.flat().map(q =>               // how far every text keeps from the nearest bank, in px
      Math.hypot(Math.max(b[0] - q.x, 0, q.x - b[2]), Math.max(b[1] - q.y, 0, q.y - b[3])) - Math.max(q.l, q.r))))),
    probe() {                                               // what the water is doing, in numbers
      const d = new Float32Array(gx * gy * 4), out = {wet: 0, water: 0, deepest: 0, fastest: 0, broken: 0, mean: 0, dug: 0};
      gl.bindFramebuffer(gl.FRAMEBUFFER, state[0].f);
      gl.readPixels(0, 0, gx, gy, gl.RGBA, gl.FLOAT, d);
      for (let i = 0; i < d.length; i += 4) {
        const h = d[i], v = Math.hypot(d[i + 1], d[i + 2]);
        if (!(h >= 0) || !(v < 1e4)) { out.broken++; continue; }
        out.water += h;
        out.dug = Math.min(out.dug, d[i + 3]);
        if (h > .02) { out.wet++; out.mean += v; out.deepest = Math.max(out.deepest, h); out.fastest = Math.max(out.fastest, v); }
      }
      out.mean = +(out.mean / Math.max(1, out.wet)).toFixed(1);
      out.wet = +(100 * out.wet / (gx * gy)).toFixed(1);     // in percent of the grid
      for (const k of ['water', 'deepest', 'fastest', 'dug']) out[k] = +out[k].toFixed(2);
      return out;
    },
    async run(s) {
      const n = Math.round(s * 60);
      for (let i = 1; i <= n; i++) { advance(1 / 60); if (i % 6 === 0) await sync(); }
      draw();
      await sync();
      box.classList.add('on');
      return gl.getError();
    }};
}

(document.fonts ? document.fonts.ready : Promise.resolve()).then(begin).catch(e => { console.warn('The water stays still:', e); still(); });
})();
