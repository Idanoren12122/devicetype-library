// node scripts/build-icons.cjs – renders PNG icons from the mark. Needs Playwright's Chromium.
const { chromium } = require('playwright');
const mark = (pad, r) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${32 + 2 * pad} ${32 + 2 * pad}"><defs><clipPath id="k"><rect x="${-pad}" y="${-pad}" width="${32 + 2 * pad}" height="${32 + 2 * pad}" rx="${r}"/></clipPath></defs><g clip-path="url(#k)"><rect x="${-pad}" y="${-pad}" width="${32 + 2 * pad}" height="${32 + 2 * pad}" fill="#160e0b"/><path fill="#d58a62" d="M7 26 L11 6 H27 L26 11 H15 L14 15 H23 L22 20 H13 L12 26 Z"/></g></svg>`;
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
