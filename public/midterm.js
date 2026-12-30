// Midterm mode: the 12 days before a midterm. Finds the gaps in the tested topics, rehearses against the clock 5 or 6 days
// before, fixes what that found by the reason it was missed, and keeps the last evening light. It runs beside the normal week and never takes over the app.
// Pure functions, used by the app and the sync job. Timed sets are Finals Mode packs (finals/core.js). The design is in the
// doc "StudyHub review logic by topic type".
import { COURSES, TERM, codeFromSlug, codeIn, slug } from './courses.js';
import { DAY, STEP_MIN, WHY, dailySteps, guessKinds, historyBy, materials, nextStep, noon } from './review.js';
import { examAt, isMC, mcTicks, scoreOf } from './finals/core.js';

export const WINDOW = 12;          // days before the midterm that it starts
export const AFTER = 21;           // days after it that lost marks can still be tagged from Today
const PER_WEEK = 4, FIXES = 2;
export const STAGES = {
  find: { n: 'Find the gaps', title: 'find the gaps', min: 20, short: 'Find' },
  reh: { n: 'Rehearse', title: 'timed rehearsal', min: 40, short: 'Rehearse' },
  fix: { n: 'Fix them', title: 'fix the gaps', min: 30, short: 'Fix' },
  eve: { n: 'The day before', title: 'light evening review', min: 25, short: 'Day before' },
};
const keyOf = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);   // Edmonton day, UTC-6
const addDays = (key, n) => new Date(Date.parse(key) + n * DAY).toISOString().slice(0, 10);
export const daysTo = (date, now) => Math.round((Date.parse(date) - Date.parse(keyOf(now))) / DAY);

// ---------- which midterms there are ----------
export const midId = (code, date) => `mt-${slug(code)}-${date}`;
export const ownId = midId;
export const sessionInfo = (id) => { const m = String(id || '').match(/^ms-([a-z]+\d{3})-(\d{4}-\d\d-\d\d)-(find|fix|reh|eve)(\d?)$/); return m ? { mid: `mt-${m[1]}-${m[2]}`, stage: m[3], n: Number(m[4]) || 0, code: codeFromSlug(m[1]), date: m[2] } : null; };
export const MID = /\b(midterm|mid-term|term test)\b/i;
const ABOUT = /\b(study|studying|review|prep|prepare|practice|practise|sample|mock|past|solutions?|results?|grades?|marks?|regist\w*|sign ?up|view\w*|corrections?|reflections?|forms?|party)\b/i;
// Midterms on the calendar and in the to-dos. A clear date is enough; the time is used when there is one.
export function detect({ calItems = [], tasks = [] }) {
  const out = {};
  const add = (title, date, x) => { const code = codeIn(title); if (!code || !MID.test(title) || ABOUT.test(title) || !/^\d{4}-\d\d-\d\d$/.test(date)) return; const id = midId(code, date); out[id] ||= { id, code, date, ...x }; };
  for (const c of calItems) add(String(c.title || ''), c.allDay ? c.start.toISOString().slice(0, 10) : keyOf(c.start.getTime()), c.allDay ? { start: '', min: 0 } : { start: new Date(c.start.getTime() - 6 * 3600e3).toISOString().slice(11, 16), min: Math.round((c.end - c.start) / 60e3) });
  for (const t of tasks) if (t.due) add(String(t.content || ''), String(t.due.date).slice(0, 10), { start: '', min: 0 });
  return Object.values(out).sort((a, b) => a.date.localeCompare(b.date));
}
// Found ones and the ones he entered (controls.mt.own). His date wins over a found one within four days; a removed one stays away.
export function listMidterms(auto, mt = {}) {
  const own = Object.values((mt || {}).own || {}).filter((m) => m && m.code && m.date), off = (mt || {}).off || {};
  const near = (a) => own.some((o) => o.code === a.code && Math.abs(Date.parse(o.date) - Date.parse(a.date)) <= 4 * DAY);
  return [...own, ...(auto || []).filter((a) => !near(a))].filter((m) => !off[m.id]).map((m) => ({ name: 'midterm', start: '', min: 0, ...m })).sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
}

// ---------- tested topics ----------
const tkey = (code, topic) => 'rv-' + `${code}-${topic}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');   // topicKey in scripts/plan.mjs
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function taughtOn(text) {
  if (/^\d{4}-\d\d-\d\d/.test(text || '')) return text.slice(0, 10);
  const m = String(text || '').match(/([A-Za-z]{3})[a-z]*\.? (\d{1,2})\b/), n = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  return n < 0 ? '' : `${TERM.start.slice(0, 4)}-${String(n + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}
// Every topic of a course: his topic list, plus lectures that only the question bank knows. Oldest first.
export function topicsFor(topics, bank, codes) {
  const T = (bank && bank.topics) || {}, out = Object.fromEntries(codes.map((c) => [c, {}]));
  for (const t of topics || []) if (out[t.course]) { const k = tkey(t.course, t.topic), b = T[k] || {}; out[t.course][k] = { k, t: t.topic, at: taughtOn(t.taught) || b.at || '', kinds: b.kinds || guessKinds(t.topic) }; }
  for (const [k, b] of Object.entries(T)) if (out[b.course] && !out[b.course][k]) out[b.course][k] = { k, t: b.topic, at: b.at || '', kinds: b.kinds };
  return Object.fromEntries(Object.entries(out).map(([c, by]) => [c, Object.values(by).sort((a, b) => a.at.localeCompare(b.at))]));
}
// What is tested unless he says otherwise: everything taught before the midterm and after the course's previous one.
export function defaultTested(m, list, all = [], picked = {}) {
  const prev = all.filter((x) => x.code === m.code && x.date < m.date).map((x) => x.date).sort().pop() || '';
  return (list || []).filter((t) => (typeof (picked || {})[t.k] === 'boolean' ? picked[t.k] : !t.at || (t.at < m.date && t.at >= prev))).map((t) => t.k);
}

// ---------- the 12 days ----------
// The sessions still to come, in order: { id, mid, code, stage, n, min, left, days }. `days` lists the day it should go on,
// then the others that would do. done: { sessionId: time }. score: { midtermId: number }, more means more of the shared sessions.
export function planSessions({ list = [], now, done = {}, score = {} }) {
  const today = keyOf(now), out = [], used = {}, take = (d) => { used[d] = (used[d] || 0) + 1; };
  const live = list.map((m) => ({ m, left: daysTo(m.date, now), sid: m.id.replace(/^mt-/, 'ms-') })).filter((x) => x.left >= 1 && x.left <= WINDOW);
  for (const [id, at] of Object.entries(done)) if (at > 0 && live.some((x) => id.startsWith(x.sid))) take(keyOf(at));
  const range = (m, from, to) => { const r = []; for (let n = from; n >= to; n--) { const d = addDays(m.date, -n); if (d >= today) r.push(d); } return r; };
  const put = (x, stage, n, days) => {
    const free = days.filter((d) => !used[d]), first = free[0] || days[0]; if (!first) return;
    take(first);
    out.push({ id: `${x.sid}-${stage}${n || ''}`, mid: x.m.id, code: x.m.code, stage, n, min: STAGES[stage].min, left: daysTo(x.m.date, noon(first)), days: [first, ...[...free, ...days].filter((d, i, a) => d !== first && a.indexOf(d) === i)] });
  };
  for (const x of live) {
    const has = (s) => Object.keys(done).some((id) => done[id] > 0 && id.startsWith(`${x.sid}-${s}`));
    if (!has('eve')) put(x, 'eve', 0, range(x.m, 1, 1));
    // The rehearsal comes while there is still time to fix what it finds; entered late, it comes first.
    if (!has('reh') && x.left >= 2) { put(x, 'reh', 0, x.left >= 5 ? range(x.m, 6, 5) : range(x.m, x.left, 2)); x.from = daysTo(x.m.date, noon(out[out.length - 1].days[0])) - 1; }
    x.got = Object.keys(done).filter((id) => done[id] > 0 && id.startsWith(`${x.sid}-fix`)).length;
    if (!has('find') && !has('reh') && !x.got && x.left >= 7) put(x, 'find', 0, range(x.m, Math.min(x.left, WINDOW), x.left >= 9 ? 9 : 7));
    x.first = x.got;
  }
  // Fix sessions are shared: at most four sessions in any seven days (each midterm gets one whatever else is on), the next one to whoever has the most open per session given.
  const full = (d) => { for (let s = -6; s <= 0; s++) { let n = 1; for (let i = 0; i < 7; i++) n += used[addDays(d, s + i)] || 0; if (n > PER_WEEK) return true; } return false; };
  const fixes = live.map(() => []);
  for (;;) {
    const next = live.map((x, i) => ({ x, i, day: x.got >= FIXES ? null : [4, 2, 3, 5].filter((n) => n <= Math.min(x.left, x.from ?? WINDOW)).map((n) => addDays(x.m.date, -n)).find((d) => d >= today && !used[d] && (!x.got || !full(d))) }))
      .filter((o) => o.day).sort((a, b) => (score[b.x.m.id] || 1) / (b.x.got + 1) - (score[a.x.m.id] || 1) / (a.x.got + 1))[0];
    if (!next) break;
    next.x.got += 1; take(next.day); fixes[next.i].push(next.day);
  }
  live.forEach((x, i) => fixes[i].sort().forEach((d, n) => {
    const rest = range(x.m, Math.min(5, x.from ?? 5), 2).filter((o) => !used[o]).sort((a, b) => Math.abs(Date.parse(a) - Date.parse(d)) - Math.abs(Date.parse(b) - Date.parse(d)));
    out.push({ id: `${x.sid}-fix${x.first + n + 1}`, mid: x.m.id, code: x.m.code, stage: 'fix', n: x.first + n + 1, min: STAGES.fix.min, left: daysTo(x.m.date, noon(d)), days: [d, ...rest] });
  }));
  return out.sort((a, b) => a.days[0].localeCompare(b.days[0]));
}
export const sessionTitle = (s) => `${s.code}: ${STAGES[s.stage].title}`;
const inDays = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
export const sessionSub = (s, left = s.left) => `Midterm ${left === 1 ? 'the day after' : `${left} days later`} · ${{ find: 'a mixed set, closed book', fix: 'your misses first, then a short timed set', reh: 'closed book, the last 4 min only for checking', eve: 'cards and two problems you have solved, nothing new' }[s.stage]}`;

// ---------- where he stands ----------
// ctx: { m (with tested), pool: { topics, qs, papers, ideas }, quiz, solved, kinds, now }
// gaps: an unfixed miss. fresh: never answered. solid: the rest.
export function gapsOf({ m, pool, quiz, solved, kinds = {}, now }) {
  const hist = historyBy(quiz, solved), T = (pool || {}).topics || {}, out = { gaps: [], fresh: [], solid: [] };
  for (const k of m.tested || []) {
    const t = T[k] || {}, kd = kinds[k] || t.kinds || guessKinds(t.topic || k), st = nextStep(hist[k], kd, t.at ? noon(t.at) : 0, now);
    const row = { k, kinds: kd, topic: t.topic || '', course: m.code, touched: (hist[k] || []).reduce((n, r) => Math.max(n, r.at), 0), st };
    if (st && st.miss) out.gaps.push({ ...row, why: st.why }); else (hist[k] && hist[k].length ? out.solid : out.fresh).push(row);
  }
  const rank = { idea: 0, method: 1, forgot: 2, '': 3, slip: 4 };
  out.gaps.sort((a, b) => rank[a.why] - rank[b.why] || a.touched - b.touched);
  out.solid.sort((a, b) => a.touched - b.touched);
  return out;
}

// ---------- what is in a session ----------
const COST = { q: 1.5, pv: 2, m: 1, paper: STEP_MIN.solve };
// exam: paper problems first, up to 60% of the time. Otherwise one question on every topic first, so each one is looked at.
function pickSet(order, pool, seen, work, today, { exam = false, avoid = new Set() } = {}) {
  const old = (ids) => ids.filter((id) => !avoid.has(id)).sort((a, b) => (seen[a] || 0) - (seen[b] || 0));
  const qs = {}, ps = {};
  for (const [id, q] of Object.entries(pool.qs || {})) (qs[q.k] ||= []).push(id);
  for (const [id, p] of Object.entries(pool.papers || {})) (ps[p.k] ||= []).push(id);
  const rows = order.map((o) => ({ ...o, q: old(qs[o.k] || []), p: old(ps[o.k] || []), onPaper: ['prac', 'cx'].includes(o.kinds[0]) || ['prac', 'cx'].includes(o.kinds[1]) }));
  const mc = [], paper = []; let used = 0;
  const topic = (o) => o.topic || ((pool.topics || {})[o.k] || {}).topic || '';
  const add = (o, isPaper, cap) => {
    const id = (isPaper ? o.p : o.q)[0]; if (!id) return false;
    const q = isPaper ? null : pool.qs[id], cost = isPaper ? COST.paper : q.pv ? COST.pv : q.m ? COST.m : COST.q;
    if (used + cost > cap + 0.01) return false;
    (isPaper ? o.p : o.q).shift(); used += cost;
    (isPaper ? paper : mc).push(isPaper ? { t: 'paper', p: pool.papers[id], k: o.k, topic: topic(o), id: `${id}~${today}m` } : { t: 'q', q, k: o.k, topic: topic(o), id: `${id}~${today}m` });
    return true;
  };
  const papers = (cap) => { for (const o of rows) if (o.onPaper) add(o, true, cap); };
  if (exam) papers(work * 0.6); else for (const o of rows) add(o, false, work);
  if (!exam) papers(work);
  for (let more = true; more;) { more = false; for (const o of rows) if (add(o, false, work)) more = true; }
  papers(work);
  // Paper problems are spread between the choice questions, so topics and kinds stay mixed.
  const set = [], step = paper.length ? mc.length / paper.length : 0;
  mc.forEach((x, i) => { set.push(x); while (paper.length && set.filter((y) => y.t === 'paper').length < Math.floor((i + 1) / Math.max(step, 0.01)) && set.filter((y) => y.t === 'paper').length < paper.length) set.push(paper[set.filter((y) => y.t === 'paper').length]); });
  for (const p of paper) if (!set.includes(p)) set.push(p);
  return { set, used };
}
// { stage, min, check, steps, set, used, thin }. steps: the untimed part (the screens of the daily reviews).
// set: the timed, closed-book part, `min` minutes for both together. thin: too few stored questions to fill the time.
export function buildSession(stage, ctx) {
  const { m, pool: P, quiz = {}, now } = ctx, pool = { topics: {}, qs: {}, papers: {}, ideas: {}, ...P }, tested = new Set(m.tested || []), today = keyOf(now), seen = {}, okd = {};
  const only = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => tested.has(x.k)));
  const mine = { ...pool, qs: only(pool.qs), papers: only(pool.papers) }, g = gapsOf(ctx), goal = STAGES[stage].min;
  for (const [id, r] of Object.entries(quiz)) if (r && r.at) { const b = id.split('~')[0]; if (r.at >= (seen[b] || 0)) { seen[b] = r.at; okd[b] = r; } }
  const hub = { items: Object.entries(mine.qs).map(([id, q]) => ({ ...q, id })), papers: mine.papers, ideas: pool.ideas };
  if (stage === 'eve') {
    // Only what he has met before. Cards: things to memorize and anything missed on the way; then up to two solved problems.
    const kindOf = Object.fromEntries([...g.gaps, ...g.fresh, ...g.solid].map((x) => [x.k, x.kinds]));
    const cards = Object.keys(mine.qs).filter((id) => seen[id] && !mine.qs[id].m && (kindOf[mine.qs[id].k].includes('mem') || okd[id].ok === false || okd[id].w)).sort((a, b) => (okd[a].ok === false ? 0 : 1) - (okd[b].ok === false ? 0 : 1) || seen[a] - seen[b]).slice(0, 8);
    const probs = Object.keys(mine.papers).filter((id) => seen[id] && okd[id].ok && okd[id].s === 'solve').sort((a, b) => seen[a] - seen[b]).slice(0, 2);
    const tag = (k) => ({ k, course: m.code, topic: (pool.topics[k] || {}).topic || '', why: '' });
    const steps = [...cards.map((id) => ({ t: 'q', q: { ...mine.qs[id], id }, s: 'q', idea: mine.qs[id].idea || null, id: `${id}~${today}e`, ...tag(mine.qs[id].k) })), ...probs.map((id) => ({ t: 'paper', p: mine.papers[id], mode: 'solve', id: `${id}~${today}e`, ...tag(mine.papers[id].k) }))];
    return { stage, min: Math.min(goal, Math.max(5, Math.round(cards.length * COST.q + probs.length * COST.paper))), check: 0, steps, set: [], used: 0, thin: !steps.length };
  }
  const steps = []; let fixMin = 0;
  if (stage === 'fix') {
    const list = [], bank = { ...mine, topics: pool.topics };
    for (const x of g.gaps) {
      if (x.why === 'slip') continue;   // a slip needs a similar problem under the clock, not an explanation
      const c = materials(bank, x.k, x.st, m.code, seen, quiz); if (!c || fixMin + c.min > goal / 2) continue;
      list.push({ k: x.k, course: m.code, topic: x.topic, why: x.why, ...c }); fixMin += c.min;
    }
    steps.push(...dailySteps(list, hub, today));
  }
  const avoid = new Set(steps.flatMap((s) => [String(s.id || '').split('~')[0]]));
  const left = goal - Math.round(fixMin), order = stage === 'find' ? [...g.gaps, ...g.fresh, ...g.solid] : [...g.gaps.slice().sort((a, b) => (b.why === 'slip') - (a.why === 'slip')), ...g.fresh, ...g.solid];
  const { set, used } = pickSet(order, mine, seen, left * 0.9, today, { exam: stage !== 'find', avoid });
  const thin = used < left * 0.9 * 0.6, timed = set.length && thin ? Math.max(5, Math.ceil(used / 0.9)) : left;
  return { stage, min: timed + Math.round(fixMin), timed, check: Math.max(1, Math.round(timed / 10)), steps, set, used, thin };
}

// ---------- the timed run, on the Finals engine ----------
const stepsOf = (text) => String(text || '').split(/\s*(?:^|\s)\d\)\s+/).map((x) => x.trim()).filter(Boolean);
// A set as a Finals Mode pack, so its options, marking lines, par times and photo marking all work here too.
export function toPack(s, { id, course }) {
  const questions = s.set.map((x, i) => {
    if (x.t === 'q') return { id: x.id, n: i + 1, topic: x.topic, marks: 1, q: x.q.q, choices: x.q.o, key: 'abcd'[x.q.c], scheme: [{ m: 1, t: `Correct choice (${'abcd'[x.q.c]})` }], solution: [x.q.e], answer: x.q.o[x.q.c] };
    const lines = stepsOf(x.p.s); return { id: x.id, n: i + 1, topic: x.topic, marks: Math.max(1, lines.length), q: x.p.p, scheme: (lines.length ? lines : [`Answer: ${x.p.a}`]).map((t) => ({ m: 1, t })), solution: lines, answer: x.p.a };
  });
  return { id, course, title: s.stage, minutes: s.timed || s.min, total: questions.reduce((n, q) => n + q.marks, 0), questions };
}
// run: { start, min, check, stop, chk: { at, picks } }. The last tenth is for checking; at zero it stops by itself.
export function runPhase(run, now) {
  const end = run.start + run.min * 60e3, chk = end - run.check * 60e3;
  if (run.stop || now >= end) return { p: 'mark', stop: Math.min(run.stop || end, end), end, chk };
  return { p: now >= chk || run.chk ? 'check' : 'work', stop: 0, end, chk };
}
// Turns the marked run into saved answers (controls.quiz). marks: { ticks: { questionId: [bool] }, why: { questionId: reason } }.
export function markRun(pack, s, run, marks, at) {
  const by = Object.fromEntries(s.set.map((x) => [x.id, x])), res = {}, why = {}, picks = run.picks || {}, before = (run.chk || {}).picks;
  let score = 0, saved = 0;
  for (const q of pack.questions) {
    const x = by[q.id], mc = isMC(q), t = mc ? mcTicks(q, picks[q.id]) : (marks.ticks || {})[q.id] || [], got = scoreOf(q, t), ok = got >= q.marks, w = !ok && WHY[(marks.why || {})[q.id]] ? marks.why[q.id] : '';
    score += got; if (w) why[w] = (why[w] || 0) + 1;
    if (mc && ok && before && !mcTicks(q, before[q.id])[0]) saved += 1;
    res[q.id] = { at, ok, k: x.k, s: mc ? 'q' : 'solve', r: run.start, ...(ok ? {} : { q: String(q.q).slice(0, 90) }), ...(typeof picks[q.id] === 'string' ? { a: picks[q.id].slice(0, 200) } : {}), ...(w ? { w } : {}) };
  }
  return { res, score, total: pack.total, saved, why, missed: Object.values(res).filter((r) => !r.ok).length };
}
// Marks lost outside the app (an old paper, or the midterm itself), one reason per topic.
export const tagged = (prefix, tags, at) => Object.fromEntries(Object.entries(tags).filter(([, w]) => WHY[w]).map(([k, w]) => [`${prefix}~${k}`, { at, ok: false, k, s: 'mid', w }]));

// ---------- for the card on Today ----------
// ahead: stages still to come that the plan on this device may not show yet.
export function summary({ m, days = [], done = {}, ctx, ahead = [] }) {
  const sid = m.id.replace(/^mt-/, 'ms-'), left = daysTo(m.date, ctx.now), g = gapsOf(ctx), has = (s) => Object.keys(done).some((id) => done[id] > 0 && id.startsWith(`${sid}-${s}`));
  const plan = days.flatMap((d) => (d.items || []).filter((i) => String(i.id || '').startsWith(sid)).map((i) => ({ ...i, day: d.key }))).sort((a, b) => a.at - b.at), open = plan.filter((i) => !(done[i.id] > 0)), next = open[0] || null;
  const more = (s) => open.some((i) => sessionInfo(i.id).stage === s), at = next ? sessionInfo(next.id).stage : '';
  const stages = Object.keys(STAGES).map((s) => ({ s, n: STAGES[s].short, state: s === at ? 'now' : has(s) && !more(s) ? 'done' : more(s) || (!has(s) && ahead.includes(s)) ? 'todo' : has(s) ? 'done' : 'skip' }));
  return { left, when: inDays(left), next, stages, gaps: g.gaps.length, solid: g.solid.length, fresh: g.fresh.length, of: (m.tested || []).length, at: examAt(m) };
}
export const midCourses = () => COURSES.filter((c) => c.check).map((c) => c.code);
