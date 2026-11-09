// One-off: print the shape of each data source so the sync job can be mapped to it.
const C = 'https://canvas.ualberta.ca/api/v1';
const H = { Authorization: `Bearer ${process.env.CANVAS_TOKEN}` };
async function all(url) {
  const out = [];
  while (url) {
    const r = await fetch(url, { headers: H });
    if (!r.ok) throw new Error(`Canvas ${r.status} ${url.split('?')[0]}`);
    out.push(...await r.json());
    const next = (r.headers.get('link') || '').split(',').find((l) => l.includes('rel="next"'));
    url = next ? next.slice(next.indexOf('<') + 1, next.indexOf('>')) : null;
  }
  return out;
}
try {
  const courses = (await all(`${C}/courses?enrollment_state=active&per_page=50&include[]=total_scores`))
    .filter((c) => /Fall 2026/.test(c.name || ''));
  for (const c of courses) {
    const e = (c.enrollments || [])[0] || {};
    console.log(`\n=== ${c.id} | ${c.name} | canvas_current=${e.computed_current_score} | weighted_groups=${c.apply_assignment_group_weights}`);
    const groups = await all(`${C}/courses/${c.id}/assignment_groups?include[]=assignments&include[]=submission&per_page=50`);
    for (const g of groups) {
      console.log(`  [group] ${g.name} | weight=${g.group_weight} | rules=${JSON.stringify(g.rules || {})}`);
      for (const a of g.assignments || []) {
        const s = a.submission || {};
        console.log(`    - ${a.name} | pts=${a.points_possible} | score=${s.score} | due=${a.due_at} | sub=${s.submitted_at} | late=${s.late} | missing=${s.missing} | state=${s.workflow_state} | omit=${a.omit_from_final_grade}`);
      }
    }
  }
} catch (err) { console.log('CANVAS ERROR', err.message); }

try {
  const T = { Authorization: `Bearer ${process.env.TODOIST_TOKEN}` };
  const pr = await fetch('https://api.todoist.com/api/v1/projects?limit=200', { headers: T });
  console.log(`\n=== Todoist projects status ${pr.status}`);
  const pj = await pr.json();
  for (const p of (pj.results || pj)) console.log(`  ${p.id} | ${p.name}`);
} catch (err) { console.log('TODOIST ERROR', err.message); }

try {
  const r = await fetch(process.env.CALENDAR_ICS_URL);
  const t = await r.text();
  const n = (t.match(/BEGIN:VEVENT/g) || []).length;
  console.log(`\n=== Calendar status ${r.status} | events=${n} | rrule_events=${(t.match(/RRULE:/g) || []).length}`);
  const names = [...new Set([...t.matchAll(/^SUMMARY:(.*)$/gm)].map((m) => m[1].trim()))];
  console.log('  distinct titles: ' + names.slice(0, 80).join(' ; '));
} catch (err) { console.log('CALENDAR ERROR', err.message); }
