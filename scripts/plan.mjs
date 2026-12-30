// Week planner and suggestion builder. Pure functions: no network, testable.
//
// Planner rules (sources are in config/suggestions.json):
//  1. Finish-ahead: work due Mon–Fri is placed on the weekend before it when one is available.
//  2. Buffer: nothing is planned for its own due day; the latest slot is the day before.
//  3. Weekdays keep lectures and labs, plus at most three short spaced review blocks a week.
//  4. Blocks go in the afternoon focus window first, then the evening.

import { TERM, codeIn, courseInfo, hasCheck, labIn, lectureIn, slug } from '../public/courses.js';
import { addedBlocks, addedItem, span } from '../public/neglect.js';
import { MID, STAGES, WINDOW, planSessions, sessionSub, sessionTitle } from '../public/midterm.js';
import { COLD } from '../public/cold.js';
import { orderDay } from '../public/order.js';
import { BUDGET, KINDS, firstPaper, fitDaily, fitDay, guessKinds, historyBy, nextStep } from '../public/review.js';

// Alberta is on UTC-6 all year. A fixed offset avoids depending on each machine's timezone data.
const TZ = 'Etc/GMT+6';
const fmt = (opts) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, ...opts });
export const dayKey = (d) => fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const dayLabel = (d) => fmt({ weekday: 'short', month: 'short', day: 'numeric' }).format(d);
export const hm = (d) => fmt({ hour: '2-digit', minute: '2-digit', hour12: false }).format(d).replace(/^24/, '00');
const weekday = (d) => fmt({ weekday: 'short' }).format(d);
const hmNum = (ms) => { const [h, m] = hm(new Date(ms)).split(':').map(Number); return h * 60 + m; };
export const localHour = (d) => Number(fmt({ hour: '2-digit', hour12: false }).format(d).replace(/^24/, '00'));

// Local wall-clock time in Edmonton -> Date.
export function zoned(key, minutes) {
  const [y, m, d] = key.split('-').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, 0, minutes));
  const p = Object.fromEntries(fmt({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(guess).map((x) => [x.type, x.value]));
  const shown = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute));
  return new Date(guess.getTime() - (shown - guess.getTime()));
}

// A time from the calendar feed -> Date. The feed still carries Alberta's old rule (clocks back in November),
// which put every repeating event an hour late in winter, so Edmonton times are read off the wall clock.
export function calDate(t) {
  if (t.isDate || !t.zone || t.zone.tzid !== 'America/Edmonton') return t.toJSDate();
  return new Date(Date.UTC(t.year, t.month - 1, t.day, t.hour + 6, t.minute, t.second));
}

// Research-backed rules. Each number below is used by the planner; the text is shown in the app.
export const RULES = [
  { id: 'ahead', rule: 'Work due Monday to Friday is placed on the weekend before, and nothing is planned for its own due day.', why: 'Your own Canvas data: late and last-hour hand-ins cluster on due days.', evidence: 'Your data', sourceTitle: 'Hand-in timing in the Week tab', sourceUrl: '' },
  { id: 'spacing', rule: 'A topic comes back after about 15% of the days left until that final (2 to 7 days).', why: 'The best gap between study sessions grows with the time until the test: about 20% of it for tests a few weeks away.', evidence: 'Strong', sourceTitle: 'Cepeda et al. 2008, Psychological Science', sourceUrl: 'https://doi.org/10.1111/j.1467-9280.2008.02209.x' },
  { id: 'mix', rule: 'Review blocks rotate between courses and ask for mixed problem types.', why: 'Meta-analysis of 59 studies: mixed practice beats blocked practice (g = 0.42), most for similar-looking and complex material.', evidence: 'Moderate', sourceTitle: 'Brunmair & Richter 2019, Psychological Bulletin', sourceUrl: 'https://doi.org/10.1037/bul0000209' },
  { id: 'padding', rule: 'Time guesses are learned from your finished work: the full timer time on each task, by kind (quiz, homework, report). Until there is enough of it, 25% is added.', why: 'Students predicted 33.9 days for a thesis and took 55.5; only about 30% finished when they predicted.', evidence: 'Moderate', sourceTitle: 'Buehler, Griffin & Ross 1994, JPSP', sourceUrl: 'https://doi.org/10.1037/0022-3514.67.3.366' },
  { id: 'breaks', rule: 'Blocks are capped at 90 minutes with a 15-minute break after each (20 after a long one).', why: 'Meta-analysis of 22 samples: short breaks raise vigor (d = 0.36) and cut fatigue (d = 0.35); demanding work needs breaks longer than 10 minutes.', evidence: 'Moderate', sourceTitle: 'Albulescu et al. 2022, PLOS ONE', sourceUrl: 'https://doi.org/10.1371/journal.pone.0272460' },
  { id: 'exercise', rule: 'When you train during the day, the review block goes about 30 minutes after it when that slot is free.', why: 'A single exercise session gives a small boost to thinking afterwards (g = 0.10 across 79 studies).', evidence: 'Weak', sourceTitle: 'Chang et al. 2012, Brain Research', sourceUrl: 'https://doi.org/10.1016/j.brainres.2012.02.068' },
  { id: 'lecture', rule: 'Each lecture gets a short review the same day, picked by its topic: cards for something to memorize, a paper problem for something to practise, a "why" question for an idea, a solved example for something complicated. All of a day\'s reviews together stop at 20 minutes, and homework on the topic replaces the paper problem. The reason you tap after a miss decides what comes next.', why: 'A test on the same day as the class raised exam scores by about 10%. Across 222 classroom studies, targeted questions beat "write down everything you remember", and feedback after each answer added to the gain. Restudying right after a test is worth more than restudying cold (test-potentiated learning).', evidence: 'Strong', sourceTitle: 'Yang et al. 2021, Psychological Bulletin; Lyle & Crawford 2011', sourceUrl: 'https://doi.org/10.1037/bul0000309' },
  { id: 'ceiling', rule: 'Inside 3 weeks of a final the cap rises to 3 hours on class days and 4 hours on days with no classes (plus one 40-minute review). It never goes past that.', why: 'People at the top of demanding fields sustain about 4 hours a day of full-concentration practice, in sessions of about 90 minutes; more hours came with lower quality, not more learning.', evidence: 'Moderate', sourceTitle: 'Ericsson, Krampe & Tesch-Romer 1993, Psychological Review', sourceUrl: 'https://doi.org/10.1037/0033-295X.100.3.363' },
  { id: 'labs', rule: 'Study labs (MATH 101, MATH 102) get up to 2 hours of prep, the lab assignment included, split over two of the three days before. Prelabs (EN PH 131) get 30 minutes the day before. Labs in the first week of term get none. Extra homework is offered in "I have N minutes", never planned.', why: 'The same hours spread over two sessions are retained better than one session the night before.', evidence: 'Strong', sourceTitle: 'Cepeda et al. 2006, Psychological Bulletin', sourceUrl: 'https://doi.org/10.1037/0033-2909.132.3.354' },
  { id: 'midterm', rule: 'From 12 days before a midterm, about four short sessions a week go to its tested topics: find the gaps, rehearse against the clock 5 or 6 days before with the last tenth for checking, fix what that shows by the reason you missed it, and a light evening before. Longer review blocks wait until it is over.', why: 'Practice tests beat rereading for later test scores (g = 0.50 across 159 comparisons), and spreading them over days beats one long session.', evidence: 'Strong', sourceTitle: 'Rowland 2014, Psychological Bulletin', sourceUrl: 'https://doi.org/10.1037/a0037559' },
  { id: 'cold', rule: 'From January 14, one closed-book set on CHEM after Thursday\'s lecture takes the place of the longer review blocks: 25 minutes, or one problem in a heavy week. Homework goes first. If you skip it, it waits until Sunday and is then gone. A midterm within a week replaces it.', why: 'Quizzing raised results by a medium amount across 222 classroom studies (0.50), but only about 0.10 against other active study. The 25 minutes and the Thursday are judgement calls.', evidence: 'Moderate', sourceTitle: 'Yang et al. 2021, Psychological Bulletin', sourceUrl: 'https://doi.org/10.1037/bul0000309' },
  { id: 'day', rule: 'Lunch and dinner are kept free (35 minutes, 20 on a tight day), 15 minutes are kept for the walk before and after each class, and a block of 25 minutes or more only goes in a free stretch of at least 45 minutes.', why: 'Your own setup: Lister is a 10 to 15 minute walk from class, and short gaps between classes are not usable for real work.', evidence: 'Your data', sourceTitle: 'Your answers, Nov 14', sourceUrl: '' },
  { id: 'limits', rule: 'Planned work is capped at 2.5 hours on weekdays (plus one 40-minute review) and 4 hours on weekend days. Evenings are used only when something is due within 2 days, and nothing ends after 22:00.', why: 'Switching off from work in free time goes with less exhaustion, better sleep and better performance (86 studies, 38,124 people; correlational). Sleep across the weeks before a test tracks grades.', evidence: 'Moderate', sourceTitle: 'Wendsche & Lohmann-Haislah 2017, Frontiers in Psychology', sourceUrl: 'https://doi.org/10.3389/fpsyg.2016.02072' },
  { id: 'sleep', rule: 'When your Garmin shows 3 of the last 5 nights under 6 hours of sleep, optional work today and tomorrow is cut by 25%. Work due within 2 days and lab prep are never cut.', why: 'Sleeping 6 hours or less for two weeks caused thinking deficits like up to 2 nights with no sleep at all, and people did not notice it in themselves. The 3-of-5 nights and 25% are judgment calls.', evidence: 'Strong', sourceTitle: 'Van Dongen et al. 2003, Sleep', sourceUrl: 'https://doi.org/10.1093/sleep/26.2.117' },
  { id: 'recovery', rule: 'On a low-recovery morning (Body Battery peak under 40, or HRV status low), work not due within 2 days moves to a later day when there is room; reviews stay. Nothing is cut.', why: 'Body Battery and HRV status are Garmin\'s own estimates and are not shown to predict study performance, so they only reorder the plan, never shrink it.', evidence: 'Weak', sourceTitle: 'Garmin Body Battery and HRV status (Garmin\'s own estimates)', sourceUrl: '' },
  { id: 'progress', rule: 'The Today tab counts what you finished in the last 7 days.', why: 'In about 12,000 daily diary entries from 238 people, progress on meaningful work was the most common feature of the best days. Workplace study, not students.', evidence: 'Weak', sourceTitle: 'Amabile & Kramer 2011, Harvard Business Review', sourceUrl: 'https://hbr.org/2011/05/the-power-of-small-wins' },
];
// With the day in order instead of by the clock: what changes in the list above.
const ORDER_RULES = [
  { id: 'order', rule: 'Study work has no clock time. Each day gets an amount and an order: what is due that day or the next, then what you added, that day\'s lectures, later deadlines by date, and reviews last. Time you already studied today comes off the rest of today, and a long day makes the next one lighter.', why: 'From Nov 14 to Dec 4 you studied about 68 of 78 planned hours, but on other days and at other hours than planned; 42% of it started after 18:00.', evidence: 'Your data', sourceTitle: 'Your study timer', sourceUrl: '' },
  { id: 'limits', rule: 'Planned work is capped at 2.5 hours on weekdays (plus one 40-minute review) and 4 hours on weekend days. Which hours you use is up to you, but the plan never counts on time after 22:00.', why: 'Switching off from work in free time goes with less exhaustion, better sleep and better performance (86 studies, 38,124 people; correlational). Sleep across the weeks before a test tracks grades.', evidence: 'Moderate', sourceTitle: 'Wendsche & Lohmann-Haislah 2017, Frontiers in Psychology', sourceUrl: 'https://doi.org/10.3389/fpsyg.2016.02072' },
];
const orderedRules = () => [ORDER_RULES[0], ...RULES.filter((r) => r.id !== 'exercise').map((r) => ORDER_RULES.find((o) => o.id === r.id) || r)];
export const NOT_USED = 'Not used: self-set, evenly spaced deadlines. The 2002 study behind that advice failed to replicate in 2026.';
const PAD = 1.25, MAX_BLOCK = 90, CAP_WEEKDAY = 150, CAP_WEEKEND = 240, CAP_STRETCH_CLASS = 180, CAP_STRETCH_FREE = 240, STRETCH_DAYS = 21;
const CLASS = /\b(LEC|LAB|SEM)\b/;
const WALK = 15, MIN_GAP = 45;
const COLD_FULL_UP_TO = 0.8;   // the full Cold Start needs a fifth of the limits free from its day to Sunday; a judgement call
// A lecture review: what is in it depends on the topic's type (public/review.js), and all of a day's reviews share one budget.
const ckSub = (ck) => {
  const p = ck.paper ? { ex: 'a solved example', solve: 'a paper problem' }[firstPaper(ck.kinds)] : '', n = Math.min(ck.n, KINDS[ck.kinds[0]].qs);
  return `${KINDS[ck.kinds[0]].n} · ${n} question${n === 1 ? '' : 's'}${p ? ` and ${p}` : ''} · about ${ck.min} min${ck.covered && firstPaper(ck.kinds) ? ` · no paper problem, ${ck.covered} covers it` : ''}`;
};
const HOMEWORK = /\b(homework|hw ?\d*|assignment|problem set|webwork|worksheet)\b/i;
const RECAP_MIN = 5;
// Lab preparation and post-lab work, per course, live in public/courses.js. A lab in the first week of term gets neither:
// nothing has been taught yet.
const firstWeek = (key) => { const n = (Date.parse(key) - Date.parse(TERM.start)) / 86400e3; return n >= 0 && n < 7; };
// Post-lab work: the report/assignment for a lab is due a week after it, at 14:00 (a Friday lab is due next Friday 2 pm).
// If Canvas already lists that course's lab work due around then, that task is planned instead and this one is skipped.
// Meals: protected windows. Normal 35 minutes; 20 when the day is tight (he eats faster between labs).
const MEALS = [{ n: 'Lunch', from: 11 * 60, to: 14 * 60 + 30, aim: 12 * 60 + 15 }, { n: 'Dinner', from: 17 * 60, to: 19 * 60 + 45, aim: 18 * 60 }];
export const TRAINING = /(train|run\b|ride|bike|cycling|gym|swim|workout|practice)/i;
const HARD = /\b(interval|intervals|tempo|threshold|race|hard|vo2|hills?|sprints?|fartlek|ftp|max)\b/i;
// Health (Garmin Personal API): sleep-debt trim and low-recovery reordering.
export const SHORT_NIGHT = 360, NIGHT_WINDOW = 5;
const SHORT_NIGHTS = 3, TRIM = 0.75, LOW_BB = 40;
export const GARMIN_LABEL = { running: 'Run', trail_running: 'Trail run', treadmill_running: 'Treadmill run', cycling: 'Ride', road_biking: 'Ride', mountain_biking: 'MTB ride', gravel_cycling: 'Gravel ride', indoor_cycling: 'Indoor ride', virtual_ride: 'Indoor ride', strength_training: 'Strength', lap_swimming: 'Swim', walking: 'Walk', hiking: 'Hike' };

// health = { nights: [{ date, min }], bbPeak: { [date]: n }, hrv: { [date]: status }, activities: [{ start, end, type }] }
export function healthFlags(health, todayKey) {
  if (!health) return { debt: false, low: false, short: 0, measured: 0 };
  const recent = (health.nights || []).filter((n) => n.date <= todayKey).sort((a, b) => b.date.localeCompare(a.date)).slice(0, NIGHT_WINDOW);
  const short = recent.filter((n) => n.min > 0 && n.min < SHORT_NIGHT).length;
  const bb = (health.bbPeak || {})[todayKey], hrv = String((health.hrv || {})[todayKey] || '');
  const lowBB = typeof bb === 'number' && bb > 0 && bb < LOW_BB, lowHrv = /^(LOW|POOR)$/i.test(hrv);
  return { debt: short >= SHORT_NIGHTS, low: lowBB || lowHrv, short, measured: recent.length, bb, hrv, lowBB, lowHrv };
}

const EXAM = /\b(exam|midterm|final)\b/i;
const NOT_WORK = /\b(survey|pick up|return|register|sign up|see |attend|pickup)\b/i;
const REVIEW_EVENT = /(mixed set|warm-up|review|study block|retrieval)/i;
// Only courses with lecture checks: the others have roll call but no recap, check or catch-up.
const checkedLecture = (title) => { const c = lectureIn(title); return hasCheck(c) ? c : ''; };

// How long each kind of work really takes him, learned from finished to-dos (scripts/guess.mjs). Without it: 25% on top.
const factorOf = (learned, title, code) => (learned && learned.factor ? learned.factor(title, code) : PAD);
// A "Minutes: N" line in the task's description (or a Todoist duration) wins over the guess from its title.
export const taskMinutes = (t) => {
  const m = String((t && t.description) || '').match(/^Minutes:\s*(\d{1,3})\s*$/m);
  if (m) return Number(m[1]);
  return t && t.duration && t.duration.unit === 'minute' && t.duration.amount > 0 ? t.duration.amount : estimateMinutes((t && (t.content || t.title)) || '');
};
export function estimateMinutes(title) {
  if (/ENGG ?1[06]0/i.test(title)) return 30;
  if (/lab report|report/i.test(title)) return 120;
  if (/\blab\b/i.test(title)) return 120;
  if (/assignment/i.test(title)) return 90;
  if (/quiz|homework|\bhw\b/i.test(title)) return 60;
  return 45;
}

export const topicKey = (code, topic) => 'rv-' + `${code}-${topic}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function buildWeek({ now, calItems, pastLabs = [], tasks, grades, exams = [], topics = [], reviewed = {}, learned = null, logged = {}, commit = null, opens = {}, checks = [], lectureMiss = {}, practiced = {}, doneIds = [], health = null, attend = {}, review = {}, neglect = {}, midterms = {}, cold = {}, order = false, studied = { today: 0, before: 0, planned: 0 } }) {
  const doneSet = new Set(doneIds);
  // Plan to the end of term: every dated to-do up to the last final gets its time, not just the next 12 days.
  const lastExam = exams.map((e) => e.date).sort().pop();
  const HORIZON = Math.min(45, Math.max(12, lastExam ? Math.round((Date.parse(lastExam + 'T12:00:00Z') - now.getTime()) / 86400e3) + 2 : 12));
  const days = [];
  for (let i = 0; i < HORIZON; i++) {
    const key = dayKey(new Date(now.getTime() + i * 86400e3));
    const date = zoned(key, 12 * 60);
    days.push({ key, label: dayLabel(date), dow: weekday(date), busy: [], classes: [], items: [], planned: 0, trainingEnd: 0, lastEnd: 0 });
  }
  const byKey = Object.fromEntries(days.map((d) => [d.key, d]));

  for (const it of calItems) {
    const key = it.allDay ? it.start.toISOString().slice(0, 10) : dayKey(it.start);
    const day = byKey[key];
    if (!day) continue;
    day.items.push({ kind: 'event', sort: it.allDay ? 0 : it.start.getTime(), endMs: it.allDay ? 0 : it.end.getTime(), time: it.allDay ? 'all day' : `${hm(it.start)}–${hm(it.end)}`, title: it.title, where: it.where || '' });
    // Classes: 15 minutes each side for the walk (Lister to campus is 10-15 min). Other events: 10.
    const walk = CLASS.test(it.title) ? WALK : 10;
    if (!it.allDay) day.busy.push([it.start.getTime() - walk * 60e3, it.end.getTime() + walk * 60e3]);
    if (!it.allDay && CLASS.test(it.title)) day.classes.push([it.start.getTime(), it.end.getTime()]);
    if (!it.allDay && TRAINING.test(it.title)) day.trainingEnd = Math.max(day.trainingEnd, it.end.getTime());
  }
  // Workouts recorded on the Garmin: shown on their day, they count as training for the review-after-exercise rule.
  // A planned calendar workout that overlaps one is marked done instead of drawn twice.
  for (const a of (health && health.activities) || []) {
    const day = byKey[dayKey(new Date(a.start))];
    if (!day || !(a.end > a.start)) continue;
    const label = GARMIN_LABEL[a.type] || 'Workout', mins = Math.round((a.end - a.start) / 60000);
    const twin = day.items.find((i) => i.kind === 'event' && TRAINING.test(i.title) && !i.garmin && i.sort < a.end + 90 * 60e3 && i.sort > a.start - 3 * 3600e3);
    if (twin) { twin.done = true; twin.sub = `Done on Garmin · ${label}, ${mins} min`; }
    else day.items.push({ kind: 'event', garmin: true, done: true, sort: a.start, endMs: a.end, time: `${hm(new Date(a.start))}–${hm(new Date(a.end))}`, title: `${label} · ${mins} min`, sub: 'Recorded on Garmin', where: '' });
    if (a.end > now.getTime() - 86400e3) day.busy.push([a.start, a.end + 30 * 60e3]);
    if (label !== 'Walk') day.trainingEnd = Math.max(day.trainingEnd, a.end);
  }
  // Finals: a workout you put in the calendar gets a heads-up, never a block. Two cases:
  // a long or hard session the day before a final, and a hard session ending within an hour of your usual bedtime
  // in the 2 weeks before a final (Stutz et al. 2019).
  const warnings = [];
  const usualBed = (() => { const b = ((health && health.nights) || []).slice(-7).map((n) => n.bed).filter((x) => x != null).map((x) => (x < 720 ? x + 1440 : x)).sort((p, q) => p - q); return b.length ? b[Math.floor((b.length - 1) / 2)] : null; })();
  for (const d of days) {
    const tomorrow = dayKey(new Date(zoned(d.key, 720).getTime() + 86400e3));
    const fin = exams.find((e) => e.date === tomorrow), near = exams.find((e) => e.date > d.key && (Date.parse(e.date) - Date.parse(d.key)) / 86400e3 <= 14);
    for (const i of d.items) {
      if (i.kind !== 'event' || i.garmin || !i.endMs || !TRAINING.test(i.title)) continue;
      const mins = Math.round((i.endMs - i.sort) / 60000), hard = HARD.test(i.title);
      let text = '';
      if (fin && (hard || mins >= 90)) text = `Day before the ${fin.code} final (${fin.start}): ${hard ? 'a hard session' : `${Math.round(mins / 6) / 10} h`} costs recovery you need tomorrow. Keep it under an hour and easy, or move it.`;
      else if (near && hard && usualBed != null && hmNum(i.endMs) >= usualBed - 60) text = `Finals stretch: this hard session ends within an hour of your usual bedtime, which can delay sleep. Finish it earlier or keep it easy.`;
      if (text) { i.warn = text; i.sub = text; warnings.push({ day: d.key, label: d.label, time: i.time, title: i.title, text, key: `${d.key}|${i.title}|${i.time}` }); }
    }
  }
  // Sleep debt trims the next two days' optional work; a low-recovery morning reorders today.
  const flags = healthFlags(health, days[0].key);
  if (flags.debt) for (const d of days.slice(0, 2)) d.trim = TRIM;
  if (flags.debt) days[0].health = `Short sleep on ${flags.short} of the last ${flags.measured} nights: optional work today and tomorrow is cut by 25%. Deadlines and lab prep stay.`;
  if (flags.low) days[0].health = [days[0].health, `${flags.lowBB ? `Body Battery peaked at ${flags.bb} this morning` : 'HRV status is low this morning'}: work not due within 2 days moves later, reviews stay.`].filter(Boolean).join(' ');

  // In order: minutes already studied today use up today's amount, and a day well past its plan makes this one lighter.
  // Only work that can wait gives way (see allocate).
  if (order) {
    const usual = Math.max(studied.planned || 0, ['Sun', 'Mon'].includes(days[0].dow) ? CAP_WEEKEND : CAP_WEEKDAY), over = studied.before - usual;
    days[0].spent = studied.today;
    if (over >= 45) {
      days[0].ease = Math.round(over);
      days[0].health = [days[0].health, `You studied ${span(studied.before)} yesterday, so today is lighter.`].filter(Boolean).join(' ');
    }
  }

  const todayKey = days[0].key;
  const daysTo = (date) => Math.round((zoned(date, 720) - zoned(todayKey, 720)) / 86400e3);
  for (const e of exams) {
    const day = byKey[e.date];
    if (!day) continue;
    const [h, m] = e.start.split(':').map(Number);
    const start = zoned(e.date, h * 60 + m);
    const end = new Date(start.getTime() + e.hours * 3600e3);
    day.busy.push([start.getTime() - 60 * 60e3, end.getTime() + 30 * 60e3]);
    if (!day.items.some((i) => i.kind === 'event' && /final/i.test(i.title) && i.title.includes(e.code.split(' ')[0])))
      day.items.push({ kind: 'exam', sort: start.getTime(), endMs: end.getTime(), time: `${hm(start)}–${hm(end)}`, title: `${e.code} final exam`, where: e.place });
  }

  // Midterm mode (public/midterm.js): the midterm itself, unless the calendar already shows it.
  const mids = (midterms.list || []).filter((m) => daysTo(m.date) >= 0);
  for (const m of mids) {
    const day = byKey[m.date];
    if (!day || day.items.some((i) => i.kind === 'event' && MID.test(i.title) && codeIn(i.title) === m.code)) continue;
    const row = { kind: 'exam', title: `${m.code} midterm`, where: '' };
    if (!m.start) { day.items.push({ ...row, sort: 0, endMs: 0, time: 'all day' }); continue; }
    const [h, min] = m.start.split(':').map(Number), start = zoned(m.date, h * 60 + min).getTime(), end = start + (m.min || 60) * 60e3;
    day.busy.push([start - 30 * 60e3, end + 30 * 60e3]);
    day.items.push({ ...row, sort: start, endMs: end, time: `${hm(new Date(start))}–${hm(new Date(end))}` });
  }

  const allocate = (day, fromMin, toMin, dur, notBefore = 0, extraCap = 0, firm = false) => {
    const weekendDay = day.dow === 'Sat' || day.dow === 'Sun';
    // The final stretch (3 weeks before any final still ahead of that day): 3 h on class days, 4 h on days with no classes.
    const stretch = exams.some((e) => e.date >= day.key && (Date.parse(e.date) - Date.parse(day.key)) / 86400e3 <= STRETCH_DAYS);
    const classDay = day.items.some((i) => i.kind === 'event' && CLASS.test(i.title));
    const cap = stretch ? Math.max(classDay ? CAP_STRETCH_CLASS : CAP_STRETCH_FREE, weekendDay ? CAP_WEEKEND : CAP_WEEKDAY) : (weekendDay ? CAP_WEEKEND : CAP_WEEKDAY);
    // A lighter day after a long one keeps at least half its usual amount.
    const room = firm ? cap : Math.round(cap * (day.trim || 1)) - Math.min(cap / 2, day.ease || 0) - (day.spent || 0);
    if (day.planned + dur > room + extraCap) return null;
    // Short items (a lecture check) can start right away; longer blocks get 30 minutes' notice.
    let t = Math.max(zoned(day.key, fromMin).getTime(), now.getTime() + (dur <= 20 ? 5 : 30) * 60e3, notBefore);
    t = Math.ceil(t / (15 * 60e3)) * 15 * 60e3;
    const end = Math.min(zoned(day.key, toMin).getTime(), zoned(day.key, 22 * 60).getTime());
    const busy = [...day.busy].sort((a, b) => a[0] - b[0]);
    for (;;) {
      if (t + dur * 60e3 > end) return null;
      const clash = busy.find(([s, e]) => t < e && t + dur * 60e3 > s);
      if (clash) { t = Math.ceil(clash[1] / (15 * 60e3)) * 15 * 60e3; continue; }
      // Real work needs a real gap: a block of 25 min or more only goes in a free stretch of at least 45 minutes.
      if (dur >= 25) {
        const prevEnd = Math.max(zoned(day.key, 0).getTime(), ...busy.filter(([, e]) => e <= t).map(([, e]) => e));
        const nextStart = Math.min(end, ...busy.filter(([s]) => s >= t + dur * 60e3).map(([s]) => s));
        if (nextStart - Math.max(prevEnd, zoned(day.key, fromMin).getTime()) < MIN_GAP * 60e3 && dur < MIN_GAP) {
          const nb = busy.find(([s]) => s >= t + dur * 60e3);
          if (!nb) return null;
          t = Math.ceil(nb[1] / (15 * 60e3)) * 15 * 60e3; continue;
        }
      }
      break;
    }
    day.busy.push([t - 15 * 60e3, t + dur * 60e3 + (dur >= 75 ? 20 : 15) * 60e3]);
    day.planned += dur;
    day.lastEnd = Math.max(day.lastEnd, t + dur * 60e3);
    return [new Date(t), new Date(t + dur * 60e3)];
  };

  // By the clock, work stays in the afternoon. In order, any free time of the day counts, evenings included.
  const anyHour = (d, dur, cap, firm) => (order ? allocate(d, 9 * 60, 22 * 60, dur, 0, cap, firm) : null);

  const today = days[0].key;
  const unplaced = [];
  // Blocks he added from Torque's neglected-course warning keep the time they were given. One that was missed, or that a
  // class has since landed on, moves to the next free slot; two days after its day it is let go.
  for (const a of addedBlocks(neglect)) {
    const key = dayKey(new Date(a.at));
    if (doneSet.has(a.id) || daysTo(key) < -2) continue;
    let day = byKey[key], slot = [new Date(a.at), new Date(a.end)];
    const len = Math.round((a.end - a.at) / 60e3);
    if (day && a.end > now.getTime() && !day.busy.some(([s, e]) => a.at < e && a.end > s)) { day.busy.push([a.at - 15 * 60e3, a.end + 15 * 60e3]); day.planned += len; }
    else { slot = null; for (day of days.slice(0, 3)) { slot = allocate(day, 13 * 60, 18 * 60, len, 0, 60, true) || allocate(day, 9 * 60, 21 * 60, len, 0, 60, true); if (slot) break; } }
    if (!slot) continue;
    const { at, ...row } = addedItem(a.code, { ...a, at: slot[0].getTime(), end: slot[1].getTime() });
    day.items.push({ ...row, sort: at, dayLabel: day.label });
  }
  // Meals first, so nothing is ever planned over lunch or dinner.
  for (const d of days) {
    for (const m of MEALS) {
      const free = (s, len) => !d.busy.some(([a, b]) => s < b && s + len * 60e3 > a);
      let pick = null;
      for (const len of [35, 20]) {
        const opts = [];
        for (let x = m.from; x + len <= m.to; x += 5) { const s = zoned(d.key, x).getTime(); if (free(s, len)) opts.push([Math.abs(x - m.aim), s]); }
        if (opts.length) { opts.sort((a, b) => a[0] - b[0]); pick = [opts[0][1], len]; break; }
      }
      if (!pick) continue;
      const [s, len] = pick;
      d.busy.push([s, s + len * 60e3]);
      d.items.push({ kind: 'meal', sort: s, time: `${hm(new Date(s))}–${hm(new Date(s + len * 60e3))}`, title: m.n, end: s + len * 60e3, id: '' });
    }
  }
  // Lab prep: study labs get up to 2 h in the 3 days before, split in two; prelabs 30 min the day before.
  const extras = [];
  for (const it of calItems) {
    const code = labIn(it.title);
    if (!code || it.allDay || firstWeek(dayKey(it.start))) continue;
    const cfg = courseInfo(code).lab;
    const li = days.findIndex((d) => d.key === dayKey(it.start));
    if (li < 0 || !cfg) continue;
    const base = `lp-${slug(code)}-${days[li].key}`;
    // Same-course assignments due by the lab count as part of the prep.
    const assigned = tasks.filter((t) => t.due && codeIn(t.content) === code && /assignment|homework/i.test(t.content) && String(t.due.date).slice(0, 10) <= days[li].key && String(t.due.date).slice(0, 10) >= (days[Math.max(0, li - 3)] || days[0]).key);
    const total = Math.max(cfg.kind === 'study' ? 45 : 30, cfg.min - assigned.reduce((n, t) => n + taskMinutes(t), 0));
    const parts = cfg.kind === 'study' ? 2 : 1, dur = Math.ceil(total / parts / 15) * 15;
    const pool = cfg.kind === 'study' ? days.slice(Math.max(0, li - 3), li).reverse() : days.slice(Math.max(0, li - 1), li);
    const mine = [], missed = [];
    for (let part = 1; part <= parts; part++) {
      const id = `${base}-${part}`;
      if (doneSet.has(id)) continue;
      let slot = null;
      for (const d of pool.filter((x) => !mine.some((y) => y.day === x))) {
        slot = allocate(d, 13 * 60, 21 * 60, dur, 0, 0, true) || allocate(d, 9 * 60, 22 * 60, dur, 0, 60, true);
        if (slot) { mine.push({ day: d, slot, id }); break; }
      }
      if (!slot && it.start.getTime() > now.getTime()) missed.push({ id, part });
    }
    // Prep that found no slot (lab today or tomorrow, day already full or over) is never dropped: it goes to the free-time list.
    for (const x of missed) extras.unshift({ id: x.id, title: `${code} ${cfg.kind === 'study' ? 'lab prep' : 'prelab'}${parts > 1 ? ` (part ${x.part} of ${parts})` : ''}`, sub: `Before the ${days[li].label.split(',')[0]} lab ${hm(it.start)} · no free slot left`, min: dur, course: code, prep: true, until: it.start.getTime() });
    mine.sort((a, b) => a.slot[0] - b.slot[0]).forEach((x, n) => x.day.items.push({ kind: 'block', lab: true, sort: x.slot[0].getTime(), time: `${hm(x.slot[0])}–${hm(x.slot[1])}`,
      title: cfg.kind === 'study' ? `${code} lab prep${mine.length > 1 ? ` (part ${n + 1} of ${mine.length})` : ''}` : `${code} prelab`,
      sub: `${cfg.kind === 'study' ? (assigned.length ? `Includes ${assigned[0].content.replace(/^[A-Z]+(?: [A-Z]+)? ?\d{3}\s*[—:-]\s*/, '')}` : 'Lab assignment, then the lab topic') : 'Prep for the lab'} · lab ${days[li].label.split(',')[0]} ${hm(it.start)}`,
      id: x.id, dayLabel: x.day.label, need: days[li].key, end: x.slot[1].getTime() }));
    if (cfg.kind === 'study') extras.push({ id: `xp-${base.slice(3)}`, title: `Extra practice: ${code} homework`, sub: `Optional · before the ${days[li].label.split(',')[0]} lab`, min: 45, course: code, until: it.start.getTime() });
  }
  // Post-labs: one block for each lab of the last week, placed from the day after the lab up to the morning it's due.
  const postlabs = [];
  for (const it of [...pastLabs, ...calItems]) {
    const code = labIn(it.title);
    if (!code || it.allDay || firstWeek(dayKey(it.start))) continue;
    const cfg = courseInfo(code).postlab;
    if (!cfg || it.end.getTime() > now.getTime() + 8 * 86400e3) continue;
    const labKey = dayKey(it.start), id = `pl-${slug(code)}-${labKey}`;
    const due = new Date(it.start.getTime() + 7 * 86400e3); due.setTime(Date.parse(`${dayKey(due)}T14:00:00-06:00`));
    if (due.getTime() <= now.getTime() || doneSet.has(id)) continue;
    const dueKey = dayKey(due);
    const canvas = tasks.some((t) => t.due && codeIn(t.content) === code && /\blab\b|report|post-?lab/i.test(t.content) && Math.abs(Date.parse(String(t.due.date).slice(0, 10) + 'T12:00:00Z') - Date.parse(dueKey + 'T12:00:00Z')) <= 86400e3);
    if (canvas) continue;
    // a lab-exam session has no post-lab
    if (tasks.some((t) => t.due && codeIn(t.content) === code && /lab exam/i.test(t.content) && String(t.due.date).slice(0, 10) === labKey)) continue;
    const dur = Math.ceil(cfg.min / 15) * 15, labLabel = new Date(it.start).toLocaleDateString('en-CA', { timeZone: 'America/Edmonton', weekday: 'short', month: 'short', day: 'numeric' });
    const dueDay = days.find((d) => d.key === dueKey);
    let slot = null;
    for (const d of days.filter((x) => x.key > labKey && x.key <= dueKey)) {
      slot = d.key === dueKey ? allocate(d, 8 * 60, 13 * 60, dur, 0, 60, true) : allocate(d, 13 * 60, 21 * 60, dur, 0, 0, true) || allocate(d, 9 * 60, 22 * 60, dur, 0, 60, true);
      if (slot) { slot.day = d; break; }
    }
    const title = `${code} ${cfg.name}`, sub = `Due ${dueDay ? dueDay.label.split(',')[0] : dueKey} 14:00 · lab ${labLabel}`;
    if (slot) slot.day.items.push({ kind: 'block', lab: true, sort: slot[0].getTime(), time: `${hm(slot[0])}–${hm(slot[1])}`, title, sub, id, dayLabel: slot.day.label, need: dueKey, end: slot[1].getTime() });
    if (dueDay) dueDay.items.push({ kind: 'task', sort: due.getTime(), time: 'due 14:00', title, id, dayLabel: dueDay.label });
    if (!postlabs.some((x) => x.id === id)) postlabs.push({ id, title: `${title} (lab ${labLabel})`, opens: '', due: dueKey, est: dur, logged: logged[id] || 0 });
  }
  // Missed lectures (he answered "Missed" in the app's roll call): a 45-minute catch-up, recording or slides, today
  // or tomorrow, before that lecture's check.
  const catchUpEnd = {};
  for (const it of calItems) {
    const code = checkedLecture(it.title);
    if (!code || it.allDay) continue;
    const key = dayKey(it.start);
    const lid = `${slug(code)}-${key}-${hm(it.start).replace(':', '')}`;
    if (!(attend[`at-${lid}`] && attend[`at-${lid}`].v === 'n') || doneSet.has(`cu-${lid}`)) continue;
    const di = days.findIndex((x) => x.key >= key);
    for (const dd of days.slice(Math.max(0, di), Math.max(0, di) + 2)) {
      const cs = allocate(dd, dd.key === key ? hmNum(it.end.getTime()) : 8 * 60, 21 * 60 + 30, 45, it.end.getTime(), 120);
      if (cs) { catchUpEnd[`${code}|${key}`] = cs[1].getTime(); dd.items.push({ kind: 'block', sort: cs[0].getTime(), time: `${hm(cs[0])}–${hm(cs[1])}`, title: `Catch up: ${code} lecture`, sub: 'Recording or slides first, then the lecture check', id: `cu-${lid}`, from: it.end.getTime(), end: cs[1].getTime() }); break; }
    }
  }
  // The day's lecture reviews share one budget. Homework due within a week already practises the topic, so its paper problem goes.
  const homework = (ck) => { const t = tasks.find((x) => x.due && codeIn(x.content) === ck.code && HOMEWORK.test(x.content) && !/\blab\b/i.test(x.content) && String(x.due.date).slice(0, 10) > ck.date && Date.parse(String(x.due.date).slice(0, 10)) - Date.parse(ck.date) <= 7 * 86400e3); return t ? t.content.replace(codeIn(t.content), '').replace(/^[\s:·—–-]+/, '').slice(0, 40) || 'homework' : ''; };
  checks = checks.filter((c) => !c.skip).map((c) => ({ ...c, kinds: c.kinds || ['prac'], covered: c.covered || homework(c) }));
  const skipped = new Set((review.skip || []));
  const dates = [...new Set(checks.map((c) => (c.date < today ? today : c.date)))];
  checks = dates.flatMap((k) => {
    const on = checks.filter((c) => (c.date < today ? today : c.date) === k), waiting = calItems.filter((it) => !it.allDay && dayKey(it.start) === k && checkedLecture(it.title) && !on.some((c) => c.code === checkedLecture(it.title) && c.date === k) && !skipped.has(`lc-${slug(checkedLecture(it.title))}-${k}`)).length;
    return fitDay(on, BUDGET - waiting * RECAP_MIN);
  });
  const ckItem = (ck, extra = '') => ({ kind: 'block', recap: true, check: true, title: `Check: ${ck.code} lecture`, sub: ckSub(ck) + extra, id: ck.id, min: ck.min, paper: ck.paper, covered: ck.covered || '' });
  // Lecture recaps: 5 minutes after each lecture, same day, saying from memory what was taught.
  for (const it of calItems) {
    const code = checkedLecture(it.title);
    if (!code || it.allDay) continue;
    const d = byKey[dayKey(it.start)]; if (!d || it.end.getTime() < now.getTime() - 3 * 3600e3) continue;
    const id = `lr-${slug(code)}-${d.key}`;
    if (d.items.some((i) => i.id === id) || skipped.has(`lc-${slug(code)}-${d.key}`)) continue;
    // Questions on this lecture have arrived: a short check replaces the recap, at least two hours after class.
    const ck = checks.find((c) => c.code === code && c.date === d.key);
    if (ck) {
      if (ck.done || d.items.some((i) => i.id === ck.id)) continue;
      const cs = allocate(d, hmNum(it.end.getTime()), 21 * 60 + 30, ck.min, Math.max(it.end.getTime() + 120 * 60e3, catchUpEnd[`${code}|${d.key}`] || 0), 600) || allocate(d, hmNum(it.end.getTime()), 22 * 60, ck.min, Math.max(it.end.getTime(), catchUpEnd[`${code}|${d.key}`] || 0), 600);
      if (cs) { ck.placed = true; d.items.push({ ...ckItem(ck), from: it.end.getTime() + 120 * 60e3, sort: cs[0].getTime(), time: `${hm(cs[0])}–${hm(cs[1])}`, end: cs[1].getTime() }); }
      continue;
    }
    const slot = allocate(d, hmNum(it.end.getTime()), 21 * 60 + 30, RECAP_MIN, it.end.getTime(), 30);
    if (!slot) continue;
    d.items.push({ kind: 'block', recap: true, sort: slot[0].getTime(), time: `${hm(slot[0])}–${hm(slot[1])}`, title: `Recap: ${code} lecture`, sub: 'Say it from memory, then check the slides', id, min: RECAP_MIN, from: it.end.getTime(), end: slot[1].getTime() });
  }
  // Older topics that are due share what is left of today's budget (not on weekends).
  const oldId = `dr-${today}`, used0 = checks.filter((c) => c.date === today || (!c.done && c.date < today)).reduce((n, c) => n + c.min, 0) + calItems.filter((it) => !it.allDay && dayKey(it.start) === today && checkedLecture(it.title) && !checks.some((c) => c.code === checkedLecture(it.title) && c.date === today) && !skipped.has(`lc-${slug(checkedLecture(it.title))}-${today}`)).length * RECAP_MIN;
  if (!doneSet.has(oldId) && !['Sat', 'Sun'].includes(days[0].dow)) {
    const fit = fitDaily((review.due || []).filter((c) => !c.stuck), Math.min(12, BUDGET - used0));
    if (fit.list.length) {
      const names = [...new Set(fit.list.map((c) => `${c.course} ${c.topic}`))];
      const row = { kind: 'block', recap: true, check: true, title: 'Older topics', sub: `${names.slice(0, 3).join(' · ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''} · about ${fit.min} min`, id: oldId, min: fit.min, steps: fit.list.map(({ rank, due, stuck, min, ...x }) => x) };
      const cs = allocate(days[0], 8 * 60, 22 * 60, fit.min, 0, 600);
      days[0].items.push(cs ? { ...row, sort: cs[0].getTime(), time: `${hm(cs[0])}–${hm(cs[1])}`, end: cs[1].getTime() } : { ...row, sort: zoned(today, 23 * 60 + 58).getTime(), time: 'any time' });
    }
  }
  // Checks from the last two days still unanswered go on today; after that they are dropped, so nothing piles up.
  for (const ck of checks) {
    if (ck.done || ck.placed || ck.date > today) continue;
    const cs = allocate(days[0], 8 * 60, 22 * 60, ck.min, 0, 600);
    const from = ck.date < today ? ' · from ' + dayLabel(zoned(ck.date, 720)) : '';
    if (cs) days[0].items.push({ ...ckItem(ck, from), sort: cs[0].getTime(), time: `${hm(cs[0])}–${hm(cs[1])}`, end: cs[1].getTime() });
    // No free slot left today: it still shows, as an any-time item, so it can be done whenever there is a gap.
    else days[0].items.push({ ...ckItem(ck, from), sort: zoned(today, 23 * 60 + 59).getTime(), time: 'any time' });
  }
  // The week's commitment: a committed to-do must be planned by the end of that week, whatever its due date.
  const commitIds = new Set(((commit && commit.items) || []).filter((x) => x.kind === 'task').map((x) => x.id));
  const commitEnd = commit && commit.end ? days.findIndex((d) => d.key === commit.end) : -1;
  const work = tasks
    .filter((t) => t.due && !EXAM.test(t.content) && !NOT_WORK.test(t.content))
    .map((t) => ({ id: t.id, title: t.content, description: t.description || '', due: String(t.due.date).slice(0, 10), mins: taskMinutes(t) }))
    .filter((t) => t.due >= today && byKey[t.due])
    .sort((a, b) => a.due.localeCompare(b.due));

  // Parts of a split to-do carry their day, a number and their length (task~20270120-1-90), so a part keeps its id while
  // the plan is rebuilt around it, and a finished one still says how much it covered.
  const partsDone = (id) => doneIds.reduce((n, x) => n + (x.startsWith(`${id}~`) ? Number((x.match(/~\d{8}-\d+-(\d+)$/) || [])[1] || 0) : 0), 0);
  const partId = (id, key, dur, used) => { for (let n = 1; ; n++) { const x = `${id}~${key.replace(/-/g, '')}-${n}`; if (!used.has(x) && !doneIds.some((y) => y.startsWith(`${x}-`))) { used.add(x); return `${x}-${dur}`; } } };
  for (const t of work) {
    const dueIdx = days.findIndex((d) => d.key === t.due);
    let lastIdx = Math.max(0, dueIdx - 1);
    const opensAt = opens[t.id] || (String(t.description || '').match(/Opens:\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || '';
    // A committed to-do stays inside its week, unless it only opens after that week ends.
    if (commitIds.has(t.id) && commitEnd >= 0 && !(opensAt && opensAt > commit.end)) lastIdx = Math.min(lastIdx, commitEnd);
    // Work that is not open yet (a lab version released later): nothing before its opening day. The date comes from
    // the app's "Not open yet" button or an "Opens: YYYY-MM-DD" line the Canvas scan writes into the task.
    const opensOn = opens[t.id] || (String(t.description || '').match(/Opens:\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || '';
    const urgent = dueIdx <= 2;
    // Low recovery: today goes last among the days this to-do may use, unless it is due within 2 days.
    const later = (list) => (flags.low && !urgent && list.length > 1 && list[0] === days[0] ? [...list.slice(1), list[0]] : list);
    const candidates = later(days.slice(0, lastIdx + 1).filter((d) => !opensOn || d.key >= opensOn));
    const dueDow = days[dueIdx].dow;
    const weekend = later(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(dueDow) ? candidates.filter((d) => d.dow === 'Sat' || d.dow === 'Sun').sort((a, b) => a.key.localeCompare(b.key)) : []);
    // Padded estimate, split into parts of at most 90 minutes.
    const code = codeIn(t.title);
    // Minutes already logged on this to-do (working ahead) come off the estimate.
    // A part he marked done counts in full, even when the timer ran shorter or not at all.
    const left = (t.mins || estimateMinutes(t.title)) * factorOf(learned, t.title, code) - Math.max(logged[t.id] || 0, partsDone(t.id));
    if (left < 10) continue;
    const total = Math.max(15, Math.ceil(left / 15) * 15);
    const parts = Math.ceil(total / MAX_BLOCK);
    const dur = Math.ceil(total / parts / 15) * 15;
    let placed = 0;
    const mine = [];
    for (let part = 1; part <= parts; part++) {
      let slot = null;
      let rule = '';
      for (const d of weekend) { slot = allocate(d, 10 * 60, 18 * 60, dur, 0, 0, urgent) || anyHour(d, dur, 0, urgent); if (slot) { slot.day = d; rule = 'weekend, ahead of the week'; break; } }
      if (!slot) for (const d of candidates) {
        slot = allocate(d, 13 * 60, 18 * 60, dur, 0, 0, urgent) || (urgent ? allocate(d, 18 * 60 + 30, 22 * 60, dur, 0, 0, true) : null) || anyHour(d, dur, 0, urgent);
        if (slot) { slot.day = d; rule = d.key === t.due ? 'due today' : 'at least a day before it is due'; break; }
      }
      // A deadline beats the daily cap: last resort is any free slot before the due day, evenings included.
      if (!slot) for (const d of [...candidates].reverse()) {
        slot = allocate(d, 10 * 60, 22 * 60, dur, 0, 600, true);
        if (slot) { slot.day = d; rule = 'over your daily cap, no other room'; break; }
      }
      if (!slot) break;
      placed++;
      const it = { kind: 'block', sort: slot[0].getTime(), time: `${hm(slot[0])}–${hm(slot[1])}`, title: t.title, sub: `Due ${days[dueIdx].label}`, rule, id: t.id, dayLabel: slot.day.label, need: t.due, day: slot.day.key, end: slot[1].getTime() };
      slot.day.items.push(it); mine.push(it);
    }
    // Part numbers follow the calendar, so part 1 is always the earliest block.
    // Parts get their own id (task id ~ start minute), so finishing part 1 never crosses off part 2 or closes the task.
    const ids = new Set();
    mine.sort((a, b) => a.sort - b.sort).forEach((it, n) => { const { day } = it; delete it.day; if (parts > 1) { it.title = `${t.title} (part ${n + 1} of ${parts})`; it.task = t.id; it.id = partId(t.id, day, dur, ids); } });
    if (placed < parts) unplaced.push({ id: t.id, title: t.title, due: t.due });
  }

  // Cold Start (public/cold.js): after the homework, so nothing moves for it. When the work from its first open day to Sunday
  // fills most of the daily limits, or some of it did not fit, it is one problem instead of the full set.
  for (const c of cold.weeks || []) {
    const open = days.filter((d) => d.key >= c.key && Date.parse(d.key) - Date.parse(c.key) <= 3 * 86400e3); if (!open.length) continue;
    const limit = open.reduce((n, d) => n + (['Sat', 'Sun'].includes(d.dow) ? CAP_WEEKEND : CAP_WEEKDAY), 0), load = open.reduce((n, d) => n + d.planned + (d.spent || 0), 0);
    const over = open.some((d) => d.items.some((i) => /over your daily cap/.test(i.rule || ''))) || unplaced.some((u) => Date.parse(u.due) - Date.parse(open[open.length - 1].key) <= 86400e3);
    const min = c.short || over || load >= limit * COLD_FULL_UP_TO ? COLD.short : COLD.full;
    const row = { kind: 'block', recap: true, check: true, title: `${COLD.code}: Cold Start`, sub: min === COLD.full ? 'A few older problems with your notes closed, then it stops' : 'One older problem with your notes closed, then done', id: c.id, min, from: c.from };
    let slot = null, on = open[0];
    for (const d of open) { slot = allocate(d, 8 * 60, 21 * 60 + 30, min, c.from, 40); if (slot) { on = d; break; } }
    on.items.push(slot ? { ...row, sort: slot[0].getTime(), time: `${hm(slot[0])}–${hm(slot[1])}`, end: slot[1].getTime() } : { ...row, sort: zoned(on.key, 23 * 60 + 57).getTime(), time: 'any time' });
  }

  // Midterm mode: its sessions go in after the homework, one a day. A session that fits on none of its days is left out.
  const midDays = new Set();
  for (const x of planSessions({ list: mids, now: now.getTime(), done: midterms.done, score: midterms.score })) {
    const firm = x.stage !== 'fix', cap = firm ? 120 : 60, late = x.stage === 'eve' ? 20 * 60 : 21 * 60;
    for (const key of [...x.days].sort((a, b) => midDays.has(a) - midDays.has(b))) {
      const d = byKey[key]; if (!d) continue;
      const slot = allocate(d, 13 * 60, late, x.min, 0, cap, firm) || allocate(d, 9 * 60, late, x.min, 0, cap, firm);
      if (!slot) continue;
      midDays.add(key);
      const left = daysTo((mids.find((m) => m.id === x.mid)).date) - daysTo(key);
      d.items.push({ kind: 'block', recap: true, check: true, sort: slot[0].getTime(), time: `${hm(slot[0])}–${hm(slot[1])}`, title: sessionTitle(x), sub: sessionSub(x, left), id: x.id, need: (mids.find((m) => m.id === x.mid)).date, min: STAGES[x.stage].min, end: slot[1].getTime() });
      break;
    }
  }
  // In the run-up to a midterm the other courses keep their short daily reviews only.
  const runUp = (d) => mids.some((m) => m.date >= d.key && (Date.parse(m.date) - Date.parse(d.key)) / 86400e3 <= WINDOW);

  // Spaced review: at most three weekday blocks, on days with no review already in the calendar.
  // This term's courses have no marks setup until their syllabi are out. Until then they rank by units, once they have
  // taught topics; ENGL and credit-only courses are left out.
  const marked = grades && grades.courses ? grades.courses : [], units = (grades && grades.winterUnits) || {};
  const starting = ((grades && grades.winter) || [])
    .filter((code) => hasCheck(code) && !marked.some((c) => c.code === code) && topics.some((t) => t.course === code))
    .sort((a, b) => (units[b] || 0) - (units[a] || 0));
  const ranked = marked
    .map((c) => {
      const pending = (c.components || []).filter((k) => k.pct == null && /final|midterm/i.test(k.name)).reduce((s, k) => s + k.weight, 0);
      const exam = exams.find((e) => e.code === c.code);
      const left = exam ? daysTo(exam.date) : 30;
      if (left < 0) return { code: c.code, score: -1 };
      return { code: c.code, score: (pending * (100 - (c.current == null ? 75 : c.current))) / Math.sqrt(Math.max(left, 1)) };
    })
    .filter((c) => c.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map((c) => c.code)
    .concat(starting);
  // Topic choice for a review block: open errors first, then never reviewed, then longest ago.
  const used = new Set();
  const lastMs = (t) => Math.max(t.last ? Date.parse(t.last + 'T12:00:00Z') : 0, reviewed[topicKey(t.course, t.topic)] || 0, practiced[topicKey(t.course, t.topic)] || 0);
  const helped = (t) => { const p = practiced[topicKey(t.course, t.topic)] || 0; return p && p >= (reviewed[topicKey(t.course, t.topic)] || 0) && p >= (t.last ? Date.parse(t.last + 'T12:00:00Z') : 0) ? p : 0; };
  const openError = (t) => t.error && !/^fixed/i.test(t.error) && !(reviewed[topicKey(t.course, t.topic)] > 0);
  // A topic with its own questions comes back in the daily reviews, so the longer blocks are for the rest: topics without
  // questions, complicated ones due for a full solve, and ones he didn't get twice in a row.
  const hist = historyBy(review.quiz, review.solved), kindsOf = (t) => (review.kinds || {})[topicKey(t.course, t.topic)] || guessKinds(t.topic);
  const stand = (t) => { const k = topicKey(t.course, t.topic); return (review.banked || {})[k] ? nextStep(hist[k], kindsOf(t), Date.parse(review.banked[k] + 'T18:00:00Z'), now.getTime()) : undefined; };
  const inDaily = (t) => { const st = stand(t); return st !== undefined && !(st && (st.stuck || (st.step === 'solve' && st.kind === 'cx' && st.due <= now.getTime()))); };
  const blockMin = (t) => (t ? { mem: 15, und: 20, prac: 30, cx: 40 }[kindsOf(t)[0]] : 40);
  const blockSub = (t) => ({ mem: 'Cards and recall, no problems', und: 'Say why, then check', prac: 'One or two problems on paper', cx: 'One full problem, alone' }[kindsOf(t)[0]]);
  const poolOf = (code) => {
    const exam = exams.find((e) => e.code === code);
    const gapDays = Math.min(7, Math.max(2, Math.round(0.15 * (exam ? Math.max(daysTo(exam.date), 0) : 30))));
    return topics.filter((t) => t.course === code && !used.has(t.topic) && !inDaily(t) && now.getTime() - lastMs(t) > gapDays * 86400e3);
  };
  const pickTopic = (code) => {
    const pool = poolOf(code);
    pool.sort((a, b) => (openError(b) ? 2 : 0) - (openError(a) ? 2 : 0) || lastMs(a) - lastMs(b));
    if (pool[0]) used.add(pool[0].topic);
    return pool[0] || null;
  };
  // A missed lecture-check question: that topic gets a 25-minute review the day after the miss (today if that has passed).
  for (const t of topics) {
    const k = topicKey(t.course, t.topic), at = lectureMiss[k];
    if (!at || !openError(t) || used.has(t.topic) || inDaily(t)) continue;
    const from = Math.max(0, days.findIndex((d) => d.key > dayKey(new Date(at))));
    for (const d of days.slice(from, from + 3)) {
      if (d.items.some((i) => i.id === k)) break;
      const slot = allocate(d, 13 * 60, 21 * 60 + 30, 25, 0, 40);
      if (!slot) continue;
      used.add(t.topic);
      d.items.push({ kind: 'review', sort: slot[0].getTime(), time: `${hm(slot[0])}–${hm(slot[1])}`, title: `Review: ${t.course} · ${t.topic}`, sub: `Logged error: ${t.error}`, id: k, topicKind: kindsOf(t)[0], end: slot[1].getTime() });
      break;
    }
  }
  // Finals mode: inside three weeks of an exam, up to six review blocks a week, weekends included, every other one on the nearest exam.
  const finalsNear = exams.filter((e) => daysTo(e.date) >= 0 && daysTo(e.date) <= 21 && topics.some((t) => t.course === e.code)).sort((x, y) => x.date.localeCompare(y.date));
  const maxReviews = finalsNear.length ? 6 : 3;
  let reviews = 0;
  for (const d of days.slice(0, 7)) {
    if ((!ranked.length && !finalsNear.length) || reviews >= maxReviews) break;
    if ((d.dow === 'Sat' || d.dow === 'Sun' || runUp(d)) && !finalsNear.length) continue;
    if (d.items.some((i) => i.kind === 'event' && REVIEW_EVENT.test(i.title))) continue;
    const afterTraining = d.trainingEnd && hmNum(d.trainingEnd) >= 9 * 60 && hmNum(d.trainingEnd) <= 17 * 60;
    // A course that is only starting has no older weeks to mix: it gets a block only when one of its topics is due.
    const live = ranked.filter((c) => !starting.includes(c) || poolOf(c).length);
    if (!live.length && !finalsNear.length) break;
    if (cold.on && d.key >= COLD.from && !finalsNear.length) break;   // Cold Start stands in for the longer review blocks
    const code = finalsNear.length && (reviews % 2 === 0 || !live.length) ? finalsNear[0].code : live[reviews % live.length];
    const t = pickTopic(code), len = blockMin(t);
    const slot = (afterTraining ? allocate(d, 9 * 60, 19 * 60, len, d.trainingEnd + 30 * 60e3, 40) : null) || allocate(d, 13 * 60, 18 * 60, len, 0, 40) || anyHour(d, len, 40, false);
    if (!slot) { if (t) used.delete(t.topic); continue; }
    d.items.push(t
      ? { kind: 'review', sort: slot[0].getTime(), time: `${hm(slot[0])}–${hm(slot[1])}`, title: `Review: ${code} · ${t.topic}`, sub: openError(t) ? `Logged error: ${t.error}` : helped(t) ? `Worked on with Claude ${dayLabel(new Date(helped(t))).replace(/^[A-Za-z]+, /, '')} · now without help` : `${lastMs(t) ? '' : 'First review · '}${blockSub(t)}`, id: topicKey(code, t.topic), topicKind: kindsOf(t)[0], end: slot[1].getTime() }
      : { kind: 'review', sort: slot[0].getTime(), time: `${hm(slot[0])}–${hm(slot[1])}`, title: `Review: ${code}`, sub: 'Mixed problems · closed notes', end: slot[1].getTime() });
    reviews++;
  }

  for (const t of tasks) {
    if (!t.due) continue;
    const key = String(t.due.date).slice(0, 10);
    if (!byKey[key]) continue;
    // Todoist gives either a floating local time ("2026-11-13T14:00:00") or an absolute one (ends in Z).
    const raw = String(t.due.datetime || t.due.date);
    let at = zoned(key, 23 * 60 + 59).getTime();
    let time = 'due';
    if (raw.length > 10) {
      if (/Z$|[+-]\d\d:\d\d$/.test(raw)) { const d = new Date(raw); at = d.getTime(); time = `due ${hm(d)}`; }
      else { at = zoned(key, Number(raw.slice(11, 13)) * 60 + Number(raw.slice(14, 16))).getTime(); time = `due ${raw.slice(11, 16)}`; }
    }
    byKey[key].items.push({ kind: 'task', sort: at, time, title: t.content, id: t.id, course: codeIn(t.content) });
  }

  const overdue = tasks
    .filter((t) => t.due && String(t.due.date).slice(0, 10) < today)
    .map((t) => ({ id: t.id, title: t.content, due: String(t.due.date).slice(0, 10) }))
    .sort((a, b) => a.due.localeCompare(b.due));

  return {
    days: days.map((d) => ({ key: d.key, label: d.label, weekend: d.dow === 'Sat' || d.dow === 'Sun', freeAfter: d.lastEnd ? hm(new Date(d.lastEnd)) : '', plannedMin: d.planned, health: d.health || '', trimmed: !!d.trim, items: d.items.sort((a, b) => a.sort - b.sort).map(({ sort, endMs, ...rest }) => ({ ...rest, at: sort, ...(endMs ? { end: endMs } : {}) })) })),
    overdue, unplaced, extras, trainingWarnings: warnings,
    // Every open to-do with its estimate and logged minutes, for the All to-dos list.
    todos: tasks.filter((t) => !EXAM.test(t.content) && !NOT_WORK.test(t.content)).map((t) => {
      const code = codeIn(t.content);
      return { id: t.id, title: t.content, opens: opens[t.id] || (String(t.description || '').match(/Opens:\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || '', due: t.due ? String(t.due.date).slice(0, 10) : '', est: Math.ceil((taskMinutes(t) * factorOf(learned, t.content, code)) / 5) * 5, logged: logged[t.id] || 0, basis: (learned && learned.basis(t.content, code)) || null };
    }).concat(postlabs).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')),
    planned: work.length - unplaced.length,
    finals: exams.map((e) => {
      const mine = topics.filter((t) => t.course === e.code);
      // Readiness map: a topic is ready once it has been reviewed and has no open error.
      const map = mine.map((t) => ({ id: topicKey(t.course, t.topic), t: t.topic, taught: t.taught || '', state: openError(t) ? 'error' : helped(t) ? 'helped' : lastMs(t) ? 'ready' : 'never', err: openError(t) ? String(t.error).slice(0, 120) : '', last: lastMs(t) || 0 }));
      const order = { error: 0, never: 1, helped: 2, ready: 3 };
      const next = [...map].sort((x, y) => order[x.state] - order[y.state] || x.last - y.last)[0] || null;
      return { ...e, daysLeft: daysTo(e.date), topics: mine.length, errors: mine.filter(openError).length, never: mine.filter((t) => !lastMs(t)).length, ready: map.filter((m) => m.state === 'ready').length, map, next: next && next.state !== 'ready' ? next.id : null };
    }).filter((e) => e.daysLeft >= 0).sort((a, b) => a.daysLeft - b.daysLeft),
    rules: 'Work due Mon–Fri goes on the weekend before. Nothing is planned for its own due day. Weekdays keep classes and labs plus up to three short review blocks.',
    rulesList: order ? orderedRules() : RULES, notUsed: NOT_USED,
  };
}

// Suggestions: each has one action, the data behind it, a source and an evidence rating.
export function buildSuggestions({ grades, patterns, week, sources, order = false }) {
  const out = [];
  // Advice about one course stops the day after its final.
  const over = (c) => !!(c.final && c.final.date && c.final.date < week.days[0].key);
  const course = (code) => (grades.courses || []).find((c) => c.code === code && !over(c));
  const comp = (c, name) => (c && c.components.find((k) => k.name === name)) || {};
  const add = (id, action, data) => out.push({ id, action, data, ...sources[id] });

  const enggLate = (patterns.lateItems || []).filter((l) => l.course === 'ENGG 130' && /^Lab/i.test(l.name) && l.minutesLate <= 30);
  const engg = (patterns.byCourse || []).find((c) => c.course === 'ENGG 130');
  if (enggLate.length >= 2 && engg && course('ENGG 130')) {
    add('buzzer', 'In ENGG 130 lab, upload 10 minutes before the session ends.',
      `${enggLate.length} of your ENGG 130 labs were uploaded after the cutoff, each by ${Math.max(...enggLate.map((l) => l.minutesLate))} minutes or less. Your median hand-in for that course is ${engg.medianMarginH} h before the deadline.`);
  }

  const veryLate = (patterns.lateItems || []).filter((l) => l.minutesLate > 24 * 60);
  const nextWeek = week.days.flatMap((d) => d.items.filter((i) => i.kind === 'block' && /weekend/.test(i.rule || '')));
  if (veryLate.length || nextWeek.length) {
    const first = nextWeek[0];
    // The first weekend job in the order the app shows it.
    const satDay = order && first ? week.days.find((d) => d.items.includes(first)) : null;
    const lead = satDay && orderDay(satDay, { now: Date.parse(`${satDay.key}T14:00:00Z`) })[0];
    add('ifthen', lead
      ? `Say this plan out loud once: "When I sit down to study on ${satDay.label.split(',')[0]}, I open ${lead.title} before anything else."`
      : first
      ? `Say this plan out loud once: "When it is ${first.time.split('–')[0]} on ${first.dayLabel}, I open ${first.title} at my desk before anything else."`
      : 'On Saturday at 10:00, open next week\'s first deliverable at your desk before anything else.',
      `Work due next week that is placed on the weekend: ${nextWeek.length}.` + (veryLate.length ? ` ${veryLate[0].course} ${veryLate[0].name} went in ${Math.round(veryLate[0].minutesLate / 1440)} days after it was due.` : ''));
  }

  const phys = course('PHYS 130');
  const hw = comp(phys, 'Homework').pct;
  const mt = comp(phys, 'Midterm').pct;
  if (hw != null && mt != null && hw - mt >= 15) {
    add('timed', 'This week, do one PHYS 130 past-exam section timed and closed-book, then mark it.',
      `PHYS 130 homework is at ${hw}% but the midterm was ${mt}%: a ${Math.round(hw - mt)}-point gap between open and exam conditions. The final is 50% of the course.`);
  }

  const math = course('MATH 100');
  if (math) {
    const pendingW = math.components.filter((k) => k.pct == null).reduce((s, k) => s + k.weight, 0);
    if (pendingW >= 50) {
      const top = math.needed[0] || {};
      add('spacing', 'Start MATH 100 final review now: three 40-minute sessions a week, oldest topics first.',
        `${pendingW}% of MATH 100 is still ungraded exam weight (${math.neededOn}). You need about ${top.final} across it for ${top.grade}.`);
      add('interleave', 'In each MATH 100 review session, mix problem types from different weeks instead of one chapter at a time.',
        `Your calendar already has mixed sets for PHYS 130 but none for MATH 100, where ${pendingW}% of the grade is still to be written.`);
    }
  }

  const next7 = week.days.slice(0, 7);
  const lightest = [...next7].filter((d) => d.freeAfter).sort((a, b) => a.freeAfter.localeCompare(b.freeAfter))[0];
  const total = next7.reduce((n, d) => n + (d.plannedMin || 0), 0);
  if (lightest && total >= 240) {
    const least = order ? [...next7].filter((d) => d.plannedMin).sort((a, b) => a.plannedMin - b.plannedMin)[0] : null;
    add('detach', least ? `Once ${least.label}'s ${least.plannedMin} minutes are done, keep the rest of that day completely free: no coursework, no checking Canvas.` : `Keep ${lightest.label} after ${lightest.freeAfter} completely free: no coursework, no checking Canvas.`,
      `The plan has ${Math.round(total / 6) / 10} hours of work in the next 7 days. ${least ? `${least.label} has the least of it.` : `${lightest.label} is the day that ends earliest.`}`);
  }
  if ((patterns.lateNight || 0) >= 3) {
    add('sleep', 'Move your weekly online quizzes into the weekend block so nothing is submitted after midnight.',
      `${patterns.lateNight} of your Canvas submissions this term went in between midnight and 5 am, most often ${patterns.lateNightTop || 'weekly quizzes'}.`);
  }
  return out;
}
