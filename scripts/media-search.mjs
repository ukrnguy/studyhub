// Runs on a GitHub runner: searches Wikimedia Commons and NASA for freely licensed real footage, writes a compact list.
import { writeFileSync } from 'node:fs';
const UA = { 'User-Agent': 'StudyHubMedia/1.0 (personal study app; github.com/ukrnguy/studyhub)' };
const queries = (process.env.QUERIES || '').split('|').map((s) => s.trim()).filter(Boolean);
const nasa = (process.env.NASA || '').split('|').map((s) => s.trim()).filter(Boolean);
const strip = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const out = [];
for (const q of queries) {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  u.search = new URLSearchParams({ action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '30', gsrsearch: `filetype:video ${q}`,
    prop: 'videoinfo', viprop: 'url|size|mime|extmetadata' }).toString();
  try {
    let r = await fetch(u, { headers: UA });
    for (let k = 0; k < 4 && !r.ok; k++) { await new Promise((x) => setTimeout(x, 15000)); r = await fetch(u, { headers: UA }); }
    const j = await r.json();
    const pages = Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index);
    for (const p of pages) {
      const v = p.videoinfo?.[0]; if (!v) continue;
      const lic = v.extmetadata?.LicenseShortName?.value || '';
      if (!/public domain|cc0|cc by(?!-nc)/i.test(lic) || /nc|nd/i.test(lic)) continue;
      if (v.width < 1280 || v.width < v.height || v.duration < 6 || v.duration > 600 || v.size > 900e6) continue;
      out.push({ q, src: 'commons', title: p.title, w: v.width, h: v.height, dur: Math.round(v.duration), mb: Math.round(v.size / 1e6), lic,
        by: strip(v.extmetadata?.Artist?.value).slice(0, 70), desc: strip(v.extmetadata?.ImageDescription?.value).slice(0, 160), url: v.url.split('?')[0], page: v.descriptionurl });
    }
  } catch (e) { out.push({ q, error: String(e) }); }
  await new Promise((r) => setTimeout(r, 2500));
}
for (const q of nasa) {
  try {
    const j = await (await fetch(`https://images-api.nasa.gov/search?media_type=video&q=${encodeURIComponent(q)}`, { headers: UA })).json();
    for (const it of (j.collection?.items || []).slice(0, 12)) {
      const d = it.data?.[0]; if (!d) continue;
      const files = await (await fetch(it.href, { headers: UA })).json();
      const pick = files.find((f) => /~large\.mp4$/.test(f)) || files.find((f) => /~medium\.mp4$/.test(f)) || files.find((f) => /~orig\.mp4$/.test(f));
      if (!pick) continue;
      out.push({ q, src: 'nasa', title: d.title, id: d.nasa_id, date: (d.date_created || '').slice(0, 10), lic: 'Public domain (NASA)', by: d.center || 'NASA',
        desc: strip(d.description).slice(0, 160), url: pick.replace(/^http:/, 'https:').replace(/ /g, '%20'), page: `https://images.nasa.gov/details/${d.nasa_id}` });
    }
  } catch (e) { out.push({ q, error: String(e) }); }
}
writeFileSync('candidates.json', JSON.stringify(out, null, 1));
console.log(out.length, 'candidates');
