
// Only for tests (?lab): time passes by hand, in small slices, because a browser without a graphics chip is slow.
function bench() {
  const px = new Uint8Array(4), sync = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return new Promise(r => setTimeout(r));
  };
  follow(page);                                             // real mouse and finger events can be tested too
  window.lab = {bub, goal, ride, quill, tint, advance, draw, size, settle,
    thread() {                                              // the ink every 40 px down the screen: y, x, strength, width in px
      lay();
      const t = dye, d = new Uint8Array(4 * t.w), out = [], ink = i => 1 - (1 - d[4 * i] / 255) * (1 - d[4 * i + 1] / 255) * (1 - d[4 * i + 2] / 255);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.f);
      for (let y = 20; y < H; y += 40) {
        gl.readPixels(0, Math.floor(y / H * t.h), t.w, 1, gl.RGBA, gl.UNSIGNED_BYTE, d);
        let best = 0, n = 0;
        for (let i = 0; i < t.w; i++) if (ink(i) > ink(best)) best = i;
        for (let i = 0; i < t.w; i++) n += ink(i) > .5 * ink(best);
        if (ink(best) > .02) out.push([y, Math.round(best / t.w * W), +ink(best).toFixed(2), Math.round(n / t.w * W)]);
      }
      return out;
    },
    ink() {                                                 // the thread alone, dark on white, before the water bends it
      lay();
      const t = dye, d = new Uint8Array(4 * t.w * t.h), c = Object.assign(document.createElement('canvas'), {width: t.w, height: t.h}), x = c.getContext('2d'), m = x.createImageData(t.w, t.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.f);
      gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, d);
      for (let i = 0; i < d.length; i += 4) {
        m.data[i] = m.data[i + 1] = m.data[i + 2] = 255 * Math.max(0, (1 - d[i] / 255) * (1 - d[i + 1] / 255) * (1 - d[i + 2] / 255) - .18 * d[i + 3] / 255);
        m.data[i + 3] = 255;
      }
      x.putImageData(m, 0, 0);
      return c.toDataURL();
    },
    strand(row) {                                           // the points of one strand, newest first: x, y, strength, age, 1 in water or 0 on sand
      const read = k => { const d = new Float32Array(4 * LONG); gl.readBuffer(gl.COLOR_ATTACHMENT0 + k); gl.readPixels(0, row, LONG, 1, gl.RGBA, gl.FLOAT, d); return d; };
      gl.bindFramebuffer(gl.FRAMEBUFFER, yarn[0].f);
      const b = read(1), a = read(0), out = [];
      for (let i = 0; i < 4 * LONG && b[i + 3] > 0; i += 4) out.push([16 * a[i] + a[i + 1], 16 * a[i + 2] + a[i + 3], b[i], b[i + 1], b[i + 2]].map(v => +v.toFixed(2)));
      return out;
    },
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
