// Everything the screen does that is not sign-in or the database: footage, sky and weather, tabs, motion.
import { collection, rollDrop, missionOf, premiere, TIERS, CLIP_TIERS, tierOf, pickLocked, DROP_CAP as DROP_LIMIT } from './rewards.js';
import { playDrop } from './drop.js';
import { playChest, preloadChest } from './chest.js';
import { COLORS, CURRENT, TERM } from './courses.js';
import { STAGES, buildSession, ownId, sessionInfo, tagged } from './midterm.js';
import { midById, midPanel, runOf } from './midterm-view.js';
import { COLD, coldHubOf, coldRunOf, setFor } from './cold.js';
import { backFrom, elapsed, hms, isSaved, liveToday, reconcile, splitAtMidnight, togglePause, unshare } from './clock.js';
import { canFloat, openFloat } from './float.js';
import { blockId, freeSlot, withAdded } from './neglect.js';
import { matchLight } from './day.js';
import { inOrder } from './order.js';
import { TABS, startBtn, proveFor, renderTab, heroOf, isQuiet, studyTotals, lastSync, notices, noticesHtml, finalsHtml, statsHtml, settingsHtml, ideaOfDay, commitOf, project, gpaOf, focusStats, recordStreak, buildProgress, lecturesEnded, attendStats, intelFacts, torqueState, torqueVoice, torqueNeglect, torqueWear, voiceButtons, torqueTalk, torqueSuggest, torqueFlags, torqueHat, inParcel, parcelDue, perfectToday, personalBests } from './render.js';
import { scene, phaseOf } from './scene.js';
import { holidayOn, holidayPref, setHolidayPref, countdownText, stringLights, holidaySnow, WINTER_CLIPS } from './holiday.js';
import { fmtKm, MODES as ASC_MODES, modeCards, deckStats } from './ascent/core.js';
import { idleGuard, stillCard, LIMITS, clock as hhmm } from './idle.js';
import { pager } from './pager.js';
import { KINDS, WHY, dailySteps, lectureSteps, setupOf, stepLines } from './review.js';
import { nextScene, waiting, preload, playScene } from './story.js';
import './v2.js';

const $ = (id) => document.getElementById(id);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const saver = !!(navigator.connection && navigator.connection.saveData);
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };

// Edmonton is UTC-6 all year.
const edm = (ms) => { const d = new Date(ms - 6 * 3600e3); return { hour: d.getUTCHours() + d.getUTCMinutes() / 60, month: d.getUTCMonth() }; };
// Open-Meteo WMO weather codes: the words shown, and what the sky over the footage does.
const WX_WORD = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
  56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Heavy freezing rain', 71: 'Light snow', 73: 'Snow',
  75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail' };
const wxWord = (code) => WX_WORD[code] || 'Clear';
// k: falling particles (snow, grains, drizzle, rain); n: how many; cloud 0-1; fog, freeze, thunder flags; wind in px of sideways drift.
function wxSky(w) {
  const c = w.code, P = { k: '', n: 0, cloud: Math.min(1, (w.cloud ?? 0) / 100), fog: false, freeze: false, thunder: false };
  const set = (k, n, extra = {}) => Object.assign(P, { k, n, cloud: Math.max(P.cloud, 0.85) }, extra);
  if (c === 1) P.cloud = Math.max(P.cloud, 0.25); else if (c === 2) P.cloud = Math.max(P.cloud, 0.5); else if (c === 3) P.cloud = Math.max(P.cloud, 0.9);
  else if (c === 45 || c === 48) Object.assign(P, { fog: true, freeze: c === 48, cloud: Math.max(P.cloud, 0.7) });
  else if (c >= 51 && c <= 57) set('drizzle', { 51: 26, 53: 40, 55: 56, 56: 32, 57: 50 }[c], { freeze: c >= 56 });
  else if (c >= 61 && c <= 67) set('rain', { 61: 22, 63: 38, 65: 58, 66: 28, 67: 50 }[c], { freeze: c >= 66 });
  else if (c >= 71 && c <= 75) set('snow', { 71: 22, 73: 40, 75: 64 }[c]);
  else if (c === 77) set('grains', 46);
  else if (c >= 80 && c <= 82) set('rain', { 80: 30, 81: 46, 82: 66 }[c]);
  else if (c === 85 || c === 86) set('snow', c === 85 ? 36 : 60);
  else if (c >= 95) set('rain', 60, { thunder: true });
  if (w.vis != null && w.vis < 1000) P.fog = true;
  // wind_direction is where it blows from: from the west (270) pushes the drops to the right
  const sp = Math.min(60, (w.wind || 0) * 1.1), dir = ((w.windDir ?? 270) * Math.PI) / 180;
  P.wind = Math.round(-Math.sin(dir) * sp);
  return P;
}
const wxKind = (code) => wxSky({ code }).k;

// A greeting that depends on the hour, the weekday, and how long it has been.
export function greeting(name, now, lastVisit) {
  const d = new Date(now - 6 * 3600e3);
  const h = d.getUTCHours(), day = d.getUTCDay(), pick = (list) => list[Math.floor(now / 86400e3) % list.length];
  if (lastVisit && now - lastVisit > 3 * 86400e3) return `Glad to see you back, ${name}.`;
  if (h < 5) return `Up late, ${name}?`;
  if (h < 8) return pick([`Early start, ${name}.`, `First one up, ${name}?`]);
  if (h >= 22) return pick([`Still at it, ${name}?`, `Wrapping up, ${name}?`]);
  if (day === 1 && h < 12) return `New week, ${name}.`;
  if (day === 5 && h >= 17) return `Friday night, ${name}.`;
  if ((day === 0 || day === 6) && h < 12) return `Happy ${day ? 'Saturday' : 'Sunday'}, ${name}.`;
  if (h < 12) return pick([`Good morning, ${name}.`, `Morning, ${name}.`]);
  if (h < 17) return pick([`Good afternoon, ${name}.`, `Back at it, ${name}.`, `Good to see you, ${name}.`]);
  return pick([`Good evening, ${name}.`, `Evening, ${name}.`]);
}

const inMode = () => ['ascent', 'fm', 'mt'].some((c) => document.body.classList.contains(c));
export function mount(state, hooks) {
  state.ideaDay = store.get('ideaDay');
  // The page shell and the scripts must be the same version. If the shell is older, fetch it again once.
  if (!$('bell') || !$('inbox') || !$('focus') || !$('quiz') || !$('focus-check') || !document.querySelector('nav [data-tab="body"]') || !$('focus-pause') || !$('focus-courses') || !$('attend')) { try { if (!sessionStorage.getItem('reshell11')) { sessionStorage.setItem('reshell11', '1'); location.reload(); } } catch { /* carry on */ } }

  let weather = store.get('wx');
  let clips = [];
  let clipAt = Number(store.get('clip') || 0);
  let lastSwap = Date.now();
  let shownTab = null;
  let bannerNote = '';
  let lastPhase = '';
  let lastNotes = '', lastHero = '', lastView = '', enterT = 0;
  let auroraWas = false;
  let panel = 'notes';
  const film = $('film');

  // ---------- sky: real sunrise and sunset when the weather service answers, the clock otherwise ----------
  function phase(now) {
    if (state.debug && state.debug.phase) return state.debug.phase;
    const { hour } = edm(now);
    if (weather && weather.rise != null && weather.day === new Date(now - 6 * 3600e3).toISOString().slice(0, 10)) {
      const { rise, set } = weather;
      return hour < rise - 0.7 || hour >= set + 0.6 ? 'night' : hour < rise + 0.8 ? 'dawn' : hour < set - 1 ? 'day' : 'dusk';
    }
    return phaseOf(hour);
  }
  async function loadWeather() {
    if (weather && Date.now() - weather.at < 30 * 60e3) return;
    try {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=53.5232&longitude=-113.5263&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,visibility&daily=sunrise,sunset&timezone=Etc%2FGMT%2B6&forecast_days=1');
      const j = await r.json();
      const hm = (iso) => Number(iso.slice(11, 13)) + Number(iso.slice(14, 16)) / 60;
      const cu = j.current;
      weather = { at: Date.now(), day: j.daily.time[0], temp: Math.round(cu.temperature_2m), code: cu.weather_code, cloud: cu.cloud_cover, wind: cu.wind_speed_10m, windDir: cu.wind_direction_10m, vis: cu.visibility, rise: hm(j.daily.sunrise[0]), set: hm(j.daily.sunset[0]), setText: j.daily.sunset[0].slice(11, 16) };
      store.set('wx', weather);
      render();
    } catch { /* offline: keep the last reading */ }
  }
  function paintSky() {
    const now = state.now;
    const ph = phase(now);
    const DEBUG_WX = { snow: 73, rain: 63, drizzle: 53, fog: 45, overcast: 3, cloudy: 2, thunder: 95, freezing: 67, grains: 77 };
    const wxNow = state.debug && state.debug.wx ? { code: DEBUG_WX[state.debug.wx] ?? 0, wind: 18, windDir: 270 } : weather && Date.now() - weather.at < 3 * 3600e3 ? weather : null;
    const sky = wxNow ? wxSky(wxNow) : { k: '', n: 0, cloud: 0, wind: 0 };
    skyNow = { ...sky, temp: wxNow ? wxNow.temp : null };
    const kind = sky.k + (sky.fog ? 'F' : '') + (sky.thunder ? 'T' : '') + Math.round(sky.cloud * 4) + sky.n + (sky.freeze ? 'I' : '');
    document.documentElement.dataset.phase = ph;
    document.documentElement.dataset.theme = ph === 'night' || ph === 'dusk' ? 'night' : 'day';
    $('dateline').textContent = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Etc/GMT+6', weekday: 'long', month: 'long', day: 'numeric' });
    paintHoliday(now, sky);
    $('weather').textContent = weather && Date.now() - weather.at < 3 * 3600e3 ? `${weather.temp}°, ${wxWord(weather.code).toLowerCase()}${ph === 'day' ? `, sunset ${weather.setText}` : ''}` : '';
    if (auroraOn()) { $('weather').textContent = `Aurora likely tonight, Kp ${Number((state.data.aurora || {}).kp || 5).toFixed(0)}` + ($('weather').textContent ? ` · ${$('weather').textContent.split(',')[0]}` : ''); }
    if (auroraOn() !== auroraWas) { auroraWas = auroraOn(); film.dataset.id = ''; pickClip(false); }
    if (ph + kind !== lastPhase) {
      lastPhase = ph + kind;
      const { hour, month } = edm(now);
      const fake = { night: 23, dawn: 7, day: 12, dusk: 17.5 }[ph];
      $('scene').innerHTML = scene({ hour: state.debug && state.debug.phase ? fake : hour, month, workLeft: true, books: ['#7e9db1', '#c8a85e', '#a48fb0', '#84a889', '#cc8d72'] });
      // the sky over the footage: clouds and fog as layers, the footage dulled under cloud, then whatever is falling
      const n = calm ? 0 : sky.n, slow = sky.k === 'snow' || sky.k === 'grains';
      const dur = (i) => (sky.k === 'snow' ? 7 + (i % 6) : sky.k === 'grains' ? 3 + (i % 4) * 0.4 : sky.k === 'drizzle' ? 1.1 + (i % 5) / 8 : 0.62 + (i % 5) / 12);
      document.documentElement.dataset.sky = sky.fog ? 'fog' : sky.cloud >= 0.8 ? 'overcast' : sky.cloud >= 0.4 ? 'cloudy' : '';
      $('wx').className = [sky.k, sky.freeze ? 'freeze' : '', sky.thunder ? 'thunder' : ''].filter(Boolean).join(' ');
      $('wx').style.setProperty('--wind', `${slow ? sky.wind * 2 : sky.wind}px`);
      $('wx').style.setProperty('--tilt', `${(-sky.wind / 9).toFixed(1)}deg`);
      $('wx').innerHTML = (sky.cloud >= 0.2 ? `<div class="wx-cloud" style="opacity:${(0.25 + sky.cloud * 0.6).toFixed(2)}"></div>` : '')
        + (sky.fog ? '<div class="wx-fog"></div>' : '') + (sky.thunder && !calm ? '<div class="wx-bolt"></div>' : '')
        + Array.from({ length: n }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${-((i * 13) % 90) / 10}s;animation-duration:${dur(i).toFixed(2)}s;--s:${0.6 + (i % 4) / 4}"></i>`).join('');
      pickClip(false);
    }
  }

  // ---------- holiday mood (holiday.js): lights, light snow on Today, the countdown, a class for the CSS ----------
  let holidayWas = null;
  function paintHoliday(now, sky) {
    state.holidayPref = holidayPref();
    const on = holidayOn(now, state.holidayPref);
    state.holiday = on;
    const root = document.documentElement;
    if (on) root.dataset.holiday = '1'; else delete root.dataset.holiday;
    if (on) {
      const cd = countdownText(now);
      if (cd) { const c = document.createElement('span'); c.className = 'xmas-cd'; c.textContent = cd; $('dateline').append(c); }
      stringLights($('app'));
      // light snow over the footage on Today, unless something real is already falling or motion is turned down
      if (!calm) holidaySnow($('stage')).hidden = !!(sky && sky.k);
    }
    if (holidayWas !== null && holidayWas !== on) { film.dataset.id = ''; pickClip(false); }
    if (holidayWas !== on && tq && tq.holiday) tq.holiday(on);
    holidayWas = on;
  }

  // ---------- footage ----------
  // Some clips are locked until the longest streak reaches their number of days.
  const level = () => recordStreak(state, Date.now());
  // Aurora night: NOAA forecasts Kp 5 or more for tonight and it is dark. Then the aurora clip takes over.
  const auroraOn = () => { const a = state.data.aurora, ph = document.documentElement.dataset.phase; return !!(state.debug && state.debug.aurora) || !!(a && a.kp >= 5 && Date.now() < a.until && Date.now() > a.until - 14 * 3600e3 && (ph === 'night' || ph === 'dusk')); };
  // Footage on screen: clips he owns. Locked ones come from supply drops; mission stages from the month's mission.
  const owned = () => collection(state, clips, level()).owned;
  // Legendary Cuts stay out of the everyday rotation so they keep their weight: one comes round every eighth change.
  const pool = () => {
    const au = clips.filter((c) => c.aurora); if (auroraOn() && au.length) return au;
    const o = owned(), all = clips.filter((c) => !c.aurora && o.has(c.id)), day = all.filter((c) => tierOf(c) !== 'legend');
    // The footage follows the light outside: daylight clips by day, launches after dark.
    const list = matchLight(day.length ? day : all, document.documentElement.dataset.phase);
    // Holiday mood: the snowy clips he owns come up about three times as often
    if (!state.holiday) return list;
    const snowy = list.filter((c) => WINTER_CLIPS.includes(c.id));
    return snowy.length ? list.flatMap((c) => (WINTER_CLIPS.includes(c.id) ? [c, c, c] : [c])) : list;
  };
  const legends = () => { if (auroraOn()) return []; const o = owned(); return clips.filter((c) => !c.aurora && o.has(c.id) && tierOf(c) === 'legend'); };
  function checkUnlocks() {
    if (!clips.length || !state.gotControls) return;
    const o = owned(), all = clips.filter((c) => !c.aurora);
    state.clipInfo = { open: all.filter((c) => o.has(c.id)).length, all: all.length, next: 0 };
  }
  function pickClip(advance) {
    const list = pool();
    if (!list.length) return;
    if (advance) { clipAt += 1; store.set('clip', clipAt); }
    const lg = legends(), c = advance && lg.length && clipAt % 8 === 7 ? lg[Math.floor(clipAt / 8) % lg.length] : list[clipAt % list.length];
    if (film.dataset.id === c.id) return;
    film.dataset.id = c.id;
    lastSwap = Date.now();
    const stage = $('stage');
    // A dissolve: the last frame of the old clip is held on top and fades out while the new one starts underneath.
    const fade = advance && !calm && !saver && film.getAttribute('src') && film.readyState >= 2 && dissolve(stage);
    if (!fade) stage.classList.add('swap');
    setTimeout(() => {
      const wide = !!c.wide && innerWidth >= 900 && innerWidth > innerHeight;
      film.poster = `/media/${c.id}${wide ? '-wide' : ''}.jpg`; if (tq) tq.light(film.poster);
      film.style.objectPosition = c.pos || '50% 50%';
      if (calm || saver) film.removeAttribute('src'); else { film.src = `/media/${c.id}${wide ? '-wide' : ''}.mp4`; film.play().catch(() => {}); }
      stage.classList.add('has-film');
      stage.classList.remove('swap');
    }, advance && !fade ? 380 : 0);
    $('stage').style.setProperty('--still', `url(/media/${c.id}.jpg)`);
    $('clip').hidden = false;
    $('clip-name').textContent = c.title;
    $('peek-where').textContent = c.where;
    $('peek-title').textContent = c.title;
    $('peek-fact').textContent = c.fact;
    $('peek-src').textContent = `Footage: ${c.credit}, ${c.lic}`;
    $('peek-src').href = c.page;
    $('credit').innerHTML = ''; $('credit').append(Object.assign(document.createElement('button'), { textContent: `Footage: ${c.title}. ${c.credit}, ${c.lic}.` }));
    $('intro-clip').textContent = `${c.title}. ${c.where}.`;
  }
  function dissolve(stage) {
    try {
      const cv = document.createElement('canvas'), w = film.videoWidth, h = film.videoHeight;
      if (!w || !h) return false;
      cv.width = Math.min(w, 1280); cv.height = Math.round(cv.width * h / w);
      cv.getContext('2d').drawImage(film, 0, 0, cv.width, cv.height);
      cv.className = 'film-hold'; cv.style.objectPosition = film.style.objectPosition || '50% 50%';
      stage.querySelectorAll('.film-hold').forEach((x) => x.remove());
      film.insertAdjacentElement('afterend', cv);
      let gone = false;
      const go = () => { if (gone) return; gone = true; cv.classList.add('out'); setTimeout(() => cv.remove(), 1700); };
      film.addEventListener('playing', go, { once: true }); setTimeout(go, 2500);
      return true;
    } catch { return false; }
  }
  // Circulation: the owned clips take turns, every 50 seconds on the home screen and every 2.5 minutes behind the study
  // timer. Only while the footage is on screen and playing; never in Finals Mode, a quiz, the clip details or a full-screen film.
  setInterval(() => {
    if (calm || saver || document.hidden || !clips.length || !film.getAttribute('src') || film.paused || inMode()) return;
    const b = document.body.classList, studying = b.contains('focus');
    if (['quiz', 'mt', 'peek', 'intro', 'film', 'inbox', 'attend'].some((k) => b.contains(k)) || (cineEl && !cineEl.hidden)) return;
    if (!studying && (document.body.dataset.tab !== 'home' || scrollY > innerHeight * 0.5)) return;
    if (Date.now() - lastSwap >= (studying ? 150e3 : 50e3)) pickClip(true);
  }, 5000);
  // A clip that fails to load is skipped instead of leaving the screen empty.
  let failed = 0;
  film.addEventListener('error', () => { if (film.getAttribute('src') && failed++ < 3) { film.dataset.id = ''; pickClip(true); } });
  film.addEventListener('playing', () => { failed = 0; });
  fetch('/media/clips.json').then((r) => r.json()).then((j) => { clips = j.clips || []; state.clips = clips; pickClip(false); render(); }).catch(() => {});
  if (!store.get('clipDay') || store.get('clipDay') !== new Date().toDateString()) { clipAt += 1; store.set('clip', clipAt); store.set('clipDay', new Date().toDateString()); }
  // Stop decoding video when it cannot be seen.
  document.addEventListener('visibilitychange', () => { if (document.hidden) film.pause(); else if (film.src && scrollY < innerHeight && !ascOn()) film.play().catch(() => {}); });
  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => { ticking = false; if (!film.src || ascOn()) return; if (scrollY > innerHeight * 0.85) film.pause(); else if (film.paused && !document.hidden) film.play().catch(() => {}); });
  }, { passive: true });

  const peek = (on) => {
    if (on) scrollTo({ top: 0, behavior: 'smooth' });
    document.body.classList.toggle('peek', on);
    $('peek').hidden = false;
    if (!on) setTimeout(() => { if (!document.body.classList.contains('peek')) $('peek').hidden = true; }, 500);
  };

  // ---------- arriving: five seconds of the day's footage and a greeting, then the app slides in ----------
  let introTimer = 0;
  // ---------- cinema: one full-screen player for mission stages, new clips and collection replays ----------
  let cineEl = null, cineT = 0, cineDone = null, cineAt = 0;
  function closeCine() {
    if (!cineEl) return; clearTimeout(cineT);
    cineEl.classList.remove('on'); cineEl.querySelector('video').pause();
    const then = cineDone; cineDone = null;
    setTimeout(() => { if (!cineEl.classList.contains('on')) cineEl.hidden = true; if (then) then(); }, 900);
  }
  function cinema({ clip, still, kicker, title, sub, video = true, hold = 0, then = null, stay = false }) {
    if (!cineEl) {
      cineEl = document.createElement('div'); cineEl.id = 'stageshow'; cineEl.hidden = true;
      cineEl.innerHTML = '<video muted playsinline preload="auto" aria-hidden="true"></video><div class="ss-t"><p class="ss-k"></p><h2></h2><p class="ss-s"></p></div><button class="ss-x">Close</button>';
      document.body.appendChild(cineEl);
      cineEl.addEventListener('click', () => { if (Date.now() - cineAt > 700) closeCine(); });
    }
    const v = cineEl.querySelector('video');
    cineEl.querySelector('.ss-k').textContent = kicker || '';
    cineEl.querySelector('h2').textContent = title || '';
    cineEl.querySelector('.ss-s').textContent = sub || '';
    cineDone = then;
    v.poster = `/media/${still || clip}.jpg`;
    if (video && clip && !saver) { v.src = `/media/${clip}.mp4`; v.currentTime = 0; } else { v.removeAttribute('src'); v.load(); }
    cineEl.hidden = false; void cineEl.offsetWidth; cineEl.classList.add('on'); cineAt = Date.now();
    clearTimeout(cineT);
    // stay: text he wants to read stays up until he closes it; the video holds its last frame.
    if (video && clip && !saver && !calm) {
      v.onended = () => { if (!stay) cineT = setTimeout(closeCine, 1800); };
      v.play().catch(() => { if (!stay) cineT = setTimeout(closeCine, 5000); });
      if (!stay) cineT = setTimeout(closeCine, 40000);
    } else if (!stay) cineT = setTimeout(closeCine, hold || 5000);
  }
  function stageShow(n) {
    const ms = missionOf(state.now || Date.now()), x = ms.stages[n - 1]; if (!x) return;
    if (navigator.vibrate) navigator.vibrate([20, 80, 20]);
    cinema({ clip: x.clip, kicker: ms.name, title: n === 4 ? 'Mission complete.' : `Stage ${n} of 4: ${x.n}`, sub: x.s });
  }
  function checkStage() {
    if (!state.gotControls || !state.data.week) return;
    if (document.body.classList.contains('intro') || inMode() || store.get('focus')) return;
    const bp = buildProgress(state, state.now || Date.now()), n = bp.stage;
    const saved = store.get('buildStage');
    if (!saved) return store.set('buildStage', { month: bp.week, n });
    const was = saved.month === bp.week ? saved.n : 0;
    if (n !== was) store.set('buildStage', { month: bp.week, n });
    if (n > was) {
      const ms = bp.mission, owned = new Set(((state.controls || {}).dropLog || []).filter((d) => d.k === 'stage').map((d) => d.id));
      const add = ms.stages.slice(0, n).filter((x) => !owned.has(x.clip)).map((x) => ({ k: 'stage', id: x.clip, at: Date.now() }));
      if (add.length && hooks.saveDrop) hooks.saveDrop(add);
      setTimeout(() => stageShow(n), 700);
    }
  }

  // ---------- Torque: loaded on demand (three.js is about 170 KB), one canvas that moves between hosts ----------
  // He lives on the page (roam.js): he rolls to a free spot on whichever tab is open, goes into his room when his room on
  // Progress is in view, and sits on the focus screen during a timed block. If the block is minimised he rides along
  // on the page with a small timer.
  var tq, roam, tqClose, tqScene, tqLoading, tqDone, tqWoke, skyNow, tqTrophy, tqCheer, tqTraces, tqMonths, tqRoom;   // var without values: render() can run before this line on start-up
  const tqBusy = () => ['intro', 'quiz', 'inbox', 'attend', 'film', 'ascent', 'fm', 'mt', 'tqclose'].some((c) => document.body.classList.contains(c)) || !!document.querySelector('#stageshow:not([hidden])');
  function mountTorque() {
    // keep the sync's copy of his charge current: write when the % moves by 5+, the mood changes, or the month item flips
    if (state.gotControls && hooks.saveTorque) {
      const ts = torqueState(state, state.now || Date.now()), old = (state.controls || {}).tq || {};
      if (Math.abs((old.pct ?? -99) - ts.pct) >= 5 || old.mood !== ts.mood || old.unlocked !== ts.unlocked || old.total !== ts.total) hooks.saveTorque({ pct: ts.pct, mood: ts.mood, done: ts.done, total: ts.total, unlocked: ts.unlocked, item: ts.item });
    }
    if (state.denied || !state.data.week) { if (tq) { tq.attach(null); roam.hide(); } return; }
    const go = () => {
      if (!tq || document.body.classList.contains('tqclose')) return;   // he is at the glass; the scene brings him back
      const fz = store.get('focus'), full = fz && !$('focus').hidden;
      const now = state.now || Date.now(), ts = torqueState(state, now);
      const earned = tqTraces.earnedHats(state, now, tqMonths), hat = fz ? '' : torqueHat(state, now, earned.filter((m) => !inParcel(state, m)), ts), box = fz || !state.gotControls ? '' : parcelDue(state, now, earned);
      tq.light(film.poster); tq.set({ wear: state.debug && state.debug.wear != null ? state.debug.wear : torqueWear(state, now), charge: ts.charge, night: ts.night, exam: ts.exam, hat, phase: document.documentElement.dataset.phase, sky: skyNow, work: fz ? { start: Date.now() - elapsed(fz), planned: fz.planned } : null });
      tq.parcel(box ? { key: box, ready: () => !tqBusy(), onOpen: tqUnpacked } : null);
      tq.flags(torqueFlags(state, now));
      const won = (m) => ((((state.controls || {}).tq || {}).won) || {})[m];
      tqRoom = tqTraces.torqueTraces(state, now, tqMonths, hat); tq.traces(tqRoom);
      const el = document.querySelector('[data-torque="room"]'); if (el) el.setAttribute('aria-label', tqTraces.tracesLabel(tqRoom));
      // an earned hat is written down once, so it stays on its hook even if the study record behind it changes
      const fresh = state.gotControls && hooks.saveTorque ? [...earned, ...(ts.unlocked ? [ts.month] : [])].filter((m) => !won(m)) : [];
      if (fresh.length) { const add = Object.fromEntries(fresh.map((m) => [m, true])), c = (state.controls ||= {}); c.tq = { ...c.tq, won: { ...(c.tq || {}).won, ...add } }; hooks.saveTorque({ won: add }); }
      if (full) { roam.hide(); tq.attach($('focus-tq'), 'focus'); return; }
      tq.onTap(tqTap);
      if (document.body.classList.contains('intro')) { setTimeout(mountTorque, 400); return; }   // after the arrival screen
      roam.show(state.tab, { stay: !fz && tqStay(state.tab, ts) });
      tq.flag(perfectToday(state, now).ok);
      if (tqTrophy) { tqTrophy = false; tq.emote('trophy'); }
      if (tqCheer) { tqCheer = false; tqCelebrate(); }
      const n = Object.keys((state.controls || {}).doneAt || {}).length;
      if (tqDone >= 0 && n > tqDone) { tq.emote('celebrate'); if (tqHasNews()) setTimeout(() => tqSpeak(), 1400); }
      tqDone = n;
    };
    if (tq) return go();
    document.documentElement.classList.toggle('no-tq', calm);   // no Torque: no empty room either
    if (tqLoading || calm) return;
    tqLoading = true;
    Promise.all([import('./torque.js'), import('./roam.js'), import('./torque-close.js'), import('./torque-traces.js')]).then(([m, r, c, t]) => {
      tq = m.torque(); if (!tq) { document.documentElement.classList.add('no-tq'); return; }
      tqTraces = t; tqMonths = Object.keys(m.ITEMS); tq.onThing((kind, x) => t.traceLine(kind, tqRoom, x)); tqClose = c.closeUp; tqSentences = m.sentences;
      tq.holiday(!!state.holiday);
      roam = r.roamer(tq, { onTap: () => tqTap(), onArrive: tqArrive });
      go();
    }).catch((e) => { tqLoading = false; console.error(e); });   // offline or a slow start: the next draw tries again
  }
  // The new hat is on his head: written down, so its parcel comes only once.
  function tqUnpacked(m) {
    const add = { [m]: state.now || Date.now() }, c = (state.controls ||= {}); c.tq = { ...c.tq, opened: { ...(c.tq || {}).opened, ...add } };
    if (hooks.saveTorque) hooks.saveTorque({ opened: add });
    render();
  }
  function tqCelebrate() {
    if (!tq) { tqCheer = true; return; }
    tq.emote('celebrate');
    const p = roam && roam.mode === 'roam' ? roam.host.getBoundingClientRect() : null;
    if (p && !calm) sparks(p.left + p.width / 2, p.top + p.height * 0.3, 22, 90, state.holiday ? ['#ffffff', '#e0614f', '#86c493', '#ffcf7a'] : null);
  }

  // Talking: he speaks first only when the page has something new. Each line has a key and is said once in 3 hours.
  // A tap on him gets one suggested action; tapping again soon after gets an emote instead.
  const TQ_GAP = 20 * 60e3;
  function tqMemo(v) { try { if (v) localStorage.setItem('tq-said', JSON.stringify(v)); return JSON.parse(localStorage.getItem('tq-said') || '{}'); } catch { return v || {}; } }
  // Finds and jokes: a badge first; the line counts as said once he opens it, so one he never saw isn't lost.
  const tqVoice = (asked) => torqueVoice(state, state.now || Date.now(), asked);
  function tqHasNews() { const v = tqVoice(), m = tqMemo(); return !!v && (m.vid !== v.id || Date.now() - (m.vat || 0) > 3 * TQ_GAP); }
  function tqSpeak(asked = false) {
    const v = tq && tqVoice(asked);
    if (!v) return false;
    tq.emote(v.kind === 'joke' ? 'shrug' : 'nod');
    const seen = () => tqRate(v, 'seen');
    if (v.kind === 'joke') {   // a caption; now and then, one with a setup is told right up against the glass
      const parts = tqSentences(v.text), close = parts.length > 1 && Date.now() - Number(store.get('tqJoke') || 0) > 6 * 86400e3;
      tq.say(v.text, '', 'info', asked, { caption: true, onOpen: seen, close: close ? () => tqGlass({ joke: [parts.slice(0, -1).join(' '), parts.at(-1)], onSeen: () => { store.set('tqJoke', Date.now()); seen(); } }) || tq.say(v.text, '', 'info', true, { caption: true, onOpen: seen }) : null });
    } else tq.say(v.text, voiceButtons(v), 'info', asked, { onOpen: seen });
    tqMemo({ ...tqMemo(), vid: v.id, vat: Date.now() });
    return true;
  }
  // The close-up (torque-close.js): he comes to the glass from where he stands. False if he can't right now.
  function tqGlass(o) {
    if (!tq || !tq.host || tqBusy() || store.get('focus')) return false;
    roam.halt();
    tqScene = tqClose(tq, { ...o, onEnd: () => { tqScene = null; mountTorque(); } });
    return !!tqScene;
  }
  // The course warning, face to face. If the close-up can't run, the same words come in his capsule.
  function tqWarn(n) {
    const seen = () => tqNeglect(n.code);
    return tqGlass({ warning: n.scene, act: n.act, onSeen: seen }) || tq.say(n.text, n.act, 'alert', true, { onOpen: seen });
  }
  const tqReply = (text, act, good) => (tqScene ? tqScene.reply(text, act, good) : (tq.emote(good ? 'nod' : 'shrug'), tq.say(text, act, 'info', true)));
  let tqOpen = null, tqSentences = null;
  // What this page has for him: a line said in the last 3 hours is over. On Today the neglected-course warning comes next,
  // after anything overdue or due soon and before the finds and the next-up line.
  const tqFresh = (talk, keys) => !!talk && !(keys[talk.key] > Date.now() - 3 * 3600e3);
  function tqTalk(tab, now, keys) {
    const talk = torqueTalk(state, now, tab, { gradeSeen: Number(store.get('tqGrade') || 0) });
    if (tab !== 'home' || (talk && talk.emote === 'worried' && tqFresh(talk, keys))) return talk;
    const ng = torqueNeglect(state, now);
    return tqFresh(ng, keys) ? ng : talk;
  }
  // The warning counts as said once he opens it. Its button puts a block in the next free slot, on the page at once;
  // the next sync takes it into the plan.
  function tqNeglect(code, add = null) {
    const rec = { at: state.now || Date.now(), add }, all = ((state.controls ||= {}).neglect ||= {});
    all[code] = rec;
    if (hooks.saveNeglect) hooks.saveNeglect(code, rec);
  }
  function tqAddBlock(code) {
    const now = state.now || Date.now(), week = state.data.week, slot = freeSlot(week.days, now);
    if (!slot) return tqReply(`No free 45 minutes for ${code} in the next 4 days. Even 20 now would count.`, startBtn({ id: blockId(code, now), title: `${code} study block` }, 20, 'Start 20 min'), false);
    tqNeglect(code, { id: blockId(code, now), ...slot, made: Date.now() });
    render();
    const day = (state.data.week.days || []).findIndex((d) => (d.items || []).some((i) => i.id === blockId(code, now)));
    const when = day === 0 ? 'today' : day === 1 ? 'tomorrow' : String((week.days[day] || {}).label || '').split(',')[0], hm = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(11, 16);
    tqReply(inOrder(state.controls) ? `Done. 45 min of ${code} is on the list for ${when}.` : `Done. ${code}, ${when} ${hm(slot.at)} to ${hm(slot.end)}.`, `<button class="act" data-tqn="undo" data-course="${code}">Undo</button>`, true);
  }
  function tqUndoBlock(code) {
    const a = (((state.controls || {}).neglect || {})[code] || {}).add;
    if (!a) return;
    if (tqScene) tqScene.end();
    tqNeglect(code, null);
    state.data.week = { ...state.data.week, days: state.data.week.days.map((d) => (d.items || []).some((i) => i.id === a.id) ? { ...d, plannedMin: Math.max(0, (d.plannedMin || 0) - 45), items: d.items.filter((i) => i.id !== a.id) } : d) };
    render();
  }
  function tqRate(v, how) {
    tqOpen = v;
    const rec = { at: state.now || Date.now(), v: how, tag: v.tag, kind: v.kind };
    ((state.controls ||= {}).tqSaid ||= {})[v.id] = rec;
    if (hooks.saveVoice) hooks.saveVoice(v.id, rec);
  }
  // Staying home: he comes out whenever a page has something new to say. With nothing to say he may stay in his room:
  // always when his charge is low, late at night, or the weather is nasty (heavy snow or rain, a storm, -25 or colder),
  // and otherwise on about a third of pages, chosen per 20 minutes so he doesn't flicker in and out.
  function tqStay(tab, ts) {
    if (state.debug && state.debug.tqStay != null) return state.debug.tqStay;
    const now = state.now || Date.now(), m = tqMemo(), keys = m.keys || {};
    if (tqFresh(tqTalk(tab, now, keys), keys)) return false;
    if (tab === 'home' && tqHasNews()) return false;
    const w = skyNow || {}, nasty = w.thunder || ((w.k === 'snow' || w.k === 'rain') && (w.n || 0) >= 40) || (w.temp != null && w.temp <= -25);
    if (ts.mood === 'low' || ts.night || nasty) return true;
    const seed = Math.floor(now / (20 * 60e3)) * 7 + tab.length * 13;
    return (Math.sin(seed) * 10000 % 1 + 1) % 1 < 0.33;
  }
  function tqArrive(tab) {
    if (!tq || tqBusy() || store.get('focus')) return;
    const now = state.now || Date.now(), m = tqMemo(), keys = m.keys || {};
    const talk = tqTalk(tab, now, keys);
    if (tab === 'grades') { const g = (((state.data.alerts || {}).items) || []).filter((a) => a.tag === 'grade').reduce((t, a) => Math.max(t, a.at || 0), 0); if (g) store.set('tqGrade', g); }
    // On Today a find or joke goes ahead of the next-up line; something overdue, due soon or neglected comes first.
    const urgent = tqFresh(talk, keys) && talk.emote === 'worried';
    if (tab === 'home' && !urgent && tqHasNews()) { setTimeout(() => tqSpeak(), 600); return; }
    if (tqFresh(talk, keys)) {
      for (const k in keys) if (keys[k] < Date.now() - 86400e3) delete keys[k];
      keys[talk.key] = Date.now(); tqMemo({ ...m, keys, at: Date.now(), text: talk.text });
      if (talk.emote === 'celebrate') tqCelebrate(); else if (talk.emote) tq.emote(talk.emote);
      const kind = talk.emote === 'worried' ? 'alert' : talk.emote === 'celebrate' || talk.emote === 'excited' ? 'cheer' : talk.act ? 'go' : 'info';
      // The course warning is the one thing he doesn't wait to be asked about: he comes to you.
      setTimeout(() => (state.tab !== tab ? null : talk.code && !tqBusy() ? tqWarn(talk) : tq.say(talk.text, talk.act, kind, false, talk.code ? { close: () => tqWarn(talk) } : {})), talk.emote === 'celebrate' ? 1300 : talk.code ? 1100 : 700);
      return;
    }
  }
  let tqLastTap = 0;
  function tqTap() {
    if (!tq) return;
    if (tq.pending) return tq.openSpeech();   // something waiting: a tap on him opens it
    const fz = store.get('focus');
    if (fz && $('focus').hidden) return openFocusScreen();   // the mini timer: a tap takes him back to the block
    if (tqSpeak(true)) return;   // another find or joke, while today's allowance lasts
    if (Date.now() - tqLastTap < 25e3) {
      const mood = torqueState(state, state.now || Date.now()).mood;
      const set = mood === 'full' ? ['hop', 'dance', 'wave', 'spin', 'excited'] : mood === 'low' ? ['tap', 'shrug', 'nod', 'yawn'] : ['wave', 'nod', 'hop', 'shrug'];
      tqLastTap = Date.now(); return tq.emote(set[Math.floor(Math.random() * set.length)]);
    }
    tqLastTap = Date.now();
    const sg = torqueSuggest(state, state.now || Date.now());
    if (sg.code) return tqWarn(sg);
    tq.emote('nod'); tq.say(sg.text, sg.act, 'go', true);   // he was asked: open at once
  }

  // A full week: every committed item done earns one new clip, guaranteed, once per week.
  // Roll call: after a lecture ends, the next app open asks whether he was there. Back-to-back lectures come as one list.
  let attendOpen = false, attendLater = 0;
  function checkAttend() {
    if (attendOpen || !state.gotControls || !state.data.week || state.denied) return;
    if (document.body.classList.contains('quiz') || document.body.classList.contains('focus') || inMode() || pendingFilm || $('stageshow') && !$('stageshow').hidden) return;
    const done = (state.controls && state.controls.attend) || {};
    const due = lecturesEnded(state, state.now || Date.now()).filter((l) => !done[l.id] && l.end > attendLater);
    if (!due.length) return;
    attendOpen = true;
    setTimeout(() => openAttend(due), 900);
  }
  function openAttend(due) {
    if (document.body.classList.contains('quiz') || document.body.classList.contains('focus') || inMode()) { attendOpen = false; return; }
    const esc2 = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    $('att-k').textContent = due.length > 1 ? `Roll call · ${due.length} lectures` : 'Roll call';
    $('att-h').textContent = due.length > 1 ? 'Were you at these?' : `Were you at ${due[0].code}?`;
    $('att-list').innerHTML = due.map((l, n) => `<li data-att="${esc2(l.id)}" style="--c:${COLORS[l.code] || '#a89a88'};--n:${n}">
      <span class="att-l"><b>${esc2(l.code)}</b><span>${esc2(l.time)}</span></span>
      <span class="att-b"><button data-v="y" class="yes">Was there</button><button data-v="r">Recording</button><button data-v="n">Missed</button></span><i class="stamp" aria-hidden="true"></i></li>`).join('');
    paintAttendStreak();
    $('attend').hidden = false; requestAnimationFrame(() => document.body.classList.add('attend'));
  }
  function paintAttendStreak(bump) {
    const st = attendStats(state), el = $('att-streak');
    el.innerHTML = st.streak ? `<b>${st.streak}</b> lecture${st.streak === 1 ? '' : 's'} in a row` : st.total ? 'Start a new run' : 'Your first one';
    if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
  }
  function closeAttend() {
    document.body.classList.remove('attend'); setTimeout(() => { $('attend').hidden = true; attendOpen = false; }, 400);
  }
  function answerAttend(li, v) {
    if (li.classList.contains('done')) return;
    const id = li.dataset.att;
    // Optimistic: count it at once so the streak ticks up with the tap.
    ((state.controls ||= {}).attend ||= {})[id] = { v, at: Date.now() };
    hooks.saveAttend(id, v);
    li.classList.add('done', `v-${v}`);
    li.querySelector('.stamp').textContent = v === 'n' ? 'Catch-up planned' : v === 'r' ? 'Watched' : 'Present';
    if (v !== 'n') { const r = li.getBoundingClientRect(); sparksAt($('attend-sparks'), r.right - 60, r.top + r.height / 2, 16); if (navigator.vibrate) navigator.vibrate(14); }
    else if (navigator.vibrate) navigator.vibrate([25, 50, 25]);
    paintAttendStreak(v !== 'n');
    const left = [...$('att-list').children].filter((x) => !x.classList.contains('done'));
    if (!left.length) {
      const all = [...$('att-list').children], full = all.every((x) => !x.classList.contains('v-n'));
      if (full && all.length > 1) { $('att-h').textContent = 'Full house.'; const r = $('att-h').getBoundingClientRect(); setTimeout(() => sparksAt($('attend-sparks'), innerWidth / 2, r.top, 34, 170), 150); if (navigator.vibrate) navigator.vibrate([16, 40, 16, 40, 40]); }
      else if (!full) $('att-h').textContent = 'Got it. Catch-up is on your plan.';
      setTimeout(closeAttend, full ? 1500 : 1900);
    }
  }
  function sparksAt(box, x, y, n = 14, spread = 90) {
    if (!box || calm) return;
    for (let i = 0; i < n; i++) {
      const s2 = document.createElement('i'), a2 = (Math.PI * 2 * i) / n + Math.random() * 0.5, d2 = spread * (0.55 + Math.random() * 0.75);
      s2.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a2) * d2}px;--dy:${Math.sin(a2) * d2 - 20}px;--s:${0.6 + Math.random() * 0.9};--h:${Math.random() < 0.3 ? '#cfe3b8' : Math.random() < 0.5 ? '#ffd58a' : '#f0b45a'};animation-delay:${Math.random() * 60}ms`;
      box.appendChild(s2); setTimeout(() => s2.remove(), 1100);
    }
  }

  function checkWeek() {
    if (!state.gotControls || !clips.length || saver || inMode()) return;
    const cm = commitOf(state); if (!cm || !cm.total || cm.n < cm.total) return;
    const log = (state.controls || {}).dropLog || [];
    if (log.some((d) => d.k === 'week' && d.id === cm.week) || store.get('weekBonus') === cm.week) return;
    store.set('weekBonus', cm.week);
    const col = collection(state, clips, recordStreak(state, Date.now()));
    const pick = pickLocked(col.locked, log);
    const add = [{ k: 'week', id: cm.week, at: Date.now() }];
    if (pick) add.push({ k: 'clip', id: pick.id, crafted: 1, t: tierOf(pick), at: Date.now() });
    if (hooks.saveDrop) hooks.saveDrop(add);
    setTimeout(() => pick ? cinema({ clip: pick.id, kicker: 'Every item this week, done', title: pick.title, sub: pick.fact || pick.where, stay: true }) : banner('Week complete. Every committed item is done.'), 900);
  }

  // ---------- supply drops: earned by finished work, opened by a tap, one reward each ----------
  // The toolbox's inner light tells the tier before it opens. The app never says which colour is which.
  let opening = false;
  function openDrop() {
    if (opening || !clips.length) return;
    const now = state.now || Date.now(), rec = recordStreak(state, now);
    const col = collection(state, clips, rec);
    if (!col.pending) return;
    opening = true;
    const lastIntel = (((state.controls || {}).dropLog) || []).filter((d) => d.k === 'intel').slice(-3).map((d) => d.t);
    const intel = () => { const all = intelFacts(state, now), fresh = all.filter((f) => !lastIntel.includes(f.t)); const list = fresh.length ? fresh : all; return list.length ? list[Math.floor(Math.random() * list.length)] : null; };
    const roll = rollDrop(state, clips, rec, Math.random, intel);
    const got = roll.got.map((d) => ({ ...d, at: Date.now() }));
    if (hooks.saveDrop) hooks.saveDrop(got);
    const main = got.find((d) => d.k === 'clip') || got[0];
    const byId = (id) => clips.find((x) => x.id === id) || {};
    const e = (x) => String(x ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const text = (k, h, sub) => `<div class="tbc-t"><p class="k">${e(k)}</p><h2>${e(h)}</h2>${sub ? `<p class="s">${e(sub)}</p>` : ''}</div>`;
    const img = (id, strips = '') => `<div class="tbc-img" style="--still:url(/media/${e(id)}.jpg)">${strips}</div>`;
    let card, play = null;
    const shard = got.find((d) => d.k === 'shard');
    if (shard) {
      const c = byId(shard.id), n = Math.min(3, shard.n || col.shards + 1);
      const strips = [1, 2, 3].map((k) => `<i class="${k < n ? 'on' : k === n ? 'on new' : ''}"></i>`).join('');
      if (main.k === 'clip') { play = main.id; card = img(shard.id, strips) + text(`Third shard: the clip is complete · ${CLIP_TIERS[tierOf(c)].n}`, c.title, c.fact || c.where) + '<i data-tb-play hidden></i>'; }
      else card = img(shard.id, strips) + text(`Shard ${n} of 3`, c.title, `${3 - n === 1 ? 'One more shard completes' : 'Two more shards complete'} this clip. It fills in on your Progress page.`);
    } else if (main.k === 'clip') { const c = byId(main.id); play = main.id; card = img(main.id) + text(`New footage · ${CLIP_TIERS[tierOf(c)].n}`, c.title, c.fact || c.where) + '<i data-tb-play hidden></i>'; }
    else if (main.k === 'intel') card = `<div class="tbc-intel"><p class="k">Field report</p><b>${e(main.big)}</b><span>${e(main.t)}</span></div><div class="tbc-t"><p class="s">${e(main.s)}</p></div>`;
    else if (main.k === 'fact') { const c = byId(main.id); card = img(main.id) + text(c.title, c.where || c.title, c.fact); }
    else { const c = clips[Math.floor(Math.random() * clips.length)] || {}; card = img(c.id) + text('From the archive', c.title || 'Footage', c.where || ''); }
    const opts = {
      tier: roll.tier, color: roll.color || TIERS[roll.tier], card, calm: calm || saver,
      onAction: (a) => { if (a === 'play' && play) { const c = byId(play); setTimeout(() => cinema({ clip: play, kicker: CLIP_TIERS[tierOf(c)].n, title: c.title, sub: c.fact || c.where, stay: true }), 300); } },
      onClose: () => { opening = false; render(); },
    };
    // The rendered chest; the CSS toolbox if it cannot play (no WebGL, video failed) or motion is turned down.
    const css = () => playDrop({ ...opts, tier: roll.tier === 'clip' ? 'clip' : 'common' });
    if (calm || saver || !playChest({ ...opts, onFail: css })) css();
  }

  // The week film: five cards over full-screen footage, about 20 seconds. A reward: plays itself once when the week closes (Friday from 20:00, or Saturday if missed), no button.
  let filmRun = null, pendingFilm = false;
  function filmCards() {
    const now = Date.now(), fs = focusStats(state, now), w = state.data.week || {};
    const key = new Date(now - 6 * 3600e3).toISOString().slice(0, 10);
    const hours = Math.round(fs.weekMin / 6) / 10, daysDone = fs.days.filter((d) => d.done).length;
    const exam = (w.finals || []).map((f) => ({ ...f, left: Math.round((Date.parse(f.date) - Date.parse(key)) / 86400e3) })).filter((f) => f.left >= 0).sort((x, y) => x.left - y.left)[0];
    const next = (w.days || []).slice(0, 7), plan = Math.round(next.reduce((t, d) => t + (d.plannedMin || 0), 0) / 6) / 10, due = next.flatMap((d) => d.items).filter((i) => i.kind === 'task').length;
    const best = [...fs.days].sort((x, y) => y.min - x.min)[0];
    return [
      ['Your week.', new Date(now).toLocaleDateString('en-CA', { timeZone: 'Etc/GMT+6', month: 'long', day: 'numeric' })],
      [`${hours} hours`, hours ? `on the clock${best && best.min ? `. Biggest day: ${best.min} min.` : '.'}` : 'on the clock. The timer starts counting when you do.'],
      [`${daysDone} of 7 days`, `with a block finished. Streak: ${fs.streak}.`],
      exam ? [`${exam.left} days`, `to the ${exam.code} final.`] : null,
      [`${plan} hours`, `planned for the next 7 days${due ? `, ${due} due` : ''}.`],
    ].filter(Boolean);
  }
  function filmCard() {
    const [big, small] = filmRun.cards[filmRun.i];
    for (const [id, text] of [['hello', big], ['intro-clip', small]]) { const el = $(id); el.textContent = text; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); }
    clearTimeout(filmRun.t); filmRun.t = setTimeout(filmNext, 4000);
  }
  function filmNext() {
    if (!filmRun) return; filmRun.i += 1;
    if (filmRun.i >= filmRun.cards.length) {
      const prize = filmRun.prize; clearTimeout(filmRun.t); filmRun = null; document.body.classList.remove('film'); endIntro();
      // The premiere ends on the best footage earned this week, full screen.
      if (prize) setTimeout(() => cinema({ clip: prize.id, kicker: 'Earned this week', title: prize.title, sub: prize.fact || prize.where }), 600);
      return;
    }
    filmCard();
  }
  function playFilm() {
    const week = Date.now() - 7 * 86400e3, log = ((state.controls || {}).dropLog || []).filter((d) => d.at > week && (d.k === 'clip' || d.k === 'stage'));
    const pick = log.find((d) => d.k === 'stage') ? log.filter((d) => d.k === 'stage').pop() : log.pop();
    const prize = pick ? (clips.find((x) => x.id === pick.id) || { id: pick.id, title: 'Mission stage' }) : null;
    const cards = filmCards(); if (prize) cards.push(['And this week you earned', prize.title]);
    filmRun = { cards, i: 0, t: 0, prize };
    document.body.classList.remove('inbox');
    $('intro').hidden = false; document.body.classList.add('intro', 'film'); scrollTo(0, 0);
    filmCard();
  }

  function endIntro() {
    clearTimeout(introTimer);
    if (!document.body.classList.contains('intro')) return;
    document.body.classList.remove('intro');
    replayEnter();
    setTimeout(() => { $('intro').hidden = true; }, 700);
  }
  // Week close (Friday from 20:00, or Saturday if missed): the week film plays once. This used to be checked only
  // on a cold start, so a phone that resumed the app from the background never saw it; it's now also checked on
  // every return to the app and every render.
  let filmKey = '';
  function weekClose(now) {
    const loc = new Date(now - 6 * 3600e3), wd = loc.getUTCDay();
    const closing = (wd === 5 && loc.getUTCHours() >= 20) || wd === 6;
    const fkey = new Date(loc.getTime() - (wd === 6 ? 86400e3 : 0)).toISOString().slice(0, 10);
    if (pendingFilm || calm || store.get('focus') || !closing || store.get('filmShown') === fkey) return false;
    const busy = ['intro', 'quiz', 'focus', 'attend', 'film', 'ascent', 'fm', 'mt'].some((c) => document.body.classList.contains(c));
    if (busy) return false;
    // Marked as shown only once it actually plays: an app update reloads the page, and marking it here lost the film.
    filmKey = fkey; pendingFilm = true; return true;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && weekClose(Date.now()) && state.gotControls) render(); });
  function enter(name) {
    const now = Date.now();
    const last = Number(store.get('seenAt') || 0);
    state.hello = greeting(name, (state.debug && state.debug.now) || now, last);
    store.set('seenAt', now);
    const force = state.debug && state.debug.intro;
    if (weekClose(now)) return;
    if (calm || store.get('focus') || (!force && now - last < 20 * 60e3)) return;
    $('hello').textContent = state.hello;
    $('intro').hidden = false;
    document.body.classList.add('intro');
    scrollTo(0, 0);
    introTimer = setTimeout(endIntro, 5000);
  }
  $('intro').addEventListener('click', () => (filmRun ? filmNext() : endIntro()));

  // ---------- warm-up: up to three multiple-choice questions before a review block. No retries, nothing piles up. ----------
  const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let quizRun = null;
  function quizFor(id) {
    if (!$('quiz') || !id) return [];
    const seen = (state.controls || {}).quiz || {};
    const fresh = (((state.data.quiz || {}).items) || []).filter((q) => !q.lec && !q.use && !(seen[q.id] && Date.now() - seen[q.id].at < 7 * 86400e3));
    const own = fresh.filter((q) => q.k === id);
    // No questions for this exact topic yet: warm up on other topics from the same course instead.
    const code = (String(id).match(/^rv-([a-z]+(?:-[a-z]+)?-\d{3})/) || [])[1];
    const same = code ? fresh.filter((q) => q.k !== id && q.course.toLowerCase().replace(/ /g, '-') === code) : [];
    return [...own, ...same].slice(0, 3);
  }
  // A burst of sparks from a point: the reward for a right answer. Skipped under reduced motion.
  function sparks(x, y, n = 14, spread = 90, pal = null) {
    const box = $('quiz-sparks'); if (!box || calm) return;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i'), a = (Math.PI * 2 * i) / n + Math.random() * 0.5, d = spread * (0.55 + Math.random() * 0.75);
      s.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 20}px;--s:${0.6 + Math.random() * 0.9};--h:${pal ? pal[i % pal.length] : Math.random() < 0.3 ? '#cfe3b8' : Math.random() < 0.5 ? '#ffd58a' : '#f0b45a'};animation-delay:${Math.random() * 60}ms`;
      box.appendChild(s); setTimeout(() => s.remove(), 1100);
    }
  }
  // One run of questions, slides and paper problems. Every review is a list of steps (review.js) shown one at a time.
  // check: the plan item it finishes; info: what the result screen may say about it.
  const todayKey = () => new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
  const asSteps = (qs) => qs.map((q) => ({ t: 'q', q, k: q.k, s: 'q', idea: null }));
  function startQuiz(steps, then, check = null, info = {}) {
    quizRun = { steps, i: 0, res: {}, then, check, info, streak: 0, marks: {}, missed: [], id: Date.now() };
    $('quiz-sparks').textContent = ''; $('quiz').hidden = false; document.body.classList.add('quiz'); scrollTo(0, 0); paintStep();
  }
  const scored = (st) => st.t === 'q' || (st.t === 'paper' && st.mode !== 'ex');
  // A screen slides in; the others leave.
  function quizScreen(id) {
    for (const x of ['quiz-run', 'quiz-idea', 'quiz-rev', 'quiz-result']) $(x).hidden = x !== id;
    const box = $(id); if (id !== 'quiz-run') { box.classList.remove('in'); void box.offsetWidth; box.classList.add('in'); }
    scrollTo(0, 0); $('quiz').scrollTop = 0;
  }
  const nextWord = () => { const n = quizRun.steps[quizRun.i + 1]; return !n ? (quizRun.info.onto ? 'On to the timed set' : quizRun.check ? 'See result' : 'Start the block') : n.t === 'idea' ? 'Key idea' : n.t === 'paper' ? (n.mode === 'ex' ? 'Solved example' : 'On paper') : 'Next question'; };
  function paintStep() {
    const run = quizRun, st = run.steps[run.i];
    if (!st) return run.check && !run.info.onto ? quizResult() : endQuiz();
    if (st.t === 'idea') return showIdea(st);
    if (st.t === 'paper') return showPaper(st);
    quizScreen('quiz-run'); paintQuiz(st);
  }
  function stepNext() { if (!quizRun) return; quizRun.i += 1; paintStep(); }
  function record(st, id, ok, text) {
    const run = quizRun;
    run.res[id] = { at: Date.now(), ok, k: st.k || null, s: st.s || st.mode, r: run.id, ...(ok ? {} : { q: String(text).slice(0, 90) }), ...(st.q && st.q.lec ? { l: 1 } : {}) };
    if (scored(st)) run.marks[run.i] = ok;
    if (!ok) run.missed.push({ st, id });
  }
  // The reason for a miss, one tap, never required. It decides how the topic comes back.
  function askWhy(box, id) {
    box.hidden = false;
    box.innerHTML = `<p>What happened?</p>${Object.entries(WHY).map(([w, x]) => `<button data-why="${w}" data-for="${esc(id)}" aria-pressed="false">${x.n}</button>`).join('')}`;
  }
  function pickWhy(b) {
    const x = quizRun && quizRun.res[b.dataset.for]; if (!x) return;
    x.w = b.dataset.why; for (const o of b.parentElement.querySelectorAll('button')) o.setAttribute('aria-pressed', String(o === b));
    b.parentElement.querySelector('p').textContent = `Next time: ${WHY[x.w].next}.`;
    if (navigator.vibrate) navigator.vibrate(8);
  }
  function paintPips() {
    const at = quizRun.steps.map((st, n) => [st, n]).filter(([st]) => scored(st));
    $('quiz-pips').innerHTML = at.map(([, n]) => `<i class="${quizRun.marks[n] === true ? 'ok' : quizRun.marks[n] === false ? 'no' : n === quizRun.i ? 'now' : ''}"></i>`).join('');
  }
  function paintQuiz(st) {
    const run = quizRun, q = st.q, all = run.steps.filter((x) => x.t === 'q');
    run.answered = false;
    $('quiz-top').textContent = run.check ? `${q.course} · ${st.topic || q.topic || 'lecture'}${run.info.schedule ? ' · from the course schedule' : ''}` : `Warm-up ${all.indexOf(st) + 1} of ${all.length} · ${q.course}`;
    $('quiz-combo').textContent = ''; $('quiz-combo').className = '';
    const h = $('quiz-q'); h.textContent = q.q; h.classList.remove('in'); void h.offsetWidth; h.classList.add('in');
    const box = $('quiz-opts'); box.textContent = '';
    q.o.forEach((text, n) => { const b = document.createElement('button'); b.className = 'opt'; b.dataset.opt = n; b.style.setProperty('--n', n); b.textContent = text; box.appendChild(b); });
    $('quiz-exp').textContent = ''; $('quiz-exp').className = ''; $('quiz-why').hidden = true;
    $('quiz-next').hidden = true; $('quiz-skip').hidden = false; $('quiz-skip').textContent = run.check ? 'Not now' : 'Skip warm-up';
    // "Prove it" is offered once, before the first answer.
    $('quiz-prove').hidden = !(run.info.prove && run.i === 0);
    // The topic's type, one tap to change it.
    const kd = $('quiz-kind'), kind = run.info.kind; $('quiz-kinds').hidden = true;
    kd.hidden = !(kind && run.i === 0 && st.k); if (!kd.hidden) { kd.textContent = `${KINDS[kind].n} topic`; kd.dataset.k = st.k; }
    paintPips();
  }
  function answerQuiz(n) {
    if (!quizRun || quizRun.answered) return;
    const run = quizRun, st = run.steps[run.i], q = st.q, ok = n === q.c, id = st.id || q.id;
    run.answered = true; run.streak = ok ? run.streak + 1 : 0;
    record(st, id, ok, q.q);
    const opts = [...$('quiz-opts').querySelectorAll('.opt')];
    opts.forEach((b, i) => { b.disabled = true; if (i === q.c) b.classList.add('right'); else if (i === n) b.classList.add('wrong'); });
    if (ok) {
      const r = opts[n].getBoundingClientRect(); opts[n].classList.add('pop');
      sparks(r.left + r.width / 2, r.top + r.height / 2, 14 + 4 * Math.min(run.streak, 3), 80 + 20 * Math.min(run.streak, 3));
      if (run.streak >= 2) { const c = $('quiz-combo'); c.textContent = run.streak >= 3 ? `${run.streak} in a row. On fire.` : `${run.streak} in a row`; c.className = ''; void c.offsetWidth; c.className = run.streak >= 3 ? 'go hot' : 'go'; if (run.streak >= 3 && navigator.vibrate) navigator.vibrate([12, 40, 12]); }
    } else {
      opts[n].classList.add('shake');
      if (run.check && st.k) askWhy($('quiz-why'), id);
      // The explanation opens only after a miss.
      if (run.check && st.idea) run.steps.splice(run.i + 1, 0, { t: 'idea', idea: st.idea, course: q.course });
    }
    $('quiz-exp').textContent = (ok ? 'Right. ' : 'Not that one. ') + q.e; $('quiz-exp').className = ok ? 'ok' : 'no';
    // A right "Prove it" ends the review there; a wrong one goes on with the normal review.
    if (st.s === 'prove') { if (ok) { run.steps.length = run.i + 1; run.info.proved = true; } else if (!run.info.rest) run.info.failed = true; }
    $('quiz-next').textContent = nextWord();
    $('quiz-next').hidden = false; $('quiz-skip').hidden = true; $('quiz-prove').hidden = true; $('quiz-kind').hidden = true; $('quiz-kinds').hidden = true;
    paintPips();
    if (navigator.vibrate) navigator.vibrate(ok ? (run.streak >= 2 ? [10, 40, 18] : 12) : [30, 60, 30]);
  }
  function proveIt() {
    const run = quizRun, q = run && run.info.prove; if (!q) return;
    run.info.prove = null; run.info.rest = true;
    run.steps.unshift({ t: 'q', q, k: q.k, s: 'prove', idea: q.idea || null, topic: q.topic }); paintStep();
  }
  function showIdea(st) {
    quizScreen('quiz-idea');
    $('idea-k').textContent = [st.course || (quizRun.steps.find((x) => x.q) || { q: {} }).q.course, st.topic || 'key idea'].filter(Boolean).join(' · ');
    $('idea-t').textContent = st.idea.t; $('idea-b').textContent = st.idea.b;
    $('idea-next').textContent = nextWord();
  }
  // A problem on paper: read a solved one, set one up, or solve it all.
  const PAPER = { ex: ['Read this solved one', 'Follow each step and ask why it comes next.'], setup: ['Only the setup', 'Draw it, list what you know, write the first equations. Do not solve it.'], solve: ['Now on paper', ''] };
  function showPaper(st) {
    const run = quizRun, p = st.p, ex = st.mode === 'ex', [h, sub] = PAPER[st.mode];
    quizScreen('quiz-rev');
    const q0 = (run.steps.find((x) => x.q) || { q: {} }).q;
    $('rev-top').textContent = `${st.course || q0.course || ''} · ${st.topic || q0.topic || 'lecture'}`; $('rev-h').textContent = h;
    $('rev-p').textContent = (sub ? sub + '\n\n' : '') + p.p;
    $('rev-a').textContent = st.mode === 'setup' ? 'The setup' : `Answer: ${p.a}`; $('rev-s').textContent = st.mode === 'setup' ? setupOf(p.s) : stepLines(p.s);
    $('rev-check').hidden = !(st.mode === 'solve' && st.why === 'slip');
    $('rev-ans').hidden = !ex; $('rev-why').hidden = true;
    $('rev-show').hidden = ex; $('rev-show').textContent = st.mode === 'setup' ? 'Show the setup' : 'Show answer';
    $('rev-mine').hidden = st.mode !== 'solve'; $('rev-type').value = ''; $('rev-type').readOnly = false; typeWord();
    $('rev-got').hidden = $('rev-miss').hidden = true; $('rev-later').hidden = false;
    $('rev-next').hidden = !ex; $('rev-next').textContent = nextWord();
  }
  const typeWord = () => { if (!$('rev-mine').hidden) $('rev-show').textContent = $('rev-type').value.trim() ? 'Show answer' : 'I don\'t have an answer. Show it'; };
  // The answer is typed before the solution shows, so the mark is about what he had, not about what he recognised.
  function paperShow() { $('rev-type').readOnly = true; $('rev-ans').hidden = false; $('rev-show').hidden = true; $('rev-check').hidden = true; $('rev-got').hidden = !$('rev-mine').hidden && !$('rev-type').value.trim(); $('rev-miss').hidden = false; $('rev-later').hidden = true; }
  function paperMark(ok) {
    const run = quizRun, st = run.steps[run.i], typed = $('rev-type').value.trim(); record(st, st.id, ok, st.p.p); if (st.mode === 'solve' && typed) run.res[st.id].a = typed.slice(0, 200);
    if (ok) { const r = $('rev-got').getBoundingClientRect(); sparks(r.left + r.width / 2, r.top, 16, 90); if (navigator.vibrate) navigator.vibrate(12); return stepNext(); }
    $('rev-got').hidden = $('rev-miss').hidden = true; if (st.k) askWhy($('rev-why'), st.id);
    $('rev-next').hidden = false; $('rev-next').textContent = nextWord();
  }
  function paperNext() { const st = quizRun.steps[quizRun.i]; if (st.mode === 'ex' && !quizRun.res[st.id]) record(st, st.id, true); stepNext(); }

  // The end of a review: the score ring draws, the number counts up, a clean run bursts and earns a drop.
  function quizResult() {
    const run = quizRun, vals = Object.values(run.marks), total = vals.length, right = vals.filter((m) => m).length, clean = total > 0 && right === total;
    const before = clips.length ? collection(state, clips, recordStreak(state, Date.now())).today : DROP_LIMIT;
    // A failed "Prove it" on a review block leaves the block to do.
    if (Object.keys(run.res).length) hooks.saveQuiz(run.res, run.info.failed ? null : run.check); run.saved = true;
    quizScreen('quiz-result'); const box = $('quiz-result');
    box.classList.toggle('clean', clean);
    const arc = $('quiz-arc'), len = 2 * Math.PI * 52, qr = arc.closest('.qring'); arc.style.strokeDasharray = len; arc.style.strokeDashoffset = len;
    qr.classList.remove('glow'); qr.classList.toggle('slowmo', clean && !calm); if (clean) setTimeout(() => qr.classList.add('glow'), calm ? 0 : 2300);
    const score = $('quiz-score'); score.textContent = `0/${total}`;
    requestAnimationFrame(() => requestAnimationFrame(() => { arc.style.strokeDashoffset = len * (1 - right / Math.max(1, total)); }));
    for (let n = 1; n <= right; n++) setTimeout(() => { score.textContent = `${n}/${total}`; score.classList.remove('tick'); void score.offsetWidth; score.classList.add('tick'); if (navigator.vibrate) navigator.vibrate(8); }, calm ? 0 : 250 + (n * 700) / Math.max(1, right));
    $('quiz-verdict').textContent = run.info.proved ? 'Proved it.' : clean ? 'Clean. It stuck.' : right === 0 ? 'Now you know what to fix.' : total > 2 && right === total - 1 ? 'Nearly all of it.' : 'Part of it stuck.';
    const lines = [], said = new Set();
    for (const { st, id } of run.missed) {
      const t = st.topic || (st.q && st.q.topic) || 'This topic', w = (run.res[id] || {}).w; if (said.has(t)) continue; said.add(t);
      lines.push(`<li class="fix"><b>${esc(t)}</b>: ${w ? WHY[w].next : 'comes back with a short explanation'}${run.info.failed ? '. The review block stays' : ''}</li>`);
    }
    if (run.info.covered && !run.info.proved) lines.push(`<li>No paper problem: ${esc(run.info.covered)} covers it.</li>`);
    if (clean && total >= 2) lines.push(before < DROP_LIMIT ? '<li class="won">Supply drop earned. Open it on Today.</li>' : '<li>Today\'s three drops are already earned.</li>');
    if (!run.info.failed) lines.push('<li>Counts as a finished block for your streak.</li>');
    $('quiz-lines').innerHTML = lines.join('');
    const sl = $('res-slides'); sl.hidden = !run.info.slides; if (!sl.hidden) sl.href = run.info.slides;
    $('res-paper').hidden = !run.info.extra;
    if (clean) setTimeout(() => { const w = innerWidth, h = innerHeight; sparks(w / 2, h * 0.36, 36, 190); setTimeout(() => sparks(w * 0.25, h * 0.3, 18, 120), 180); setTimeout(() => sparks(w * 0.75, h * 0.3, 18, 120), 320); if (navigator.vibrate) navigator.vibrate([18, 50, 18, 50, 60]); }, calm ? 0 : 1000);
  }
  // The paper problem that was left out (homework covers it, or no time left today), if he wants it anyway.
  function extraPaper() {
    const run = quizRun, st = run.info.extra; run.info = { slides: run.info.slides }; run.res = {}; run.marks = {}; run.missed = []; run.id = Date.now();
    run.steps = [st]; run.i = 0; run.saved = false; paintStep();
  }

  function endQuiz() {
    const run = quizRun; quizRun = null;
    document.body.classList.remove('quiz'); setTimeout(() => { if (!quizRun) $('quiz').hidden = true; }, 450);
    if (run && !run.saved && Object.keys(run.res).length) hooks.saveQuiz(run.res);
    if (run && run.then) run.then(run.saved || run.i >= run.steps.length);
  }
  // Midterm mode. The untimed part (fixing gaps, the evening before) runs as a normal review; the timed set has its own
  // screen (midterm-ui.js), loaded on first use.
  let mtRun = null;
  async function openTimed(id, from, plan = null) {
    if (mtRun) return;
    mtRun = true;
    try {
      const m = await import('./midterm-ui.js');
      document.body.classList.remove('inbox', 'peek'); $('inbox').hidden = true;
      mtRun = m.openMidterm(id, { state: () => state, save: hooks.saveMidterm, saveQuiz: hooks.saveQuiz, logTime: hooks.logTime, config: hooks.config, banner, sparks, calm, onExit: () => { mtRun = null; render(); } }, { from, plan });
    } catch (err) { console.error(err); mtRun = null; document.body.classList.remove('mt'); banner('Could not open the session. Check the connection and try again.'); }
  }
  function openMid(id) {
    const run = runOf(state), s = sessionInfo(id), x = s && midById(state, s.mid, Date.now()), from = Date.now();
    if (!x) return banner('This midterm is not on your list any more. The plan updates at the next sync.');
    const other = run && run.sid !== id && midById(state, sessionInfo(run.sid).mid, from);   // one whose midterm is over is simply replaced
    if (other && other.left >= 1) return banner('Another timed set is still open. Finish that one first, from its card on Today.');
    if (run && run.sid === id) return openTimed(id, run.from || from);
    const plan = buildSession(s.stage, x.ctx);
    if (s.stage === 'eve') {
      if (!plan.steps.length) return banner('Nothing to go over yet: this evening uses only questions you have already seen.');
      return startQuiz(plan.steps, (whole) => { if (whole) hooks.logTime({ s: from, m: Math.max(1, Math.round((Date.now() - from) / 60e3)), p: 0, c: s.code, t: `${s.code}: ${STAGES.eve.title}`, i: id, f: 1 }); }, id);
    }
    if (!plan.steps.length) return openTimed(id, from, plan);
    startQuiz(plan.steps, (whole) => { if (whole) openTimed(id, from, plan); }, id, { onto: true });
  }
  // Cold Start (cold-ui.js): one button, nothing to choose. A set that is still going opens where it was.
  async function openColdStart(id, min = COLD.full) {
    if (mtRun) return;
    const run = coldRunOf(state), hub = coldHubOf(state), going = run && run.id === id;
    if (!going && hub.id !== id) return banner(id > `cs-${todayKey()}` ? 'This one opens on Thursday, after the lecture.' : 'The problems are not on this device yet. Pull to refresh in a minute.');
    mtRun = true;
    try {
      const m = await import('./cold-ui.js');
      document.body.classList.remove('inbox', 'peek'); $('inbox').hidden = true;
      mtRun = m.openCold({ id, min, set: setFor(hub.set, min), run: going ? run : null }, { save: hooks.saveCold, logTime: hooks.logTime, banner, calm, onExit: () => { mtRun = null; render(); } });
    } catch (err) { console.error(err); mtRun = null; document.body.classList.remove('mt'); banner('Could not open Cold Start. Check the connection and try again.'); }
  }
  // Its panel: dates, topics, and the marks lost on the real one.
  function midTap(b) {
    const k = b.dataset.mt, v = state.mtView || {}, d = b.dataset;
    if (k === 'topic') { const x = midById(state, v.id, Date.now()); return hooks.saveMidterm({ topics: { [v.id]: { [d.k]: !x.m.tested.includes(d.k) } } }); }
    if (k === 'rm') { hooks.saveMidterm({ own: { [v.id]: null }, off: { [v.id]: true } }); banner('Removed. Its sessions leave the plan at the next sync.'); state.mtView = {}; return render(); }
    if (k === 'code') { for (const o of b.parentElement.children) { o.classList.toggle('on', o === b); o.setAttribute('aria-pressed', String(o === b)); } return; }
    if (k === 'add') {
      const code = ($('mt-codes').querySelector('.on') || { dataset: {} }).dataset.code, date = $('mt-date').value, start = $('mt-time').value, today = todayKey();
      const err = !code ? 'Pick the course.' : !date ? 'Pick the date.' : date < today || date > TERM.end ? 'That date is not in this term.' : '';
      $('mt-err').textContent = err; if (err) return;
      const id = ownId(code, date);
      hooks.saveMidterm({ own: { [id]: { id, code, date, start } }, off: { [id]: false } });
      state.mtView = { id, mode: 'topics' }; banner('Added. Its sessions go into your plan at the next sync.'); return render();
    }
    if (k === 'tag') { state.mtView = { ...v, open: v.open === d.k ? '' : d.k }; return render(); }
    if (k === 'why') { const tags = { ...v.tags }; if (tags[d.k] === d.w) delete tags[d.k]; else tags[d.k] = d.w; state.mtView = { ...v, tags, open: '' }; return render(); }
    if (k === 'save') {
      const tags = v.tags || {}, n = Object.keys(tags).length;
      if (n) hooks.saveQuiz(tagged(v.id, tags, Date.now()));
      hooks.saveMidterm({ tagged: { [v.id]: Date.now() } });
      banner(n ? 'Saved. Those topics come back first in your reviews.' : 'Noted.'); $('inbox-close').click();
    }
  }
  // Opens a lecture review (lc-…), the day's older topics (dr-…), or "Prove it" on a review block (rv-…).
  function openReview(id, prove = false) {
    const hub = state.data.quiz || {}, items = hub.items || [], seen = (state.controls || {}).quiz || {}, late = 'These questions are not on this device yet. Pull to refresh in a minute.';
    const plan = ((state.data.week || {}).days || []).flatMap((d) => d.items || []).find((i) => i.id === id) || {};
    if (prove) { const q = proveFor(state, id); return q ? startQuiz([{ t: 'q', q, k: id, s: 'prove', idea: q.idea || null, topic: q.topic }], null, id) : banner(late); }
    if (/^ms-/.test(id)) return openMid(id);
    if (/^cs-/.test(id)) return openColdStart(id, plan.min);
    if (/^dr-/.test(id)) {
      const steps = dailySteps(plan.steps || [], hub, todayKey()).filter((st) => !st.id || !seen[st.id]);
      return steps.length ? startQuiz(steps, null, id) : banner(late);
    }
    const all = items.filter((q) => q.lc === id && !q.use), qs = all.filter((q) => !seen[q.id]);
    if (!qs.length) return banner(late);
    const rv = (all.find((q) => q.rv) || {}).rv || {}, k = qs[0].k, own = ((state.controls || {}).kinds || {})[k], kinds = own || qs[0].kinds || ['prac'];
    const paper = own ? !plan.covered : plan.paper !== false, pr = (rv.practice || [])[0];
    const prv = items.find((q) => q.lc === id && q.use === 'prove' && !seen[q.id]);
    const extra = !paper && pr ? { t: 'paper', p: pr, k, mode: 'solve', id: pr.id } : null;
    startQuiz(lectureSteps({ qs, rv, kinds, paper }), null, id, { kind: kinds[0], prove: prv || null, covered: KINDS[kinds[0]].paper && plan.covered, slides: rv.slides, schedule: rv.source === 'schedule', extra });
  }

  // ---------- focus timer: full-screen footage, a countdown, and the minutes logged as evidence ----------
  let focusTick = 0, wake = null, focusGuard = null, idleStopped = false;
  // Idle guard for the timer: 20 quiet minutes (no tap, key or scroll) bring a "Still studying?" card; no answer in
  // 3 minutes pauses the timer back at the moment it asked, so a forgotten timer stops earning.
  function guardFocus() {
    if (focusGuard || !mine(store.get('focus'))) return;
    const ask = stillCard();
    focusGuard = idleGuard({
      allow: () => (float ? FLOAT_ASK : LIMITS.paper),
      onAsk: () => { const f = store.get('focus'); if (f && !f.paused) ask.show('Still studying?', `No taps for ${float ? 45 : 20} min on ${String(f.title || 'this block').slice(0, 40)}. The timer pauses in 3 min.`, 'Yes, still studying'); },
      onStop: (at) => {
        const f = store.get('focus'); if (!f || f.paused) return;
        keepClock({ ...f, paused: Math.max(f.start, at) }); idleStopped = true; paintFocus();
        ask.show('Timer paused', `Nothing since ${hhmm(at)}, so the time after that isn't counted.`, 'Resume timer', () => { $('focus-pause').click(); });
      },
      onBack: () => { if (!idleStopped) ask.hide(); },
    });
  }
  function unguardFocus() { if (focusGuard) { focusGuard.stop(); focusGuard = null; } idleStopped = false; stillCard().hide(); }
  // One clock on every device (public/clock.js). The device it was started on watches for time away; the others show the
  // same numbers and can pause, stop, or take it over. Every change goes through keepClock.
  const me = store.get('device') || Math.random().toString(36).slice(2, 10); store.set('device', me);
  const mine = (f) => !!f && (!f.by || f.by === me);
  function keepClock(f) { const g = { ...f, by: f.by || me, rev: Date.now() }; store.set('focus', g); hooks.focusNow(g); return g; }
  // After a time away the other device may have changed or finished the clock, so its news is heard before ours is sent.
  let unsent = false;
  function settle(f) { store.set('focus', f); unsent = true; setTimeout(sendNow, 4000); return f; }
  function sendNow() { const f = store.get('focus'); if (unsent && f) keepClock(f); unsent = false; }
  const startTick = () => { clearInterval(focusTick); focusTick = setInterval(paintFocus, 1000); };
  // Time with the app hidden (other app, phone locked, app closed) is left out straight away, unless the window that stays
  // on top is open. A longer stretch asks whether it was study, and "Yes, count it" puts it back.
  function takeOver(f) { keepClock({ ...backFrom(f, Date.now()), by: me }); guardFocus(); paintFocus(); }
  function pressPause() {
    const f = store.get('focus'); if (!f) return;
    if (f.hid && !mine(f)) return takeOver(f);
    keepClock(togglePause(f, Date.now())); paintFocus();
  }
  // Another device started, changed or finished the clock.
  function syncClock(fresh) {
    if (!fresh) return;
    const f = store.get('focus'), log = (state.controls || {}).focusLog || [], rem = (state.controls || {}).focusNow;
    const todo = reconcile(f, rem, { log, ended: store.get('focusEnded') || 0 });
    if (todo === 'none') return sendNow();
    unsent = false;
    if (todo === 'push') { keepClock(f); return; }
    if (todo === 'save') hooks.logFocus(entriesOf(f, 0, false), null, rem);
    const was = !$('focus').hidden;
    if (todo === 'drop') { if (rem && rem.start === f.start) hooks.focusNow(null); store.set('focus', null); clockGone(); if (was) closeFocus(500); return; }
    const g = unshare(rem); if (mine(g) && g.hid && !document.hidden) keepClock(backFrom(g, Date.now())); else store.set('focus', g);
    if (!mine(rem)) unguardFocus(); else guardFocus();
    startTick(); paintFocus();
  }
  function clockGone() { state.clock = null; unsent = false; clearInterval(focusTick); unguardFocus(); if (roam) roam.timer(''); if (tq) tq.work(null); if (float) { float.close(); float = null; } document.title = 'StudyHub'; if (wake) { wake.release().catch(() => {}); wake = null; } }

  // The window that stays on top (computers only). While it is open, time behind other tabs counts, so it asks the
  // question itself: after 45 minutes without a tap here or there the clock stops at that moment until he answers.
  let float = null, floatSeen = 0;
  const FLOAT_ASK = 45 * 60e3;
  async function floatClock() {
    if (float || !canFloat() || !store.get('focus')) return;
    try {
      floatSeen = Date.now();
      float = await openFloat({
        paint: () => {
          const f = store.get('focus'); if (!f) return null;
          const now = Date.now();
          if (mine(f) && document.hidden && !f.paused && now - floatSeen >= FLOAT_ASK) { keepClock({ ...f, paused: floatSeen + FLOAT_ASK, asked: 1 }); }
          const g = store.get('focus'), ask = !!(g.paused && g.asked);
          return { time: hms(todayMs(g, now)), line: ask ? `Still studying? Stopped at ${hhmm(g.paused)}.` : `${g.title || 'Studying'} · ${span1(elapsed(g, now))}${g.paused ? ' · paused' : ''}`, button: ask ? 'Yes, count it' : g.paused ? 'Resume' : 'Pause', ask, paused: !!g.paused };
        },
        press: () => {
          const f = store.get('focus'); floatSeen = Date.now(); if (focusGuard) focusGuard.touch(); if (!f) return;
          // Yes: the minutes since it stopped count too, up to an hour and a half; a longer gap was not study.
          if (f.paused && f.asked && Date.now() - f.paused < 90 * 60e3) { const { paused, asked, ...g } = f; keepClock(g); return paintFocus(); }
          pressPause();
        },
        closed: () => { float = null; const f = store.get('focus'); if (f && document.hidden && !f.paused && mine(f)) keepClock({ ...f, hid: Date.now() }); store.set('floatOn', false); paintFocus(); },
      });
      store.set('floatOn', true); paintFocus();
    } catch (err) { float = null; console.log('float', err && err.name); }
  }
  const span1 = (ms) => { const m = Math.floor(ms / 60e3); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  let sum = null, sumKey = [];   // the saved minutes only change when something is saved or the day turns
  function sums(now) { const k = [state.controls, state.data.sessions, Math.floor(now / 60e3)]; if (!sum || k.some((x, n) => x !== sumKey[n])) { sum = studyTotals(state, now); sumKey = k; } return sum; }
  const todayMs = (f, now) => sums(now).today * 60e3 + liveToday(f, now);
  // The ticking numbers: Today's clock row, the timer screen, and the tab's title.
  function paintLive() {
    const f = store.get('focus'); if (!f) return;
    const now = Date.now(), set = (k, v) => { const el = document.querySelector(`#view [data-live="${k}"]`); if (el && el.textContent !== v) el.textContent = v; };
    const away = f.hid && !mine(f), t = hms(todayMs(f, now));
    set('today', t);
    set('line', away ? 'Your other device is away, so the clock waits' : `${f.title || 'Studying'}, ${span1(elapsed(f, now))}${f.paused ? ', paused' : ''}`);
    set('button', away ? 'Count here' : f.paused ? 'Resume' : 'Pause');
    const tot = sums(now);
    $('focus-total').textContent = `${t} today, ${span1(tot.week * 60e3 + elapsed(f, now))} this week`;
    document.title = `${f.paused ? 'Paused' : t} · StudyHub`;
  }

  function paintFocus() {
    const f = store.get('focus'); if (!f) return;
    const first = !state.clock; state.clock = f; if (first) render(); else paintLive();
    if (focusGuard && !f.paused) focusGuard.check();
    if (idleStopped && !f.paused) { idleStopped = false; stillCard().hide(); }
    // One block earns at most 3 hours: past that it is saved and the timer stops.
    if (elapsed(f) >= LIMITS.cap && !f.asking) { endFocus(false, LIMITS.cap / 60e3); banner('Saved 3 h and stopped the timer. Start a new block if you are still going.'); return; }
    const sec = Math.floor(elapsed(f) / 1000);
    const ring = $('focus-ring');
    if (ring) {
      const g = ring.querySelector('g');
      if (!g.childElementCount) g.innerHTML = Array.from({ length: 12 }, (_, i) => `<path class="t" transform="rotate(${i * 30} 50 50)" d="M44 8 h12 l3 16 h-18 z"/>`).join('') + '<circle cx="50" cy="50" r="31" fill="none" stroke="rgba(255,244,225,.18)" stroke-width="6"/>';
      const lit = Math.min(12, Math.floor(sec / 300)), teeth = g.querySelectorAll('.t');
      teeth.forEach((t, i) => t.classList.toggle('on', i < lit));
      if (lit === 12 && !ring.classList.contains('full')) { ring.classList.add('full'); const r = ring.getBoundingClientRect(); sparks(r.left + r.width / 2, r.top + r.height / 2, 24, 110); }
      if (lit < 12) ring.classList.remove('full');
    }
    $('focus-title').textContent = f.title;
    $('focus').classList.toggle('paused', !!f.paused);
    $('focus-pause').textContent = f.hid && !mine(f) ? 'Count here' : f.paused ? 'Resume' : 'Pause';
    $('focus-float').hidden = !canFloat() || !!float || !mine(f);
    paintCourses(f);
    $('focus-away').hidden = !f.away || !mine(f);
    if (f.away) { $('focus-away-q').textContent = `You were away for ${Math.round(f.away / 60000)} min, so that time isn't counted. Was it study?`; $('focus-away-cut').textContent = 'No, leave it out'; }
    const h = Math.floor(sec / 3600), mm = String(Math.floor((sec % 3600) / 60)).padStart(2, '0'), ss = String(sec % 60).padStart(2, '0');
    $('focus-time').textContent = h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
    const free = !f.planned, over = free ? 0 : Math.floor(sec / 60) - f.planned;
    // Forgotten timer: well past the planned time, ask once, then again every 30 minutes.
    const due = f.check || f.start + Math.max(f.planned + 15, f.planned * 1.5) * 60e3;
    const asking = !free && mine(f) && !f.paused && !f.away && Date.now() >= due;   // open-ended study only gets the quiet-spell question
    if (asking && $('focus-check').hidden) {
      $('focus-no').textContent = `No, I finished at about ${f.planned} min`;
      if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
      if (document.hidden && navigator.serviceWorker && window.Notification && Notification.permission === 'granted') navigator.serviceWorker.ready.then((r) => r.showNotification('Still working on that task?', { body: `${f.title} has been running for ${Math.floor(sec / 60)} min.`, tag: 'timer', icon: '/icons/app-192.png' })).catch(() => {});
    }
    $('focus-check').hidden = !asking;
    $('focus').classList.toggle('asking', asking);
    if (tq) tq.work({ start: Date.now() - elapsed(f), planned: f.planned || 90 });   // paused time doesn't fill his cells
    if (roam) {   // minimised: he carries the timer on the page, and asks the "still working?" question himself
      const mini = $('focus').hidden;
      roam.timer(mini ? (f.paused ? 'Paused' : $('focus-time').textContent) : '', sec / 60 / (f.planned || 90));
      if (mini && asking && tq && f.nudged !== due) {
        f.nudged = due; store.set('focus', f);
        tq.emote('worried');
        tq.say(`Still working on ${String(f.title || 'this').slice(0, 40)}? ${Math.floor(sec / 60)} min so far.`, `<button class="act start" data-tqfocus="yes">Yes, still working</button><button class="act" data-tqfocus="no">Finished at ${f.planned} min</button>`, 'alert', true);   // a question: open at once
      }
    }
    $('focus-sub').textContent = free ? '' : over > 0 ? `Planned ${f.planned} min. ${over} min over so far.` : `Planned ${f.planned} min`;
  }
  function startFocus(f, again = false) {
    if (tqScene) tqScene.end();
    f = again ? settle(backFrom(f, Date.now())) : keepClock(f);
    guardFocus();
    $('focus-title').textContent = f.title;
    $('focus').hidden = false; document.body.classList.add('focus'); scrollTo(0, 0);
    paintFocus(); startTick();
    mountTorque();
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { wake = w; }).catch(() => {});
  }
  // Minimise: the block keeps running; the app comes back and Torque carries a small timer. A tap on him reopens it.
  function minimiseFocus() {
    if (!store.get('focus')) return;
    document.body.classList.remove('focus');
    setTimeout(() => { if (!document.body.classList.contains('focus')) $('focus').hidden = true; mountTorque(); paintFocus(); }, 450);
  }
  function openFocusScreen() {
    const f = store.get('focus'); if (!f) return;
    $('focus-title').textContent = f.title; $('focus').hidden = false; document.body.classList.add('focus'); scrollTo(0, 0);
    if (roam) roam.timer('');
    paintFocus(); mountTorque();
  }
  // What a session is saved as: rounded up to the minute, so even a short one counts; two entries when it ran past midnight.
  function entriesOf(f, minutes, finished) {
    const m = minutes || Math.min(LIMITS.cap / 60e3, Math.max(1, Math.ceil(elapsed(f) / 60000)));
    return splitAtMidnight({ s: f.start, m, p: f.planned || 0, c: f.course || '', t: String(f.title || 'Study').slice(0, 60), i: String(f.id || '').split('~')[0], f: finished ? 1 : 0 }, Date.now());
  }
  function closeFocus(ms) { document.body.classList.remove('focus'); setTimeout(() => { $('focus').hidden = true; mountTorque(); }, ms); }
  function endFocus(finished, minutes) {
    const f = store.get('focus'); if (!f) return closeFocus(500);
    // Open-ended study: 15 minutes or more is a finished session. Without a course it asks once, on the timer screen.
    if (!f.planned) {
      if (!f.course && !f.asking && elapsed(f) >= 60e3) { const now = Date.now(); keepClock({ ...f, asking: 1, paused: f.paused || now }); if ($('focus').hidden) openFocusScreen(); return paintFocus(); }
      finished = elapsed(f) >= 15 * 60e3;
    }
    const list = entriesOf(f, minutes, finished);
    store.set('focus', null); store.set('focusEnded', f.start); clockGone();
    if (tq && finished) setTimeout(tqCelebrate, $('focus').hidden ? 0 : 1500);
    closeFocus(finished ? 1400 : 500);
    if (isSaved((state.controls || {}).focusLog, f.start)) return render();   // the other device saved it a moment ago
    hooks.logFocus(list, finished && f.id ? f.id : null);
    if (finished && navigator.vibrate) navigator.vibrate(14);
    if (finished) storyEarned();
    render();
  }
  // Which course open-ended study goes to: this term's courses, any time while it runs, and asked for when it stops.
  function paintCourses(f) {
    const box = $('focus-courses'), on = !f.planned; box.hidden = !on;
    $('focus-done').hidden = on; $('focus-stop').className = on ? 'primary' : 'glass'; $('focus-stop').textContent = on ? f.asking ? 'Save without a course' : 'Stop and save' : 'Stop for now';
    if (!on) return;
    $('focus-courses-q').textContent = f.asking ? 'Which course was it?' : 'What are you studying?';
    const html = CURRENT.map(({ code: c, color: col }) => `<button class="chip${f.course === c ? ' on' : ''}" style="--c:${col}" aria-pressed="${f.course === c}" data-clock="course" data-code="${c}">${c}</button>`).join('');
    const chips = box.querySelector('.chips'); if (chips.dataset.html !== html) { chips.dataset.html = html; chips.innerHTML = html; }
  }
  function studyNow() { startFocus({ id: '', title: 'Studying', course: '', planned: 0, start: Date.now() }); if (store.get('floatOn')) floatClock(); }
  function clockTap(b) {
    const a = b.dataset.clock, f = store.get('focus');
    if (a === 'start') return f ? openFocusScreen() : studyNow();
    if (a === 'open') return openFocusScreen();
    if (a === 'pause') return pressPause();
    if (a !== 'course' || !f) return;
    const g = keepClock({ ...f, course: b.dataset.code, title: b.dataset.code });
    return g.asking ? endFocus(false) : paintFocus();
  }

  // ---------- The semester story: a finished session can earn the next scene. It waits until he opens it. ----------
  const storyRec = () => (state.controls || {}).story || {};
  let storyOn = false, storyWarm = null, storyT = 0;
  function storyKeep(patch) { // shown at once, saved in the background
    const old = storyRec(); state.controls = { ...(state.controls || {}), story: { ...old, ...patch, at: { ...(old.at || {}), ...(patch.at || {}) } } }; hooks.saveStory(patch);
  }
  function storyEarned() {
    if (!hooks.saveStory || !state.gotControls || state.denied) return;
    const now = Date.now(), i = nextScene(storyRec(), now); if (i === null) return;
    if (waiting(storyRec(), now) === null) storyKeep({ ready: now });
    storyAhead(); clearTimeout(storyT); storyT = setTimeout(storyInvite, 2600);
  }
  function storyAhead() { const i = nextScene(storyRec(), Date.now()); if (i !== null && i !== storyWarm && !saver) { storyWarm = i; preload(i); } }
  function storyInvite() {
    if (storyOn || waiting(storyRec(), Date.now()) === null || document.querySelector('.story-in')) return;
    if (['intro', 'quiz', 'focus', 'film', 'ascent', 'fm', 'mt', 'drop'].some((c) => document.body.classList.contains(c))) { storyT = setTimeout(storyInvite, 4000); return; }
    const box = document.createElement('div'); box.className = 'story-in'; box.setAttribute('role', 'status');
    box.innerHTML = '<p>There\u2019s something for you.</p><button class="primary" data-story="open">Open</button><button class="glass" data-story="later">Later</button>';
    $('app').append(box); requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('on')));
  }
  function storyAway() { const b = document.querySelector('.story-in'); if (b) { b.classList.remove('on'); setTimeout(() => b.remove(), 400); } }
  async function storyOpen(notes) {
    storyAway(); if (storyOn) return;
    const i = notes ? 'notes' : waiting(storyRec(), Date.now()); if (i === null) return;
    storyOn = true; document.body.classList.add('story'); film.pause();
    try { if (await playScene(i, storyRec(), storyKeep, calm) && !notes) storyKeep({ at: { [i]: Date.now() } }); }
    catch (err) { console.error(err); banner('Could not open it. Check the connection and try again.'); }
    storyOn = false; document.body.classList.remove('story');
    if (film.getAttribute('src') && !document.hidden) film.play().catch(() => {});
    render();
  }
  // Leaving the app while the timer runs (phone, other apps, screen off): on return, ask whether that time was study.
  document.addEventListener('visibilitychange', () => {
    const f = store.get('focus'); if (!f || f.paused) return;
    if (!mine(f)) return;
    if (document.hidden) { floatSeen = Date.now(); if (!float) keepClock({ ...f, hid: Date.now() }); return; }
    if (f.hid) { settle(backFrom(f, Date.now())); paintFocus(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && store.get('focus') && navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { wake = w; }).catch(() => {}); });

  // ---------- Ascent: the memory game. Loaded on the first tap; the day's footage dissolves into the launch pad ----------
  // body.ascent keeps roll call, the week film, stage shows and drops away while the picker or the game is open.
  const ASC_FADE = calm ? 300 : 800;
  let asc = null, ascLib = null, ascPickEl = null;
  function ascOn() { return document.body.classList.contains('ascent-on'); }
  const ascLoad = () => (ascLib ||= Promise.all([import('./ascent/game.js'), import('./ascent/rocket.js')])
    .then(([g, r]) => ({ playAscent: g.playAscent, rocket: r.rocket }))
    .catch((err) => { ascLib = null; throw err; }));
  function ascentPick() {
    if (asc) return;
    // Saved boxes and bests come with the controls snapshot: starting before it lands could lower a best or reset boxes.
    if (!state.gotControls) return banner('Still loading. Try again in a moment.');
    asc = { mode: '', game: null, root: null };
    ascLoad().catch(() => {});
    if (!ascPickEl) {
      ascPickEl = document.createElement('div'); ascPickEl.id = 'asc-pick'; ascPickEl.hidden = true;
      ascPickEl.innerHTML = '<div class="ap-in" role="dialog" aria-labelledby="ap-h"><p class="ap-k">Ascent</p><h2 id="ap-h">Pick a deck</h2><div class="ap-modes"></div><button type="button" class="ap-back"><span class="ap-l">Not now</span>Back</button></div>';
      document.body.appendChild(ascPickEl);
      ascPickEl.addEventListener('click', (e) => {
        const m = e.target.closest('[data-mode]');
        if (m) return ascentStart(m.dataset.mode);
        if (e.target.closest('.ap-back') || !e.target.closest('.ap-in')) return ascentClose();
      });
      ascPickEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') ascentClose(); });
    }
    const rec = (state.controls || {}).recall || {}, last = ASC_MODES[rec.last] ? rec.last : 'math100';
    const deck = ((state.data.deck || {}).cards) || [];
    ascPickEl.querySelector('.ap-modes').innerHTML = Object.entries(ASC_MODES).map(([id, m]) => {
      const cards = modeCards(id, deck), n = cards.length, best = (rec.best || {})[id], st = deckStats(cards, rec.boxes, Date.now());
      if (!n && id === 'phys') return ''; // appears with its first card
      const line = n ? `${n} cards${st.due ? ` · <span class="ap-due">${st.due} due</span>` : ''}${st.solid ? ` · ${st.solid} mastered` : ''}` : 'No cards yet';
      return `<button type="button" class="ap-mode${id === last ? ' on' : ''}" data-mode="${id}"><span><span class="ap-l">${line}</span><b>${m.label}</b></span>${best > 0 ? `<span class="ap-r"><span class="ap-l">Best</span><em>${esc(fmtKm(best))}</em></span>` : ''}</button>`;
    }).join('');
    document.body.classList.remove('inbox', 'peek');
    document.body.classList.add('ascent'); scrollTo(0, 0);
    ascPickEl.hidden = false; void ascPickEl.offsetWidth; ascPickEl.classList.add('on');
    const pre = ascPickEl.querySelector('.ap-mode.on'); if (pre) pre.focus({ preventScroll: true });
  }
  async function ascentStart(mode) {
    if (!asc || asc.mode || !ASC_MODES[mode]) return;
    asc.mode = mode;
    let lib;
    try { lib = await ascLoad(); } catch { ascentClose(); return banner('Could not load Ascent. Check the connection and try again.'); }
    if (!asc || asc.mode !== mode) return;
    const m = ASC_MODES[mode], rec = (state.controls || {}).recall || {};
    const cards = modeCards(mode, (state.data.deck || {}).cards);
    // The app's own banner sits under the game, so a failed save is said in the game.
    const save = (...a) => Promise.resolve(hooks.saveRecall(mode, ...a)).then((ok) => { if (ok === false && asc && asc.root === root && asc.game) asc.game.notice('Could not save. Check the connection.'); });
    const root = document.createElement('div'); root.id = 'ascent';
    document.body.appendChild(root);
    ascPickEl.classList.remove('on'); setTimeout(() => { if (!ascPickEl.classList.contains('on')) ascPickEl.hidden = true; }, 350);
    asc.root = root;
    asc.game = lib.playAscent({
      root, pack: { ...lib.rocket, title: m.label }, cards, boxes: rec.boxes || {}, best: (rec.best || {})[mode] || 0, reduced: calm,
      onSave: save,
      onExit: (boxes) => { hooks.saveRecall(mode, null, boxes); ascentClose(); },
    });
    void root.offsetWidth; document.body.classList.add('ascent-on');
    // the footage scales up and goes to black under the pad, then stops decoding while he plays
    setTimeout(() => { if (asc && asc.root === root) film.pause(); }, ASC_FADE);
  }
  function ascentClose() {
    const run = asc; if (!run) return;
    asc = null;
    if (ascPickEl) { ascPickEl.classList.remove('on'); setTimeout(() => { if (!ascPickEl.classList.contains('on')) ascPickEl.hidden = true; }, 350); }
    document.body.classList.remove('ascent', 'ascent-on');
    if (film.getAttribute('src') && !document.hidden) film.play().catch(() => {});
    if (run.root) run.root.style.pointerEvents = 'none';
    if (run.root) setTimeout(() => { if (run.game) run.game.stop(); run.root.remove(); }, ASC_FADE);
    render();
  }

  // ---------- Finals Mode: the whole app switches into the operations console. Loaded on first use. ----------
  let fmRun = null, fmBusy = false;
  async function finalsMode() {
    if (fmRun || fmBusy) return;
    if (!state.gotControls) return banner('Still loading. Try again in a moment.');
    fmBusy = true;
    try {
      const m = await import('./finals/finals.js');
      document.body.classList.remove('inbox', 'peek');
      $('inbox').hidden = true;
      document.body.classList.add('fm'); film.pause();
      store.set('fmOpen', true);
      fmRun = m.openFinals({
        getState: () => state, save: hooks.saveFinals, logTime: hooks.logTime, config: hooks.config, reduced: calm,
        onExit: () => { fmRun = null; store.set('fmOpen', false); document.body.classList.remove('fm'); if (film.getAttribute('src') && !document.hidden) film.play().catch(() => {}); render(); },
      });
    } catch (err) { console.error(err); document.body.classList.remove('fm'); store.set('fmOpen', false); banner('Could not open Finals Mode. Check the connection and try again.'); }
    fmBusy = false;
  }

  // ---------- tabs and controls ----------
  function go(tab) {
    if (!TABS[tab]) tab = 'home';
    if (tab === state.tab && !document.body.classList.contains('paging')) { scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (pages.glide(tab)) return;
    if (tab === state.tab) return;
    document.documentElement.dataset.nav = tab === 'home' ? 'to-home' : state.tab === 'home' ? 'from-home' : 'between';
    if (roam) roam.leaving();
    const swap = () => { state.tab = tab; scrollTo(0, 0); render(); };
    if (document.startViewTransition && !calm) { const root = document.documentElement; root.classList.add('vt'); const vt = document.startViewTransition(swap); vt.finished.finally(() => root.classList.remove('vt')); if (roam) roam.transition = vt.finished; } else { if (roam) roam.transition = null; swap(); }
  }
  document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
  // Swiping: the pages move with the finger (pager.js), and a tap on the bar makes the same move. show() is its last frame, so nothing animates in again.
  const pages = pager({
    tabs: Object.keys(TABS), calm, current: () => state.tab,
    page: (tab) => pageOf(tab),
    drawn: (el) => { if (tq && tq.built) tq.still(el.querySelector('[data-torque="room"]')); },   // his workshop, so it isn't an empty hole while it slides in
    show: (tab) => { if (roam) { roam.leaving(); roam.transition = null; } state.tab = tab; slid = true; scrollTo(0, 0); render(); slid = false; },
    step: (tab, dir) => { go(tab); document.documentElement.dataset.nav = dir > 0 ? 'swipe-next' : 'swipe-prev'; },
  });
  $('app').addEventListener('click', (e) => {
    const t = e.target;
    const openPanel = (mode) => { panel = mode; lastNotes = ''; $('inbox').hidden = false; $('inbox').scrollTop = 0; document.body.classList.add('inbox'); render(); };
    if (t.closest('#bell')) { store.set('inboxSeen', Date.now()); return openPanel('notes'); }
    const tv = t.closest('[data-tqv]');
    if (tv) { if (tqOpen && tqOpen.id === tv.dataset.id) { tqRate(tqOpen, tv.dataset.tqv); if (tq) tq.emote(tv.dataset.tqv === 'good' ? 'hop' : 'shrug'); } return; }
    const nb = t.closest('[data-tqn]');
    if (nb) return nb.dataset.tqn === 'add' ? tqAddBlock(nb.dataset.course) : tqUndoBlock(nb.dataset.course);
    const mt = t.closest('[data-mt]');
    if (mt && ['open', 'after'].includes(mt.dataset.mt)) { state.mtView = { id: mt.dataset.id, mode: mt.dataset.mt === 'after' ? 'after' : 'topics', tags: {}, open: '' }; return openPanel('midterm'); }
    if (mt) return midTap(mt);
    if (t.closest('[data-open="fmode"]')) return finalsMode();
    if (t.closest('[data-open="finals"]')) return openPanel('finals');
    if (t.closest('[data-open="stats"]')) return openPanel('stats');
    if (t.closest('[data-open="film"]')) return playFilm();
    if (t.closest('#inbox-close')) { document.body.classList.remove('inbox'); setTimeout(() => { if (!document.body.classList.contains('inbox')) $('inbox').hidden = true; }, 400); return; }
    if (t.closest('#clip') || t.closest('#credit')) return peek(true);
    const rw = t.closest('[data-row]');
    if (rw) { state.openRow = state.openRow === rw.dataset.row ? null : rw.dataset.row; return render(); }
    if (t.closest('#peek-close')) return peek(false);
    if (t.closest('#peek-next')) return pickClip(true);
    if (t.closest('#signout') || t.closest('[data-switch]')) return hooks.signOut();
    const dm = t.closest('button[data-act="daymode"], button[data-act="cold"]');
    if (dm) return dm.getAttribute('aria-pressed') === 'true' ? undefined : hooks.act(dm);
    const hol = t.closest('button[data-holiday]');
    if (hol) { setHolidayPref(hol.dataset.holiday); lastNotes = ''; return render(); }
    const idea = t.closest('[data-idea]');
    if (idea) {
      const day = Math.floor(((state.now || Date.now()) - 6 * 3600e3) / 86400e3);
      const d = state.ideaDay && state.ideaDay.day === day ? state.ideaDay : { day, skip: 0, gone: false };
      if (idea.dataset.idea === 'next') { d.skip += 1; d.gone = false; } else { d.gone = true; hooks.act(idea); }
      state.ideaDay = d; store.set('ideaDay', d); return render();
    }
    const replay = t.closest('[data-stage]');
    if (replay) return stageShow(Number(replay.dataset.stage));
    const st = t.closest('[data-story]'); if (st) { if (st.dataset.story !== 'later') return storyOpen(st.dataset.story === 'notes'); storyAway(); return render(); }
    if (t.closest('[data-drop]')) return openDrop();
    if (t.closest('[data-coll]')) { state.collAll = true; return render(); }
    if (t.closest('[data-todos]')) { state.todoAll = true; return render(); }
    const pd = t.closest('[data-pday]');
    if (pd) { state.planDay = pd.dataset.pday; state.gridPick = null; if (state.tab !== 'week') return go('week'); const was = document.querySelector('#view .ds.on'), from = was && was.getBoundingClientRect(); render(); return slideDay(from); }
    const gc = t.closest('[data-grid]');
    if (gc) { const [day, n] = gc.dataset.grid.split(':'); const same = state.gridPick && state.gridPick.day === day && state.gridPick.n === Number(n); state.gridPick = same ? null : { day, n: Number(n) }; render(); if (!same) setTimeout(() => { const el = document.querySelector('.gsel'); if (el) el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'nearest' }); }, 60); return; }
    const op = t.closest('[data-opens]');
    if (op) {
      // Ask for the opening date with the phone's own date picker.
      const inp = document.createElement('input'); inp.type = 'date'; inp.style.cssText = 'position:fixed;opacity:0;left:50%;top:50%;';
      inp.min = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
      document.body.appendChild(inp);
      inp.addEventListener('change', () => { hooks.act({ dataset: { act: 'opens', id: op.dataset.opens, date: inp.value }, set disabled(v) {} }); inp.remove(); });
      inp.addEventListener('blur', () => setTimeout(() => inp.remove(), 500));
      try { inp.showPicker(); } catch { inp.focus(); inp.click(); }
      return;
    }
    const play = t.closest('[data-play]');
    if (play) { const c = clips.find((x) => x.id === play.dataset.play) || {}; return cinema({ clip: c.id, kicker: c.where, title: c.title, sub: c.fact }); }
    const link = t.closest('[data-go]');
    if (link) return go(link.dataset.go);
    if (t.id === 'alerts') return hooks.enableAlerts(t);
    const chip = t.closest('[data-have]');
    if (chip) { state.have = state.have === Number(chip.dataset.have) ? 0 : Number(chip.dataset.have); return render(); }
    if (t.closest('#focus-yes')) { const f = store.get('focus'); if (f) { keepClock({ ...f, check: Date.now() + 30 * 60e3 }); paintFocus(); } return; }
    if (t.closest('#focus-no')) { const f = store.get('focus'); return endFocus(true, f ? Math.max(1, f.planned) : 0); }
    if (t.closest('#focus-pause')) return pressPause();
    if (t.closest('#focus-float')) return floatClock();
    const ck = t.closest('[data-clock]'); if (ck) return clockTap(ck);
    if (t.closest('#focus-away-keep')) { const f = store.get('focus'); if (f) { const { away, ...g } = f; keepClock({ ...g, off: Math.max(0, (g.off || 0) - (away || 0)) }); paintFocus(); } return; }
    if (t.closest('#focus-away-cut')) { const f = store.get('focus'); if (f) { const { away, ...g } = f; keepClock(g); paintFocus(); } return; }
    if (t.closest('#focus-done')) return endFocus(true);
    if (t.closest('#focus-min')) return minimiseFocus();
    const tqf = t.closest('[data-tqfocus]');
    if (tqf) return $(tqf.dataset.tqfocus === 'yes' ? 'focus-yes' : 'focus-no').click();
    if (t.closest('#focus-stop')) return endFocus(false);
    const opt = t.closest('[data-opt]');
    if (opt) return answerQuiz(Number(opt.dataset.opt));
    if (t.closest('#quiz-next') || t.closest('#idea-next')) return stepNext();
    const why = t.closest('[data-why]'); if (why) return pickWhy(why);
    if (t.closest('#quiz-prove')) return proveIt();
    if (t.closest('#quiz-kind')) { const box = $('quiz-kinds'); box.hidden = !box.hidden; box.innerHTML = Object.entries(KINDS).map(([k, x]) => `<button data-kind="${k}" aria-pressed="${quizRun.info.kind === k}">${x.n}</button>`).join(''); return; }
    const kb = t.closest('[data-kind]');
    if (kb) { const k = $('quiz-kind').dataset.k, id = quizRun.check; hooks.saveKind(k, kb.dataset.kind); state.controls = { ...state.controls, kinds: { ...((state.controls || {}).kinds || {}), [k]: [kb.dataset.kind] } }; return openReview(id); }
    const av = t.closest('#att-list button[data-v]');
    if (av) return answerAttend(av.closest('li'), av.dataset.v);
    if (t.closest('#att-later')) { attendLater = Date.now(); return closeAttend(); }
    if (t.closest('#quiz-close')) return endQuiz();
    if (t.closest('#res-paper')) return extraPaper();
    if (t.closest('#rev-show')) return paperShow();
    if (t.closest('#rev-next')) return paperNext();
    if (t.closest('#rev-got')) return paperMark(true);
    if (t.closest('#rev-miss')) return paperMark(false);
    if (t.closest('#quiz-skip') || t.closest('#rev-later')) return endQuiz();
    if (t.closest('[data-act="ascent"]')) return ascentPick();
    const b = t.closest('button.act, button.o');
    if (!b) return;
    if (b.dataset.act === 'check') {
      document.body.classList.remove('inbox');
      return openReview(b.dataset.id);
    }
    if (b.dataset.act === 'prove') return openReview(b.dataset.id, true);
    if (b.dataset.act === 'focus') document.body.classList.remove('inbox');
    if (b.dataset.act === 'focus') {
      const d = { id: b.dataset.id, title: b.dataset.title, course: b.dataset.course, planned: Number(b.dataset.min) || 25 };
      const go = () => {
        const old = store.get('focus');   // one already running is saved first, so its minutes are never lost
        if (old && old.start) { store.set('focusEnded', old.start); store.set('focus', null); clockGone(); hooks.logFocus(entriesOf(old, 0, false), null); }
        startFocus({ ...d, start: Date.now() }); if (store.get('floatOn')) floatClock();
      };
      const qs = quizFor(d.id);
      return qs.length ? startQuiz(asSteps(qs), go) : go();
    }
    if (b.dataset.act !== 'done' || calm) return hooks.act(b);
    // Finishing something: a tick and a short buzz, then it is saved and the row settles as done.
    const row = b.closest('.tl, .now1, li');
    if (!row || row.classList.contains('going')) return;
    row.classList.add('going');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (navigator.vibrate) navigator.vibrate(14);
    if (row.classList.contains('next')) setTimeout(() => { row.style.height = row.offsetHeight + 'px'; void row.offsetHeight; row.classList.add('gone'); }, 520);
    setTimeout(() => hooks.act(b), row.classList.contains('next') ? 900 : 650);
  });

  // What-if sliders on Grades: move a course's average on the remaining work, see the letter and the term GPA change.
  $('app').addEventListener('input', (e) => {
    if (e.target.id === 'rev-type') return typeWord();
    const sl = e.target.closest('input[data-what]'); if (!sl) return;
    const courses = (state.data.grades || {}).courses || [];
    const picks = {};
    document.querySelectorAll('input[data-what]').forEach((i) => { picks[i.dataset.what] = Number(i.value); });
    const c = courses.find((x) => x.code === sl.dataset.what); if (!c) return;
    const r = project(c, Number(sl.value));
    const row = sl.closest('.what');
    row.querySelector('.wv').textContent = `${sl.value}%`;
    row.querySelector('.wr').textContent = `${r.final.toFixed(1)}% · ${r.grade}`;
    const g = gpaOf(courses, picks);
    const out = $('what-gpa'); if (out && g != null) { out.textContent = g.toFixed(2); out.className = g >= Number((state.data.grades || {}).target || 3.6) ? 'good' : 'bad'; }
  });

  function countUp(root) {
    if (calm) return;
    root.querySelectorAll('[data-count]').forEach((el) => {
      const end = Number(el.dataset.count); const dec = (el.dataset.count.split('.')[1] || '').length; const t0 = performance.now();
      const step = (t) => { const k = Math.min(1, (t - t0) / 900); el.textContent = (end * (1 - Math.pow(1 - k, 3))).toFixed(dec); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }

  var slid;   // true while a swipe hands over to the real page
  function pageOf(tab) {
    if (state.denied) return { hero: '<h1 class="lede">Wrong account.</h1>', view: `<p class="empty">Signed in as ${String(state.email || 'another account').replace(/[<>&]/g, '')}.<br>StudyHub only opens for the owner account.</p><button class="primary wide" data-switch>Switch account</button>` };
    return { hero: heroOf(tab, state), view: `<h2 class="tabname">${TABS[tab]}</h2>` + renderTab(tab, state) };
  }
  // Plan's days: the marker glides from the old day to the new one and the day arrives from the side it lies on.
  function slideDay(from) {
    const on = document.querySelector('#view .ds.on'); if (!on || !from || calm) return;
    const dx = from.left - on.getBoundingClientRect().left; if (Math.abs(dx) < 2) return;
    const opts = { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' };
    on.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], { ...opts, pseudoElement: '::before' });
    const strip = on.parentElement, side = dx < 0 ? 28 : -28;
    for (let n = strip.nextElementSibling; n; n = n.nextElementSibling) n.animate([{ translate: `${side}px 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], opts);
  }

  function render() {
    if (fmRun) fmRun.update();
    else if (state.gotControls && state.data.week && store.get('fmOpen')) finalsMode();
    state.now = (state.debug && state.debug.now) || Date.now();
    if (state.data.week) state.data.week = withAdded(state.data.week, state.controls);
    const fresh = shownTab !== state.tab;
    document.body.dataset.tab = state.tab;
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === state.tab));
    paintSky();
    // Only touch the DOM when the markup actually changed. render() runs on every Firestore snapshot (a dozen at
    // start-up, then each time anything syncs), and rebuilding identical markup replayed the entrance animation on the
    // headline (the jitter on Today) and threw away Torque's room on Progress.
    const { hero: heroHtml, view: viewHtml } = pageOf(state.tab);
    if (heroHtml !== lastHero || !$('hero-body').firstChild) { lastHero = heroHtml; $('hero-body').innerHTML = heroHtml; }
    if (viewHtml !== lastView || !$('view').firstChild) {
      // Sections he opened stay open when the page redraws.
      const opened = fresh ? [] : [...$('view').querySelectorAll('details[data-k][open]')].map((x) => x.dataset.k), shut = fresh ? [] : [...$('view').querySelectorAll('details[data-k]:not([open])')].map((x) => x.dataset.k);
      lastView = viewHtml; $('view').innerHTML = viewHtml;
      $('view').querySelectorAll('details[data-k]').forEach((x) => { if (opened.includes(x.dataset.k)) x.open = true; else if (shut.includes(x.dataset.k)) x.open = false; });
    }
    document.body.classList.toggle('quiet', !state.denied && isQuiet(state));
    paintLive();
    checkUnlocks();
    checkWins();
    animateReadiness();
    mountTorque();
    checkWeek();
    if (!storyOn) checkAttend();
    if (!storyWarm && state.gotControls && hooks.saveStory) { storyWarm = -1; setTimeout(storyAhead, 9000); }
    if (document.querySelector('[data-drop]') && !calm && !saver) preloadChest();
    if (!pendingFilm && state.gotControls) weekClose(Date.now());
    if (pendingFilm && state.data.week && state.gotControls && !inMode()) {
      pendingFilm = false;
      const pr = premiere(focusStats(state, Date.now()));
      if (filmKey) store.set('filmShown', filmKey);
      if (pr.ok) setTimeout(playFilm, 300); else setTimeout(() => banner(`No week film this time: ${pr.n} of 7 days counted. Five earn it.`), 900);
    }
    $('synced').textContent = 'Synced ' + lastSync(state.tab, state);
    const nh = panel === 'midterm' ? midPanel(state, Date.now()) : panel === 'finals' ? finalsHtml(state) : panel === 'stats' ? statsHtml(state) : noticesHtml(state) + settingsHtml(state);
    if (nh !== lastNotes) { lastNotes = nh; $('inbox-list').innerHTML = nh; $('inbox-title').textContent = panel === 'midterm' ? 'Midterms' : panel === 'finals' ? 'Finals' : panel === 'stats' ? 'Stats' : 'Notifications'; }
    const newest = (notices(state)[0] || {}).at || 0;
    $('bell').querySelector('i').hidden = !(newest > Number(store.get('inboxSeen') || 0));
    const status = state.data.status;
    const text = bannerNote
      || (status && (status.errors || []).length ? 'Last sync had a problem: ' + status.errors.join('; ') : '')
      || (!navigator.onLine ? 'Offline. Showing the last saved data.' : '');
    $('banner').textContent = text;
    $('banner').hidden = !text;
    if (fresh) {
      shownTab = state.tab;
      if (!slid) replayEnter();
    }
  }
  // The entrance (words settle up into place) plays once per tab change or arrival. The class comes off afterwards,
  // so a later re-render that does change the words swaps them in place instead of dropping them in again.
  function replayEnter() {
    const app = $('app'); app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter');
    countUp(app);
    clearTimeout(enterT); enterT = setTimeout(() => app.classList.remove('enter'), 1400);
  }
  // Wins against yourself: a perfect day is stamped the moment it happens; a personal best is celebrated once.
  function checkWins() {
    if (state.denied || !state.gotControls || !state.data.week) return;
    const busy = ['intro', 'quiz', 'focus', 'film', 'ascent', 'fm', 'mt'].some((c) => document.body.classList.contains(c));
    const pd = perfectToday(state, state.now);
    const stamped = ((state.controls || {}).perfect || {})[pd.key];
    if (pd.ok && !stamped && hooks.savePerfect) {
      hooks.savePerfect(pd.key, pd.total);
      state.controls.perfect = { ...((state.controls || {}).perfect || {}), [pd.key]: pd.total };
      if (tq) tq.flag(true);
      if (!busy) setTimeout(() => { sparks(innerWidth / 2, innerHeight * 0.3, 40, 160); banner(`Perfect day. All ${pd.total} planned done.`); }, 300);
      return;
    }
    let old = null; try { old = JSON.parse(localStorage.getItem('pb') || 'null'); } catch {}
    const pb = personalBests(state, state.now);
    try { localStorage.setItem('pb', JSON.stringify(pb)); } catch {}
    if (!old || busy) return;
    const hmx = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
    const beat = [['run', 'Longest focus run', hmx], ['day', 'Biggest day', hmx], ['week', 'Best week', hmx], ['chain', 'Perfect days in a row', String]].find(([k]) => pb[k] > (old[k] || 0) && (old[k] || 0) > 0);
    if (beat) { if (tq) tq.emote('trophy'); else tqTrophy = true; setTimeout(() => { sparks(innerWidth / 2, innerHeight * 0.3, 36, 150); banner(`New personal best. ${beat[1]}: ${beat[2](pb[beat[0]])}.`); }, 300); }
  }
  function animateReadiness() {
    const els = document.querySelectorAll('.rcard [data-ready][data-pct]'); if (!els.length) return;   // v2.js also marks hydrated dials data-ready
    let seen = {}; try { seen = JSON.parse(localStorage.getItem('ready') || '{}'); } catch {}
    const now = {};
    els.forEach((em) => {
      const code = em.dataset.ready, pct = Number(em.dataset.pct), bar = em.closest('.rcard').querySelector('[data-fill]'); now[code] = pct;
      const from = seen[code] ?? 0;
      if (calm || from === pct) return;
      bar.style.transition = 'none'; bar.style.width = from + '%'; void bar.offsetWidth; bar.style.transition = ''; requestAnimationFrame(() => { bar.style.width = pct + '%'; });
      let n = from; const step = () => { n += Math.sign(pct - n); em.textContent = n + '%'; if (n !== pct) setTimeout(step, Math.max(12, 900 / Math.max(1, Math.abs(pct - from)))); }; step();
      if (pct > from && from > 0) setTimeout(() => { const r = bar.getBoundingClientRect(); bar.parentElement.classList.add('up'); sparks(r.right, r.top + r.height / 2, 16, 70); }, 1100);
    });
    try { localStorage.setItem('ready', JSON.stringify({ ...seen, ...now })); } catch {}
  }
  function banner(text) { bannerNote = text; render(); setTimeout(() => { bannerNote = ''; render(); }, 6000); }
  addEventListener('online', render);
  addEventListener('offline', render);
  setInterval(() => { if (!document.hidden) { loadWeather(); render(); } }, 5 * 60e3);
  // The headline counts minutes, so it is redrawn every minute while the app is in front, and at once on return.
  setInterval(() => { if (!document.hidden && state.tab !== 'progress') render(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  loadWeather();
  // A timer left running: the device it belongs to opens its screen again, another one just shows it on Today.
  { const f = store.get('focus'); if (f) setTimeout(() => { if (mine(f)) startFocus(f, true); else { startTick(); paintFocus(); } }, 0); }
  return { render, banner, enter, syncClock };
}
