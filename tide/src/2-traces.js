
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
