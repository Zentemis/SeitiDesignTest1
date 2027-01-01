
// LAND, part 2: the sand itself. Every place takes its height from the streams nearby (the nearer, the more), then every
// stream presses its own channel into it. What is left standing between two streams is the ridge that keeps them apart.
const bank = x => .40 * x / (x + 15) + .0062 * x;
const patch = (() => {                                      // soft noise on a plane, about -1 to 1
  const r = dice(77), v = Float32Array.from({length: 4096}, () => 2 * r() - 1);
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), n = (p, q) => v[(p & 63) + 64 * (q & 63)];
    return (n(i, j) * (1 - a) + n(i + 1, j) * a) * (1 - b) + (n(i, j + 1) * (1 - a) + n(i + 1, j + 1) * a) * b;
  };
})();
function grow(from, nx, ny, c) {                            // a coarse grid made fine, without corners
  const w = Array.from({length: c}, (_, k) => { const t = k / c, u = 1 - t; return [u * u * u / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * u * u * u - 6 * u * u + 4) / 6, t * t * t / 6]; });
  const mid = new Float32Array(gx * ny), out = new Float32Array(gx * gy), at = (v, n) => Math.min(n - 1, Math.max(0, v));
  for (let j = 0; j < ny; j++) for (let i = 0; i < gx; i++) {
    const p = i / c | 0, k = w[i % c];
    mid[j * gx + i] = k[0] * from[j * nx + at(p - 1, nx)] + k[1] * from[j * nx + at(p, nx)] + k[2] * from[j * nx + at(p + 1, nx)] + k[3] * from[j * nx + at(p + 2, nx)];
  }
  for (let j = 0; j < gy; j++) {
    const p = j / c | 0, k = w[j % c], a = at(p - 1, ny) * gx, b = at(p, ny) * gx, d = at(p + 1, ny) * gx, e = at(p + 2, ny) * gx;
    for (let i = 0; i < gx; i++) out[j * gx + i] = k[0] * mid[a + i] + k[1] * mid[b + i] + k[2] * mid[d + i] + k[3] * mid[e + i];
  }
  return out;
}

function shape(list, boxes) {                               // gives back what the graphics chip needs, see landT and runT
  const n = gx * gy, c = 4, nx = Math.ceil(gx / c) + 2, ny = Math.ceil(gy / c) + 2, px = i => (i + .5) * cell - edge;
  const some = list.flat().filter((q, k) => k % 2 === 0), A = new Float32Array(nx * ny), B = new Float32Array(nx * ny), C = new Float32Array(nx * ny);
  for (let j = 0, m = 0; j < ny; j++) for (let i = 0; i < nx; i++, m++) {
    const x = px(i * c), y = px(j * c);
    let s = 0, a = 0, b = 0, sum = 0;
    for (const q of some) {
      const ex = x - q.x, ey = y - q.y, d = Math.max(0, Math.sqrt(ex * ex + ey * ey) - Math.min(q.l, q.r)) + 8, t = d * d, mild = 1 / (t * t), g = mild / t;
      sum += mild;                                          // the height changes gently from one stream to the next
      a += mild * q.level;
      s += g;
      b += g * q.late;
    }
    A[m] = a / sum;
    B[m] = b / s;
    C[m] = Math.max(0, (.1178 / s) ** .2 - 8);              // roughly the distance to the streams, rounded where two are equally far
  }
  const level = grow(A, nx, ny, c), late = grow(B, nx, ny, c), far = grow(C, nx, ny, c), bed = new Float32Array(n).fill(9), near = new Float32Array(n).fill(1e3), spring = new Float32Array(n);
  const lag = new Float32Array(n).fill(400), run = new Float32Array(n * 4);                  // lag: the first water comes down the middle of a bed, its banks fill later
  for (const p of list) {                                   // the channels, exactly
    const own = new Float32Array(n).fill(9);
    for (const q of p) {
      const reach = Math.max(q.l, q.r) + 46, i0 = Math.max(0, Math.ceil((q.x - reach + edge) / cell - .5)), i1 = Math.min(gx - 1, Math.floor((q.x + reach + edge) / cell - .5));
      const j0 = Math.max(0, Math.ceil((q.y - reach + edge) / cell - .5)), j1 = Math.min(gy - 1, Math.floor((q.y + reach + edge) / cell - .5));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const ex = px(i) - q.x, ey = px(j) - q.y, d = Math.sqrt(ex * ex + ey * ey), w = q.dx * ey - q.dy * ex > 0 ? q.r : q.l, m = j * gx + i;
        if (d - w < near[m]) { near[m] = d - w; run[4 * m + 1] = q.dx; run[4 * m + 2] = q.dy; }
        if (d < w) {
          const a = d * d / (w * w), b = -q.deep * (1 - a) * (1 + .35 * a);
          if (b < own[m]) own[m] = b;
          lag[m] = Math.min(lag[m], (24 + 1.2 * w) * a);    // a pointed tongue in a narrow bed, a round one in a wide bed
        }
      }
    }
    for (let m = 0; m < n; m++) if (own[m] < 9) {           // where two of them run together there is no crease
      const k = Math.max(0, 1 - Math.abs(bed[m] - own[m]) / .22);
      bed[m] = Math.min(bed[m], own[m]) - .055 * k * k;
    }
  }
  for (let m = 0; m < n; m++) if (near[m] >= 0) {           // their banks, and the open sand
    const k = ease(14, 44, near[m]);
    bed[m] = bank(near[m] * (1 - k) + far[m] * k);
  }
  const main = list[0], isles = phone ? [] : [[.47, -.08, 78, 16], [.80, .10, 128, 27], [.93, -.16, 92, 22]];
  for (const [t, off, long, wide] of isles) {               // a few shoals under water, where the sand shines through
    const q = main[Math.round(t * (main.length - 1))], x = q.x - q.dy * off * 2 * q.r, y = q.y + q.dx * off * 2 * q.r, reach = 2.6 * long;
    for (let m = 0; m < n; m++) {
      const ex = px(m % gx) - x, ey = px(m / gx | 0) - y;
      if (Math.abs(ex) > reach || Math.abs(ey) > reach) continue;
      const a = (ex * q.dx + ey * q.dy) / long, b = ((ey * q.dx - ex * q.dy) / wide + .45 * patch(a * 1.6 + 3, t * 9)) / (1 - .35 * Math.max(-1, Math.min(1, a)));
      const e = (a * a + b * b) * (1 + .22 * patch(ex / 55 + 9 * t, ey / 55));               // flat on top, thin towards its tail
      bed[m] += .28 * q.deep / (1 + e * e);
    }
  }
  for (let j = 0, m = 0; j < gy; j++) for (let i = 0; i < gx; i++, m++) {
    const x = px(i), y = px(j);
    bed[m] += .045 * patch(x / 74, y / 74) + .030 * patch(x / 29 + 7, y / 29) + .012 * patch(x / 11, y / 11 + 5);
    let by = 1e9;                                           // the words stay dry
    for (const b of boxes) by = Math.min(by, Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])));
    if (by < 40) { const k = by / 40; bed[m] += .05 * Math.log(1 + Math.exp((.34 - .6 * k * k - bed[m]) / .05)); }
    if (y > H + 14) spring[m] = -7;                         // the sea, just below the screen
  }
  for (const p of list) {                                   // the springs, just outside the screen
    const q0 = p[0], mouth = p.filter(q => q.s < edge - 12), flow = 69 * (q0.l + q0.r) * q0.deep ** 1.5, area = mouth.length * STEP * (q0.l + q0.r) * .8;
    for (const q of mouth) for (let e = -q.l * .8; e < q.r * .8; e += cell * .5) for (let u = 0; u < STEP; u += 2.5) {
      const i = Math.round((q.x + q.dx * u - q.dy * e + edge) / cell - .5), j = Math.round((q.y + q.dy * u + q.dx * e + edge) / cell - .5);
      if (i > 0 && j > 0 && i < gx - 1 && j < gy - 1) spring[j * gx + i] = flow / area;
    }
  }
  const out = new Float32Array(n * 4), top = m => level[m] + bed[m];
  for (let j = 0, m = 0; j < gy; j++) for (let i = 0; i < gx; i++, m++) {
    out[4 * m] = i < gx - 1 ? top(m + 1) - top(m) : 1;
    out[4 * m + 1] = j < gy - 1 ? top(m + gx) - top(m) : 1;
    out[4 * m + 2] = spring[m];
    out[4 * m + 3] = -bed[m];
    run[4 * m] = late[m] + lag[m] * (.92 + .12 * Math.sin(.047 * px(i) + 1.7 * Math.sin(.031 * px(j))) * Math.sin(.055 * px(j) + 1.3 * Math.sin(.027 * px(i))));   // uneven, the more so the wider the bed
  }
  return {out, run};
}
