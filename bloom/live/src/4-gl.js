
// The current on this side (the bubble needs it too), and small helpers for the graphics chip.
const NX = window.FLOW.nx, NY = window.FLOW.ny, V = new Float32Array(NX * NY * 2), spot = [0, 0];
let gl, clock = 0, W = 1, H = 1, pace = 26, view = [0, 0, 1];
{
  const F = window.FLOW, b = atob(F.d), q = new Uint16Array(NX * NY), p = new Float32Array(NX * NY);
  for (let k = 0; k < q.length; k++) {
    q[k] = (b.charCodeAt(2 * k) | b.charCodeAt(2 * k + 1) << 8) + (k % NX ? q[k - 1] : k ? q[k - NX] : 0);
    p[k] = q[k] / 65535 * (F.hi - F.lo);
  }
  for (let j = 0, k = 0; j < NY; j++) for (let i = 0; i < NX; i++, k++) {
    const l = i > 0 ? 1 : 0, r = i < NX - 1 ? 1 : 0, u = j > 0 ? 1 : 0, d = j < NY - 1 ? 1 : 0;
    V[2 * k] = (p[k + d * NX] - p[k - u * NX]) / (u + d);
    V[2 * k + 1] = (p[k - l] - p[k + r]) / (l + r);
  }
}
function current(x, y) {                                   // px per second at a place on the screen
  const a = Math.min(NX - 1.001, Math.max(0, (view[0] + x * view[2]) / 5300 * (NX - 1)));
  const b = Math.min(NY - 1.001, Math.max(0, (view[1] + y * view[2]) / 5800 * (NY - 1)));
  const i = a | 0, j = b | 0, u = a - i, v = b - j, k = 2 * (j * NX + i), m = k + 2 * NX;
  for (let c = 0; c < 2; c++)
    spot[c] = pace * ((V[k + c] * (1 - u) + V[k + 2 + c] * u) * (1 - v) + (V[m + c] * (1 - u) + V[m + 2 + c] * u) * v);
  return spot;
}

function program(frag) {
  const p = gl.createProgram(), u = {};
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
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
    u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
  }
  return {p, u};
}
function sheet(w, h, inner, format, type, data, wrap) {    // a texture; data may be numbers, a picture or nothing
  const t = gl.createTexture(), T = gl.TEXTURE_2D;
  gl.bindTexture(T, t);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(T, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(T, k, wrap || gl.CLAMP_TO_EDGE);
  if (data && data.tagName) gl.texImage2D(T, 0, inner, format, type, data);
  else gl.texImage2D(T, 0, inner, w, h, 0, format, type, data || null);
  return t;
}
function target(w, h, n, plain, wrap) {                    // something to draw into: n textures at once
  const f = gl.createFramebuffer(), t = [], to = [];
  for (let i = 0; i < n; i++) {
    t.push(plain ? sheet(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, wrap) : sheet(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, wrap));
    to.push(gl.COLOR_ATTACHMENT0 + i);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  t.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, to[i], gl.TEXTURE_2D, x, 0));
  gl.drawBuffers(to);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('no drawing into textures');
  return {f, t, w, h};
}
function drop(o) {
  if (!o) return;
  o.t.forEach(t => gl.deleteTexture(t));
  gl.deleteFramebuffer(o.f);
}
function pass(prog, out, maps, nums) {
  gl.useProgram(prog.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.f : null);
  gl.viewport(0, 0, out ? out.w : gl.canvas.width, out ? out.h : gl.canvas.height);
  let n = 0;
  for (const k in maps) {
    gl.activeTexture(gl.TEXTURE0 + n);
    gl.bindTexture(gl.TEXTURE_2D, maps[k]);
    if (prog.u[k]) gl.uniform1i(prog.u[k], n);
    n++;
  }
  for (const k in nums) {
    const v = nums[k], u = prog.u[k];
    if (u) typeof v === 'number' ? gl.uniform1f(u, v) : gl[`uniform${Math.min(4, v.length)}fv`](u, v);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
