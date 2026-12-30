
// LAND, part 1: the courses of the streams. One current starts thin at the left, runs along the top of the headline, turns
// round its end and leaves at the bottom; smaller streams join it from above and from the sides, some of them in pairs first.
const STEP = 5, FALL = .004;                                // px between two points of a course; how much it drops per px
function dice(s) {
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function waver(seed) {                                      // soft noise along a line, about -1 to 1
  const r = dice(seed), v = Array.from({length: 64}, () => 2 * r() - 1);
  return x => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f); return v[i & 63] * (1 - k) + v[i + 1 & 63] * k; };
}

function course(points, o) {                                // o: wide and deep [start, end], sway, seed, level at its end, late
  const at = i => points[Math.max(0, Math.min(points.length - 1, i))], raw = [];
  for (let i = 0; i + 1 < points.length; i++) {             // a soft line through the points
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 3));
    for (let k = 0; k < n; k++) {
      const t = k / n, g = j => b[j] + .5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j])));
      raw.push([g(0), g(1)]);
    }
  }
  raw.push(at(points.length - 1));
  let total = 0;
  const run = raw.map((p, i) => i ? total += Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) : 0);
  const side = waver(o.seed), left = waver(o.seed + 50), right = waver(o.seed + 90), bend = 11 * (o.wide[0] + o.wide[1]) / 2, out = [];
  const spots = raw.map((p, i) => {                         // it wanders a little to both sides, except at its ends
    const a = raw[Math.max(0, i - 1)], b = raw[Math.min(raw.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const s = run[i], calm = Math.min(1, s / 90, (total - s) / 110), w = (o.sway || 0) * calm * (side(s / bend * 2) + .35 * side(s / bend * 5 + 9));
    return [p[0] - (b[1] - a[1]) / l * w, p[1] + (b[0] - a[0]) / l * w];
  });
  let s = 0, next = 0;
  for (let i = 1; i < spots.length; i++) {
    const a = spots[i - 1], b = spots[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; next <= s + l; next += STEP) { const f = (next - s) / (l || 1); out.push({x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, s: next}); }
    s += l;
  }
  const fall = o.fall || FALL;
  out.forEach((q, i) => {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, t = q.s / s;
    const open = o.mouth ? o.gap * ease(s - o.mouth - 60 - 2.5 * o.wide[1], s - o.mouth, q.s) : 0;      // a stream widens and deepens a little on its way into a deeper one
    const thin = (o.wide[0] + (o.wide[1] - o.wide[0]) * t ** (o.grow || .85)) / 2, w = Math.min(thin * (1 + .45 * open), Math.max(thin, o.most || 1e3)), r = .85 * Math.max(26, 2 * thin);
    q.dx = (b.x - a.x) / l;
    q.dy = (b.y - a.y) / l;
    q.level = (o.level || 0) + fall * (s - q.s);
    q.deep = o.deep[0] + (o.deep[1] - o.deep[0]) * t + .20 * open;
    q.l = w * (1 + .30 * left(q.s / r));
    q.r = w * (1 + .30 * right(q.s / r));
    q.late = (o.late || 0) + q.s;
  });
  return out;
}

function meet(main, t, from) {                              // the last two points of a stream that joins another one downstream
  const q = main[Math.round(t * (main.length - 1))], fx = q.x - from[0], fy = q.y - from[1], f = Math.hypot(fx, fy) || 1;
  let ax = fx / f + .45 * q.dx, ay = fy / f + .45 * q.dy;   // it turns into the other one's direction on its last stretch
  const a = Math.hypot(ax, ay) || 1, w = (q.dx * -fy + q.dy * fx > 0 ? q.r : q.l) + 26;
  ax /= a;
  ay /= a;
  const l = Math.min(.5 * f, w / Math.max(.45, Math.abs(ay * q.dx - ax * q.dy)));            // never so far back that the stream has to hook
  return {level: q.level, ends: [[q.x - ax * l, q.y - ay * l], [q.x + 6 * q.dx, q.y + 6 * q.dy]]};
}

// words: [left, top, right, bottom] of the headline and of all the text below the menu
// gate: the free stretch at the very top, from the end of the name to the start of the links, and how low these two reach
function network(words, phone, gate) {
  const [h, all] = words, z = phone ? .62 : Math.min(1.35, Math.max(.8, W / 1440), Math.max(.6, (h[1] - gate[2]) / 250)), E = edge, list = [];
  const top = h[1], end = Math.max(h[2], all[2]), low = H + E;
  const add = (pts, into, t, wide, deep, sway, seed) => {
    const j = meet(into, t, pts[pts.length - 1]), o = {wide: wide.map(v => v * z), deep, sway: sway * z, seed, level: j.level, fall: .0046};
    const make = () => course([...pts, ...j.ends], o), way = make(), dry = q => into.every(m => Math.hypot(m.x - q.x, m.y - q.y) > Math.min(m.l, m.r));
    const next = q => into.reduce((a, m) => Math.hypot(m.x - q.x, m.y - q.y) < Math.hypot(a.x - q.x, a.y - q.y) ? m : a);
    let i = way.length - 1;
    while (i > 0 && !dry(way[i])) i--;
    const shore = next(way[i]);
    o.mouth = way[way.length - 1].s - way[i].s;              // where it really crosses the other one's bank: both are equally high there
    o.level = shore.level - o.fall * o.mouth;
    o.most = .8 * Math.min(shore.l, shore.r);
    o.gap = Math.min(1, Math.max(0, (shore.deep - deep[1]) / .45));                          // two equally deep streams just run together
    const c = make(), there = c[c.length - 1].s - o.mouth;
    for (const q of c) if (q.s > there) {                    // inside the other one it follows that one's height and fades out, or its round end would show
      const m = next(q);
      q.level = m.level;
      q.deep = Math.min(q.deep, m.deep) * (1 - .55 * ease(0, o.mouth, q.s - there));
      q.late = m.late;
    } else q.late = shore.late - (there - q.s) * Math.min(1, shore.late / there);            // in the opening both get there at the same time
    list.push(c);
    return c;
  };
  if (phone) {
    const stem = course([[-E, top - 128], [.16 * W, top - 88], [.42 * W, top - 78], [.66 * W, top - 80], [W - 76, top - 36], [W - 54, top + 80],
      [W - 50, (top + H) / 2 + 20], [W - 58, H - 60], [W - 62, low]], {wide: [18, 84], deep: [.36, .92], sway: 4, seed: 4, late: 80});       // both banks stay on the screen
    list.push(stem);
    const sky = top - 128, up = v => Math.min(v * H, 2.31 * v * sky);                         // sky: the free height above the current, little on a short phone
    const left = Math.max(up(.20), gate[2] + 40), right = Math.max(up(.11), gate[3] + 36);
    if (left + 40 < sky) add([[-E, left], [.10 * W, left + up(.06)]], stem, .16, [20, 27], [.32, .42], 16, 11);
    const veer = Math.max(.32 * W, Math.min(.43 * W, gate[0] + 50 - .5 * Math.max(0, up(.22) - gate[2] - 20)));              // clear of the name: on a short phone it runs straight down
    const b = add([[.47 * W, -E], [.43 * W, up(.10)], [veer, up(.22)]], stem, .27, [22, 32], [.34, .46], 14, 12);
    if (up(.105) > gate[2] + 30) add([[-E, up(.105)], [.12 * W, up(.125)]], b, .62, [17, 22], [.30, .36], 12, 13);          // below the name, not under it
    const d = add([[.66 * W, -E], [.70 * W, up(.12)], [.66 * W, up(.24)]], stem, .40, [24, 36], [.34, .48], 18, 14);
    if (right + up(.06) < .66 * top - 83) add([[W + E, right], [.90 * W, right + up(.06)]], d, .66, [18, 24], [.30, .38], 12, 15);
    add([[W + E, .30 * H], [.93 * W, .345 * H]], stem, .50, [20, 27], [.32, .42], 10, 16);
  } else {
    let out = 0, lift = 0, stem;                             // out: how much further the current has to swing round the headline to keep it dry; lift: the part of it that goes upwards
    const free = Math.max(0, top - gate[3] - 170 - 65 * z);  // only as far up as the links allow, the rest goes to the right
    const k = Math.min(1, (W - end) / 620), x = v => end + v * k + .5 * out + .8 * (out - lift), y = v => top - lift + v * Math.min(1, (H - top) / 360);
    const tight = q => Math.hypot(Math.max(h[0] - q.x, 0, q.x - h[2]), Math.max(h[1] - q.y, 0, q.y - h[3])) < Math.max(q.l, q.r) + 28;
    for (;; out += 6) {
      lift = Math.min(out, free);
      stem = course([[-E, Math.max(top - lift - 172, gate[2] + 60)], [.09 * W, top - lift - 112], [.22 * W, top - lift - 100], [.35 * W, top - lift - 130], [Math.min(.50 * W, end - 120), top - lift - 146],
        [x(45), y(-122)], [x(150), y(-44)], [x(222), y(74)], [x(262), y(208)], [x(288), H - 60], [x(306), low]],
        {wide: [26 * z, 240 * z], deep: [.36, 1.08], grow: 1.05, sway: 8 * z, seed: 4, late: 80});
      if (out > 66 || !stem.some(tight)) break;
    }
    list.push(stem);
    const sky = top - lift - 146, up = v => Math.min(v * H, 2.35 * v * sky);                  // sky: the free height above the current, little in a low window
    const left = Math.max(.17 * H, gate[2] + 50), side = Math.max(.40 * H, top - 169 * z);
    const west = Math.max(.165 * W, gate[0] + 44 + 17 * z), east = gate[1] - 44 - 22 * z;    // from the top they come in between the name and the links
    if (left < top - lift - 222) add([[-E, left], [.05 * W, left + .08 * H]], stem, .11, [17, 24], [.30, .40], 16, 21);
    const b = add([[west, -E], [west, up(.12)], [west + .03 * W, up(.27)]], stem, .25, [34, 54], [.36, .50], 18, 22);       // all of them lean the way the current runs
    if (.27 * W > west + 75 * z) add([[.27 * W, -E], [.255 * W, up(.11)]], b, .60, [15, 20], [.30, .36], 10, 23);
    const d = .385 * W < east && add([[.385 * W, -E], [.38 * W, up(.12)], [.40 * W, up(.26)]], stem, .43, [24, 38], [.34, .48], 18, 24);
    if (d && .50 * W < east) add([[.50 * W, -E], [.475 * W, up(.12)]], d, .62, [17, 24], [.30, .38], 12, 26);
    if (.595 * W < east && sky > 230) {                       // the second big one: where it joins, the current turns
      const g = add([[Math.min(.655 * W, east), -E], [.625 * W, up(.12)], [.628 * W, up(.26)]], stem, .635, [44, 74], [.42, .64], 16, 27);
      const r = Math.max(.165 * H, gate[3] + 24 + 29 * z);
      add([[W + E, r], [.89 * W, r + .025 * H], [.77 * W, r + .055 * H]], g, .66, [20, 34], [.32, .44], 18, 28);
    } else {                                                  // no room beside the links: it comes in below them
      const r = Math.max(.165 * H, gate[3] + 24 + 39 * z);
      add([[W + E, r], [.88 * W, r + .025 * H], [.74 * W, r + .085 * H]], stem, .635, [40, 66], [.42, .64], 16, 27);
    }
    add([[W + E, side], [.92 * W, side + .03 * H]], stem, .80, [28, 44], [.36, .50], 18, 29);
    if (W - x(288) - 120 * z > 70) add([[W + E, .70 * H], [.935 * W, .71 * H]], stem, .93, [15, 21], [.30, .38], 10, 30);
  }
  return list;
}
