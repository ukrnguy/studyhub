// The Winter 2027 timetable as it stands in the calendar (titles and times only). One entry per weekly class.
const WEEKLY = [
  ['Mon', '09:00', '09:50', 'EN PH 131 LEC', 'CCIS L2-200'], ['Mon', '10:00', '10:50', 'MATH 101 LEC', 'ETLC E1-013'], ['Mon', '12:00', '12:50', 'MATH 102 LEC', 'T L-12'], ['Mon', '16:00', '16:50', 'MATH 101 LAB', 'CAB 369'],
  ['Tue', '08:00', '09:20', 'ENGL 199 LEC', 'T 1-105'], ['Tue', '09:30', '10:50', 'CHEM 105 LEC', 'CCIS 1-440'], ['Tue', '12:30', '12:50', 'ENGG 160 LEC', 'CCIS 1-140'], ['Tue', '13:00', '13:50', 'ENGG 160 LAB', 'CCIS 1-140'],
  ['Wed', '09:00', '09:50', 'EN PH 131 LEC', 'CCIS L2-200'], ['Wed', '10:00', '10:50', 'MATH 101 LEC', 'ETLC E1-013'], ['Wed', '12:00', '12:50', 'MATH 102 LEC', 'T L-12'], ['Wed', '13:00', '13:50', 'EN PH 131 SEM', 'ETLC E1-013'], ['Wed', '14:00', '16:50', 'EN PH 131 LAB', 'CCIS L2-203'],
  ['Thu', '08:00', '09:20', 'ENGL 199 LEC', 'T 1-105'], ['Thu', '09:30', '10:50', 'CHEM 105 LEC', 'CCIS 1-440'],
  ['Fri', '09:00', '09:50', 'EN PH 131 LEC', 'CCIS L2-200'], ['Fri', '10:00', '10:50', 'MATH 101 LEC', 'ETLC E1-013'], ['Fri', '12:00', '12:50', 'MATH 102 LEC', 'T L-12'], ['Fri', '16:00', '16:50', 'MATH 102 LAB', 'CAB 281'],
];
export const at = (key, hm) => new Date(`${key}T${hm}:00-06:00`);
const addDays = (key, n) => new Date(Date.parse(`${key}T12:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
export const winterCalendar = (weeks = 3) => Array.from({ length: weeks }, (_, w) => WEEKLY.map(([dow, a, b, title, where]) => {
  const key = addDays('2027-01-04', w * 7 + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(dow));
  return { start: at(key, a), end: at(key, b), title, where, allDay: false };
})).flat();
