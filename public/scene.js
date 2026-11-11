// The Today scene: a view from the desk that follows the real time of day, the season, and whether work is left.
const lerp = (a, b, t) => a + (b - a) * t;
const PHASES = {
  night: { sky: ['#141a2e', '#2a2c4a', '#3b3550'], far: '#232741', near: '#161a2b', tree: '#0f1322', ink: '#f1e8da', glow: '#f5e9c9' },
  dawn:  { sky: ['#7d86b8', '#f1b48e', '#f8dfbd'], far: '#b99aa5', near: '#6f6f8c', tree: '#4a4f6b', ink: '#2b2230', glow: '#ffd9a0' },
  day:   { sky: ['#9fcbdc', '#d3e6e2', '#f6ead2'], far: '#b9cdbf', near: '#86a596', tree: '#4f7566', ink: '#22302b', glow: '#fff3c4' },
  dusk:  { sky: ['#4b4674', '#d9785a', '#f6c486'], far: '#8a5d6e', near: '#4a3d5c', tree: '#2c2740', ink: '#fbeedd', glow: '#ffc27a' },
};
export function phaseOf(hour) { return hour < 5 || hour >= 20 ? 'night' : hour < 8 ? 'dawn' : hour < 16.5 ? 'day' : 'dusk'; }

export function scene({ hour, month, workLeft, books = [] }) {
  const name = phaseOf(hour);
  const p = PHASES[name];
  const night = name === 'night';
  // Sun or moon travels an arc across the sky.
  const t = night ? ((hour + 4) % 24) / 9 : (hour - 5) / 15;
  const bx = lerp(262, 338, Math.min(1, Math.max(0, t)));
  const by = 122 - Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) * 84;
  const winter = [10, 11, 0, 1, 2].includes(month);
  const rnd = (i, m) => ((i * 9301 + 49297) % 233280) / 233280 * m;
  const stars = night ? Array.from({ length: 26 }, (_, i) => `<circle cx="${rnd(i + 3, 360).toFixed(0)}" cy="${rnd(i * 7 + 1, 95).toFixed(0)}" r="${i % 5 === 0 ? 1.2 : .7}" fill="#f1e8da" opacity="${(.35 + rnd(i, .6)).toFixed(2)}"/>`).join('') : '';
  const trees = Array.from({ length: 13 }, (_, i) => {
    const x = 6 + i * 29 + rnd(i, 12), h = 16 + rnd(i * 3, 16), y = 150 - Math.sin((x / 360) * Math.PI) * 9;
    return `<path d="M${x},${y - h} l${h * .34},${h} h${-h * .68} z" fill="${p.tree}"/>`;
  }).join('');
  const snow = winter ? Array.from({ length: 18 }, (_, i) => `<circle class="flake" cx="${rnd(i * 5 + 2, 360).toFixed(0)}" cy="-4" r="${i % 3 ? 1.1 : 1.7}" fill="#fff" opacity=".8" style="animation-delay:${(-rnd(i, 9)).toFixed(1)}s;animation-duration:${(7 + rnd(i * 2, 6)).toFixed(1)}s"/>`).join('') : '';
  const spine = books.slice(0, 5).map((c, i) => `<rect x="${196 + i * 13}" y="${181 - (18 + (i * 7) % 11)}" width="11" height="${18 + (i * 7) % 11}" rx="1.5" fill="${c}"/>`).join('');
  return `<svg class="scene ${name}${workLeft ? ' lit' : ''}" viewBox="0 0 360 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset=".6" stop-color="${p.sky[1]}"/><stop offset="1" stop-color="${p.sky[2]}"/></linearGradient>
      <radialGradient id="halo"><stop offset="0" stop-color="${p.glow}" stop-opacity=".9"/><stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient>
      <radialGradient id="lampglow" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".75"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="360" height="220" fill="url(#sky)"/>
    ${stars}
    <circle cx="${bx.toFixed(0)}" cy="${by.toFixed(0)}" r="34" fill="url(#halo)"/>
    <circle cx="${bx.toFixed(0)}" cy="${by.toFixed(0)}" r="${night ? 9 : 11}" fill="${p.glow}"/>
    ${night ? `<circle cx="${(bx + 4).toFixed(0)}" cy="${(by - 3).toFixed(0)}" r="8" fill="${p.sky[0]}"/>` : ''}
    <path d="M0,140 C50,112 95,128 140,120 S235,100 285,118 S340,112 360,106 V220 H0 Z" fill="${p.far}"/>
    <path d="M0,160 C60,140 120,152 180,144 S300,138 360,150 V220 H0 Z" fill="${p.near}"/>
    ${trees}
    ${snow}
    <rect y="181" width="360" height="39" fill="#3a2a1e"/><rect y="181" width="360" height="3" fill="#5a4230"/>
    <path class="cone" d="M96,128 L40,181 H152 Z" fill="url(#lampglow)"/>
    <path d="M70,181 h36 M88,181 V150 L98,132" stroke="#1c1512" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <path d="M84,134 L112,128 L104,112 Z" fill="#1c1512"/><circle class="bulb" cx="100" cy="129" r="4"/>
    ${spine}
    <path d="M150,181 v-13 q0,-2 2,-2 h13 q2,0 2,2 v13 z M167,170 q7,0 7,5 t-7,4" fill="#efe4d0" stroke="#efe4d0" stroke-width="1.6" fill-rule="evenodd"/>
    <path class="steam" d="M155,161 q-3,-5 0,-9 t0,-9 M162,161 q3,-5 0,-9 t0,-9" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".55"/>
    <g stroke="#1c1512" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"><circle cx="292" cy="167" r="13"/><circle cx="332" cy="167" r="13"/><path d="M292,167 L305,147 H323 L332,167 M305,147 L313,167 H292 M323,147 L319,140 h7 M303,143 h-7"/></g>
  </svg>`;
}
