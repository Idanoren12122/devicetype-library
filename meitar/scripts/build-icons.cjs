// node scripts/build-icons.cjs – renders PNG icons from the mark. Needs Playwright's Chromium.
const { chromium } = require('playwright');
const D = 'M-8 7.5 Q16 24 40 12';
const mark = (pad, r) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${32 + 2 * pad} ${32 + 2 * pad}"><defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop offset="0" stop-color="#f0b78f"/><stop offset=".55" stop-color="#c97a4e"/><stop offset="1" stop-color="#7d4024"/></linearGradient><clipPath id="k"><rect x="${-pad}" y="${-pad}" width="${32 + 2 * pad}" height="${32 + 2 * pad}" rx="${r}"/></clipPath></defs><g clip-path="url(#k)"><rect x="${-pad}" y="${-pad}" width="${32 + 2 * pad}" height="${32 + 2 * pad}" fill="#160e0b"/><path d="${D}" fill="none" stroke="url(#c)" stroke-width="7"/><path d="${D}" fill="none" stroke="#3a1b0f" stroke-width="7" stroke-dasharray=".42 1.5"/><circle cx="16" cy="16.9" r="7.4" fill="#160e0b"/><circle cx="16" cy="16.9" r="6" fill="#f2e8dc"/></g></svg>`;
require('fs').writeFileSync('public/icon.svg', mark(0, 7.4) + '\n');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const [file, size, pad, r] of [['icon-192', 192, 0, 7.4], ['icon-512', 512, 0, 7.4], ['icon-maskable', 512, 5, 0], ['apple-touch-icon', 180, 1, 0]]) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${mark(pad, r)}`);
    await p.screenshot({ path: `public/${file}.png`, omitBackground: true });
  }
  await b.close();
})();
