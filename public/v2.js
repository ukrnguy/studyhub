// Design v2 behaviours: colour taken from the playing footage, the GPA landscape,
// and the ring-to-course shared-element move. Nothing here touches data; it only draws what render.js hands over
// in data-land attributes, and it is skipped quietly when something is missing.
import { gpaOf, project } from './render.js';

const root = document.documentElement;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const saver = !!(navigator.connection && navigator.connection.saveData);
if (saver || window.matchMedia('(prefers-reduced-transparency: reduce)').matches) root.classList.add('lite');
const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };

// ---------- 1. Colour from the footage ----------
(() => {
  const film = $('film');
  if (!film || saver) return;
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 18;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  let h = 30, s = 22, first = true;
  function sample() {
    if (document.hidden || film.readyState < 2 || !film.videoWidth || !film.getAttribute('src')) return;
    try { cx.drawImage(film, 0, 0, 32, 18); } catch { return; }
    let d; try { d = cx.getImageData(0, 0, 32, 18).data; } catch { return; }
    let X = 0, Y = 0, W = 0, S = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, c = mx - mn;
      if (c < 0.06) continue;
      const sat = c / (1 - Math.abs(2 * l - 1) + 1e-6);
      let hue = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; hue *= 60; if (hue < 0) hue += 360;
      const w = sat * (1 - Math.abs(l - 0.45) * 1.4);
      if (w <= 0) continue;
      X += Math.cos(hue * Math.PI / 180) * w; Y += Math.sin(hue * Math.PI / 180) * w; W += w; S += sat * w;
    }
    if (W < 0.5) return;
    const th = (Math.atan2(Y, X) * 180 / Math.PI + 360) % 360, ts = Math.min(36, Math.max(12, (S / W) * 55));
    if (first) { h = th; s = ts; first = false; } else { const dh = ((th - h + 540) % 360) - 180; h = (h + dh * 0.3 + 360) % 360; s += (ts - s) * 0.3; }
    root.style.setProperty('--tint-h', String(Math.round(h)));
    root.style.setProperty('--tint-s', `${Math.round(s)}%`);
    root.style.setProperty('--tint', `hsl(${Math.round(h)} ${Math.round(Math.min(68, s * 2.2 + 18))}% 67%)`);
  }
  film.addEventListener('playing', () => { first = true; setTimeout(sample, 250); });
  film.addEventListener('loadeddata', () => { first = true; setTimeout(sample, 250); });
  setInterval(sample, 2000);
})();

// ---------- 3. GPA landscape ----------
const land = { th: 0.62, picks: {}, axes: null, spun: false };
function hydrateLand(host) {
  let data; try { data = JSON.parse(host.dataset.land); } catch { return; }
  host.dataset.ready = '1';
  const courses = data.courses.map((c) => ({ code: c.code, current: c.cur, gradedWeight: c.gw, units: c.u, scale: c.sc }));
  const byCode = Object.fromEntries(courses.map((c) => [c.code, c]));
  const open = data.open.filter((c) => byCode[c]);
  if (!open.length) { host.remove(); return; }
  const color = Object.fromEntries(data.courses.map((c) => [c.code, c.c]));
  if (!land.axes || !open.includes(land.axes[0]) || (land.axes[1] && !open.includes(land.axes[1]))) land.axes = [open[0], open[1] || null];
  const A = () => land.axes[0], B = () => land.axes[1];
  const pick = (code) => (land.picks[code] == null ? Math.round(Math.min(100, Math.max(40, byCode[code].current))) : land.picks[code]);
  const gpa = (xa, xb) => gpaOf(courses, { ...land.picks, [A()]: xa, ...(B() ? { [B()]: xb } : {}) });
  const opts = (sel) => open.map((c) => `<option value="${c}"${c === sel ? ' selected' : ''}>${c}</option>`).join('');
  host.insertAdjacentHTML('beforeend', `<div class="l-read"><span class="l-gpa" id="l-gpa">–</span><span class="l-verdict" id="l-verdict"></span></div>
    <canvas aria-label="Surface of possible term GPA for two courses"></canvas>
    <div class="l-ax"><select data-ax="0" aria-label="First course">${opts(A())}</select><input type="range" min="40" max="100" step="1" data-r="0"><span class="l-v" data-v="0"></span></div>
    ${B() ? `<div class="l-ax"><select data-ax="1" aria-label="Second course">${opts(B())}</select><input type="range" min="40" max="100" step="1" data-r="1"><span class="l-v" data-v="1"></span></div>` : ''}
    <p class="l-hint">Each axis is the average you score on what is left in that course. Drag the surface to turn it. Gold is at or above ${data.goal}.</p>`);
  const cv = host.querySelector('canvas'), ctx = cv.getContext('2d');
  const N = 36, LO = 40, HI = 100, goal = data.goal;
  let zmin = 4.3, zmax = 0;
  const grid = [];
  const compute = () => {
    zmin = 4.3; zmax = 0;
    for (let i = 0; i <= N; i++) { grid[i] = []; for (let j = 0; j <= (B() ? N : 1); j++) { const g = gpa(LO + (HI - LO) * i / N, B() ? LO + (HI - LO) * j / N : 0) ?? 0; grid[i][j] = g; zmin = Math.min(zmin, g); zmax = Math.max(zmax, g); } }
    if (zmax - zmin < 0.15) { zmin -= 0.1; zmax += 0.1; }
  };
  const accent = () => getComputedStyle(root).getPropertyValue('--tint-h').trim() || '30';
  function draw(th = land.th) {
    const W = cv.clientWidth, H = cv.clientHeight, dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const S = Math.min(W * 0.34, 112), cx = W / 2, cy = H * 0.56, Hh = H * 0.5, cs = Math.cos(th), sn = Math.sin(th);
    const jn = B() ? N : 1;
    const P = (i, j, z) => { const u = (i / N) * 2 - 1, v = ((B() ? j / N : j) * 2) - 1; const x = u * cs - v * sn, y = u * sn + v * cs; return [cx + x * S * 1.15, cy + y * S * 0.66 - ((z - zmin) / (zmax - zmin)) * Hh, y]; };
    const cells = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < (B() ? N : 1); j++) {
      const z = [grid[i][j], grid[i + 1][j], grid[i + 1][Math.min(j + 1, jn)], grid[i][Math.min(j + 1, jn)]];
      const pts = [P(i, j, z[0]), P(i + 1, j, z[1]), P(i + 1, j + 1, z[2]), P(i, j + 1, z[3])];
      cells.push({ pts, z, depth: pts.reduce((t, p) => t + p[2], 0) });
    }
    cells.sort((a, b) => a.depth - b.depth);
    const hue = Number(accent());
    for (const c of cells) {
      const mean = c.z.reduce((t, v) => t + v, 0) / 4, edge = Math.min(...c.z) < goal && Math.max(...c.z) >= goal, hi = mean >= goal, t = (mean - zmin) / (zmax - zmin);
      ctx.beginPath(); ctx.moveTo(c.pts[0][0], c.pts[0][1]); for (let k = 1; k < 4; k++) ctx.lineTo(c.pts[k][0], c.pts[k][1]); ctx.closePath();
      ctx.fillStyle = edge ? 'rgba(255,225,160,.95)' : hi ? `hsla(38,${58 + t * 20}%,${34 + t * 22}%,.9)` : `hsla(${hue},14%,${14 + t * 22}%,.9)`;
      ctx.fill(); if (edge) { ctx.strokeStyle = 'rgba(255,240,200,.9)'; ctx.lineWidth = 1; ctx.stroke(); } else { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.7; ctx.stroke(); }
    }
    const xa = pick(A()), xb = B() ? pick(B()) : 0, fi = ((xa - LO) / (HI - LO)) * N, fj = B() ? ((xb - LO) / (HI - LO)) * N : 0.5;
    const g = gpa(xa, xb) ?? zmin, base = P(fi, B() ? fj : 0.5, zmin), top = P(fi, B() ? fj : 0.5, g);
    ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(base[0], base[1]); ctx.lineTo(top[0], top[1]); ctx.stroke(); ctx.setLineDash([]);
    const gr = ctx.createRadialGradient(top[0], top[1], 0, top[0], top[1], 16); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(top[0], top[1], 16, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(top[0], top[1], 4.5, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(241,235,224,.7)'; ctx.font = '600 11px Instrument, system-ui, sans-serif'; ctx.textAlign = 'center';
    const la = P(N / 2, B() ? N + 1.6 : 1.5, zmin), lb = P(N + 1.8, B() ? N / 2 : 0.5, zmin);
    ctx.fillText(A(), la[0], la[1] + 4); if (B()) ctx.fillText(B(), lb[0], lb[1] + 4);
    const gEl = host.querySelector('#l-gpa'), vEl = host.querySelector('#l-verdict');
    gEl.textContent = g.toFixed(2); gEl.className = `l-gpa ${g >= goal ? 'good' : 'bad'}`;
    const letters = open.filter((c) => c === A() || c === B()).map((c) => `${c} at ${pick(c)}% → ${project(byCode[c], pick(c)).grade}`).join(', ');
    vEl.textContent = `${g >= goal ? `${(g - goal).toFixed(2)} above` : `${(goal - g).toFixed(2)} below`} the ${goal} target. ${letters}`;
    host.querySelectorAll('[data-r]').forEach((r) => { const k = Number(r.dataset.r), code = land.axes[k]; r.value = String(pick(code)); r.style.accentColor = color[code]; host.querySelector(`[data-v="${k}"]`).textContent = `${pick(code)}%`; });
  }
  compute();
  let raf = 0; const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => draw()); };
  host.addEventListener('input', (e) => { const r = e.target.closest('[data-r]'); if (!r) return; land.picks[land.axes[Number(r.dataset.r)]] = Number(r.value); redraw(); });
  host.addEventListener('change', (e) => { const s = e.target.closest('select[data-ax]'); if (!s) return; const k = Number(s.dataset.ax), other = land.axes[1 - k]; if (s.value === other) land.axes[1 - k] = land.axes[k]; land.axes[k] = s.value; host.innerHTML = '<div class="head"><h3>GPA landscape</h3><span></span></div>'; delete host.dataset.ready; hydrate(); });
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, th: land.th }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
  cv.addEventListener('pointermove', (e) => { if (!drag) return; land.th = drag.th + (e.clientX - drag.x) * 0.012; redraw(); });
  const end = () => { drag = null; cv.style.cursor = ''; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  if (!calm && !land.spun) { land.spun = true; const t0 = performance.now(), from = land.th - 1.1; const spin = (t) => { const k = Math.min(1, (t - t0) / 900), e = 1 - Math.pow(1 - k, 3); draw(from + (land.th - from) * e); if (k < 1 && host.isConnected) requestAnimationFrame(spin); }; requestAnimationFrame(spin); } else draw();
  window.addEventListener('resize', redraw, { passive: true });
}

// ---------- 4. Ring to course: one shared element ----------
document.addEventListener('click', (e) => {
  const ring = e.target.closest('#view .ring');
  if (!ring) return;
  const code = (ring.querySelector('.code') || {}).textContent;
  const head = [...document.querySelectorAll('#view .course2 .chead')].find((h) => code && h.textContent.replace(/\s+/g, ' ').includes(code.replace(/\s+/g, ' ').trim()));
  if (!head) return;
  head.closest('details')?.setAttribute('open', '');
  const jump = () => head.scrollIntoView({ block: 'start', behavior: 'auto' });
  if (!document.startViewTransition || calm) { head.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  ring.style.viewTransitionName = 'course-head';
  const t = document.startViewTransition(() => { ring.style.viewTransitionName = ''; head.style.viewTransitionName = 'course-head'; jump(); });
  t.finished.finally(() => { head.style.viewTransitionName = ''; });
});

// ---------- Mount whatever render() has put on screen ----------
function hydrate() {
  document.querySelectorAll('[data-land]:not([data-ready])').forEach(hydrateLand);
}
const view = $('view');
if (view) { let q = 0; new MutationObserver(() => { cancelAnimationFrame(q); q = requestAnimationFrame(hydrate); }).observe(view, { childList: true }); hydrate(); }

// ---------- 5. Hold the sky to launch Ascent ----------
(() => {
  const ring = document.createElement('div'); ring.className = 'hold-ring'; document.body.appendChild(ring);
  const HOLD = 650;
  let h = null;
  const stop = (fire) => {
    if (!h) return;
    cancelAnimationFrame(h.raf); ring.classList.remove('on'); ring.style.setProperty('--p', '0');
    const done = fire && h.p >= 1; const mark = h.mark; h = null;
    if (!done && mark && fire !== 'quiet') { mark.classList.remove('hint'); void mark.offsetWidth; mark.classList.add('hint'); }
  };
  document.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || document.body.dataset.tab !== 'home' || ['ascent', 'fm', 'focus', 'quiz', 'inbox', 'intro', 'film'].some((c) => document.body.classList.contains(c))) return;
    const mark = document.querySelector('.sky-mark'); if (!mark) return;
    const t = e.target;
    // The Ascent row opens with a plain tap; holding works on the picture.
    if (!t.closest('#hero') || t.closest('button,a,input,select,summary,[data-open],[data-act]')) return;
    h = { x: e.clientX, y: e.clientY, t0: performance.now(), p: 0, mark, raf: 0 };
    ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px'; ring.classList.add('on');
    const step = (t1) => {
      if (!h) return; h.p = Math.min(1, (t1 - h.t0) / HOLD); ring.style.setProperty('--p', String(h.p));
      if (h.p >= 1) { const m = h.mark; stop(true); launch(m); return; }
      h.raf = requestAnimationFrame(step);
    };
    h.raf = requestAnimationFrame(step);
  }, { passive: true });
  document.addEventListener('pointermove', (e) => { if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10) stop('quiet'); }, { passive: true });
  ['pointerup', 'pointercancel'].forEach((ev) => document.addEventListener(ev, () => stop(false), { passive: true }));
  document.addEventListener('scroll', () => stop('quiet'), { passive: true });
  function launch(mark) {
    if (navigator.vibrate) try { navigator.vibrate(18); } catch { /* not supported */ }
    const stage = $('stage'); if (stage && !calm) stage.classList.add('launch');
    setTimeout(() => { mark.click(); setTimeout(() => stage && stage.classList.remove('launch'), 400); }, calm ? 0 : 420);
  }
})();

// ---------- 6. Finals door by keyboard ----------
document.addEventListener('keydown', (e) => { const d = e.target.closest && e.target.closest('.lede.door'); if (d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); d.click(); } });

// ---------- 7. Swipe between tabs, sliding indicator ----------
(() => {
  const nav = document.querySelector('nav'); if (!nav) return;
  const btns = [...nav.querySelectorAll('button[data-tab]')];
  const dot = document.createElement('i'); dot.className = 'nav-dot'; nav.appendChild(dot);
  const place = () => { const on = nav.querySelector('button.on') || btns[0], nr = nav.getBoundingClientRect(), br = on.getBoundingClientRect(); dot.style.setProperty('--nx', `${br.left - nr.left + br.width / 2 - 14}px`); };
  new MutationObserver(place).observe(nav, { attributes: true, subtree: true, attributeFilter: ['class'] });
  window.addEventListener('resize', place); setTimeout(place, 50); setTimeout(place, 600);
  let g = null;
  const blocked = 'input,select,textarea,canvas,.tq-roam,.tq-home,[data-land],.chart,[contenteditable],#fm,#ascent,#inbox';
  // A drag that starts inside something that scrolls sideways belongs to that element, not to the tabs.
  const sideScroll = (el) => { for (; el && el !== document.body; el = el.parentElement) { if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true; } return false; };
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || ['ascent', 'fm', 'focus', 'quiz', 'inbox', 'intro', 'film', 'attend'].some((c) => document.body.classList.contains(c))) { g = null; return; }
    if (e.target.closest(blocked) || sideScroll(e.target)) { g = null; return; }
    const t = e.touches[0]; g = { x: t.clientX, y: t.clientY, t: Date.now() };
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!g) return; const t = e.changedTouches[0], dx = t.clientX - g.x, dy = t.clientY - g.y, dt = Date.now() - g.t; g = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8 || dt > 900) return;
    const i = btns.findIndex((b) => b.classList.contains('on')), j = i + (dx < 0 ? 1 : -1);
    if (i < 0 || j < 0 || j >= btns.length) return;
    btns[j].click(); root.dataset.nav = dx < 0 ? 'swipe-next' : 'swipe-prev';
  }, { passive: true });
})();
