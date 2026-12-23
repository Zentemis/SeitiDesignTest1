'use strict';
(() => {
// The water, in small steps on the graphics chip:
//   STREAKS  once: noise drawn out along the current, so there is something that can be seen to travel
//   PUSH     how far the bubble has dragged the water from its natural place (heals by itself), and the ripples it makes
//   DRIFT    where each drop was a moment ago, for three moments, so the current never ends and never jumps
//   WATER    the picture, looked up through both; it makes room for the bubble
//   SHOW     (next file) adds colour, light and the bubble
// Screen places are CSS px with y down; "sea" places are 0 to 1 across the satellite picture.
const VERT = `#version 300 es
in vec2 a; out vec2 uv;
void main() { uv = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }`;

const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec2 res; uniform vec3 view; uniform float pace; uniform sampler2D flowT;
const vec2 SEA = vec2(5300., 5800.), N = vec2(129., 141.);
in vec2 uv;
vec2 here() { return vec2(uv.x, 1. - uv.y) * res; }
vec2 at(vec2 p) { return vec2(p.x / res.x, 1. - p.y / res.y); }
vec2 sea(vec2 p) { return (view.xy + p * view.z) / SEA; }
vec2 run(vec2 s) { return texture(flowT, (s * (N - 1.) + .5) / N).xy; }
vec2 flow(vec2 p) { return run(sea(p)) * pace; }
`;

const STREAKS = HEAD + `
uniform sampler2D noiseT; out vec4 o;
vec2 way(vec2 s) { vec2 d = run(s); return d / max(length(d), 1e-4); }
void main() {
  vec3 sum = vec3(0.); float n = 0.;
  for (int side = -1; side < 2; side += 2) {
    vec2 s = uv, h = float(side) * 7. / SEA;
    for (int i = 0; i < 26; i++) {
      float w = .5 + .5 * cos(3.1416 * float(i) / 26.);
      vec2 q = s * SEA / 256.;
      sum += w * vec3(texture(noiseT, q / 9.).r, texture(noiseT, q / 30. + .37).g, texture(noiseT, q / 120. + .71).b);
      n += w;
      s += h * way(s + .5 * h * way(s));
    }
  }
  o = vec4((sum / n - .5) * vec3(4.2, 2.8, 1.5) + .5, 1.);
}`;

const PUSH = HEAD + `
uniform sampler2D pushT, waveT; uniform float dt, heal, foam, bow; uniform vec3 bub, tap; uniform vec2 vel; uniform vec4 eddy[16];
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
vec2 stir(vec2 p) {                                        // a soft body dragging water along, plus the curls behind it
  vec2 d = p - bub.xy;
  float s = 2.2 * bub.z * bub.z;
  vec2 u = .16 * exp(-.5 * dot(d, d) / s) * (vel - (vel.x * d.y - vel.y * d.x) / s * vec2(d.y, -d.x));
  for (int i = 0; i < 16; i++) {
    vec2 e = p - eddy[i].xy;
    float q = dot(e, e) + .01;
    u += eddy[i].z * (1. - exp(-q / eddy[i].w)) / q * vec2(-e.y, e.x);
  }
  return u;
}
void main() {
  vec2 p = here(), d = p - bub.xy, c = flow(p), u = stir(p - .5 * dt * (c + stir(p)));
  vec2 from = at(p - dt * (c + u)), a = 1.5 / vec2(textureSize(pushT, 0)), b = vec2(a.x, -a.y);
  vec3 was = texture(pushT, from).xyz;
  vec3 mean = (texture(pushT, from + a).xyz + texture(pushT, from - a).xyz + texture(pushT, from + b).xyz + texture(pushT, from - b).xyz) / 4.;
  was = mix(was, mean, min(1., 9. * dt));                  // a little thickness: no needles in the wake
  vec2 D = (was.xy + dt * (u + .35 * (c - flow(p - was.xy)))) * heal;
  float r = length(d) / bub.z;                             // a clearer lane behind the bubble, with milky shoulders
  float milk = was.z * (1. - .6 * dt) + dt * foam * (exp(-5. * (r - 1.2) * (r - 1.2)) - .4 * exp(-1.4 * r * r));
  o0 = vec4(D * min(1., 80. / max(length(D), 1e-3)), clamp(milk, -.10, .08), 1.);

  vec2 w = texture(waveT, uv).xy, t = 1. / vec2(textureSize(waveT, 0)), edge = min(p, res - p);
  float lap = texture(waveT, uv + vec2(t.x, 0.)).x + texture(waveT, uv - vec2(t.x, 0.)).x
            + texture(waveT, uv + vec2(0., t.y)).x + texture(waveT, uv - vec2(0., t.y)).x - 4. * w.x;
  w.y += dt * (1100. * lap - .8 * w.y + bow * dot(vel, d) / (bub.z * bub.z) * exp(-1.6 * r * r));
  w.y -= dt * tap.z * exp(-dot(p - tap.xy, p - tap.xy) / 160.);
  w.x += dt * (w.y - .35 * w.x);                           // height of the ripples in px, and how fast it changes
  o1 = vec4(clamp(w, vec2(-24., -600.), vec2(24., 600.)) * mix(.9, 1., smoothstep(0., 40., min(edge.x, edge.y))), 0., 1.);
}`;

const DRIFT = HEAD + `
uniform vec3 ago; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
vec2 back(vec2 p, float t) {
  vec2 s = p; float h = t / 8.;
  for (int i = 0; i < 8; i++) s -= h * flow(s - .5 * h * flow(s));
  return s - p;
}
void main() { vec2 p = here(); o0 = vec4(back(p, ago.x), back(p, ago.y)); o1 = vec4(back(p, ago.z), 0., 1.); }`;

const WATER = HEAD + `
uniform sampler2D pushT, driftA, driftB, seaT, streakT; uniform vec3 share, bub; uniform float seen; out vec4 o;
void main() {
  vec2 p = here(), e = p - bub.xy;
  float r2 = dot(e, e), R2 = bub.z * bub.z;
  vec2 q = bub.xy + e * sqrt(max(r2 - .86 * seen * R2, .02 * r2) / max(r2, 1e-3));     // the water makes room for the bubble
  vec3 push = texture(pushT, at(q)).xyz;
  q -= push.xy;
  float f = r2 < R2 ? r2 * r2 / (R2 * R2) : 0.;
  if (r2 < R2) {                                           // inside it: a small round picture of the water around it
    vec2 l = bub.xy + e * (.95 + f);
    vec3 m = texture(pushT, at(l)).xyz;
    q = mix(q, l - m.xy, seen);
    push.z = mix(push.z, m.z, seen);
  }
  vec2 t = at(q);
  vec4 a = texture(driftA, t);
  vec2 s0 = sea(q + a.xy), s1 = sea(q + a.zw), s2 = sea(q + texture(driftB, t).xy);
  float tone = dot(share, vec3(texture(seaT, s0).r, texture(seaT, s1).r, texture(seaT, s2).r)) / 1.5;
  vec3 k = share.x * (texture(streakT, s0).rgb - .5) + share.y * (texture(streakT, s1).rgb - .5) + share.z * (texture(streakT, s2).rgb - .5);
  o = vec4(tone + push.z, k * (1. - .8 * f * seen) / 1.0607);   // three shares: their sum is 1.5, their squares sum to 1.125
}`;
