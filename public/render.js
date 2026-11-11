// Pure view code: takes state, returns HTML strings. No network, so it can be tested with mock data.
export const TABS = { home: 'Today', grades: 'Grades', week: 'Week', agents: 'Agents', suggestions: 'Ideas' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v) => (v == null ? '–' : esc(v) + '%');
export const when = (iso) => {
  if (!iso) return 'never';
  const d = new Date(iso);
  return isNaN(d) ? 'never' : d.toLocaleString('en-CA', { timeZone: 'Etc/GMT+6', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
const empty = (what) => `<p class="empty">No ${what} yet.<br>It appears here after the next sync.</p>`;
const COLORS = { 'ENGG 130': '#6ea8fe', 'MATH 100': '#f2c14e', 'PHYS 130': '#c58af9', 'CHEM 103': '#4fd1a5', 'ENCMP 100': '#ff8f6b', 'ENGG 100': '#8b94a3' };
const courseOf = (title) => { const m = String(title).match(/(ENGG ?130|ENGG ?100|MATH ?100|PHYS ?130|CHEM ?103|ENCMP ?100)/i); return m ? m[1].toUpperCase().replace(/ ?(\d)/, ' $1') : ''; };
const dot = (title) => `<i class="dot" style="background:${COLORS[courseOf(title)] || '#3a4250'}"></i>`;
const tone = (v) => (v == null ? '' : v >= 85 ? 'good' : v >= 73 ? 'warn' : 'bad');
const btn = (act, id, label, extra = '') => `<button class="act" data-act="${act}" data-id="${esc(id)}" ${extra}>${label}</button>`;

function line(i, done) {
  const isDone = i.id && (done.includes(i.id) || done.reviewed[i.id] > 0);
  const title = isDone ? `<s>${esc(i.title)}</s>` : esc(i.title);
  const sub = i.sub || i.where ? `<span class="sub">${esc(i.sub || i.where)}</span>` : '';
  const action = (i.kind === 'task' || i.kind === 'block' || i.kind === 'review') && i.id && !isDone ? btn('done', i.id, 'Done') : '';
  return `<li class="k-${esc(i.kind)}"><span class="t">${esc(i.time)}</span><span class="b">${dot(i.title)}<span>${title}${sub}</span></span>${action}</li>`;
}

function agentDone(state) {
  const list = [...((state.controls && state.controls.doneTasks) || [])];
  list.reviewed = (state.controls && state.controls.reviewed) || {};
  return list;
}
function visibleSuggestions(state) {
  const d = state.data.suggestions;
  const snoozed = (state.controls && state.controls.snoozed) || {};
  return d && Array.isArray(d.items) ? d.items.filter((s) => !(snoozed[s.id] > Date.now())) : [];
}

const views = {
  home(state) {
    const g = state.data.grades;
    const w = state.data.week;
    const a = state.data.agents;
    if (!g && !w) return empty('data');
    const done = agentDone(state);
    let html = '';
    if (g && Array.isArray(g.courses)) {
      const has = typeof g.termGpa === 'number';
      const pos = has ? Math.max(0, Math.min(100, ((g.termGpa - 2) / 2) * 100)) : 0;
      const tpos = ((g.target - 2) / 2) * 100;
      html += `<div class="card hero">
        <div class="row"><div><p class="label">Term GPA · projected</p><p class="huge ${has && g.termGpa >= g.target ? 'good' : 'warn'}">${has ? g.termGpa.toFixed(2) : '–'}</p></div>
        <div class="right"><p class="label">Target</p><p class="big">${esc(g.target)}</p></div></div>
        <div class="meter"><span style="width:${pos}%"></span><b style="left:${tpos}%"></b></div>
        <p class="muted">${esc(g.gpaNote || '')}. Three courses are curved, so this is an estimate.</p></div>`;
      html += `<div class="grid">${g.courses.map((c) => {
        const top = (c.needed || [])[0];
        return `<button class="tile" data-go="grades" style="--c:${COLORS[c.code] || '#8b94a3'}">
          <span class="code">${esc(c.code)}</span><span class="val ${tone(c.current)}">${pct(c.current)}</span>
          <span class="bar"><span style="width:${c.current || 0}%"></span></span>
          <span class="sub">${c.current == null ? 'No marks entered yet' : top ? `${esc(top.grade)}: ${esc(top.final)} on ${esc(c.neededOn)}` : esc(c.note)}</span></button>`;
      }).join('')}</div>`;
    }
    if (w && Array.isArray(w.days)) {
      const overdue = (w.overdue || []).filter((t) => !done.includes(t.id));
      if (overdue.length) html += `<div class="card alert"><h2>Overdue · ${overdue.length}</h2><ul class="list">${overdue.slice(0, 4).map((t) => line({ kind: 'task', time: t.due.slice(5), title: t.title, id: t.id }, done)).join('')}</ul></div>`;
      const now = state.now || Date.now();
      const upcoming = w.days.slice(0, 2).flatMap((d, idx) => d.items.filter((i) => i.kind !== 'event' || i.time === 'all day' || (i.at || 0) > now - 3600e3).map((i) => ({ ...i, time: idx ? `Tmrw ${i.time}` : i.time })));
      html += `<div class="card"><div class="row"><h2>Next up</h2><button class="link" data-go="week">Week</button></div>
        ${upcoming.length ? `<ul class="list">${upcoming.slice(0, 6).map((i) => line(i, done)).join('')}</ul>` : '<p class="muted">Nothing scheduled today or tomorrow.</p>'}</div>`;
    }
    if (w && Array.isArray(w.finals) && w.finals.length) {
      html += `<div class="card"><div class="row"><h2>Finals</h2><span class="label">${esc(w.finals[0].daysLeft)} days to the first</span></div><ul class="list">${w.finals.map((f) => {
        const c = g && g.courses ? g.courses.find((x) => x.code === f.code) : null;
        const top = c && (c.needed || [])[0];
        return `<li class="k-exam"><span class="t">${esc(new Date(f.date + 'T12:00:00Z').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }))} · ${esc(f.start)}</span><span class="b">${dot(f.code)}<span>${esc(f.code)}<span class="sub">${esc(f.daysLeft)} days${top ? ` · ${esc(top.grade)} needs ${esc(top.final)}` : ''}${f.topics ? `<br>${esc(f.topics)} topics · ${esc(f.never)} not reviewed${f.errors ? ` · ${esc(f.errors)} with a logged error` : ''}` : ''}</span></span></span></li>`;
      }).join('')}</ul></div>`;
    }
    const week7 = Date.now() - 7 * 86400e3;
    const c = state.controls || {};
    const finished = Object.values(c.reviewed || {}).filter((ms) => ms > week7).length + (c.doneLog || []).filter((ms) => ms > week7).length + (c.doneTasks || []).length;
    if (w) html += `<div class="card"><div class="row"><h2>Finished in the last 7 days</h2><div class="big good">${finished}</div></div><p class="muted">Tasks and review blocks you marked done.</p></div>`;
    const s = visibleSuggestions(state)[0];
    if (s) html += `<div class="card idea"><div class="row"><p class="label">Idea · ${esc(s.evidence)} evidence</p><button class="link" data-go="suggestions">All</button></div><h2>${esc(s.action)}</h2><p class="muted">${esc(s.data)}</p></div>`;
    if (a && Array.isArray(a.agents)) {
      html += `<div class="card"><div class="row"><h2>Agents</h2><button class="link" data-go="agents">Details</button></div><div class="pills">${a.agents.map((x) =>
        `<span class="pill ${x.paused ? 'off' : x.status === 'ok' ? 'ok' : 'err'}">${esc(x.name.replace(/^(Daily|Weekly Sunday) /, ''))}</span>`).join('')}</div></div>`;
    }
    if (state.canAlert) html += `<button class="primary wide" id="alerts">Turn on alerts</button>`;
    return html;
  },

  grades(state) {
    const d = state.data.grades;
    if (!d || !Array.isArray(d.courses) || !d.courses.length) return empty('grades');
    const t = d.targets || {};
    const has = typeof d.termGpa === 'number';
    const targets = `<div class="card"><h2>Targets</h2>
      <ul class="comp"><li><span>Fall term, projected<span class="sub">${esc(d.gpaNote || '')}</span></span><span></span><b class="${has && d.termGpa >= d.target ? 'good' : 'warn'}">${has ? d.termGpa.toFixed(2) : '–'}</b></li>
      <li><span>Co-op placement<span class="sub">${esc(t.placement || '')}</span></span><span></span><b>${esc(d.target)}</b></li>
      <li><span>Scholarship<span class="sub">${esc(t.scholarship || '')}</span></span><span></span><b>${esc(t.scholarshipMin || '')}</b></li></ul>
      ${Array.isArray(d.winter) ? `<p class="muted">Winter 2027: ${esc(d.winter.join(', '))}. Added to the GPA once their grade weights are published.</p>` : ''}</div>`;
    return targets + d.courses.map((c) => `
      <div class="card" style="--c:${COLORS[c.code] || '#8b94a3'}">
        <div class="row"><h2><i class="dot" style="background:var(--c)"></i>${esc(c.code)}</h2><div class="big ${tone(c.current)}">${pct(c.current)}</div></div>
        <p class="muted">${esc(c.note || '')}${c.letter ? ` · ${c.curved ? 'about ' : ''}${esc(c.letter.grade)} today` : ''}${c.canvasCurrent != null ? ` · Canvas shows ${esc(c.canvasCurrent)}%` : ''}</p>
        <ul class="comp">${(c.components || []).map((k) => {
          const typed = k.manual ? (((state.controls || {}).manual || {})[c.code] || {})[k.name] : undefined;
          const waiting = k.manual && typeof typed === 'number' && typed !== k.pct;
          return `<li><span>${esc(k.name)} <em>${esc(k.weight)}%</em><span class="sub">${waiting ? `${esc(typed)}% saved, counted at the next sync` : esc(k.detail)}${k.classMean != null ? ` · class average ${esc(k.classMean)}%` : ''}</span></span>
          ${k.manual ? `<span class="mark"><input type="number" inputmode="decimal" min="0" max="100" step="0.1" placeholder="%" value="${typeof typed === 'number' ? esc(typed) : ''}" aria-label="${esc(c.code)} ${esc(k.name)} percent"><button class="act" data-act="mark" data-course="${esc(c.code)}" data-name="${esc(k.name)}">Save</button></span>` : `<span class="cbar"><span style="width:${k.pct || 0}%"></span></span>`}<b>${pct(k.pct)}</b></li>`;
        }).join('')}</ul>
        ${Array.isArray(c.needed) && c.needed.length ? `<p class="label">Needed on ${esc(c.neededOn)}</p><div class="need">${c.needed.map((n) =>
          `<span><b>${esc(n.grade)}</b>${esc(n.final)}</span>`).join('')}</div>` : ''}
        ${(c.classNotes || []).length ? `<p class="label">Class average, from announcements</p>${c.classNotes.map((n) => `<p class="small note">${esc(n.date)}: ${esc(n.text)}</p>`).join('')}` : ''}
        ${c.final ? `<p class="small">Final: ${esc(c.final.date)} at ${esc(c.final.start)}, ${esc(c.final.hours)} h, ${esc(c.final.place)}</p>` : ''}
        ${c.scaleSource ? `<p class="muted">${esc(c.scaleSource)}</p>` : ''}
        ${c.gate ? `<p class="warn small">${esc(c.gate)}</p>` : ''}
      </div>`).join('') + `<p class="muted pad">${esc(d.scaleNote || '')}</p>`;
  },

  week(state) {
    const d = state.data.week;
    if (!d || !Array.isArray(d.days) || !d.days.length) return empty('week plan');
    const done = agentDone(state);
    const p = state.data.patterns;
    const st = state.data.status || {};
    const overdue = (d.overdue || []).filter((t) => !done.includes(t.id));
    const unplaced = d.unplaced || [];
    const hrs = (m) => (m ? `${Math.floor(m / 60)} h ${m % 60} min planned` : '');
    const dayCard = (day) => `
      <div class="card ${day.weekend ? 'weekend' : ''}"><div class="row"><h2>${esc(day.label)}</h2><span class="label">${day.freeAfter ? `Free after ${esc(day.freeAfter)}` : ''}</span></div>
        ${day.plannedMin ? `<p class="muted">${esc(hrs(day.plannedMin))}</p>` : ''}
        ${(day.items || []).length ? `<ul class="list">${day.items.map((i) => line(i, done)).join('')}</ul>` : '<p class="muted">Nothing scheduled</p>'}
      </div>`;
    return (overdue.length ? `<div class="card alert"><h2>Overdue · ${overdue.length}</h2><ul class="list">${overdue.map((t) => line({ kind: 'task', time: t.due.slice(5), title: t.title, id: t.id }, done)).join('')}</ul></div>` : '')
      + (unplaced.length ? `<div class="card alert"><h2>No free slot before the deadline</h2><ul class="list">${unplaced.map((t) => line({ kind: 'task', time: t.due.slice(5), title: t.title, id: t.id }, done)).join('')}</ul></div>` : '')
      + d.days.slice(0, 7).map(dayCard).join('')
      + (d.days.length > 7 ? `<details class="fold"><summary>Later: ${esc(d.days[7].label)} to ${esc(d.days[d.days.length - 1].label)}</summary>${d.days.slice(7).map(dayCard).join('')}</details>` : '')
      + `<p class="muted pad"><span class="key k-block"></span> planned work <span class="key k-review"></span> review <span class="key k-task"></span> due</p>`
      + (st.planCalendarId ? `<details class="fold"><summary>Show these blocks in Google Calendar</summary><div class="card"><p class="small">In Google Calendar: Other calendars → + → Subscribe to calendar, then paste this ID:</p><p class="pre mono">${esc(st.planCalendarId)}</p></div></details>` : '')
      + (Array.isArray(d.rulesList) ? `<details class="fold"><summary>Why this plan: ${d.rulesList.length} rules and their sources</summary><div class="card"><ul class="rules">${d.rulesList.map((r) => `<li><b>${esc(r.rule)}</b><span class="sub">${esc(r.why)} ${esc(r.evidence)} evidence${r.sourceUrl ? ` · <a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">${esc(r.sourceTitle)}</a>` : ''}</span></li>`).join('')}</ul><p class="muted">${esc(d.notUsed || '')}</p></div></details>` : '')
      + (p && p.overall ? `<details class="fold"><summary>Hand-in timing: ${esc(p.overall.late)} late of ${esc(p.overall.count)}</summary><div class="card">
        <p class="muted">Median ${esc(p.overall.medianMarginH)} h before the deadline · ${esc(p.lateNight || 0)} sent between midnight and 5 am</p>
        <ul class="comp">${(p.byCourse || []).map((c) => `<li><span>${esc(c.course)}<span class="sub">${esc(c.late)} late · ${esc(c.lastHour)} in the last hour · ${esc(c.count)} total</span></span>
          <span class="cbar bad"><span style="width:${c.count ? Math.round(((c.late + c.lastHour) / c.count) * 100) : 0}%"></span></span><b>${esc(c.medianMarginH)} h</b></li>`).join('')}</ul>
      </div></details>` : '');
  },

  agents(state) {
    const d = state.data.agents;
    if (!d || !Array.isArray(d.agents) || !d.agents.length) return empty('agent runs');
    const want = (state.controls && state.controls.agents) || {};
    return d.agents.map((a) => {
      const paused = want[a.id] ? !!want[a.id].paused : a.paused;
      const pending = want[a.id] && !!want[a.id].paused !== a.paused;
      return `<div class="card">
        <div class="row"><h2>${esc(a.name)}</h2><span class="pill ${paused ? 'off' : a.status === 'ok' ? 'ok' : 'err'}">${paused ? 'paused' : esc(a.status)}</span></div>
        <p class="muted">Last run ${esc(when(a.lastRun))}${a.nextRun && !paused ? ` · next ${esc(when(a.nextRun))}` : ''}</p>
        ${a.latest ? `<p class="pre">${esc(a.latest)}</p>` : ''}
        ${pending ? '<p class="muted">Change saved. It takes effect at the next hourly sync.</p>' : ''}
        ${a.controllable ? btn('pause', a.id, paused ? 'Resume' : 'Pause', `data-paused="${paused ? '1' : ''}"`) : ''}
      </div>`;
    }).join('');
  },

  suggestions(state) {
    const items = visibleSuggestions(state);
    if (!items.length) return empty('suggestions');
    const card = (s) => `
      <div class="card idea">
        <h2>${esc(s.action)}</h2>
        <p class="why"><b>Your data:</b> ${esc(s.data)}</p>
        <details class="mini"><summary>${esc(s.evidence)} evidence · source</summary><p class="muted">${esc(s.evidenceNote || '')}</p><a href="${esc(s.sourceUrl)}" target="_blank" rel="noopener">${esc(s.sourceTitle || 'Source')}</a></details>
        ${btn('snooze', s.id, 'Snooze 7 days')}
      </div>`;
    return ['Learning', 'Productivity', 'Recovery'].map((g) => {
      const mine = items.filter((s) => (s.group || 'Learning') === g);
      return mine.length ? `<p class="label group">${g}</p>${mine.map(card).join('')}` : '';
    }).join('');
  },
};

export function renderTab(tab, state) { return views[tab](state); }
export function lastSync(tab, state) {
  const key = tab === 'home' ? 'grades' : tab;
  const d = state.data[key];
  return when(d && d.updatedAt);
}
