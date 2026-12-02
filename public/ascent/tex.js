// Text with $...$ math segments, drawn with the bundled KaTeX. Plain text (no $) is shown as is.
let ready = null;
export function texReady() {
  if (window.katex) return Promise.resolve();
  if (!ready) ready = new Promise((res) => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/katex/katex.min.js', import.meta.url).href;
    s.onload = s.onerror = () => res();
    document.head.appendChild(s);
  });
  return ready;
}

export function setTex(el, text) {
  const parts = String(text).split('$');
  const kids = parts.map((seg, i) => {
    if (i % 2 === 0 || !window.katex) return document.createTextNode(i % 2 ? `$${seg}$` : seg);
    const span = document.createElement('span');
    try { window.katex.render(seg, span, { throwOnError: false, output: 'html', strict: 'ignore', trust: false }); } catch { span.textContent = seg; }
    return span;
  });
  el.replaceChildren(...kids);
  el.setAttribute('aria-label', String(text).replace(/\$/g, ''));
}

// Rough on-screen width of a $-marked text: macros and braces do not draw.
export const visLen = (text) => String(text).replace(/\\(?:left|right|displaystyle|text|operatorname|,|;|!| \s?)/g, '').replace(/\\[a-zA-Z]+/g, 'x').replace(/[{}$^_]/g, '').length;
