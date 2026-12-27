// node scripts/build-icons.cjs – renders PNG icons from the mark. Needs Playwright's Chromium.
const { chromium } = require('playwright');
const mark = (pad, r) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${32 + 2 * pad} ${32 + 2 * pad}"><rect x="${-pad}" y="${-pad}" width="${32 + 2 * pad}" height="${32 + 2 * pad}" rx="${r}" fill="#3a3de0"/><path d="M6 11Q16 27 26 11" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="16" cy="19" r="3.4" fill="#fff"/></svg>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const [file, size, pad, r] of [['icon-192', 192, 0, 7.4], ['icon-512', 512, 0, 7.4], ['icon-maskable', 512, 5, 0], ['apple-touch-icon', 180, 1, 0]]) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${mark(pad, r)}`);
    await p.screenshot({ path: `public/${file}.png`, omitBackground: true });
  }
  await b.close();
})();
