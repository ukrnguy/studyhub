// The tabs as one row of pages. A sideways swipe moves the page with the finger, 1:1; letting go hands the finger's
// speed to a spring that settles on this page or the next. The footage stays behind the pages and drifts a little, the
// marker in the tab bar travels with the finger, and a page that is still moving can be caught and turned around.
// A tap on the tab bar makes the same move by itself. Headlines travel slower than the panels and melt into each other.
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

const BUSY = ['ascent', 'fm', 'mt', 'focus', 'quiz', 'inbox', 'intro', 'film', 'attend'];
const BLOCKED = 'input,select,textarea,canvas:not(.tq-canvas):not(.tq-still),.tq-roam,.tq-home,[data-land],.chart,[contenteditable],#fm,#ascent,#inbox';
const NEAR = 40;      // px from the end where the page counts as arrived: a touch there lands it and is a normal touch
const LAG = 0.3;      // how much of the way the headlines stay behind the panels
const STEP = 50;      // ms: the longest step the spring takes, so one slow frame delays the page instead of making it jump

// tabs: names in order. current(): the open tab. page(tab): { hero, view } markup. show(tab): open it for real, at once.
// drawn(el): the neighbour is on the page, for what markup alone can't show.
// step(tab, dir): the simple change, used with reduced motion and on wide screens.
export function pager({ tabs, current, page, show, step, calm, drawn = () => {} }) {
  const $ = (id) => document.getElementById(id);
  const nav = document.querySelector('nav'), stage = $('stage'), app = $('app');
  const btns = tabs.map((t) => nav.querySelector(`button[data-tab="${t}"]`));
  const pill = document.createElement('i'); pill.className = 'nav-dot'; pill.setAttribute('aria-hidden', 'true'); nav.prepend(pill);
  const wide = window.matchMedia('(min-width: 900px) and (min-aspect-ratio: 1/1)');
  let x = 0, v = 0, dir = 0, ghost = null, atTop = true, raf = 0, moving = false, g = null, W = innerWidth;
  const at = () => tabs.indexOf(current());
  const heading = () => (ghost ? ghost.dataset.tab : null);
  let goal = 0;   // where the spring is taking x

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
    const k = Math.min(1, Math.abs(x) / W), old = $('hero-body').style;
    if (ghost) {
      ghost.style.translate = `${x + dir * W}px 0`; ghost.style.setProperty('--k', k.toFixed(3));
      const next = ghost.querySelector('#hero-body').style;
      next.translate = `${-(x + dir * W) * LAG}px 0`; next.opacity = clamp(k * 1.6 - 0.6, 0, 1).toFixed(3);
      old.translate = `${-x * LAG}px 0`; old.opacity = clamp(1 - k * 1.6, 0, 1).toFixed(3);
    } else old.translate = old.opacity = '';
    // The shade under the headline belongs to the picture: it holds still sideways and only follows the headline's height.
    if (atTop) { hero.style.setProperty('--sx', `${-x}px`); hero.style.setProperty('--sy', `${(ghost ? fall * k : 0).toFixed(1)}px`); }
    marker(ghost ? at() + (tabs.indexOf(heading()) - at()) * k : at() - x / W);
  }
  function begin() {
    if (moving) return;
    moving = true; W = innerWidth; atTop = scrollY < 4;
    document.body.classList.toggle('paged-low', !atTop); document.body.classList.add('paging');
  }
  function end() {
    cancelAnimationFrame(raf); raf = 0; drop(); x = v = goal = 0; paint(); moving = false;
    [$('hero'), app.querySelector(':scope > .sheet'), $('hero').querySelector('.topline')].forEach((n) => { n.style.translate = ''; });
    void app.offsetWidth;   // the new page's height is final before transitions come back
    document.body.classList.remove('paging', 'paged-low'); ['--sx', '--sy'].forEach((n) => $('hero').style.removeProperty(n));
    btns.forEach((b, i) => b.classList.toggle('on', i === at()));
  }
  function drop() { if (ghost) ghost.remove(); ghost = null; dir = 0; }

  // ---------- the page beside this one: same markup and styles, drawn once when the move starts ----------
  function neighbour(d, tab = tabs[at() + d]) {
    if (d === dir) return;
    drop();
    if (!tab) return;
    const m = page(tab);
    ghost = document.createElement('div'); ghost.className = 'pg'; ghost.dataset.tab = tab; ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
    ghost.innerHTML = `<header id="hero"><div id="hero-body">${m.hero}</div></header><div class="sheet"><main id="view">${m.view}</main></div>`;
    if (!atTop) ghost.firstChild.prepend($('hero').querySelector('.topline').cloneNode(true));
    if (!$('banner').hidden) ghost.lastChild.prepend($('banner').cloneNode(true));
    ghost.classList.toggle('shaded', !atTop);
    app.appendChild(ghost);   // last, so looking anything up by id still finds the real page first
    drawn(ghost); dir = d; fall = ghost.firstChild.offsetHeight - $('hero').offsetHeight;
  }

  // ---------- letting go ----------
  function settle(d) {
    g = null;
    const tab = d ? heading() : null;
    v = clamp(v, -4, 4); goal = tab ? -d * W : 0;
    btns.forEach((b) => b.classList.toggle('on', b.dataset.tab === (tab || current())));   // the bar answers at once
    cancelAnimationFrame(raf);
    let last = 0;
    const tick = (now) => {
      [x, v] = spring(x, v, goal, last ? Math.min(STEP, now - last) : 8); last = now;
      if (Math.abs(x - goal) < 0.5 && Math.abs(v) < 0.02) return land();
      paint(); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  // The real page takes the neighbour's place once nothing moves: drawing it takes a few frames, and nobody sees them here.
  function land() {
    const tab = goal ? heading() : null;
    if (tab) { atTop = true; x = 0; document.body.classList.remove('paged-low'); show(tab); }
    end();
  }
  // The same move without a finger, to any tab. False: not here (wide screen, reduced motion, a screen on top), change it plainly.
  function glide(tab) {
    if (calm || wide.matches || BUSY.some(has) || has('peek')) { if (moving) { g = null; end(); } return false; }
    if (moving && tab === (goal ? heading() : current())) return true;   // already on its way there
    g = null;
    if (moving && tab === current()) { settle(0); return true; }
    if (moving) { if (ghost && !goal) { v = 0; end(); } else land(); }
    if (tab === current()) return true;
    const d = Math.sign(tabs.indexOf(tab) - at());
    begin(); neighbour(d, tab); v = 0; paint(); settle(d);
    return true;
  }

  // ---------- the finger ----------
  // A drag that starts inside something that scrolls sideways belongs to that element, not to the pages.
  const sideScroll = (n) => { for (; n && n !== document.body; n = n.parentElement) { if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true; } return false; };
  const has = (k) => document.body.classList.contains(k);
  function start(e) {
    if (e.touches.length !== 1) { if (g && g.lock && moving) { v = 0; settle(0); } g = null; return; }
    if (BUSY.some(has)) return;
    const t = e.touches[0];
    if (moving && nav.contains(e.target)) return;   // another tab, picked before this one has arrived
    if (moving && !g && Math.abs(x - goal) < NEAR) land();
    const caught = !!ghost, under = e.target.isConnected ? e.target : document.elementFromPoint(t.clientX, t.clientY) || app;
    if (!caught && (under.closest(BLOCKED) || sideScroll(under))) return;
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
  return { glide };
}
