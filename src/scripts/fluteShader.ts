/**
 * Hero shader: WebGL2 port of the Shader Lines effect (mosaic-quantized
 * concentric light rings with per-column random phase stagger and chromatic
 * channel offsets).
 *
 * Keeps raw WebGL2 (~3 KB, zero React / Three.js CDN overhead) and adapts output
 * for both themes: denim-blue ink on a transparent canvas in light mode, and
 * luminous cyan/violet-tinted rings in dark mode, faded on the left so the
 * hero display typography retains full contrast.
 */

const VERT = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uStrength;
uniform float uLight;
uniform vec2 uOrigin;
uniform vec3 uInkA;
uniform vec3 uInkB;
out vec4 outColor;

float hash11(float x) {
  return fract(sin(x * 12.9898) * 43758.5453123);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = (frag * 2.0 - uRes) / min(uRes.x, uRes.y);

  // Mosaic quantization from shader-lines.tsx (256/4 = 64 cols, 256/2 = 128 rows)
  // giving crisp vertical fluted strips and fine horizontal shimmer.
  vec2 grid = vec2(64.0, 128.0);
  vec2 mUv = floor(uv * grid) / grid;

  float t = uTime * 0.08 + hash11(mUv.x) * 0.4;
  float lineWidth = 0.0011;
  float dist = length(mUv - uOrigin);

  vec3 c = vec3(0.0);
  for (int j = 0; j < 3; j++) {
    for (int i = 1; i < 5; i++) {
      float fi = float(i);
      float fj = float(j);
      float wave = fract(t - 0.01 * fj + fi * 0.012) * 1.45;
      c[j] += lineWidth * (fi * fi) / max(abs(wave - dist), 0.0012);
    }
  }

  // Flip channel order like shader-lines (color[2], color[1], color[0])
  vec3 lines = vec3(c.b, c.g, c.r);

  vec2 p = frag / uRes;
  float mask = smoothstep(0.10, 0.72, p.x) * uStrength;
  float k = clamp(max(lines.r, max(lines.g, lines.b)), 0.0, 1.0);

  if (uLight > 0.5) {
    vec3 ink = mix(uInkB, uInkA, clamp(lines.b - lines.r + 0.5, 0.0, 1.0));
    float a = k * mask * 0.68;
    outColor = vec4(ink * a, a);
  } else {
    vec3 col = clamp(lines, 0.0, 1.0) * 0.75 * mask;
    outColor = vec4(col, k * mask);
  }
}`;

type Vec3 = [number, number, number];

/** Resolve a CSS token to 0..1 RGB by letting the browser compute it. */
function resolveToken(probe: HTMLElement, token: string): Vec3 {
  probe.style.color = `var(${token})`;
  const m = getComputedStyle(probe).color.match(/[\d.]+/g);
  if (!m || m.length < 3) return [0.5, 0.5, 0.5];
  return [Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255];
}

const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const luminance = (c: Vec3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn('[flute-shader] shader failed:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Starts the effect. Returns a teardown function, or null if WebGL2 is not
 * available (the caller keeps its CSS fallback).
 */
export function initFluteShader(canvas: HTMLCanvasElement, host: HTMLElement): (() => void) | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;

  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('[flute-shader] link failed:', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());

  const u = {
    res: gl.getUniformLocation(program, 'uRes'),
    time: gl.getUniformLocation(program, 'uTime'),
    strength: gl.getUniformLocation(program, 'uStrength'),
    light: gl.getUniformLocation(program, 'uLight'),
    origin: gl.getUniformLocation(program, 'uOrigin'),
    inkA: gl.getUniformLocation(program, 'uInkA'),
    inkB: gl.getUniformLocation(program, 'uInkB'),
  };

  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const narrowQuery = window.matchMedia('(max-width: 767px)');

  const probe = document.createElement('span');
  probe.style.display = 'none';
  document.body.appendChild(probe);

  const applyTokens = () => {
    const bg = resolveToken(probe, '--background');
    const accent = resolveToken(probe, '--accent');
    const isLight = luminance(bg) > 0.5;
    gl.uniform1f(u.light, isLight ? 1 : 0);
    gl.uniform3fv(u.inkA, accent);
    gl.uniform3fv(u.inkB, mix3(accent, bg, 0.5));
  };

  const applyLayout = () => {
    const rect = host.getBoundingClientRect();
    const scale = narrowQuery.matches ? 0.5 : 1;
    const w = Math.max(2, Math.round(rect.width * scale));
    const h = Math.max(2, Math.round(rect.height * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(u.res, w, h);

    const minDim = Math.max(1, Math.min(w, h));
    const extX = w / minDim;
    const extY = h / minDim;
    gl.uniform2f(u.origin, 0.22 * extX, 0.04 * extY);
    gl.uniform1f(u.strength, narrowQuery.matches ? 0.5 : 0.85);
  };

  const draw = (time: number) => {
    gl.uniform1f(u.time, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const STILL_TIME = 6.5;
  const startTime = performance.now();
  let rafId = 0;
  let running = false;
  let visible = false;
  let disposed = false;

  const tick = (now: number) => {
    if (!running) return;
    draw(STILL_TIME + (now - startTime) / 1000);
    rafId = requestAnimationFrame(tick);
  };

  const sync = () => {
    const shouldRun = visible && !reducedQuery.matches && !document.hidden;
    if (shouldRun && !running) {
      running = true;
      rafId = requestAnimationFrame(tick);
    } else if (!shouldRun && running) {
      running = false;
      cancelAnimationFrame(rafId);
    }
    if (!running) draw(STILL_TIME);
    host.dataset.motion = running ? 'running' : reducedQuery.matches ? 'static' : 'paused';
  };

  applyTokens();
  applyLayout();

  const io = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      sync();
    },
    { threshold: 0 }
  );
  io.observe(host);

  const ro = new ResizeObserver(() => {
    applyLayout();
    if (!running) draw(STILL_TIME);
  });
  ro.observe(host);

  const onTheme = () => {
    applyTokens();
    if (!running) draw(STILL_TIME);
  };
  window.addEventListener('themechange', onTheme);
  document.addEventListener('visibilitychange', sync);
  reducedQuery.addEventListener('change', sync);

  const onLost = (e: Event) => {
    e.preventDefault();
    host.classList.remove('is-ready');
    teardown();
  };
  canvas.addEventListener('webglcontextlost', onLost);

  requestAnimationFrame(() => {
    if (disposed) return;
    draw(STILL_TIME);
    host.classList.add('is-ready');
  });

  function teardown() {
    disposed = true;
    running = false;
    cancelAnimationFrame(rafId);
    io.disconnect();
    ro.disconnect();
    window.removeEventListener('themechange', onTheme);
    document.removeEventListener('visibilitychange', sync);
    reducedQuery.removeEventListener('change', sync);
    canvas.removeEventListener('webglcontextlost', onLost);
    probe.remove();
  }

  return teardown;
}
