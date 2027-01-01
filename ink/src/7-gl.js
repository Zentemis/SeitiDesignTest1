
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
