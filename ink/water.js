'use strict';
(() => {
// The water: real shallow water on a grid of small cells, worked out on the graphics chip. Nothing here is a picture that
// gets moved: springs outside the screen let water in, it runs downhill over the sand, and it leaves at the bottom.
//   S      one texel per cell: depth, speed over its right edge, speed over its lower edge, sand dug away (below 0)
//   landT  the sand: how much higher the right and the lower neighbour lie, spring (above 0) or drain (below 0), stream level minus sand
//   runT   the opening: how far the first water has to run to get here, and which way the bed leads (x, y)
// Places are CSS px with y down; the grid reaches `edge` px past the screen on every side. Its first row is the top one.
const VERT = `#version 300 es
in vec2 a; out vec2 uv;
void main() { uv = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }`;

const GRID = `#version 300 es
precision highp float; precision highp sampler2D; precision highp int;
uniform sampler2D S, landT; uniform vec2 grid; uniform float cell, edge, dt, rough; uniform vec4 bub, path;
in vec2 uv; out vec4 o;
vec4 get(ivec2 i) { return texelFetch(S, clamp(i, ivec2(0), ivec2(grid) - 1), 0); }
vec2 place(vec2 i) { return (i + .5) * cell - edge; }
float chance(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float loose(float v, float was, float seed) {               // 16-bit numbers: round up or down by chance, or slow changes get lost
  if (rough < .5) return v;
  float d = v - was, one = exp2(floor(log2(max(abs(was), 1e-4))) - 10.);
  return abs(d) < 4. * one ? was + one * floor(d / one + chance(gl_FragCoord.xy + seed)) : v;
}
`;

// Once per picture: the water carries its own speed along, and the bubble digs while the sand closes again.
const CARRY = GRID + `
uniform float heal, dig, bring, front; uniform sampler2D runT;
float pick(vec2 q, int c) {
  vec2 f = floor(q), t = q - f; ivec2 i = ivec2(f);
  return mix(mix(get(i)[c], get(i + ivec2(1, 0))[c], t.x), mix(get(i + ivec2(0, 1))[c], get(i + ivec2(1, 1))[c], t.x), t.y);
}
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy);
  vec4 s = get(i), r = get(i + ivec2(1, 0)), d = get(i + ivec2(0, 1)), l = get(i - ivec2(1, 0)), u = get(i - ivec2(0, 1));
  float k = dt / cell;
  vec2 a = vec2(s.y, .25 * (s.z + r.z + u.z + get(i + ivec2(1, -1)).z)), b = vec2(.25 * (s.y + l.y + d.y + get(i + ivec2(-1, 1)).y), s.z);
  float h = s.x, m = s.w * mix(heal, sqrt(sqrt(heal)), smoothstep(.01, .08, h)) + (abs(s.w) < .004 ? 0. : -sign(s.w) * .008 * dt);   // running water keeps a furrow open longer
  m += min(1., 1.5 * dt) * ((l.w + r.w + u.w + d.w) * .25 - s.w);                            // steep sand slides
  if (dig > .01) {                                          // a furrow a little below the level of the streams nearby
    vec2 p = place(vec2(i)), way = path.zw - path.xy, e = p - path.xy;
    float t = clamp(dot(e, way) / max(dot(way, way), 1e-3), 0., 1.), far = length(e - t * way) / bub.z;
    float bed = texelFetch(landT, i, 0).w, deep = min(bed - .42, -.10) * (1. - smoothstep(.30, .60, bed));      // in deep water it floats and leaves the ground alone
    m = min(m, deep * dig * (1. - smoothstep(.25, .95, far)));
    if (m > -.03) m = max(m, .10 * dig * (1. - smoothstep(.04, .25, h)) * exp(-14. * (far - 1.12) * (far - 1.12)));      // and a low wall on both sides, where the sand is dry
    h = max(h, bring * dig * (1. - smoothstep(.15, .75, far)));                              // it brings water along, which runs down the furrow to the next stream
  }
  vec2 v = vec2(pick(vec2(i) - a * k, 1), pick(vec2(i) - b * k, 2));
  vec4 way = texelFetch(runT, i, 0);                        // the opening: the first water rushes down its bed
  float gone = front - way.x;
  v = mix(v, 165. * way.yz, min(1., 9. * dt) * smoothstep(-30., 30., gone) * (1. - smoothstep(60., 340., gone)));
  o = vec4(h, v, loose(m, s.w, 3.1));
}`;

// Several small steps per picture. SPEED: downhill, against friction, away from the bubble.
const PULL = 20000.;
const SPEED = GRID + `
uniform float pull, drag, most, sink;
float press(vec2 i) { float r = length(place(i) - bub.xy) / bub.z; return bub.w * sink * (1. - smoothstep(.45, 1.40, r)); }   // a thin film stays under it
float gain(float v, vec4 s, vec4 n, float up, float lean) {  // one edge: up = how much higher the sand beyond it lies
  up += n.w - s.w;
  float deep = max(s.x, up + n.x) - max(0., up);            // how much water stands over this edge
  if (deep < .004) return 0.;
  v -= dt * pull / cell * (up + n.x - s.x + lean);
  v /= 1. + dt * (drag * abs(v) / deep + .006 / (deep * deep));
  return clamp(v, -most, most);
}
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy);
  vec4 s = get(i), land = texelFetch(landT, i, 0);
  float here = press(vec2(i));
  float u = i.x < int(grid.x) - 1 ? gain(s.y, s, get(i + ivec2(1, 0)), land.x, press(vec2(i) + vec2(1., 0.)) - here) : 0.;
  float v = i.y < int(grid.y) - 1 ? gain(s.z, s, get(i + ivec2(0, 1)), land.y, press(vec2(i) + vec2(0., 1.)) - here) : 0.;
  o = vec4(s.x, u, v, s.w);
}`;

// DEPTH: what flows in minus what flows out. Springs breathe a little, thin films soak away, a click pours water out.
const DEPTH = GRID + `
uniform float time, front, fill; uniform vec3 tap; uniform sampler2D runT;
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy);
  vec4 s = get(i), land = texelFetch(landT, i, 0);
  vec4 l = i.x > 0 ? get(i - ivec2(1, 0)) : vec4(0.), u = i.y > 0 ? get(i - ivec2(0, 1)) : vec4(0.);
  float r = s.y > 0. ? s.x : get(i + ivec2(1, 0)).x, d = s.z > 0. ? s.x : get(i + ivec2(0, 1)).x;
  float h = s.x - dt / cell * (s.y * r - l.y * (l.y > 0. ? l.x : s.x) + s.z * d - u.z * (u.z > 0. ? u.x : s.x));
  vec2 p = place(vec2(i));
  if (land.z > 0.) h += dt * land.z * (1. + .35 * sin(time * 1.7 + p.x * .013) + .25 * sin(time * 2.9 + p.y * .021 + p.x * .007));
  else h *= exp(land.z * dt);
  h -= dt * (.010 + .05 * (1. - smoothstep(.0, .06, h)));
  if (tap.z > 0.) h += dt * tap.z * exp(-dot(p - tap.xy, p - tap.xy) / 420.);
  float gone = front - texelFetch(runT, i, 0).x             // the opening: a pointed tongue of water runs down every bed (lag in shape())
             - 8. * sin(p.x * .061 + 2. * sin(p.y * .037)) * sin(p.y * .067 + 1.3);
  if (gone > 0.) h += dt * 6. * smoothstep(0., 90., gone) * mix(1., .08, smoothstep(90., 600., gone)) * max(0., .95 * land.w - h);   // it swells behind its tip; later the soaked sand feeds the streams a little
  if (fill > 0.) h = max(h, .92 * land.w);
  o = vec4(loose(max(h, 0.), s.x, 7.7), s.yzw);
}`;

// VIEW (once per picture): the grid made ready for drawing, in numbers every chip can read smoothly.
//   viewA  depth (below 0 on dry sand, so the shore can run between two cells), speed (x, y), sand above the stream's level
//   viewB  slope of the water's surface (x, y), slope of the sand (x, y)
const VIEW = GRID.replace('out vec4 o;', 'layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;') + `
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy), x = ivec2(1, 0), y = ivec2(0, 1);
  vec4 s = get(i), l = get(i - x), r = get(i + x), u = get(i - y), d = get(i + y);
  vec4 b = texelFetch(landT, i, 0), bl = texelFetch(landT, max(i - x, ivec2(0)), 0), bu = texelFetch(landT, max(i - y, ivec2(0)), 0);
  vec2 bed = vec2(r.w - l.w + b.x + bl.x, d.w - u.w + b.y + bu.y) / (2. * cell);
  vec4 wet = step(.01, vec4(l.x, r.x, u.x, d.x));           // the water next door, measured from the sand of this cell
  vec4 top = vec4(l.x + l.w - bl.x, r.x + r.w + b.x, u.x + u.w - bu.y, d.x + d.w + b.y) - s.w;
  vec4 t = mix(vec4(s.x), top, wet), dry = mix(vec4(-.2), top, wet);
  float h = s.x < .01 ? clamp(max(max(dry.x, dry.y), max(dry.z, dry.w)), -.2, 0.) : s.x;
  o0 = vec4(h, .5 * (s.y + l.y), .5 * (s.z + u.z), s.w - b.w);
  o1 = vec4(s.x > .01 ? vec2(t.y - t.x, t.w - t.z) / (2. * cell) : vec2(0.), bed);
}`;

// TRACES: what the water carries. Fresh grains fall in all the time, drift with the real speed and fade, so the pattern is
// always new and never starts over. r: small waves, g: longer waves, b: foam, a: how wet the sand is (this one stays put).
const TRACES = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D was, viewA, viewB, noiseT; uniform vec2 res, grid, size; uniform vec4 bub, luck, next; uniform float cell, edge, dt, turn; uniform vec2 vel;
in vec2 uv; out vec4 o;
float soft(vec2 x, int c) { vec2 f = fract(x); return texture(noiseT, (floor(x) + .5 + f * f * (3. - 2. * f)) / 256.)[c] - .5; }
vec2 rain(vec2 p, vec2 d, vec4 l) { return vec2(soft((p + d) / 13. + 256. * l.xy, 0), soft((p + 2.2 * d) / 30. + 256. * l.zw, 1)); }
vec2 at(vec2 p) { return (p + edge) / (grid * cell); }
vec4 sharp(vec2 t) {                                        // a crisper look-up than the chip's own, so fine streaks live longer
  vec2 q = t * size - .5, f = fract(q), w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (-.5 + .5 * f), w = w1 + w2, c = floor(q) + .5;
  vec2 a = (c - 1.) / size, b = (c + w2 / w) / size, d = (c + 2.) / size;
  vec4 v = texture(was, b) * w.x * w.y + texture(was, vec2(b.x, a.y)) * w.x * w0.y + texture(was, vec2(b.x, d.y)) * w.x * w3.y
         + texture(was, vec2(a.x, b.y)) * w0.x * w.y + texture(was, vec2(d.x, b.y)) * w3.x * w.y;
  return v / (w.x * w.y + w.x * (w0.y + w3.y) + w.y * (w0.x + w3.x));
}
void main() {
  vec2 p = uv * res;
  vec4 v = texture(viewA, at(p)), mid = texture(viewA, at(p - .5 * dt * v.yz));
  vec4 t = sharp((p - dt * mid.yz) / res);
  vec2 q = p / 256.;
  vec2 way = 9. * v.yz / (length(v.yz) + 12.), fresh = vec2(0.);                             // drawn out along the current from the start
  for (float k = -2.; k < 2.5; k++) fresh += mix(rain(p, k * way, luck), rain(p, k * way, next), turn);
  t.rg = mix(t.rg, vec2(3.4, 4.6) * fresh, min(vec2(1.), dt / vec2(.6, 1.1)));
  // foam: where fast water runs into slow water, at the front of a flood, and round the bubble
  vec2 e = vec2(1.6 * cell, 0.);
  vec4 L = texture(viewA, at(p - e)), R = texture(viewA, at(p + e)), U = texture(viewA, at(p - e.yx)), D = texture(viewA, at(p + e.yx));
  float in4 = L.y - R.y + U.z - D.z;
  vec2 rise = vec2(R.x - L.x, D.x - U.x);                   // towards deeper water; a front runs the other way
  float lip = smoothstep(20., 80., -dot(mid.yz, rise) / (length(rise) + .02)) * smoothstep(.004, .03, mid.x) * (1. - smoothstep(.08, .26, mid.x));
  float r = length(p - bub.xy) / bub.z, hit = dot((p - bub.xy) / (r * bub.z + .1), vel - mid.yz);        // where the bubble runs into the water, or the water into it
  float ring = exp(-26. * (r - 1.06) * (r - 1.06)) * bub.w * clamp((hit - 15.) / 70., 0., 8.);
  float make = smoothstep(26., 90., in4) * smoothstep(.02, .10, mid.x) + 1.6 * lip + ring;
  t.b = clamp(t.b * exp(-dt / 1.1) + dt * 3.2 * make * (.35 + 1.1 * smoothstep(-.6, .8, fresh.x + soft(p / 4. + 256. * luck.zy, 2))), 0., 1.4) * smoothstep(.004, .03, mid.x);
  vec2 x = vec2(3. / res.x, 0.), y = vec2(0., 3. / res.y);  // damp creeps a little way into the sand, and dries slowly
  float wet = texture(was, uv).a, now = min(smoothstep(.006, .03, v.x), wet + 6. * dt);      // sand needs a moment to soak, so a front has no hard outline
  float creep = .24625 * (texture(was, uv - x).a + texture(was, uv + x).a + texture(was, uv - y).a + texture(was, uv + y).a);
  o = vec4(t.rgb, max(now, max(creep, wet - dt * (.03 + .10 * wet))));
}`;

// COPY: takes the traces along when a slow device gets fewer pixels, so nothing jumps.
const COPY = `#version 300 es
precision highp float; uniform sampler2D was; in vec2 uv; out vec4 o;
void main() { o = texture(was, uv); }`;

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

// SCENE: pale sand with the small waves the last tide left in it, and clear water on top. Shallow water shows the sand,
// deeper water turns turquoise. The light lines on the ground and the gleam on the surface both come from what the water
// carries along, so they run exactly as fast as it does.
const SCENE = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D viewA, viewB, tracesT, inkT, noiseT; uniform vec2 res, grid; uniform float cell, edge; uniform vec3 ink;
in vec2 uv; out vec4 o;
const vec2 SUN = vec2(-.6, -.8), SWELL = vec2(.28, .96);
const vec3 DRY = vec3(.955, .938, .906), DAMP = vec3(.888, .854, .796), DEEP = vec3(.30, .72, .77);
const vec3 SOAK = vec3(.78, .14, .11);                      // how fast red, green and blue get lost in the water

vec4 even(sampler2D t, vec2 p) {                            // the coarse grid, read without corners
  vec2 q = (p + edge) / cell - .5, f = fract(q), c = floor(q), g = 1. - f;
  vec2 w1 = 2. / 3. - .5 * f * f * (2. - f), w3 = f * f * f / 6., a = g * g * g / 6. + w1, b = 1. - a;
  vec2 u = (c - .5 + w1 / a) / grid, v = (c + 1.5 + w3 / b) / grid;
  return (texture(t, u) * a.x + texture(t, vec2(v.x, u.y)) * b.x) * a.y + (texture(t, vec2(u.x, v.y)) * a.x + texture(t, v) * b.x) * b.y;
}
vec4 soft(vec2 x) { vec2 f = fract(x); return texture(noiseT, (floor(x) + .5 + f * f * (3. - 2. * f)) / 256.); }
vec3 sand(vec2 p, vec2 bed, float damp, float marks) {
  vec4 a = soft(p / 130.), b = soft(p / 46. + 7.);
  float f = 6.2832 * (dot(p, SWELL) / 20. + 2.2 * a.r + .7 * b.g), wave = sin(f + .5 * sin(f)) * smoothstep(.30, .80, a.b + .5 * (b.b - .5) + .2 * (marks - 1.));
  float s = -28. * dot(bed, SUN), lit = .07 * s / (1. + abs(s)) + .028 * marks * wave + .02 * (b.a - .5);
  float grain = texture(noiseT, p / 230.).a - .5, bit = texture(noiseT, p / 310. + .4).r;
  return mix(DRY, DAMP, damp) * (1. + lit + .045 * grain - .10 * smoothstep(.965, 1., bit));
}
float dense(vec4 d) { return 1. - (1. - d.r) * (1. - d.g) * (1. - d.b) + .18 * d.a; }       // denser where strands lie on top of each other
vec3 dyed(vec3 c, float d) { return mix(c * pow(ink, vec3(d)), ink, .4 * (1. - exp(-2. * d))); }      // ink swallows light, and a little of its own colour comes back
void main() {
  vec2 p = uv * res, e = vec2(2.4, 0.);
  vec4 a = even(viewA, p), b = even(viewB, p), t = texture(tracesT, uv);
  vec2 rise = vec2(dFdx(a.x), dFdy(a.x)), go = a.yz / (length(a.yz) + 14.);
  float h = a.x, one = length(rise) + 1e-5, shore = h / one, water = smoothstep(-.7, .7, shore) * smoothstep(0., .07, h), deep = max(h, 0.);        // shore: dots to the waterline; a very thin film is only wet sand
  float run = smoothstep(4., 60., length(a.yz)) * smoothstep(0., .12, h);
  vec2 X = (texture(tracesT, (p + e) / res).rg - texture(tracesT, (p - e) / res).rg) / 4.8;
  vec2 Y = (texture(tracesT, (p + e.yx) / res).rg - texture(tracesT, (p - e.yx) / res).rg) / 4.8, R = vec2(X.r, Y.r), G = vec2(X.g, Y.g);
  float damp = .85 * smoothstep(.05, .80, t.a * (.55 + .9 * soft(p / 34. + 11.).g));          // sand next to the water is damp too, here more, there less
  vec3 c = dyed(sand(p, b.zw, damp, 1. - .85 * damp), .7 * dense(texture(inkT, uv)));     // water smooths the ripples along its edge, and ink stains the sand

  if (water > 0.) {
    vec2 S = 1.2 * b.xy + (.25 * R + .5 * G) * run;                                          // how the surface leans
    vec2 cut = vec2(dot(R, go) / (length(R) + 1e-3), dot(G, go) / (length(G) + 1e-3)), along = 1. - cut * cut;
    along *= along;
    along *= along;                                                                          // 1: this line of light runs with the current, 0: across it
    float body = .05 * (1. - exp(-deep / .05)) + deep * deep / (deep + .12), open = run * smoothstep(.02, .22, h);     // body: a thin film is only a little cooler than the sand
    vec3 under = sand(p - 110. * deep * S, b.zw * .5, mix(damp, .85, smoothstep(.04, .30, deep)), 2.3 * smoothstep(.08, .50, deep)); // further in, the ripples go on under water
    float net = .27 * exp(-21. * t.r * t.r / (1. + 60. * dot(R, R))) * along.x * smoothstep(-.8, .9, t.g) / (1. + 20. * dot(R, R))
              + .24 * exp(-40. * t.g * t.g / (1. + 90. * dot(G, G))) * along.y / (1. + 30. * dot(G, G));   // soft lines, never as thin as a scratch, fainter where they crowd
    under *= 1. + open * (net - .06);                                                        // lines of light, gathered by the waves and carried along
    under *= 1. - .20 * texture(inkT, (p - 110. * deep * S + 18. * deep * SUN) / res).a;     // the ink floats, so its shadow lies a little beside it
    vec3 k = under * exp(-SOAK * body);
    k = mix(k, DEEP, 1. - exp(-.16 * body));
    vec2 F = .9 * b.xy + .35 * G * run;                                                      // only the larger waves bend the ink, and never by much, or its edge gets jagged
    F *= 40. * deep / (1. + 8. * length(F));
    k = dyed(k, dense(texture(inkT, (p - F) / res)) * (1. - .8 * open * net));               // the light lines shine through it
    float lit = -dot(S, SUN);
    k += (clamp(-4.5 * dot(b.xy, SUN), -.07, .08) * smoothstep(.02, .16, h) + clamp(.3 * lit, -.012, .015)) * vec3(.92, 1., 1.02);   // the big waves round the bubble, and the small ones
    k = mix(k, vec3(1., 1., .985), .30 * smoothstep(.09, .17, lit));                         // a little gleam towards the sun
    k = mix(k, vec3(.985, .995, .99), .52 * smoothstep(.06, 1.25, t.b));                       // foam
    k *= 1. - .045 * dot(rise / one, SUN) * exp(-(shore - 1.) * (shore - 1.) / 1.7);          // the waterline: a little light on one bank, a little shade on the other
    c = mix(c, k, water);
  }
  o = vec4(c, 1.);
}`;

// FINAL: the scene, and the bubble on top of it: a small round picture of what lies around it, light on its rim, a shadow.
const FINAL = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D sceneT; uniform vec2 res; uniform float dots, time, wob; uniform vec4 bub; uniform vec3 lean;
in vec2 uv; out vec4 o;
const vec2 SUN = vec2(-.6, -.8);
vec3 scene(vec2 p) { return texture(sceneT, p / res).rgb; }
void main() {
  vec2 p = vec2(uv.x, 1. - uv.y) * res, e = p - bub.xy, n = e / bub.z, side = vec2(-lean.y, lean.x);
  vec2 d = (lean.xy * dot(e, lean.xy) / (1. + lean.z) + side * dot(e, side) * (1. + .8 * lean.z)) / bub.z;
  float turn = atan(d.y, d.x + 1e-5), seen = bub.w;
  d *= 1. + wob * (sin(3. * turn + 2.3 * time) + .7 * sin(2. * turn - 3.1 * time));           // its skin is never quite still
  float r = length(d);
  vec3 c = scene(p);
  c *= 1. - vec3(.20, .14, .11) * (1. - smoothstep(.62, 1.34, length(n - vec2(.11, .15)))) * seen;                // its shadow, close by: it lies in the water
  c *= 1. - vec3(.30, .20, .15) * exp(-14. * max(length(n - vec2(.04, .055)) - 1., 0.)) * seen;                 // where it touches
  if (r < 1. && seen > .003) {
    float z = sqrt(1. - r * r), sun = dot(d, SUN), split = .04 * r * r;
    vec2 D = d * bub.z * (.95 + r * r * r * r);
    vec3 b = vec3(scene(bub.xy + D * (1. - split)).r, scene(bub.xy + D).g, scene(bub.xy + D * (1. + split)).b) + .03;
    b = mix(b, mix(vec3(.66, .91, .95), vec3(1., 1., .97), smoothstep(-.6, .9, sun)), .02 + .74 * pow(r, 9.) * (.18 + .82 * abs(sun)));   // sky in its rim, uneven like on a real one
    b += .06 * cos(6.2832 * (vec3(0., .33, .67) + 1.6 * z + .35 * d.y + .04 * time)) * r * r * r * (1. - pow(r, 14.));
    b -= vec3(.17, .10, .06) * smoothstep(.90, .97, r) * (1. - smoothstep(.97, 1., r)) * (1. - .55 * smoothstep(-.7, .3, sun));
    b += .42 * smoothstep(.60, .82, r) * (1. - smoothstep(.82, .94, r)) * pow(max(-sun, 0.), 3.);
    vec2 h = d + vec2(.40, .47), q = d - vec2(.47, .52);                                      // the sun, and its small reflection
    h = vec2(h.x * .78 - h.y * .62, h.x * .62 + h.y * .78) / vec2(.20, .095);
    b = mix(b, vec3(1.), .96 * (1. - smoothstep(.45, 1., length(h)))) + .5 * exp(-320. * dot(q, q));
    c = mix(c, b, (1. - smoothstep(1. - 1.8 / (bub.z * dots), 1., r)) * seen);
  }
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  o = vec4(c + grain / 170., 1.);                                                             // no banding
}`;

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

// Small helpers for the graphics chip.
const edge = 60;                                            // how far the grid reaches past the screen, in px
let gl, W = 1, H = 1, gx = 1, gy = 1, cell = 3, rough = 0;  // rough 1: this chip can only draw into 16-bit numbers

function program(frag, vert = VERT) {
  const p = gl.createProgram(), u = {};
  for (const [kind, text] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) {
    const name = gl.getActiveUniform(p, i).name;
    u[name] = gl.getUniformLocation(p, name);
  }
  return {p, u};
}
function sheet(w, h, kind, data, wrap) {                    // a texture. state, land: exact numbers; soft, plain: smoothed
  const G = gl, T = G.TEXTURE_2D, t = G.createTexture(), smooth = kind === 'soft' || kind === 'plain' ? G.LINEAR : G.NEAREST;
  const [inner, format, type] = kind === 'plain' ? [G.RGBA8, G.RGBA, G.UNSIGNED_BYTE]
    : kind === 'soft' || kind === 'state' && rough ? [G.RGBA16F, G.RGBA, G.HALF_FLOAT] : [G.RGBA32F, G.RGBA, G.FLOAT];
  G.bindTexture(T, t);
  for (const k of [G.TEXTURE_MIN_FILTER, G.TEXTURE_MAG_FILTER]) G.texParameteri(T, k, smooth);
  for (const k of [G.TEXTURE_WRAP_S, G.TEXTURE_WRAP_T]) G.texParameteri(T, k, wrap || G.CLAMP_TO_EDGE);
  G.texImage2D(T, 0, inner, w, h, 0, format, type, data || null);
  return t;
}
function target(w, h, n, kind) {                            // something to draw into: n textures at once
  const f = gl.createFramebuffer(), t = [], to = [];
  for (let i = 0; i < n; i++) { t.push(sheet(w, h, kind)); to.push(gl.COLOR_ATTACHMENT0 + i); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  t.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, to[i], gl.TEXTURE_2D, x, 0));
  gl.drawBuffers(to);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('no drawing into ' + kind);
  return {f, t, w, h};
}
function drop(o) {
  if (!o) return;
  o.t.forEach(t => gl.deleteTexture(t));
  gl.deleteFramebuffer(o.f);
}
function pass(prog, out, maps, nums, many) {                // many: [corners, copies] of a ribbon on an empty picture, instead of the whole area
  gl.useProgram(prog.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.f : null);
  gl.viewport(0, 0, out ? out.w : gl.canvas.width, out ? out.h : gl.canvas.height);
  let n = 0;
  for (const k in maps) {
    if (!prog.u[k]) continue;
    gl.activeTexture(gl.TEXTURE0 + n);
    gl.bindTexture(gl.TEXTURE_2D, maps[k]);
    gl.uniform1i(prog.u[k], n++);
  }
  for (const k in nums) {
    const v = nums[k], u = prog.u[k];
    if (u) typeof v === 'number' ? gl.uniform1f(u, v) : gl[`uniform${v.length}fv`](u, v);
  }
  if (!many) return gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendEquation(gl.MAX);                                 // where a ribbon crosses itself it doesn't get darker
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, many[0], many[1]);
  gl.disable(gl.BLEND);
}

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

// The ink: the visitor's request. A thread of three strands comes out of the bubble and drifts with the water. Each strand is
// a row of points, the newest one at the bubble, so the thread bends and stretches but never tears.
//   yarn   first picture: where each point is (whole 16s and the rest: 16-bit numbers alone are too coarse for a wide screen)
//          second picture: how strong its colour is, its age in seconds, 1 in water or 0 on sand, how hard the pen pressed
//   dye    the thread drawn for the scene. r, g, b: one strand each, a: the haze around them
const tint = ask.has('blue') ? [.15, .21, .66] : [.80, .10, .46];                            // ?blue shows the other colour, nothing else differs
const STRANDS = [[.05, 1.1, .83, 0], [.15, 2.6, 1.5, 2], [.19, -2.1, 2.3, 4]];               // how far each one swings inside the bubble, how fast across and down, where it starts
const LONG = 2048, quill = {full: 0, born: Infinity, at: null, wait: 0, nums: {}};           // LONG: points in a strand. born: when the first ink came

const YARN = `#version 300 es
precision highp float; precision highp sampler2D; precision highp int;
uniform sampler2D placeT, kindT; uniform vec2 res;
const int LAST = ${LONG - 1};
vec2 spot(int i, int row) { vec4 v = texelFetch(placeT, ivec2(clamp(i, 0, LAST), row), 0); return v.xz * 16. + v.yw; }
vec4 kind(int i, int row) { return texelFetch(kindT, ivec2(clamp(i, 0, LAST), row), 0); }
`;
// SPIN: every point goes with the water, and new ones come in at the pen.
const SPIN = YARN + `
uniform sampler2D viewA, tracesT; uniform vec2 grid, quill; uniform vec4 bub, pen1, pen2, pen3; uniform float cell, edge, dt, fresh;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
const float STIR = 12.;                                     // how much the small waves bend the thread
vec4 water(vec2 p) { return textureLod(viewA, (p + edge) / (grid * cell), 0.); }
float swell(vec2 p) { return textureLod(tracesT, p / res, 0.).g; }
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy); int n = int(fresh + .5);
  vec2 p; vec4 k;
  if (i.x < max(n, 1)) {                                    // from where the pen is now, back to where it was
    vec4 pen = i.y == 0 ? pen1 : i.y == 1 ? pen2 : pen3;
    p = mix(pen.zw, pen.xy, float(i.x) / max(fresh, 1.));
    k = vec4(quill.x, 0., 1., quill.y);
  } else {
    p = spot(i.x - n, i.y);
    k = kind(i.x - n, i.y);
    vec4 v = water(p);
    v = water(p + .5 * dt * v.yz);
    float r = length(p - bub.xy) / bub.z, wet = smoothstep(.02, .12, v.x);
    vec3 flow = vec3(v.yz, 1.) * .5;                        // how the water moves in a small circle around it: one little swirl alone would put a kink into the thread
    for (float a = .4; a < 6.5; a += .7854) { vec4 w = water(p + .3 * bub.z * vec2(cos(a), sin(a))); flow += vec3(w.yz, 1.) * smoothstep(.02, .12, w.x); }
    vec2 x = vec2(5., 0.), go = mix(v.yz, flow.xy / flow.z, wet) + STIR * vec2(swell(p + x.yx) - swell(p - x.yx), swell(p - x) - swell(p + x)) * smoothstep(.04, .20, v.x);
    if (r < 2.4 && bub.w > .01) {                           // under the bubble lies only a thin film and behind it the water swirls, so there it goes the way of the water all around
      vec3 sum = vec3(0.);
      for (float a = 0.; a < 6.2; a += .7854) { vec4 w = water(bub.xy + 1.7 * bub.z * vec2(cos(a), sin(a))); sum += vec3(w.yz, 1.) * smoothstep(.02, .12, w.x); }
      go = mix(sum.xy / max(sum.z, 3.), go, smoothstep(.9, 2.4, r));
    }
    int me = i.x - n, j = min(me, 4);                       // a little tension towards the next points and those further off, or it ties itself into knots
    vec2 l = spot(me - j, i.y), m = spot(me + j, i.y), mid = .5 * (spot(me - 1, i.y) + spot(me + 1, i.y));
    float far = max(length(l - p), length(m - p));
    float give = max(wet, 1. - smoothstep(.3, .9, k.y));    // on sand only fresh ink still gives way, so its corners get round
    p += dt * go + (.25 * (l + m) + .5 * mid - p) * min(.25, 12. * dt) * give * (1. - smoothstep(30., 90., far));
    float beside = .5 * (kind(me - j, i.y).x + kind(me + j, i.y).x);                         // where the pen was lifted the ends thin out, and nothing creeps under the words
    k = vec4(min(k.x, mix(k.x, beside, min(.3, 14. * dt))) * exp(-dt / mix(3., 60., wet)), min(k.y + dt, 15.), wet, k.w);     // on sand it dries up
  }
  vec2 a = floor(p / 16.), b = p - 16. * a;
  o0 = vec4(a.x, b.x, a.y, b.y);
  o1 = k;
}`;
// LINE and STAIN: a smooth soft band along each strand, and a fourth, wide one for the haze. Where the water draws a strand
// out it gets finer and paler, and a gap (the two ways round an island) stays empty.
const LINE = YARN + `
uniform float thick, wide;
out vec2 v; out vec4 who;                                   // v: place across the band, strength. who: which strand it is
const int R = 12;                                           // how many points to each side count
vec2 q[2 * R + 1]; float on[2 * R + 1];
vec2 soft(int c) {                                          // the strand without its smallest wiggles, c points further on
  vec3 sum = vec3(0.);
  for (int j = -8; j < 9; j++) sum += vec3(q[R + c + j], 1.) * on[R + c + j] * exp(-float(j * j) / 24.);
  return sum.xy / sum.z;
}
void main() {
  int i = gl_VertexID >> 1, row = gl_InstanceID % 3; bool haze = gl_InstanceID == 3;
  vec2 b = spot(i, row); vec4 k = kind(i, row);
  v = vec2(0.); who = vec4(0.);
  gl_Position = vec4(b / res * 2. - 1., 0., 1.);
  if (k.x < .004 || b.x < -80. || b.y < -80. || b.x > res.x + 80. || b.y > res.y + 80.) return;        // empty or off the screen: that's most points, so this saves a lot
  q[R] = b;
  on[R] = 1.;
  for (int d = -1; d < 2; d += 2) for (int j = 1; j <= R; j++) {                                       // outwards from this point, as far as the strand runs without a gap
    int n = R + d * j;
    q[n] = spot(i + d * j, row);
    on[n] = on[n - d] * step(.01, kind(i + d * j, row).w) * (1. - smoothstep(25., 60., length(q[n] - q[n - d])));
  }
  float s = min(min(kind(i - 1, row).x, k.x), min(kind(i + 1, row).x, kind(i + 2, row).x));
  float gap = max(max(length(b - q[R - 1]), length(q[R + 1] - b)), length(q[R + 2] - q[R + 1])), old = float(i) / float(LAST);
  vec2 A = soft(-4), B = soft(0), C = soft(4), way = C - A;
  float pull = length(way) / 8.;                            // how far the water has drawn it out, evened over eight steps: single steps would put teeth on its edge
  float over = way.x * (B.y - A.y) - way.y * (B.x - A.x);   // which side the turn bulges to
  float bend = 2. * abs(over) / (length(B - A) * length(C - B) * length(way) + .01);                   // 1 / radius of the turn
  way /= length(way) + 1e-4;
  float side = float(gl_VertexID & 1) * 2. - 1., slim = mix(.6, 1., smoothstep(0., .4, s));            // the ends get a little thinner
  s *= smoothstep(0., .45, s) / (1. + .8 * bend * bend * thick * thick);                               // but above all paler, or they would be hard hairs. Tight folds too, or they would be dark knots
  float gone = 1. - exp(-k.y / 2.5);                        // 0 at the bubble, close to 1 further down. Ink spreads: what it gains in width it loses in colour, but it never fades out
  s *= smoothstep(0., .7, k.y) / (1. + 1.4 * gone) * (1. - smoothstep(.85, 1., old)) * (1. - smoothstep(18., 45., gap)) / (1. + pull * pull / 160.);
  float fine = row == 0 ? 1. : .72;
  float w = slim * (haze ? 2.6 * thick + wide * gone : thick * k.w * fine * (1. + 1.5 * gone + 1.1 * exp(-k.y / .22)) / (1. + pull / 24.));
  if (side * over < 0.) w = min(w, .45 / max(bend, 1e-4));  // on the inner side never wider than the turn, or the band folds over and leaves a barb
  v = vec2(side, s * (haze ? 1. : row == 0 ? .68 : .5));
  who = haze ? vec4(0., 0., 0., 1.) : row == 0 ? vec4(1., 0., 0., 0.) : row == 1 ? vec4(0., 1., 0., 0.) : vec4(0., 0., 1., 0.);
  gl_Position = vec4((B + vec2(-way.y, way.x) * side * 2. * w) / res * 2. - 1., 0., 1.);
}`;
const STAIN = `#version 300 es
precision highp float; in vec2 v; in vec4 who; out vec4 o;
void main() { o = who * v.y * max(0., (exp(-4. * v.x * v.x) - .018) / .982); }`;

function write(t, dt) {                                     // where the pen is, and how hard it presses
  if (front > ride.path[ride.end].late + 1360) quill.born = Math.min(quill.born, t);         // the water comes first and gets a moment to settle
  quill.full = ease(0, 2.6, t - quill.born);                // the first ink comes slowly, so the thread begins as a fine tip
  const at = STRANDS.map(([r, a, b, c]) => [bub.x + r * bub.full * Math.sin(a * t + c), bub.y + r * bub.full * Math.sin(b * t + 2 * c)]);
  const was = bub.born === t || !quill.at ? at : quill.at, far = Math.hypot(at[0][0] - was[0][0], at[0][1] - was[0][1]);
  const fast = Math.min(1, bub.speed / 1400), n = quill.nums = {fresh: 0};                   // a quick stroke is a thinner one
  at.forEach((q, i) => { n['pen' + (i + 1)] = [...was[i], ...q]; });
  quill.at = at;
  quill.wait += dt;
  if (quill.wait > .03 || far > 4) { n.fresh = Math.min(48, Math.max(1, Math.ceil(far / 4))); quill.wait = 0; }
  n.quill = [quill.full * Math.min(bub.on, room(bub.x, bub.y)) * (1 - .25 * fast), (1 - .35 * fast) * (1 + .22 * Math.sin(1.7 * t) * Math.sin(.6 * t + 2))];
}
function spin(all) {
  pass(P.spin, yarn[1], {placeT: yarn[0].t[0], kindT: yarn[0].t[1], viewA: look.t[0], tracesT: traces[0].t[0]}, {...all, ...quill.nums, res: [W, H]});
  yarn.reverse();
}
function lay() {
  pass(P.thread, dye, {placeT: yarn[0].t[0], kindT: yarn[0].t[1]}, {res: [W, H], thick: phone ? 2.3 : Math.min(4.6, Math.max(3, W / 380)), wide: phone ? 5 : 9}, [2 * LONG, 4]);
}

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
