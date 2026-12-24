// The four tabs as one row of pages. A sideways swipe moves the page with the finger, 1:1; letting go hands the finger's
// speed to a spring that settles on this page or the next. The footage stays behind the pages and drifts a little, the
// marker in the tab bar travels with the finger, and a page that is still moving can be caught and turned around.
// Only text and panels move: nothing here reads or writes data.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Past the first or last page the drag meets resistance and never gets further than the page is wide.
export const rubber = (over, size, c = 0.4) => Math.sign(over) * (1 - 1 / (Math.abs(over) * c / size + 1)) * size;
// Where a flick would coast to. v is px per ms.
export const coast = (x, v, ms = 300) => x + v * ms;
// 1 = next page, -1 = previous, 0 = stay. x is how far the pages have moved (negative towards the next page).
// A flick counts by its direction even from a short drag; a slow drag counts by where it ends.
export function landing(x, v, size, hasPrev, hasNext) {
  const flick = Math.abs(v) > 0.3 && Math.abs(x) > 20, to = flick ? Math.sign(v) * size : coast(x, v);
  if (x < 0 && to < -size / 2 && hasNext) return 1;
  if (x > 0 && to > size / 2 && hasPrev) return -1;
  return 0;
}
// A critically damped spring: carries the speed it is given and never overshoots from rest. t in ms, returns [x, v].
export function spring(from, v, to, t, w = 0.0165) {
  const d = from - to, b = v + w * d, e = Math.exp(-w * t);
  return [to + (d + b * t) * e, (b - w * (d + b * t)) * e];
}

const BUSY = ['ascent', 'fm', 'focus', 'quiz', 'inbox', 'intro', 'film', 'attend'];
const BLOCKED = 'input,select,textarea,canvas,.tq-roam,.tq-home,[data-land],.chart,[contenteditable],#fm,#ascent,#inbox';
const HANDOVER = 24;   // px from the end where the real page takes over, so it can be tapped while it finishes settling

// tabs: names in order. current(): the open tab. page(tab): { hero, view } markup. show(tab): open it for real, at once.
// step(tab, dir): the simple change, used with reduced motion and on wide screens.
export function pager({ tabs, current, page, show, step, calm }) {
  const $ = (id) => document.getElementById(id);
  const nav = document.querySelector('nav'), stage = $('stage'), app = $('app');
  const btns = tabs.map((t) => nav.querySelector(`button[data-tab="${t}"]`));
  const pill = document.createElement('i'); pill.className = 'nav-dot'; pill.setAttribute('aria-hidden', 'true'); nav.prepend(pill);
  const wide = window.matchMedia('(min-width: 900px) and (min-aspect-ratio: 1/1)');
  let x = 0, v = 0, dir = 0, ghost = null, atTop = true, raf = 0, moving = false, g = null, W = innerWidth;
  const at = () => tabs.indexOf(current());

  let spots = [], fall = 0;   // measured once, not on every frame: the tab buttons, and how far apart the two headlines end
  const measure = () => { spots = btns.map((b) => ({ x: b.offsetLeft, w: b.offsetWidth })); };

  // ---------- everything that follows the position ----------
  function marker(pos) {
    const p = clamp(pos, 0, tabs.length - 1), i = Math.floor(p), a = spots[i], b = spots[Math.min(i + 1, tabs.length - 1)];
    if (!a || !a.w) return;
    pill.style.width = `${a.w}px`;
    pill.style.transform = `translateX(${a.x + (b.x - a.x) * (p - i)}px)`;
    stage.style.setProperty('--px', `${((tabs.length - 1) / 2 - p) * 12}px`);
  }
  const rest = () => { if (!moving) marker(Math.max(0, tabs.findIndex((t, i) => btns[i].classList.contains('on')))); };
  function paint() {
    const hero = $('hero'), sheet = app.querySelector(':scope > .sheet'), at0 = `${x}px 0`;
    hero.style.translate = sheet.style.translate = at0;
    // At the top of a page the date and the bell belong to the app, not the page: they hold still.
    hero.querySelector('.topline').style.translate = atTop ? `${-x}px 0` : '';
    const k = Math.min(1, Math.abs(x) / W);
    if (ghost) { ghost.style.translate = `${x + dir * W}px 0`; ghost.style.setProperty('--k', k.toFixed(3)); }
    // The shade under the headline belongs to the picture: it holds still sideways and only follows the headline's height.
    if (atTop) { hero.style.setProperty('--sx', `${-x}px`); hero.style.setProperty('--sy', `${(ghost ? fall * k : 0).toFixed(1)}px`); }
    marker(at() - x / W);
  }
  function begin() {
    if (moving) return;
    moving = true; W = innerWidth; atTop = scrollY < 4;
    document.body.classList.toggle('paged-low', !atTop); document.body.classList.add('paging');
  }
  function end() {
    cancelAnimationFrame(raf); raf = 0; drop(); x = v = 0; paint(); moving = false;
    [$('hero'), app.querySelector(':scope > .sheet'), $('hero').querySelector('.topline')].forEach((n) => { n.style.translate = ''; });
    void app.offsetWidth;   // the new page's height is final before transitions come back
    document.body.classList.remove('paging', 'paged-low'); ['--sx', '--sy'].forEach((n) => $('hero').style.removeProperty(n));
    btns.forEach((b, i) => b.classList.toggle('on', i === at()));
  }
  function drop() { if (ghost) ghost.remove(); ghost = null; dir = 0; }

  // ---------- the page beside this one: same markup and styles, drawn once when the drag starts ----------
  function neighbour(d) {
    if (d === dir) return;
    drop();
    const tab = tabs[at() + d]; if (!tab) return;
    const m = page(tab);
    ghost = document.createElement('div'); ghost.className = 'pg'; ghost.dataset.tab = tab; ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
    ghost.innerHTML = `<header id="hero"><div id="hero-body">${m.hero}</div></header><div class="sheet"><main id="view">${m.view}</main></div>`;
    if (!atTop) ghost.firstChild.prepend($('hero').querySelector('.topline').cloneNode(true));
    if (!$('banner').hidden) ghost.lastChild.prepend($('banner').cloneNode(true));
    ghost.classList.toggle('shaded', !atTop);
    app.appendChild(ghost);   // last, so looking anything up by id still finds the real page first
    dir = d; fall = ghost.firstChild.offsetHeight - $('hero').offsetHeight;
  }

  // ---------- letting go ----------
  function settle(d) {
    g = null;
    const tab = d ? tabs[at() + d] : null, from = x, v0 = clamp(v, -4, 4), t0 = performance.now();
    btns.forEach((b) => b.classList.toggle('on', b.dataset.tab === (tab || current())));   // the bar answers at once
    let to = -d * W, base = from, vb = v0, t1 = t0;
    cancelAnimationFrame(raf);
    const tick = (now) => {
      [x, v] = spring(base, vb, to, Math.max(0, now - t1));
      if (tab && to && Math.abs(x - to) < HANDOVER) {   // the real page takes the neighbour's place, mid-movement
        base = x - to; vb = v; t1 = now; to = 0; x = base; atTop = true; document.body.classList.remove('paged-low');
        show(tab); drop();
      }
      if (Math.abs(x - to) < 0.4 && Math.abs(v) < 0.02) { if (!to) return end(); }
      paint(); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  // ---------- the finger ----------
  // A drag that starts inside something that scrolls sideways belongs to that element, not to the pages.
  const sideScroll = (n) => { for (; n && n !== document.body; n = n.parentElement) { if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true; } return false; };
  const has = (k) => document.body.classList.contains(k);
  function start(e) {
    if (e.touches.length !== 1) { if (g && g.lock && moving) { v = 0; settle(0); } g = null; return; }
    if (BUSY.some(has)) return;
    const t = e.touches[0], caught = !!ghost;
    if (!caught && (e.target.closest(BLOCKED) || sideScroll(e.target))) return;
    g = { x: t.clientX, y: t.clientY, t: e.timeStamp, x0: x, lock: caught, simple: calm || wide.matches || has('peek'), log: [[e.timeStamp, t.clientX]] };
    if (caught) { cancelAnimationFrame(raf); v = 0; }
    // On the element itself: if a sync redraws the page mid-swipe, a removed element still hears its own touch.
    const n = e.target, off = () => { n.removeEventListener('touchmove', move); n.removeEventListener('touchend', up); n.removeEventListener('touchcancel', cancel); };
    const up = (ev) => { off(); finish(ev); }, cancel = () => { off(); if (g && g.lock) { v = 0; settle(0); } g = null; };
    n.addEventListener('touchmove', move, { passive: true }); n.addEventListener('touchend', up); n.addEventListener('touchcancel', cancel);
  }
  function move(e) {
    if (!g) return;
    const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.lock) {
      if (g.simple || Math.hypot(dx, dy) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) { g = null; return; }   // he is scrolling
      cancelAnimationFrame(raf); g.lock = true; g.x = t.clientX; g.x0 = x; begin();   // counts from here, so the page does not jump
    }
    g.log.push([e.timeStamp, t.clientX]); while (g.log.length > 2 && e.timeStamp - g.log[0][0] > 90) g.log.shift();
    const raw = clamp(g.x0 + t.clientX - g.x, -W, W), i = at();
    const open = raw < 0 ? i < tabs.length - 1 : i > 0;
    if (raw && open) neighbour(raw < 0 ? 1 : -1); else if (raw) drop();
    x = open ? raw : rubber(raw, W); paint();
  }
  function finish(e) {
    if (!g) return;
    const s = g, t = e.changedTouches[0]; g = null;
    if (s.simple) {
      const dx = t.clientX - s.x, dy = t.clientY - s.y;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8 || e.timeStamp - s.t > 900) return;
      const d = dx < 0 ? 1 : -1;
      if (has('peek')) { if (d > 0) $('peek-next').click(); return; }   // looking at the footage: swipe on to the next clip
      if (tabs[at() + d]) step(tabs[at() + d], d);
      return;
    }
    if (!s.lock) return;
    if (e.cancelable) e.preventDefault();   // a swipe is never also a tap
    const [t0, x0] = s.log[0], [t1, x1] = s.log[s.log.length - 1];
    v = t1 > t0 && e.timeStamp - t1 < 100 ? (x1 - x0) / (t1 - t0) : 0;   // held still before letting go: no throw
    settle(landing(x, v, W, at() > 0, at() < tabs.length - 1));
  }
  document.addEventListener('touchstart', start, { passive: true });

  new MutationObserver(rest).observe(nav, { attributes: true, subtree: true, attributeFilter: ['class'] });
  new ResizeObserver(() => { if (moving) end(); measure(); rest(); }).observe(nav);
  measure(); rest();
  return { stop() { if (moving) { g = null; end(); } } };
}
