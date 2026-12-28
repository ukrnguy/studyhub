// Midterm mode on the page: the card on Today, the line in Plan, and its panel (topics, dates, lost marks). Returns HTML
// strings and reads only the state, so it can be tested without a page. The rules are in midterm.js.
import { AFTER, STAGES, WINDOW, daysTo, defaultTested, gapsOf, listMidterms, midCourses, planSessions, sessionInfo, summary } from './midterm.js';
import { WHY, noon } from './review.js';
import { COLORS, TERM } from './courses.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMPTY = { auto: [], topics: {}, pool: { topics: {}, qs: {}, papers: {}, ideas: {} } };
let raw = null, parsed = EMPTY;
// hub/midterm arrives as one JSON text (scripts/sync.mjs); it is read again only when it changes.
export function hubOf(state) {
  const j = ((state.data || {}).midterm || {}).json || '';
  if (j !== raw) { raw = j; try { parsed = j ? { ...EMPTY, ...JSON.parse(j) } : EMPTY; } catch { parsed = EMPTY; } }
  return parsed;
}
const day = (key, opt = { weekday: 'short', month: 'short', day: 'numeric' }) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-CA', { ...opt, timeZone: 'UTC' });
const hm = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(11, 16);
const keyOf = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '');

// Every midterm with its topics filled in, and what buildSession and gapsOf need to know about it.
export function midsOf(state, now) {
  const hub = hubOf(state), c = state.controls || {}, mt = c.mt || {}, all = listMidterms(hub.auto, mt);
  const kinds = { ...Object.fromEntries(Object.values(hub.topics).flat().map((t) => [t.k, t.kinds])), ...(c.kinds || {}) };
  const solved = Object.fromEntries([...new Set([...Object.keys(c.reviewed || {}), ...Object.keys(c.revLog || {})])].map((k) => [k, [...new Set([...(c.reviewed || {})[k] > 0 ? [c.reviewed[k]] : [], ...((c.revLog || {})[k] || [])])]]));
  // A topic without stored questions still has its name.
  const pool = { ...hub.pool, topics: { ...Object.fromEntries(Object.entries(hub.topics).flatMap(([course, ts]) => ts.map((t) => [t.k, { course, topic: t.t, kinds: t.kinds, at: t.at }]))), ...hub.pool.topics } };
  return all.map((m) => {
    const full = { ...m, tested: defaultTested(m, hub.topics[m.code], all, (mt.topics || {})[m.id]) };
    return { m: full, left: daysTo(m.date, now), topics: hub.topics[m.code] || [], ctx: { m: full, pool, quiz: c.quiz || {}, solved, kinds, now } };
  });
}
export const midById = (state, id, now) => midsOf(state, now).find((x) => x.m.id === id) || null;
// The timed run that is still going, if any.
export function runOf(state) { try { return JSON.parse(((state.controls || {}).mt || {}).run || 'null'); } catch { return null; } }

function sumOf(state, x, all, now) {
  const done = (state.controls || {}).doneAt || {};
  const mine = planSessions({ list: all.filter((o) => o.left >= 0).map((o) => o.m), now, done }).filter((p) => p.mid === x.m.id), ahead = mine.map((p) => p.stage);
  const s = summary({ m: x.m, days: ((state.data || {}).week || {}).days, done, ctx: x.ctx, ahead });
  if (s.next || !mine.length) return s;
  // Entered since the last sync: the days are known, the times come with the next sync.
  const days = mine.map((p) => ({ key: p.days[0], items: [{ id: p.id, at: noon(p.days[0]), soon: true }] }));
  return summary({ m: x.m, days, done, ctx: x.ctx, ahead });
}
const whenOf = (next, now) => { const d = Math.round((Date.parse(next.day) - Date.parse(keyOf(now))) / 86400e3), name = d <= 0 ? 'today' : d === 1 ? 'tomorrow' : day(next.day, d < 7 ? { weekday: 'long' } : undefined); return next.soon ? name : `${name} at ${hm(next.at)}`; };
const stagesHtml = (s) => `<ol class="mstages">${s.stages.filter((g) => g.state !== 'skip').map((g) => `<li class="${g.state}"${g.state === 'now' ? ' aria-current="step"' : ''}><i></i>${esc(g.n)}<span class="vh">${g.state === 'done' ? ', done' : ''}</span></li>`).join('')}</ol>`;
const standing = (s) => (!s.of ? 'No topics on the list yet.' : s.fresh === s.of ? `${plural(s.of, 'topic')}, none tried yet.` : `${plural(s.of, 'topic')}: ${[s.gaps ? plural(s.gaps, 'gap') : '', s.solid ? `${s.solid} solid` : '', s.fresh ? `${s.fresh} not tried` : ''].filter(Boolean).join(', ')}.`);

// One card on Today, only in the run-up. Two midterms close together share it.
export function midCard(state, now) {
  const all = midsOf(state, now), live = all.filter((x) => x.left >= 1 && x.left <= WINDOW); if (!live.length) return '';
  const run = runOf(state);
  return `<section class="sec mid">${live.map((x) => {
    const s = sumOf(state, x, all, now), going = run && sessionInfo(run.sid) && sessionInfo(run.sid).mid === x.m.id;
    const name = s.next && STAGES[sessionInfo(s.next.id).stage].title, soon = s.next && s.next.day <= keyOf(now);
    return `<div class="midone" style="--c:${COLORS[x.m.code] || 'var(--muted)'}"><div class="head"><h3>${esc(x.m.code)} midterm</h3><span>${esc(s.when)}</span></div>
      ${stagesHtml(s)}
      <p class="muted">${s.next ? `Next: ${esc(name)}, ${esc(whenOf(s.next, now))}. ` : 'All sessions are done. '}${esc(standing(s))}</p>
      <div class="acts">${going ? `<button class="act" data-act="check" data-id="${esc(run.sid)}">Resume the timed set</button>` : soon ? `<button class="act" data-act="check" data-id="${esc(s.next.id)}">Start</button>` : ''}<button class="act" data-mt="open" data-id="${esc(x.m.id)}">Topics</button></div></div>`;
  }).join('')}</section>`;
}

// After a midterm: one quiet line on Today until the lost marks are tagged, or three weeks pass.
const untagged = (state, now) => midsOf(state, now).filter((x) => x.left < 0 && x.left >= -AFTER && x.m.tested.length && !(((state.controls || {}).mt || {}).tagged || {})[x.m.id]);
export const midAfter = (state, now) => untagged(state, now).map((x) => `<button class="fr go" data-mt="after" data-id="${esc(x.m.id)}"><span>${esc(x.m.code)} midterm: tag the lost marks</span><em>5 min</em></button>`).join('');

// Plan: the dates, one line each, and the way to add one.
export function midPlan(state, now) {
  if (keyOf(now) < TERM.start || keyOf(now) > TERM.end) return '';
  const ahead = midsOf(state, now).filter((x) => x.left >= 0);
  return `<section class="sec extras mids">${ahead.map((x) => `<button class="fr go" data-mt="open" data-id="${esc(x.m.id)}" style="--c:${COLORS[x.m.code] || 'var(--muted)'}"><span><i class="mdot"></i>${esc(x.m.code)} midterm</span><em>${esc(day(x.m.date))}</em></button>`).join('')}
    <button class="fr go" data-mt="open" data-id=""><span>${ahead.length ? 'Add a midterm' : 'Midterms'}</span><em>${ahead.length ? '' : 'Add a date'}</em></button></section>`;
}

const WORD = { gaps: 'Gap', solid: 'Solid', fresh: 'Not tried' };
const whysHtml = (k, tag) => `<div class="whys">${Object.entries(WHY).map(([w, x]) => `<button data-mt="why" data-k="${esc(k)}" data-w="${w}" aria-pressed="${tag === w}">${esc(x.n)}</button>`).join('')}</div>`;
// Topics with a reason for the marks lost on each: a tap opens the four reasons. Used after an old paper and after the midterm.
export const tagRows = (topics, tags, open) => `<ul class="mtopics">${topics.map((t) => `<li><button class="mrow" data-mt="tag" data-k="${esc(t.k)}" aria-expanded="${open === t.k}"><b>${esc(t.t)}</b><em>${tags[t.k] ? esc(WHY[tags[t.k]].n) : ''}</em></button>${open === t.k ? whysHtml(t.k, tags[t.k]) : ''}</li>`).join('')}</ul>`;

// The panel. state.mtView: { id, mode: 'topics' | 'after', tags, open }; no id is the form for a new one.
export function midPanel(state, now) {
  const v = state.mtView || {}, x = v.id ? midById(state, v.id, now) : null;
  if (x && v.mode === 'after') return `<section class="mpanel" style="--c:${COLORS[x.m.code] || 'var(--muted)'}"><h2>${esc(x.m.code)} midterm, ${esc(day(x.m.date))}</h2><p class="muted">Tap each topic that cost you marks and say why. Your reviews then start with those.</p>
    ${tagRows(x.topics.filter((t) => x.m.tested.includes(t.k)), v.tags || {}, v.open)}
    <div class="acts"><button class="primary" data-mt="save">${Object.keys(v.tags || {}).length ? 'Save' : 'Nothing to tag'}</button></div></section>`;
  if (x) {
    const g = gapsOf(x.ctx), of = Object.fromEntries(['gaps', 'solid', 'fresh'].flatMap((s) => g[s].map((r) => [r.k, s]))), all = midsOf(state, now), s = sumOf(state, x, all, now), log = ((state.controls || {}).mt || {}).log || {};
    const past = Object.entries(log).filter(([sid, r]) => r && r.total && sessionInfo(sid) && sessionInfo(sid).mid === x.m.id).sort((a, b) => a[1].at - b[1].at);
    return `<section class="mpanel" style="--c:${COLORS[x.m.code] || 'var(--muted)'}"><h2>${esc(x.m.code)} midterm</h2><p class="muted">${esc(day(x.m.date, { weekday: 'long', month: 'long', day: 'numeric' }))}${x.m.start ? ` at ${esc(x.m.start)}` : ''}, ${esc(s.when)}. ${x.left > WINDOW ? `Its sessions start ${esc(day(keyOf(Date.parse(x.m.date) - WINDOW * 86400e3 + 18 * 3600e3)))}.` : ''}</p>
      ${x.left <= WINDOW && x.left >= 1 ? stagesHtml(s) : ''}
      ${past.length ? `<p class="muted">${past.map(([sid, r]) => `${esc(STAGES[sessionInfo(sid).stage].n)}: ${esc(r.score)} of ${esc(r.total)}`).join(' · ')}</p>` : ''}
      <h3>What it covers</h3><p class="muted">${x.topics.length ? 'Everything taught before it is on. Tap a topic to leave it out or put it back.' : 'No topics yet. They fill in from your lectures.'}</p>
      <ul class="mtopics">${x.topics.map((t) => { const on = x.m.tested.includes(t.k); return `<li><button class="mrow${on ? ' on' : ''}" data-mt="topic" data-k="${esc(t.k)}" aria-pressed="${on}"><i></i><b>${esc(t.t)}</b><em>${on ? WORD[of[t.k]] || '' : 'Left out'}</em></button></li>`; }).join('')}</ul>
      <div class="acts"><button class="act" data-mt="rm">Remove this midterm</button></div></section>`;
  }
  const hub = hubOf(state), codes = Object.keys(hub.topics).length ? Object.keys(hub.topics) : midCourses().slice(0, 4), today = keyOf(now);
  return `<section class="mpanel"><h2>Add a midterm</h2><p class="muted">From 12 days before it, about four short sessions a week go into your plan, on its topics only.</p>
    <div class="chips" id="mt-codes" role="group" aria-label="Course">${codes.map((c) => `<button class="chip" data-mt="code" data-code="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}</div>
    <div class="mform"><label>Date<input type="date" id="mt-date" min="${today}" max="${TERM.end}"></label><label>Time<input type="time" id="mt-time"></label></div>
    <p class="muted" id="mt-err" role="alert"></p><div class="acts"><button class="primary" data-mt="add">Add it</button></div></section>`;
}
export { list as joinWords, plural };
