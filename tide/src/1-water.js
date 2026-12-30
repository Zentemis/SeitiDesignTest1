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
