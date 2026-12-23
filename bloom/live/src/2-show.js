
// RIPPLES (once): a tile of small waves, kept as slopes. It repeats without a seam.
const RIPPLES = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
float chance(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
  vec2 s = vec2(0.); float n = 0.;
  for (int i = 0; i < 44; i++) {
    float f = float(i), size = mix(3., 26., pow(f / 43., 1.3)), t = .93 + 2.4 * (chance(f + .5) - .5);
    vec2 k = floor(size * vec2(cos(t), sin(t)) + .5);
    float a = pow(length(k), -.35);
    s += a * k / length(k) * cos(6.2832 * (dot(k, uv) + chance(f + 9.)));
    n += a * a / 2.;
  }
  o = vec4(s / sqrt(n), 0., 1.);
}`;

// SHOW: colour, light and the bubble. The current's colours lie in the water; the light plays on the surface above
// them: ripples, the bubble's own waves, and glitter where a slope mirrors the sun. Near the words the water itself
// turns lighter and calmer, so dark text stays readable without a box or a veil on top.
const SHOW = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec2 res; uniform float dots, seen, time, wob; uniform sampler2D waterT, waveT, rippleT; uniform vec3 bub, lean; uniform vec4 veil;
in vec2 uv; out vec4 o;
const vec2 SUN = vec2(-.6, -.8);
const vec3 GRAIN = vec3(.045, .085, .10);                   // how much the fine, middle and wide streaks count
const vec3 C0 = vec3(10., 104., 146.) / 255., C1 = vec3(26., 152., 190.) / 255., C2 = vec3(84., 200., 208.) / 255.,
           C3 = vec3(150., 227., 219.) / 255., C4 = vec3(224., 247., 234.) / 255.;

vec3 ramp(float v) {
  vec3 c = mix(C0, C1, smoothstep(0., .26, v));
  c = mix(c, C2, smoothstep(.18, .50, v));
  c = mix(c, C3, smoothstep(.42, .76, v));
  return mix(c, C4, smoothstep(.70, 1.05, v));
}
float words(vec2 p) {                                      // how close to the words; the edge below the menu is uneven, not a line
  float top = p.y / veil.w + .18 * sin(p.x * .0045 - .9) + .07 * sin(p.x * .0127 + 2.);
  return smoothstep(veil.x, veil.y, p.y) * veil.z + (1. - smoothstep(.25, 1.5, top)) * .75;
}
vec3 water(vec2 p) {
  vec4 w = texture(waterT, vec2(p.x / res.x, 1. - p.y / res.y));
  float v = w.x + dot(w.yzw, GRAIN);
  return ramp(mix(v, .62 + .45 * (v - .4), words(p)));
}
vec4 ripple(vec2 p) {                                      // two small wave trains that cross, on a longer swell
  const float c = .825, s = .565;
  vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c), l = .6 * texture(rippleT, p / 1400. - time * vec2(.021, .029)).xy;
  vec2 a = texture(rippleT, p / 380. - time * vec2(.041, .055)).xy, b = texture(rippleT, q / 250. - time * vec2(.043, .058)).xy;
  return vec4(.55 * a + .45 * vec2(b.x * c + b.y * s, b.y * c - b.x * s) + l, .7 * a + l);   // zw: without the finest, for the glitter
}
void main() {
  vec2 p = vec2(uv.x, 1. - uv.y) * res, e = p - bub.xy, n = e / bub.z, side = vec2(-lean.y, lean.x);
  vec2 d = (lean.xy * dot(e, lean.xy) / (1. + lean.z) + side * dot(e, side) * (1. + .8 * lean.z)) / bub.z;
  float turn = atan(d.y, d.x + 1e-5);
  d *= 1. + wob * (sin(3. * turn + 2.3 * time) + .7 * sin(2. * turn - 3.1 * time));         // its skin is never quite still
  float r = length(d), w = words(p), open = 1. - .7 * w;
  vec2 t = 1. / vec2(textureSize(waveT, 0));
  vec2 g = vec2(texture(waveT, uv + vec2(t.x, 0.)).x - texture(waveT, uv - vec2(t.x, 0.)).x,
                texture(waveT, uv - vec2(0., t.y)).x - texture(waveT, uv + vec2(0., t.y)).x) / 6.;
  g *= 8. / (1. + 2.6 * length(g));                                                         // the bubble's waves, never too steep
  float gust = .5 + .75 * smoothstep(-1.1, 1.1, texture(rippleT, p / 4600. + time * vec2(.003, .002)).y);     // calm and livelier patches
  vec4 rip = ripple(p) * gust * (1. - .5 * smoothstep(.2, 1.2, length(g)));                 // bigger waves smooth the small ones out
  vec2 S = (rip.xy + g - 1.7 * n / max(length(n), .02) * exp(-9. * max(r - 1., 0.)) * seen) * open;   // it climbs up the bubble
  float lit = clamp(-dot(S, SUN), -2., 2.2), sheen = min(max(lit - .5, 0.), 1.4);
  vec2 want = (p - vec2(.10, -.06) * res) / (.42 * max(res.x, res.y));                      // the slope that mirrors the sun here

  vec2 from = p - 3. * S - 7. * g * open, off = from - bub.xy;                              // waves from the bubble or a click bend the picture
  if (r > .96 && seen > .003) from = bub.xy + off * max(1., 1.03 * bub.z / max(length(off), .5 * bub.z));   // never from inside the bubble
  vec3 c = water(from) + (.045 * lit + .035 * sheen * sheen - .06 * clamp(dot(g, SUN), -2., 2.) * open) * vec3(.85, 1., 1.05);
  c = mix(c, vec3(1., .975, .90), .12 * exp(-1.6 * dot(want, want)));
  vec2 G = (rip.zw + .5 * g) * open - want;                                                 // the sun on the ripples: a soft gleam, sparks read as debris
  c = mix(c, vec3(1., .99, .94), .20 * exp(-2.2 * dot(G, G)) * exp(-1.1 * dot(want, want)) * (1. - smoothstep(.1, .5, w)));
  c *= 1. - vec3(.42, .25, .18) * exp(-14. * max(length(n - vec2(.04, .055)) - 1., 0.)) * seen;               // where it sits in the water

  if (r < 1. && seen > .003) {
    float z = sqrt(1. - r * r), sun = dot(d, SUN), split = .04 * r * r, far = .965 / max(r, .01);
    vec2 D = d * bub.z;                                                                     // the view through it comes from WATER
    vec3 b = vec3(water(bub.xy + D * min(1. - split, far)).r, water(bub.xy + D * min(1., far)).g, water(bub.xy + D * min(1. + split, far)).b) + .03;
    b = mix(b, mix(vec3(.62, .90, .95), vec3(1., 1., .97), smoothstep(-.6, .9, sun)), .03 + .72 * pow(r, 6.) * (.35 + .65 * abs(sun)));   // sky in its rim
    b += .06 * cos(6.2832 * (vec3(0., .33, .67) + 1.6 * z + .35 * d.y + .04 * time)) * r * r * r * (1. - pow(r, 14.));
    b -= vec3(.26, .13, .08) * smoothstep(.88, .96, r) * (1. - smoothstep(.97, 1., r)) * (1. - .65 * smoothstep(-.7, .3, sun));
    b += .42 * smoothstep(.60, .82, r) * (1. - smoothstep(.82, .94, r)) * pow(max(-sun, 0.), 3.);
    vec2 h = d + vec2(.40, .47), q = d - vec2(.47, .52);                                    // the sun, and its small reflection
    h = vec2(h.x * .78 - h.y * .62, h.x * .62 + h.y * .78) / vec2(.20, .095);
    b = mix(b, vec3(1.), .96 * (1. - smoothstep(.45, 1., length(h)))) + .5 * exp(-320. * dot(q, q));
    c = mix(c, b, (1. - smoothstep(1. - 1.8 / (bub.z * dots), 1., r)) * seen);
  }
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  o = vec4(c + grain / 170., 1.);                                                           // no banding
}`;
