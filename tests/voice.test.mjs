import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVoice, pickVoice, retiredTags } from '../public/voice.js';
import { torqueState, torqueVoice } from '../public/render.js';
import { mistakeFacts, timingFacts, homeworkVsExam, timetableFacts, neglectFacts, hourFacts, factLines, voiceHistory, saidLines } from '../scripts/voice.mjs';
import { winterCalendar, at } from './fixtures/winter-week.mjs';

const H = 3600e3, DAY = 24 * H, NOON = Date.parse('2027-01-13T12:00:00-06:00');   // a Wednesday
const note = `TORQUE v2 | written 2027-01-10 07:00 Edmonton
FIND | 2027-01-10 | 2027-01-16 | homework timing | One goes in early, one at the buzzer. | https://example.com/a
FIND | 2027-01-10 | 2027-01-14 | Mistakes | Two of these come back. Fix those two. | -
JOKE | 2027-01-10 | 2027-01-31 | statics | Nothing moved for four months. | -
JOKE | 2027-01-10 | 2027-01-31 | timetable | I balance on one wheel. | -
2027-01-10 06:41 | 2027-01-10 11:00 | any | An old-format pep talk. Drink water.
FIND | 2027-01-10 | 2027-01-16 | bad link | Fine text. | javascript:alert(1)
FIND | 2027-01-20 | 2027-01-16 | backwards | Never. | -`;
const items = parseVoice(note), seen = (i, atMs, v = 'seen') => ({ [i.id]: { at: atMs, v, tag: i.tag, kind: i.kind } });

test('the note gives finds and jokes; old lines, wrong dates and unsafe links are left out', () => {
  assert.deepEqual(items.map((i) => i.tag), ['homework timing', 'mistakes', 'statics', 'timetable', 'bad link']);
  assert.equal(items[0].url, 'https://example.com/a'); assert.equal(items[4].url, '');
  assert.equal(parseVoice(`FIND | 2027-01-10 | 2027-01-16 | long | ${'x'.repeat(241)} | -`).length, 0);
});
test('one find a day, the one that expires first; jokes wait their turn', () => {
  const a = pickVoice(items, {}, NOON); assert.equal(a.tag, 'mistakes');
  const said = seen(a, NOON);
  assert.equal(pickVoice(items, said, NOON + H), null);
  assert.equal(pickVoice(items, said, NOON + 4 * H).kind, 'joke');
  assert.equal(pickVoice(items, said, NOON + DAY).kind, 'find');
});
test('no more than three jokes a week, with a day between them', () => {
  const jokes = parseVoice([1, 2, 3, 4, 5].map((n) => `JOKE | 2027-01-01 | 2027-02-28 | j${n} | Joke ${n} | -`).join('\n')), said = {}, days = [];
  for (let t = NOON; t < NOON + 7 * DAY; t += H) { const j = pickVoice(jokes, said, t); if (j) { Object.assign(said, seen(j, t)); days.push(t); } }
  assert.equal(days.length, 3);
  for (let n = 1; n < days.length; n++) assert.ok(days[n] - days[n - 1] >= 44 * H);
});
test('a tap gives another, up to two extra a day', () => {
  const said = {}; let n = 0;
  for (let k = 0; k < 6; k++) { const v = pickVoice(items, said, NOON + k * 60e3, { asked: true }); if (v) { Object.assign(said, seen(v, NOON + k * 60e3)); n++; } }
  assert.equal(n, 3);
});
test('"Knew that" retires every line of that kind', () => {
  const said = seen(items[1], NOON - DAY, 'knew');
  assert.ok(retiredTags(said).has('mistakes'));
  const more = [...items, ...parseVoice('FIND | 2027-01-10 | 2027-01-13 | mistakes | Another one like it. | -')];
  assert.notEqual(pickVoice(more, said, NOON).tag, 'mistakes');
});

const state = (extra = {}) => ({ gotControls: true, controls: {}, data: { torque: { items }, week: { days: [{ key: '2027-01-13', items: [], plannedMin: 0 }], plannedMinByDay: {} } }, ...extra });
test('no jokes on an exam day or the day a bad mark lands; silence when nothing is ready', () => {
  const only = items.filter((i) => i.kind === 'joke');
  const st = (days, alerts) => state({ data: { torque: { items: only }, week: { days }, alerts: { items: alerts || [] } } });
  assert.ok(torqueVoice(st([{ items: [] }]), NOON));
  assert.equal(torqueVoice(st([{ items: [{ title: 'MATH 101 Midterm Exam' }] }]), NOON), null);
  assert.equal(torqueVoice(st([{ items: [] }], [{ tag: 'grade', at: NOON - H, detail: 'Next step\n  Below 70%. Read the marker feedback.' }]), NOON), null);
  assert.equal(torqueVoice(st([{ items: [] }], [{ tag: 'grade', at: NOON - 30 * H, detail: 'Below 70%' }]), NOON).kind, 'joke');
  assert.equal(torqueVoice(state({ data: {} }), NOON), null);
});
test('days off hold his charge, never low; a skipped working day still drains it', () => {
  const run = (daysAgo, m) => ({ s: NOON - daysAgo * DAY, m, p: 60, c: 'MATH 101', t: 'x' });
  const st = (plan, focusLog, rest) => ({ gotControls: true, controls: { focusLog, rest }, data: { week: { days: [{ key: '2027-01-13', items: [], plannedMin: plan['2027-01-13'] || 0 }], plannedMinByDay: plan } } });
  const worked = st({ '2027-01-13': 0, '2027-01-12': 0, '2027-01-11': 120, '2027-01-10': 120 }, [run(2, 120), run(3, 96)]);
  assert.equal(torqueState(worked, NOON).pct, 90);
  assert.equal(torqueState(st({ '2027-01-13': 0, '2027-01-11': 120 }, []), NOON).mood, 'steady');
  assert.equal(torqueState(st({}, []), NOON).mood, 'steady');
  assert.equal(torqueState(st({ '2027-01-13': 120, '2027-01-12': 120, '2027-01-11': 120 }, []), NOON).mood, 'low');
  assert.equal(torqueState(st({ '2027-01-13': 120, '2027-01-12': 120 }, [], { '2027-01-13': true, '2027-01-12': true }), NOON).mood, 'steady');
});

test('comparisons speak only when something stands out', () => {
  const miss = (topic, n) => Array.from({ length: n }, () => ({ mistake: true, course: 'CHEM 105', topic, err: 'Mixed | up a sign' }));
  const m = mistakeFacts([...miss('Rates', 4), ...miss('Cells', 1)]);
  assert.match(m[0].text, /5 logged mistakes\. Rates 4; Cells 1/); assert.equal(mistakeFacts(miss('Rates', 2)).length, 0);
  assert.equal(factLines(m)[0].split('|').length, 3);
  const c = (course, medianMarginH, count = 8, late = 1) => ({ course, medianMarginH, count, late });
  assert.match(timingFacts([c('MATH 101', 60), c('EN PH 131', -1)])[0].text, /MATH 101 3 days early .*EN PH 131 1 h late/);
  assert.equal(timingFacts([c('MATH 101', 10), c('EN PH 131', 6)]).length, 0);
  const marks = (e) => [{ code: 'MATH 101', marks: [...[1, 2, 3].map((n) => ({ n: `Assignment ${n}`, p: 100 })), { n: 'Midterm Exam', p: e }] }];
  assert.match(homeworkVsExam(marks(62))[0].text, /100% \(3 items\), exams 62%/); assert.equal(homeworkVsExam(marks(95)).length, 0);
  const log = (code, m2) => ({ s: NOON - DAY, m: m2, c: code });
  assert.match(neglectFacts([...Array(6)].flatMap(() => [log('MATH 101', 60), log('EN PH 131', 60)]).concat(log('CHEM 105', 30)), ['MATH 101', 'EN PH 131', 'CHEM 105'], NOON)[0].text, /: CHEM 105 0\.5 h/);
  const at2 = (h, f) => ({ s: Date.parse(`2027-01-12T${h}:00:00-06:00`), m: 30, p: 30, f });
  assert.match(hourFacts([...Array(6)].flatMap(() => [at2('09', 1), at2('22', 0)]))[0].text, /100% before noon .* 0% after 21:00/);
});
test('the winter timetable shows its long gap, long day, early starts and free stretches', () => {
  const f = Object.fromEntries(timetableFacts(winterCalendar(), +at('2027-01-04', '07:00')).map((x) => [x.tag, x.text]));
  assert.match(f['course gap'], /CHEM 105: lecture ends Thursday 10:50, the next one is Tuesday 09:30, 5 days/);
  assert.match(f['long day'], /^Wednesday/);
  assert.match(f['early start'], /Tuesday 08:00/);
  assert.match(f['free stretch'], /Friday 12:50 to 16:00/);
});
test('the writer is told what became of each line', () => {
  const log = voiceHistory(voiceHistory([], items.slice(0, 2), 1), items.slice(1, 3), 2);
  assert.equal(log.length, 3); assert.equal(log[0].at, 1);
  const l = saidLines(log, seen(items[0], 5, 'good')); assert.match(l[0], /^SAID \| good \| find \| homework timing/); assert.match(l[1], /not shown/);
});

test('a source keeps its address when Todoist turns it into a titled link', () => {
  const url = (field) => parseVoice(`FIND | 2027-01-01 | 2027-01-02 | tag | Text. | ${field}`)[0].url;
  assert.equal(url('https://example.com/a'), 'https://example.com/a');
  assert.equal(url('[A page - Example](https://example.com/a)'), 'https://example.com/a');
  assert.equal(url('[A page | Example](https://example.com/a_(b))'), 'https://example.com/a_(b)');
  assert.equal(url('-'), '');
  assert.equal(url('[x](javascript:alert(1))'), '');
});
