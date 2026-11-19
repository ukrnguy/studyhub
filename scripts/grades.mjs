// Pure grade maths, kept separate from network code so it can be tested.

const round1 = (x) => Math.round(x * 10) / 10;

// Percent for one Canvas assignment group, counting graded items only.
// drops: number of lowest items to drop (never drops the last remaining item).
export function groupPercent(group, drops = 0) {
  const graded = (group.assignments || [])
    .filter((a) => !a.omit_from_final_grade && a.points_possible > 0 && a.submission && a.submission.score != null)
    .map((a) => ({ score: a.submission.score, pts: a.points_possible }));
  if (!graded.length) return { pct: null, graded: 0, dropped: 0 };
  graded.sort((a, b) => a.score / a.pts - b.score / b.pts);
  const dropped = Math.max(0, Math.min(drops, graded.length - 1));
  const kept = graded.slice(dropped);
  const pct = (kept.reduce((s, a) => s + a.score, 0) / kept.reduce((s, a) => s + a.pts, 0)) * 100;
  return { pct, graded: graded.length, dropped };
}

export function computeCourse(course, shells, manual, cfg) {
  const components = course.components.map((c) => {
    let pct = null;
    let detail = '';
    let classMean = null;
    if (c.type === 'group') {
      const shell = shells[c.course];
      const group = shell && shell.groups.find((g) => g.name === c.group);
      if (!group) detail = 'group not found on Canvas';
      else {
        const drops = c.keepBest ? Math.max(0, c.of - c.keepBest) : (c.dropLowest || 0);
        const r = groupPercent(group, drops);
        pct = r.pct;
        // Class average, when Canvas publishes it and the component is a single exam.
        const marked = (group.assignments || []).filter((a) => a.submission && a.submission.score != null && a.points_possible > 0);
        if (marked.length === 1 && marked[0].score_statistics && marked[0].score_statistics.mean != null) {
          classMean = round1((marked[0].score_statistics.mean / marked[0].points_possible) * 100);
        }
        detail = r.graded ? `${r.graded} graded${r.dropped ? `, lowest ${r.dropped} dropped` : ''}` : 'nothing graded yet';
      }
    } else if (c.type === 'shell') {
      pct = shells[c.course] ? shells[c.course].current : null;
      detail = pct == null ? 'nothing graded yet' : 'from the lab section on Canvas';
    } else if (c.type === 'manual') {
      const v = manual[course.code] ? manual[course.code][c.name] : null;
      pct = typeof v === 'number' ? v : null;
      const src = (manual[course.code] || {})._src || {};
      detail = pct == null ? 'not on Canvas, mark not entered' : src[c.name] || 'entered by hand';
    }
    return { name: c.name, weight: c.weight, pct: pct == null ? null : round1(pct), detail, manual: c.type === 'manual', classMean };
  });

  const known = components.filter((c) => c.pct != null);
  const pending = components.filter((c) => c.pct == null);
  const knownW = known.reduce((s, c) => s + c.weight, 0);
  const pendingW = pending.reduce((s, c) => s + c.weight, 0);
  const earned = known.reduce((s, c) => s + (c.weight * c.pct) / 100, 0);
  const current = knownW ? round1((earned / knownW) * 100) : null;

  const needed = pendingW
    ? (course.scale || cfg.scale).filter(([g]) => (course.showGrades || cfg.showGrades).includes(g)).map(([grade, cutoff]) => {
        const need = ((cutoff - earned) / pendingW) * 100;
        return { grade, final: need <= 0 ? 'secured' : need > 100 ? 'out of reach' : `${Math.ceil(need)}%` };
      })
    : [];

  const shell = shells[course.canvasShell];
  return {
    code: course.code, units: course.units, current, gradedWeight: knownW,
    canvasCurrent: shell && !course.hideCanvasCurrent ? shell.current : null,
    components, needed,
    neededOn: pending.map((c) => c.name).join(' + '),
    gate: course.gate || '', curved: !!course.curved, scaleSource: course.scaleSource || '',
    scale: (course.scale || cfg.scale).map(([g, c, p]) => ({ g, c, p })),
    letter: current == null ? null : letterFor(current, { scale: course.scale || cfg.scale }),
    note: knownW ? `Based on ${knownW}% of the course` : 'No marks available yet',
  };
}

export function letterFor(pct, cfg) {
  for (const [grade, cutoff, points] of cfg.scale) if (pct >= cutoff) return { grade, points };
  return { grade: 'F', points: 0 };
}

export function termGpa(courses, cfg) {
  const withData = courses.filter((c) => c.current != null);
  if (!withData.length) return { gpa: null, note: 'No graded courses yet' };
  const units = withData.reduce((s, c) => s + c.units, 0);
  const gpa = withData.reduce((s, c) => s + c.units * c.letter.points, 0) / units;
  const missing = courses.filter((c) => c.current == null).map((c) => c.code);
  return {
    gpa: Math.round(gpa * 100) / 100,
    note: `Projected from current marks in ${withData.length} of ${courses.length} courses` + (missing.length ? `. Missing: ${missing.join(', ')}` : ''),
  };
}

// Behaviour signal: how close to the deadline work is handed in.
export function submissionPatterns(shells, cfg, now) {
  const rows = [];
  const night = [];
  const hourOf = (iso) => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Etc/GMT+6', hour: '2-digit', hour12: false }).format(new Date(iso))) % 24;
  for (const [id, shell] of Object.entries(shells)) {
    const code = cfg.shellNames[id];
    if (code === 'ENGG 100') continue;
    for (const g of shell.groups) for (const a of g.assignments || []) {
      const s = a.submission || {};
      if (s.submitted_at && hourOf(s.submitted_at) < 5) night.push(`${code} ${g.name}`);
      if (!a.due_at || !s.submitted_at) continue;
      const marginH = (new Date(a.due_at) - new Date(s.submitted_at)) / 3600e3;
      rows.push({ course: code, name: a.name.trim(), due: a.due_at, submitted: s.submitted_at, marginH: Math.round(marginH * 100) / 100, late: !!s.late || marginH < 0 });
    }
  }
  const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const summarise = (list) => ({
    count: list.length,
    late: list.filter((r) => r.late).length,
    lastHour: list.filter((r) => !r.late && r.marginH < 1).length,
    lastDay: list.filter((r) => !r.late && r.marginH >= 1 && r.marginH < 24).length,
    early: list.filter((r) => r.marginH >= 24).length,
    medianMarginH: median(list.map((r) => r.marginH)) == null ? null : round1(median(list.map((r) => r.marginH))),
  });
  const byCourse = {};
  for (const r of rows) (byCourse[r.course] ||= []).push(r);
  const nightCount = {};
  for (const n of night) nightCount[n] = (nightCount[n] || 0) + 1;
  const top = Object.entries(nightCount).sort((a, b) => b[1] - a[1])[0];
  return {
    lateNight: night.length,
    lateNightTop: top ? top[0] : '',
    total: rows.length,
    overall: summarise(rows),
    byCourse: Object.entries(byCourse).map(([course, list]) => ({ course, ...summarise(list) })),
    lateItems: rows.filter((r) => r.late).sort((a, b) => b.due.localeCompare(a.due)).map((r) => ({ course: r.course, name: r.name, due: r.due, minutesLate: Math.round(-r.marginH * 60) })),
  };
}
