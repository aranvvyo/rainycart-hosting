'use client';

import { useEffect, useRef } from 'react';

const VERTEX_SHADER = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 u_res;
uniform float u_time;
uniform float u_theme;
uniform vec2 u_pointer;
uniform float u_scroll;

const float TAU = 6.28318530718;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p;
    a *= 0.5;
  }
  return v;
}

float gauss(float x, float width) {
  float q = x / width;
  return exp(-q * q);
}

float smoothCurve(float x, float base, float amp, float freq, float phase, float t, float warp) {
  return base
    + amp * sin(x * freq + phase + t)
    + amp * 0.42 * sin(x * freq * 1.9 - 2.0 * t + phase * 2.1)
    + amp * 0.16 * sin(x * freq * 3.3 + t + phase * 0.7)
    + warp;
}

vec4 ribbonLayer(vec2 p, float t, float base, float amp, float freq, float phase, float width, float dir, float seed) {
  float x = p.x + 0.06 * sin(t + phase);
  float flow = dir * t;
  float warp = (fbm(vec2(x * 1.25 + seed, p.y * 1.8 + sin(t + seed) * 0.35)) - 0.5) * 0.11;
  float c = smoothCurve(x, base, amp, freq, phase, flow, warp);
  float hw = width * (0.72 + 0.28 * sin(x * freq * 0.8 + flow + phase * 1.3));
  hw = max(hw, 0.02);
  float d = p.y - c;
  float ad = abs(d);

  float inside = smoothstep(hw, hw * 0.32, ad);
  float topEdge = gauss(d + hw * 0.82, hw * 0.085);
  float bottomEdge = gauss(d - hw * 0.86, hw * 0.07);
  float gloss = gauss(d + hw * 0.55, hw * 0.14);
  float glossWave = pow(max(0.0, sin(x * freq * 1.7 + flow * 2.0 + phase * 3.0 + vnoise(vec2(x * 2.0, seed)) * 2.5)), 3.0);
  float sheen = mix(0.35, 0.75, vnoise(vec2(x * 2.4 - flow, p.y * 5.0 + seed)));
  float halo = gauss(d, hw * 1.55);
  float outerShadow = gauss(d - hw * 0.95, hw * 0.7) * smoothstep(0.0, hw, d);

  vec3 forest = vec3(0.027, 0.239, 0.149);   // #073D26
  vec3 emerald = vec3(0.0, 0.910, 0.459);    // #00E875
  vec3 mint = vec3(0.62, 1.0, 0.80);

  float edgeMix = clamp(topEdge * 0.82 + bottomEdge * 0.42 + gloss * glossWave * 0.50, 0.0, 1.0);
  vec3 darkCol = mix(forest, emerald, edgeMix);
  darkCol = mix(darkCol, mint, clamp(gloss * glossWave * 0.46, 0.0, 1.0) * smoothstep(0.0, 0.3, topEdge + 0.15));
  float darkA = inside * (0.46 + 0.18 * sheen);
  darkA = max(darkA, edgeMix * 0.58);
  darkA = clamp(darkA + halo * 0.045, 0.0, 0.88);

  vec3 lightBody = vec3(0.56, 0.89, 0.72);
  vec3 lightShadow = vec3(0.17, 0.36, 0.25);
  float lightBodyA = inside * (0.16 + 0.08 * sheen);
  float lightRimA = max(topEdge, bottomEdge * 0.6) * 0.16;
  float lightA = clamp(lightBodyA + lightRimA, 0.0, 0.30);
  vec3 lightCol = mix(lightBody, vec3(0.36, 0.80, 0.60), clamp(edgeMix * 0.5, 0.0, 1.0));
  float shadowA = outerShadow * 0.08 * (0.7 + 0.3 * sheen);
  float lightTotalA = clamp(lightA + shadowA * (1.0 - lightA), 0.0, 0.34);
  vec3 lightTotalCol = mix(lightShadow, lightCol, lightA / max(0.0001, lightTotalA));

  return mix(vec4(darkCol, darkA), vec4(lightTotalCol, lightTotalA), u_theme);
}

vec4 glassSphere(vec2 p, float t, vec2 center, float radius, float seed) {
  vec2 drift = vec2(sin(t + seed) * 0.022, cos(t + seed * 1.6) * 0.016);
  vec2 q = p - center - drift;
  float r = length(q);
  float mask = smoothstep(radius, radius * 0.93, r);
  if (mask <= 0.001) return vec4(0.0);

  vec2 n2 = q / radius;
  float z = sqrt(max(0.0, 1.0 - dot(n2, n2)));
  vec3 n = normalize(vec3(n2, z + 0.05));
  vec3 ld = normalize(vec3(-0.45, 0.55, 0.70));
  float spec = pow(max(dot(n, ld), 0.0), 46.0);
  float fres = pow(1.0 - z, 2.4);
  float up = max(n2.y, 0.0);
  vec3 tint = mix(vec3(0.02, 0.20, 0.13), vec3(0.0, 0.91, 0.46), fres * 0.85 + up * 0.3);
  float alpha = mask * clamp(0.25 + 0.20 * fres + 0.05 * up, 0.0, 0.5);
  vec3 outCol = mix(tint, vec3(0.75, 1.0, 0.86), clamp(spec * 0.9, 0.0, 1.0));
  float outA = clamp(alpha + mask * spec * 0.12, 0.0, 0.55);
  return vec4(outCol, outA);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  float aspect = u_res.x / u_res.y;

  vec2 p = uv;
  p.x -= u_pointer.x * 0.025 * aspect;
  p.y -= u_pointer.y * 0.015;
  p.y -= u_scroll;

  vec3 baseDark = vec3(0.0196, 0.0431, 0.0314);    // #050B08
  vec3 baseLight = vec3(0.953, 0.965, 0.953);      // #F3F6F3
  float ambDark = smoothstep(1.15, 0.05, length(p * vec2(0.55, 0.8)));
  float ambLight = smoothstep(1.2, 0.0, length(p * vec2(0.6, 0.85)));
  vec3 col = mix(
    baseDark + vec3(0.0, 0.022, 0.016) * ambDark,
    mix(baseLight, vec3(0.89, 0.965, 0.925), ambLight * 0.6),
    u_theme
  );

  // One common period: 48 seconds. Every motion term uses this phase with integer multiples.
  float t = u_time * TAU / 48.0;

  vec4 l1 = ribbonLayer(p, t, -0.30, 0.20, 1.45, 0.30, 0.19, 1.0, 1.3);
  col = mix(col, l1.rgb, l1.a);
  vec4 l2 = ribbonLayer(p, t, -0.05, 0.23, 1.15, 2.10, 0.17, -1.0, 4.7);
  col = mix(col, l2.rgb, l2.a);
  vec4 l3 = ribbonLayer(p, t, -0.46, 0.15, 1.95, 4.20, 0.15, 1.0, 8.2);
  col = mix(col, l3.rgb, l3.a);
  vec4 l4 = ribbonLayer(p, t, 0.12, 0.13, 1.75, 5.40, 0.12, -1.0, 11.5);
  l4.a *= (1.0 - u_theme);
  col = mix(col, l4.rgb, l4.a);
  vec4 l5 = ribbonLayer(p, t, -0.68, 0.12, 2.25, 1.00, 0.14, 1.0, 15.1);
  l5.a *= (1.0 - u_theme);
  col = mix(col, l5.rgb, l5.a);

  // Dark readability scrim: keeps ribbon bodies dark enough for muted body text (WCAG AA).
  col = mix(mix(baseDark, col, 0.66), col, u_theme);

  if (u_theme < 0.5) {
    vec4 s1 = glassSphere(p, t, vec2(-aspect * 0.36, 0.26), 0.048, 0.8);
    col = mix(col, s1.rgb, s1.a);
    vec4 s2 = glassSphere(p, t, vec2(aspect * 0.34, 0.10), 0.032, 2.3);
    col = mix(col, s2.rgb, s2.a);
    vec4 s3 = glassSphere(p, t, vec2(aspect * 0.26, -0.24), 0.052, 4.1);
    col = mix(col, s3.rgb, s3.a);
    vec4 s4 = glassSphere(p, t, vec2(-aspect * 0.42, -0.18), 0.026, 5.7);
    col = mix(col, s4.rgb, s4.a);
    vec4 s5 = glassSphere(p, t, vec2(-aspect * 0.08, 0.34), 0.024, 7.2);
    col = mix(col, s5.rgb, s5.a);
  }

  float vignette = mix(1.0, 0.86, smoothstep(0.25, 0.95, length(uv * vec2(0.55, 0.8))));
  col *= mix(vignette, mix(1.0, 0.985, 1.0 - u_theme), u_theme);

  gl_FragColor = vec4(col, 1.0);
}
`;

type PointerTarget = { x: number; y: number };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isPhoneOrCoarsePointer(): boolean {
  return window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export default function LiquidBackgroundCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'low-power',
      }) as WebGLRenderingContext | null;
    } catch {
      gl = null;
    }
    if (!gl) return;

    const context = gl;
    const vertexShader = compileShader(context, context.VERTEX_SHADER, VERTEX_SHADER);
    const fragmentShader = compileShader(context, context.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vertexShader || !fragmentShader) {
      if (vertexShader) context.deleteShader(vertexShader);
      if (fragmentShader) context.deleteShader(fragmentShader);
      context.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }

    const program = context.createProgram();
    if (!program) {
      context.deleteShader(vertexShader);
      context.deleteShader(fragmentShader);
      context.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }
    context.attachShader(program, vertexShader);
    context.attachShader(program, fragmentShader);
    context.linkProgram(program);
    context.deleteShader(vertexShader);
    context.deleteShader(fragmentShader);
    if (!context.getProgramParameter(program, context.LINK_STATUS)) {
      context.deleteProgram(program);
      context.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }

    const buffer = context.createBuffer();
    if (!buffer) {
      context.deleteProgram(program);
      context.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }
    context.bindBuffer(context.ARRAY_BUFFER, buffer);
    context.bufferData(context.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), context.STATIC_DRAW);
    const posLoc = context.getAttribLocation(program, 'a_pos');
    context.enableVertexAttribArray(posLoc);
    context.vertexAttribPointer(posLoc, 2, context.FLOAT, false, 0, 0);
    context.useProgram(program);
    context.disable(context.DEPTH_TEST);
    context.disable(context.BLEND);

    const uRes = context.getUniformLocation(program, 'u_res');
    const uTime = context.getUniformLocation(program, 'u_time');
    const uTheme = context.getUniformLocation(program, 'u_theme');
    const uPointer = context.getUniformLocation(program, 'u_pointer');
    const uScroll = context.getUniformLocation(program, 'u_scroll');

    let disposed = false;
    let running = false;
    let raf = 0;
    let lastDraw = 0;
    let previousTimestamp = 0;
    let elapsed = 0;
    let themeTarget = document.documentElement.dataset.theme === 'light' || !document.documentElement.classList.contains('dark') ? 1 : 0;
    let themeMix = themeTarget;
    const pointerTarget: PointerTarget = { x: 0, y: 0 };
    const pointer: PointerTarget = { x: 0, y: 0 };
    let scrollTarget = window.scrollY * 0.2 / Math.max(1, window.innerHeight);
    let scrollValue = scrollTarget;
    let tabVisible = document.visibilityState !== 'hidden';
    let onScreen = true;
    let ready = false;

    const getPixelRatio = () => {
      const raw = window.devicePixelRatio || 1;
      return isPhoneOrCoarsePointer() ? 1 : Math.min(raw, 1.5);
    };

    const resize = () => {
      const dpr = getPixelRatio();
      const width = Math.max(1, Math.round(window.innerWidth * dpr));
      const height = Math.max(1, Math.round(window.innerHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        context.viewport(0, 0, width, height);
      }
    };

    const draw = (dt: number) => {
      const ease = (rate: number) => 1 - Math.exp(-dt * rate);
      pointer.x += (pointerTarget.x - pointer.x) * ease(4.0);
      pointer.y += (pointerTarget.y - pointer.y) * ease(4.0);
      scrollValue += (scrollTarget - scrollValue) * ease(6.0);
      themeMix += (themeTarget - themeMix) * ease(7.0);
      context.uniform2f(uRes, canvas.width, canvas.height);
      context.uniform1f(uTime, elapsed);
      context.uniform1f(uTheme, themeMix);
      context.uniform2f(uPointer, pointer.x, pointer.y);
      context.uniform1f(uScroll, scrollValue);
      context.drawArrays(context.TRIANGLES, 0, 3);
      if (!ready) {
        ready = true;
        canvas.dataset.ready = 'true';
      }
    };

    const loop = (timestamp: number) => {
      if (!running || disposed) return;
      raf = window.requestAnimationFrame(loop);
      const targetFps = isPhoneOrCoarsePointer() ? 30 : 60;
      const interval = 1000 / targetFps;
      if (lastDraw && timestamp - lastDraw < interval - 0.5) return;
      const dt = previousTimestamp ? clamp((timestamp - previousTimestamp) / 1000, 0.001, 0.1) : 1 / targetFps;
      previousTimestamp = timestamp;
      lastDraw = timestamp;
      elapsed += dt;
      draw(dt);
    };

    const start = () => {
      if (running || disposed || !tabVisible || !onScreen) return;
      running = true;
      lastDraw = 0;
      previousTimestamp = 0;
      resize();
      raf = window.requestAnimationFrame(loop);
    };

    const stop = () => {
      running = false;
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    };

    const syncRunning = () => {
      if (tabVisible && onScreen) start();
      else stop();
    };

    const onVisibilityChange = () => {
      tabVisible = document.visibilityState !== 'hidden';
      syncRunning();
    };

    const onResize = () => {
      resize();
      if (!running) draw(0.016);
    };

    const onPointerMove = (event: PointerEvent) => {
      const touch = event.pointerType === 'touch';
      const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = -((event.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
      const limit = touch ? 0.8 : 1;
      pointerTarget.x = clamp(nx * limit, -limit, limit);
      pointerTarget.y = clamp(ny * limit, -limit, limit);
    };

    const onPointerEnd = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      pointerTarget.x = 0;
      pointerTarget.y = 0;
    };

    const onMouseLeave = () => {
      pointerTarget.x = 0;
      pointerTarget.y = 0;
    };

    const onScroll = () => {
      scrollTarget = window.scrollY * 0.2 / Math.max(1, window.innerHeight);
    };

    const onContextLost = (event: Event) => {
      event.preventDefault();
      stop();
      canvas.removeAttribute('data-ready');
      canvas.style.opacity = '0';
    };

    const themeObserver = new MutationObserver(() => {
      themeTarget = document.documentElement.dataset.theme === 'light' || !document.documentElement.classList.contains('dark') ? 1 : 0;
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        onScreen = entries.some((entry) => entry.isIntersecting);
        syncRunning();
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(canvas);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerEnd, { passive: true });
    window.addEventListener('pointercancel', onPointerEnd, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    canvas.addEventListener('webglcontextlost', onContextLost);

    resize();
    draw(0.016);
    syncRunning();

    return () => {
      disposed = true;
      stop();
      themeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      document.removeEventListener('mouseleave', onMouseLeave);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      context.deleteBuffer(buffer);
      context.deleteProgram(program);
      const lose = context.getExtension('WEBGL_lose_context');
      lose?.loseContext();
    };
  }, []);

  return <canvas ref={canvasRef} className="liquid-bg-canvas" aria-hidden="true" />;
}
