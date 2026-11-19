// Supply drop v2: a rendered orange chest over the darkened app. Each video frame holds three stacked layers:
// the chest (premultiplied colour), its alpha, and the light from inside. WebGL draws them every frame, tints the
// light with the drop's glow and blooms it. Hold to build pressure; at the end of the strain the latches snap.
// Returns false when it cannot run (no WebGL, video failed), so the caller falls back to the CSS toolbox.

const SRC = '/media/drop/chest.mp4';
const FPS = 24, F_LAND = 13, F_IDLE = 21, F_T0 = 22, F_T1 = 45, F_BREAK = 46, F_OPEN = 56, F_END = 76;
const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* unsupported */ } };

const VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2((p.x+1.)*.5,(1.-p.y)*.5);gl_Position=vec4(p,0.,1.);}';
const FS = `precision mediump float;varying vec2 uv;uniform sampler2D v;uniform vec3 tint;uniform float gain;uniform float bloom;
void main(){float y=uv.y/3.;vec3 c=texture2D(v,vec2(uv.x,y)).rgb;float a=texture2D(v,vec2(uv.x,y+1./3.)).r;float l=texture2D(v,vec2(uv.x,y+2./3.)).r;
a=clamp((a-.02)/.96,0.,1.);l=max(l-.03,0.)/.97;c=min(c,vec3(a));vec3 lt=tint*l*gain;
if(bloom>.5){gl_FragColor=vec4(lt,clamp(l*gain,0.,1.));}else{gl_FragColor=vec4(c+lt*(1.-a*.35),max(a,clamp(l*gain*.8,0.,1.)));}}`;

function gl(canvas) {
  const g = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!g) return null;
  const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x; };
  const pr = g.createProgram(); g.attachShader(pr, sh(g.VERTEX_SHADER, VS)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(pr);
  if (!g.getProgramParameter(pr, g.LINK_STATUS)) return null;
  g.useProgram(pr);
  const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(pr, 'p'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  const tex = g.createTexture(); g.bindTexture(g.TEXTURE_2D, tex);
  for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
  const u = (n) => g.getUniformLocation(pr, n);
  return { g, uTint: u('tint'), uGain: u('gain'), uBloom: u('bloom') };
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

let live = null;
export function preloadChest() { if (!document.querySelector(`link[href="${SRC}"]`)) { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'video'; l.href = SRC; document.head.appendChild(l); } }

export function playChest({ tier, color, card, onAction = () => {}, onClose = () => {}, onFail = () => {} }) {
  if (live) live.remove();
  const rare = tier === 'clip';
  const el = document.createElement('div');
  el.id = 'toolbox'; el.className = 'tb chest';
  el.style.setProperty('--tc', color);
  el.innerHTML = `
    <div class="ch-flash" aria-hidden="true"></div>
    <div class="tb-rays" aria-hidden="true"></div>
    <div class="ch-stage" role="button" tabindex="0" aria-label="Hold to open the supply drop">
      <canvas class="ch-bloom" width="640" height="640" aria-hidden="true"></canvas>
      <canvas class="ch-main" width="640" height="640" aria-hidden="true"></canvas>
    </div>
    <div class="tb-sparks" aria-hidden="true"></div>
    <div class="ch-hint"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="ch-meter" cx="22" cy="22" r="19"/></svg><span>Hold to open</span></div>
    <div class="tb-card" role="dialog" aria-label="Supply drop">${card}<div class="tbc-b"></div></div>`;
  const main = gl(el.querySelector('.ch-main')), glow = gl(el.querySelector('.ch-bloom'));
  if (!main || !glow) return false;
  document.body.appendChild(el); live = el;

  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = SRC;
  v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  const tint = rgb(color), meter = el.querySelector('.ch-meter');
  let phase = 'load', gain = 0, holding = false, raf = 0, lastBuzz = 0, broke = false, revealed = false, dead = false, shown = 0;
  const frame = () => Math.floor(v.currentTime * FPS + 0.001) + 1;
  const T = (n) => (n - 1 + 0.5) / FPS;

  const fail = () => { if (dead) return; dead = true; cancelAnimationFrame(raf); el.remove(); if (live === el) live = null; onFail(); };
  const close = () => {
    dead = true; cancelAnimationFrame(raf); el.classList.add('out'); v.pause();
    setTimeout(() => { el.remove(); if (live === el) live = null; v.removeAttribute('src'); v.load(); onClose(); }, 380);
  };
  const timeout = setTimeout(() => { if (phase === 'load') fail(); }, 6000);
  v.addEventListener('error', fail);

  function draw() {
    if (dead) return;
    const n = frame(), now = performance.now();
    // the light: none while sealed, rising with pressure and flickering, a spike when it breaks
    let target = 0;
    if (phase === 'idle' || phase === 'strain') {
      const p = Math.max(0, Math.min(1, (n - F_T0) / (F_T1 - F_T0)));
      target = phase === 'idle' && !holding ? 0.18 + 0.08 * Math.sin(now / 260) : 0.25 + (rare ? 1.5 : 1.2) * p * p + 0.25 * p * Math.random();
      meter.style.strokeDashoffset = String(119.4 * (1 - p));
      if (holding && now - lastBuzz > 210 - 150 * p) { buzz(8 + Math.round(18 * p)); lastBuzz = now; }
      el.classList.toggle('hot', p > 0.6);
    } else if (phase === 'burst') target = n < F_OPEN ? (rare ? 3.2 : 2.4) : (rare ? 1.6 : 1.25);
    gain += (target - gain) * (phase === 'burst' ? 0.35 : 0.2);
    for (const [ctx, bl] of [[main, 0], [glow, 1]]) {
      const g = ctx.g;
      try { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, v); } catch { return fail(); }
      g.viewport(0, 0, 640, 640); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
      g.uniform3fv(ctx.uTint, tint); g.uniform1f(ctx.uGain, gain); g.uniform1f(ctx.uBloom, bl);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    // timeline
    if (phase === 'arrive') {
      if (n >= F_LAND && !el.classList.contains('landed')) { el.classList.add('landed'); buzz(40); }
      if (n >= F_IDLE) { v.pause(); v.currentTime = T(F_IDLE); phase = 'idle'; el.classList.add('ready'); }
    } else if (phase === 'idle' || phase === 'strain') {
      if (n >= F_BREAK) breakOpen();
    } else if (phase === 'burst') {
      if ((n >= F_END - 1 || v.ended) && !revealed) setTimeout(reveal, rare ? 450 : 250), revealed = true;
    }
    raf = requestAnimationFrame(draw);
  }

  function breakOpen() {
    if (broke) return; broke = true; phase = 'burst'; holding = false;
    el.classList.remove('ready', 'hot', 'holding'); el.classList.add('burst');
    buzz(rare ? [60, 30, 90, 30, 140] : [50, 30, 90]);
    v.playbackRate = 1; v.play().catch(() => {});
    burst(el.querySelector('.tb-sparks'), rare ? 60 : 32, color);
    setTimeout(() => burst(el.querySelector('.tb-sparks'), rare ? 30 : 14, color), 180);
  }
  function reveal() {
    if (dead) return; el.classList.add('reveal'); shown = Date.now();
    const b = el.querySelector('.tbc-b');
    b.innerHTML = (el.querySelector('[data-tb-play]') ? '<button class="primary" data-tb="play">Play it</button>' : '') + '<button class="tbc-x" data-tb="close">Close</button>';
  }
  const down = (e) => {
    if (phase !== 'idle' && phase !== 'strain') return;
    e.preventDefault(); holding = true; phase = 'strain'; el.classList.add('holding');
    v.playbackRate = rare ? 0.42 : 0.5; v.play().catch(() => {});
  };
  const up = () => {
    if (!holding) return; holding = false; el.classList.remove('holding');
    if (phase === 'strain' && frame() < F_BREAK) { v.pause(); phase = 'idle'; }
  };
  const stage = el.querySelector('.ch-stage');
  stage.addEventListener('pointerdown', down); el.querySelector('.ch-hint').addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  stage.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) down(e); });
  stage.addEventListener('keyup', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tb]');
    if (t && t.dataset.tb === 'close') close();
    if (t && t.dataset.tb === 'play') { close(); onAction('play'); }
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && shown) close(); });

  v.addEventListener('canplaythrough', () => {
    if (phase !== 'load') return; clearTimeout(timeout); phase = 'arrive';
    requestAnimationFrame(() => el.classList.add('on'));
    v.play().then(() => { raf = requestAnimationFrame(draw); }).catch(fail);
  }, { once: true });
  v.load();
  return true;
}

function burst(host, n, color) {
  if (!host) return;
  const r = host.getBoundingClientRect(), x = r.width / 2, y = r.height * 0.5;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'), a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7, d = 160 + Math.random() * 320;
    s.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;--s:${0.5 + Math.random() * 1.3};--h:${Math.random() < 0.75 ? color : '#fff6e0'};animation-delay:${Math.random() * 140}ms`;
    host.appendChild(s); setTimeout(() => s.remove(), 1600);
  }
}
