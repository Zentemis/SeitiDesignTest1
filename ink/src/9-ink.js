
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
