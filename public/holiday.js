// Holiday mood: string lights, light snow on Today, a festive edge on the cards, Torque in a hat and scarf with a tree
// in his room, a wrapped present for the supply drop and a countdown in the date line.
// One switch in Settings: Auto (Dec 1 to Jan 6, Edmonton time), On or Off, kept on this device.
// Finals Mode (#fm) is never touched: everything here is scoped to #app.

const KEY = 'holiday';
const edmDate = (ms) => { const d = new Date(ms - 6 * 3600e3); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };

export function holidayPref() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return v === 'on' || v === 'off' ? v : 'auto'; } catch { return 'auto'; }
}
export function setHolidayPref(v) {
  try { localStorage.setItem(KEY, JSON.stringify(v === 'on' || v === 'off' ? v : 'auto')); } catch { /* private mode */ }
}
// Auto: from December 1 through January 6.
export function inSeason(now) { const { m, d } = edmDate(now); return m === 12 || (m === 1 && d <= 6); }
export function holidayOn(now, pref = holidayPref()) { return pref === 'on' ? true : pref === 'off' ? false : inSeason(now); }

// Whole days until December 25 (0 on the day). Negative after it, until the year turns.
export function daysToChristmas(now) {
  const { y, m, d } = edmDate(now);
  const today = Date.UTC(y, m - 1, d), xmas = Date.UTC(m === 1 ? y - 1 : y, 11, 25);
  return Math.round((xmas - today) / 86400e3);
}
// Short words for the date line.
export function countdownText(now) {
  const n = daysToChristmas(now), { m, d } = edmDate(now);
  if (n > 1) return `${n} days to Christmas`;
  if (n === 1) return 'Christmas Eve';
  if (n === 0) return 'Merry Christmas';
  if (m === 12 && d === 31) return 'New Year’s Eve';
  if (m === 1 && d === 1) return 'Happy New Year';
  return '';
}

// Torque's holiday line on Today, said once a day when nothing more useful is waiting.
export function holidayLine(now) {
  const n = daysToChristmas(now), { m, d } = edmDate(now), day = Math.floor((now - 6 * 3600e3) / 86400e3);
  const pick = (list) => list[day % list.length];
  if (n > 1) return `${n} days to Christmas. ${pick(['Finals first, then the break.', 'One block at a time gets you there.', 'Every block now is one less over the break.', 'Keep the streak going into the holidays.'])}`;
  if (n === 1) return 'Christmas Eve. Whatever is left can wait a day.';
  if (n === 0) return 'Merry Christmas! Nothing needs doing today.';
  if (m === 12 && d === 31) return 'Last day of the year. A good one to look back on.';
  if (m === 1 && d === 1) return 'Happy New Year! Winter term is close.';
  return pick(['Happy holidays. Rest counts as part of the plan.', 'The break is for recharging. Me too.']);
}

// Winter clips come up more often while the mood is on.
export const WINTER_CLIPS = ['turbines', 'icebreak'];

// ---------------------------------------------------------------- string lights along the top of the screen
// One SVG wire with a gentle sag between hooks, bulbs as small elements that twinkle with opacity only (cheap to animate).
const BULBS = ['#ffcf7a', '#e0614f', '#86c493', '#ffcf7a', '#f2a65a', '#e0614f', '#9ccbe8'];
export function stringLights(host) {
  let el = host.querySelector(':scope > #lights');
  const build = () => {
    const w = Math.max(320, innerWidth), span = w < 600 ? 120 : 170, hooks = Math.max(2, Math.round(w / span)), seg = w / hooks, sag = 14;
    const y = (x) => { const t = (x % seg) / seg; return 6 + sag * 4 * t * (1 - t); };
    let d = '';
    for (let i = 0; i < hooks; i++) d += `${i ? '' : `M${-2},6 `}Q${(i + 0.5) * seg},${6 + sag * 2} ${(i + 1) * seg},6 `;
    const per = w < 600 ? 4 : 5, bulbs = [];
    for (let i = 0; i < hooks; i++) for (let k = 0; k < per; k++) {
      const x = i * seg + seg * (k + 0.5) / per, n = i * per + k;
      bulbs.push(`<i style="left:${x.toFixed(1)}px;top:${y(x).toFixed(1)}px;--c:${BULBS[n % BULBS.length]};--r:${((n * 37) % 11 - 5) * 3}deg;animation-delay:${-((n * 1.37) % 5).toFixed(2)}s;animation-duration:${(3.6 + (n % 4) * 0.7).toFixed(1)}s"></i>`);
    }
    el.innerHTML = `<svg width="${w}" height="40" viewBox="0 0 ${w} 40" aria-hidden="true"><path d="${d}" /></svg>${bulbs.join('')}`;
    el.dataset.w = String(w);
  };
  if (!el) {
    el = document.createElement('div'); el.id = 'lights'; el.setAttribute('aria-hidden', 'true');
    host.prepend(el);
    let t = 0; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (el.isConnected && Number(el.dataset.w) !== Math.max(320, innerWidth)) build(); }, 200); });
  }
  if (Number(el.dataset.w) !== Math.max(320, innerWidth)) build();
  return el;
}

// Light snow over the footage (behind the cards), a fixed set of flakes moved by CSS.
export function holidaySnow(host) {
  let el = host.querySelector(':scope > #xsnow');
  if (el) return el;
  el = document.createElement('div'); el.id = 'xsnow'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = Array.from({ length: 22 }, (_, i) => `<i style="left:${(i * 47) % 100}%;animation-delay:${-((i * 17) % 110) / 10}s;animation-duration:${(9 + (i % 5) * 1.6).toFixed(1)}s;--s:${(0.5 + (i % 4) / 5).toFixed(2)};--o:${(0.45 + (i % 3) * 0.15).toFixed(2)}"></i>`).join('');
  host.appendChild(el);
  return el;
}
