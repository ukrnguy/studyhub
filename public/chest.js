// Supply drop: a rendered orange chest over the darkened app. Each video frame stacks three layers: the chest
// (premultiplied colour), its alpha, and the light from inside. WebGL composites them, and a second pass marches the
// inside light toward the box's mouth to draw light shafts (screen-space volumetric scattering), tinted live.
// A 2D canvas adds sparks with motion streaks, embers and landing dust; the stage shakes on a decaying "trauma" value.
// Two outcomes: a clip gets slow motion, blazing shafts and a whiteout into the clip; everything else a short pop.
// Returns false when it cannot run (no WebGL, video failed), so the caller falls back to the CSS toolbox.

const SRC = '/media/drop/chest.mp4';
const GIFT = '/media/drop/gift.mp4';   // holiday mood: the same animation, the chest wrapped as a present (tools/toolbox/build_gift.py)
const srcOf = () => (document.documentElement.dataset.holiday ? GIFT : SRC);
const FPS = 24, F_LAND = 13, F_IDLE = 21, F_T0 = 22, F_T1 = 45, F_BREAK = 46, F_OPEN = 56, F_END = 76;
const MOUTH = [0.48, 0.5];  // where the light comes from, in frame coordinates (x right, y down)
const SEAM_Y = 0.405, FLOOR_Y = 0.79;
const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* unsupported */ } };

const VS = 'attribute vec2 p;varying vec2 uv;void main(){uv=vec2((p.x+1.)*.5,(1.-p.y)*.5);gl_Position=vec4(p,0.,1.);}';
const HEAD = `precision mediump float;varying vec2 uv;uniform sampler2D v;uniform vec3 tint;uniform float gain;uniform float shaft;uniform vec2 mouth;
float A(vec2 q){return clamp((texture2D(v,vec2(q.x,q.y/3.+1./3.)).r-.02)/.96,0.,1.);}
float L(vec2 q){return max(texture2D(v,vec2(q.x,q.y/3.+2./3.)).r-.03,0.)/.97;}`;
const FS_MAIN = HEAD + `void main(){vec3 c=texture2D(v,vec2(uv.x,uv.y/3.)).rgb;float a=A(uv);float l=L(uv);c=min(c,vec3(a));
vec3 hot=mix(tint,vec3(1.),clamp(l*gain*.6-.2,0.,.8));vec3 lt=hot*l*gain;gl_FragColor=vec4(c+lt*(1.-a*.35),max(a,clamp(l*gain*.8,0.,1.)));}`;
// Light shafts: march from this pixel toward the mouth, summing the inside light with falloff (GPU Gems 3, ch. 13).
const FS_SHAFT = HEAD + `void main(){vec2 d=(uv-mouth)*(.92/40.);vec2 q=uv;float s=0.;float w=1.;
for(int i=0;i<40;i++){q-=d;s+=L(q)*w;w*=.955;}s*=.055;float l=L(uv);
float k=shaft*s+gain*l*.55;vec3 col=mix(tint,vec3(1.),clamp(k*.25,0.,.5));gl_FragColor=vec4(col*k,clamp(k,0.,1.));}`;

function gl(canvas, fs) {
  const g = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!g) return null;
  const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x; };
  const pr = g.createProgram(); g.attachShader(pr, sh(g.VERTEX_SHADER, VS)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, fs)); g.linkProgram(pr);
  if (!g.getProgramParameter(pr, g.LINK_STATUS)) return null;
  g.useProgram(pr);
  const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const loc = g.getAttribLocation(pr, 'p'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
  const tex = g.createTexture(); g.bindTexture(g.TEXTURE_2D, tex);
  for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
  const u = (n) => g.getUniformLocation(pr, n);
  return { g, uTint: u('tint'), uGain: u('gain'), uShaft: u('shaft'), uMouth: u('mouth') };
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const smooth = (t) => (Math.sin(t * 1.7) + Math.sin(t * 3.1 + 1.3) * 0.6 + Math.sin(t * 5.3 + 2.1) * 0.35) / 1.95;

let live = null;
export function preloadChest() { const SRC = srcOf(); if (!document.querySelector(`link[href="${SRC}"]`)) { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'video'; l.href = SRC; document.head.appendChild(l); } }

export function playChest({ tier, color, card, onAction = () => {}, onClose = () => {}, onFail = () => {} }) {
  if (live) live.remove();
  const rare = tier === 'clip';
  const el = document.createElement('div');
  el.id = 'toolbox'; el.className = `tb chest${rare ? ' rare' : ''}`;
  el.style.setProperty('--tc', color);
  el.innerHTML = `
    <div class="ch-spill" aria-hidden="true"></div>
    <div class="ch-stage" role="button" tabindex="0" aria-label="Press and hold to open the supply drop">
      <canvas class="ch-shaft" width="640" height="640" aria-hidden="true"></canvas>
      <canvas class="ch-main" width="640" height="640" aria-hidden="true"></canvas>
    </div>
    <canvas class="ch-fx" aria-hidden="true"></canvas>
    <div class="ch-flash" aria-hidden="true"></div>
    <p class="ch-hint">Hold</p>
    <div class="tb-card full" role="dialog" aria-label="Supply drop">${card}<div class="tbc-b"></div></div>`;
  const main = gl(el.querySelector('.ch-main'), FS_MAIN), shafts = gl(el.querySelector('.ch-shaft'), FS_SHAFT);
  if (!main || !shafts) return false;
  document.body.appendChild(el); live = el;

  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = srcOf();
  v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  const tint = rgb(color), stage = el.querySelector('.ch-stage'), flash = el.querySelector('.ch-flash'), spill = el.querySelector('.ch-spill');
  const fx = el.querySelector('.ch-fx'), cx = fx.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
  let phase = 'load', gain = 0, shaft = 0, holding = false, raf = 0, lastBuzz = 0, broke = false, done = false, dead = false, shown = 0;
  let burstLeft = 0, trauma = 0, flashV = 0, spillV = 0, timeScale = 1, last = performance.now(), breakAt = 0, sparkT = 0;
  const parts = [];
  const frame = () => Math.floor(v.currentTime * FPS + 0.001) + 1;
  const T = (n) => (n - 1 + 0.5) / FPS;
  const size = () => { fx.width = innerWidth * dpr; fx.height = innerHeight * dpr; };
  size(); addEventListener('resize', size);

  // frame coordinates (0..1 of the 640 frame) to screen pixels, through the stage's box
  const toScreen = (fxp, fyp) => { const r = stage.getBoundingClientRect(); return [r.left + fxp * r.width, r.top + fyp * r.height, r.width]; };

  function spark(x, y, speed, up, hot = 1) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * up, s = speed * (0.35 + Math.random() * 0.9);
    parts.push({ k: 's', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45 + Math.random() * 0.8, age: 0, w: (0.6 + Math.random() * 1.1) * hot, bounce: 0 });
  }
  function ember(x, y, spread) {
    parts.push({ k: 'e', x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread * 0.4, vx: (Math.random() - 0.5) * 60, vy: -40 - Math.random() * 90,
      life: 1.6 + Math.random() * 2.4, age: 0, w: 1 + Math.random() * 2.2, ph: Math.random() * 9 });
  }
  function dust(x, y, w) {
    for (let i = 0; i < 16; i++) { const dir = i % 2 ? 1 : -1; parts.push({ k: 'd', x: x + dir * w * (0.1 + Math.random() * 0.3), y, vx: dir * (60 + Math.random() * 160), vy: -10 - Math.random() * 30, life: 0.7 + Math.random() * 0.6, age: 0, w: w * (0.05 + Math.random() * 0.06) }); }
  }
  const tc = (k) => Math.round(255 * tint[k]);
  function step(dt) {
    const [, floorY] = toScreen(0.5, FLOOR_Y);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.age += dt;
      if (p.age >= p.life) { parts.splice(i, 1); continue; }
      const t = p.age / p.life;
      if (p.k === 's') {
        p.vy += 1500 * dt; p.vx *= 1 - 0.9 * dt; p.vy *= 1 - 0.4 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.y > floorY && p.vy > 0 && p.bounce < 2) { p.y = floorY; p.vy *= -0.32; p.vx *= 0.6; p.bounce += 1; }
        // incandescent metal: white-hot, then yellow, orange and red as it cools; a tapered streak for motion blur
        const heat = 1 - t, blur = 0.016 * 1.4 * timeScale, sx = p.vx * blur, sy = p.vy * blur;
        const col = heat > 0.7 ? '255,246,214' : heat > 0.45 ? '255,198,96' : heat > 0.2 ? '255,128,44' : '214,62,24';
        const tail = [p.x - sx, p.y - sy];
        cx.globalCompositeOperation = 'lighter'; cx.lineCap = 'round';
        let g = cx.createLinearGradient(tail[0], tail[1], p.x, p.y);
        g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},${0.22 * heat})`);
        cx.strokeStyle = g; cx.lineWidth = p.w * 3.4; cx.beginPath(); cx.moveTo(tail[0], tail[1]); cx.lineTo(p.x, p.y); cx.stroke();
        g = cx.createLinearGradient(tail[0], tail[1], p.x, p.y);
        g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},${Math.min(1, 0.4 + heat)})`);
        cx.strokeStyle = g; cx.lineWidth = p.w; cx.beginPath(); cx.moveTo(tail[0], tail[1]); cx.lineTo(p.x, p.y); cx.stroke();
      } else if (p.k === 'e') {
        p.vy -= 12 * dt; p.vx += Math.sin(p.age * 3 + p.ph) * 40 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        const a = Math.min(1, t * 6) * (1 - t) * (0.55 + 0.45 * Math.sin(p.age * 13 + p.ph)), r = p.w * 4;
        cx.globalCompositeOperation = 'lighter';
        const g = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        g.addColorStop(0, `rgba(255,244,220,${a})`); g.addColorStop(0.3, `rgba(${tc(0)},${tc(1)},${tc(2)},${a * 0.5})`); g.addColorStop(1, 'rgba(0,0,0,0)');
        cx.fillStyle = g; cx.beginPath(); cx.arc(p.x, p.y, r, 0, 6.283); cx.fill();
      } else {
        p.vx *= 1 - 2.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.w += 60 * dt;
        cx.globalCompositeOperation = 'source-over';
        const a = 0.16 * (1 - t) * Math.min(1, t * 8), g = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.w);
        g.addColorStop(0, `rgba(150,138,124,${a})`); g.addColorStop(1, 'rgba(150,138,124,0)');
        cx.fillStyle = g; cx.beginPath(); cx.arc(p.x, p.y, p.w, 0, 6.283); cx.fill();
      }
    }
  }

  const teardown = () => { dead = true; cancelAnimationFrame(raf); removeEventListener('resize', size); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  const fail = () => { if (dead) return; teardown(); el.remove(); if (live === el) live = null; onFail(); };
  const close = () => {
    if (dead) return; teardown(); el.classList.add('out'); v.pause();
    setTimeout(() => { el.remove(); if (live === el) live = null; v.removeAttribute('src'); v.load(); onClose(); }, 420);
  };
  const timeout = setTimeout(() => { if (phase === 'load') fail(); }, 6000);
  v.addEventListener('error', fail);

  function draw(now) {
    if (dead) return;
    const dt = Math.min(0.05, (now - last) / 1000) * timeScale; last = now;
    const n = frame();
    let gTarget = 0, sTarget = 0;
    if (phase === 'idle' || phase === 'strain') {
      const p = Math.max(0, Math.min(1, (n - F_T0) / (F_T1 - F_T0))), on = holding || p > 0, flick = 0.7 + 0.3 * Math.random();
      gTarget = on ? (0.2 + (rare ? 1.4 : 1.0) * p * p) * flick : 0;
      sTarget = on ? (rare ? 0.25 + 1.6 * p * p : 0.15 + 0.9 * p * p) * flick : 0;
      if (holding) {
        trauma = Math.max(trauma, 0.12 + 0.38 * p);
        if (now - lastBuzz > 220 - 160 * p) { buzz(6 + Math.round(20 * p)); lastBuzz = now; }
        sparkT += dt;
        if (p > 0.55 && sparkT > 0.18 - 0.12 * p) {   // the seam spits sparks under pressure
          sparkT = 0; const [sx, sy, W] = toScreen(0.3 + Math.random() * 0.36, SEAM_Y);
          for (let i = 0; i < 1 + Math.round(2 * p); i++) spark(sx, sy, W * 0.6, 1.4, 0.7);
        }
      }
      spillV += ((0.04 + 0.22 * p * p) * (holding ? 1 : 0.5) - spillV) * 0.1;
    } else if (phase === 'burst') {
      const t = (now - breakAt) / 1000;
      gTarget = rare ? 3.4 * Math.exp(-t * 0.9) + 1.5 : 2.4 * Math.exp(-t * 2.2) + 1.05;
      sTarget = rare ? 3.2 * Math.exp(-t * 0.7) + 1.4 : 1.4 * Math.exp(-t * 2.6) + 0.45;
      spillV += ((rare ? 0.55 : 0.32) * Math.exp(-t * (rare ? 0.5 : 1.6)) + 0.1 - spillV) * 0.15;
      if (burstLeft > 0) {   // latches tear: sparks thrown from both latch points over about 0.3 s
        const k = Math.min(burstLeft, Math.ceil((rare ? 150 : 60) * dt / 0.3)); burstLeft -= k;
        for (let i = 0; i < k; i++) {
          const [lx, ly, W] = toScreen(Math.random() < 0.5 ? 0.385 : 0.585, 0.44 + Math.random() * 0.03);
          spark(lx, ly, W * (rare ? 2.3 : 1.8), 2.4);
        }
      }
      if (rare && Math.random() < 0.35) { const [ex, ey, W] = toScreen(MOUTH[0], MOUTH[1]); ember(ex, ey, W * 0.3); }
      if (rare && timeScale < 1) { timeScale = Math.min(1, 0.3 + t * 0.45); v.playbackRate = timeScale; }
    }
    gain += (gTarget - gain) * 0.25; shaft += (sTarget - shaft) * 0.2;
    trauma = Math.max(0, trauma - dt * 1.4);
    flashV = Math.max(0, flashV - dt * (rare ? 0.9 : 2.2));
    flash.style.opacity = String(Math.min(1, flashV)); spill.style.opacity = String(spillV);

    for (const [ctx, isShaft] of [[main, 0], [shafts, 1]]) {
      const g = ctx.g;
      try { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, v); } catch { return fail(); }
      g.viewport(0, 0, 640, 640); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
      g.uniform3fv(ctx.uTint, tint); g.uniform1f(ctx.uGain, gain); g.uniform1f(ctx.uShaft, isShaft ? shaft : 0); g.uniform2f(ctx.uMouth, MOUTH[0], MOUTH[1]);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }
    // camera shake: offset and roll scale with trauma squared, on smooth noise
    if (!done) {
      const s = trauma * trauma, k = now / 1000 * 22;
      stage.style.transform = `translate(calc(-50% + ${(smooth(k) * 14 * s).toFixed(2)}px), calc(-50% + ${(smooth(k + 40) * 11 * s).toFixed(2)}px)) rotate(${(smooth(k + 80) * 1.6 * s).toFixed(3)}deg)`;
    }
    step(dt);

    if (phase === 'arrive') {
      if (n >= F_LAND && !el.classList.contains('landed')) {
        el.classList.add('landed'); buzz(45); trauma = 0.55;
        const [lx, ly, W] = toScreen(0.47, FLOOR_Y); dust(lx, ly, W);
      }
      if (n >= F_IDLE) { v.pause(); v.currentTime = T(F_IDLE); phase = 'idle'; el.classList.add('ready'); }
    } else if ((phase === 'idle' || phase === 'strain') && n >= F_BREAK) breakOpen(now);
    else if (phase === 'burst' && !done) {
      if (rare && n >= F_OPEN + 6) whiteout();
      if (!rare && (n >= F_END - 2 || v.ended)) { done = true; setTimeout(reveal, 220); }
    }
    raf = requestAnimationFrame(draw);
  }

  function breakOpen(now) {
    if (broke) return; broke = true; phase = 'burst'; holding = false; breakAt = now;
    el.classList.remove('ready', 'holding'); el.classList.add('burst');
    trauma = rare ? 1 : 0.8; flashV = rare ? 0.85 : 0.5;
    buzz(rare ? [70, 40, 110, 40, 160] : [55, 30, 80]);
    if (rare) { timeScale = 0.3; v.playbackRate = 0.3; } else v.playbackRate = 1;
    v.play().catch(() => {});
    burstLeft = rare ? 150 : 60;
    const [mx, my, W] = toScreen(MOUTH[0], SEAM_Y);
    for (let i = 0; i < (rare ? 40 : 8); i++) ember(mx, my, W * 0.35);
  }
  // A clip: the light floods the whole screen, the clip starts full screen underneath, and the light fades away.
  function whiteout() {
    done = true; el.classList.add('flood');
    setTimeout(() => {
      if (dead) return;
      onAction('play');
      setTimeout(() => { el.classList.add('out'); setTimeout(() => { teardown(); el.remove(); if (live === el) live = null; v.removeAttribute('src'); v.load(); onClose(); }, 900); }, 450);
    }, 900);
  }
  function reveal() {
    if (dead) return; stage.style.transform = ''; el.classList.add('reveal'); shown = Date.now();
    el.querySelector('.tbc-b').innerHTML = '<button class="tbc-x" data-tb="close">Close</button>';
  }
  function down(e) {
    if (phase !== 'idle' && phase !== 'strain') return;
    e.preventDefault(); holding = true; phase = 'strain'; el.classList.add('holding');
    v.playbackRate = rare ? 0.42 : 0.5; v.play().catch(() => {});
  }
  function up() {
    if (!holding) return; holding = false; el.classList.remove('holding');
    if (phase === 'strain' && frame() < F_BREAK) { v.pause(); phase = 'idle'; }
  }
  stage.addEventListener('pointerdown', down); el.querySelector('.ch-hint').addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  stage.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) down(e); });
  stage.addEventListener('keyup', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', (e) => { const t = e.target.closest('[data-tb]'); if (t && t.dataset.tb === 'close') close(); });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && shown) close(); });

  v.addEventListener('canplaythrough', () => {
    if (phase !== 'load') return; clearTimeout(timeout); phase = 'arrive';
    requestAnimationFrame(() => el.classList.add('on'));
    v.play().then(() => { last = performance.now(); raf = requestAnimationFrame(draw); }).catch(fail);
  }, { once: true });
  v.load();
  return true;
}
