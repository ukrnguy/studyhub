// Torque comes to the glass: a short scene for the few things worth it. He rolls from where he stands on the page until his
// face fills the screen, the page dims behind him, and he goes back to the same spot after.
//
// warning (neglect.js): he looks at you, blinks, and his two lenses hold the two numbers side by side, the way a comparison
//   microscope would. Another blink, his own eyes again, and he says where this leads, with one button.
// joke: he leans in too close, says the setup, waits a beat too long, and only then the punchline. No buttons; he leaves by himself.
// A tap moves the scene on; Escape or "Not now" ends it.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, k) => a + (b - a) * k;
const inOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const FACE = 1.05;   // his eyes' height in metres, as in torque.js

// How long a line stays before the next: enough to read it once, never a wait.
export const readMs = (t) => clamp(700 + String(t).split(/\s+/).length * 230, 1100, 4200);
// The two lenses for a warning: his time on the course, against where the time did go, or else the days that are left.
export function lenses(s) {
  const mine = [s.span, s.code, s.color], other = s.other ? [s.other.span, s.other.name, s.other.color] : [String(s.left), s.left === 1 ? 'day left' : 'days left', '#f3eadf'];
  return [mine, other];
}

export function closeUp(tq, { warning = null, joke = null, act = '', onSeen, onEnd } = {}) {
  const app = document.getElementById('app'), back = { host: tq.host, view: tq.view }, at = tq.screenPos();
  if (!at || !back.host) return null;
  const el = document.createElement('div'); el.id = 'tq-close'; el.tabIndex = -1;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', warning ? `Torque, about ${warning.code}` : 'Torque');
  el.innerHTML = '<div class="veil"></div><div class="tq-host"></div><div class="shade"></div><div class="words" aria-live="polite"></div><div class="go"></div>';
  app.appendChild(el); document.body.classList.add('tqclose');
  const words = el.querySelector('.words'), go = el.querySelector('.go'), focusWas = document.activeElement;
  const small = { x: at.x, y: at.y - FACE * at.ppu, ppu: at.ppu, k: 0, roll: 0 }, cam = { ...small };
  // eye to eye: his face fills the width of a phone; a joke comes closer than is polite, and a little crooked
  const near = () => { const w = innerWidth, h = innerHeight, p = Math.min(w * 1.45, h * 0.74); return joke ? { x: w * 0.5, y: h * 0.33, ppu: p * 1.22, k: 1, roll: -0.11 } : { x: w * 0.5, y: h * 0.31, ppu: p, k: 1, roll: 0 }; };
  tq.hush(); tq.closeCam(cam); tq.script({ ring: 0.25 }); tq.attach(el.querySelector('.tq-host'), 'close');
  let over = false, skip = null, raf = 0;
  const pause = (ms) => new Promise((r) => { const t = setTimeout(done, ms); function done() { clearTimeout(t); skip = null; r(); } skip = done; });   // a tap cuts it short
  const hold = (ms) => new Promise((r) => setTimeout(r, ms));                                                                                          // a blink is never cut
  function travel(to, ms) {
    const a = { ...cam }, t0 = performance.now(), grow = to.ppu > a.ppu;
    return new Promise((r) => {
      cancelAnimationFrame(raf);
      const step = (t) => {
        const k = clamp((t - t0) / ms, 0, 1), e = inOut(k);
        // size grows by ratio, so he seems to cover the distance at an even speed; a small sway keeps him on one wheel
        cam.ppu = a.ppu * (to.ppu / a.ppu) ** e; cam.x = lerp(a.x, to.x, e); cam.y = lerp(a.y, to.y, e); cam.k = lerp(a.k, to.k, e);
        cam.roll = lerp(a.roll, to.roll, e) + Math.sin(k * Math.PI * 2) * 0.035;
        tq.drive(0, k < 1 ? (grow ? 1 : 0.6) * cam.ppu * Math.sin(k * Math.PI) : 0);
        if (k < 1) raf = requestAnimationFrame(step); else r();
      };
      raf = requestAnimationFrame(step);
    });
  }
  const fit = () => { if (cam.k > 0.99) Object.assign(cam, near()); };
  const line = (text, cls = '') => { const p = document.createElement('p'); p.textContent = text; p.className = cls; words.appendChild(p); requestAnimationFrame(() => p.classList.add('in')); };
  const buttons = (html) => { go.innerHTML = html; go.classList.toggle('in', !!html); };
  const NOT_NOW = '<button type="button" data-close>Not now</button>';
  // shutters down, change what the lenses show, shutters up
  async function blink(face) { tq.script({ ...pose, open: 0 }); await hold(230); pose = face; if (!over) tq.script({ ...face, open: 0 }); await hold(120); if (!over) tq.script(face); }
  let pose = { open: 0.95, gx: 0, gy: 0, hx: 0, hy: 0, hz: 0, tilt: 0.22, ring: 1.1 };
  const calmFace = { open: 0.95, gx: 0, gy: 0, hx: 0, hy: 0, hz: 0, tilt: 0.22, ring: 0.7, glow: 1 };

  async function warn(s) {
    if (onSeen) onSeen();
    await pause(550); if (over) return;
    lenses(s).forEach((l, i) => tq.readout(i, ...l));
    await blink({ ...calmFace, open: 1, tilt: 0.02, ring: 1.3, read: 1 }); if (over) return;
    line(`Your last ${s.days} days.`, 'quiet'); await pause(2900); if (over) return;
    await blink({ ...calmFace, tilt: 0.42, open: 0.8, hx: 0.05, hz: 0.05 }); if (over) return;
    words.replaceChildren(); line(s.next, s.punch ? 'quiet' : 'hit');
    if (s.punch) { await pause(1300); if (over) return; line(s.punch, 'hit'); }
    await pause(900); if (over) return;
    buttons(act + NOT_NOW);
  }
  async function tell(parts) {
    if (onSeen) onSeen();
    const last = parts[parts.length - 1];
    for (const p of parts.slice(0, -1)) { line(p); await pause(readMs(p)); if (over) return; }
    tq.script(pose = { ...calmFace, tilt: 0, open: 0.62, hz: -0.02 });                         // the straight face
    await pause(650); if (over) return;
    await blink(pose); await pause(500); if (over) return;
    line(last, 'hit'); await hold(420); if (over) return;
    tq.script(pose = { ...calmFace, open: 0.9, smile: 0.8, tilt: 0.12, hz: 0.12, ring: 1.3, le: -1.9, re: -1.9 });
    await pause(readMs(last) + 1300);
    end();
  }
  // after the button: what came of it, said to his face
  async function reply(text, html = '', good = true) {
    if (over) return;
    if (skip) skip();
    buttons(''); words.replaceChildren(); line(text, 'hit');
    tq.script(pose = good ? { ...calmFace, smile: 0.7, tilt: 0.12, hx: 0.16 } : { ...calmFace, tilt: 0.4 });
    await hold(240); if (over) return;
    if (good) { tq.script(pose = { ...pose, hx: -0.04 }); await hold(220); if (over) return; tq.script(pose = { ...pose, hx: 0.03 }); }
    buttons(html + (good ? '' : NOT_NOW));
    if (good) { await pause(3600); end(); }
  }
  async function end() {
    if (over) return; over = true; if (skip) skip();
    el.classList.remove('on'); el.classList.add('off'); tq.script({ ring: 0.2 });
    await travel(small, 850);
    const b = back.host.isConnected ? back.host : null;
    tq.script(null); tq.closeCam(null); tq.drive(0, 0); tq.attach(b, b ? back.view : undefined);
    el.remove(); document.body.classList.remove('tqclose'); removeEventListener('resize', fit); removeEventListener('keydown', keys, true);
    if (focusWas && focusWas.isConnected && focusWas.focus) focusWas.focus({ preventScroll: true });
    if (onEnd) onEnd();
  }
  function keys(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); return; }
    if (e.key !== 'Tab') return;
    const b = [...go.querySelectorAll('button')]; e.preventDefault(); if (!b.length) return;
    b[(b.indexOf(document.activeElement) + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus();
  }
  addEventListener('keydown', keys, true); addEventListener('resize', fit);
  for (const n of ['touchstart', 'touchmove', 'pointerdown', 'pointermove', 'wheel']) el.addEventListener(n, (e) => { e.stopPropagation(); if (n === 'wheel' || n === 'touchmove') e.preventDefault(); }, { passive: false });   // the page under him stays put
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { e.stopPropagation(); return end(); }
    if (!e.target.closest('button, a') && skip) skip();
  });
  (async () => {
    el.focus({ preventScroll: true }); void el.offsetWidth; el.classList.add('on');
    await travel(near(), joke ? 950 : 1250); if (over) return;
    fit(); tq.script(pose);
    if (joke) await tell(joke); else await warn(warning);
  })();
  return { end, reply, get over() { return over; } };
}
