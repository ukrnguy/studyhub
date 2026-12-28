// The one list of courses: codes, colours, and what the planner does for each. Used by the app and the sync job.
// A new term means editing this file (and TERM below), nothing else. Past courses (past: true) stay so old study time keeps its name.
//   check: its lectures get a same-day check (or recap). Roll call covers every course either way.
//   lab:   prep before each lab. "study" = up to `min` minutes split over two days, "prelab" = one block the day before.
//   postlab: a report or assignment due a week after the lab.
export const TERM = { name: 'Winter 2027', start: '2027-01-04', end: '2027-04-24' };   // first class to last exam (tentative)
export const COURSES = [
  // Winter 2027. Lab prep follows the matching fall course until the January syllabi say otherwise.
  { code: 'EN PH 131', color: '#a48fb0', check: true, lab: { min: 30, kind: 'prelab' } },
  { code: 'MATH 101', color: '#c8a85e', check: true, lab: { min: 120, kind: 'study' } },
  { code: 'MATH 102', color: '#7e9db1', check: true, lab: { min: 120, kind: 'study' } },
  { code: 'CHEM 105', color: '#84a889', check: true },
  { code: 'ENGL 199', color: '#cc8d72', check: false },
  { code: 'ENGG 160', color: '#a89a88', check: false },
  // Fall 2026
  { past: true, code: 'ENGG 130', color: '#7e9db1', check: true, lab: { min: 120, kind: 'study' } },
  { past: true, code: 'MATH 100', color: '#c8a85e', check: true, lab: { min: 120, kind: 'study' } },
  { past: true, code: 'PHYS 130', color: '#a48fb0', check: true, lab: { min: 30, kind: 'prelab' }, postlab: { min: 90, name: 'lab report' } },
  { past: true, code: 'CHEM 103', color: '#84a889', check: true, lab: { min: 30, kind: 'prelab' }, postlab: { min: 60, name: 'postlab assignment' } },
  { past: true, code: 'ENCMP 100', color: '#cc8d72', check: true },
  { past: true, code: 'ENGG 100', color: '#a89a88', check: false },
];

export const CURRENT = COURSES.filter((c) => !c.past);
export const COLORS = Object.fromEntries(COURSES.map((c) => [c.code, c.color]));
export const courseInfo = (code) => COURSES.find((c) => c.code === code) || null;
export const hasCheck = (code) => !!(courseInfo(code) || {}).check;

// "EN PH 131" is also written "ENPH 131" or "ENPH131": every space is optional when reading, and always there when writing.
export const slug = (code) => String(code).replace(/\s/g, '').toLowerCase();
export const codeFromSlug = (s) => (COURSES.find((c) => slug(c.code) === s) || {}).code || '';
const ANY = COURSES.map((c) => c.code.replace(/ /g, ' ?')).join('|');
const IN = new RegExp(`\\b(${ANY})\\b`, 'i'), LAB = new RegExp(`^(${ANY}) LAB\\b`, 'i'), LEC = new RegExp(`^(${ANY}) LEC\\b`, 'i');
const read = (re) => (text) => { const m = String(text ?? '').match(re); return m ? codeFromSlug(slug(m[1])) : ''; };
export const codeIn = read(IN);
export const labIn = read(LAB);
export const lectureIn = read(LEC);

// A code field in a Todoist line: a known course in its usual spelling, any other well-formed code as written, else ''.
export const normCode = (text) => {
  const t = String(text ?? '').trim();
  return codeFromSlug(slug(t)) || (/^[A-Z]+(?: [A-Z]+)? \d+$/.test(t) ? t : '');
};
export const reviewCourse = (title) => (String(title ?? '').match(/^Review: ([A-Z]+(?: [A-Z]+)? \d+)/) || [])[1] || '';
