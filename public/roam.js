// Torque on the page: the DOM side of his roaming. torque.js draws him; this file decides where on the page he stands,
// rolls him there, lets a finger drag him, and hands him between his room (Progress) and the page.
//
// Where he may stand: only on free space. Text (line by line), buttons, links, inputs, pictures, charts, bars and the nav
// are obstacles. Of the free spots he prefers a perch (feet on the top edge of a card, or on a heading's baseline),
// then the spot Vlad last dragged him to on that tab, then a short roll. If the screen is full he peeks in from an edge
// instead of covering anything. He may also stay home (ui.js decides): then he is simply not on the page.
//
// Positions are his feet, in #app coordinates. His box is sized from the 3D camera (torque.roamAnchor), so the box can
// grow and shrink with him: going into his room he grows to the room's scale while he rolls to its door, so there's no
// jump in size when the room takes over.

const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const smooth = (k) => k * k * k * (k * (k * 6 - 15) + 10);          // smootherstep: no jolt at the start or the stop
const dsmooth = (k) => 30 * k * k * (k - 1) * (k - 1);

const OBST = 'button, a[href], input, select, textarea, summary, label, [role=button], [tabindex]:not(#app), svg, canvas:not(.tq-canvas), img, video:not(#film), progress, meter, i, [data-dial], [data-land], .rbar, .tq-bat, .dstrip, .timeline, .grid, .chips2, .adots, .coll, .tq-host.room';
const PERCH = '#view .sec, #view .card, #view .course2, #view .next, #view .rcard, #view .drop, #view .ascent-card, #view .fm-door';
const LEDGE = '#view h2, #view h3, #hero-body h1';
const BUSY = ['intro', 'quiz', 'inbox', 'attend', 'film', 'ascent', 'fm', 'focus', 'tqclose'];

export function roamer(tq, { onTap, onArrive } = {}) {
  const app = $('app');
  const host = document.createElement('div'); host.className = 'tq-host tq-roam'; host.hidden = true; host.setAttribute('aria-label', 'Torque'); host.setAttribute('role', 'img');
  const timer = document.createElement('span'); timer.className = 'tq-timer'; timer.hidden = true; host.appendChild(timer);
  app.append(host);
  let W = 100, H = 128, A = null, s = 1;
  let fx = -999, fy = -999;          // his feet, #app coordinates
  let tab = '', mode = 'off', from = null, moving = false, token = 0, peek = false, stay = false;
  const prefs = (() => { try { return JSON.parse(localStorage.getItem('tq-perch') || '{}'); } catch { return {}; } })();

  const origin = () => app.getBoundingClientRect();
  const toApp = (vx, vy) => { const o = origin(); return [vx - o.left, vy - o.top]; };
  const feetView = () => { const o = origin(); return [fx + o.left, fy + o.top]; };
  function measure() { [W, H] = innerWidth >= 700 ? [124, 158] : [100, 128]; A = tq.roamAnchor(W, H); host.dataset.body = [A.l / W, A.t / H, A.r / W, A.b / H].map((v) => v.toFixed(3)).join(','); }   // body box, for tools/torque-check.mjs
  function draw() {
    const w = W * s, h = H * s;
    if (host.style.width !== w + 'px') { host.style.width = w + 'px'; host.style.height = h + 'px'; }
    host.style.transform = `translate3d(${(fx - A.fx * s).toFixed(1)}px, ${(fy - A.fy * s).toFixed(1)}px, 0)`;
  }
  function put(ax, ay, sc = s) { fx = ax; fy = ay; s = sc; draw(); }
  measure();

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
      const p = n.parentElement; if (!p || host.contains(p) || p.closest('.tq-say2, .tq-badge')) continue;
      const pr = p.getBoundingClientRect(); if (!pr.width || pr.bottom < -40 || pr.top > vh + 40) continue;
      range.selectNodeContents(n); for (const r of range.getClientRects()) if (keep(r)) out.push(r);
    }
    for (const e of app.querySelectorAll(OBST)) { if (host.contains(e) || e.closest('.tq-say2, .tq-badge')) continue; const r = e.getBoundingClientRect(); if (keep(r)) out.push(r); }
    // pictures drawn with CSS: leaves with a background image or a solid fill (crates, dots, bars, swatches)
    for (const e of app.querySelectorAll('#view *, #hero *')) {
      if (e.childElementCount || host.contains(e)) continue;
      const r = e.getBoundingClientRect(); if (!keep(r) || r.width * r.height > vw * vh * 0.25) continue;
      const cs = getComputedStyle(e), a = (cs.backgroundColor.match(/[\d.]+/g) || [])[3];
      if (cs.backgroundImage !== 'none' || (cs.backgroundColor !== 'transparent' && (a == null || Number(a) > 0.25))) out.push(r);
    }
    return out;
  }
  // his body around his feet (viewport px), at normal size
  const body = (vx, vy) => ({ l: vx - (A.fx - A.l), r: vx + (A.r - A.fx), t: vy - (A.fy - A.t), b: vy });
  function freeAt(vx, vy, obs, pad = 8) {
    const B = body(vx, vy);
    for (const o of obs) if (B.l < o.right + pad && B.r > o.left - pad && B.t < o.bottom + pad && B.b > o.top - pad) return false;
    return true;
  }
  function find(near, { strong = false } = {}) {
    const bd = bounds(), obs = obstacles(), bw = A.r - A.l, bh = A.fy - A.t;
    const perches = [...document.querySelectorAll(PERCH)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.top > 0 && r.top < innerHeight);
    const ledges = [...document.querySelectorAll(LEDGE)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.bottom > 0 && r.bottom < innerHeight);
    const pref = prefs[tab], pv = pref ? [pref.fx * innerWidth, pref.y + origin().top] : null;
    let best = null, score = -Infinity;
    const step = 10;
    for (let vy = bd.top + bh; vy <= bd.bottom; vy += step) {
      for (let vx = bd.left + (A.fx - A.l); vx + (A.r - A.fx) <= bd.right; vx += step) {
        if (!freeAt(vx, vy, obs)) continue;
        let sc = 0;
        for (const p of perches) if (Math.abs(vy - p.top) < 12 && vx > p.left + 10 && vx < p.right - 10) { sc += 70; break; }
        for (const l of ledges) if (Math.abs(vy - l.bottom) < 10 && vx - bw / 2 > l.left - 4) { sc += 45; break; }
        if (Math.abs(vy - bd.bottom) < 12) sc += 25;
        if (pv) sc += Math.max(0, 140 - Math.hypot(vx - pv[0], vy - pv[1]) * 2);
        if (near) sc -= Math.hypot(vx - near[0], vy - near[1]) * (strong ? 0.6 : 0.05);
        sc += (vx / innerWidth) * 18;   // a little to the right, out of the reading line
        if (sc > score) { score = sc; best = [vx, vy]; }
      }
    }
    if (best) return { at: best, peek: false };
    // nothing free: peek in from a screen edge, mostly off it, where the sliver that shows covers nothing
    const sliver = (vx, vy, side) => { const B = body(vx, vy), l = side > 0 ? B.l : 0, r = side > 0 ? innerWidth : B.r; return !obs.some((o) => l < o.right + 4 && r > o.left - 4 && B.t < o.bottom + 4 && B.b > o.top - 4); };
    let pk = null, pd = Infinity;
    for (const [side, vx] of [[1, innerWidth - bw * 0.1], [-1, bw * 0.1]]) {
      for (let vy = bd.top + bh; vy <= bd.bottom; vy += step) {
        if (!sliver(vx, vy, side)) continue;
        const d = near ? Math.hypot(vx - near[0], vy - near[1]) : bd.bottom - vy;
        if (d < pd) { pd = d; pk = [vx, vy]; }
      }
    }
    return { at: pk || [innerWidth - bw * 0.1, bd.bottom], peek: true };
  }
  const isFree = () => { const [vx, vy] = feetView(); return freeAt(vx, vy, obstacles(), 2); };

  // ---------------------------------------------------------------- rolling: a soft curve, smooth start and stop
  function rollTo(vx, vy, { scale = s, speed = 330, onStep } = {}) {
    const [sx, sy] = feetView(), d = Math.hypot(vx - sx, vy - sy), my = ++token, s0 = s;
    if (d < 2 && Math.abs(scale - s0) < 0.01) { tq.drive(0, 0); return Promise.resolve(true); }
    const dur = clamp(d / speed, 0.7, 2.0), [a0, b0] = toApp(sx, sy), [a1, b1] = toApp(vx, vy);
    // the control point bows the path a little to one side, so he arcs instead of sliding along a ruler
    const bow = Math.min(50, d * 0.15) * (a1 >= a0 ? -1 : 1), cx = (a0 + a1) / 2 - ((b1 - b0) / (d || 1)) * bow, cy = (b0 + b1) / 2 + ((a1 - a0) / (d || 1)) * bow;
    const t0 = performance.now();
    moving = true;
    return new Promise((done) => {
      const step = (t) => {
        if (my !== token) return done(false);
        const k = clamp((t - t0) / (dur * 1000), 0, 1), e = smooth(k), de = dsmooth(k) / dur, u = 1 - e;
        const x = u * u * a0 + 2 * u * e * cx + e * e * a1, y = u * u * b0 + 2 * u * e * cy + e * e * b1;
        const dx = 2 * (u * (cx - a0) + e * (a1 - cx)) * de, dy = 2 * (u * (cy - b0) + e * (b1 - cy)) * de;
        put(x, y, s0 + (scale - s0) * e); tq.drive(dx / s, dy / s); if (onStep) onStep(x, y);
        if (k < 1) requestAnimationFrame(step); else { moving = false; tq.drive(0, 0); done(true); }
      };
      requestAnimationFrame(step);
    });
  }
  async function settle(near, opts) {
    const f = find(near, opts); peek = f.peek; host.classList.toggle('peek', peek);
    return rollTo(f.at[0], f.at[1], { scale: 1 });
  }
  // on and off the page by a side edge (coming out to talk, or going home)
  async function enterFromEdge() {
    mode = 'roam'; host.hidden = false; measure(); tq.cue('free'); tq.attach(host, 'roam');
    const f = find(null), [ax, ay] = toApp(innerWidth + (A.fx - A.l) + 6, f.at[1]); put(ax, ay, 1);
    peek = f.peek; host.classList.toggle('peek', peek);
    await rollTo(f.at[0], f.at[1]);
  }
  async function leaveToEdge() {
    const [vx, vy] = feetView(), right = vx > innerWidth / 2;
    const ok = await rollTo(right ? innerWidth + (A.fx - A.l) + 8 : -(A.r - A.fx) - 8, vy, { scale: 1 });
    if (ok) { mode = 'home'; host.hidden = true; }
  }

  // ---------------------------------------------------------------- his room on Progress, through a garage door
  const room = () => document.querySelector('[data-torque="room"]');
  function roomShown() { const r = room(); if (!r) return 0; const b = r.getBoundingClientRect(); return clamp((Math.min(b.bottom, innerHeight) - Math.max(b.top, 0)) / b.height, 0, 1); }
  // A roll-up door in the back wall of his room, at his spot, that exists only while he comes in
  function makeDoor(r, spot) {
    const rb = r.getBoundingClientRect(), w = spot.ppu * 1.05, h = spot.ppu * 1.75;
    const d = document.createElement('div'); d.className = 'tq-door';
    d.style.cssText = `left:${(spot.x - rb.left - w / 2).toFixed(1)}px; top:${(spot.y - rb.top - h + spot.ppu * 0.05).toFixed(1)}px; width:${w.toFixed(1)}px; height:${h.toFixed(1)}px`;
    d.innerHTML = '<i class="in"></i><i class="sh"><b>T-01</b></i><i class="fr"></i>';
    r.appendChild(d); return d;
  }
  function enterHomeQuiet() { const r = room(); if (!r) return; mode = 'room'; host.hidden = true; tq.cue('home'); tq.attach(r, 'room'); }
  // He rolls up to the room's card and goes in BEHIND it (the card is frosted glass, so he is seen softly through it),
  // growing to the room's scale on the way. Once he is inside, the door in the back wall slides open from the inside
  // and he is standing there, sharp, at the same size. The door then closes behind him and fades away.
  async function goHome() {
    const r = room(); if (!r) return;
    if (mode !== 'roam') return enterHomeQuiet();
    const card = r.closest('.sec') || r, spot = tq.roomSpot(r);
    let behind = false;
    const ok = await rollTo(spot.x, spot.y, { scale: spot.ppu / A.ppu, speed: 280, onStep: (ax, ay) => {
      if (behind) return;
      const cb = card.getBoundingClientRect(), [vx, vy] = [ax + origin().left, ay + origin().top];
      if (vx > cb.left + 6 && vx < cb.right - 6 && vy > cb.top + 6 && vy < cb.bottom) { behind = true; host.classList.add('behind'); }
    } });
    if (!ok || !r.isConnected) { host.classList.remove('behind'); return; }
    const door = makeDoor(r, tq.roomSpot(r));
    requestAnimationFrame(() => door.classList.add('on'));
    await wait(260);                                   // the closed door fades in over the spot where he stands behind the glass
    tq.cue('home'); tq.attach(r, 'room'); mode = 'room'; host.hidden = true; host.classList.remove('behind'); s = 1;
    await wait(140); door.classList.add('open');       // rolls up from inside: he is there
    await wait(1000); door.classList.add('shut');
    setTimeout(() => door.remove(), 900);
  }
  // out of the room: he starts where and as big as he was in it, and shrinks back to page size as he rolls
  function leaveHome(start) {
    mode = 'roam'; host.hidden = false; measure();
    const p = start || (tq.view === 'room' ? tq.screenPos() : null);
    if (p) { const [ax, ay] = toApp(p.x, p.y); put(ax, ay, clamp(p.ppu / A.ppu, 0.5, 4)); } else put(fx, fy, 1);
    tq.cue('home'); tq.attach(host, 'roam');
  }

  // ---------------------------------------------------------------- drag and tap
  let grab = null;
  host.addEventListener('pointerdown', (e) => {
    if (mode !== 'roam') return;
    const [vx, vy] = feetView();
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - vx, dy: e.clientY - vy, drag: false };
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    if (!grab.drag && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) > 8) { grab.drag = true; token++; moving = false; tq.cue('dangle'); host.classList.add('held'); }
    if (grab.drag) { const [ax, ay] = toApp(e.clientX - grab.dx, e.clientY - grab.dy); put(ax, ay, 1); }
  });
  const release = async (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const g = grab; grab = null; host.classList.remove('held');
    if (!g.drag) { if (onTap) onTap(); else tq.tap(); return; }
    tq.cue('land');
    const [vx, vy] = feetView();
    if (isFree() && vy > 0 && vy < bounds().bottom + 4) { peek = false; host.classList.remove('peek'); } else await settle([vx, vy], { strong: true });
    prefs[tab] = { fx: feetView()[0] / innerWidth, y: fy };
    try { localStorage.setItem('tq-perch', JSON.stringify(prefs)); } catch { /* private mode */ }
  };
  host.addEventListener('pointerup', release);
  host.addEventListener('pointercancel', release);

  // ---------------------------------------------------------------- finger and tilt
  const follow = (e) => { if (mode === 'roam' || mode === 'room') tq.follow(e.clientX, e.clientY); };
  document.addEventListener('pointermove', follow, { passive: true });
  document.addEventListener('pointerdown', follow, { passive: true });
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
    tiltOn = true;
    const go = () => addEventListener('deviceorientation', onTilt, { passive: true });
    if (typeof DeviceOrientationEvent.requestPermission === 'function') document.addEventListener('click', () => DeviceOrientationEvent.requestPermission().then((st) => st === 'granted' && go()).catch(() => {}), { once: true });
    else go();
  }

  // ---------------------------------------------------------------- keep him on free space as the page moves
  let scrollT = 0, checkT = 0;
  addEventListener('scroll', () => { clearTimeout(scrollT); scrollT = setTimeout(afterScroll, 220); }, { passive: true });
  addEventListener('resize', () => { if (mode === 'off') return; measure(); if (mode === 'roam') draw(); clearTimeout(checkT); checkT = setTimeout(recheck, 300); });
  function visibleFrac() { const [vx, vy] = feetView(), B = body(vx, vy); return clamp((Math.min(B.b, bounds().bottom) - Math.max(B.t, 0)) / (B.b - B.t), 0, 1) * clamp((Math.min(B.r, innerWidth) - Math.max(B.l, 0)) / (B.r - B.l), 0, 1); }
  async function afterScroll() {
    if (busy() || grab) return;
    if (tab === 'progress' && room()) {
      if (mode === 'roam' && !moving && roomShown() > 0.7) return goHome();
      if (mode === 'home' && roomShown() > 0.5) { enterHomeQuiet(); if (onArrive) onArrive(tab); return; }
      if (mode === 'room' && tq.host !== room()) tq.attach(room(), 'room');
      if (mode === 'room' && roomShown() < 0.3 && !stay) { const p = tq.screenPos(); leaveHome(p && { x: clamp(p.x, 0, innerWidth), y: clamp(p.y, -60, innerHeight + 60), ppu: p.ppu }); return settle(null); }
    }
    if (mode !== 'roam' || moving) return;
    if (visibleFrac() < 0.6) {   // scrolled away: come back in from the edge he left by
      const [vx, vy] = feetView(), [ax, ay] = toApp(vx, clamp(vy, -10, innerHeight + (A.fy - A.t))); put(ax, ay);
      return settle([vx, clamp(vy, 0, innerHeight)]);
    }
    if (!peek && !isFree()) return settle(feetView(), { strong: true });
  }
  function recheck() { if (mode === 'roam' && !moving && !grab && !busy() && (peek || !isFree())) settle(feetView(), { strong: true }); }
  const busy = () => BUSY.some((c) => document.body.classList.contains(c));
  let vt = null;   // the tab change's view transition, if any
  const settled = () => Promise.race([Promise.resolve(vt).catch(() => {}), wait(900)]).then(() => wait(40));
  const later = (ms) => { clearTimeout(checkT); checkT = setTimeout(recheck, ms); };

  // ---------------------------------------------------------------- public
  return {
    host,
    // before the tab changes: remember where he is on screen, so on the new page he rolls on from there
    leaving() {
      tq.quiet();   // what he said belonged to that page
      if (mode === 'roam') { const [vx, vy] = feetView(); from = { x: vx, y: vy, ppu: A.ppu * s }; } else if (mode === 'room') from = tq.screenPos();
    },
    // called after every render. stay: he'd rather stay home on this page (nothing to say, low, late, bad weather)
    async show(nextTab, opts = {}) {
      tiltStart();
      const changed = nextTab !== tab; tab = nextTab; stay = !!opts.stay;
      const r = tab === 'progress' ? room() : null;
      if (mode === 'off') { measure(); s = 1; }
      if (changed && mode === 'room' && !r) { if (stay) { mode = 'home'; host.hidden = true; tq.attach(null); } else leaveHome(from); }   // his room went with the old page
      else if (changed && mode === 'roam' && from) { const [ax, ay] = toApp(from.x, from.y); put(ax, ay, clamp(from.ppu / A.ppu, 0.5, 4)); }
      from = null;
      if (r) {   // Progress: he's at home whenever his room is in view
        // a re-render can rebuild the Progress page and with it his room: move his canvas into the new one
        if (mode === 'room') { if (tq.view !== 'room' || tq.host !== r) tq.attach(r, 'room'); return; }
        if (roomShown() > 0.5) { if (mode === 'roam') { await settled(); await goHome(); } else enterHomeQuiet(); if (onArrive) onArrive(tab); return; }
      }
      if (stay) { if (mode === 'roam') await leaveToEdge(); else if (mode !== 'room') { mode = 'home'; host.hidden = true; } return; }
      if (mode === 'off' || mode === 'home') { await enterFromEdge(); later(700); if (onArrive) onArrive(tab); return; }
      if (!changed) { if (mode === 'roam' && tq.view !== 'roam') tq.attach(host, 'roam'); later(400); return; }
      // a new page: roll on from where he was to a free spot here
      tq.attach(host, 'roam'); host.hidden = false;
      await settled();
      await settle(feetView());
      later(700);
      if (onArrive) onArrive(tab);
    },
    set transition(p) { vt = p; },
    halt() { token++; moving = false; tq.drive(0, 0); },   // he stops where he is (a close-up starts from there)
    hide() { token++; moving = false; mode = 'off'; host.hidden = true; },
    get mode() { return mode; },
    timer(text, frac) {
      timer.hidden = !text; if (!text) return;
      timer.textContent = text; timer.style.setProperty('--p', String(clamp(frac || 0, 0, 1)));
    },
  };
}
