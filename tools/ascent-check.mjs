// Plays Ascent in a real browser, alone and inside the app, and takes screenshots. No Firebase, no network.
//   node tools/ascent-check.mjs [out folder] [part]      (needs Playwright; exits 1 when a check fails)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = process.argv[2] || '/tmp/ascent-check';
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.png': 'image/png' };
// The repo root for the harness pages, public/ for everything the app asks for by its live address.
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(REPO, /^\/(tools|public|config|scripts)\//.test(p) ? '' : 'public', path.normalize(p));
  if (!file.startsWith(REPO) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
}).listen(0);
await new Promise((ok) => server.once('listening', ok));
const BASE = `http://localhost:${server.address().port}`;

let bad = 0;
const check = (ok, msg) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); };
const browser = await chromium.launch();
async function open(label, w, h, url, scale = 1, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, ...opts });
  await ctx.route((u) => u.origin !== BASE, (r) => r.abort());
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(15000);
  page.on('console', (m) => { if (m.type === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + url);
  return { page, shot: (n) => page.screenshot({ path: `${OUT}/${label}-${n}.png` }), end: async () => { check(!errors.length, `${label}: no console errors ${errors.join(' / ')}`); await ctx.close(); } };
}
// Text that leaves its box, or a panel that leaves the screen.
const spill = (page) => page.evaluate(() => {
  const out = [];
  for (const e of document.querySelectorAll('.asc-opt, .asc-q, .asc-why, .asc-best, .asc-hint, .asc-go, .asc-done, .asc-report h2, .asc-miss li > *, .ap-l, .ap-mode b, .ap-r em')) {
    const r = e.getBoundingClientRect(); if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(e.textContent);
    if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push('off screen: ' + e.className);
  }
  return out;
});
const ready = (page) => page.waitForFunction(() => { const a = window.__ascent; if (a.state().waiting) a.next(); if (a.state().bet) document.querySelector('.asc-pass').click(); const s = a.state(); return s.phase === 'fly' && s.card && !s.locked && !s.waiting; }, null, { timeout: 9000 });
const answer = async (page, ok = true) => { await ready(page); await page.evaluate((v) => window.__ascent.answer(v), ok); };

async function game(label, w, h, scale) {
  const { page, shot, end } = await open(label, w, h, '/tools/ascent-preview.html?best=4200', scale);
  await page.waitForFunction(() => window.__ascent); await page.waitForTimeout(900);
  await shot('1-pad'); check(!(await spill(page)).length, `${label}: pad fits`);
  await page.click('.asc-go >> nth=0'); await page.waitForTimeout(100);
  await ready(page); await page.evaluate(() => window.__ascent.hold(true));
  for (const [n, p] of [['karman', .3], ['iss', .42], ['geo', .6], ['moon', .8], ['mars', .97], ['jupiter', 1.2], ['saturn', 1.4], ['star', 1.8], ['nebula', 2], ['hole', 2.2], ['milkyway', 2.4], ['andromeda', 2.6], ['wild-a', 3.2], ['wild-b', 3.55], ['wild-c', 6.2]]) {
    await page.evaluate((v) => window.__ascent.jumpTo(v), p); await page.waitForTimeout(p > 1.9 ? 2200 : 700); await shot(`2-${n}`);
  }
  // every card of the deck fits its panel
  const wide = await page.evaluate(async () => {
    const out = [];
    for (const c of window.__ascent.cards) {
      window.__ascent.showCard(c.id);
      const top = document.querySelector('.asc-card').getBoundingClientRect().top;
      window.__ascent.show();
      for (const e of document.querySelectorAll('.asc-opt, .asc-q')) if (e.scrollWidth > e.clientWidth + 1) out.push(c.front);
      if (top < innerHeight * .3) out.push(`tall (${Math.round(top)}): ${c.front}`);
    }
    return out;
  });
  check(!wide.length, `${label}: all cards fit ${wide.slice(0, 4).join(' ; ')}`);
  await page.evaluate(() => { const a = window.__ascent, c = a.cards.find((x) => x.answer.length > 40) || a.cards[0]; a.showCard(c.id); a.jumpTo(.2); });
  await page.waitForTimeout(500); await shot('3-tall-card');
  await page.evaluate(() => { window.__ascent.jumpTo(0.05); window.__ascent.hold(false); });
  await answer(page, false); await page.waitForTimeout(400); await shot('4-miss');
  // on past Mars: surges and worlds go by, and the flight never ends by itself
  let n = 1, reels = 0;
  while ((await page.evaluate(() => window.__ascent.state().p)) < 1.3 && n < 60) {
    await answer(page); n++; await page.waitForTimeout(60);
    if ((await page.locator('.asc-next.on').count()) && await page.evaluate(() => window.__ascent.state().readyIn > 900) && !reels++) { await page.waitForTimeout(1050); await shot('5-surge'); }
  }
  check(reels > 0, `${label}: a surge came up in ${n} cards`);
  await ready(page); await page.evaluate(() => { const a = window.__ascent; a.jumpTo(1.41); a.betAt(8); a.answer(true); });
  await page.waitForFunction(() => { window.__ascent.next(); return window.__ascent.state().bet; }); await page.waitForTimeout(500); await shot('5-bet');
  check(!(await spill(page)).length, `${label}: bet fits`);
  await page.click('.asc-take'); await page.waitForTimeout(500); await shot('5-bet-card');
  await page.evaluate(() => window.__ascent.answer(true)); n += 2;
  check((await page.evaluate(() => window.__ascent.state().ms)) === 9, `${label}: a won bet jumps to the next world`);
  await ready(page); await page.click('.asc-land'); await page.waitForTimeout(1500);
  await shot('6-report'); check(!(await spill(page)).length, `${label}: report fits`);
  const rep = await page.evaluate(() => ({ h: document.querySelector('#asc-rh').textContent, sub: document.querySelector('.asc-flight .asc-rsub').textContent, miss: document.querySelectorAll('.asc-miss li').length, off: document.querySelector('.asc-flight').classList.contains('off'), save: window.__ascent.log.filter((l) => l[0] === 'save').pop() }));
  check(!rep.off && rep.h === 'Neptune' && rep.sub.includes(`${n - 1} of ${n} right`) && rep.miss === 1, `${label}: landing gives a report (${JSON.stringify(rep)})`);
  check(rep.save[1] >= 4.5e9 && rep.save[1] < 1e13, `${label}: the farthest point is saved`);
  await page.click('.asc-again'); await answer(page); await page.waitForTimeout(500);
  await page.click('.asc-land'); await page.waitForTimeout(1200);
  const second = await page.evaluate(() => document.querySelector('.asc-flight .asc-rsub').textContent);
  check(second.includes('1 of 1 right'), `${label}: Fly again starts a fresh flight (${second})`);
  await page.click('.asc-done'); check((await page.evaluate(() => window.__ascent.log.pop()[0])) === 'exit', `${label}: Done leaves`);
  await page.evaluate(() => window.__ascent.stop());
  check(!(await page.$('.asc')), `${label}: nothing left behind`);
  await end();
}

async function clock() { // the card clock stands still in the background; two misses crash to the last milestone
  const { page, end } = await open('rules', 360, 740, '/tools/ascent-preview.html');
  await page.waitForFunction(() => window.__ascent); await page.waitForTimeout(300); await page.click('.asc-go >> nth=0'); await ready(page);
  const left = () => page.evaluate(() => window.__ascent.state().remaining);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  const a = await left(); await page.waitForTimeout(900); const b = await left();
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  check(Math.abs(a - b) < 60, `rules: clock pauses in the background (${a} -> ${b})`);
  // Ignite: options stay hidden until called, a new card has no clock, a seen one shows them when the fuel is gone
  const st = () => page.evaluate(() => window.__ascent.state()), seen = () => page.locator('.asc-opt').first().isVisible();
  await ready(page); const f = await st(); check(f.fresh && f.stage === 'recall' && !(await seen()), 'rules: a new card hides its options');
  await page.waitForTimeout(1200); check(Math.abs((await st()).remaining - f.remaining) < 60, 'rules: a new card has no clock');
  await page.click('.asc-ign'); await page.waitForTimeout(200); check((await st()).lit && await seen(), 'rules: Ignite brings the options up'); await page.evaluate(() => window.__ascent.answer(true));
  await ready(page); await page.waitForTimeout(300); await page.click('.asc-show'); check(!(await st()).lit && await seen(), 'rules: the options can be asked for'); await page.evaluate(() => window.__ascent.answer(true));
  const id = await page.evaluate(() => window.__ascent.state().card); await ready(page); await page.evaluate((c) => window.__ascent.showCard(c), id);
  check(!(await st()).fresh, 'rules: the second time it has a clock'); await page.waitForFunction(() => window.__ascent.state().stage === 'pick', null, { timeout: 12000 });
  check(!(await st()).lit && await seen(), 'rules: out of fuel, the options come up anyway'); await page.evaluate(() => window.__ascent.answer(true));
  await ready(page); await page.keyboard.press('Space'); await page.waitForTimeout(350); await page.keyboard.press('Space'); await page.waitForTimeout(100); check((await st()).lit, 'rules: Space ignites');
  await page.evaluate(() => { window.__ascent.jumpTo(.34); window.__ascent.answer(false); }); check(Math.abs((await st()).p - .29) < .001, 'rules: a wrong answer after igniting falls'); await answer(page);
  await page.evaluate(() => window.__ascent.jumpTo(.3)); await answer(page, false); await answer(page, false);
  check((await page.evaluate(() => window.__ascent.state().p)) === .26, 'rules: two misses fall back to the Karman line');
  await ready(page); await page.evaluate(() => { const a = window.__ascent; a.jumpTo(1.41); a.betAt(8); a.answer(true); });
  await page.waitForFunction(() => { window.__ascent.next(); return window.__ascent.state().bet; }); await page.click('.asc-take'); await page.evaluate(() => window.__ascent.answer(false));
  check((await page.evaluate(() => window.__ascent.state().ms)) === 7, 'rules: a lost bet falls one world back');
  await end();
}

async function tiles() { // mastered cards: no options, the answer is built from pieces
  for (const [w, h] of [[390, 844], [360, 640], [1280, 800]]) for (const mode of ['math100', 'chem103']) {
    const label = `tiles ${w} ${mode}`, { page, shot, end } = await open(`tiles-${w}-${mode}`, w, h, `/tools/ascent-preview.html?mastered&mode=${mode}`);
    await page.waitForFunction(() => window.__ascent); await page.waitForTimeout(400); await page.click('.asc-go >> nth=0'); await ready(page);
    await page.evaluate(() => window.__ascent.hold(true));
    const bad = await page.evaluate(() => { // every card that can be built fits, with its answer half filled in
      const out = [];
      for (const c of window.__ascent.cards) {
        window.__ascent.showCard(c.id); const b = window.__ascent.build(); if (!b) continue;
        window.__ascent.ignite();
        for (const v of b.want.slice(0, -1)) [...document.querySelectorAll('.asc-tile')].find((t) => t.dataset.v === v).click();
        for (const e of document.querySelectorAll('.asc-tile, .asc-line > span, .asc-q, .asc-ans > span')) if (e.scrollWidth > e.clientWidth + 1) out.push(`${c.front}: ${e.textContent}`);
        const top = document.querySelector('.asc-card').getBoundingClientRect().top; if (top < innerHeight * .28) out.push(`tall (${Math.round(top)}): ${c.front}`);
      }
      return out;
    });
    check(!bad.length, `${label}: every mastered card fits ${bad.slice(0, 4).join(' ; ')}`);
    if (w === 390) {
      const pick = (v) => page.evaluate((x) => [...document.querySelectorAll('.asc-tile')].find((t) => t.dataset.v === x).click(), v), st = () => page.evaluate(() => window.__ascent.state());
      const front = mode === 'math100' ? 'Product rule: $(fg)^\\prime=$' : 'nitrate';
      const second = mode === 'math100' ? 'Complete: $\\sin 2x=$' : 'sulfate'; // a miss sends a card back to its options, so the rest needs another one
      const start = async () => { await page.evaluate((f) => window.__ascent.showCard(f), front); check(!(await page.locator('.asc-opt').count()) && !(await page.locator('.asc-tile').first().isVisible()), `${label}: no options, pieces hidden until called`); await page.waitForTimeout(300); await page.click('.asc-ign'); };
      await start(); const order = mode === 'math100' ? ['f', "g'", '+', 'g', "f'"] : ['N', 'O', '₃', '⁻'];
      await pick(order[1]); await page.waitForTimeout(150); await page.click('.asc-undo'); check(!(await page.evaluate(() => window.__ascent.build().picks.length)), `${label}: Undo takes a piece back`);
      for (const v of order.slice(0, -1)) await pick(v);
      check(!(await st()).locked, `${label}: nothing is decided before the last piece`); await shot('1-building');
      await pick(order.at(-1)); await page.waitForTimeout(400);
      check((await st()).combo === 1 && await page.locator('.asc-build.ok').count() === 1, `${label}: the built answer is right, in another order too`); await shot('2-right');
      await ready(page); await start(); for (const v of [...order].fill(order[0])) await pick(v); await page.waitForTimeout(400);
      check((await st()).combo === 0 && await page.locator('.asc-ans').isVisible(), `${label}: a wrong one shows the answer`); await shot('3-wrong');
      await ready(page); await page.evaluate((f) => window.__ascent.showCard(f), front); check(await page.locator('.asc-opt').count() === 4, `${label}: a missed card has options again`);
      await page.evaluate((f) => { window.__ascent.showCard(f); }, second); await page.waitForTimeout(300); await page.keyboard.press('Space'); await page.keyboard.press('1'); await page.keyboard.press('2'); await page.keyboard.press('Backspace');
      check((await page.evaluate(() => window.__ascent.build().picks.length)) === 1, `${label}: keys place pieces and take them back`);
      await page.evaluate(() => { window.__ascent.hold(false); }); await page.waitForFunction(() => window.__ascent.state().locked, null, { timeout: 25000 });
      check((await st()).wrongRun > 0 || (await st()).waiting && (await st()).combo === 0, `${label}: out of time counts as a miss`);
    }
    await end();
  }
}

async function app(label, w, h, scale) {
  const { page, shot, end } = await open(label, w, h, '/tools/ascent-app-preview.html', scale);
  await page.waitForFunction(() => window.__app && document.querySelector('[data-act="ascent"]')); await page.waitForTimeout(900);
  const row = page.locator('[data-act="ascent"]').first(); await row.scrollIntoViewIfNeeded(); await shot('1-today');
  check(/3 due/.test(await row.innerText()), `${label}: Today shows the due count (${(await row.innerText()).replace(/\n/g, ' ')})`);
  await row.click(); await page.waitForSelector('#asc-pick.on'); await page.waitForTimeout(500); await shot('2-picker');
  const modes = await page.locator('.ap-mode').allInnerTexts();
  check(modes.length === 2 && /3 due · 1 mastered/i.test(modes[0]) && !(await spill(page)).length && !/coming/.test(modes.join()), `${label}: picker (${modes.map((m) => m.replace(/\n/g, ' / ')).join(' | ')})`);
  await page.click('[data-mode="math100"]'); await page.waitForSelector('#ascent .asc'); await page.waitForTimeout(1100);
  await page.click('.asc-go >> nth=0'); await page.waitForSelector('.asc-card:not(.off) .asc-ign'); await page.waitForTimeout(400); await page.click('.asc-ign');
  await page.click('.asc-card:not(.recall) .asc-opt >> nth=0'); await page.waitForTimeout(200);
  await page.click('.asc-land'); await page.waitForTimeout(1300); await shot('3-report');
  const s = await page.evaluate(() => window.__app.calls.filter((c) => c[0] === 'saveRecall').pop()[1]);
  check(s[0] === 'math100' && Object.keys(s[2]).length >= 3, `${label}: the flight is saved`);
  await page.evaluate(() => { window.__app.failSaves = true; }); await page.click('.asc-again'); await page.waitForSelector('.asc-card:not(.off) .asc-ign'); await page.waitForTimeout(400); await page.click('.asc-ign');
  await page.click('.asc-card:not(.recall) .asc-opt >> nth=0'); await page.waitForTimeout(150); await page.click('.asc-land'); await page.waitForTimeout(500);
  check(/Could not save/.test(await page.locator('.asc-toast').innerText()), `${label}: a failed save is said in the game`);
  await page.waitForTimeout(900); await page.click('.asc-done'); await page.waitForTimeout(1100);
  check(!(await page.$('#ascent')) && !(await page.evaluate(() => document.body.classList.contains('ascent'))), `${label}: back on Today`);
  await end();
}

// A second argument runs only the parts whose name contains it, e.g. "short".
const parts = [['phone', () => game('phone', 360, 740, 2)], ['rules', clock], ['tiles', tiles], ['app-phone', () => app('app-phone', 390, 844, 2)],
  ['short', () => game('short', 360, 640, 1)], ['wide', () => game('wide', 1280, 800, 1)], ['app-wide', () => app('app-wide', 1280, 800, 1)]];
const want = parts.filter(([n]) => n.includes(process.argv[3] || ''));
await Promise.all(want.filter(([n]) => !n.startsWith('app')).map(([, run]) => run()));
for (const [n, run] of want) if (n.startsWith('app')) await run(); // alone: the whole app, Torque included, is too heavy to share a machine without a graphics card
await browser.close(); server.close();
console.log(bad ? `\n${bad} failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
