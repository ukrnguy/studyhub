// Ascent's sound, made on the device: an engine that follows the throttle, and a few short cues. No files.
// It starts on a tap, keeps other music playing, and stays off once switched off.
const KEY = 'ascent-sound';
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // a streak climbs this, so the next right answer sounds higher

export function makeSound() {
  let on = true, ac = null, out, eng, lp, crk, sub, subG, buf;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* private mode */ }
  function start() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!on || !AC) return;
    if (ac) { ac.resume?.().catch(() => {}); return; }
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'ambient'; // iPhone: mix with music, follow the silent switch
      ac = new AC(); ac.resume?.().catch(() => {});
    } catch { ac = null; return; }
    const cp = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = .5; out.connect(cp); cp.connect(ac.destination);
    buf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = buf.getChannelData(0); let v = 0;
    for (let i = 0; i < d.length; i++) { v = (v + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = v * 3.5; }
    for (let i = 0; i < 2000; i++) { const k = i / 2000; d[i] = d[i] * k + d[d.length - 2000 + i] * (1 - k); } // no click where it loops
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true; src.loopEnd = 3 - 2000 / ac.sampleRate;
    lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 120; eng = ac.createGain(); eng.gain.value = 0; src.connect(lp); lp.connect(eng); eng.connect(out);
    const hp = ac.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 1500; hp.Q.value = .6; crk = ac.createGain(); crk.gain.value = 0; src.connect(hp); hp.connect(crk); crk.connect(out); src.start();
    sub = ac.createOscillator(); sub.frequency.value = 42; subG = ac.createGain(); subG.gain.value = 0; sub.connect(subG); subG.connect(out); sub.start();
  }
  const ok = () => on && ac && ac.state === 'running';
  function note(f, at, len, vol, type = 'sine', to = f) {
    const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0004, t + len); o.connect(g); g.connect(out); o.start(t); o.stop(t + len + .02);
  }
  function whoosh(from, to, len, vol, at = 0) {
    const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 1.2); s.stop(t + len);
  }
  const hz = n => 440 * 2 ** (n / 12), step = c => SCALE[Math.min(SCALE.length - 1, Math.max(0, c - 1))];
  const cues = {
    ignite() { whoosh(3200, 160, .9, 1.1); note(110, 0, .5, .5, 'sine', 38); },
    options() { note(990, 0, .06, .2, 'triangle'); },
    right(combo) { const n = step(combo); note(hz(n), 0, .35, .24, 'triangle'); note(hz(n + 7), .07, .5, .2, 'triangle'); note(hz(n + 12), .07, .6, .05); },
    wrong() { note(170, 0, .4, .16, 'sawtooth', 62); whoosh(700, 90, .5, .5); },
    crash() { whoosh(2600, 50, 1.7, 1.8); note(90, 0, 1.1, .7, 'sine', 26); },
    tick(k) { note(500 + 500 * k, 0, .035, .14, 'square'); },
    surge(x) { const top = x === 'warp' ? 7 : x === 5 ? 6 : x === 3 ? 4 : 3; for (let i = 0; i < top; i++) note(hz(3 + SCALE[i]), i * .065, .5, .13, 'triangle'); whoosh(x === 'warp' ? 5000 : 2600, 140, x === 'warp' ? 2 : 1.1, 1.1); },
    world() { [0, 7, 12, 16].forEach((n, i) => note(hz(n - 5), i * .05, 1.5, .07)); },
  };
  return {
    start, get on() { return on; },
    toggle() { on = !on; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ } if (on) start(); else ac?.suspend?.().catch(() => {}); return on; },
    play(name, arg) { if (ok()) cues[name](arg); },
    engine(thr, burn, q) { // above the air only what comes through the hull is left
      if (!ok()) return; const t = ac.currentTime, air = 1 - Math.min(1, Math.max(0, (q - .06) / .2));
      eng.gain.setTargetAtTime(thr * (.34 + .34 * burn) * (.55 + .45 * air), t, .06); lp.frequency.setTargetAtTime(90 + 330 * thr * (.35 + .65 * air) + 700 * burn, t, .06);
      crk.gain.setTargetAtTime(thr * (.1 * air + .1 * burn), t, .06); subG.gain.setTargetAtTime(thr * .1 + burn * .12, t, .06); sub.frequency.setTargetAtTime(38 + 14 * thr + 12 * burn, t, .1);
    },
    pause(yes) { if (ac && on) (yes ? ac.suspend() : ac.resume())?.catch?.(() => {}); },
    stop() { ac?.close?.().catch(() => {}); ac = null; },
  };
}
