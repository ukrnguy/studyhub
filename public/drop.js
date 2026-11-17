// Supply drop: a steel cantilever toolbox drops in, its latches pop, light leaks from the seam in the colour of
// what is inside, and a tap swings the lid open, fans the trays out and lifts the item into view.
// The reveal stays on screen until it is closed.

const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* not supported */ } };

const SHAKE = { common: '', shard: 'tremble', intel: 'rumble', clip: 'quake' };
const BURST = { common: 14, shard: 22, intel: 30, clip: 48 };
const OPEN_BUZZ = { common: [18], shard: [14, 40, 22], intel: [18, 40, 18, 40, 30], clip: [20, 30, 20, 30, 20, 60, 70] };

let el = null;

export function playDrop({ tier, color, card, calm = false, onAction = () => {}, onClose = () => {} }) {
  if (el) el.remove();
  el = document.createElement('div');
  el.id = 'toolbox';
  el.className = `tb${calm ? ' calm' : ''}`;
  el.style.setProperty('--tc', '#d9e2ea');
  el.innerHTML = `
    <div class="tb-lamp" aria-hidden="true"></div>
    <div class="tb-stage" role="button" tabindex="0" aria-label="Open the supply drop">
      <div class="tb-box" aria-hidden="true">
        <div class="tb-glow"></div>
        <div class="tb-tray l"><i></i><i></i><i></i></div>
        <div class="tb-tray r"><i></i><i></i><i></i></div>
        <div class="tb-lid l"><b></b></div>
        <div class="tb-lid r"><b></b></div>
        <div class="tb-handle"></div>
        <div class="tb-body"><i class="tb-rib a"></i><i class="tb-rib b"></i><span class="tb-plate">Supply</span></div>
        <div class="tb-seam"></div>
        <div class="tb-latch a"><i></i></div><div class="tb-latch b"><i></i></div>
      </div>
      <div class="tb-shadow" aria-hidden="true"></div>
      <p class="tb-hint">Tap to open</p>
    </div>
    <div class="tb-rays" aria-hidden="true"></div>
    <div class="tb-sparks" aria-hidden="true"></div>
    <div class="tb-card" role="dialog" aria-label="Supply drop">${card}<div class="tbc-b"></div></div>`;
  document.body.appendChild(el);
  const box = el, stage = el.querySelector('.tb-stage'), timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  let opened = false, shown = 0;

  const close = () => {
    timers.forEach(clearTimeout);
    box.classList.add('out');
    setTimeout(() => { box.remove(); if (el === box) el = null; onClose(); }, 380);
  };
  const reveal = () => {
    box.classList.add('reveal'); shown = Date.now();
    const b = box.querySelector('.tbc-b');
    b.innerHTML = (box.querySelector('[data-tb-play]') ? '<button class="primary" data-tb="play">Play it</button>' : '') + '<button class="tbc-x" data-tb="close">Close</button>';
    setTimeout(() => (box.querySelector('[data-tb="play"]') || box.querySelector('[data-tb="close"]')).focus({ preventScroll: true }), 50);
  };
  const open = () => {
    if (opened) return; opened = true;
    timers.forEach(clearTimeout);
    box.classList.remove('ready', 'tremble', 'rumble', 'quake');
    box.classList.add('open');
    buzz(OPEN_BUZZ[tier] || [18]);
    at(260, () => burst(box.querySelector('.tb-sparks'), BURST[tier] || 14, color));
    at(1250, reveal);
  };

  box.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tb]');
    if (t && t.dataset.tb === 'close') return close();
    if (t && t.dataset.tb === 'play') { close(); return onAction('play'); }
    if (!opened && e.target.closest('.tb-stage')) return open();
  });
  stage.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && shown) close(); });

  if (calm) { opened = true; box.style.setProperty('--tc', color); requestAnimationFrame(() => box.classList.add('on', 'reveal')); reveal(); return; }

  // The arrival: drop, land, seep, two latches, then the true colour. Rarer drops take longer to settle.
  requestAnimationFrame(() => box.classList.add('on', 'in'));
  at(620, () => buzz(30));
  at(820, () => box.classList.replace('in', 'landed'));
  at(1000, () => box.classList.add('seep'));
  at(1500, () => { box.classList.add('unlatch-a'); buzz(12); });
  at(1780, () => { box.classList.add('unlatch-b'); buzz(12); });
  const charge = tier === 'clip' ? 2350 : tier === 'intel' ? 2200 : 2100;
  at(charge, () => {
    box.style.setProperty('--tc', color);
    box.classList.add('charged');
    if (SHAKE[tier]) box.classList.add(SHAKE[tier]);
    if (tier !== 'common') buzz(tier === 'clip' ? [40, 30, 40] : [24]);
  });
  at(charge + 500, () => box.classList.add('ready'));
}

function burst(host, n, color) {
  if (!host) return;
  const r = host.getBoundingClientRect(), x = r.width / 2, y = r.height * 0.5;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'), a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5, d = 120 + Math.random() * 220;
    s.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;--s:${0.5 + Math.random() * 1.1};--h:${Math.random() < 0.7 ? color : '#fff6e0'};animation-delay:${Math.random() * 120}ms`;
    host.appendChild(s); setTimeout(() => s.remove(), 1500);
  }
}
