// Ascent engine: canvas renderer, HUD (telemetry + combo juice), effects and the answer pad.
// The scene pack (e.g. rocket.js) supplies the look; core.js supplies the rules. This module never
// writes to Firestore: results leave only through onSave / onExit.
import { setTex, texReady, visLen } from './tex.js';
import { worldAt, worldIndex, LEG, distParts, bigNumber, surge, offersBet, betResult, isDue, altKm, fmtKm, newRun, answer, pickNext, grade, shuffleOptions, cardSeconds, maxTier, promptOf, deckStats, recallSeconds, flashSeconds, thrustFor, FALL, TOP_BOX, TILE_PUSH } from './core.js';
import { buildOf, buildSeconds } from './tiles.js';
import { makeSound } from './sound.js';

const TAU = Math.PI * 2, CAP = 250, SMOKE_CAP = 96, LIFT_MS = 2400, LIFT_P = .035;
const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
const lerp = (a, b, t) => a + (b - a) * t;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const inOut = k => k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
const outCubic = k => 1 - (1 - k) ** 3;
const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
const lowerName = n => n.split(' ').map(s => /^[A-Z]{2,}$/.test(s) ? s : s.toLowerCase()).join(' ');
const VEL = [[0, 0], [.035, .4], [.1, 1.7], [.26, 3.6], [.4, 7.66], [.6, 10.2], [.8, 1.1], [.9, 3.4], [1, 5.6]];
const velAt = q => { for (let i = 1; i < VEL.length; i++) if (q <= VEL[i][0]) return lerp(VEL[i - 1][1], VEL[i][1], ss(VEL[i - 1][0], VEL[i][0], q)); return lerp(5.6, 17, ss(1, 1.6, q)); };
const FTL = 1.62, lightAt = q => 10 ** ((q - FTL) * 3); // past Neptune only a story can fly this fast, so it reads in multiples of light speed
const compact = distParts;

function seeded(s) { return () => (s = s * 16807 % 2147483647) / 2147483647; }
function spriteCanvas(size, dpr, paint) {
  const c = document.createElement('canvas'); c.width = c.height = Math.ceil(size * dpr);
  const x = c.getContext('2d'); x.scale(dpr, dpr); paint(x, size); return c;
}
function radial(x, px, py, r, stops) {
  const g = x.createRadialGradient(px, py, 0, px, py, r); stops.forEach(([o, c]) => g.addColorStop(o, c));
  x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill();
}

export function playAscent({ root, pack, cards = [], boxes = {}, best = 0, reduced = false,
  onSave = () => {}, onExit = () => {}, debug = null, rnd = Math.random }) {
  const el = document.createElement('div');
  el.className = 'asc' + (reduced ? ' asc-reduced' : '');
  el.innerHTML = `<canvas class="asc-cv" aria-hidden="true"></canvas><div class="asc-safe" aria-hidden="true"></div>
<button type="button" class="asc-close" aria-label="Close"><span aria-hidden="true">×</span></button>
<button type="button" class="asc-snd"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path class="w" d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/><path class="x" d="M16 9.5l5 5M21 9.5l-5 5"/></svg></button>
<button type="button" class="asc-land" data-l="End flight" hidden>Land and save</button>
<div class="asc-msgs" aria-live="polite"><p class="asc-warn">Engine stall. One more miss and you crash.</p><p class="asc-toast"></p></div>
<div class="asc-padui"><p class="asc-kicker">Ascent · <span></span></p><p class="asc-best"></p>
<p class="asc-hint"></p>
<button type="button" class="asc-go" data-l="All systems ready">Begin ascent</button><p class="asc-credit">Planet maps: NASA, JPL, USGS, B. Jónsson, J. Hastings-Trew</p></div>
<section class="asc-report asc-bet off" aria-labelledby="asc-bh" inert><p class="asc-kicker">The bet</p><h2 id="asc-bh"></h2><p class="asc-rsub"></p>
<div class="asc-ract"><button type="button" class="asc-go asc-take" data-l="All or nothing">Take the bet</button><button type="button" class="asc-pass" data-l="Normal card">Play safe</button></div></section>
<section class="asc-report asc-flight off" aria-labelledby="asc-rh" inert><p class="asc-kicker">Flight report</p><h2 id="asc-rh"></h2><p class="asc-rsub"></p>
<div class="asc-miss"><p>Worth another look</p><ul></ul></div>
<div class="asc-ract"><button type="button" class="asc-go asc-again" data-l="Next flight">Fly again</button><button type="button" class="asc-done" data-l="Back to Today">Done</button></div></section>
<section class="asc-card off" aria-label="Question" inert><div class="asc-lit"></div><div class="asc-bar"><i></i></div>
<p class="asc-set"></p><p class="asc-ask"></p><p class="asc-q"></p><div class="asc-stage"><div class="asc-opts"></div><div class="asc-build" hidden><p class="asc-line" data-l="Build the answer"><span></span></p><button type="button" class="asc-undo" data-l="Last piece">Undo</button><div class="asc-tray"></div><p class="asc-ans" data-l="Answer"><span></span></p></div><div class="asc-recall"><button type="button" class="asc-go asc-ign" data-l="I know it">Ignite</button><button type="button" class="asc-show" data-l="Not sure">Show options</button></div></div><p class="asc-why"></p><p class="asc-next">Tap anywhere to continue</p></section>`;
  const $ = s => el.querySelector(s);
  const cv = $('.asc-cv'), ctx = cv.getContext('2d'), safeEl = $('.asc-safe');
  const landBtn = $('.asc-land'), warnEl = $('.asc-warn'), toastEl = $('.asc-toast'), padUI = $('.asc-padui');
  const goBtn = $('.asc-go'), litEl = $('.asc-lit'), cardEl = $('.asc-card'), barEl = $('.asc-bar i'), setEl = $('.asc-set'), askEl = $('.asc-ask');
  const qEl = $('.asc-q'), optsEl = $('.asc-opts'), buildEl = $('.asc-build'), lineEl = $('.asc-line'), trayEl = $('.asc-tray'), undoBtn = $('.asc-undo'), ansEl = $('.asc-ans'), whyEl = $('.asc-why'), nextEl = $('.asc-next');
  const recEl = $('.asc-recall'), ignBtn = $('.asc-ign'), showBtn = $('.asc-show'), sndBtn = $('.asc-snd'), snd = makeSound();
  const repEl = $('.asc-flight'), betEl = $('.asc-bet');
  $('.asc-kicker span').textContent = pack.title || '';
  root.append(el);

  let W = 0, H = 0, dpr = 1, sat = 0, sab = 0, sal = 0, sar = 0, hs = 1, U = 1;
  let gt = 0, last = performance.now(), raf = 0, paused = document.hidden, dead = false, hudReady = false;
  let phase = 'pad', run = newRun(), q = 0, tw = null, vel = 0, liftT0 = 0, arms = 0, landing = false;
  let card = null, cardT0 = 0, locked = true, recent = [], forced = null, hold = false, limit = cardSeconds(0), peakKm = 0, scored = false, waiting = false, readyAt = 0, creepOn = false, creepLeft = 0;
  let boost = 0, thrS = 0, shakeA = 0, flash = 0, popT = -1e9, hide = false, hudA = 0, sink = 0;
  let msShown = 0, toastUntil = 0, whyUntil = 0, starShift = 0, flyY = 0, shift = 0, panelH = 250, padH = 170;
  let emitAcc = 0, spr = null, comboC = null, rx = 0, ry = 0, rh = 120;
  let fade = { a: 0, from: 0, to: 0, t0: 0, dur: 1 };
  let thrust = 1, flown = 0, right = 0, up = 0, missed = new Map(), startBest = best;
  let pace = 16, lite = false, askedAt = 0, tn = [190, 206, 232], tnShown = '', stage = 'recall', lit = false, fresh = false, build = null, picks = [], burn = 0, heat = 0, roll = .5, spin = 0, kick = 0, kickV = 0, punch = 0, charge = 0; // Ignite, and how the rocket moves with it
  let seed = 1, reel = null, betting = false, betFor = 0, betsMade = new Set(), rare = 0, top = 0;
  const world = i => worldAt(i, seed); // this flight, for the report
  const timers = [], parts = [], rings = [], floats = [], vr = seeded(4242);
  const canPlay = !!pickNext(cards, boxes, [], () => 0);
  const stars = [[120, .35, 1, .22], [55, .7, 1.5, .55], [18, 1.2, 2.3, 1]].flatMap(([n, a, b, sp], li) =>
    Array.from({ length: n }, () => ({ x: vr(), y: vr(), s: lerp(a, b, vr()), sp, li, ph: vr() * TAU, c: vr() < .12 ? '#ffe4c8' : vr() < .2 ? '#cfe0ff' : '#ffffff' })));
  const layers = (pack.layers || []).map(L => { const o = { ...L, im: new Image(), ok: false }; o.im.onload = () => { o.ok = true; }; o.im.src = L.src; return o; });

  // ---------- sprites, sizing ----------
  function buildSprites() {
    const puff = (lit, shade, seed) => spriteCanvas(64, dpr, (x, S) => {
      const r = seeded(seed);
      for (let i = 0; i < 7; i++) { const a = r() * TAU, d = r() * 11, px = S / 2 + Math.cos(a) * d, py = S / 2 + Math.sin(a) * d, rr = 12 + r() * 9;
        radial(x, px + 2, py + 3, rr, [[0, `rgba(${shade},.55)`], [1, `rgba(${shade},0)`]]);
        radial(x, px - 1, py - 2, rr * .9, [[0, `rgba(${lit},.8)`], [.6, `rgba(${lit},.35)`], [1, `rgba(${lit},0)`]]); }
    });
    const glow = stops => spriteCanvas(64, dpr, (x, S) => radial(x, S / 2, S / 2, S / 2, stops));
    spr = { dpr, smoke: puff('238,234,228', '150,150,158', 3), dark: puff('92,88,86', '30,28,28', 8),
      hot: glow([[0, 'rgba(255,255,235,1)'], [.3, 'rgba(255,220,140,.8)'], [1, 'rgba(255,140,50,0)']]),
      fire: glow([[0, 'rgba(255,190,90,.9)'], [.4, 'rgba(240,90,30,.5)'], [1, 'rgba(160,40,20,0)']]) };
  }
  function fit() {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const nd = Math.min(window.devicePixelRatio || 1, 2), pw = Math.round(r.width * nd), ph = Math.round(r.height * nd);
    const moved = r.width !== W || r.height !== H || nd !== dpr;
    W = r.width; H = r.height; dpr = nd;
    // assigning cv.width/height (even to the same value) clears the canvas, and a resize callback runs
    // between the rAF draw and paint, so only touch them when the pixel size really changed
    if (cv.width !== pw) cv.width = pw;
    if (cv.height !== ph) cv.height = ph;
    const cs = getComputedStyle(safeEl);
    [sat, sar, sab, sal] = ['Top', 'Right', 'Bottom', 'Left'].map(k => parseFloat(cs['padding' + k]) || 0);
    hs = W >= 720 && H >= 560 ? 1.4 : 1; U = Math.min(W, 560) / 360; rh = cl(H * (hs > 1 ? .28 : .25), 120, 260);
    if (!spr || spr.dpr !== dpr) buildSprites();
    if (!flyY) flyY = H * .4;
    if (moved) { comboC = null; if (phase === 'pad') pack.prewarm?.({ W, H, dpr }); }
  }
  const ro = new ResizeObserver(() => { fit(); panelH = cardEl.offsetHeight || panelH; padH = padUI.offsetHeight || padH; el.style.setProperty('--asc-low', `${(phase === 'pad' ? padH + 28 : panelH + 10) + 10}px`); });
  ro.observe(el); ro.observe(cardEl); ro.observe(padUI);

  // ---------- clock ----------
  const CREEP_RATE = .0004, CREEP_MAX = .006; // after a right answer the rocket keeps climbing slowly while you review (p per second, and the most it adds per card)
  const after = (ms, fn) => timers.push({ at: gt + ms, fn });
  function wait(minMs, creep) { waiting = true; readyAt = gt + minMs; creepOn = creep; creepLeft = CREEP_MAX; nextEl.classList.add('on'); }
  function proceed() {
    if (!waiting || gt < readyAt || phase !== 'fly' || landing || dead) return;
    waiting = false; creepOn = false; nextEl.classList.remove('on');
    if (betFor) offer(); else ask();
  }
  const climbTo = (p, dur, ease = inOut) => { tw = { from: q, to: p, t0: gt, dur, ease }; };
  const fadeTo = (to, dur) => { fade = { a: fade.a, from: fade.a, to, t0: gt, dur }; };
  function onVis() {
    paused = document.hidden; last = performance.now(); snd.pause(paused);
    if (document.hidden && phase !== 'pad' && !landing) saveBest(); // the OS may kill a backgrounded PWA; the run itself carries on
  }
  document.addEventListener('visibilitychange', onVis);
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (waiting && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); proceed(); return; }
    if (!locked && stage === 'recall' && (e.key === ' ' || e.key === 'Enter') && !e.target.closest?.('button')) { e.preventDefault(); if (!e.repeat) ignite(); return; }
    const i = '1234'.indexOf(e.key);
    if (build && !locked && stage === 'pick') { // 1 to 9, then 0, for the pieces in the order they lie there
      const b = e.key === 'Backspace' ? undoBtn : trayEl.children['1234567890'.indexOf(e.key)];
      if (b) { e.preventDefault(); if (!e.repeat) b.click(); } return;
    }
    if (i >= 0 && !locked && stage === 'pick' && optsEl.children[i]) { e.preventDefault(); optsEl.children[i].click(); }
  }
  window.addEventListener('keydown', onKey);
  let fontTimer = setTimeout(() => { hudReady = true; }, 1500);
  (document.fonts?.load ? Promise.all([document.fonts.load(`700 30px ${FONT}`), document.fonts.load(`500 14px ${FONT}`)]) : Promise.resolve())
    .catch(() => {}).then(() => { if (dead) return; hudReady = true; comboC = null; pack.fontsReady?.(); });

  // ---------- DOM state ----------
  function showCard(on) { cardEl.classList.toggle('off', !on); cardEl.inert = !on; }
  function padView() {
    padUI.classList.remove('off'); padUI.inert = false;
    $('.asc-best').textContent = best > 0 ? `Best ${fmtKm(best)}` : 'No best yet';
    const st = deckStats(cards, boxes, Date.now()), goal = 'Know the answer? Ignite, then find it. Two misses in a row and you crash.';
    $('.asc-hint').textContent = !canPlay ? 'No cards yet for this mode' : st.due ? `${goal} ${st.due === 1 ? '1 card is' : `${st.due} cards are`} due.` : goal;
    goBtn.disabled = !canPlay;
    if (W) pack.prewarm?.({ W, H, dpr });
  }
  function toast(msg, ms) {
    if (Array.isArray(msg)) { const b = document.createElement('b'); b.textContent = msg[0]; toastEl.replaceChildren(b, ` · ${msg[1]}`); }
    else toastEl.textContent = msg;
    toastEl.classList.add('on'); toastUntil = gt + ms;
  }

  // ---------- flow ----------
  function begin() {
    if (phase !== 'pad' || !canPlay) return;
    snd.start(); snd.play('ignite');
    seed = Math.floor(rnd() * 2147483647) + 1; pack.newFlight?.(seed);
    phase = 'lift'; liftT0 = gt; padUI.classList.add('off'); padUI.inert = true;
    el.style.setProperty('--asc-low', `${panelH + 20}px`);
    after(LIFT_MS * .36, () => climbTo(LIFT_P, LIFT_MS * .64));
    after(LIFT_MS, () => { phase = 'fly'; run = { ...run, p: Math.max(run.p, LIFT_P) }; landBtn.hidden = false; texReady().then(ask); });
  }
  function ask() {
    if (dead || phase !== 'fly' || landing) return;
    const c = forced || pickNext(cards, boxes, recent, rnd, maxTier(run.ms)); forced = null;
    if (!c) { land(); return; }
    card = c; setEl.textContent = betting ? `The bet: ${world(run.ms + 1).hidden ? 'an unknown world' : world(run.ms + 1).n}` : c.set || ''; cardEl.classList.toggle('bet', betting); { const pr = promptOf(c); askEl.textContent = pr.ask; askEl.hidden = !pr.ask; setTex(qEl, pr.expr); qEl.classList.toggle('long', visLen(pr.expr) > 30); }
    whyEl.textContent = ''; whyEl.classList.remove('on');
    // a card in the top box has no options: its answer is built from pieces
    build = (boxes[c.id] || {}).b >= TOP_BOX ? buildOf(c, cards, rnd) : null; picks = [];
    cardEl.classList.toggle('build', !!build); buildEl.hidden = !build; optsEl.hidden = !!build;
    if (build && !betting) setEl.textContent = `Mastered${c.set ? ` · ${c.set}` : ''}`;
    showBtn.textContent = build ? 'Show pieces' : 'Show options';
    if (build) layBuild();
    const choices = build ? [] : shuffleOptions(c, rnd);
    optsEl.classList.toggle('wide', choices.some(o => visLen(o) > 14));
    optsEl.replaceChildren(...choices.map((o, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'asc-opt'; b.dataset.v = o; b.dataset.l = 'ABCDEF'[i]; setTex(b, o);
      b.addEventListener('click', () => resolve(b, o === c.answer)); return b;
    }));
    { const b = boxes[c.id]; fresh = !b || !b.seen; }
    stage = 'recall'; lit = false; limit = recallSeconds(run.ms); optsEl.inert = buildEl.inert = true; recEl.inert = false; showBtn.hidden = betting;
    cardEl.classList.add('recall'); cardEl.classList.toggle('free', fresh); if (fresh && !betting) setEl.textContent = `New card${c.set ? ` · ${c.set}` : ''}`;
    showCard(true); cardEl.classList.remove('fresh'); void cardEl.offsetWidth; cardEl.classList.add('fresh');
    cardT0 = gt; askedAt = performance.now(); locked = false; whyUntil = 0; waiting = false; creepOn = false; nextEl.classList.remove('on'); optsEl.classList.remove('done');
  }
  function layBuild() {
    buildEl.className = 'asc-build'; 
    trayEl.replaceChildren(...build.tiles.map(t => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'asc-tile'; b.dataset.v = t.v; b.classList.toggle('script', /^[₀-₉⁰¹²³⁴-⁹⁺⁻]+$/.test(t.v)); setTex(b, t.face);
      b.addEventListener('click', () => place(t.v)); return b;
    }));
    trayEl.classList.toggle('small', build.tiles.some(t => visLen(t.face) > 6));
    const cols = n => trayEl.style.setProperty('--n', n); let n = 5; // as many to a row as fit, without leaving one alone on the last row
    for (; n > 1; n--) { cols(n); if (![...trayEl.children].some(b => b.scrollWidth > b.clientWidth + 1)) break; }
    const rows = Math.ceil(build.tiles.length / n); while (Math.ceil(build.tiles.length / (n - 1)) === rows) n--; cols(n);
    setTex(ansEl.firstChild, card.answer); lineEl.classList.toggle('long', build.slots > 4); drawLine();
  }
  function drawLine(done) {
    const out = lineEl.firstChild, tex = build.text(picks);
    if (tex) setTex(out, done ? tex.replace(/^\$\+/, '$') : tex); // a plus in front is a piece to choose, not something one writes
    else out.replaceChildren(...Array.from({ length: build.slots }, (_, i) => { const g = document.createElement(i < picks.length ? 'span' : 'i'); g.textContent = picks[i] ?? ''; g.classList.toggle('at', i === picks.length); return g; }));
    lineEl.classList.toggle('words', build.words); undoBtn.classList.toggle('on', picks.length > 0 && !done);
  }
  function place(v) { // the last gap filled is the answer given
    if (locked || !build || stage !== 'pick' || picks.length >= build.slots) return;
    picks.push(v); snd.play('tick', picks.length / build.slots); drawLine(); if (!reduced) kickV -= 26 * U;
    if (picks.length === build.slots) resolve(null, build.right(picks));
  }
  function undo() { if (!locked && build && picks.length) { picks.pop(); drawLine(); } }
  // The first half of a card is only the question. Igniting says "I have it": the options flash up and more is at stake.
  function reveal(ignited) {
    if (locked || !card || stage !== 'recall' || performance.now() - askedAt < 250) return false; // a tap meant for the last card does not count
    stage = 'pick'; lit = ignited; thrust = thrustFor(ignited, fresh, (gt - cardT0) / 1000, limit) * (build && ignited ? TILE_PUSH : 1);
    limit = build ? buildSeconds(build.slots) : ignited ? flashSeconds([...optsEl.children].reduce((n, b) => n + visLen(b.dataset.v), 0)) : cardSeconds(run.ms);
    cardT0 = gt; optsEl.inert = buildEl.inert = false; recEl.inert = true; cardEl.classList.remove('recall'); cardEl.classList.toggle('free', fresh && !ignited);
    (build ? trayEl : optsEl).querySelector('button').focus({ preventScroll: true });
    return true;
  }
  function ignite() {
    if (!reveal(true)) return;
    snd.play('ignite'); burn = 1; kickV = -190 * U; spin += 1.6;
    if (!reduced) { shakeA = 8; punch = 1; flash = Math.max(flash, .16); }
    try { navigator.vibrate?.(25); } catch { /* not supported */ }
    rings.push({ r: rh * .1, v: 420, l: 1, d: 2, c: heat > .5 ? '170,200,255' : '255,220,170', w: 4, y: rh * .55, f: .3 });
    for (let i = 0; i < 26; i++) { const a = Math.PI * (.5 + (vr() - .5) * .8), sp = 200 + vr() * 380; spawn({ k: 'spark', x: rx, y: ry + rh * .55, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l: 1, d: 1.7 + vr(), s: 1 + vr() * 1.3, dr: 1.6, c: '255,214,150' }); }
  }
  function show() { if (reveal(false)) snd.play('options'); }
  function resolve(btn, ok) {
    if (locked || !card) return; locked = true;
    const box = boxes[card.id], was = (box || { b: 1 }).b, wager = betting; betting = false;
    const luck = ok && lit && !wager && (!box || !box.seen || isDue(box, Date.now())) ? surge(rnd) : 0; // only cards worth asking can set one off
    const res = wager ? betResult(run, ok) : answer(run, ok, Math.min(limit, (gt - cardT0) / 1000), gt, limit, luck || 1, { sf: thrust, fall: lit ? FALL : 0 });
    const lost = run.p - res.run.p; run = res.run; boxes = grade(boxes, card.id, ok, Date.now(), lit); flown++;
    if (ok) { right++; if (boxes[card.id].b > was) up++; } else missed.set(card.id, card);
    recent = [card.id, ...recent].slice(0, 10);
    optsEl.classList.add('done'); for (const b of optsEl.children) { b.setAttribute('aria-disabled', 'true'); b.tabIndex = -1; if (b.dataset.v === card.answer) b.classList.add('ok'); }
    if (btn && !ok) btn.classList.add('no');
    if (build) { drawLine(true); buildEl.classList.add('done', ok ? 'ok' : 'no'); buildEl.inert = true; }
    if (ok) {
      try { navigator.vibrate?.(15); } catch { /* not supported */ }
      scored = true; peakKm = Math.max(peakKm, altKm(run.p)); // the run's peak survives a later crash
      const far = worldIndex(run.p); if (far > top) { for (let i = top + 1; i <= far; i++) if (world(i).rare) rare++; top = far; }
      for (const i of res.crossed) if (offersBet(i) && !betsMade.has(i)) betFor = i;
      const go = () => { snd.play(luck ? 'surge' : 'right', luck || run.combo); correctFx(res.gainKm, luck); climbTo(run.p, luck === 'warp' || wager ? 2300 : luck ? 1500 : 1050); };
      if (luck) { // the reel spins first, and the climb follows what it lands on
        const spin = reduced ? 0 : 900; burn = Math.max(burn, .5); reel = { t0: gt, spin, x: luck }; for (let i = 1; i <= 17 && spin; i++) after(spin * (1 - Math.cbrt(1 - i / 17)), () => snd.play('tick', i / 17));
        after(spin, () => { go(); burst(luck === 'warp' ? 60 : 30, 1.4); if (!reduced) { flash = luck === 'warp' ? .8 : .3; shakeA = luck === 'warp' ? 11 : 7; } try { navigator.vibrate?.(luck === 'warp' ? [30, 40, 30, 40, 90] : [20, 40, 45]); } catch { /* not supported */ } });
        whyEl.textContent = 'Why: ' + card.why; whyEl.classList.add('on'); wait(spin + 700, false); return;
      }
      go();
      whyEl.textContent = 'Why: ' + card.why; whyEl.classList.add('on'); wait(450, true); return;
    }
    whyEl.textContent = 'Why: ' + card.why; whyEl.classList.add('on'); whyUntil = 0; // stays until you tap
    if (res.crash) { betFor = 0; crash(wager); return; }
    snd.play('wrong'); burn = 0; if (lost > 0) { climbTo(run.p, 1000); kickV = 120 * U; floats.push({ s: 'Flameout', t0: gt, bad: 1 }); }
    if (!reduced) shakeA = lit ? 7 : 3;
    wait(Math.max(600, run.stallUntil - gt), false);
  }
  function crash(lost) {
    const back = world(run.ms);
    hide = true; burn = 0; snd.play('crash'); explode(rx, ry); toast(`${lost ? 'Bet lost' : 'Crashed'}. Back to ${run.ms < 6 ? lowerName(back.n) : back.n}.`, 2800);
    after(1260, () => fadeTo(.85, 240));
    after(1520, () => { q = run.p; tw = null; vel = 0; msShown = run.ms; for (let i = parts.length - 1; i >= 0; i--) if (parts[i].w) parts.splice(i, 1); fadeTo(0, 420); });
    after(1600, () => { hide = false; rings.push({ r: rh * .2, v: 160, l: 1, d: 1.6, c: '143,211,255', w: 2 }); });
    wait(2150, false);
  }
  function saveBest() { // best = the run's peak, counted only once a card has been answered right
    if (scored) best = Math.max(best, peakKm);
    try { onSave(best, boxes); } catch (e) { console.error(e); }
  }
  function land() {
    if (phase !== 'fly' || landing) return;
    const rep = flown ? { peakKm, flown, right, up, missed: [...missed.values()], rare, place: world(top), record: peakKm > startBest } : null;
    landing = true; locked = true; waiting = false; creepOn = false; saveBest();
    showCard(false); landBtn.hidden = true; timers.length = 0; fadeTo(1, 420);
    after(460, () => {
      phase = 'pad'; run = newRun(); q = 0; tw = null; vel = 0; arms = 0; msShown = 0; card = null; hide = false; hudA = 0; peakKm = 0; scored = false;
      parts.length = rings.length = floats.length = 0; landing = false;
      flown = right = up = 0; missed = new Map(); startBest = best; burn = heat = charge = kick = kickV = 0; reel = null; betting = false; betFor = 0; betsMade = new Set(); rare = 0; top = 0; closeBet();
      padView(); if (rep) report(rep); fadeTo(0, 520);
      el.style.setProperty('--asc-low', `${padH + 38}px`);
    });
  }
  function report(r) {
    padUI.classList.add('off'); padUI.inert = true; toastEl.classList.remove('on'); toastUntil = 0;
    repEl.querySelector('.asc-kicker').textContent = r.record ? 'New best' : 'Flight report';
    $('#asc-rh').textContent = r.place.hidden || r.place.f ? r.place.n : fmtKm(r.peakKm);
    const bits = [...(r.place.f ? [fmtKm(r.peakKm)] : []), `${r.right} of ${r.flown} right`];
    if (r.rare) bits.push(`${r.rare} rare ${r.rare === 1 ? 'find' : 'finds'}`);
    if (r.up) bits.push(`${r.up} ${r.up === 1 ? 'card' : 'cards'} moved up`);
    repEl.querySelector('.asc-rsub').textContent = bits.join(' · ');
    $('.asc-miss').hidden = !r.missed.length;
    $('.asc-miss ul').replaceChildren(...r.missed.slice(-4).map(c => { // what he got wrong, with the right answer
      const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b'), pr = promptOf(c);
      setTex(a, pr.expr); setTex(b, c.answer); li.append(a, b); li.classList.toggle('tall', visLen(pr.expr) + visLen(c.answer) > 26); return li;
    }));
    repEl.classList.remove('off'); repEl.inert = false; $('.asc-again').focus({ preventScroll: true });
  }
  const closeReport = () => { repEl.classList.add('off'); repEl.inert = true; };
  function offer() { // a pause with a choice: nothing is at stake until he takes it
    const i = betFor, next = world(i + 1), back = world(i - 1); betFor = 0; betsMade.add(i);
    if (run.ms !== i) { ask(); return; }
    showCard(false); $('#asc-bh').textContent = next.hidden ? 'One card for an unknown world?' : `One card for ${next.n}?`;
    betEl.querySelector('.asc-rsub').textContent = `Right: you jump straight there. Wrong: you fall back to ${i - 1 < 6 ? lowerName(back.n) : back.n}.`;
    betEl.classList.remove('off'); betEl.inert = false; betEl.querySelector('.asc-take').focus({ preventScroll: true });
  }
  const closeBet = () => { betEl.classList.add('off'); betEl.inert = true; };
  const choose = take => { if (betEl.inert || landing) return; closeBet(); betting = take; ask(); };
  function milestone(i) {
    const m = world(i); if (!m.f) return;
    snd.play('world'); toast([m.n, m.f], m.rare ? 4500 : 3000); if (m.rare) burst(40, 1.6);
    if (!reduced) flash = .55;
    rings.push({ r: 10, v: 560, l: 1, d: .9, c: '255,250,240', w: 4 });
    burst(26, 1.3);
  }

  // ---------- effects ----------
  const spawn = p => { if (parts.length < CAP) parts.push(p); };
  function burst(n, k = 1) {
    for (let i = 0; i < n; i++) { const a = vr() * TAU, sp = (120 + vr() * 200) * k;
      spawn({ k: 'spark', x: rx, y: ry + (vr() - .5) * rh * .3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l: 1, d: 1.1 + vr() * .7, s: 1.4 + vr() * 1.4, dr: 2, c: vr() < .55 ? '255,214,150' : '160,220,255' }); }
  }
  function correctFx(gain, luck) {
    boost = 1; if (lit) { burn = 1; kickV = -150 * U; } if (!reduced) { shakeA = lit ? 7 : 4; punch = Math.max(punch, lit ? 1 : .4); }
    spin += luck ? 11 : lit ? 3 : 1; // a surge sends it into a barrel roll
    if (run.combo >= 2) popT = gt;
    rings.push({ r: rh * .14, v: 300, l: 1, d: 1.5, c: '255,208,138', w: 3.5 }, { r: rh * .1, v: 190, l: 1, d: 1.2, c: '143,211,255', w: 2 });
    burst(22);
    if (gain > 0) { const [n, u] = compact(gain); floats.push({ s: `+${n} ${u.toLowerCase()}`, t0: gt }); }
  }
  function explode(x, y) {
    for (let i = 0; i < 30; i++) { const a = vr() * TAU, sp = 20 + vr() * 190; spawn({ k: 'fire', x: x + (vr() - .5) * rh * .2, y: y + (vr() - .5) * rh * .5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l: 1, d: .65 + vr() * .5, s: 6 + vr() * 12, g: 30, dr: 2.6 }); }
    for (let i = 0; i < 12; i++) { const a = vr() * TAU, sp = 90 + vr() * 200; spawn({ k: 'debris', x, y: y + (vr() - .5) * rh * .4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, l: 1, d: .55, s: 2 + vr() * 4, dr: .6, grav: 1, rot: vr() * 6, spin: (vr() - .5) * 14 }); }
    for (let i = 0; i < 28; i++) { const a = vr() * TAU, sp = 160 + vr() * 280; spawn({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l: 1, d: 1 + vr() * .7, s: 1.2 + vr(), dr: 1.6, c: '255,200,120', grav: 1 }); }
    for (let i = 0; i < 22; i++) { const a = vr() * TAU, sp = 20 + vr() * 90; spawn({ k: 'dark', x: x + (vr() - .5) * rh * .2, y: y + (vr() - .5) * rh * .4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l: 1, d: .34, s: 12 + vr() * 14, g: 36, dr: 1.2, a: .85 }); }
    rings.push({ r: 8, v: 430, l: 1, d: 1.4, c: '255,190,120', w: 5 }, { r: 4, v: 260, l: 1, d: 1, c: '255,255,240', w: 3 });
    if (!reduced) { flash = .35; shakeA = 9; }
  }
  function emit(dt, ny, groundY, thr, stalled) {
    let smoke = 0; for (const p of parts) if (p.k === 'smoke' || p.k === 'dark') smoke++;
    const L = (gt - liftT0) / LIFT_MS, add = (rate, make) => { emitAcc += rate * dt; while (emitAcc >= 1) { emitAcc--; if (smoke++ < SMOKE_CAP) spawn(make()); } };
    const atPad = phase === 'lift' ? L > .05 && L < .92 : phase === 'fly' && q < .012 && !hide;
    if (atPad) add(phase === 'lift' ? 60 : 16, () => { const side = vr() < .5 ? -1 : 1;
      return { k: 'smoke', x: rx + side * vr() * rh * .1, y: groundY - rh * .02, vx: side * (90 + vr() * 230) * U, vy: -vr() * 26, l: 1, d: .3 + vr() * .12, s: 10 + vr() * 10, g: (34 + vr() * 30) * U, dr: 1.1, a: .75, w: 1 }; });
    else if (phase === 'lift' && L > .36 && q < .05) add(26, () => ({ k: 'smoke', x: rx + (vr() - .5) * rh * .1, y: ny, vx: (vr() - .5) * 60, vy: 40 + vr() * 50, l: 1, d: .45, s: 8 + vr() * 6, g: 26, dr: .8, a: .6, w: 1 }));
    else if (stalled && !hide) add(14, () => ({ k: 'dark', x: rx + (vr() - .5) * 8, y: ny, vx: (vr() - .5) * 40, vy: 40 + vr() * 20, l: 1, d: .8, s: 5 + vr() * 5, g: 22, dr: 1, a: .55 }));
    else if (phase === 'fly' && !hide && thr > .1 && q < .14) add(24, () => ({ k: 'smoke', x: rx + (vr() - .5) * 10, y: ny + rh * (.5 + .3 * burn), vx: (vr() - .5) * 34, vy: 90 + vr() * 60, l: 1, d: .6, s: 7 + vr() * 5, g: 26, dr: .6, a: .35 * (1 - ss(.06, .14, q)), w: 1 }));
    else if (phase === 'fly' && !hide && thr > .3 && !reduced) add(10 + 70 * burn + 14 * heat, () => ({ k: 'spark', x: rx + (vr() - .5) * rh * .1, y: ny + rh * (.1 + vr() * .5), vx: (vr() - .5) * 90, vy: 220 + vr() * 260, l: 1, d: 1.3 + vr(), s: .5 + vr() * .7, dr: .4, c: heat > .5 ? '160,196,255' : '255,186,110' }));
    else emitAcc = 0;
    if (!hide && (phase === 'pad' || phase === 'lift' && L < .5) && vr() < dt * 16) spawn({ k: 'smoke', x: rx + (vr() < .5 ? -1 : 1) * rh * .06, y: ry - rh * (.06 - vr() * .06), vx: (vr() - .4) * 34, vy: 5 + vr() * 16, l: 1, d: .5, s: 2 + vr() * 3, g: 11, dr: .8, a: .4, w: 1 }); // cold vapour off the tanks
  }

  // ---------- HUD ----------
  function txt(s, x, y, size, wt, align, color, ls = 0) {
    ctx.font = `${wt} ${size}px ${FONT}`; ctx.textAlign = align; ctx.fillStyle = color;
    if (ls) ctx.letterSpacing = ls + 'px';
    ctx.fillText(s, x, y); const w = ctx.measureText(s).width;
    if (ls) ctx.letterSpacing = '0px';
    return w;
  }
  function comboSprite(n) {
    if (comboC && comboC.n === n) return comboC;
    const size = 58 * hs, s = '×' + n, c = document.createElement('canvas'), x = c.getContext('2d');
    x.font = `700 ${size}px ${FONT}`; const w = x.measureText(s).width + 48, h = size * 1.6;
    c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr); x.scale(dpr, dpr);
    x.font = `700 ${size}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    const g = x.createLinearGradient(0, h * .2, 0, h * .8); g.addColorStop(0, '#fff6e2'); g.addColorStop(.5, '#ffd08a'); g.addColorStop(1, '#ff9a48');
    x.shadowColor = 'rgba(255,140,50,.85)'; x.shadowBlur = 20; x.fillStyle = g; x.fillText(s, w / 2, h / 2);
    x.shadowBlur = 0; x.fillText(s, w / 2, h / 2);
    return (comboC = { n, c, w, h });
  }
  const unitName = u => (u.length > 3 ? u.toLowerCase() : u === 'KM' ? 'km' : u === 'LY' ? 'ly' : u);
  function hud(viewTop, viewBottom) { // the readouts on the left (the buttons in ascent.css share their style), the scale on the right
    const s = hs, x0 = sal + 18 * s, dim = 'rgba(226,226,224,.74)', lamp = rgb(tn.map(c => lerp(c, 255, .25) | 0));
    ctx.shadowColor = 'rgba(4,6,12,.8)'; ctx.shadowBlur = 8 * dpr; ctx.globalAlpha = hudA; // readable over a bright world without a panel behind it
    const low = viewBottom - (toastUntil > gt || gt < run.stallUntil ? 52 : W > 900 ? -70 : 0); // on a computer the question sits beside this column; a message over the question needs the lines at the bottom
    let y = viewTop + 12 * s;
    const stalled = gt < run.stallUntil, st = hide ? ['ANOMALY', '#ff7b6b'] : stalled ? ['ENGINE STALL', '#ff7b6b']
      : phase === 'lift' ? ((gt - liftT0) / LIFT_MS < .36 ? ['IGNITION', '#ffc078'] : ['LIFTOFF', '#8fd3ff']) : ['NOMINAL', '#9fe3c0'];
    ctx.fillStyle = st[1]; ctx.beginPath(); ctx.arc(x0 + 3 * s, y - 4 * s, 3 * s, 0, TAU); ctx.fill();
    txt(st[0], x0 + 11 * s, y, 12 * s, 500, 'left', st[1], 1.6);
    const km = altKm(q), [an, au] = compact(km);
    y += 24 * s; txt('ALTITUDE', x0, y, 11 * s, 500, 'left', dim, 1.6);
    y += 28 * s; const aw = txt(an, x0, y, 31 * s, 700, 'left', '#ffffff'); txt(au, x0 + aw + 4, y, (au === 'KM' ? 13 : 11) * s, 500, 'left', dim, 1);
    y += 22 * s; txt('VELOCITY', x0, y, 11 * s, 500, 'left', dim, 1.6);
    const [vn, vu] = q < FTL ? [(velAt(q) + Math.max(0, Math.min(vel, 1)) * 6).toFixed(1), ''] : bigNumber(lightAt(q));
    y += 24 * s; const vw = txt(vn, x0, y, 23 * s, 700, 'left', '#ffffff'); txt(q < FTL ? 'KM/S' : `${vu ? vu.toUpperCase() + ' ' : ''}× LIGHT`, x0 + vw + 4, y, 12 * s, 500, 'left', dim, 1);
    const nx = world(msShown + 1);
    const room = low - y > 60 * s; // a tall card on a short phone leaves no space for the rest
    if (room) { y += 22 * s; txt('NEXT', x0, y, 11 * s, 500, 'left', dim, 1.6);
    y += 19 * s; txt(nx.hidden ? 'Unknown' : nx.n, x0, y, 16 * s, 500, 'left', '#ffd08a');
    if (nx.km > km) { const [dn, du] = compact(nx.km - km); y += 16 * s; txt(`${dn} ${du.toLowerCase()} to go`, x0, y, 13 * s, 500, 'left', dim); } }
    y += 16 * s;
    if (room && low - y > 70 * s) { // trajectory arc: Earth to Mars, then one leg at a time
      y += 14 * s; const li = worldIndex(q), far = q >= 1, along = far ? (q - world(li).p) / LEG : q; txt(far ? 'THIS LEG' : 'TRAJECTORY', x0, y, 11 * s, 500, 'left', dim, 1.6);
      const ax = x0 + 6 * s, ay = y + 52 * s, bx = x0 + 102 * s, by = y + 12 * s, cx = x0 + 18 * s, cy = y + 6 * s;
      const P = u => [(1 - u) ** 2 * ax + 2 * (1 - u) * u * cx + u * u * bx, (1 - u) ** 2 * ay + 2 * (1 - u) * u * cy + u * u * by];
      ctx.setLineDash([2, 3]); ctx.strokeStyle = 'rgba(196,214,238,.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, bx, by); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = '#8fd3ff'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(ax, ay);
      for (let i = 1; i <= 24; i++) { const [px, py] = P(along * i / 24); ctx.lineTo(px, py); } ctx.stroke();
      if (!far) for (let i = 1; i < 6; i++) { const m = world(i); const [px, py] = P(m.p); ctx.fillStyle = m.p <= q ? '#8fd3ff' : 'rgba(196,214,238,.45)'; ctx.fillRect(px - 1.5, py - 1.5, 3, 3); }
      radial(ctx, ax, ay, 6 * s, far ? [[0, '#f4f7ff'], [.6, 'rgba(190,210,245,.7)'], [1, 'rgba(160,190,240,0)']] : [[0, '#7fc0ff'], [.7, '#2a6fc0'], [1, 'rgba(42,111,192,0)']]);
      radial(ctx, bx, by, 5 * s, far ? [[0, '#ffe2b0'], [.6, 'rgba(255,190,110,.7)'], [1, 'rgba(255,170,90,0)']] : [[0, '#f0a070'], [.7, '#b2502c'], [1, 'rgba(178,80,44,0)']]);
      const [px, py] = P(along), pr = 3.5 * s + (reduced ? 0 : Math.sin(gt / 250) * .8);
      ctx.fillStyle = 'rgba(255,122,47,.25)'; ctx.beginPath(); ctx.arc(px, py, pr * 2.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff7a2f'; ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill();
    }
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    // the scale, right edge, centred on the rocket
    const tx = W - sar - 12 * s, top = viewTop + 12, bot = viewBottom - 14, cy = cl(ry, top + 40, bot - 40), k = 2600 * s;
    const fadeAt = yy => cl(Math.min(yy - top, bot - yy) / (70 * s), 0, 1);
    ctx.fillStyle = lamp;
    for (let i = Math.max(0, Math.floor((q - (bot - cy) / k) / .005)); i <= Math.ceil((q + (cy - top) / k) / .005); i++) {
      const yy = Math.round(cy - (i * .005 - q) * k), f = fadeAt(yy), len = (i % 4 ? 5 : 11) * s; if (f <= 0) continue;
      ctx.globalAlpha = hudA * f * (i % 4 ? .28 : .55); ctx.fillRect(tx - len, yy, len, 1);
    }
    for (let i = Math.max(0, worldIndex(q) - 1), e = i + 3; i < e; i++) {
      const m = world(i), yy = cy - (m.p - q) * k, f = fadeAt(yy); if (f <= 0) continue;
      ctx.globalAlpha = hudA * f; ctx.fillStyle = '#f3cfa0'; ctx.fillRect(tx - 18 * s, yy - 1, 18 * s, 2);
      if (Math.abs(yy - cy) > 14 * s) txt(m.hidden && m.p > q ? 'Unknown' : m.n, tx - 23 * s, yy + 4.5 * s, 13.5 * s, 500, 'right', '#f3cfa0', .3);
    }
    ctx.globalAlpha = hudA; ctx.fillStyle = lamp; ctx.beginPath(); ctx.moveTo(tx - 26 * s, cy - 5 * s); ctx.lineTo(tx - 16 * s, cy); ctx.lineTo(tx - 26 * s, cy + 5 * s); ctx.fill();
    ctx.globalAlpha = 1;
    // combo (C): popping counter with its climb multiplier
    if (reel) { // the surge reel: multipliers run past, slow down, and one stays
      const k = reel.spin ? Math.min(1, (gt - reel.t0) / reel.spin) : 1, hold = gt - reel.t0 - reel.spin, cyR = viewTop + 34 * s, rowH = 40 * s;
      if (hold > 1500 || waiting === false && hold > 300) reel = null;
      else {
        const names = ['×2', '×3', '×2', '×5', '×2', '×3', 'WARP'], end = reel.x === 'warp' ? 'WARP' : `×${reel.x}`, total = 17, pos = outCubic(k) * total, a = hold > 1100 ? 1 - (hold - 1100) / 400 : 1;
        ctx.save(); ctx.globalAlpha = hudA * a; ctx.beginPath(); ctx.rect(W / 2 - 90 * s, cyR - rowH * .78, 180 * s, rowH * 1.56); ctx.clip();
        const pop = hold > 0 && !reduced ? 1 + .35 * Math.exp(-hold / 130) : 1;
        for (let i = Math.floor(pos) - 1; i <= pos + 1; i++) {
          if (i < 0 || i > total) continue; const off = (i - pos) * rowH, near = 1 - Math.min(1, Math.abs(off) / rowH), done = i === total && k >= 1;
          if (k >= 1 && !done) continue;
          ctx.globalAlpha = hudA * a * (.15 + .85 * near); txt(i === total ? end : names[i % names.length], W / 2, cyR + off + 13 * s, (done ? 46 * pop : 34) * s, 700, 'center', done ? '#ffd08a' : '#eef2f8', 1);
        }
        ctx.restore(); ctx.globalAlpha = hudA * a;
        txt(k >= 1 && reel.x === 'warp' ? 'Two worlds ahead' : 'Surge', W / 2, cyR + rowH * .97, 17 * s, 700, 'center', '#f3cfa0', .6);
        ctx.globalAlpha = 1;
      }
    }
    if (run.combo >= 2 && phase === 'fly' && !reel) {
      const c = comboSprite(run.combo), kk = (gt - popT) / 1000;
      const sc = reduced ? 1 + .12 * Math.max(0, 1 - kk * 3) : 1 + .55 * Math.exp(-kk * 7) * Math.cos(kk * 16);
      const cy2 = viewTop + 30 * s;
      ctx.save(); ctx.translate(W / 2, cy2); ctx.scale(sc, sc); ctx.drawImage(c.c, -c.w / 2, -c.h / 2, c.w, c.h); ctx.restore();
      if (run.combo >= 8) txt('On fire', W / 2, cy2 + 37 * s, 17 * s, 700, 'center', '#f3cfa0', .6);
    }
    for (let i = floats.length - 1; i >= 0; i--) { // floating "+N km"
      const f = floats[i], kk = (gt - f.t0) / 1150; if (kk >= 1) { floats.splice(i, 1); continue; }
      ctx.globalAlpha = 1 - kk * kk;
      txt(f.s, rx + rh * .13 + 12 * s, ry - rh * .1 - outCubic(kk) * 46 * s, 19 * s, 700, 'left', f.bad ? '#ff8f7a' : lamp);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- frame ----------
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dtMs = Math.max(0, Math.min(50, now - last)); last = now;
    if (paused || !W) return;
    pace = lerp(pace, dtMs, .02); if (pace > 23) lite = true; // a phone that cannot keep up gets a simpler flame
    gt += dtMs; const dt = dtMs / 1000, t = gt / 1000;
    for (let i = 0; i < timers.length;) { if (timers[i].at <= gt) { const f = timers[i].fn; timers.splice(i, 1); f(); } else i++; }
    if (dead) return;
    if (tw) { const k = Math.min(1, (gt - tw.t0) / tw.dur), nq = lerp(tw.from, tw.to, tw.ease(k)); vel = (nq - q) / Math.max(dt, 1e-3); q = nq; if (k >= 1) tw = null; }
    else if (creepOn && waiting && phase === 'fly' && !hide && !landing && creepLeft > 0) {
      const dp = Math.min(CREEP_RATE * dt, creepLeft); creepLeft -= dp;
      run = { ...run, p: run.p + dp }; q = run.p; vel = CREEP_RATE;
      if (worldIndex(run.p) > run.ms) { run = { ...run, ms: run.ms + 1 }; if (offersBet(run.ms) && !betsMade.has(run.ms)) betFor = run.ms; if (run.ms > top) { top = run.ms; if (world(top).rare) rare++; } }
      if (scored) peakKm = Math.max(peakKm, altKm(run.p));
    } else vel *= Math.exp(-dt * 6);
    while (q >= world(msShown + 1).p - 1e-9) milestone(++msShown);
    if (card && !locked) {
      if (hold || fresh && !lit) cardT0 += dtMs; // no clock on a card he has never seen
      const rem = limit * 1000 - (gt - cardT0);
      if (stage === 'pick') barEl.style.transform = `scaleX(${cl(rem / (limit * 1000), 0, 1)})`; else ignBtn.style.setProperty('--fuel', cl(rem / (limit * 1000), 0, 1).toFixed(3)); // the ignition key is the fuel gauge
      barEl.parentNode.classList.toggle('low', rem < 2000);
      charge = stage === 'recall' && !fresh ? 1 - cl(rem / (limit * 1000), 0, 1) : 0;
      if (rem <= 0) { if (stage === 'recall') show(); else resolve(null, false); }
    }
    if (toastUntil && gt > toastUntil) { toastEl.classList.remove('on'); toastUntil = 0; }
    if (whyUntil && gt > whyUntil) { whyEl.classList.remove('on'); whyUntil = 0; }
    warnEl.classList.toggle('on', phase === 'fly' && run.wrongRun === 1 && !landing);
    if (locked) charge = 0;
    burn = Math.max(0, burn - dt * (stage === 'pick' && lit && !locked ? .12 : .75)); heat = lerp(heat, cl((run.combo - 2) / 7, 0, 1), Math.min(1, dt * 2)); punch = Math.max(0, punch - dt * 2.4);
    spin *= Math.exp(-dt * 1.3); roll += (.22 + spin) * dt * (reduced ? .3 : phase === 'pad' ? .5 : 1);
    kickV += (-kick * 95 - kickV * 9) * dt; kick = cl(kick + kickV * dt, -40, 40);
    boost = Math.max(0, boost - dt * .9); flash = Math.max(0, flash - dt * 1.4); shakeA *= Math.exp(-dt * 7);
    hudA = lerp(hudA, phase === 'pad' || !hudReady ? 0 : 1, Math.min(1, dt * 3));
    if (fade.to !== fade.a) fade.a = lerp(fade.from, fade.to, Math.min(1, (gt - fade.t0) / fade.dur));
    if (phase === 'lift') arms = ss(.1, .42, (gt - liftT0) / LIFT_MS);
    draw(dt, t);
  }

  // One camera for the rendered rocket, the planet pictures and the drawn sky: bright parts bleed, the dark is never quite
  // black, one colour lies over everything, and the same grain runs through it.
  let bloom = null, grain = null;
  function lens(t) {
    const bw = Math.ceil(W / 5), bh = Math.ceil(H / 5);
    if (!lite) {
      if (!bloom || bloom.canvas.width !== bw || bloom.canvas.height !== bh) { const c = document.createElement('canvas'); c.width = bw; c.height = bh; bloom = c.getContext('2d'); bloom.imageSmoothingQuality = 'high'; }
      bloom.globalCompositeOperation = 'copy'; bloom.drawImage(cv, 0, 0, bw, bh);
      bloom.globalCompositeOperation = 'multiply'; bloom.drawImage(bloom.canvas, 0, 0); // only what is bright is left
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .07; for (const [x, y] of [[-6, 0], [6, 0], [0, -6], [0, 6]]) ctx.drawImage(bloom.canvas, x, y, W, H);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = `rgba(${tn.map(c => c * .82 | 0)},.3)`; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgb(${tn.map(c => c * .034 | 0)})`; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    const g = ctx.createRadialGradient(W / 2, H * .36, Math.min(W, H) * .3, W / 2, H * .42, Math.hypot(W, H) * .62); g.addColorStop(0, 'rgba(3,4,8,0)'); g.addColorStop(1, 'rgba(3,4,8,.5)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (lite) return;
    if (!grain) grain = [1, 2, 3].map(() => {
      const c = document.createElement('canvas'); c.width = c.height = 192; const x = c.getContext('2d'), im = x.createImageData(192, 192);
      for (let i = 0; i < im.data.length; i += 4) { const n = 128 + (Math.random() + Math.random() + Math.random() - 1.5) * 120; im.data[i] = im.data[i + 1] = im.data[i + 2] = n; im.data[i + 3] = 255; }
      x.putImageData(im, 0, 0); return ctx.createPattern(c, 'repeat');
    });
    const f = reduced ? 0 : Math.floor(t * 18), ox = f * 71 % 192, oy = f * 113 % 192; // 18 new grains a second, like film
    ctx.save(); ctx.setTransform(1, 0, 0, 1, -ox, -oy); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = .13; ctx.fillStyle = grain[f % 3]; ctx.fillRect(0, 0, cv.width + 192, cv.height + 192); ctx.restore();
  }

  function draw(dt, t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const h = rh, padY = Math.min(H * .79, H - sab - padH - 50), padRY = padY - h * .07 - h * .553, viewTop = sat + 56 * hs;
    const viewBottom = phase === 'pad' ? H : H - 8 - panelH;
    const flyT = Math.min(viewTop + (viewBottom - viewTop) * .56, Math.max(viewTop + (viewBottom - viewTop) * .4, viewTop + 90 * hs + h * .5)); // nose clears the combo
    flyY = lerp(flyY, flyT, Math.min(1, dt * 3));
    const D = Math.max(40, padRY - flyY), e = ss(0, LIFT_P, q);
    const Yw = a => a <= .023 ? D * a / .023 : D + (a - .023) * H * 24;
    const nShift = Math.max(0, Yw(q) - D * e), dShift = nShift - shift; shift = nShift;
    const stalled = phase === 'fly' && gt < run.stallUntil;
    sink = lerp(sink, stalled ? 10 : 0, Math.min(1, dt * 4));
    rx = W / 2; ry = lerp(padRY, flyY, e) + (phase === 'fly' ? Math.sin(t * 1.6) * 2.5 * e : 0) + sink + (reduced ? 0 : kick);
    const thr = phase === 'lift' ? .95 * ss(0, .3, (gt - liftT0) / LIFT_MS) : phase === 'fly' ? (tw ? .95 : creepOn && waiting ? .8 : stage === 'pick' && lit && !locked ? .9 : stage === 'recall' && !locked ? .46 + .16 * charge : .62 + .35 * boost) : 0;
    thrS = lerp(thrS, thr, Math.min(1, dt * 6));
    let th = thrS, tilt = 0;
    if (stalled) { th = vr() < .3 ? .12 + .3 * vr() : .04; tilt = Math.sin(t * 9) * (reduced ? .015 : .045); }
    else if (phase === 'fly' && !reduced) tilt = Math.sin(t * .9) * .022 + Math.sin(t * 2.3 + 1) * .009 + (charge > .5 ? Math.sin(t * 44) * .004 * charge : 0);
    if (hide) th = 0;
    snd.engine(phase === 'pad' ? 0 : th, burn, q);
    if (pack.tone) tn = pack.tone(q);
    const tk = tn.map(c => Math.round(c / 6) * 6).join(','); if (tk !== tnShown) { tnShown = tk; el.style.setProperty('--tone', tk); } // the console's lamps follow the world outside
    litEl.style.opacity = Math.min(1, th * (.8 + .5 * burn) * (reduced ? 1 : .94 + .06 * Math.sin(t * 37))).toFixed(2); el.classList.toggle('hot', heat > .5);
    const vw = Math.max(0, vel) * H * 7 + 8; starShift += vw * dt;
    const starA = ss(.07, .22, q), nearStars = starA * (1 - .7 * ss(2.12, 2.4, q)); // few stars of its own outside the galaxy
    const v = { W, H, dpr, q, t, vel, viewTop, viewBottom, padY, rx, ry, h, shift, arms, starA, starShift, reduced, seed, sy: a => padY + shift - Yw(a) };

    ctx.save();
    if (punch > 0) { const k = 1 + .045 * punch * punch; ctx.translate(rx, ry); ctx.scale(k, k); ctx.translate(-rx, -ry); }
    if (shakeA > .05) ctx.translate(shakeA * (Math.sin(t * 91) * .6 + Math.sin(t * 137) * .4), shakeA * (Math.sin(t * 103 + 1) * .6 + Math.sin(t * 151) * .4));
    const [top, botC] = pack.sky(q), sg = ctx.createLinearGradient(0, 0, 0, H);
    sg.addColorStop(0, rgb(top)); sg.addColorStop(1, rgb(botC)); ctx.fillStyle = sg; ctx.fillRect(-20, -20, W + 40, H + 40);
    if (starA > .01) for (const s of stars) { // three parallax layers; streaks with speed
      const spd = vw * s.sp; s.y = (s.y + spd * dt / H) % 1;
      const L = reduced ? 0 : Math.min(70, spd * .045), px = s.x * W, py = s.y * H;
      ctx.globalAlpha = nearStars * (.35 + .5 * s.s / 2.3) * (s.li ? 1 : .7 + .3 * Math.sin(t * 2 + s.ph)); ctx.fillStyle = s.c;
      if (L > 2) ctx.fillRect(px - s.s * .4, py - L, s.s * .8, L);
      else if (s.s > 1.4) { ctx.beginPath(); ctx.arc(px, py, s.s / 2, 0, TAU); ctx.fill(); }
      else ctx.fillRect(px - s.s / 2, py - s.s / 2, s.s, s.s);
    }
    ctx.globalAlpha = 1;
    pack.drawBack?.(ctx, v);
    for (const L of layers) if (L.ok) { // backdrop photos (cover-fit, 0.03 p crossfade at each edge)
      const a = (L.fromP <= 0 ? 1 : ss(L.fromP - .015, L.fromP + .015, q)) * (L.toP >= 1 ? 1 : 1 - ss(L.toP - .015, L.toP + .015, q));
      if (a < .004) continue;
      const k = Math.max(W / L.im.naturalWidth, H / L.im.naturalHeight), iw = L.im.naturalWidth * k, ih = L.im.naturalHeight * k;
      ctx.globalAlpha = a; ctx.drawImage(L.im, (W - iw) / 2, (H - ih) / 2, iw, ih); ctx.globalAlpha = 1;
    }
    pack.drawPad?.(ctx, v);
    if (!hide) pack.drawVehicle(ctx, rx, ry, h, th, tilt, { p: q, t, tone: tn, burn, heat, roll, calm: reduced, lite });
    emit(dt, ry + h * .56, padY + shift, th, stalled);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i], f = Math.exp(-dt * (p.dr || 0));
      p.l -= dt * p.d; p.vx *= f; p.vy *= f; if (p.grav) p.vy += 260 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt + (p.w ? dShift : 0); p.s += (p.g || 0) * dt;
      if (p.l <= 0 || p.y > H + 200 || p.y < -200) parts.splice(i, 1);
    }
    for (const p of parts) if (p.k === 'smoke' || p.k === 'dark') {
      ctx.globalAlpha = p.l * p.l * (p.a || 1); const im = p.k === 'smoke' ? spr.smoke : spr.dark;
      ctx.drawImage(im, p.x - p.s, p.y - p.s, p.s * 2, p.s * 2);
    } else if (p.k === 'debris') {
      p.rot += p.spin * dt; ctx.globalAlpha = Math.min(1, p.l * 2); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = '#2b2d31'; ctx.fillRect(-p.s, -p.s * .4, p.s * 2, p.s * .8); ctx.fillStyle = 'rgba(255,150,70,.8)'; ctx.fillRect(-p.s, -p.s * .4, p.s * .6, p.s * .8); ctx.restore();
    }
    ctx.globalAlpha = 1;
    pack.drawFront?.(ctx, v);
    ctx.globalCompositeOperation = 'lighter';
    if (phase !== 'pad' && th > .3 && q < .02) { // flame light on the smoke at the pad
      const gl = ctx.createRadialGradient(rx, padY + shift, 0, rx, padY + shift, h * .9);
      gl.addColorStop(0, `rgba(255,170,90,${.4 * th})`); gl.addColorStop(1, 'rgba(255,120,50,0)'); ctx.fillStyle = gl; ctx.fillRect(rx - h, padY + shift - h, h * 2, h * 2);
    }
    for (const p of parts) {
      if (p.k === 'fire') { ctx.globalAlpha = p.l * .7; ctx.drawImage(p.l > .82 ? spr.hot : spr.fire, p.x - p.s, p.y - p.s, p.s * 2, p.s * 2); }
      else if (p.k === 'spark') { ctx.globalAlpha = p.l; ctx.strokeStyle = `rgb(${p.c})`; ctx.lineWidth = p.s; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * .05, p.y - p.vy * .05); ctx.stroke(); }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.l -= dt * r.d; r.r += r.v * dt * r.l; if (r.l <= 0) { rings.splice(i, 1); continue; }
      ctx.globalAlpha = r.l; ctx.strokeStyle = `rgb(${r.c})`; ctx.lineWidth = r.w * r.l; ctx.beginPath(); ctx.ellipse(rx, ry + (r.y || 0), r.r, r.r * (r.f || 1), 0, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    lens(t);
    if (stalled) { const g = ctx.createRadialGradient(W / 2, H * .45, Math.min(W, H) * .35, W / 2, H * .45, Math.max(W, H) * .75); g.addColorStop(0, 'rgba(255,40,30,0)'); g.addColorStop(1, `rgba(255,40,30,${reduced ? .12 : .12 + .06 * Math.sin(t * 8)})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    if (flash > .01) { ctx.fillStyle = `rgba(255,244,228,${flash * .6})`; ctx.fillRect(0, 0, W, H); }
    const vg = ctx.createLinearGradient(0, 0, 0, viewTop + 120); vg.addColorStop(0, 'rgba(0,3,10,.42)'); vg.addColorStop(1, 'rgba(0,3,10,0)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, viewTop + 120);
    if (hudA > .01) hud(viewTop, viewBottom);
    if (fade.a > .005) { ctx.fillStyle = `rgba(1,2,6,${fade.a})`; ctx.fillRect(0, 0, W, H); }
  }

  // ---------- wiring ----------
  el.addEventListener('click', e => { if (!e.target.closest('button')) proceed(); });
  goBtn.addEventListener('click', begin);
  ignBtn.addEventListener('click', ignite); showBtn.addEventListener('click', show); undoBtn.addEventListener('click', undo);
  const sndView = () => { sndBtn.classList.toggle('mute', !snd.on); sndBtn.setAttribute('aria-label', snd.on ? 'Turn sound off' : 'Turn sound on'); };
  sndBtn.addEventListener('click', () => { snd.toggle(); sndView(); }); sndView();
  $('.asc-again').addEventListener('click', () => { closeReport(); begin(); });
  $('.asc-take').addEventListener('click', () => choose(true));
  $('.asc-pass').addEventListener('click', () => choose(false));
  $('.asc-done').addEventListener('click', () => onExit(boxes));
  landBtn.addEventListener('click', land);
  $('.asc-close').addEventListener('click', () => { if (phase !== 'pad' && !landing) saveBest(); onExit(boxes); }); // in flight: save, then leave
  fit(); padView(); raf = requestAnimationFrame(frame);
  if (debug) Object.assign(debug, {
    begin,
    ignite() { askedAt = 0; ignite(); }, show() { askedAt = 0; show(); },
    answer(ok, plain) { if (locked || !card) return false; if (stage === 'recall') { askedAt = 0; if (plain) show(); else ignite(); } if (build) { picks = ok ? [...build.want] : Array(build.slots).fill(build.tiles.find(t => t.v !== build.want[0]).v); resolve(null, build.right(picks)); } else resolve([...optsEl.children].find(b => (b.dataset.v === card.answer) === !!ok), !!ok); return true; },
    next() { proceed(); return !waiting; },
    setCombo(n) { run = { ...run, combo: n }; },
    jumpTo(p) { const ms = worldIndex(p); run = { ...run, p, ms }; q = p; tw = null; msShown = ms; },
    showCard(match) { const c = cards.find(c => c.id === match || c.answer === match || c.front === match); if (c && phase === 'fly') { forced = c; ask(); } return !!c; },
    hold(on) { hold = !!on; },
    build: () => build && { want: build.want, picks: [...picks] },
    world: i => world(i), betAt(i) { betFor = i; },
    state: () => ({ phase, ms: run.ms, bet: !betEl.inert, betting, q, p: run.p, peakKm, scored, combo: run.combo, wrongRun: run.wrongRun, card: card && card.id, stage, lit, fresh, limit, burn, heat, locked, waiting, readyIn: Math.max(0, readyAt - gt), parts: parts.length,
      remaining: card ? limit * 1000 - (gt - cardT0) : null, gt }),
  });
  function stop() {
    if (dead) return; dead = true;
    cancelAnimationFrame(raf); clearTimeout(fontTimer); ro.disconnect();
    document.removeEventListener('visibilitychange', onVis); window.removeEventListener('keydown', onKey);
    timers.length = parts.length = 0; pack.cool?.(); snd.stop(); el.remove();
  }
  return { stop, notice: msg => { if (!dead) toast(msg, 4000); } };
}
