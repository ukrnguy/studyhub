// Pure view code: takes state, returns HTML strings. No network, so it can be tested with mock data.
// The way into Finals Mode, shown while any final is still ahead.
function finalsDoor(state) {
  const key = new Date((state.now || Date.now()) - 6 * 3600e3).toISOString().slice(0, 10);
  const f = (((state.data.week || {}).finals) || []).filter((x) => x.date >= key).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!f) return '';
  const n = Math.round((Date.parse(f.date) - Date.parse(key)) / 86400e3);
  if (n <= 14) return ''; // inside two weeks the headline itself is the door
  return `<button class="fm-door" data-open="fmode"><span><b>Finals Mode</b><small>${String(f.code).replace(/[<>&]/g, '')} ${n === 0 ? 'is today' : `in ${n} day${n === 1 ? '' : 's'}`}</small></span><i></i></button>`;
}

export const TABS = { home: 'Today', week: 'Plan', grades: 'Grades', progress: 'Progress', body: 'Body' };

// The month's build film: four stages, each a quarter of the month's blocks.
import { pickVoice, voiceDay } from './voice.js';
import { freeSlot, neglected, span as tqSpan } from './neglect.js';
import { missionOf, collection, premiere, mastery, DROP_CAP, CLIP_TIERS, tierOf } from './rewards.js';
import { fmtKm, dueCount } from './ascent/core.js';
import { holidayLine } from './holiday.js';
import { midAfter, midCard, midPlan } from './midterm-view.js';
import { waiting, watched } from './story.js';
import { totals } from './clock.js';
import { isOff } from './cold.js';
import { inOrder, orderAhead, orderDay, sumLeft } from './order.js';
import { niceName, dayAhead, dayFit, dueNext, isLight, isWork } from './day.js';
import { COLORS, TERM, codeFromSlug, codeIn as courseOf, reviewCourse, slug } from './courses.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v) => (v == null ? '–' : esc(v) + '%');
export const when = (iso) => {
  if (!iso) return 'never';
  const d = new Date(iso);
  return isNaN(d) ? 'never' : d.toLocaleString('en-CA', { timeZone: 'Etc/GMT+6', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
const empty = (what) => `<p class="empty">No ${what} yet.<br>It appears here after the next sync.</p>`;
const dot = (title) => `<i class="dot" style="background:${COLORS[courseOf(title)] || '#5a4e42'}"></i>`;
const tone = (v) => (v == null ? '' : v >= 85 ? 'good' : v >= 73 ? 'warn' : 'bad');
const btn = (act, id, label, extra = '') => `<button class="act" data-act="${act}" data-id="${esc(id)}" ${extra}>${label}</button>`;

function line(i, done) {
  const isDone = i.id && (done.includes(i.id) || done.reviewed[i.id] > 0);
  const title = isDone ? `<s>${esc(i.title)}</s>` : esc(i.title);
  const sub = i.sub || i.where ? `<span class="sub">${esc(i.sub || i.where)}</span>` : '';
  const action = (i.kind === 'task' || i.kind === 'block' || i.kind === 'review') && i.id && !isDone ? btn('done', i.id, 'Done') : '';
  return `<li class="k-${esc(i.kind)}"><span class="t">${esc(i.time)}</span><span class="b">${dot(i.title)}<span>${title}${sub}</span></span>${action}</li>`;
}

const sameErr = (x, y) => { const p = String(x || '').replace(/…$/, '').trim(), q = String(y || '').replace(/…$/, '').trim(); return !!p && !!q && (p.startsWith(q) || q.startsWith(p)); };
const isDismissed = (state, id, err) => { const d = ((state.controls || {}).dismissed || {})[id]; return !!d && sameErr(d.err, err); };
const dismissBtn = (id, err) => `<button class="act ghosty" data-act="dismiss" data-id="${esc(id)}" data-err="${esc(String(err).slice(0, 200))}">Not an issue</button>`;

// One row of a day: time, rail dot, title, and a Done button for work you can finish.
const minsOf = (i) => (i.min ? i.min : i.at && i.end ? Math.max(10, Math.round((i.end - i.at) / 60000)) : 30);
export const startBtn = (i, min, label = 'Start timer') => i.check || /^(lc|dr)-/.test(String(i.id || '')) ? `<button class="act start" data-act="check" data-id="${esc(i.id)}">${/^(ms|cs)-/.test(String(i.id)) ? 'Start' : 'Answer'}</button>` : `<button class="act start" data-act="focus" data-id="${esc(i.id)}" data-min="${min || minsOf(i)}" data-title="${esc(i.title)}" data-course="${esc(courseOf(i.title) || '')}">${label}</button>`;

// Streak: a day counts when at least one planned block was finished, however long it took. A rest day (marked by him, or a
// day the plan gave no blocks) keeps the streak. A day with blocks and nothing finished ends it.
export function focusStats(state, now) {
  const c = state.controls || {};
  const log = studyLog(state);
  const key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  const minBy = {}, doneBy = {};
  for (const e of log) { minBy[key(e.s)] = (minBy[key(e.s)] || 0) + e.m; if (e.f) doneBy[key(e.s)] = (doneBy[key(e.s)] || 0) + 1; }
  for (const ms of [...Object.values(c.doneAt || {}), ...Object.values(c.reviewed || {})]) if (ms > 0) doneBy[key(ms)] = (doneBy[key(ms)] || 0) + 1;
  for (const se of ((state.data.sessions || {}).items || []).filter((x) => !x.mistake)) { doneBy[key(se.at)] = (doneBy[key(se.at)] || 0) + 1; minBy[key(se.at)] = (minBy[key(se.at)] || 0) + (se.min || 0); }
  const planned = (state.data.week && state.data.week.plannedByDay) || {};
  const isRest = (k) => !!(c.rest || {})[k] || planned[k] === 0;
  const today = key(now);
  const days = Array.from({ length: 7 }, (_, n) => { const ms = now - (6 - n) * 86400e3, k = key(ms); return { k, min: minBy[k] || 0, done: doneBy[k] || 0, rest: isRest(k) && !doneBy[k], label: new Date(ms - 6 * 3600e3).toLocaleDateString('en-CA', { timeZone: 'UTC', weekday: 'narrow' }) }; });
  // Streak with repair: a missed day is forgiven when the day after it has two finished blocks, once a week.
  // Yesterday missed and today not yet at two: the streak shows as cracked, not zero.
  let streak = 0, lastRepair = -99, cracked = false;
  for (let n = 0; n < 400; n++) {
    const k = key(now - n * 86400e3);
    if (doneBy[k]) { streak += 1; continue; }
    if (isRest(k) || n === 0) continue;
    const after = doneBy[key(now - (n - 1) * 86400e3)] || 0;
    if (n - lastRepair >= 7 || lastRepair < 0) {
      if (after >= 2) { lastRepair = n; continue; }
      if (n === 1 && !isRest(today)) { cracked = true; lastRepair = n; continue; }
    }
    break;
  }
  return { days, streak, cracked, todayDone: doneBy[today] || 0, today, restToday: !!(c.rest || {})[today], weekMin: days.reduce((t, d) => t + d.min, 0) };
}

// "I have N minutes": the one thing to do now. First unfinished planned item that fits, otherwise the start of the next block.
function pickFor(min, state, done) {
  const w = state.data.week;
  const loose = inOrder(state.controls), opt = orderOpt(state, done, state.now || Date.now());
  const todo = (w.days || []).slice(0, 4).flatMap((d) => (loose ? orderDay(d, opt).filter((i) => !i.wait) : d.items)).filter((i) => (i.kind === 'block' || i.kind === 'review') && i.id && !(done.includes(i.id) || done.reviewed[i.id] > 0));
  if (!todo.length) return '<p class="muted">Nothing left in the plan for the next few days. Take the time off.</p>';
  const size = (i) => i.left || minsOf(i), fit = todo.find((i) => size(i) <= min + 5);
  const i = fit || todo[0];
  // Optional extra practice before a study lab: offered here only, never planned.
  const live = (w.extras || []).filter((x) => x.until > Date.now() && !done.includes(x.id));
  const xps = [...live.filter((x) => x.prep && min >= 15), ...live.filter((x) => !x.prep).slice(0, 1).filter(() => min >= 30)];
  const extra = xps.map((xp) => `<div class="pick opt" style="--c:${COLORS[xp.course] || '#f0b45a'}"><span class="bar"></span><span class="nb"><span class="k">${xp.prep ? 'Lab prep still to do' : 'Optional'}</span><b>${esc(xp.title)}</b><span class="sub">${esc(xp.sub)}</span></span>${startBtn({ id: xp.id, title: xp.title }, Math.min(min, xp.min), 'Start')}</div>`).join('');
  return `<div class="pick" style="--c:${COLORS[courseOf(i.title)] || '#f0b45a'}"><span class="bar"></span><span class="nb"><span class="k">${fit ? `Fits in ${min} minutes` : `Does not fit whole. Do the first ${min} minutes.`}</span><b>${esc(i.title)}</b>${i.sub ? `<span class="sub">${esc(i.sub)}</span>` : ''}</span>${startBtn(i, fit ? size(i) : min, 'Start')}</div>` + extra;
}

// "Prove it": one harder question on the topic settles the whole block. Shown when the topic has one he hasn't tried this week.
export const proveFor = (state, k) => ((((state.data || {}).quiz || {}).items) || []).find((q) => q.pv && q.k === k && !(((((state.controls || {}).quiz) || {})[q.id] || {}).at > Date.now() - 7 * 86400e3));
const proveBtn = (i, state) => (proveFor(state, i.id) ? `<button class="act" data-act="prove" data-id="${esc(i.id)}">Prove it</button>` : '');
// A review block opens a Claude study session already set up for that topic and its logged error.
function claudeLink(i) {
  const course = reviewCourse(i.title), topic = (String(i.title).match(/ · (.+)$/) || [])[1];
  if (!course) return '';
  const err = /^Logged error: /.test(i.sub || '') ? i.sub.replace(/^Logged error: /, '') : '';
  const how = { mem: 'It is mostly memorizing: quiz me with quick recall, no long problems.', und: 'It is an idea to understand: ask me to predict and say why, then correct my reasoning.', prac: 'It is a skill to practise: give me one or two problems to do on paper.', cx: 'It is complicated: show one solved example, then have me do only the setup, then one full problem alone.' }[i.topicKind] || 'Short explanation, then practice, then check I can do it without help.';
  const q = `Study session for StudyHub. Course: ${course}. Topic: ${topic || 'mixed problems from earlier weeks'}.${err ? ` My logged error on it: ${err}.` : ''} Use my university study skill. ${how} Concept work only, nothing graded. At the end, log the session to StudyHub.`;
  return `<a class="act claude" href="https://claude.ai/new?q=${encodeURIComponent(q)}" target="_blank" rel="noopener">Study with Claude</a>`;
}

function tlRow(i, done) {
  const over = i.id && (done.includes(i.id) || done.reviewed[i.id] > 0);
  const c = COLORS[courseOf(i.title)] || 'var(--muted)';
  // A logged error he marked "Not an issue" is hidden at once; the next sync removes it from the plan.
  const errText = /^Logged error: /.test(i.sub || '') ? i.sub.replace(/^Logged error: /, '') : '';
  const gone = errText && i.id && done.dismissed[i.id] && sameErr(done.dismissed[i.id].err, errText);
  if (gone) i = { ...i, sub: 'Closed notes' };
  return `<li class="tl k-${esc(i.kind)}${over ? ' over' : ''}${i.warn ? ' warn' : ''}" style="--c:${c}">
    <span class="t">${esc(String(i.time || '').replace('due ', '').split(/[–-]/)[0])}</span><span class="rail"><i></i></span>
    <span class="b"><b>${esc(i.title)}</b>${(() => { const t = done.timed && (done.timed['t:' + String(i.title || '').slice(0, 60)]); return t ? `<span class="timed${over ? ' fin' : ''}">${over ? 'Done in' : 'Logged'} ${esc(hm(t))}</span>` : ''; })()}${i.kind === 'task' ? '<span class="sub">Due</span>' : i.sub || i.where ? `<span class="sub">${esc(i.sub || i.where)}</span>` : ''}${(i.kind === 'block' || i.kind === 'review') && i.id && !over ? startBtn(i) : ''}${i.kind === 'block' && i.id && !i.recap && !String(i.id).startsWith('rv-') && !over ? `<button class="act ghost" data-opens="${esc(String(i.id).split('~')[0])}">Not open yet</button>` : ''}${i.kind === 'review' && !over ? claudeLink(i) : ''}${errText && !gone && !over ? dismissBtn(i.id, errText) : ''}</span>
    ${(i.kind === 'task' || i.kind === 'block' || i.kind === 'review') && i.id && !over ? btn('done', i.id, 'Done') : ''}</li>`;
}

// One line of a day: time, a circle to finish it (or a colour bar for a class), the name, and one fact on the right.
// Tapping the name opens its actions, so a list of six things is six lines and not eighteen buttons.
const rowKey = (i) => String(i.id || `${i.title}@${i.at || i.time}`);
const DONE_TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 12.5l3.8 3.8L17.5 8.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function dayRow(i, state, done, opt = {}) {
  const over = i.id && (done.includes(i.id) || done.reviewed[i.id] > 0), key = rowKey(i), open = state.openRow === key;
  const canFinish = (isWork(i) || i.kind === 'task') && i.id && !over;
  const errText = /^Logged error: /.test(i.sub || '') ? i.sub.replace(/^Logged error: /, '') : '';
  const gone = errText && i.id && done.dismissed[i.id] && sameErr(done.dismissed[i.id].err, errText);
  const start = opt.num ? String(opt.num) : String(i.time || '').replace('due ', '').split(/[–-]/)[0];
  const mark = canFinish ? `<button class="o" data-act="done" data-id="${esc(i.id)}" aria-label="Mark ${esc(niceName(i.title))} done"></button>` : over ? `<span class="o on">${DONE_TICK}</span>` : '<i class="bar"></i>';
  const right = opt.right != null ? opt.right : i.kind === 'task' ? 'due' : isWork(i) ? hm(i.left || minsOf(i)) : i.where || '';
  const logged = done.timed && done.timed['t:' + String(i.title || '').slice(0, 60)];
  const facts = [opt.fact, !opt.num && !opt.loose && i.kind !== 'task' && i.end > i.at ? String(i.time) : '', isWork(i) ? '' : i.where, gone ? 'Closed notes' : i.sub, logged ? `${over ? 'Done in' : 'Logged'} ${hm(logged)}` : ''].filter(Boolean);
  const acts = over ? '' : [
    isWork(i) && i.id ? startBtn(i, opt.min) : i.kind === 'task' && i.id && opt.min ? startBtn({ id: i.id, title: i.title }, opt.min) : '',
    i.kind === 'review' ? claudeLink(i) : '', i.kind === 'review' ? proveBtn(i, state) : '',
    (i.kind === 'block' || opt.min) && i.id && !i.recap && !i.check && !/^(rv|lc|dr)-/.test(String(i.id)) ? `<button class="act ghost" data-opens="${esc(String(i.id).split('~')[0])}">Not open yet</button>` : '',
    errText && !gone ? dismissBtn(i.id, errText) : ''].join('');
  return `<li class="row k-${esc(i.kind)}${over ? ' over' : ''}${open ? ' open' : ''}${i.warn ? ' warn' : ''}" style="--c:${COLORS[courseOf(i.title)] || 'var(--muted)'}">
    ${opt.noTime ? '' : `<span class="t">${esc(start)}</span>`}${mark}<button class="rb" data-row="${esc(key)}" aria-expanded="${open}"><b>${esc(niceName(i.title))}</b></button><span class="r">${esc(right)}</span>
    ${open ? `<div class="more">${facts.length ? `<p>${facts.map(esc).join('<br>')}</p>` : ''}${acts ? `<div class="acts">${acts}</div>` : ''}</div>` : ''}</li>`;
}
// A day in order: the work, numbered, each with its minutes. `from` is the first number.
const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const orderOpt = (state, done, now) => ({ now, isDone: (i) => i.id && (done.includes(i.id) || done.reviewed[i.id] > 0), log: studyLog(state).map((e) => ({ s: e.s, m: runMin(e), i: e.i })), since: Date.parse((state.data.week || {}).updatedAt || 0) || 0 });
const orderRows = (list, state, done, from = 1) => (list.length ? `<ul class="rows num">${list.map((i, n) => dayRow(i, state, done, { num: from + n, min: i.left, right: i.wait ? `after ${clock(i.wait)}` : hm(i.left), fact: [capital(i.why), i.wait ? `${hm(i.left)}, best after ${clock(i.wait)}` : ''].filter(Boolean).join('. ') })).join('')}</ul>` : '');
const setRows = (list, state, done, loose) => (list.length ? `<ul class="rows">${list.map((i) => dayRow(i, state, done, { loose })).join('')}</ul>` : '');
// A settings-style line that opens: what it is on the left, its current value on the right.
const foldRow = (key, name, value, body, open = false) => `<details class="fr" data-k="${key}"${open ? ' open' : ''}><summary><span>${name}</span><em>${esc(value)}</em></summary><div class="fb">${body}</div></details>`;

// Day grid: a time axis with each item drawn at its real length, like a calendar day view. Classes are solid,
// planned work is outlined in its course colour, meals are hatched, due times are pins. Tap a block for its actions.
const toMin = (t) => { const m = String(t || '').match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
function dayGrid(day, state, done, isToday, loose = false) {
  const PX = 1.15, rows = [];
  for (const [n, i] of (day.items || []).entries()) {
    if (loose && isWork(i)) continue;   // in order: only what has a time of its own
    const [a, b] = String(i.time || '').split(/[–-]/);
    const s0 = toMin(a), e0 = toMin(b);
    if (s0 == null) continue;
    rows.push({ i, n, s: s0, e: e0 != null && e0 > s0 ? e0 : s0, pin: i.kind === 'task' || e0 == null });
  }
  const spans = rows.filter((r) => !r.pin);
  const nowMin = isToday ? (() => { const d = new Date(Date.now() - 6 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); })() : null;
  const lo = Math.min(8 * 60, ...rows.map((r) => r.s)) - 30, hi = Math.max(21 * 60, ...rows.map((r) => r.e)) + 30;
  const h0 = Math.floor(lo / 60) * 60, h1 = Math.ceil(hi / 60) * 60, y = (m) => (m - h0) * PX;
  // Overlaps share the width: greedy lanes inside each cluster of overlapping blocks.
  spans.sort((p, q) => p.s - q.s || q.e - p.e);
  let cluster = [], ends = [];
  const flush = () => { const w = ends.length; for (const r of cluster) r.w = w; cluster = []; ends = []; };
  for (const r of spans) {
    if (cluster.length && r.s >= Math.max(...cluster.map((c) => c.e))) flush();
    let lane = ends.findIndex((e) => e <= r.s); if (lane < 0) { lane = ends.length; ends.push(0); }
    ends[lane] = r.e; r.lane = lane; cluster.push(r);
  }
  flush();
  const pick = state.gridPick && state.gridPick.day === day.key ? state.gridPick.n : -1;
  const hours = []; for (let h = h0; h <= h1; h += 60) hours.push(`<span class="sh" style="top:${y(h)}px">${String(h / 60).padStart(2, '0')}</span><i class="gl" style="top:${y(h)}px"></i>`);
  const cell = (r) => {
    const i = r.i, c = COLORS[courseOf(i.title)] || 'var(--muted)', over = i.id && (done.includes(i.id) || done.reviewed[i.id] > 0);
    const h = Math.max(20, (r.e - r.s) * PX - 2), tall = h >= 44;
    const kind = i.kind === 'event' ? (/\b(LEC|LAB|SEM)\b/.test(i.title) ? 'cls' : 'evt') : i.kind;
    const label = String(i.title).replace(/^Review: /, '').replace(/^Recap: /, 'Recap ').replace(/^Check: /, 'Check ');
    return `<button class="gb g-${esc(kind)}${over ? ' over' : ''}${r.n === pick ? ' on' : ''}" data-grid="${esc(day.key)}:${r.n}" style="--c:${c};top:${y(r.s)}px;height:${h}px;left:calc(${(r.lane / r.w) * 100}% + 1px);width:calc(${100 / r.w}% - 3px)">
      <b>${esc(label)}</b>${tall ? `<span>${esc(i.time)}${i.kind === 'review' ? ' · review' : ''}</span>` : ''}</button>`;
  };
  const pins = rows.filter((r) => r.pin).map((r) => `<button class="gp${r.n === pick ? ' on' : ''}" data-grid="${esc(day.key)}:${r.n}" style="top:${y(r.s)}px;--c:${COLORS[courseOf(r.i.title)] || 'var(--lamp)'}"><span>Due ${esc(String(r.i.time).replace('due ', ''))} · ${esc(r.i.title)}</span></button>`).join('');
  const nowLine = nowMin != null && nowMin > h0 && nowMin < h1 ? `<i class="gnow" style="top:${y(nowMin)}px"></i>` : '';
  const allDay = (day.items || []).map((i, n) => ({ i, n })).filter(({ i }) => !(loose && isWork(i)) && (i.time === 'all day' || i.time === 'any time' || (i.kind === 'task' && i.time === 'due')));
  const sel = pick >= 0 ? (day.items || [])[pick] : null;
  return `${allDay.length ? `<ul class="gall">${allDay.map(({ i, n }) => i.time === 'any time' ? `<li class="any${n === pick ? ' on' : ''}" style="--c:${COLORS[courseOf(i.title)] || 'var(--muted)'}"><button data-grid="${esc(day.key)}:${n}">Any time · ${esc(i.title)}</button></li>` : `<li style="--c:${COLORS[courseOf(i.title)] || 'var(--muted)'}">${i.kind === 'task' ? 'Due today · ' : ''}${esc(i.title)}</li>`).join('')}</ul>` : ''}
    <div class="grid" style="height:${y(h1) + 4}px">${hours.join('')}<div class="gcol">${spans.map(cell).join('')}${pins}</div>${nowLine}</div>
    ${sel ? `<ul class="timeline-v gsel">${tlRow(sel, done)}</ul>` : '<p class="muted ghint">Tap a block for its actions.</p>'}`;
}

function agentDone(state) {
  const list = [...((state.controls && state.controls.doneTasks) || []), ...Object.keys((state.controls && state.controls.doneAt) || {}).filter((k) => /^(lc|dr|cs)-/.test(k) || k.includes('~'))];
  list.reviewed = (state.controls && state.controls.reviewed) || {};
  list.dismissed = (state.controls && state.controls.dismissed) || {};
  list.timed = {};
  for (const e of ((state.controls && state.controls.focusLog) || [])) { if (!e || !e.m) continue; for (const k of [e.i && 'i:' + e.i, e.t && 't:' + e.t].filter(Boolean)) list.timed[k] = (list.timed[k] || 0) + runMin(e); }
  return list;
}
// The week's commitment, with what was finished in the app since the last sync.
export function commitOf(state, which = 'commit') {
  const c = (state.data.week || {})[which];
  if (!c || !Array.isArray(c.items)) return null;
  const k = state.controls || {}, doneIds = new Set([...(k.doneTasks || []), ...Object.keys(k.doneAt || {})]);
  const from = Date.parse(c.week + 'T06:00:00Z');
  let n = Object.values(k.reviewed || {}).filter((ms) => ms >= from && ms < from + 7 * 86400e3).length;
  const items = c.items.map((x) => ({ ...x, done: x.kind === 'task' ? x.done || doneIds.has(x.id) : n-- > 0 || x.done }));
  return { ...c, items, n: items.filter((x) => x.done).length, total: items.length };
}
export function ideaOfDay(state) {
  const list = visibleSuggestions(state);
  if (!list.length) return null;
  const day = Math.floor(((state.now || Date.now()) - 6 * 3600e3) / 86400e3);
  const d = state.ideaDay && state.ideaDay.day === day ? state.ideaDay : { day, skip: 0, gone: false };
  return { s: list[(day + d.skip) % list.length], gone: d.gone, more: list.length > 1 };
}
function visibleSuggestions(state) {
  const d = state.data.suggestions;
  const snoozed = (state.controls && state.controls.snoozed) || {};
  return d && Array.isArray(d.items) ? d.items.filter((s) => !(snoozed[s.id] > Date.now())) : [];
}

const clock = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT+6', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)).replace(/^24/, '00');
const span = (min) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${Math.max(1, min)} min`);

// Recent notifications: alerts the phone received plus each agent's latest report, newest first. Tap one for the detail.
export function notices(state) {
  const out = [];
  for (const a of ((state.data.alerts || {}).items || [])) out.push({ at: a.at, kind: /^agent/.test(a.tag) ? 'err' : a.tag, title: a.title, body: a.body, detail: a.detail || a.body });
  for (const g of ((state.data.agents || {}).agents || [])) if (g.lastRun && g.latest && !g.paused) out.push({ at: Date.parse(g.lastRun) || 0, kind: g.status === 'ok' ? 'agent' : 'err', title: g.name, body: String(g.latest).split('\n')[0].slice(0, 110), detail: g.latest });
  for (const se of ((state.data.sessions || {}).items || []).filter((x) => x.mistake)) out.push({ at: se.at, kind: 'err', title: `Mistake logged: ${se.course} · ${se.topic}`, body: se.src || 'returned work',
    detail: [`From: ${se.src || 'returned work'}.`, `Error: ${se.err}`, '', se.matched ? `"${se.matched}" is flagged and gets a review block soon. Its warm-up questions will target this.` : 'This topic is not in your topic list yet, so it did not change the plan.'].join('\n') });
  for (const se of ((state.data.sessions || {}).items || []).filter((x) => !x.mistake)) out.push({ at: se.at, kind: 'claude', title: `Claude session: ${se.course} · ${se.topic}`, body: `${se.min} min · ${se.err ? 'error logged' : se.unaided ? 'done unaided' : 'needed help'}`,
    detail: [`${se.course}, ${se.topic}. ${se.min} minutes.`, se.unaided ? 'At the end you could do it without help.' : 'At the end you still needed help.', se.err ? `Error logged: ${se.err}` : 'No error logged.', '',
      se.matched ? (se.err ? `"${se.matched}" is open again and gets a review block soon.` : se.unaided ? `"${se.matched}" counts as reviewed today.` : `"${se.matched}" stays as it was.`) : 'This topic is not in your topic list yet, so it did not change the plan.'].join('\n') });
  return out.filter((n) => n.at).sort((x, y) => y.at - x.at).slice(0, 30);
}
// Bottom of the bell panel: one line on the agents, their pause switches, alerts and sign-out.
export function settingsHtml(state) {
  const d = state.data.agents, want = (state.controls && state.controls.agents) || {};
  const list = (d && d.agents) || [];
  const bad = list.filter((a) => !(want[a.id] ? want[a.id].paused : a.paused) && a.status !== 'ok');
  const line1 = !list.length ? 'No agent runs recorded yet.' : bad.length ? `${bad.map((a) => `${a.name}: ${a.status}, last run ${when(a.lastRun)}`).join('. ')}.` : 'All agents ran normally.';
  const hp = state.holidayPref || 'auto';
  const holiday = `<div class="hol-row"><span>Holiday mood<span class="sub">${hp === 'auto' ? 'Auto: on from Dec 1 to Jan 6' : hp === 'on' ? 'On all year' : 'Off'}</span></span><span class="seg" role="group" aria-label="Holiday mood">${['auto', 'on', 'off'].map((v) => `<button data-holiday="${v}" aria-pressed="${hp === v}" class="${hp === v ? 'on' : ''}">${v === 'auto' ? 'Auto' : v === 'on' ? 'On' : 'Off'}</button>`).join('')}</span></div>`;
  const loose = inOrder(state.controls), daymode = `<div class="hol-row"><span>Study plan<span class="sub">${loose ? 'A list in order, start whenever you like' : 'Each block has a set time'}</span></span><span class="seg" role="group" aria-label="Study plan">${[['order', 'In order'], ['clock', 'By the clock']].map(([v, name]) => `<button data-act="daymode" data-id="${v}" aria-pressed="${(v === 'order') === loose}" class="${(v === 'order') === loose ? 'on' : ''}">${name}</button>`).join('')}</span></div>`;
  const csOff = isOff(state.controls), coldrow = ((k) => k < TERM.start || k > TERM.end)(new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10)) ? '' : `<div class="hol-row"><span>Cold Start<span class="sub">${csOff ? 'Off, the longer review blocks are back' : 'One closed-book set on Thursdays instead of longer reviews'}</span></span><span class="seg" role="group" aria-label="Cold Start">${[['on', 'On'], ['off', 'Off']].map(([v, name]) => `<button data-act="cold" data-id="${v}" aria-pressed="${(v === 'off') === csOff}" class="${(v === 'off') === csOff ? 'on' : ''}">${name}</button>`).join('')}</span></div>`;
  return `<section class="settings">${daymode}${coldrow}${holiday}<h3>Agents</h3><p class="${bad.length ? 'warn' : 'muted'}">${esc(line1)}</p>
    <details class="mini"><summary>Agents and settings</summary>
    <ul class="comp2">${list.map((a) => { const paused = want[a.id] ? !!want[a.id].paused : a.paused; const pending = want[a.id] && !!want[a.id].paused !== a.paused;
      return `<li><span>${esc(a.name)}<span class="sub">${paused ? 'Paused' : a.status === 'ok' ? 'Running' : esc(a.status)} · last run ${esc(when(a.lastRun))}${pending ? ' · change applies at the next sync' : ''}</span></span>${a.controllable ? btn('pause', a.id, paused ? 'Resume' : 'Pause', `data-paused="${paused ? '1' : ''}"`) : ''}</li>`; }).join('')}</ul>
    ${state.canAlert ? '<button class="primary wide" id="alerts">Turn on alerts</button>' : ''}
    ${(() => { const d = state.data.week || {}; return Array.isArray(d.rulesList) ? `<details class="mini"><summary>Planner rules and sources</summary><ul class="rules">${d.rulesList.map((r) => `<li><b>${esc(r.rule)}</b><span class="sub">${esc(r.why)} ${esc(r.evidence)} evidence${r.sourceUrl ? ` · <a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">${esc(r.sourceTitle)}</a>` : ''}</span></li>`).join('')}</ul></details>` : ''; })()}
    <button class="act" id="signout">Sign out</button></details></section>`;
}

// Turn a notification's plain-text detail into readable blocks (headings, label/value rows, schedule rows, chips, short lists).
// Nothing is dropped: every line of the text ends up on screen, only grouped and spaced.
const inl = (t) => esc(t).replace(/\b(\d+(?:\.\d+)?%)/g, '<b>$1</b>');
const SENT = /(?<!\bal\.)(?<=[.!?])\s+(?=[A-Z0-9"(])/;
const para = (lines) => {
  const t = lines.join(' ').trim();
  if (!t) return '';
  const parts = t.split(SENT).filter(Boolean);
  return parts.length >= 3 ? `<ul class="n-list">${parts.map((x) => `<li>${inl(x)}</li>`).join('')}</ul>` : `<p>${inl(t)}</p>`;
};
const chipsOf = (v) => {
  const parts = v.replace(/\.$/, '').split(/,\s+(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
  return parts.length >= 2 && parts.every((x) => x.length <= 44) ? parts : null;
};
export function fmtDetail(raw) {
  const text = String(raw || '').replace(/\r/g, '').trim();
  if (!text) return '';
  return text.split(/\n[ \t]*\n/).map((blk) => {
    const lines = blk.split('\n');
    let head = '';
    if (lines.length > 1 && !/^\s/.test(lines[0]) && lines.slice(1).every((l) => /^\s/.test(l) || !l.trim()) && lines[0].length <= 50 && !/[.!?]$/.test(lines[0].trim())) head = lines.shift().trim().replace(/:$/, '');
    let out = '', buf = [], list = [];
    const flush = () => { if (buf.length) { out += para(buf); buf = []; } if (list.length) { out += `<ul class="n-list">${list.map((x) => `<li>${inl(x)}</li>`).join('')}</ul>`; list = []; } };
    for (let i = 0; i < lines.length; i++) {
      const raw1 = lines[i], l = raw1.trim();
      if (!l) continue;
      let m;
      if ((m = l.match(/^STUDYHUB\|([^|]*)\|([^|]*)\|(.*)$/))) { flush(); out += `<p class="n-meta">${esc(m[1])} · ${esc(m[3] || 'run')} · ${esc(m[2])}</p>`; continue; }
      if ((m = raw1.match(/^\s*(\d{1,2}:\d{2}(?:\s?[–-]\s?\d{1,2}:\d{2})?)\s{2,}(.+)$/))) {
        flush(); let sub = '';
        while (i + 1 < lines.length && /^\s{5,}\S/.test(lines[i + 1])) sub += `<small>${inl(lines[++i].trim())}</small>`;
        out += `<div class="n-row"><span class="n-t">${esc(m[1])}</span><span class="n-v">${inl(m[2])}${sub}</span></div>`; continue;
      }
      if ((m = l.match(/^[-•*]\s+(.+)$/))) { if (buf.length) flush(); list.push(m[1]); continue; }
      if ((m = l.match(/^([A-Z][^:.]{1,30}):\s+(.+)$/))) {
        flush(); const chips = chipsOf(m[2]);
        if (chips) out += `<div class="n-kv"><span class="n-k">${esc(m[1])}</span><span class="n-chips">${chips.map((c) => `<i>${inl(c)}</i>`).join('')}</span></div>`;
        else if (m[2].length <= 60) out += `<div class="n-kv"><span class="n-k">${esc(m[1])}</span><span class="n-val">${inl(m[2])}</span></div>`;
        else out += `<p><b class="n-lead">${esc(m[1])}</b> ${inl(m[2])}</p>`;
        continue;
      }
      if (list.length) flush();
      buf.push(l);
    }
    flush();
    return `<section class="n-sec">${head ? `<h4>${esc(head)}</h4>` : ''}${out}</section>`;
  }).join('');
}
const dayName = (ms) => {
  const f = (o) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT+6', ...o }).format(new Date(ms));
  const key = f({ year: 'numeric', month: '2-digit', day: '2-digit' }), now = Date.now();
  const k = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT+6', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  if (key === k(now)) return 'Today';
  if (key === k(now - 864e5)) return 'Yesterday';
  return f({ weekday: 'short', month: 'short', day: 'numeric' });
};
export function noticesHtml(state) {
  const list = notices(state);
  if (!list.length) return '<p class="empty">Nothing yet.<br>Alerts and agent reports will collect here.</p>';
  const label = { grade: 'Grade', morning: 'Plan', due: 'Due', agent: 'Agent', err: 'Problem', test: 'Test', claude: 'Study', timer: 'Timer', aurora: 'Sky', check: 'Check', garmin: 'Garmin', bed: 'Sleep', 'train-warn': 'Heads-up', deck: 'Deck' };
  let last = '';
  return list.map((n) => {
    const day = dayName(n.at), hd = day !== last ? `<h3 class="n-day">${esc(day)}</h3>` : '';
    last = day;
    return `${hd}<details class="note k-${esc(n.kind)}"><summary><span class="tag">${label[n.kind] || 'Note'}</span><span class="n-time">${esc(clock(n.at))}</span><b>${esc(n.title)}</b>${n.body ? `<span class="sub">${esc(n.body)}</span>` : ''}<span class="more"></span></summary>
      <div class="n-detail">${fmtDetail(n.detail)}</div></details>`;
  }).join('');
}

// Grade arithmetic for "where an hour pays most" and the what-if sliders.
// x is the average on everything not yet graded; the result is the final course mark and its letter.
const openCourse = (c) => c && typeof c.current === 'number' && Array.isArray(c.scale) && c.gradedWeight > 0 && c.gradedWeight < 100;
export function project(c, x) {
  const final = (c.current * c.gradedWeight + x * (100 - c.gradedWeight)) / 100;
  const hit = [...c.scale].sort((a, b) => b.c - a.c).find((s) => final >= s.c) || { g: 'F', p: 0, c: 0 };
  return { final, grade: hit.g, points: hit.p, cutoff: hit.c };
}
// Placement maths from the qualifying-year rules: the best 8 of the graded courses (the subset with the highest
// unit-weighted GPA), then the PAF load adjustment. Winter courses without marks yet are assumed at the fall average.
export function placementOf(d) {
  const t = d.targets || {}, fall = (d.courses || []).filter((c) => c.units && c.letter && typeof c.letter.points === 'number');
  if (!fall.length) return null;
  const fu = fall.reduce((n, c) => n + c.units, 0), favg = fall.reduce((n, c) => n + c.units * c.letter.points, 0) / fu;
  const wu = d.winterUnits || {}, graded = (d.winter || []).filter((w) => wu[w] && w !== 'ENGG 160' && !fall.some((c) => c.code === w));
  const all = [...fall.map((c) => ({ code: c.code, u: c.units, p: c.letter.points, real: true })), ...graded.map((w) => ({ code: w, u: wu[w], p: favg, real: false }))];
  const avg = (xs) => xs.reduce((n, x) => n + x.u * x.p, 0) / xs.reduce((n, x) => n + x.u, 0);
  let best = all, bestG = avg(all);
  const k = Math.min(8, all.length);
  if (all.length > k) {
    const pick = (start, chosen) => {
      if (chosen.length === k) { const g = avg(chosen); if (g > bestG + 1e-9 || best === all) { best = chosen; bestG = g; } return; }
      for (let i = start; i <= all.length - (k - chosen.length); i++) pick(i + 1, [...chosen, all[i]]);
    };
    best = all; bestG = -1; pick(0, []);
  }
  const attempted = all.reduce((n, x) => n + x.u, 0), full = Number(t.fullLoad) || 37;
  const adj = Math.max(0, full - attempted) * 0.05;
  return { year: avg(all), top8: bestG, paf: bestG - adj, adj, attempted, dropped: all.filter((x) => !best.includes(x)).map((x) => x.code), assumed: graded.length, favg };
}
export function gpaOf(courses, picks = {}) {
  let pts = 0, units = 0;
  for (const c of courses) {
    if (typeof c.current !== 'number' || !Array.isArray(c.scale)) continue;
    const r = openCourse(c) ? project(c, picks[c.code] == null ? c.current : picks[c.code]) : project({ ...c, gradedWeight: 100 }, 0);
    pts += c.units * r.points; units += c.units;
  }
  return units ? pts / units : null;
}
function leverage(courses) {
  const units = courses.filter((c) => typeof c.current === 'number' && Array.isArray(c.scale)).reduce((t, c) => t + c.units, 0);
  return courses.filter(openCourse).map((c) => {
    const rest = 100 - c.gradedWeight, base = project(c, c.current);
    const need = (cut) => (cut * 100 - c.current * c.gradedWeight) / rest;
    const up = [...c.scale].sort((a, b) => a.c - b.c).find((s) => s.c > base.final && s.p > base.points);
    const upNeed = up ? need(up.c) : null;
    const keepNeed = need(base.cutoff);
    return { c, base, rest, up: up && upNeed <= 100 ? { g: up.g, need: upNeed, gain: (c.units * (up.p - base.points)) / units, cost: upNeed - c.current } : null,
      keep: { need: Math.max(0, keepNeed), room: c.current - keepNeed } };
  });
}

// This week's build: finished blocks since Monday against those still planned through Sunday.
// Monthly build: hours studied on the timer or in logged Claude sessions, since the 1st (or since a reset).
// Tapping Done earns nothing. Each run counts at most 1.5x its plan (or plan + 30 min), each day at most 5 h,
// so a forgotten timer cannot fill it. Target: 55 h a month, scaled down when the build starts mid-month.
// Lecture attendance: one id per lecture (course, date, start), answered "y" (was there), "r" (watched the recording) or "n".
export const lecId = (code, key, start) => `at-${slug(code)}-${key}-${start.replace(':', '')}`;
export function lecturesEnded(state, now) {
  const w = state.data.week, out = [];
  for (const d of ((w && w.days) || []).slice(0, 2)) for (const i of d.items || []) {
    if (i.kind !== 'event' || !/\bLEC\b/.test(i.title || '')) continue;
    const m = String(i.time || '').match(/(\d{1,2}:\d{2})[–-](\d{1,2}:\d{2})/), code = courseOf(i.title);
    if (!m || !code) continue;
    const s0 = Date.parse(`${d.key}T${m[1].padStart(5, '0')}:00-06:00`), e0 = Date.parse(`${d.key}T${m[2].padStart(5, '0')}:00-06:00`);
    if (e0 <= now && now - e0 < 20 * 3600e3) out.push({ id: lecId(code, d.key, m[1].padStart(5, '0')), code, time: i.time, where: i.where || '', start: s0, end: e0 });
  }
  return out.sort((a, b) => a.start - b.start);
}
// Streak: lectures in a row attended (or watched), newest first; a missed one ends it, unanswered ones are skipped.
export function attendStats(state) {
  const a = (state.controls && state.controls.attend) || {};
  const when = (id) => { const m = id.match(/(\d{4}-\d\d-\d\d)-(\d\d)(\d\d)$/); return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:00-06:00`) : 0; };
  const list = Object.entries(a).map(([id, x]) => ({ id, v: x && x.v, t: when(id) })).filter((x) => x.t).sort((p, q) => q.t - p.t);
  let streak = 0; for (const x of list) { if (x.v === 'n') break; streak += 1; }
  let best = 0, run = 0; for (const x of [...list].reverse()) { run = x.v === 'n' ? 0 : run + 1; best = Math.max(best, run); }
  const week = list.filter((x) => Date.now() - x.t < 7 * 86400e3);
  return { streak, best, total: list.length, attended: list.filter((x) => x.v !== 'n').length, week: { n: week.filter((x) => x.v !== 'n').length, of: week.length }, recent: list.slice(0, 15).reverse() };
}
export function runMin(e) { return Math.min(e.m || 0, 180); }
// Study minutes: timer runs, plus lecture recaps and lecture checks ticked off without the timer.
// A recap counts its planned minutes; a check counts from its first answer to its finish (3 to 30 min).
export function studyLog(state) {
  const c = state.controls || {}, log = (c.focusLog || []).filter((e) => e && e.s && e.m > 0);
  const timed = new Set(log.map((e) => e.i).filter(Boolean)), quiz = c.quiz || {};
  const out = [...log];
  for (const [id, at] of Object.entries(c.doneAt || {})) {
    const m = id.match(/^l([rc])-([a-z]+)(\d{3})-\d{4}-\d{2}-\d{2}$/) || id.match(/^(d)r-\d{4}-\d{2}-\d{2}$/);
    if (!m || !(at > 0) || timed.has(id)) continue;
    let min = m[0].slice(-10) >= TERM.start ? 5 : 15;   // recaps were 15 minutes in the fall
    if (m[1] !== 'r') {
      const mine = m[1] === 'd' ? ([k, q]) => k.includes(`~${id.slice(3)}`) && q && q.at : ([k, q]) => k.startsWith(id + '-') && !k.includes('~') && q && q.at;
      const first = Math.min(...Object.entries(quiz).filter(mine).map(([, q]) => q.at), at);
      min = Math.max(3, Math.min(30, Math.round((at - first) / 60e3) + 1));
    }
    out.push({ s: at - min * 60e3, m: min, f: 1, p: min, i: id, c: m[1] === 'd' ? '' : codeFromSlug(m[2] + m[3]) || `${m[2].toUpperCase()} ${m[3]}`, t: m[1] === 'r' ? 'Lecture recap' : m[1] === 'd' ? 'Older topics' : 'Lecture check', auto: 1 });
  }
  return out;
}
export function buildProgress(state, now) {
  const c = state.controls || {};
  const local = new Date(now - 6 * 3600e3), y = local.getUTCFullYear(), m = local.getUTCMonth();
  const m0 = Date.UTC(y, m, 1) + 6 * 3600e3, m1 = Date.UTC(y, m + 1, 1) + 6 * 3600e3;
  const start = Math.max(m0, Number(c.buildReset) || 0);
  const key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10), byDay = {};
  for (const e of studyLog(state)) if (e && e.s >= start) byDay[key(e.s)] = (byDay[key(e.s)] || 0) + runMin(e);
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake && s.at >= start) byDay[key(s.at)] = (byDay[key(s.at)] || 0) + Math.min(s.min || 0, 120);
  const mins = Object.values(byDay).reduce((t, v) => t + Math.min(v, 300), 0);
  // Target: the plan's own minutes for every day from the start to month end. Past days from the stored log,
  // the coming days from the plan, the rest at the average of the known days.
  const w = state.data.week || {}, known = { ...(w.plannedMinByDay || {}) };
  for (const d of (w.days || [])) if (d.key && known[d.key] == null) known[d.key] = d.plannedMin || 0;
  const vals = Object.values(known).map(Number).filter((v) => v >= 0), avg = vals.length ? vals.reduce((a, v) => a + v, 0) / vals.length : 120;
  let target = 0;
  for (let t = start; t < m1; t += 86400e3) { const k = key(t); target += known[k] != null ? Number(known[k]) : avg; }
  target = Math.max(600, Math.round(target));
  const h = (v) => Math.round(v / 6) / 10;
  const ms = missionOf(now);
  return { mission: ms, stage: Math.min(4, Math.floor(Math.min(1, mins / target) * 4 + 1e-9)), toNext: Math.max(0, h(Math.ceil(Math.min(1, mins / target) * 4 + 1e-9) / 4 * target - mins)), done: h(mins), total: h(target), p: Math.min(1, mins / target), week: `${y}-${String(m + 1).padStart(2, '0')}@${start}`, month: local.toLocaleDateString('en-CA', { month: 'long', timeZone: 'UTC' }) };
}

const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

// The longest run of days ever reached: what unlocks footage. Never goes down, so an unlocked clip stays unlocked.
export function recordStreak(state, now) {
  const c = state.controls || {};
  const key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  const days = new Set();
  for (const e of (c.focusLog || [])) if (e && e.f && e.s) days.add(key(e.s));
  for (const ms of [...Object.values(c.doneAt || {}), ...Object.values(c.reviewed || {})]) if (ms > 0) days.add(key(ms));
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake) days.add(key(s.at));
  let best = 0, run = 0, prev = 0;
  for (const k of [...days].sort()) { const t = Date.parse(k); run = t - prev === 86400e3 ? run + 1 : 1; prev = t; best = Math.max(best, run); }
  return Math.max(best, focusStats(state, now).streak, Number(c.recordStreak) || 0);
}

// Stats: everything measured so far. Timer runs, finished blocks and Claude sessions.
export function statsHtml(state) {
  const c = state.controls || {}, now = state.now || Date.now();
  const key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  const log = studyLog(state);
  const sess = ((state.data.sessions || {}).items || []).filter((x) => !x.mistake);
  const minBy = {}, doneBy = {}, byCourse = {}, byHour = Array(24).fill(0), est = {};
  for (const e of log) {
    minBy[key(e.s)] = (minBy[key(e.s)] || 0) + e.m; if (e.f) doneBy[key(e.s)] = 1;
    if (e.c) byCourse[e.c] = (byCourse[e.c] || 0) + e.m;
    byHour[new Date(e.s - 6 * 3600e3).getUTCHours()] += e.m;
    if (e.f && e.p > 0 && e.c) { (est[e.c] ||= { a: 0, p: 0, n: 0 }); est[e.c].a += e.m; est[e.c].p += e.p; est[e.c].n += 1; }
  }
  for (const s of sess) { minBy[key(s.at)] = (minBy[key(s.at)] || 0) + (s.min || 0); doneBy[key(s.at)] = 1; if (s.course) byCourse[s.course] = (byCourse[s.course] || 0) + (s.min || 0); byHour[new Date(s.at - 6 * 3600e3).getUTCHours()] += s.min || 0; }
  for (const ms of [...Object.values(c.doneAt || {}), ...Object.values(c.reviewed || {})]) if (ms > 0) doneBy[key(ms)] = 1;
  const total = Object.values(minBy).reduce((t, m) => t + m, 0);
  if (!total && !Object.keys(doneBy).length) return '<p class="empty">Nothing measured yet.<br>Start a timer on a block and the numbers build from there.</p>';
  // Heatmap: 12 weeks ending this week, Monday at the top.
  const dow = (new Date(now - 6 * 3600e3).getUTCDay() + 6) % 7;
  const cells = [];
  for (let w = 11; w >= 0; w--) for (let d = 0; d < 7; d++) {
    const ms = now - (w * 7 + (dow - d)) * 86400e3, k = key(ms), m = minBy[k] || 0;
    cells.push(ms > now ? '<i class="f"></i>' : `<i class="l${m >= 180 ? 4 : m >= 90 ? 3 : m >= 30 ? 2 : m > 0 || doneBy[k] ? 1 : 0}" title="${k}: ${m} min"></i>`);
  }
  // Records.
  const days = Object.keys(doneBy).sort();
  let best = 0, run = 0, prev = 0;
  for (const k of days) { const t = Date.parse(k); run = t - prev === 86400e3 ? run + 1 : 1; prev = t; best = Math.max(best, run); }
  const bigDay = Object.entries(minBy).sort((x, y) => y[1] - x[1])[0];
  const h = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
  const courses = ((state.data.grades || {}).courses || []).filter((x) => x.units);
  const units = courses.reduce((t, x) => t + x.units, 0) || 1, mins = Object.values(byCourse).reduce((t, m) => t + m, 0) || 1;
  const topHour = Math.max(1, ...byHour);
  const bestHour = byHour.indexOf(Math.max(...byHour));
  return `<section class="exam"><div class="head"><h3>Time against GPA weight</h3><span>Solid: your time · thin: GPA weight</span></div>
      <ul class="shares">${courses.map((x) => { const t = Math.round(((byCourse[x.code] || 0) / mins) * 100), u = Math.round((x.units / units) * 100); return `<li style="--c:${COLORS[x.code] || '#8b94a3'}"><b>${esc(x.code)}</b><span class="two"><i style="width:${t}%"></i><em style="width:${u}%"></em></span><span class="sub">${t}% of time · ${u}% of units</span></li>`; }).join('')}</ul></section>
    <div class="stats3 big"><div><b>${Math.round(total / 6) / 10}</b><span>hours measured</span></div><div><b>${days.length}</b><span>days with work done</span></div><div><b>${best}</b><span>longest run of days</span></div></div>
    <section class="exam"><div class="head"><h3>Last 12 weeks</h3><span></span></div><div class="heat">${cells.join('')}</div>
      ${bigDay ? `<p class="muted">Biggest day: ${esc(shortDay(bigDay[0]))}, ${h(bigDay[1])}.</p>` : ''}</section>
    <section class="exam"><div class="head"><h3>Your estimates</h3><span>Real minutes against planned</span></div>
      ${Object.keys(est).length ? `<ul class="comp2">${Object.entries(est).map(([k, v]) => { const r = v.a / v.p; return `<li><span>${esc(k)}<span class="sub">${v.n} finished block${v.n === 1 ? '' : 's'} · ${v.a} min real, ${v.p} planned</span></span><b>${r > 1.1 ? `${Math.round((r - 1) * 100)}% over` : r < 0.9 ? `${Math.round((1 - r) * 100)}% under` : 'on plan'}</b></li>`; }).join('')}</ul>` : '<p class="muted">Appears after your first block finished with the timer.</p>'}</section>
    <section class="exam"><div class="head"><h3>When you work</h3><span>${Math.max(...byHour) ? `Most at ${String(bestHour).padStart(2, '0')}:00` : ''}</span></div>
      <div class="hours">${byHour.slice(6, 24).map((m, i) => `<span><i style="height:${Math.round((m / topHour) * 100)}%"></i><em>${(i + 6) % 3 === 0 ? i + 6 : ''}</em></span>`).join('')}</div></section>`;
}

// Finals mode: for each exam, how many topics are ready, the pace needed, the one topic to do next, and the full map.
export function finalsHtml(state) {
  const w = state.data.week, now = state.now || Date.now();
  const todayKey = new Date(now - 6 * 3600e3).toISOString().slice(0, 10);
  const list = ((w && w.finals) || []).map((f) => ({ ...f, left: Math.round((Date.parse(f.date + 'T00:00:00Z') - Date.parse(todayKey + 'T00:00:00Z')) / 86400e3) })).filter((f) => f.left >= 0);
  if (!list.length) return '<p class="empty">No finals ahead.</p>';
  const done = agentDone(state);
  const mock = (state.controls || {}).mock || {};
  return list.map((f) => {
    const map = (f.map || []).map((m) => (done.reviewed[m.id] > 0 ? { ...m, state: 'ready', err: '' } : m.state === 'error' && isDismissed(state, m.id, m.err) ? { ...m, state: m.last ? 'ready' : 'never', err: '' } : m));
    const ready = map.filter((m) => m.state === 'ready').length, todo = map.length - ready;
    const next = map.find((m) => m.id === f.next && m.state !== 'ready') || map.find((m) => m.state === 'error') || map.find((m) => m.state === 'never') || map.find((m) => m.state === 'helped');
    const every = todo ? Math.max(1, Math.floor(Math.max(1, f.left - 2) / todo)) : 0;
    const pace = !map.length ? 'No topics listed yet. They appear after the next Canvas scan.' : !todo ? 'Every topic has been reviewed. Move to timed past exams.' : f.left - 2 < todo ? `${todo} topic${todo === 1 ? '' : 's'} to go in ${f.left} days. That is more than one a day: start now.` : `${todo} topic${todo === 1 ? '' : 's'} to go: one every ${every} day${every === 1 ? '' : 's'} leaves the last two days for past exams.`;
    const n = (mock[f.code] || []).length;
    const item = (m) => ({ id: m.id, title: `Review: ${f.code} · ${m.t}` });
    return `<section class="exam" style="--c:${COLORS[f.code] || '#f0b45a'}">
      <div class="chead"><h2>${esc(f.code)}</h2><div class="cnum">${f.left}<small>${f.left === 1 ? 'day' : 'days'}</small></div></div>
      <p class="muted">${esc(f.date)} at ${esc(f.start)}, ${esc(f.hours)} h, ${esc(f.place)}</p>
      <div class="rbar"><span style="width:${map.length ? Math.round((ready / map.length) * 100) : 0}%"></span></div>
      <p class="rline"><b>${ready} of ${map.length}</b> topics ready. ${esc(pace)}</p>
      ${next ? `<div class="pick"><span class="bar"></span><span class="nb"><span class="k">${next.state === 'error' ? 'Do next: it has an open error' : next.state === 'helped' ? 'Do next: worked on with Claude, now alone' : 'Do next: never reviewed'}</span><b>${esc(next.t)}</b>${next.err ? `<span class="sub">${esc(next.err)}</span>` : ''}</span>${startBtn(item(next), 40, 'Start')}</div>` : ''}
      <ul class="tmap">${map.map((m) => `<li class="s-${m.state}"><i></i><span><b>${esc(m.t)}</b><span class="sub">${m.state === 'error' ? esc(m.err) : m.state === 'ready' ? 'Reviewed' : m.state === 'helped' ? 'Worked on with Claude · review it alone' : `Never reviewed${m.taught ? `, taught ${esc(m.taught)}` : ''}`}</span></span><span class="two-btn">${m.state === 'error' ? dismissBtn(m.id, m.err) : ''}${m.state === 'ready' ? '' : btn('done', m.id, 'Reviewed')}</span></li>`).join('')}</ul>
      <div class="mockrow"><span><b>${n}</b> timed past exam${n === 1 ? '' : 's'} done</span>${btn('mock', f.code, 'Log one')}</div>
    </section>`;
  }).join('');
}

// The words that sit on top of the footage: one sentence and the next thing to do on Today, one number elsewhere.
export function heroOf(tab, state) {
  const g = state.data.grades, w = state.data.week, a = state.data.agents;
  const now = state.now || Date.now();
  const mega = (value, count, unit, under) => `<h1 class="mega"><span${count == null ? '' : ` data-count="${esc(count)}"`}>${esc(value)}</span>${unit ? `<small>${esc(unit)}</small>` : ''}</h1><p class="under">${esc(under)}</p>`;
  if (tab === 'grades') return typeof (g && g.termGpa) === 'number' ? mega(g.termGpa.toFixed(2), g.termGpa.toFixed(2), '', `Projected term GPA. Target ${g.target}.`) : mega('Grades', null, '', 'Marks appear after the next sync.');
  if (tab === 'week') {
    const days = ((w && w.days) || []).slice(0, 7);
    if (!days.length) return '<h1 class="lede">Plan</h1>';
    const dn = agentDone(state), d = days.find((x) => x.key === state.planDay) || days[0], today = d === days[0];
    const f = dayFit(d, now, (i) => i.id && (dn.includes(i.id) || dn.reviewed[i.id] > 0), today);
    if (inOrder(state.controls)) f.work = sumLeft(orderDay(d, orderOpt(state, dn, now)));
    return `<h1 class="lede">${f.work ? `${esc(hm(f.work))} of work, ${f.free ? `${esc(hm(f.free))} to fit it in` : 'no free time left'}` : today ? 'Nothing left to do today' : 'No work planned'}</h1><p class="under">${today ? 'Today, around your classes' : `${esc(d.label)}, around your classes`}</p>`;
  }
  if (tab === 'progress') {
    const fs = focusStats(state, now), bp = buildProgress(state, now);
    const tq = torqueState(state, now);
    return mega(String(fs.streak), String(fs.streak), fs.streak === 1 ? 'day' : 'days', `Streak. Torque is at ${tq.pct}%.`);
  }
  if (tab === 'body') {
    const h = state.data.health, n = tonightOf(h, now);
    if (n) return mega(n.bed, null, '', `Lights out tonight. Up at ${n.wake}.`);
    return h && h.sleep && h.sleep.last != null ? mega(hmn(h.sleep.last), null, '', 'Asleep last night.') : mega('Body', null, '', 'Your Garmin data appears after the next sync.');
  }
  if (!w || !Array.isArray(w.days) || !w.days.length) return '<h1 class="lede">StudyHub</h1>';
  const { today, d } = dayOf(state, now);
  const words = ['No', 'One thing', 'Two things', 'Three things', 'Four things', 'Five things', 'Six things', 'Seven things', 'Eight things'];
  const due = today.items.filter((i) => i.kind === 'task' && d.rows.includes(i)).length;
  const night = new Date(now - 6 * 3600e3).getUTCHours() >= 17;
  const rest = d.left ? `${words[d.left] || `${d.left} things`} left ${night ? 'tonight' : 'today'}` : due ? `No blocks left, ${due} due today` : today.plannedMin ? 'Done for today' : 'Nothing planned today';
  const free = today.freeAfter && d.left ? `Free after ${today.freeAfter}` : !d.left && !due && today.plannedMin ? 'The evening is yours.' : '';
  // A class within the hour and a half leads; otherwise what is left does.
  let head = rest, under = free;
  if (d.todo && d.left) {
    const f = dayFit(today, now, () => false, true).free;
    head = `${hm(d.min)} left today`;
    under = f < d.min ? `Only ${hm(f)} free before 22:00. Start at the top.` : `${d.left === 1 ? 'One thing' : words[d.left] || `${d.left} things`}, whenever you like`;
  }
  const ev = d.event;
  if (ev && ev.at <= now) { head = `${niceName(ev.title)} until ${clock(ev.end || ev.at)}`; under = ev.where ? `In ${ev.where}` : free; }
  else if (ev && ev.at - now <= 90 * 60e3) { head = `${niceName(ev.title).replace(/ lecture$/, '')} in ${span(Math.round((ev.at - now) / 60e3))}`; under = `${clock(ev.at)}${ev.where ? ` in ${ev.where}` : ''}`; }
  // Inside two weeks of an exam, the countdown leads and the day's sentence moves under it.
  const todayKey = new Date(now - 6 * 3600e3).toISOString().slice(0, 10);
  const left = (f) => Math.round((Date.parse(f.date + 'T00:00:00Z') - Date.parse(todayKey + 'T00:00:00Z')) / 86400e3);
  const ahead = (w.finals || []).map((f) => ({ ...f, left: left(f) })).filter((f) => f.left >= 0).sort((x, y) => x.left - y.left);
  const exam = ahead[0];
  const hello = state.hello ? `<p class="hello">${esc(state.hello)}</p>` : '';
  if (exam && exam.left <= 14) {
    const at = exam.start ? ` at ${exam.start}` : '';
    const title = exam.left === 0 ? `${exam.code} final today${at}.` : exam.left === 1 ? `${exam.code} final tomorrow${at}.` : `${exam.left} days to the ${exam.code} final.`;
    const after = ahead.length - 1;
    return `${hello}<h1 class="lede exam door" role="button" tabindex="0" data-open="fmode" aria-label="${esc(title)} Open Finals Mode" style="--c:${COLORS[exam.code] || '#f0b45a'}">${esc(title)}<i class="chev" aria-hidden="true"></i></h1><p class="under">${esc(head)}.${after ? ` ${after} more final${after === 1 ? '' : 's'} after it.` : ''}</p>`;
  }
  return `${hello}<h1 class="lede">${esc(head)}</h1>${under ? `<p class="under">${esc(under)}</p>` : ''}`;
}

// Today's items sorted into what matters now (day.js). `quiet` gives the footage more of the screen.
function dayOf(state, now) {
  const done = agentDone(state), today = state.data.week.days[0];
  if (inOrder(state.controls)) return { done, today, d: orderAhead(today, orderOpt(state, done, now)) };
  return { done, today, d: dayAhead(today.items, now, (i) => i.id && (done.includes(i.id) || done.reviewed[i.id] > 0)) };
}
export function isQuiet(state) {
  const w = state.data.week;
  return !!(w && Array.isArray(w.days) && w.days.length) && isLight(dayOf(state, state.now || Date.now()).d);
}

// Tonight's bedtime, today's sharp and slow hours, what changed, and the numbers behind it (worked out in
// scripts/body.mjs), shown on the Body tab.
const hmn = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`);
const hhmm = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const srcList = (label, list) => ((list || []).length ? `<details class="mini"><summary>${label}</summary><ul class="hsrc">${list.map((x) => `<li><a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.t)}</a></li>`).join('')}</ul></details>` : '');

// The waking day as one strip: the brighter the stretch, the sharper the hours. A line marks now.
function hoursStrip(b, now) {
  const len = b.end - b.from, at = Math.floor((((now - 6 * 3600e3) % 86400e3) / 60e3)), t = at < b.from - 60 ? at + 1440 : at;
  const cur = b.spans.find((s) => t >= s.from && t < s.to);
  const next = !cur ? '' : cur.id === 'best' || cur.id === 'sharp' ? `Until ${hhmm(cur.to)}` : cur.id === 'dip' || cur.id === 'slow' || cur.id === 'good' ? `${cur.id === 'dip' ? 'Sharpest' : 'Sharp'} from ${hhmm((b.spans.find((s) => s.from >= cur.to && (s.id === 'sharp' || s.id === 'best')) || cur).from)}` : '';
  return `<section class="sec hday"><div class="head"><h3>${cur ? `Now: ${esc(cur.name.toLowerCase())}` : 'Your sharp hours today'}${next ? `</h3><span>${next}</span>` : '</h3>'}</div>
    <div class="hstrip" role="img" aria-label="${esc(b.spans.map((s) => `${s.name} ${hhmm(s.from)} to ${hhmm(s.to)}`).join(', '))}">${b.spans.map((s) => `<i class="${s.id}" style="flex:${s.to - s.from}" title="${esc(`${s.name}, ${hhmm(s.from)} to ${hhmm(s.to)}`)}"></i>`).join('')}${t >= b.from && t <= b.end ? `<u style="left:${(((t - b.from) / len) * 100).toFixed(1)}%"></u>` : ''}</div>
    <ul class="hkey">${b.spans.filter((s) => ['sharp', 'dip', 'best'].includes(s.id)).map((s) => `<li><i class="${s.id}"></i><b>${esc(s.name)}</b> ${hhmm(s.from)} to ${hhmm(s.to)}</li>`).join('')}</ul>
    <p class="muted">${b.own ? esc(b.own) : `The usual pattern, counted from ${b.measured ? 'when you woke' : 'your usual wake-up'}. Your own best hours replace this line once there are enough answers and timed blocks.`}</p>${srcList('Sources', b.sources)}</section>`;
}

// 14 nights as bars from falling asleep to waking up; a night under 6 hours is hatched as well as gold.
function nightsChart(h) {
  const list = h.nights || [], got = list.filter((n) => n.min);
  if (got.length < 3) return '';
  const bed = h.tonight ? h.tonight.bedMin - 1440 : null;
  const lo = Math.floor((Math.min(...got.map((n) => n.bed), bed ?? 0) - 15) / 60) * 60, hi = Math.ceil((Math.max(...got.map((n) => n.wake)) + 15) / 60) * 60, y = (m) => (((m - lo) / (hi - lo)) * 100).toFixed(1);
  const step = hi - lo > 720 ? 240 : 180, ticks = []; for (let m = Math.ceil(lo / step) * step; m <= hi; m += step) ticks.push(m);
  const day = (k) => new Date(k + 'T12:00:00Z').toLocaleDateString('en-CA', { weekday: 'short', timeZone: 'UTC' });
  const row = (n) => `${day(n.date)}, ${hmn(n.min)}, ${hhmm(n.bed)} to ${hhmm(n.wake)}`;
  return `<section class="sec hnights"><div class="head"><h3>Last 14 nights</h3>${h.spread != null ? `<span>wake-ups within ${hmn(h.spread)} this week</span>` : ''}</div>
    <div class="hplot" role="img" aria-label="${esc(`Bed and wake times for ${got.length} nights. The table below lists them.`)}">${ticks.map((m) => `<span class="hg" style="top:${y(m)}%"><b>${hhmm(m)}</b></span>`).join('')}${bed != null && bed >= lo && bed <= hi ? `<span class="hg on" style="top:${y(bed)}%"></span>` : ''}
      <div class="hcols">${list.map((n) => `<div${n.min ? ` title="${esc(row(n))}"` : ''}>${n.min ? `<i class="${n.min < 360 ? 'short' : ''}" style="top:${y(n.bed)}%;height:${(y(n.wake) - y(n.bed)).toFixed(1)}%"></i>` : ''}<s>${day(n.date).charAt(0)}</s></div>`).join('')}</div></div>
    ${got.some((n) => n.min < 360) || (bed != null && bed >= lo && bed <= hi) ? `<ul class="hkey">${got.some((n) => n.min < 360) ? '<li><i class="short"></i>Under 6 hours asleep</li>' : ''}${bed != null && bed >= lo && bed <= hi ? '<li><i class="line"></i>Bedtime for tonight</li>' : ''}</ul>` : ''}
    <details class="mini"><summary>All nights</summary><table class="htab"><tr><th>Night</th><th>Asleep</th><th>Bed</th><th>Up</th></tr>${[...got].reverse().map((n) => `<tr><td>${esc(shortDay(n.date))}</td><td>${hmn(n.min)}</td><td>${hhmm(n.bed)}</td><td>${hhmm(n.wake)}</td></tr>`).join('')}</table></details></section>`;
}

// Yesterday's numbers say nothing about tonight, except in the small hours before he has slept.
const freshHealth = (h, now) => !!h && (!h.day || h.day === new Date(now - 6 * 3600e3).toISOString().slice(0, 10) || new Date(now - 6 * 3600e3).getUTCHours() < 4);
const tonightOf = (h, now) => (freshHealth(h, now) && h.tonight) || null;

// Today's one line about it, which opens the tab: what is off, the bedtime in the evening, last night otherwise.
function healthLine(h, now) {
  if (!h || !h.sleep) return '';
  const hour = new Date(now - 6 * 3600e3).getUTCHours(), n = tonightOf(h, now), s = h.sleep;
  if (n && (hour >= 18 || hour < 4)) return `Lights out ${n.bed}`;
  if (s.last != null && s.last < 360) return `Short sleep, ${hmn(s.last)}`;
  if (h.bb != null && h.bb < 40) return `Body Battery ${h.bb}`;
  if (/^(low|poor)$/i.test(h.hrv || '')) return 'HRV low';
  return s.last != null ? `Slept ${hmn(s.last)}` : 'No sleep data yet';
}

// The Body tab.
function bodyPage(h, now) {
  if (!h || !h.sleep) return empty('health data');
  const dayOf = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10), today = dayOf(now);
  const when = (ms) => { const d = Math.round((Date.parse(today) - Date.parse(dayOf(ms))) / 86400e3); return d <= 0 ? `today ${clock(ms)}` : d === 1 ? 'yesterday' : new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT+6', weekday: 'long' }).format(new Date(ms)); };
  const ago = Math.round((now - (h.at || 0)) / 3600e3), fresh = freshHealth(h, now), n = tonightOf(h, now);
  const s = h.sleep, a = h.lastAct, tips = fresh ? (h.tips || (h.tip ? [h.tip] : [])) : [], hv = h.hrvMs, hr = h.heart;
  const cell = (v, k, sub, warn) => `<div class="hs${warn ? ' warn' : ''}"><b>${esc(v)}</b><span>${esc(k)}</span>${sub ? `<em>${esc(sub)}</em>` : ''}</div>`;
  const lowHrv = /^(low|poor)$/i.test(h.hrv || '');
  const cells = [
    cell(s.last != null ? hmn(s.last) : '–', 'Asleep last night', s.avg != null ? `${hmn(s.avg)} average · ${s.measured} nights` : 'not synced yet', s.last != null && s.last < 360),
    s.score ? cell(String(s.score), 'Sleep score', s.deep != null && s.rem != null ? `deep ${hmn(s.deep)} · REM ${hmn(s.rem)}` : '', s.score < 60) : '',
    cell(h.bb != null ? String(h.bb) : '–', 'Body Battery peak', h.bb == null ? 'not synced yet' : h.bb < 40 ? 'low' : '', h.bb != null && h.bb < 40),
    cell(hv ? `${hv.ms} ms` : h.hrv || '–', hv ? 'HRV overnight' : 'HRV status', hv ? [h.hrv.toLowerCase(), hv.lo && hv.hi ? `your range ${hv.lo}–${hv.hi}` : ''].filter(Boolean).join(' · ') : '', lowHrv),
    hr ? cell(`${hr.hr} bpm`, 'Heart rate asleep', Math.abs(hr.up) < 2 ? 'normal for you' : `${Math.abs(hr.up)} ${hr.up > 0 ? 'above' : 'below'} your normal`, hr.up >= 4) : '',
    cell(a ? `${a.label} ${a.min} min` : '–', 'Last workout', a ? [when(a.start), a.km ? `${a.km} km` : '', h.week7 ? `${h.week7} this week${h.week7min ? `, ${hmn(h.week7min)}` : ''}` : ''].filter(Boolean).join(' · ') : 'none in 2 weeks', false),
  ].join('');
  return `${n ? `<section class="sec hnight"><div class="head"><h3>Why ${esc(n.bed)}</h3></div><p>${esc((n.why || []).join(' '))}</p><p class="muted">Dim the lights and screens from ${esc(n.dim)}.</p>${srcList('Sources', n.sources)}</section>` : ''}
    ${tips.length ? `<section class="sec htips"><div class="head"><h3>Worth doing today</h3></div>${tips.map((t) => `<div class="htip"><h2>${esc(t.action)}</h2><p class="muted">${esc(t.data)}</p>
      <details class="mini"><summary>${esc(t.evidence)} evidence, source</summary><p class="muted">${esc(t.evidenceNote || '')}</p><a href="${esc(t.sourceUrl)}" target="_blank" rel="noopener">${esc(t.sourceTitle)}</a></details></div>`).join('')}</section>` : ''}
    ${fresh && h.hours ? hoursStrip(h.hours, now) : ''}
    <section class="sec"><div class="head"><h3>Your numbers</h3></div><div class="hstats">${cells}</div></section>
    ${nightsChart(h)}
    ${h.insight ? `<section class="sec hyou"><div class="head"><h3>Your data</h3></div>${h.insight.ready ? `<ul>${h.insight.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul><p class="muted">Your own numbers, compared day by day. It shows what goes together, not what causes what.</p>` : `<p>${esc(h.insight.headline)}</p><p class="muted">Every timed block and quiz answer is matched with that morning's sleep and Body Battery. Results show here once both sides have enough days.</p>`}</section>` : ''}
    <p class="muted hago">From your Garmin${ago >= 3 ? `, ${ago} h ago` : ''}</p>`;
}

const shortDay = (k, weekday = false) => new Date(k.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-CA', weekday ? { weekday: 'long', timeZone: 'UTC' } : { month: 'short', day: 'numeric', timeZone: 'UTC' });
const nowCard = (i, line, min, state) => {
  return `<div class="now1" style="--c:${COLORS[courseOf(i.title)] || 'var(--lamp)'}"><button class="rb" data-row="${esc(rowKey(i))}" aria-expanded="${state.openRow === rowKey(i)}"><b>${esc(niceName(i.title))}</b><span>${esc(line)}</span></button>
    ${startBtn(i, min, 'Start')}
    ${state.openRow === rowKey(i) ? `<div class="more">${i.sub ? `<p>${esc(i.sub)}</p>` : ''}<div class="acts">${btn('done', i.id, 'Mark done')}${i.kind === 'review' ? claudeLink(i) : ''}</div></div>` : ''}</div>`;
};
// The one thing to do now. It carries the screen's only filled button.
function doNow(d, state, now) {
  const i = d.act;
  if (d.todo) {
    // How much of it fits before the next class, when that is soon enough to matter.
    const room = d.event && d.event.at > now ? Math.floor((d.event.at - now) / 300e3) * 5 : 0, class1 = room && room <= 180;
    const fit = !class1 ? '' : room + 5 >= i.left ? ', fits before class' : room >= 20 ? `, ${hm(room)} of it before class` : '';
    return nowCard(i, `${hm(i.left)}${i.why ? `, ${i.why}` : ''}${fit}`, i.left, state);
  }
  const min = minsOf(i), live = i.at <= now && i.end > now, late = i.end <= now;
  const fits = d.event && d.event.at > now && (live || late || i.at < d.event.at) && now + min * 60e3 <= d.event.at + 5 * 60e3;
  const when = live ? `Now, ${span(Math.round((i.end - now) / 60000))} left` : late ? `Planned for ${clock(i.at)}, ${hm(min)}` : `At ${clock(i.at)}, ${hm(min)}`;
  return nowCard(i, `${when}${fits ? ', fits before class' : ''}`, live ? Math.max(5, Math.round((i.end - now) / 60000)) : undefined, state);
}

// Everything that counts as study, as { s, m }: timer sessions, checks, and Claude sessions.
const studied = (state) => [...studyLog(state).map((e) => ({ s: e.s, m: runMin(e) })), ...((state.data.sessions || {}).items || []).filter((s) => !s.mistake).map((s) => ({ s: s.at, m: s.min || 0 }))];
export const studyTotals = (state, now) => totals(studied(state), now);
// The study clock, first on Today. While it runs, ui.js writes the ticking numbers into [data-live], so the markup stays still.
function clockRow(state, now, pd, d) {
  const f = state.clock, t = studyTotals(state, now), up = t.week - t.before;
  const week = `${hm(t.week)} this week${pd.total ? pd.ok ? ' · all done' : ` · ${pd.n} of ${pd.total} done` : ''}`;
  const than = t.before >= 30 ? up ? `${hm(Math.abs(up))} ${up > 0 ? 'more' : 'less'} than last week by now` : 'Level with last week by now' : '';
  const sub = f ? `<span data-live="line">${esc(f.title || 'Studying')}</span>` : `<span>${esc(week)}</span>`;
  return `<div class="clk${f ? ' on' : ''}"><button class="rb" ${f ? 'data-clock="open" aria-label="Open the running timer"' : 'data-go="progress" aria-label="More study numbers"'}><b><em${f ? ' data-live="today"' : ''}>${hm(t.today)}</em> ${d.todo && d.min ? `of ${hm(t.today + d.min)}` : 'today'}</b>${sub}${than && !f ? `<span>${esc(than)}</span>` : ''}</button>
    <button class="act" data-clock="${f ? 'pause' : 'start'}"${f ? ' data-live="button"' : ''}>${f ? 'Pause' : 'Study'}</button></div>`;
}

const views = {
  home(state) {
    return finalsDoor(state) + views.homeBody(state);
  },

  homeBody(state) {
    const g = state.data.grades;
    const w = state.data.week;
    const a = state.data.agents;
    if (!g && !w) return empty('data');
    const done = agentDone(state);
    const now = state.now || Date.now();
    let html = '';

    if (w && Array.isArray(w.days) && w.days.length) {
      const { today, d } = dayOf(state, now);
      const overdue = (w.overdue || []).filter((t) => !done.includes(t.id));
      if (overdue.length) html += `<section class="sec alert"><div class="head"><h3>Overdue</h3><span>${overdue.length}</span></div><ul class="rows">${overdue.slice(0, 4).map((t) => dayRow({ kind: 'task', id: t.id, title: t.title }, state, done, { noTime: true, right: shortDay(t.due), min: 30 })).join('')}</ul></section>`;

      // The day: the one thing to do first, then what is left. When today is over, tomorrow.
      const over = !d.act && !d.rows.length && w.days[1];
      const rows = over ? w.days[1].items.filter((i) => i.kind !== 'meal') : d.rows;
      const next = d.todo && over ? orderAhead(w.days[1], orderOpt(state, done, now)) : d;
      const list = d.todo ? `${orderRows(over && next.act ? [next.act, ...next.todo] : next.todo, state, done, d.act ? 2 : 1)}${next.set.length ? `${next.todo.length || d.act || over ? '<div class="head sethead"><h3>At set times</h3></div>' : ''}${setRows(next.set, state, done)}` : ''}` : setRows(rows, state, done);
      const note = today.health ? `<p class="note1">${esc(today.health)}</p>` : '';
      const pd = perfectToday(state, now), past = d.past;
      html += `<section class="sec daylist">${clockRow(state, now, pd, d)}${over ? '<div class="head"><h3>Tomorrow</h3></div>' : ''}${d.act ? doNow(d, state, now) : ''}${note}
        ${rows.length ? list : d.act ? '' : '<p class="muted pad">Nothing scheduled.</p>'}
        ${past.length ? `<details class="fr past" data-k="past"><summary><span>Earlier today</span><em>${past.length}</em></summary>${setRows(past, state, done, !!d.todo)}</details>` : ''}</section>`;

      html += midCard(state, now);

      const todayKey = new Date(now - 6 * 3600e3).toISOString().slice(0, 10);
      const due = dueNext((w.todos || []).filter((t) => !done.includes(t.id)), todayKey);
      if (due.length) html += `<div class="dues n${due.length}">${due.map((x) => { const t = x.items[0]; return `<button data-go="week" style="--c:${COLORS[courseOf(t.title)] || 'var(--muted)'}"><b>${x.days === 0 ? 'Due today' : x.days === 1 ? 'Tomorrow' : esc(shortDay(x.key, x.days < 7))}</b><span>${esc(t.title)}${x.items.length > 1 ? `, ${x.items.length - 1} more` : ''}</span></button>`; }).join('')}</div>`;

      // Everything that can wait is one line each.
      let more = '';
      if (waiting((state.controls || {}).story, now) !== null) more += '<button class="fr go ready" data-story="open"><span>There\u2019s something for you</span><em>Open</em></button>';
      more += midAfter(state, now);
      const hl = healthLine(state.data.health, now);
      if (hl) more += `<button class="fr go" data-go="body"><span>Body</span><em>${esc(hl)}</em></button>`;
      const id = ideaOfDay(state);
      if (id && !id.gone) more += foldRow('idea', "Today's idea", '', `<h2>${esc(id.s.action)}</h2><p class="muted">${esc(id.s.data)}</p>
        <details class="mini" data-k="ideasrc"><summary>${esc(id.s.evidence)} evidence, source</summary><p class="muted">${esc(id.s.evidenceNote || '')}</p><a href="${esc(id.s.sourceUrl)}" target="_blank" rel="noopener">${esc(id.s.sourceTitle || 'Source')}</a></details>
        <div class="acts"><button class="act" data-idea="got" data-act="snooze" data-days="3650" data-id="${esc(id.s.id)}">Got it</button>${id.more ? '<button class="act ghost" data-idea="next">Next idea</button>' : ''}</div>`);
      more += foldRow('have', 'I have a few minutes', state.have ? `${state.have} min` : '', `<div class="chips">${[15, 30, 45, 60, 90].map((m) => `<button class="chip${state.have === m ? ' on' : ''}" data-have="${m}">${m} min</button>`).join('')}</div>
        ${state.have ? pickFor(state.have, state, done) : ''}`, !!state.have);
      if (state.clips) {
        const col = collection(state, state.clips, recordStreak(state, now));
        more += col.pending
          ? `<button class="fr go ready" data-drop="open"><span>${col.pending === 1 ? 'Supply drop ready' : 'Supply drops ready'}</span><em>${col.pending}</em></button>`
          : foldRow('drop', 'Next supply drop', col.today >= DROP_CAP ? 'Tomorrow' : '', `<p class="muted">${col.today >= DROP_CAP ? `All ${DROP_CAP} earned today. More tomorrow.` : 'Finish a timed block of 25+ min (half its plan or more), time 45+ min in one go, or ace a warm-up.'}</p>`);
      }
      // Ascent, the memory game: hold the line, or hold the footage above.
      const rec = (state.controls || {}).recall || {}, best = (rec.best || {})[rec.last || 'math100'], ascDue = dueCount((state.data.deck || {}).cards, rec.boxes, now);
      more += `<button class="fr go sky-mark" data-act="ascent" aria-label="Ascent, the memory game."><span>Ascent</span><em>${ascDue ? `${ascDue > 20 ? "20+" : ascDue} due` : best > 0 ? `${esc(fmtKm(best))}` : 'Memory game'}</em></button>`;
      html += `<section class="sec extras">${more}</section>`;
    }

    return html;
  },

  body(state) { return bodyPage(state.data.health, state.now || Date.now()); },

  grades(state) {
    const d = state.data.grades;
    if (!d || !Array.isArray(d.courses) || !d.courses.length) return empty('grades');
    const t = d.targets || {};
    const has = typeof d.termGpa === 'number';
    const sch = Number(t.scholarshipMin) || 3.5, goal = Number(d.target) || 3.6;
    const lo = has ? Math.min(3, Math.floor(d.termGpa * 2) / 2) : 3, hi = 4.0;   // U of A points top out at 4.0 (A+ = A)
    const X = (v) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
    const gauge = `<section class="sec"><div class="head"><h3>Term GPA against your targets</h3><span>${has ? (d.termGpa >= goal ? 'Above both' : d.termGpa >= sch ? 'Above scholarship only' : 'Below both') : ''}</span></div>
      <div class="gauge">${has ? `<span class="fill" style="width:${X(d.termGpa)}%"></span><i class="you" style="left:${X(d.termGpa)}%"><b>${d.termGpa.toFixed(2)}</b></i>` : ''}
        <i class="tick" style="left:${X(sch)}%"></i><i class="tick" style="left:${X(goal)}%"></i></div>
      <div class="gkey"><span><b>${esc(sch)}</b> scholarship</span><span><b>${esc(goal)}</b> co-op placement</span></div>
      <p class="muted">${esc(d.gpaNote || '')}</p>
      <details class="mini"><summary>What the targets mean</summary><p class="muted">${esc(t.placement || '')}</p><p class="muted">${esc(t.scholarship || '')}</p>
        ${t.qualifying ? `<p class="muted">${esc(t.qualifying)}</p>` : ''}${t.selection ? `<p class="muted">${esc(t.selection)}</p>` : ''}
        ${Array.isArray(d.winter) ? `<p class="muted">Winter 2027: ${esc(d.winter.map((w) => `${w}${(d.winterUnits || {})[w] ? ` (${d.winterUnits[w]} units${w === 'ENGG 160' ? ', credit only' : ''})` : ''}`).join(', '))}. Their marks join the GPA once the January syllabi give the grade weights.</p>` : ''}
        ${t.source ? `<p class="muted">Source: ${esc(t.source)}</p>` : ''}</details></section>`;
    const pl = placementOf(d), f2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
    const placement = pl ? `<section class="sec"><div class="head"><h3>Placement into second year</h3><span>${pl.paf >= goal ? 'On track for your target' : pl.paf >= (Number(t.coopMin) || 2.3) ? 'Co-op eligible, below your target' : pl.year >= (Number(t.qualifyMin) || 1.95) ? 'Qualifies, below co-op' : 'Below the qualifying line'}</span></div>
      <div class="pstats"><span><b>${f2(pl.year)}</b>Year GPA<em>need ${esc(t.qualifyMin || 1.95)} to qualify</em></span><span><b>${f2(pl.top8)}</b>Best 8 of ${pl.assumed ? 10 : (d.courses || []).filter((c) => c.letter).length}<em>${pl.dropped.length ? `drops ${esc(pl.dropped.join(', '))}` : 'all count so far'}</em></span><span><b>${f2(pl.paf)}</b>PAF<em>${pl.adj ? `−${f2(pl.adj)} for ${esc((37 - pl.attempted).toFixed(1))} units under 37` : 'full load, no cut'} · co-op ${esc(t.coopMin || 2.3)}</em></span></div>
      <p class="muted">${pl.assumed ? `Winter's ${pl.assumed} graded courses are assumed at your fall average (${f2(pl.favg)}) until they have marks. ` : ''}You attempt ${esc(pl.attempted.toFixed(1))} graded units, so keep every course: each unit you withdraw from under 37 costs 0.05 off the PAF (dropping MATH 101 would cost ${f2(Math.max(0, 37 - (pl.attempted - 3.5)) * 0.05 - pl.adj)}).</p></section>` : '';
    const spark = (c) => {
      const m = (c.marks || []).slice(-24);
      if (m.length < 3) return '';
      const lowest = Math.min(50, ...m.map((x) => x.p));
      const px = (i) => 4 + (i / (m.length - 1)) * 312, py = (v) => 46 - ((Math.min(100, v) - lowest) / (100 - lowest)) * 38;
      const line = m.map((x, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(x.p).toFixed(1)}`).join(' ');
      const last = m[m.length - 1];
      return `<svg class="spark" viewBox="0 0 320 54" role="img" aria-label="Your last ${m.length} marks in ${esc(c.code)}, oldest to newest. Latest: ${esc(last.p)}%">
        <path class="area" d="${line} L316,50 L4,50 Z"/><path class="ln" d="${line}"/><circle cx="${px(m.length - 1).toFixed(1)}" cy="${py(last.p).toFixed(1)}" r="3.5"/></svg>`;
    };
    const lev = leverage(d.courses);
    const ups = lev.filter((l) => l.up).sort((x, y) => y.up.gain / y.up.cost - x.up.gain / x.up.cost);
    const tight = [...lev].sort((x, y) => x.keep.room - y.keep.room)[0];
    const pct0 = (v) => `${Math.max(0, Math.round(v))}%`;
    const payoff = lev.length ? `<section class="sec pay"><div class="head"><h3>Where an hour pays most</h3><span></span></div>
      <p class="payline">${ups[0] ? `Best return: <b>${esc(ups[0].c.code)}</b>. ${pct0(ups[0].up.need)} on what is left lifts it to ${esc(ups[0].up.g)}, worth +${ups[0].up.gain.toFixed(2)} GPA.` : 'No course is within reach of the next letter on what is left.'}${tight ? ` Least room to slip: <b>${esc(tight.c.code)}</b>, which drops a letter below ${pct0(tight.keep.need)} on what is left.` : ''}</p>
      <ul class="lev">${lev.map((l) => `<li style="--c:${COLORS[l.c.code] || '#8b94a3'}"><span class="lc"><b>${esc(l.c.code)}</b><span class="sub">${esc(l.rest)}% of the course left · you average ${pct0(l.c.current)}${l.c.curved ? ' · estimate' : ''}</span></span>
        <span class="lv"><b>${l.up ? `${pct0(l.up.need)} → ${esc(l.up.g)}` : '4.0 already'}</b><span class="sub">${l.up ? `+${l.up.gain.toFixed(2)} GPA` : 'no GPA to gain above this'}</span></span>
        <span class="lv"><b>${pct0(l.keep.need)} keeps ${esc(l.base.grade)}</b><span class="sub">${l.keep.room >= 0 ? `${Math.round(l.keep.room)} point${Math.round(l.keep.room) === 1 ? '' : 's'} of room` : 'already below your average'}</span></span></li>`).join('')}</ul>
      <div class="head whead"><h3>What if</h3><span>Term GPA <b id="what-gpa" class="${has && d.termGpa >= goal ? 'good' : 'bad'}">${has ? d.termGpa.toFixed(2) : '–'}</b></span></div>
      <details class="mini all"><summary>Adjust every course</summary>
      ${lev.map((l) => `<div class="what" style="--c:${COLORS[l.c.code] || '#8b94a3'}"><span class="wc">${esc(l.c.code)}</span><input type="range" min="40" max="100" step="1" value="${Math.round(Math.min(100, Math.max(40, l.c.current)))}" data-what="${esc(l.c.code)}" aria-label="${esc(l.c.code)} average on remaining work"><span class="wv">${Math.round(l.c.current)}%</span><span class="wr">${l.base.final.toFixed(1)}% · ${esc(l.base.grade)}</span></div>`).join('')}</details></section>` : '';
    const landOpen = d.courses.filter(openCourse);
    const landing = landOpen.length ? `<section class="sec land" data-land="${esc(JSON.stringify({ courses: d.courses.filter((c) => typeof c.current === 'number' && Array.isArray(c.scale)).map((c) => ({ code: c.code, cur: c.current, gw: c.gradedWeight, u: c.units, sc: c.scale, c: COLORS[c.code] || '#a89a88' })), open: landOpen.map((c) => c.code), goal }))}"><div class="head"><h3>GPA landscape</h3><span></span></div></section>` : '';
    const g = d;
    let top = '';
    if (g && Array.isArray(g.courses)) {
      const has = typeof g.termGpa === 'number';
      top += `<section class="sec"><div class="head"><h3>Courses</h3><span>${has ? `Projected GPA ${g.termGpa.toFixed(2)}, target ${esc(g.target)}` : `Target ${esc(g.target)}`}</span></div>
        <div class="rings">${g.courses.map((c) => {
          const top = (c.needed || [])[0];
          return `<div class="ring" style="--c:${COLORS[c.code] || '#a89a88'}">
            <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="25" class="track"/><circle cx="32" cy="32" r="25" class="arc" pathLength="100" stroke-dasharray="${Math.round(c.current || 0)} 100" style="--v:${Math.round(c.current || 0)}" transform="rotate(-90 32 32)"/>
            <text x="32" y="36" text-anchor="middle"${c.current == null ? '' : ` data-count="${Math.round(c.current)}"`}>${c.current == null ? '–' : Math.round(c.current)}</text></svg>
            <span class="code">${esc(c.code.replace(' ', ' '))}</span><span class="sub">${c.current == null ? 'no marks' : top ? `${esc(top.grade)}: ${esc(top.final)}` : ''}</span></div>`;
        }).join('')}</div></section>`;
    }

    return payoff + top + `<div class="courses">` + d.courses.map((c) => {
      const extra = [(c.classNotes || []).map((n) => `<p class="small note">Class average, ${esc(n.date)}: ${esc(n.text)}</p>`).join(''),
        c.final ? `<p class="small">Final: ${esc(c.final.date)} at ${esc(c.final.start)}, ${esc(c.final.hours)} h, ${esc(c.final.place)}</p>` : '',
        c.scaleSource ? `<p class="muted">${esc(c.scaleSource)}</p>` : ''].join('');
      return `<details class="sec course2" data-k="c-${esc(c.code)}" style="--c:${COLORS[c.code] || '#8b94a3'}">
        <summary class="chead"><h2>${esc(c.code)}</h2><span class="cl">${c.letter ? `${c.curved ? 'about ' : ''}${esc(c.letter.grade)}` : ''}</span><div class="cnum ${tone(c.current)}">${c.current == null ? '–' : `<span data-count="${esc(c.current)}">${esc(c.current)}</span><small>%</small>`}</div></summary>
        <p class="muted">${esc(c.note || '')}${c.canvasCurrent != null ? `. Canvas shows ${esc(c.canvasCurrent)}%` : ''}</p>
        ${spark(c)}
        <div class="stack" aria-hidden="true">${(c.components || []).map((k) => `<span style="flex:${Number(k.weight) || 1}"><i style="width:${k.pct == null ? 0 : k.pct}%"></i></span>`).join('')}</div>
        <ul class="comp2">${(c.components || []).map((k) => {
          const typed = k.manual ? (((state.controls || {}).manual || {})[c.code] || {})[k.name] : undefined;
          const waiting = k.manual && typeof typed === 'number' && typed !== k.pct;
          return `<li><span>${esc(k.name)} <em>${esc(k.weight)}%</em><span class="sub">${waiting ? `${esc(typed)}% saved, counted at the next sync` : esc(k.detail)}${k.classMean != null ? ` · class average ${esc(k.classMean)}%` : ''}</span></span>
          ${k.manual ? `<span class="mark"><input type="number" inputmode="decimal" min="0" max="100" step="0.1" placeholder="%" value="${typeof typed === 'number' ? esc(typed) : ''}" aria-label="${esc(c.code)} ${esc(k.name)} percent"><button class="act" data-act="mark" data-course="${esc(c.code)}" data-name="${esc(k.name)}">Save</button></span>` : ''}
          <b>${pct(k.pct)}</b></li>`;
        }).join('')}</ul>
        ${Array.isArray(c.needed) && c.needed.length ? `<p class="label">Needed on ${esc(c.neededOn)}</p><div class="need">${c.needed.map((n) => `<span><b>${esc(n.grade)}</b>${esc(n.final)}</span>`).join('')}</div>` : ''}
        ${c.gate ? `<p class="warn small">${esc(c.gate)}</p>` : ''}
        <a class="act claude bank" href="https://claude.ai/new?q=${encodeURIComponent(`Mistake bank for StudyHub. Course: ${c.code}. I am attaching a photo of returned work that has ALREADY been marked. For each place I lost marks, name the topic and the exact error in one sentence, and explain the idea I got wrong. Do not redo or rewrite the work. Then log each mistake to StudyHub.`)}" target="_blank" rel="noopener">Log a returned test or quiz</a>
        ${extra ? `<details class="mini"><summary>Final exam, class averages, grade scale</summary>${extra}</details>` : ''}
      </details>`;
    }).join('') + '</div>' + gauge + placement + landing;
  },

  week(state) {
    const d = state.data.week;
    if (!d || !Array.isArray(d.days) || !d.days.length) return empty('week plan');
    const done = agentDone(state);
    const p = state.data.patterns;
    const st = state.data.status || {};
    const overdue = (d.overdue || []).filter((t) => !done.includes(t.id));
    const unplaced = d.unplaced || [];
    const hrs = (m) => (!m ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
    const wk = d.days.slice(0, 7);
    const loose = inOrder(state.controls), opt = orderOpt(state, done, state.now || Date.now());
    const dayCard = (day, n) => `
      <section class="sec day${day.weekend ? ' weekend' : ''}${n === 0 ? ' today' : ''}"><div class="dhead"><h2>${n === 0 ? 'Today' : esc(day.label)}</h2>
        <span>${[day.plannedMin ? hrs(day.plannedMin) : '', day.freeAfter && !loose ? `free after ${esc(day.freeAfter)}` : ''].filter(Boolean).join(' · ')}</span></div>
        ${(day.items || []).length ? loose ? orderRows(orderDay(day, opt), state, done) + setRows(day.items.filter((i) => i.kind !== 'meal' && !isWork(i)), state, done) : setRows(day.items.filter((i) => i.kind !== 'meal'), state, done) : '<p class="muted quiet">Nothing scheduled</p>'}
      </section>`;
    const alertList = (title, list) => `<section class="sec alert"><div class="head"><h3>${title}</h3><span>${list.length}</span></div><ul class="rows">${list.map((t) => dayRow({ kind: 'task', id: t.id, title: t.title }, state, done, { noTime: true, right: shortDay(t.due), min: 30 })).join('')}</ul></section>`;
    let top = '';
    const w = d;
    const cm = commitOf(state), nx = commitOf(state, 'nextCommit');
    const dayOf = (k) => new Date(k + 'T12:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    if (cm) top += `<section class="sec commit"><div class="head"><h3>This week's commitment</h3><span>${esc(dayOf(cm.week))} to ${esc(dayOf(cm.end))}</span></div>
      <div class="rbar"><span style="width:${cm.total ? Math.round((cm.n / cm.total) * 100) : 0}%"></span></div>
      <p class="rline"><b>${cm.n} of ${cm.total}</b> done. ${cm.n >= cm.total && cm.total ? 'Week complete.' : 'All done by Friday: a new clip.'}</p>
      <details class="mini" data-k="commit"><summary>${cm.total} item${cm.total === 1 ? '' : 's'}</summary><ul class="clist">${cm.items.map((x) => `<li class="${x.done ? 'ok' : ''}"><i></i><span>${esc(x.title)}</span></li>`).join('')}</ul></details>
      ${nx ? `<details class="mini"><summary>Next week is locked: ${nx.total} items</summary><ul class="clist">${nx.items.map((x) => `<li><i></i><span>${esc(x.title)}</span></li>`).join('')}</ul></details>` : ''}</section>`;
    top += '<!--grid-->';
    const todos = (d.todos || []).filter((t) => !(done.includes(t.id)));
    const todayKey = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
    if (todos.length) {
      const k = state.controls || {}, mine = {};
      for (const e of (k.focusLog || [])) if (e && e.i && e.m > 0) mine[e.i] = (mine[e.i] || 0) + e.m;
      top += `<section class="sec todos"><div class="head"><h3>To-dos</h3><span>${todos.length} open</span></div>
        <ul class="rows tlist${state.todoAll ? ' all' : ''}">${todos.map((t) => { const lg = Math.max(t.logged || 0, mine[t.id] || 0), left = Math.max(15, Math.round((t.est - lg) / 5) * 5);
          const shut = t.opens && t.opens > todayKey;
          return dayRow({ kind: 'task', id: t.id, title: t.title }, state, done, { noTime: true, right: shut ? `opens ${dayOf(t.opens)}` : t.due ? dayOf(t.due) : 'no date', min: left, fact: lg ? `${hm(lg)} logged of about ${hm(t.est)}` : `About ${hm(t.est)}${t.basis ? `. Your last ${t.basis.n} took ${t.basis.lo === t.basis.hi ? hm(t.basis.lo) : `${hm(t.basis.lo)} to ${hm(t.basis.hi)}`}` : ''}` }); }).join('')}</ul>
        ${todos.length > 6 && !state.todoAll ? `<button class="link" data-todos="all">Show all ${todos.length}</button>` : ''}</section>`;
    }
    top += midPlan(state, state.now || Date.now());
    if (w && Array.isArray(w.finals) && w.finals.length) {
      const first = w.finals[0].daysLeft;
      const span = Math.max(1, w.finals[w.finals.length - 1].daysLeft - first);
      const pos = (f) => 4 + ((f.daysLeft - first) / span) * 92;
      const day = (f, long) => new Date(f.date + 'T12:00:00Z').toLocaleDateString('en-CA', long ? { month: 'short', day: 'numeric', timeZone: 'UTC' } : { day: 'numeric', timeZone: 'UTC' });
      top += `<section class="sec"><div class="head"><h3>Finals</h3><span>First in ${esc(first)} days</span></div>
        <div class="timeline">${w.finals.map((f, i) => `<i style="left:${pos(f)}%;--c:${COLORS[f.code] || '#a89a88'}"></i><span style="left:${pos(f)}%">${esc(day(f, i === 0))}</span>`).join('')}</div>
        <p class="muted">${w.finals.map((f) => f.topics ? `${esc(f.code)}: ${esc(f.never)} of ${esc(f.topics)} topics not reviewed` : '').filter(Boolean).slice(0, 2).join('. ')}</p><button class="act" data-open="fmode">Enter Finals Mode</button> <button class="act ghost" data-open="finals">Topic checklist</button></section>`;
    }

    const selKey = wk.some((x) => x.key === state.planDay) ? state.planDay : wk[0].key;
    const sd = wk.find((x) => x.key === selKey), si = wk.indexOf(sd);
    const isDone = (i) => i.id && (done.includes(i.id) || done.reviewed[i.id] > 0), dueOn = (k) => (d.todos || []).filter((t) => t.due && t.due.slice(0, 10) === k && !done.includes(t.id)).slice(0, 3);
    const strip = `<div class="dstrip">${wk.map((x, n) => `<button class="ds${x.key === selKey ? ' on' : ''}${x.weekend ? ' we' : ''}" data-pday="${esc(x.key)}"><span>${n === 0 ? 'Today' : esc(x.label.slice(0, 3))}</span><b>${esc(x.label.replace(/^[A-Za-z]+, [A-Za-z]+ /, ''))}</b><i>${dueOn(x.key).map((t) => `<u style="--c:${COLORS[courseOf(t.title)] || 'var(--muted)'}"></u>`).join('')}</i></button>`).join('')}</div>`;
    // The day as classes and the free time between them: work sits in the stretch it is planned for.
    const work = loose ? orderDay(sd, opt) : [], fit = dayFit(loose ? { ...sd, items: (sd.items || []).filter((i) => !isWork(i)) } : sd, Date.now(), isDone, si === 0), gone = fit.segs.filter((x) => x.past && x.item.kind !== 'meal');
    const finished = (sd.items || []).filter((i) => (isWork(i) || i.kind === 'task') && isDone(i)), dueToday = (sd.items || []).filter((i) => i.kind === 'task' && !isDone(i));
    const undated = loose ? [] : (sd.items || []).filter((i) => !i.at && i.kind !== 'task');
    const rowsOf = (list) => setRows(list, state, done, loose);
    const body = fit.segs.filter((x) => !x.past).map((x) => x.gap
      ? x.items.length ? `<div class="slot"><p class="sh"><b>${clock(x.start)} to ${clock(x.end)}</b><span>${esc(hm(x.used))} of ${esc(hm(Math.max(x.free, x.used)))} used</span></p>${rowsOf(x.items)}</div>` : `<p class="gfree">${esc(hm(x.free))} free</p>`
      : x.item.kind === 'meal' ? `<p class="gmeal"><span>${clock(x.item.at)}</span>${esc(x.item.title)}</p>` : rowsOf([x.item])).join('');
    const grid = `<section class="sec planday">${strip}
      ${orderRows(work, state, done)}${loose && work.length ? '<div class="head sethead"><h3>At set times</h3></div>' : ''}
      ${undated.length || dueToday.length ? rowsOf([...dueToday, ...undated]) : ''}
      ${fit.earlier.length ? `<div class="slot late"><p class="sh"><b>Earlier, not done</b></p>${rowsOf(fit.earlier)}</div>` : ''}
      ${body}
      ${gone.length || finished.length ? `<details class="fr past" data-k="planpast"><summary><span>${si === 0 ? 'Earlier today' : 'Done'}</span><em>${gone.length + finished.length}</em></summary>${rowsOf([...gone.map((x) => x.item), ...finished])}</details>` : ''}
      <details class="fr" data-k="grid"><summary><span>Hour by hour</span><em></em></summary>${dayGrid(sd, state, done, si === 0, loose)}</details></section>`;
    return (overdue.length ? alertList('Overdue', overdue) : '') + (unplaced.length ? alertList(loose ? 'Not enough time before the deadline' : 'No free slot before the deadline', unplaced) : '')
      + top.replace('<!--grid-->', '').replace(/^/, () => grid)
      + (d.days.length > 7 ? `<details class="fold" data-k="later"><summary>Later: ${esc(d.days[7].label)} to ${esc(d.days[d.days.length - 1].label)}</summary>${d.days.slice(7).map((x) => dayCard(x, 9)).join('')}</details>` : '')
      ;
  },

  progress(state) {
    const now = state.now || Date.now();
    const p = state.data.patterns;
    const part = {};
    const at = attendStats(state);
    if (at.total) part.lectures = `<section class="sec attend"><div class="head"><h3>Lectures</h3><span>${at.week.n} of ${at.week.of} this week · best run ${at.best}</span></div>
      <div class="arow"><b class="big">${at.streak}</b><span>in a row</span><div class="adots">${at.recent.map((x) => `<i class="${x.v === 'n' ? 'no' : x.v === 'r' ? 'rec' : 'ok'}"></i>`).join('')}</div></div></section>`;
    const tq = torqueState(state, now), item = tqItem(tq.month);
    const moodWord = { full: 'fully charged', steady: 'steady', low: 'low on charge' }[tq.mood];
    part.torque = `<section class="sec tq-room"><div class="head"><h3>Torque</h3><span>${tq.pct}% · ${moodWord}</span></div>
      <div class="tq-host room" data-torque="room" role="img" aria-label="Torque's workshop"></div>
      <div class="tq-bat ${tq.mood}"><i style="width:${tq.pct}%"></i></div>
      <p class="tq-item">${tq.unlocked && inParcel(state, tq.month) ? `<b>${esc(item)}</b> earned. It comes to his workshop in a parcel.` : tq.unlocked ? `<b>${esc(item)}</b> earned. He puts it on when he feels playful or has little to do.` : `This month: <b>${esc(item)}</b> at ${esc(tq.total)} h of study. ${esc(tq.done)} h so far.`}</p></section>`;
    if (state.clips) {
      const col = collection(state, state.clips, recordStreak(state, now));
      const mine = state.clips.filter((x) => col.owned.has(x.id)).sort((a, b) => CLIP_TIERS[tierOf(b)].rank - CLIP_TIERS[tierOf(a)].rank);
      part.collection = `<section class="sec"><div class="head"><h3>Collection</h3><span>${mine.length} clips · ${col.shards} of 3 shards</span></div>
        ${col.pending ? `<button class="act" data-drop="open">Open ${col.pending === 1 ? 'your supply drop' : `${col.pending} supply drops`}</button>` : ''}
        <div class="coll${state.collAll ? ' all' : ''}">${col.shards && col.target ? (() => { const t = state.clips.find((x) => x.id === col.target) || {}; return `<span class="cc shard" style="--still:url(/media/${esc(t.id)}.jpg)"><span class="sh-g">${[1, 2, 3].map((k) => `<i class="${k <= col.shards ? 'on' : ''}"></i>`).join('')}</span><span>${esc(t.title)} · ${col.shards} of 3 shards</span></span>`; })() : ''}${mine.map((x) => `<button class="cc t-${tierOf(x)}" data-play="${esc(x.id)}" style="--still:url(/media/${esc(x.id)}.jpg)"><em>${esc(CLIP_TIERS[tierOf(x)].n)}</em><span>${esc(x.title)}</span></button>`).join('')}${col.locked.filter((x) => !(col.shards && x.id === col.target)).sort((a, b) => CLIP_TIERS[tierOf(b)].rank - CLIP_TIERS[tierOf(a)].rank).map((x) => `<span class="cc locked t-${tierOf(x)}"><span>${esc(CLIP_TIERS[tierOf(x)].n)}</span></span>`).join('')}</div>
        ${mine.length + col.locked.length > 6 && !state.collAll ? `<button class="link" data-coll="all">Show all ${mine.length + col.locked.length}</button>` : ''}</section>`;
    }
    const week7 = Date.now() - 7 * 86400e3;
    const c = state.controls || {};
    const finished = Object.values(c.reviewed || {}).filter((ms) => ms > week7).length + (c.doneLog || []).filter((ms) => ms > week7).length + (c.doneTasks || []).length;
    const fs = focusStats(state, now);
    const top = Math.max(60, ...fs.days.map((d) => d.min));
    const hours = Math.round(fs.weekMin / 6) / 10;
    const pr = premiere(fs);
    part.streak = `<section class="sec"><div class="head"><h3>Streak and focus</h3><span>Last 7 days</span></div>
      ${fs.cracked ? `<p class="crack">Streak cracked: yesterday had no finished block. ${fs.todayDone ? 'One more block today repairs it.' : 'Two finished blocks today repair it.'}</p>` : ''}
      <div class="stats3"><div><b data-count="${fs.streak}">${fs.streak}</b><span>day streak</span></div><div><b data-count="${hours}">${hours}</b><span>hours, last 7 days</span></div><div><b data-count="${finished}">${finished}</b><span>finished</span></div></div>
      <div class="days7">${fs.days.map((d, n) => `<span class="${d.done ? 'hit' : d.rest ? 'rest' : ''}${n === 6 ? ' now' : ''}${((state.controls || {}).perfect || {})[d.k] ? ' perfect' : ''}" style="--i:${n}"><i style="height:${d.rest ? 0 : Math.max(d.done ? 12 : 0, Math.round((d.min / top) * 100))}%"></i><em>${d.rest ? 'rest' : esc(d.label)}</em></span>`).join('')}</div>
      <p class="muted">Friday film: ${pr.ok ? 'earned, 5 of 7 lit' : `${pr.n} of 5 days lit`}. Gold rim: a perfect day.</p>
      <button class="act" data-act="rest" data-id="${fs.today}" data-on="${fs.restToday ? '1' : ''}">${fs.restToday ? 'Undo rest day' : 'Make today a rest day'}</button></section>`;
    const pb = personalBests(state, now), pcc = perfectChain(state, now);
    part.bests = `<section class="sec"><div class="head"><h3>Personal bests</h3><span>You against you</span></div>
      <div class="stats3 pbs"><div><b>${pb.run ? esc(hm(pb.run)) : '–'}</b><span>longest focus run</span></div><div><b>${pb.day ? esc(hm(pb.day)) : '–'}</b><span>biggest day</span></div><div><b>${pb.week ? esc(hm(pb.week)) : '–'}</b><span>best week (Sat–Fri)</span></div><div><b>${pb.chain}</b><span>perfect days in a row${pcc.run ? ` · now ${pcc.run}` : ''}</span></div></div></section>`;
    part.ready = readinessHtml(state, now);
    part.stats = `<section class="sec statsec">${statsHtml(state)}</section>`;
    const pat = (p && p.overall ? `<details class="fold"><summary>Hand-in timing: ${esc(p.overall.late)} late of ${esc(p.overall.count)}</summary><div class="card">

        <p class="muted">Median ${esc(p.overall.medianMarginH)} h before the deadline · ${esc(p.lateNight || 0)} sent between midnight and 5 am</p>
        <ul class="comp">${(p.byCourse || []).map((c) => `<li><span>${esc(c.course)}<span class="sub">${esc(c.late)} late · ${esc(c.lastHour)} in the last hour · ${esc(c.count)} total</span></span>
          <span class="cbar bad"><span style="width:${c.count ? Math.round(((c.late + c.lastHour) / c.count) * 100) : 0}%"></span></span><b>${esc(c.medianMarginH)} h</b></li>`).join('')}</ul>
      </div></details>` : '');
    part.how = `<details class="fold" data-k="how"><summary>How it works</summary><div class="card"><ul class="rules">
      <li><b>Streak</b><span class="sub">A day counts with one finished block or a logged Claude session. Rest days keep it. A missed day is repaired by two finished blocks the next day, once a week.</span></li>
      <li><b>Supply drops</b><span class="sub">A timed block finished at 25+ min and half its plan, any timed session of 45+ min, a warm-up with every answer right, or an unaided Claude session of 30 min. Up to ${DROP_CAP} a day. In Finals Mode: every full hour of work in a day. Outside the daily limit: a timed run filed, every mark of a mock secured and each exam written (those two always hold top-tier footage). Inside: a look ahead, a footage fact, a shard (three complete a clip), a field report on your own study, or, rarely, new footage. Watch the light before you open it.</span></li>
      <li><b>Footage tiers</b><span class="sub">By how cinematic a clip is: Reel, Scene, Feature, and the rare Legendary Cut. A new clip is a Reel 60% of the time, a Scene 28%, a Feature 10%, a Legendary Cut 2%. Ten clips in a row without a Feature or better and the next one is at least a Feature. Legendary Cuts come round now and then on Today, not every time.</span></li>
      <li><b>Mission</b><span class="sub">The month's target is the hours your plan schedules. Timed study and Claude sessions count; a run at most 1.5× its plan, a day at most 5 h.</span></li>
      <li><b>Week</b><span class="sub">Saturday to Friday. Friday 20:00 locks the coming week. Every item done earns a new clip. The week film plays Friday at 20:00 when 5 of 7 days counted.</span></li>
      <li><b>Mastery</b><span class="sub">Bronze: reviewed. Silver: one clean check. Gold: two, on different days. Red: an open error.</span></li>
    </ul></div></details>`;
    if (watched((state.controls || {}).story) > 1) part.notes = '<section class="sec"><button class="fr go" data-story="notes"><span>Build notes</span><em>The engineering behind each part</em></button></section>';
    return ['streak', 'ready', 'stats', 'lectures', 'notes', 'bests', 'torque', 'collection'].map((k) => part[k] || '').join('') + pat + part.how;
  },
};

export function renderTab(tab, state) { return (views[tab] || views.home)(state); }
export function lastSync(tab, state) {
  // Today: the sync itself (about hourly). Other tabs: the data they show, and grades only come in twice a day.
  const key = tab === 'progress' ? 'grades' : tab === 'body' ? 'health' : tab;
  const d = tab === 'home' ? state.data.status || state.data.grades : state.data[key];
  return when(d && d.updatedAt);
}

// Field reports: a rare supply-drop item, one real number about his own study so far.
export function intelFacts(state, now) {
  const c = state.controls || {}, out = [];
  const key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  const month = key(now).slice(0, 7), log = studyLog(state).filter((e) => key(e.s).slice(0, 7) === month);
  const sess = ((state.data.sessions || {}).items || []).filter((x) => !x.mistake && key(x.at).slice(0, 7) === month);
  const h = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
  const mins = log.reduce((t, e) => t + runMin(e), 0) + sess.reduce((t, s) => t + Math.min(s.min || 0, 120), 0);
  const monthName = new Date(now - 6 * 3600e3).toLocaleDateString('en-CA', { month: 'long', timeZone: 'UTC' });
  if (mins >= 60) {
    const long = log.filter((e) => !e.auto).sort((a, b) => b.m - a.m)[0];
    out.push({ big: `${Math.round(mins / 6) / 10} h`, t: `studied so far in ${monthName}`, s: long ? `Longest single block: ${long.m} min${long.t ? ` on ${long.t}` : ''}.` : `${log.length} timed blocks.` });
  }
  const byC = {};
  for (const e of log) if (e.c) byC[e.c] = (byC[e.c] || 0) + runMin(e);
  for (const s of sess) if (s.course) byC[s.course] = (byC[s.course] || 0) + Math.min(s.min || 0, 120);
  const cs = Object.entries(byC).sort((a, b) => b[1] - a[1]);
  if (cs.length >= 2 && cs[0][1] >= 60) out.push({ big: cs[0][0], t: `has had the most of your time in ${monthName}`, s: `${h(cs[0][1])} on it. ${cs[cs.length - 1][0]} has had ${h(cs[cs.length - 1][1])}.` });
  const lq = Object.entries(c.quiz || {}).filter(([, q]) => q && q.l && q.q !== undefined);
  const qs = lq.filter(([k]) => !/-p\d+$/.test(k));
  if (qs.length >= 4) { const r = qs.filter(([, q]) => q.ok).length; out.push({ big: `${Math.round((r / qs.length) * 100)}%`, t: 'of lecture-check questions answered right', s: `${r} of ${qs.length} so far.${lq.length > qs.length ? ` Practice problems missed: ${lq.length - qs.length}.` : ''}` }); }
  const byHour = Array(24).fill(0);
  for (const e of log.filter((x) => !x.auto)) byHour[new Date(e.s - 6 * 3600e3).getUTCHours()] += runMin(e);
  const tot = byHour.reduce((a, b) => a + b, 0), hr = byHour.indexOf(Math.max(...byHour));
  if (tot >= 180) out.push({ big: `${String(hr).padStart(2, '0')}:00`, t: 'is your strongest hour', s: `${Math.round((byHour[hr] / tot) * 100)}% of your timed minutes this month started between ${hr}:00 and ${hr + 1}:00.` });
  const at = attendStats(state);
  if (at.total >= 3) out.push({ big: `${at.streak}`, t: at.streak === 1 ? 'lecture in a row' : 'lectures in a row', s: `Best run so far: ${at.best}. ${at.attended} of ${at.total} logged lectures attended.` });
  const fs = focusStats(state, now), h7 = Math.round(fs.weekMin / 6) / 10;
  if (fs.weekMin >= 60) out.push({ big: `${h7} h`, t: 'studied in the last 7 days', s: 'Engineering students report about 19 h a week of study outside class (NSSE). That is the bar the planner aims near.' });
  if (fs.streak >= 3) out.push({ big: `${fs.streak}`, t: 'days in a row with finished work', s: 'Streaks keep the spacing effect working: short daily contact beats one long session.' });
  const dayMin = {};
  for (const e of log) dayMin[key(e.s)] = (dayMin[key(e.s)] || 0) + runMin(e);
  const best = Object.entries(dayMin).sort((a, b) => b[1] - a[1])[0];
  if (best && best[1] >= 90) out.push({ big: h(best[1]), t: `your biggest day in ${monthName}`, s: new Date(Date.parse(best[0] + 'T12:00:00Z')).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }) + '.' });
  const rev = Object.values(c.reviewed || {}).filter((x) => x > 0).length;
  if (rev >= 3) out.push({ big: `${rev}`, t: 'topics reviewed', s: 'Each one is a topic you went back to after it was taught, the part most students skip.' });
  return out;
}

// ---------------------------------------------------------------- Torque: charge, mood, monthly item, what he says
// Charge: study over the last 3 full days plus today so far, against the plan for those days. Rest days (nothing
// planned) don't count against him. Full 70%+, steady 35-70%, low under 35%.
// A month without an item of its own keeps the newest one.
const tqItem = (month) => TQ_ITEMS[Object.keys(TQ_ITEMS).filter((k) => k <= month).sort().pop() || '2026-11'];
const TQ_ITEMS = { '2026-11': 'Climber\'s polka-dot cap', '2026-12': 'Wool toque with a pom-pom', '2027-01': 'Rubber duck in a hard hat', '2027-02': 'Hockey helmet', '2027-03': 'Ciele running cap', '2027-04': 'ABUS GameChanger helmet' };
// Perfect day: every block, review and check planned for today is done. Today's status comes from the plan; past days
// from controls.perfect, which the app stamps the moment a day becomes perfect. Rest days are skipped, never break it.
export function perfectToday(state, now) {
  const d0 = ((state.data.week || {}).days || [])[0], done = agentDone(state);
  const key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  if (!d0 || d0.key !== key(now)) return { key: key(now), n: 0, total: 0, ok: false };
  const items = d0.items.filter((i) => ['block', 'review', 'study', 'prelab'].includes(i.kind) && i.id);
  const n = items.filter((i) => done.includes(i.id) || done.reviewed[i.id] > 0).length;
  return { key: key(now), n, total: items.length, ok: items.length > 0 && n === items.length };
}
export function perfectChain(state, now) {
  const c = state.controls || {}, p = c.perfect || {}, key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  const planned = (state.data.week && state.data.week.plannedByDay) || {};
  const pt = perfectToday(state, now);
  let run = 0, best = 0, cur = 0;
  for (let n = 0; n < 120; n++) {
    const k = key(now - n * 86400e3);
    if (p[k] || (n === 0 && pt.ok)) { run += 1; continue; }
    if (n === 0 || (c.rest || {})[k] || planned[k] === 0) continue;
    break;
  }
  const keys = Object.keys(p).sort();   // best ever, from the stamped days
  for (let i = 0; i < keys.length; i++) { cur = i && (Date.parse(keys[i]) - Date.parse(keys[i - 1])) <= 86400e3 * 1.5 ? cur + 1 : 1; best = Math.max(best, cur); }
  return { run, best: Math.max(best, run), today: pt };
}
// Personal bests: against yourself only.
export function personalBests(state, now) {
  const log = studyLog(state), key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  const byDay = {}, byWeek = {};
  let run = 0;
  for (const e of log) {
    if (e.m > run && e.m <= 240) run = e.m;
    const k = key(e.s); byDay[k] = (byDay[k] || 0) + e.m;
    const d = new Date(Date.parse(k + 'T12:00:00Z')), sat = new Date(d.getTime() - ((d.getUTCDay() + 1) % 7) * 86400e3).toISOString().slice(0, 10);
    byWeek[sat] = (byWeek[sat] || 0) + e.m;
  }
  const max = (o) => Object.values(o).reduce((a, b) => Math.max(a, b), 0);
  return { run, day: max(byDay), week: max(byWeek), chain: perfectChain(state, now).best };
}
// Final readiness: one score per final from its taught topics, and the three weakest topics to work on next.
// Topic score: open error 0.1, never tested 0, worked on with help 0.4, reviewed 0.6 / one clean check 0.8 / two 1.0,
// minus 0.03 a day after a week untouched (never below 0.4). The final's readiness is the average.
export function readinessOf(state, now) {
  const done = agentDone(state), c = state.controls || {};
  return (((state.data.week || {}).finals) || []).filter((f) => (f.map || []).length).map((f) => {
    const topics = f.map.map((m0) => {
      const m = done.reviewed[m0.id] > 0 && m0.state !== 'ready' && m0.state !== 'error' ? { ...m0, state: 'ready' } : m0;
      const lv = mastery(state, m);
      const touched = Math.max(m.last || 0, done.reviewed[m.id] || 0, ...Object.values(c.quiz || {}).filter((q) => q && q.k === m.id).map((q) => q.at || 0));
      let sc = { red: 0.1, grey: 0, help: 0.4, bronze: 0.6, silver: 0.8, gold: 1 }[lv] ?? 0;
      const idle = touched ? (now - touched) / 86400e3 - 7 : 0;
      if (sc >= 0.6 && idle > 0) sc = Math.max(0.4, sc - idle * 0.03);
      return { ...m, lv, sc, touched };
    });
    const pct = Math.round((topics.reduce((t, x) => t + x.sc, 0) / topics.length) * 100);
    const weak = [...topics].sort((x, y) => x.sc - y.sc || x.touched - y.touched).slice(0, 3);
    return { code: f.code, date: f.date, daysLeft: f.daysLeft, pct, topics, weak };
  });
}
function readinessHtml(state, now) {
  const rs = readinessOf(state, now);
  if (!rs.length) return '';
  const why = (t) => t.lv === 'red' ? `Open error: ${t.err || 'answer it cleanly'}` : t.lv === 'grey' ? 'Never tested' : t.lv === 'help' ? 'Done with help, now without' : t.touched ? `Last touched ${Math.max(1, Math.round((now - t.touched) / 86400e3))} d ago` : 'Not reviewed yet';
  return `<section class="sec"><div class="head"><h3>Final readiness</h3><span>Weakest first</span></div>${rs.map((r) => `
    <div class="rcard" style="--c:${COLORS[r.code] || '#f0b45a'}"><div class="rtop"><b>${esc(r.code)}</b><span>${r.daysLeft === 0 ? 'today' : `in ${r.daysLeft} d`}</span><em data-ready="${esc(r.code)}" data-pct="${r.pct}">${r.pct}%</em></div>
      <div class="rbar"><span data-fill="${r.pct}" style="width:${r.pct}%"></span></div>
      <ul class="weak">${r.weak.map((t) => `<li class="lv-${t.lv}"><span class="nb"><b>${esc(t.t)}</b><span class="sub">${esc(why(t))}</span></span>${startBtn({ id: t.id, title: `Review: ${r.code} · ${t.t}` }, 25, 'Review')}</li>`).join('')}</ul>
      <details class="mini"><summary>All ${r.topics.length} topics</summary><div class="chips2">${r.topics.map((t) => `<span class="mc ${t.lv}" title="${esc(t.t)}">${esc(t.t)}</span>`).join('')}</div></details></div>`).join('')}</section>`;
}
export function torqueState(state, now) {
  const key = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
  const done = {};
  for (const e of studyLog(state)) if (e && e.s > now - 19 * 86400e3) done[key(e.s)] = (done[key(e.s)] || 0) + runMin(e);
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake && s.at > now - 19 * 86400e3) done[key(s.at)] = (done[key(s.at)] || 0) + Math.min(s.min || 0, 120);
  const w = state.data.week || {}, plan = { ...(w.plannedMinByDay || {}) };
  for (const d of (w.days || [])) if (d.key && plan[d.key] == null) plan[d.key] = d.plannedMin || 0;
  const hour = new Date(now - 6 * 3600e3).getUTCHours() + new Date(now - 6 * 3600e3).getUTCMinutes() / 60;
  // A day off (nothing planned, or marked as rest) holds the charge where the last working day left it, never low.
  // Study on a day off can still raise it.
  const restOn = (state.controls || {}).rest || {}, off = (k) => !!restOn[k] || !(Number(plan[k] || 0) > 0);
  let from = 0; while (from <= 14 && off(key(now - from * 86400e3))) from++;
  let got = 0, want = 0;
  for (let i = from; i <= from + 3 && from <= 14; i++) {
    const k = key(now - i * 86400e3), p = Number(plan[k] || 0), d = done[k] || 0;
    if (i === 0) { const frac = Math.max(0, Math.min(1, (hour - 8) / 14)); want += p * frac; got += Math.min(d, p * frac + d); continue; }
    if (off(k)) continue;
    want += p; got += d;
  }
  let charge = want >= 30 ? Math.max(0, Math.min(1, got / want)) : Math.max(0.35, Math.min(1, got / 120));
  if (from > 0) charge = Math.min(1, Math.max(charge, 0.5, (done[key(now)] || 0) / 120));
  const mood = charge >= 0.7 ? 'full' : charge >= 0.35 ? 'steady' : 'low';
  const today = (w.days || [])[0] || {}, next = (w.days || [])[1] || {};
  const examRe = /\b(quiz|exam|midterm|final|test)\b/i;
  const exam = [...(today.items || []), ...(next.items || [])].find((i) => examRe.test(i.title || '') && !(i.done));
  const month = key(now).slice(0, 7), bp = buildProgress(state, now);
  return { item: tqItem(month), charge, pct: Math.round(charge * 100), mood, night: hour >= 23 || hour < 7, exam: !!exam, month, unlocked: bp.p >= 1 || !!((((state.controls || {}).tq || {}).won) || {})[month], done: bp.done, total: bp.total, p: bp.p };
}
function examToday(state) {
  const today = ((state.data.week || {}).days || [])[0] || {}, finals = (state.data.week || {}).finals || [];
  return finals.some((f) => f.daysLeft === 0) || (today.items || []).some((i) => /\b(exam|midterm|final|test)\b/i.test(i.title || ''));
}
// How worn he is, 0 to 1, paced over the whole term: factory-new on the first day of class, fully worn at the last exam.
// Every week holds an equal share of the marks. Half of a share comes with the days, the other half with that week's study, all of it at 15 h.
// So a big week shows, but no amount of study can wear him out early. It only ever grows.
export const WEAR_WEEK_H = 15;
export function torqueWear(state, now) {
  const start = Date.parse(`${TERM.start}T06:00:00Z`), end = Date.parse(`${TERM.end}T06:00:00Z`) + 86400e3, weeks = (end - start) / (7 * 86400e3);
  if (now <= start) return 0;
  const by = {}, add = (at, min) => { if (at >= start && at < end) { const w = Math.floor((at - start) / (7 * 86400e3)); by[w] = (by[w] || 0) + min; } };
  for (const e of studyLog(state)) add(e.s, runMin(e));
  for (const s of ((state.data.sessions || {}).items || [])) if (!s.mistake) add(s.at, Math.min(s.min || 0, 120));
  const share = (w) => Math.min(1, weeks - w), study = Object.entries(by).reduce((t, [w, m]) => t + share(Number(w)) * Math.min(1, m / 60 / WEAR_WEEK_H), 0) / weeks;
  return Math.min(1, 0.5 * Math.min(1, (now - start) / (end - start)) + 0.5 * study);
}
// The neglected-course warning (neglect.js), or null. Never on an exam day. scene: what his close-up needs (torque-close.js).
export function torqueNeglect(state, now, again = false) {
  const n = state.gotControls && state.data.week && !examToday(state) ? neglected(state, studyLog(state), now, again) : null;
  if (!n) return null;
  const days = state.data.week.days || [], slot = freeSlot(days, now), day = slot ? days.findIndex((d) => d.key === voiceDay(slot.at)) : -1;
  const when = day === 0 ? 'today' : day === 1 ? 'tomorrow' : day > 1 ? String(days[day].label || '').split(',')[0] : '';
  const button = slot ? inOrder(state.controls) ? `Add 45 min ${when}` : `Book 45 min ${when} at ${tqClock(slot.at)}` : 'Add a study block';
  const scene = { ...n, span: n.min ? tqSpan(n.min) : '0 min', color: COLORS[n.code] || '#cf9f50', other: n.than && { name: n.than.code || 'your plan', span: tqSpan(n.than.min), color: COLORS[n.than.code] || '#cbbfae' } };
  return { key: `neglect:${n.code}`, code: n.code, text: n.text, scene, act: `<button class="act start" data-tqn="add" data-course="${esc(n.code)}">${esc(button)}</button>`, emote: 'worried' };
}
// The find or joke he has ready (voice.js), or null. No jokes on an exam day or the day a mark under 70% lands.
export function torqueVoice(state, now, asked = false) {
  if (!state.gotControls) return null;
  const exam = examToday(state);
  const bad = (((state.data.alerts || {}).items) || []).some((a) => a.tag === 'grade' && voiceDay(a.at) === voiceDay(now) && /Below 70%/.test(a.detail || ''));
  return pickVoice((state.data.torque || {}).items, (state.controls || {}).tqSaid, now, { asked, quiet: exam || bad });
}
export function voiceButtons(v) {
  return `<button class="act" data-tqv="good" data-id="${esc(v.id)}">Good one</button><button class="act" data-tqv="knew" data-id="${esc(v.id)}">Knew that</button>${v.url ? `<a class="act" href="${esc(v.url)}" target="_blank" rel="noopener">Source</a>` : ''}`;
}

// ---------------------------------------------------------------- Torque on the page: what is worth saying here, and the one thing to do
// Everything comes from the plan, marks and topics already on screen. A line has a key so the app says it once,
// then stays quiet about it for a few hours. act is a button (or ''), emote a pose that fits the news.
const tqHrs = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const tqClock = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT+6', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
const tqShort = (t, n = 34) => { const s = String(t || '').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
function tqToday(state, now) {
  const w = state.data.week || {}, today = (w.days || [])[0] || { items: [] }, done = agentDone(state);
  const isDone = (i) => i.id && (done.includes(i.id) || done.reviewed[i.id] > 0);
  const open = (today.items || []).filter((i) => (i.kind === 'block' || i.kind === 'review') && i.id && !isDone(i) && (i.end || i.at || now + 1) > now).sort((a, b) => (a.at || 0) - (b.at || 0));
  // In order: nothing is "on now", there is only the top of the list.
  const top = inOrder(state.controls) ? orderDay(today, orderOpt(state, done, now)).find((i) => i.id && !i.wait) : null, loose = inOrder(state.controls);
  const live = loose ? null : open.find((i) => i.at && i.at <= now);
  const next = loose ? null : open.find((i) => i.at && i.at > now);
  const overdue = (w.overdue || []).filter((t) => t.id && !done.includes(t.id));
  const soon = ((w.days || []).slice(0, 2).flatMap((d) => d.items || [])).filter((i) => i.kind === 'task' && i.id && !isDone(i) && i.at && i.at > now && i.at - now < 24 * 3600e3).sort((a, b) => a.at - b.at);
  return { w, open, live, next, top, overdue, soon };
}
function tqHeavy(w) {
  const days = (w.days || []).slice(0, 7), busy = days.filter((d) => d.plannedMin > 0);
  if (!busy.length) return null;
  const avg = busy.reduce((t, d) => t + d.plannedMin, 0) / busy.length, top = [...busy].sort((a, b) => b.plannedMin - a.plannedMin)[0];
  if (top.plannedMin < 300 && !(top.plannedMin >= 180 && top.plannedMin >= avg * 1.6)) return null;
  const i = days.indexOf(top), light = days.slice(0, i).filter((d) => d.plannedMin < avg).sort((a, b) => a.plannedMin - b.plannedMin)[0];
  return { day: top, light, i };
}
const dayWord = (d, i) => (i === 0 ? 'Today' : String(d.label || '').split(',')[0] || 'That day');
export function torqueFlags(state, now) {
  const hour = new Date(now - 6 * 3600e3).getUTCHours() + new Date(now - 6 * 3600e3).getUTCMinutes() / 60;
  const T = tqToday(state, now), finals = ((state.data.week || {}).finals || []);
  return {
    tired: hour >= 22.5 || hour < 5,
    excited: perfectChain(state, now).run >= 2 || focusStats(state, now).streak >= 3,
    worried: T.overdue.length > 0 || T.soon.length > 0 || finals.some((f) => f.daysLeft != null && f.daysLeft <= 2 && f.daysLeft >= 0),
  };
}
// Hats from January 2027 on come to his workshop in a parcel (torque-parcel.js): he owns one once he has unpacked it, which is
// written down as controls.tq.opened, month to time. Older hats were his before there were parcels.
const FIRST_PARCEL = '2027-01', openedAt = (state, m) => Number(((((state.controls || {}).tq || {}).opened) || {})[m]) || 0;
const justOpened = (state, now, m) => { const at = openedAt(state, m); return at > 0 && now >= at && now - at < 45 * 60e3; };
export const inParcel = (state, m) => m >= FIRST_PARCEL && !openedAt(state, m);
// The parcel to deliver now, or ''. won: the months whose hat is earned, oldest first. One at a time, never two in a row.
export function parcelDue(state, now, won) {
  if (state.debug && state.debug.parcel && inParcel(state, state.debug.parcel)) return state.debug.parcel;
  return won.some((m) => justOpened(state, now, m)) ? '' : won.find((m) => inParcel(state, m)) || '';
}
// Which of his earned hats he has on right now, or ''. Only now and then: when he is bored (an hour or less left to do today) or
// playful (well charged), never at night, before an exam, on a low charge, or with something overdue or due soon. Decided once per
// 45 minutes, so a hat stays on for a while. hats: the months whose hat he owns, oldest first; the newest comes up most.
export function torqueHat(state, now, hats, ts = torqueState(state, now)) {
  if (state.debug && state.debug.hat != null) return state.debug.hat;
  const fresh = hats.find((m) => justOpened(state, now, m)); if (fresh && !ts.night) return fresh;   // he has only just unpacked it
  const day = ((state.data.week || {}).days || [])[0];
  if (!hats.length || !day || day.key !== new Date(now - 6 * 3600e3).toISOString().slice(0, 10)) return '';
  if (ts.night || ts.exam || ts.mood === 'low' || torqueFlags(state, now).worried) return '';
  const left = sumLeft(orderDay(day, orderOpt(state, agentDone(state), now)));
  const slot = Math.floor(now / (45 * 60e3)), roll = (k) => { const x = Math.sin(slot * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  if (roll(1) >= (left <= 60 ? 0.4 : ts.mood === 'full' ? 0.2 : 0)) return '';
  return roll(2) < 0.5 ? hats[hats.length - 1] : hats[Math.floor(roll(3) * hats.length)];
}
export function torqueTalk(state, now, tab, mem = {}) {
  if (!state.data.week) return null;
  const T = tqToday(state, now);
  if (tab === 'home') {
    if (T.overdue.length) { const o = T.overdue[0]; return { key: `od:${o.id}`, text: `${tqShort(o.title)} is overdue. Clearing it first takes the weight off.`, act: startBtn({ id: o.id, title: o.title }, 30, 'Start on it'), emote: 'worried' }; }
    if (T.live) { const left = Math.max(5, Math.round((T.live.end - now) / 60000)); return { key: `live:${T.live.id}`, text: `${tqShort(T.live.title)} is on now. ${left} min left in the slot.`, act: startBtn(T.live, left, 'Start it'), emote: 'nod' }; }
    if (T.soon.length && T.soon[0].at - now < 12 * 3600e3) { const s = T.soon[0]; return { key: `due:${s.id}`, text: `${tqShort(s.title)} is due at ${tqClock(s.at)}.`, act: '', emote: 'worried' }; }
    if (T.next && T.next.at - now < 3 * 3600e3) return { key: `next:${T.next.id}`, text: `Next up: ${tqShort(T.next.title)} at ${tqClock(T.next.at)}.`, act: startBtn(T.next, undefined, 'Start early'), emote: 'wave' };
    if (T.top) return { key: `next:${T.top.id}`, text: `First on your list: ${tqShort(T.top.title)}, ${tqHrs(T.top.left)}${T.top.why ? `, ${T.top.why}` : ''}.`, act: startBtn(T.top, T.top.left, 'Start it'), emote: 'wave' };
    const pd = perfectToday(state, now);
    if (pd.ok) return { key: `perfect:${pd.key}`, text: `All ${pd.total} planned today are done. The rest of the day is yours.`, act: '', emote: 'excited' };
    if (state.holiday) return { key: `xmas:${new Date(now - 6 * 3600e3).toISOString().slice(0, 10)}`, text: holidayLine(now), act: '', emote: 'wave' };
    return null;
  }
  if (tab === 'week') {
    const un = (T.w.unplaced || []).length;
    if (un) return { key: `unplaced:${un}`, text: `${un} ${un === 1 ? 'task has' : 'tasks have'} no free slot before ${un === 1 ? 'it is' : 'they are'} due. They are listed below the plan.`, act: '', emote: 'worried' };
    const h = tqHeavy(T.w);
    if (h) return { key: `heavy:${h.day.key}`, text: `${dayWord(h.day, h.i)} is heavy: ${tqHrs(h.day.plannedMin)} planned.${h.light ? ` Starting a block early on ${dayWord(h.light, (T.w.days || []).indexOf(h.light))} would even it out.` : ''}`, act: `<button class="act start" data-pday="${esc(h.day.key)}">Show ${esc(dayWord(h.day, h.i))}</button>`, emote: 'shrug' };
    return null;
  }
  if (tab === 'grades') {
    const g = (((state.data.alerts || {}).items) || []).filter((a) => a.tag === 'grade' && a.at > (mem.gradeSeen || 0)).sort((a, b) => b.at - a.at)[0];
    if (g) return { key: `grade:${g.at}`, text: `New mark in: ${tqShort(g.body, 60)}.`, act: '', emote: /Below 70%/.test(g.detail || '') ? 'nod' : 'celebrate' };   // no confetti for a bad mark
    const close = (((state.data.grades || {}).courses) || []).map((c) => {
      const cut = [...(c.scale || [])].filter((s) => c.current != null && s.c <= c.current).sort((a, b) => b.c - a.c)[0];
      return cut ? { code: c.code, g: cut.g, m: c.current - cut.c, open: (c.components || []).some((k) => k.pct == null) } : null;
    }).filter((x) => x && x.open && x.m < 1.5).sort((a, b) => a.m - b.m)[0];
    if (close) return { key: `edge:${close.code}:${close.g}`, text: `${close.code} sits ${close.m.toFixed(1)}% above the ${close.g} cutoff. What is left to mark decides it.`, act: '', emote: 'worried' };
    return null;
  }
  if (tab === 'progress') {
    const chain = perfectChain(state, now).run;
    if (chain >= 2) return { key: `chain:${chain}`, text: `${chain} perfect days in a row. Same again today?`, act: '', emote: 'excited' };
    const r = readinessOf(state, now).filter((x) => x.daysLeft >= 0).sort((a, b) => a.daysLeft - b.daysLeft)[0];
    if (r && r.weak[0]) { const t = r.weak[0]; return { key: `weak:${t.id}`, text: `Weakest for the ${r.code} final: ${tqShort(t.t, 40)}. A 25 minute review moves it most.`, act: startBtn({ id: t.id, title: `Review: ${r.code} · ${t.t}` }, 25, 'Review it'), emote: 'nod' }; }
    return null;
  }
  return null;
}
// A tap on him: one suggested action, the most useful thing to do right now.
export function torqueSuggest(state, now) {
  const hour = new Date(now - 6 * 3600e3).getUTCHours();
  if (!state.data.week) return { text: 'Still loading your plan.', act: '' };
  const T = tqToday(state, now);
  if (T.overdue.length) { const o = T.overdue[0]; return { text: `Best move: clear ${tqShort(o.title)}. It is overdue.`, act: startBtn({ id: o.id, title: o.title }, 30, 'Start on it') }; }
  if (T.live) { const left = Math.max(5, Math.round((T.live.end - now) / 60000)); return { text: `Best move: ${tqShort(T.live.title)}, it is on now.`, act: startBtn(T.live, left, 'Start it') }; }
  const ng = torqueNeglect(state, now, true);
  if (ng) return ng;
  if (hour >= 23 || hour < 5) return { text: 'Nothing here that can\'t wait until morning.', act: '' };
  if (T.top) return { text: `Best move: ${tqShort(T.top.title)}, ${tqHrs(T.top.left)}${T.top.why ? `, ${T.top.why}` : ''}.`, act: startBtn(T.top, T.top.left, 'Start it') };
  if (T.next) return { text: `Best move: start ${tqShort(T.next.title)} early. It is at ${tqClock(T.next.at)}.`, act: startBtn(T.next, undefined, 'Start early') };
  const r = readinessOf(state, now).filter((x) => x.daysLeft >= 0 && x.daysLeft <= 21).sort((a, b) => a.daysLeft - b.daysLeft)[0];
  if (r && r.weak[0]) { const t = r.weak[0]; return { text: `Best move: 25 minutes on ${tqShort(t.t, 40)} for the ${r.code} final.`, act: startBtn({ id: t.id, title: `Review: ${r.code} · ${t.t}` }, 25, 'Review it') }; }
  const h = tqHeavy(T.w);
  if (h && h.i > 0) return { text: `${dayWord(h.day, h.i)} is heavy. A block today makes it lighter.`, act: `<button class="act start" data-pday="${esc(h.day.key)}">Show ${esc(dayWord(h.day, h.i))}</button>` };
  return { text: 'Nothing urgent, and nothing clever to add.', act: '' };
}
