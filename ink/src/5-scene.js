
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
