// Walks the private copy the way its host shows it: in a folder, inside a sandboxed frame, under a strict policy, on an iPhone.
// npm run build:private && node tests/private/private.mjs [chromium] [screenshot folder]
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
const pw = createRequire(import.meta.url)('playwright');
const [engine = 'chromium', shots] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain' };
const policy = "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; worker-src 'self' blob:";
const missing = [];
const server = createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname;
  if (path === '/') return r.setHeader('content-type', 'text/html').end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><iframe name="app" src="/a/b/index.html" sandbox="allow-scripts allow-same-origin allow-forms" style="border:0;width:100vw;height:100dvh;display:block">');
  try { const file = await readFile(join('dist-private', normalize(path.replace(/^\/a\/b\//, '/').replace(/^\/$/, '/index.html')))); if (!path.startsWith('/a/b/')) throw 0; r.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'content-security-policy': policy }).end(file); }
  catch { missing.push(path); r.writeHead(404).end(); }
}).listen(0, '127.0.0.1'); await new Promise((ok) => server.once('listening', ok));
const browser = await pw[engine].launch(); const context = await browser.newContext({ ...pw.devices['iPhone 15'], defaultBrowserType: undefined, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
const page = await context.newPage(); page.setDefaultTimeout(15_000); const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
let n = 0; const app = () => page.frame('app'); const b = (name) => app().getByRole('button', { name }).first(); const l = (name) => app().getByRole('link', { name }).first();
const see = async (what, loc) => { await loc.waitFor({ state: 'visible' }); await page.waitForTimeout(400); if (shots) await page.screenshot({ path: join(shots, `${engine}-${++n}.png`), scale: 'css' }); const wide = await app().evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 1) throw new Error(`${what}: ${wide}px wider than the phone`); console.log(`ok    ${what}`); };
let bad = 0;
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await see('opening page', b('לבנות תוכנית')); await b('לבנות תוכנית').click();
  const next = () => b('המשך').click(); await next(); await b(/מסת שריר/).click(); for (let i = 0; i < 7; i++) await next();
  await b('מתאים לי').click(); await b('אחר כך').click(); await see('program built, home screen', b('להתחיל אימון'));
  for (const [tab, name] of [['nutrition', 'תזונה'], ['progress', 'התקדמות'], ['coach', 'מאמן']]) { await app().locator(`nav a[href="/${tab}"]`).click(); await see(`${name} opens`, app().locator('main h1').first()); }
  await app().locator('nav a[href="/nutrition"]').click(); await l('הוספת אוכל').click(); await app().getByLabel('חיפוש מזון').fill('ביצה'); await see('food search in the local table', app().getByTestId('results').getByRole('button').first());
  await l(/כניסה לחשבון/).click(); await see('a server feature says it is unavailable', app().getByText('לא זמין בגרסה הפרטית')); await b('חזרה').click();
  await page.reload(); await see('data kept after reopening', b('להתחיל אימון')); await b('להתחיל אימון').click(); await see('workout opens', app().locator('main').first());
} catch (e) { bad = 1; console.log(`FAIL  ${e.message.split('\n').slice(0, 6).join(' | ')}`); if (shots) await page.screenshot({ path: join(shots, `${engine}-fail.png`), scale: 'css' }); console.log((await app()?.locator('body').innerText().catch(() => ''))?.slice(0, 600)); }
if (missing.length || errors.length) { bad = 1; console.log('missing', [...new Set(missing)], 'errors', [...new Set(errors)].slice(0, 10)); }
await browser.close(); server.close(); process.exit(bad);
