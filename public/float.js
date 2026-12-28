// The small window that stays on top of other apps on a computer (Document Picture-in-Picture, Chrome and Edge).
// While it is open the clock keeps counting behind other tabs, so it also has to ask the "Still studying?" question.
export const canFloat = () => 'documentPictureInPicture' in window && matchMedia('(hover: hover) and (pointer: fine)').matches;

const CSS = `:root { color-scheme: dark; } * { box-sizing: border-box; margin: 0; }
body { height: 100vh; padding: 12px 16px; display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 2px 12px; background: #14110f; color: #fff; font: 13px/1.35 "Inter Tight", system-ui, sans-serif; overflow: hidden; }
b { display: block; font-size: clamp(28px, 13vw, 64px); line-height: 1; font-weight: 600; letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
p { color: #b9b1a8; margin-top: 5px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
button { font: 600 13px "Inter Tight", system-ui, sans-serif; min-height: 40px; padding: 0 16px; border-radius: 99px; border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.1); color: #fff; cursor: pointer; }
button:focus-visible { outline: 2px solid #f0c068; outline-offset: 2px; }
.ask { background: #f0c068; border-color: #f0c068; color: #14110f; } .paused b { opacity: .5; }`;

// paint() returns { time, line, button, ask, paused }; press() is the one button; closed() runs however the window goes away.
export async function openFloat({ paint, press, closed }) {
  const w = await window.documentPictureInPicture.requestWindow({ width: 300, height: 120 });
  const d = w.document, st = d.createElement('style'); st.textContent = CSS; d.head.append(st); d.title = 'StudyHub';
  const box = d.createElement('div'), time = d.createElement('b'), line = d.createElement('p'), btn = d.createElement('button');
  box.append(time, line); d.body.append(box, btn);
  const draw = () => {
    const v = paint(); if (!v) return;
    time.textContent = v.time; line.textContent = v.line;
    if (btn.textContent !== v.button) btn.textContent = v.button;
    btn.className = v.ask ? 'ask' : ''; d.body.className = v.paused ? 'paused' : '';
  };
  btn.addEventListener('click', () => { press(); draw(); });
  w.setInterval(draw, 1000); draw();   // this window's own timer: the page behind other tabs is slowed down
  let open = true;
  w.addEventListener('pagehide', () => { if (open) { open = false; closed(); } });
  return { draw, close() { if (open) { open = false; w.close(); } } };
}
