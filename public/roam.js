// Torque on the page: the DOM side of his roaming. torque.js draws him; this file decides where on the page he stands,
// rolls him there, lets a finger drag him, hands him between his room (Progress) and the page, and plays the opening
// where he powers up in his room and rolls out to Today.
//
// Where he may stand: only on free space. Text (line by line), buttons, links, inputs, pictures, charts, bars and the nav
// are obstacles. Of the free spots he prefers a perch (feet on the top edge of a card, or on a heading's baseline),
// then the spot Vlad last dragged him to on that tab, then a short roll. If the screen is full he peeks in from the
// right edge instead of covering anything.

const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const OBST = 'button, a[href], input, select, textarea, summary, label, [role=button], [tabindex]:not(#app), svg, canvas:not(.tq-canvas), img, video:not(#film), progress, meter, i, [data-dial], [data-land], .rbar, .tq-bat, .dstrip, .timeline, .grid, .chips2, .adots, .coll, .tq-host.room';
const PERCH = '#view .sec, #view .card, #view .course2, #view .next, #view .rcard, #view .drop, #view .ascent-card, #view .fm-door';
const LEDGE = '#view h2, #view h3, #hero-body h1';
const BUSY = ['intro', 'quiz', 'inbox', 'attend', 'film', 'ascent', 'fm', 'focus'];

export function roamer(tq, { onTap, onArrive } = {}) {
  const app = $('app');
  const host = document.createElement('div'); host.className = 'tq-host tq-roam'; host.hidden = true; host.setAttribute('aria-label', 'Torque'); host.setAttribute('role', 'img');
  const timer = document.createElement('span'); timer.className = 'tq-timer'; timer.hidden = true; host.appendChild(timer);
  const bubble = document.createElement('p'); bubble.className = 'tq-bubble roam'; bubble.hidden = true;
  host.tqBubble = bubble;
  app.append(host, bubble);
  const size = () => (innerWidth >= 700 ? [104, 130] : [84, 106]);
  let W = 84, H = 106;
  let x = -999, y = -999;        // top-left in #app coordinates
  let tab = '', mode = 'off', from = null, moving = null, token = 0, peek = false;
  const prefs = (() => { try { return JSON.parse(localStorage.getItem('tq-perch') || '{}'); } catch { return {}; } })();

  const origin = () => app.getBoundingClientRect();
  function put(nx, ny) { x = nx; y = ny; host.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`; }
  const toApp = (vx, vy) => { const o = origin(); return [vx - o.left, vy - o.top]; };
  const toView = () => { const o = origin(); return [x + o.left, y + o.top]; };
  function resize() { [W, H] = size(); host.style.width = W + 'px'; host.style.height = H + 'px'; }
  resize();

  // ---------------------------------------------------------------- free space
  function bounds() {
    const nav = document.querySelector('nav'), nr = nav ? nav.getBoundingClientRect() : null;
    const bottom = nr && nr.height && nr.top < innerHeight ? nr.top - 4 : innerHeight - 6;
    return { top: 6, bottom, left: 4, right: innerWidth - 4 };
  }
  function obstacles() {
    const vh = innerHeight, vw = innerWidth, out = [];
    const keep = (r) => r.width > 0 && r.height > 0 && r.bottom > -40 && r.top < vh + 40 && r.right > 0 && r.left < vw && r.width * r.height < vw * vh * 0.6;
    const walker = document.createTreeWalker(app, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() ? 1 : 2) });
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement; if (!p || host.contains(p) || bubble.contains(p)) continue;
      const pr = p.getBoundingClientRect(); if (!pr.width || pr.bottom < -40 || pr.top > vh + 40) continue;
      range.selectNodeContents(n); for (const r of range.getClientRects()) if (keep(r)) out.push(r);
    }
    for (const e of app.querySelectorAll(OBST)) { if (host.contains(e)) continue; const r = e.getBoundingClientRect(); if (keep(r)) out.push(r); }
    // pictures drawn with CSS: leaves with a background image or a solid fill (crates, dots, bars, swatches)
    for (const e of app.querySelectorAll('#view *, #hero *')) {
      if (e.childElementCount || host.contains(e)) continue;
      const r = e.getBoundingClientRect(); if (!keep(r) || r.width * r.height > vw * vh * 0.25) continue;
      const cs = getComputedStyle(e), a = (cs.backgroundColor.match(/[\d.]+/g) || [])[3];
      if (cs.backgroundImage !== 'none' || (cs.backgroundColor !== 'transparent' && (a == null || Number(a) > 0.25))) out.push(r);
    }
    return out;
  }
  // his body inside his box: the canvas is transparent around him
  const body = (vx, vy) => ({ l: vx + W * 0.2, t: vy + H * 0.05, r: vx + W * 0.8, b: vy + H * 0.97 });
  function freeAt(vx, vy, obs, pad = 8) {
    const B = body(vx, vy);
    for (const o of obs) if (B.l < o.right + pad && B.r > o.left - pad && B.t < o.bottom + pad && B.b > o.top - pad) return false;
    return true;
  }
  function find(near, { strong = false } = {}) {
    const bd = bounds(), obs = obstacles();
    const perches = [...document.querySelectorAll(PERCH)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.top > 0 && r.top < innerHeight);
    const ledges = [...document.querySelectorAll(LEDGE)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.bottom > 0 && r.bottom < innerHeight);
    const pref = prefs[tab], [ax, ay] = [origin().left, origin().top];
    const pv = pref ? [pref.fx * innerWidth, pref.y + ay] : null;
    let best = null, score = -Infinity;
    const step = 10;
    for (let vy = bd.top - H * 0.05; vy + H * 0.97 <= bd.bottom; vy += step) {
      for (let vx = bd.left - W * 0.2; vx + W * 0.8 <= bd.right; vx += step) {
        if (!freeAt(vx, vy, obs)) continue;
        const B = body(vx, vy), cx = (B.l + B.r) / 2;
        let s = 0;
        for (const p of perches) if (Math.abs(B.b - p.top) < 12 && cx > p.left + 10 && cx < p.right - 10) { s += 70; break; }
        for (const l of ledges) if (Math.abs(B.b - l.bottom) < 10 && B.l > l.left - 4) { s += 45; break; }
        if (Math.abs(B.b - bd.bottom) < 12) s += 25;
        if (pv) s += Math.max(0, 140 - Math.hypot(vx - pv[0], vy - pv[1]) * 2);
        if (near) s -= Math.hypot(vx - near[0], vy - near[1]) * (strong ? 0.6 : 0.05);
        s += (cx / innerWidth) * 18;   // a little to the right, out of the reading line
        if (s > score) { score = s; best = [vx, vy]; }
      }
    }
    void ax;
    if (best) return { at: best, peek: false };
    // nothing free: peek in from a screen edge, mostly off it, where the sliver that shows covers nothing
    const sliver = (vx, vy, side) => { const B = body(vx, vy), l = side > 0 ? B.l : 0, r = side > 0 ? innerWidth : B.r; return !obs.some((o) => l < o.right + 4 && r > o.left - 4 && B.t < o.bottom + 4 && B.b > o.top - 4); };
    let pk = null, pd = Infinity;
    for (const [side, vx] of [[1, innerWidth - W * 0.45], [-1, -W * 0.55]]) {
      for (let vy = bd.top; vy + H * 0.97 <= bd.bottom; vy += step) {
        if (!sliver(vx, vy, side)) continue;
        const d = near ? Math.hypot(vx - near[0], vy - near[1]) : bd.bottom - vy;
        if (d < pd) { pd = d; pk = [vx, vy]; }
      }
    }
    return { at: pk || [innerWidth - W * 0.45, bd.bottom - H * 0.97], peek: true };
  }
  const isFree = () => { const [vx, vy] = toView(); return freeAt(vx, vy, obstacles(), 2); };

  // ---------------------------------------------------------------- rolling
  function rollTo(vx, vy, speed = 460) {
    const [sx, sy] = toView(), d = Math.hypot(vx - sx, vy - sy), my = ++token;
    if (d < 3) { tq.drive(0, 0); return Promise.resolve(true); }
    const dur = clamp(d / speed, 0.45, 1.7) * 1000, t0 = performance.now(), [ax0, ay0] = toApp(sx, sy), [ax1, ay1] = toApp(vx, vy);
    return new Promise((done) => {
      moving = my;
      let px = ax0, py = ay0, pt = t0;
      const step = (t) => {
        if (my !== token) return done(false);
        const k = clamp((t - t0) / dur, 0, 1), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const nx = ax0 + (ax1 - ax0) * e, ny = ay0 + (ay1 - ay0) * e, dt = Math.max(1, t - pt) / 1000;
        put(nx, ny); tq.drive((nx - px) / dt, (ny - py) / dt); px = nx; py = ny; pt = t;
        if (k < 1) requestAnimationFrame(step); else { moving = null; tq.drive(0, 0); done(true); }
      };
      requestAnimationFrame(step);
    });
  }
  async function settle(near, opts) {
    const f = find(near, opts); peek = f.peek; host.classList.toggle('peek', peek);
    return rollTo(f.at[0], f.at[1]);
  }

  // ---------------------------------------------------------------- his room on Progress
  const room = () => document.querySelector('[data-torque="room"]');
  function roomShown() { const r = room(); if (!r) return 0; const b = r.getBoundingClientRect(); return clamp((Math.min(b.bottom, innerHeight) - Math.max(b.top, 0)) / b.height, 0, 1); }
  async function goHome() {
    const r = room(); if (!r) return;
    const b = r.getBoundingClientRect(), my = token + 1;
    if (mode === 'roam') await rollTo(b.left + b.width * 0.58 - W / 2, b.top + b.height * 0.86 - H);
    if (my !== token) return;
    mode = 'room'; host.hidden = true; tq.attach(r, 'room');
  }
  function leaveHome(start) {
    mode = 'roam'; host.hidden = false; resize();
    const p = start || (tq.view === 'room' ? tq.screenPos() : null);
    if (p) { const [ax, ay] = toApp(p.x - W / 2, p.y - H * 0.55); put(ax, ay); }
    tq.cue('home'); tq.attach(host, 'roam');
  }

  // ---------------------------------------------------------------- drag and tap
  let grab = null;
  host.addEventListener('pointerdown', (e) => {
    if (mode !== 'roam') return;
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - toView()[0], dy: e.clientY - toView()[1], drag: false };
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    if (!grab.drag && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) > 8) { grab.drag = true; token++; tq.cue('dangle'); host.classList.add('held'); bubble.hidden = true; }
    if (grab.drag) { const [ax, ay] = toApp(e.clientX - grab.dx, e.clientY - grab.dy); put(ax, ay); }
  });
  const release = async (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const g = grab; grab = null; host.classList.remove('held');
    if (!g.drag) { if (onTap) onTap(); else tq.tap(); return; }
    tq.cue('land');
    const [vx, vy] = toView();
    if (isFree() && vy > -H * 0.3 && vy + H < innerHeight + 4) { peek = false; host.classList.remove('peek'); }
    else await settle([vx, vy], { strong: true });
    const [, ay] = toApp(...toView()); prefs[tab] = { fx: toView()[0] / innerWidth, y: ay };
    try { localStorage.setItem('tq-perch', JSON.stringify(prefs)); } catch { /* private mode */ }
  };
  host.addEventListener('pointerup', release);
  host.addEventListener('pointercancel', release);

  // ---------------------------------------------------------------- finger and tilt
  document.addEventListener('pointermove', (e) => { if (mode !== 'off') tq.follow(e.clientX, e.clientY); }, { passive: true });
  document.addEventListener('pointerdown', (e) => { if (mode !== 'off') tq.follow(e.clientX, e.clientY); }, { passive: true });
  let base = null;
  const onTilt = (e) => {
    if (e.gamma == null || e.beta == null) return;
    if (!base) base = { b: e.beta, g: e.gamma };
    base.b += (e.beta - base.b) * 0.01; base.g += (e.gamma - base.g) * 0.01;   // slowly re-centre on how he holds the phone
    tq.tilt((e.gamma - base.g) / 25, (e.beta - base.b) / 30);
  };
  let tiltOn = false;
  function tiltStart() {
    if (tiltOn || !('DeviceOrientationEvent' in window)) return;
    const go = () => { tiltOn = true; addEventListener('deviceorientation', onTilt, { passive: true }); };
    if (typeof DeviceOrientationEvent.requestPermission === 'function') document.addEventListener('click', () => DeviceOrientationEvent.requestPermission().then((s) => s === 'granted' && go()).catch(() => {}), { once: true });
    else go();
  }

  // ---------------------------------------------------------------- keep him on free space as the page moves
  let scrollT = 0, checkT = 0;
  addEventListener('scroll', () => { clearTimeout(scrollT); scrollT = setTimeout(afterScroll, 220); }, { passive: true });
  addEventListener('resize', () => { if (mode === 'off') return; resize(); clearTimeout(checkT); checkT = setTimeout(recheck, 300); });
  function visibleFrac() { const [vx, vy] = toView(); return clamp((Math.min(vy + H, bounds().bottom) - Math.max(vy, 0)) / H, 0, 1) * clamp((Math.min(vx + W, innerWidth) - Math.max(vx, 0)) / W, 0, 1); }
  async function afterScroll() {
    if (busy() || grab) return;
    if (tab === 'progress' && room()) {
      if (mode === 'roam' && roomShown() > 0.7) return goHome();
      if (mode === 'room' && roomShown() < 0.3) { const p = tq.screenPos(); leaveHome(p && { x: clamp(p.x, 0, innerWidth), y: p.y < 0 ? -H * 0.4 : innerHeight + H * 0.2 }); return settle(null); }
    }
    if (mode !== 'roam' || moving) return;
    if (visibleFrac() < 0.6) {   // scrolled away: come back in from the edge he left by
      const [vx, vy] = toView(), ny = clamp(vy, -H * 0.9, innerHeight - H * 0.1), [ax, ay] = toApp(vx, ny); put(ax, ay);
      return settle([vx, clamp(vy, 0, innerHeight - H)]);
    }
    if (!peek && !isFree()) return settle(toView(), { strong: true });
  }
  function recheck() { if (mode === 'roam' && !moving && !grab && !busy() && (peek || !isFree())) settle(toView(), { strong: true }); }
  const busy = () => BUSY.some((c) => document.body.classList.contains(c));

  // ---------------------------------------------------------------- the opening: he powers up in his room and rolls out to Today
  let opening = null;
  async function playOpening(night) {
    const my = ++token, alive = () => my === token && opening;
    const panel = document.createElement('div'); panel.className = 'tq-home';
    const inner = document.createElement('div'); inner.className = 'tq-host room'; const ib = document.createElement('p'); ib.className = 'tq-bubble'; ib.hidden = true; inner.appendChild(ib);
    panel.appendChild(inner); app.appendChild(panel);
    opening = { panel }; mode = 'opening'; host.hidden = true;
    const skip = () => { if (opening) opening.skip = true; };
    panel.addEventListener('click', skip);
    tq.attach(inner, 'room'); tq.cue('asleep');
    requestAnimationFrame(() => panel.classList.add('on'));
    const step = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) { if (!alive() || opening.skip) return false; await wait(50); } return true; };
    let ok = await step(800);
    if (ok) { tq.cue('boot'); ok = await step(2500); }
    if (ok) { tq.emote(night ? 'yawn' : 'wave'); ok = await step(night ? 1800 : 1200); }
    if (ok) { tq.cue('exit'); ok = await step(900); }
    if (my !== token && !opening) return;
    // hand-over: he leaves the room by its right edge and comes out onto the page at the same height
    const pr = panel.getBoundingClientRect();
    panel.classList.remove('on'); panel.classList.add('out'); setTimeout(() => panel.remove(), 700);
    opening = null;
    mode = 'roam'; host.hidden = false; resize(); tq.cue('home'); tq.cue('free'); tq.attach(host, 'roam');
    const [ax, ay] = toApp(Math.min(innerWidth - W * 0.6, pr.right - W * 0.5), pr.bottom - H - pr.height * 0.06); put(ax, ay);
    await settle(toView());
    clearTimeout(checkT); checkT = setTimeout(recheck, 700);
    if (onArrive) onArrive(tab, true);
  }

  // ---------------------------------------------------------------- public
  return {
    host,
    // before the tab changes: remember where he is on screen, so on the new page he rolls on from there
    leaving() { if (mode === 'roam') { const [vx, vy] = toView(); from = { x: vx + W / 2, y: vy + H * 0.55 }; } else if (mode === 'room') from = tq.screenPos(); },
    // called after every render
    async show(nextTab, { open = false, night = false } = {}) {
      tiltStart();
      if (opening) return;
      const changed = nextTab !== tab; tab = nextTab;
      if (open && nextTab === 'home') return playOpening(night);
      if (mode === 'off' || mode === 'opening') {
        mode = 'roam'; host.hidden = false; resize(); tq.cue('free'); tq.attach(host, 'roam');
        const f = find(null); peek = f.peek; host.classList.toggle('peek', peek); const [ax, ay] = toApp(...f.at); put(ax, ay);
        if (tab === 'progress' && roomShown() > 0.7) goHome();
        if (onArrive) onArrive(tab, false);
        return;
      }
      if (!changed) { if (mode === 'room' && room() && tq.view !== 'room') tq.attach(room(), 'room'); clearTimeout(checkT); checkT = setTimeout(recheck, 400); return; }
      // a new page: start where he was on the old one, then roll to a free spot here
      if (mode === 'room') leaveHome(from); else if (from) { const [ax, ay] = toApp(from.x - W / 2, from.y - H * 0.55); put(ax, ay); }
      from = null; tq.attach(host, 'roam');
      await wait(60);
      if (tab === 'progress' && roomShown() > 0.7) await goHome();
      else await settle(toView());
      clearTimeout(checkT); checkT = setTimeout(recheck, 700);
      if (onArrive) onArrive(tab, false);
    },
    hide() { token++; if (opening) { opening.panel.remove(); opening = null; } mode = 'off'; host.hidden = true; bubble.hidden = true; },
    get mode() { return mode; },
    timer(text, frac) {
      timer.hidden = !text; if (!text) return;
      timer.textContent = text; timer.style.setProperty('--p', String(clamp(frac || 0, 0, 1)));
    },
  };
}
