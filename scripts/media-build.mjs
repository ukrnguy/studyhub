// Runs on a GitHub runner: downloads each source in config/media.json, cuts a short silent portrait loop + poster,
// and a contact sheet of the whole source so clips can be chosen by eye.
import { readFileSync, mkdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const cfg = JSON.parse(readFileSync('config/media.json', 'utf8'));
const list = process.env.STEP === 'probe' ? cfg.probe : cfg.clips;
mkdirSync('media-out', { recursive: true });
const report = [];
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).toString();
for (const c of list) {
  const src = `/tmp/src-${c.id}`;
  try {
    run('curl', ['-sSL', '--fail', '--retry', '3', '--max-time', '900', '-A', 'StudyHubMedia/1.0 (personal study app; github.com/ukrnguy/studyhub)', '-o', src, c.url]);
    const dur = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src]).trim());
    const dims = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src]).trim();
    if (c.win) {
      const step = (c.win[1] - c.win[0]) / 12;
      run('ffmpeg', ['-v', 'error', '-y', '-ss', String(c.win[0]), '-t', String(c.win[1] - c.win[0]), '-i', src, '-vf', `fps=1/${step},scale=320:-2,tile=4x3`, '-frames:v', '1', '-q:v', '5', `media-out/probe-${c.id}.jpg`]);
    } else if (c.sheet !== false) {
      const n = 12, step = Math.max(1, (c.sheetTo || dur) / n);
      run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', `fps=1/${step},scale=320:-2,drawtext=text='%{pts\\:hms}':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.6,tile=4x3`, '-frames:v', '1', '-q:v', '5', `media-out/sheet-${c.id}.jpg`]);
    }
    // Build film: the whole source squeezed to c.fit seconds, a keyframe every half second so it can be scrubbed.
    if (c.fit) {
      const from = c.from || 0, span = (c.to || dur) - from;
      run('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-t', String(span), '-i', src, '-an', '-vf', `setpts=PTS*${(c.fit / span).toFixed(5)},crop=iw:'min(ih,iw*9/16)',scale='min(960,iw)':-2,fps=24`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-g', '12',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `media-out/${c.id}.mp4`]);
      run('ffmpeg', ['-v', 'error', '-y', '-sseof', '-0.5', '-i', `media-out/${c.id}.mp4`, '-frames:v', '1', '-q:v', '5', `media-out/${c.id}.jpg`]);
      run('ffmpeg', ['-v', 'error', '-y', '-i', `media-out/${c.id}.mp4`, '-vf', `fps=12/${c.fit},scale=320:-2,tile=4x3`, '-frames:v', '1', '-q:v', '5', `media-out/cut-${c.id}.jpg`]);
    }
    if (c.start != null) {
      const x = c.x == null ? 0.5 : c.x;
      const vf = `${c.pre ? c.pre + ',' : ''}crop='min(iw,ih*3/4)':ih:'(iw-min(iw,ih*3/4))*${x}':0,scale=-2:${c.h || 960},fps=24${c.vf ? ',' + c.vf : ''}`;
      run('ffmpeg', ['-v', 'error', '-y', '-ss', String(c.start), '-t', String(c.len || 8), '-i', src, '-an', '-vf', vf, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(c.crf || 27),
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `media-out/${c.id}.mp4`]);
      run('ffmpeg', ['-v', 'error', '-y', '-i', `media-out/${c.id}.mp4`, '-frames:v', '1', '-q:v', '6', `media-out/${c.id}.jpg`]);
      // The full-width frame for computer screens.
      if (process.env.STEP === 'wide') {
        const vfWide = `${c.pre ? c.pre + ',' : ''}scale=-2:'min(1080,ih)',fps=24`;
        run('ffmpeg', ['-v', 'error', '-y', '-ss', String(c.start), '-t', String(c.len || 8), '-i', src, '-an', '-vf', vfWide, '-c:v', 'libx264', '-preset', 'slow', '-crf', '26',
          '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `media-out/${c.id}-wide.mp4`]);
        run('ffmpeg', ['-v', 'error', '-y', '-i', `media-out/${c.id}-wide.mp4`, '-frames:v', '1', '-q:v', '6', `media-out/${c.id}-wide.jpg`]);
      }
      // Three frames of the cut, for a quick look.
      run('ffmpeg', ['-v', 'error', '-y', '-i', `media-out/${c.id}.mp4`, '-vf', `fps=3/${c.len || 8},scale=240:-2,tile=3x1`, '-frames:v', '1', '-q:v', '5', `media-out/cut-${c.id}.jpg`]);
    }
    report.push({ id: c.id, dur: Math.round(dur), dims, kb: existsSync(`media-out/${c.id}.mp4`) ? Math.round(statSync(`media-out/${c.id}.mp4`).size / 1024) : null });
  } catch (e) { report.push({ id: c.id, error: String(e.stderr || e.message).slice(0, 300) }); }
}
writeFileSync('media-out/report.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
