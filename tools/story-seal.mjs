// Seals the story player and its picture packs into public/story/*.bin.
// node tools/story-seal.mjs SOURCE_DIR   (m.js is the player, every other *.pack is a picture pack)
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto';
const [, , src] = process.argv, out = new URL('../public/story/', import.meta.url).pathname, SEED = 0x5d1e7a93, files = {};
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src).sort()) {
  const m = f.match(/^([a-z])\.(js|pack)$/); if (!m) continue;
  const zip = m[2] === 'js', raw = fs.readFileSync(path.join(src, f)), b = Buffer.from(zip ? zlib.gzipSync(raw, { level: 9 }) : raw);
  let s = (SEED ^ b.length) >>> 0 || 1; const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s; }, n = b.length >> 2;
  for (let i = 0; i < n; i += 1) b.writeUInt32LE((b.readUInt32LE(i * 4) ^ next()) >>> 0, i * 4);
  for (let i = n * 4; i < b.length; i += 1) b[i] ^= next() & 255;
  fs.writeFileSync(out + m[1] + '.bin', Buffer.concat([Buffer.from([zip ? 1 : 0, 0, 0, 0]), b]));
  files[m[1]] = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 10); console.log(m[1], (b.length / 1e6).toFixed(2), 'MB');
}
fs.writeFileSync(out + 'files.js', `// Made by tools/story-seal.mjs: which version of each sealed file is current.\nexport const FILES = ${JSON.stringify(files)};\n`);
