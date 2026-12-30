// How a topic is reviewed: its type picks the format and when it comes back, the reason for the last miss picks what is next.
// Pure functions, used by the app and the sync job. The reasoning is in the doc "StudyHub review logic by topic type".
export const DAY = 86400e3, BUDGET = 20;   // minutes a day for all lecture reviews together
const dk = (ms) => new Date(ms - 6 * 3600e3).toISOString().slice(0, 10);   // Edmonton day, UTC-6
export const noon = (key) => Date.parse(`${key}T18:00:00Z`);

// gaps: days until it comes back after the 1st, 2nd, 3rd clean day. Past the last gap the topic is finished.
// The gaps and minutes are starting guesses; `ease` below moves the gaps with his answers.
export const KINDS = {
  mem: { n: 'Memorize', word: 'memorize', qs: 3, gaps: [2, 7, 21], paper: false },
  prac: { n: 'Practice', word: 'practice', qs: 1, gaps: [5, 21], paper: true },
  und: { n: 'Understand', word: 'understand', qs: 2, gaps: [7, 21], paper: false },
  cx: { n: 'Complicated', word: 'complicated', qs: 1, gaps: [7], paper: true },
};
export const WHY = {
  slip: { n: 'Slip', next: 'a similar problem, with a check first', days: 2 },
  forgot: { n: 'Forgot', next: 'back as a quick card', days: 1 },
  idea: { n: "Didn't get it", next: 'explained again, then a new question', days: 1 },
  method: { n: 'Wrong method', next: 'practice at picking the method', days: 2 },
};
// Minutes for one step of a review.
export const COLD_BACK = 8;   // days: a problem missed in Cold Start returns there first (cold.js)
export const STEP_MIN = { q: 1.2, card: 1, method: 0.5, explain: 4, ex: 4, setup: 4, solve: 7 };

export function parseKinds(text) {
  const by = { memorize: 'mem', memorise: 'mem', memory: 'mem', practice: 'prac', practise: 'prac', understand: 'und', complicated: 'cx', complex: 'cx' };
  return [...new Set(String(text || '').toLowerCase().split(/[^a-z]+/).map((w) => by[w]).filter(Boolean))].slice(0, 2);
}
// Lesson kinds that get no review of their own: nothing taught, or the next lecture finishes the topic.
export const SKIP_LESSON = ['none', 'more', 'review'];

// Used only until the lecture's writer has labelled a topic, or for older topics that never were.
const GUESS = [
  ['cx', /related rates|optimi[sz]ation|volume|rigid|constrained|relative motion|impact|titration|buffer|electrochem|galvanic|nernst|diagonali[sz]|power series|taylor|curve sketch|truss|shear and bending/i],
  ['und', /independen|\bspan\b|\bbasis\b|subspace|vector space|converg|equilibrium|le ch|spontane|entropy|conservation|duality|continuity|mean value|induction|theory|huygens|definition of/i],
  ['mem', /\bions?\b|nomenclature|periodic|trends|rate laws?|identit|strong acids|main.group|element|review: |hyperbolic|solubility rules|allotrope|solids/i],
];
export const guessKinds = (topic) => { const g = GUESS.find(([, re]) => re.test(topic || '')); return [g ? g[0] : 'prac']; };

// Every answer ever saved, grouped by topic. `solved` holds sessions finished without help (provenOf): { topicId: [ms] }.
export function historyBy(quiz = {}, solved = {}) {
  const by = {};
  for (const r of Object.values(quiz || {})) if (r && r.k && r.at) (by[r.k] ||= []).push(r);
  for (const [k, list] of Object.entries(solved || {})) for (const at of list) if (at > 0) (by[k] ||= []).push({ at, ok: true, k, s: 'done' });
  for (const l of Object.values(by)) l.sort((a, b) => a.at - b.at);
  return by;
}

// The topics he showed he can do without help: sessions with Claude finished unaided (controls.revOk, written by the sync).
// Ticking a review off is not one of them; it only says the block is done.
export const provenOf = (controls) => Object.fromEntries(Object.entries((controls || {}).revOk || {}).map(([k, l]) => [k, (Array.isArray(l) ? l : []).filter((at) => at > 0)]).filter(([, l]) => l.length));

// Where one topic stands. `taught` is the lecture's time. Returns null once every type it has is finished.
export function nextStep(hist, kinds, taught, now) {
  hist = hist || [];
  const misses = hist.filter((r) => r.ok === false), last = misses[misses.length - 1];
  // Fixed by a right answer on a later day; the same day's other questions don't count. A finished block or "Prove it" does.
  const after = (r) => r.ok && r.s !== 'ex' && r.at > last.at && (dk(r.at) > dk(last.at) || r.s === 'prove' || r.s === 'done');
  const fixed = last && hist.some(after);
  if (last && !fixed) {
    const why = WHY[last.w] ? last.w : '';
    let again = 0;   // days in a row he didn't get it
    for (const d of [...new Set(hist.map((r) => dk(r.at)))].reverse()) { const m = hist.filter((r) => dk(r.at) === d && r.ok === false); if (!m.length) break; if (m.some((r) => r.w === 'idea')) again += 1; }
    const step = why === 'slip' ? (last.s === 'solve' || last.s === 'setup' ? last.s : last.s === 'cold' ? 'solve' : 'q') : why === 'forgot' ? 'card' : why === 'method' ? 'method' : 'explain';
    return { step, kind: kinds[0], why, miss: true, stuck: again >= 2, due: noon(dk(last.at)) + (last.s === 'cold' ? COLD_BACK : why ? WHY[why].days : 1) * DAY, touched: hist[hist.length - 1].at };
  }
  const ease = misses.length === 0 ? 1.25 : misses.length >= 2 ? 0.75 : 1, touched = hist.length ? hist[hist.length - 1].at : 0;
  const all = kinds.map((kind, n) => {
    const K = KINDS[kind];
    const mine = hist.filter((r) => r.ok && (!last || after(r)) && (['prove', 'done', 'cold'].includes(r.s) || (K.paper ? r.s === 'solve' : !['ex', 'setup', 'solve'].includes(r.s))));
    const days = [...new Set(mine.map((r) => dk(r.at)))], clean = days.length;
    const stage = kind !== 'cx' || clean ? 'solve' : hist.some((r) => r.ok && r.s === 'setup') ? 'solve' : hist.some((r) => r.s === 'ex') ? 'setup' : 'ex';
    const step = K.paper ? stage : 'q';
    if (!clean) {
      // Not started yet: the first type a couple of days after the lecture (or the last step of a complicated one), the second after it.
      const at = kind === 'cx' && touched ? touched : taught || touched;
      return { step, kind, why: '', clean, due: at ? noon(dk(at)) + (n ? 2 : kind === 'prac' && touched ? 5 : 2) * DAY : now, touched };
    }
    const gap = K.gaps[clean - 1];
    return gap ? { step, kind, why: '', clean, due: noon(days[clean - 1]) + Math.max(1, Math.round(gap * ease)) * DAY, touched } : null;
  }).filter(Boolean);
  return all.sort((a, b) => a.due - b.due)[0] || null;
}

// The paper part a lecture review starts with. A complicated topic starts by reading a solved example.
export const firstPaper = (kinds) => (kinds[0] === 'cx' ? 'ex' : kinds[0] === 'prac' ? 'solve' : '');
export function lectureMin(kinds, n, paper) {
  const qs = Math.min(n, KINDS[kinds[0]].qs), p = paper && firstPaper(kinds);
  return Math.max(3, Math.round(qs * STEP_MIN.q + (p ? STEP_MIN[p] : 0)));
}

// Splits the day's minutes over its lecture reviews: paper problems go first when it does not fit, the longest first.
// `covered` (homework already practises it) takes the paper problem out before anything else.
export function fitDay(list, budget = BUDGET) {
  const out = list.map((c) => { const paper = !!(c.practice && firstPaper(c.kinds)) && !c.covered; return { ...c, paper, cut: false, min: lectureMin(c.kinds, c.n, paper) }; });
  const sum = () => out.reduce((t, c) => t + c.min, 0);
  while (sum() > budget) {
    const big = out.filter((c) => c.paper && !c.done).sort((a, b) => b.min - a.min)[0];
    if (!big) break;
    big.paper = false; big.cut = true; big.min = lectureMin(big.kinds, big.n, false);
  }
  return out;
}

const oldest = (ids, seen) => [...ids].sort((a, b) => (seen[a] || 0) - (seen[b] || 0));
// The questions and the paper problem for one step of a topic, longest unseen first. Null when the bank has nothing for it.
export function materials(bank, k, st, course, seen, quiz = {}) {
  const B = Object.entries(bank.qs || {}), T = bank.topics || {};
  const qs = oldest(B.filter(([, q]) => q.k === k && !q.m && !q.pv).map(([id]) => id), seen), ps = oldest(Object.keys(bank.papers || {}).filter((id) => bank.papers[id].k === k), seen);
  let { step } = st, ids = [], paper = '';
  if (['ex', 'setup', 'solve'].includes(step) && !ps.length) step = 'q';
  if (step === 'method') { const m = B.filter(([, q]) => q.m && (T[q.k] || {}).course === course).map(([id]) => id); if (m.length) ids = oldest(m, seen).slice(0, 4); else step = 'q'; }
  if (step === 'explain') { ids = qs.slice(0, 1); paper = ps[0] || ''; }
  else if (step === 'card') { const missed = qs.filter((id) => (quiz[id] || {}).ok === false); ids = [...missed, ...qs.filter((id) => !missed.includes(id))].slice(0, 2); }
  else if (step === 'q') ids = qs.slice(0, st.kind === 'mem' ? 3 : 1);
  else if (step !== 'method') paper = ps[0];
  if (!ids.length && !paper) return null;
  return { step, ids, paper, min: step === 'explain' ? STEP_MIN.explain : paper ? STEP_MIN[step] : ids.length * STEP_MIN[step === 'method' ? 'method' : 'q'] };
}
// Older topics that are due, best first: a miss, then what this week's lectures build on, then the longest overdue.
// bank: { topics: { id: { course, topic, kinds, at, needs } }, qs: { id: { k, m, pv } }, papers: { id: { k } }, ideas: { topicId: { n: … } } }
export function dueTopics({ bank, quiz = {}, solved = {}, kinds = {}, now, current = [] }) {
  const today = dk(now), hist = historyBy(quiz, solved), seen = {}, out = [];
  for (const [id, r] of Object.entries(quiz || {})) if (r && r.at) { const b = id.split('~')[0]; seen[b] = Math.max(seen[b] || 0, r.at); }
  const T = (bank && bank.topics) || {}, methods = {};
  for (const [id, q] of Object.entries((bank && bank.qs) || {})) {
    if (q.m) (methods[(T[q.k] || {}).course] ||= []).push(id);
  }
  const needed = new Set(current.flatMap((k) => (T[k] || {}).needs || []));
  for (const [k, t] of Object.entries(T)) {
    if (t.at >= today) continue;
    const st = nextStep(hist[k], kinds[k] || t.kinds, noon(t.at), now); if (!st || dk(st.touched || 0) === today) continue;
    const build = needed.has(k) && now - (st.touched || 0) > 5 * DAY;
    if (dk(st.due) > today && !build) continue;
    const mat = materials(bank, k, st, t.course, seen, quiz); if (!mat) continue;
    out.push({ k, course: t.course, topic: t.topic, kind: st.kind, step: mat.step, why: st.why || '', stuck: !!st.stuck, ids: mat.ids, paper: mat.paper, min: mat.min, rank: st.miss ? 0 : build ? 1 : 2, due: st.due });
  }
  // "Which method?": four mixed prompts, once a course has them for three topics, at most weekly.
  for (const [course, list] of Object.entries(methods)) {
    const ks = new Set(list.map((id) => bank.qs[id].k)), last = Math.max(0, ...list.map((id) => seen[id] || 0));
    if (!course || ks.size < 3 || now - last < 6.5 * DAY || out.some((x) => x.course === course && x.step === 'method')) continue;
    const pick = [], from = new Set();
    for (const id of oldest(list, seen)) if (pick.length < 4 && !from.has(bank.qs[id].k)) { pick.push(id); from.add(bank.qs[id].k); }
    out.push({ k: '', course, topic: 'which method?', kind: 'prac', step: 'method', why: '', stuck: false, ids: pick, paper: '', min: 2, rank: 2, due: last ? last + 7 * DAY : now });
  }
  return out.sort((a, b) => a.rank - b.rank || a.due - b.due);
}
// As many as fit in the minutes left, in order.
export function fitDaily(list, left) {
  const out = []; let min = 0;
  for (const c of list) { if (out.length >= 5 || min + c.min > left) continue; out.push(c); min += c.min; }
  return { list: out, min: out.length ? Math.max(2, Math.round(min)) : 0 };
}

// The screens of one review, in order. t: 'q' a question, 'paper' a problem on paper (mode ex, setup or solve), 'idea' a slide.
export function lectureSteps({ qs, rv = {}, kinds, paper = true }) {
  const mode = firstPaper(kinds), p = (rv.practice || [])[0], k = (qs[0] || {}).k || null;
  const q = qs.slice(0, KINDS[kinds[0]].qs).map((x) => ({ t: 'q', q: x, k: x.k, s: 'q', idea: x.idea || null }));
  const sheet = paper && mode && p ? [{ t: 'paper', p, k, mode, id: p.id }] : [];
  return mode === 'ex' ? [...sheet, ...q] : [...q, ...sheet];
}
export function dailySteps(list, { items = [], papers = {}, ideas = {} }, today) {
  const by = Object.fromEntries(items.map((q) => [q.id, q])), out = [];
  for (const c of list) {
    const p = papers[c.paper], idea = ideas[c.k] || {}, tag = { k: c.k, course: c.course, topic: c.topic, why: c.why };
    const qs = c.ids.map((id) => by[id]).filter(Boolean);
    if (c.step === 'explain') {
      const slide = (qs[0] || {}).idea || idea[0];
      if (slide) out.push({ t: 'idea', idea: slide, ...tag });
      if (p) out.push({ t: 'paper', p, mode: 'ex', id: `${c.paper}~${today}x`, ...tag });
    } else if (p) out.push({ t: 'paper', p, mode: c.step, id: `${c.paper}~${today}`, ...tag });
    for (const q of qs) out.push({ t: 'q', q, s: c.step === 'method' ? 'method' : 'q', idea: q.idea || null, id: `${q.id}~${today}`, ...tag, k: c.k || q.k });
  }
  return out;
}
// A solution with each numbered step on its own line.
export const stepLines = (text) => String(text || '').split(/\s+(?=\d\)\s)/).join('\n');
// A solution's steps ("1) … 2) …"); the first half is the setup.
export function setupOf(text) {
  const parts = String(text || '').split(/\s+(?=\d\)\s)/).filter(Boolean);
  return parts.length < 2 ? String(text || '') : parts.slice(0, Math.ceil(parts.length / 2)).join('\n');
}
