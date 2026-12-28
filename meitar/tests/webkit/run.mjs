/**
 * The app in a real WebKit engine (WebKitGTK), the family Safari belongs to, driven over plain W3C WebDriver.
 * It shows engine problems: storage, dates, layout, RTL, focus, sound, photos. It is not iOS: no home-screen install,
 * no on-screen keyboard, no VoiceOver, no HEIC. Those stay on the iPhone list in docs/TEST_PLAN.md.
 *   apt install webkit2gtk-driver xvfb ; npm run build ; npm run test:webkit
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const BASE = process.env.PW_BASE ?? `http://localhost:${process.env.E2E_PORT ?? 8799}`, PORT = 4455, OUT = 'node_modules/.cache/webkit';
const MINI = ['/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', '/usr/lib/x86_64-linux-gnu/webkitgtk-6.0/MiniBrowser'].find(existsSync);
if (!MINI) { console.error('WebKitGTK is not installed: apt install webkit2gtk-driver'); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f, ms = 20_000) => { const end = Date.now() + ms; let last; for (;;) { try { last = await f(); if (last) return last; } catch (e) { last = e.message; } if (Date.now() > end) throw new Error(`timed out: ${what} (${String(last).slice(0, 200)})`); await sleep(120); } };

const children = [];
const start = (cmd, args) => { const c = spawn(cmd, args, { stdio: 'ignore', detached: true, env: { ...process.env, LANGUAGE: 'he' } }); children.push(c); return c; };
const stop = () => { for (const c of children) try { process.kill(-c.pid); } catch { /* already gone */ } };
process.on('exit', stop);

let session;
const wd = async (method, path, body) => {
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`, { method, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined }); const { value } = await r.json();
  if (!r.ok) throw new Error(`${value?.error}: ${value?.message}`); return value;
};
const s = (method, path, body) => wd(method, `/session/${session}${path}`, body);
const js = (f, ...args) => s('POST', '/execute/sync', { script: `return (${f}).apply(null, arguments)`, args });
const jsAsync = (f, ...args) => s('POST', '/execute/async', { script: `const done = arguments[arguments.length - 1]; (${f}).apply(null, arguments).then(done, (e) => done({ error: String(e) }))`, args });
// This engine's private mode, the only one WebDriver offers, can lock its store when a page is reloaded in the middle of a
// write. People are told what to do (src/app/lib/app.tsx); here each step lets the last write finish.
const go = async (path) => { await sleep(700); await s('POST', '/url', { url: BASE + path }); await until(`page ${path}`, () => js(() => !!document.querySelector('main, .page, h1'))); };
const EL = 'element-6066-11e4-a52e-4f735466cecf';
const find = (xpath) => s('POST', '/element', { using: 'xpath', value: xpath }).then((e) => e[EL]);
const button = (text) => `//*[self::button or self::a or @role='button' or @role='radio'][not(@disabled)][contains(normalize-space(.), "${text}") or contains(@aria-label, "${text}")]`;
const tap = (text, ms) => until(`button "${text}"`, async () => { await s('POST', `/element/${await find(button(text))}/click`); return true; }, ms);
const sees = (text) => until(`text "${text}"`, () => js((t) => document.body.innerText.includes(t), text));
const rows = (type) => jsAsync((type) => new Promise((ok, no) => { const q = indexedDB.open('meitar-guest'); q.onerror = () => no(q.error); q.onsuccess = () => { const g = q.result.transaction('rec').objectStore('rec').getAll(); g.onsuccess = () => { q.result.close(); ok(g.result.filter((r) => r.type === type && !r.deleted)); }; }; }), type);
const shot = async (name) => writeFileSync(`${OUT}/${name}.png`, Buffer.from(await s('GET', '/screenshot'), 'base64'));

/** Printed with a failure: is the store answering, did the app start, who serves the files. */
const state = () => jsAsync(async () => { const race = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r('no answer'), 3000))]); return { url: location.pathname, root: document.getElementById('root')?.innerHTML.length, worker: !!navigator.serviceWorker?.controller, store: await race(new Promise((ok) => { const q = indexedDB.open('meitar-guest'); q.onsuccess = () => { const g = q.result.transaction('rec').objectStore('rec').count(); g.onsuccess = () => { q.result.close(); ok(g.result); }; g.onerror = () => ok(String(g.error)); }; q.onerror = () => ok(String(q.error)); })), scripts: performance.getEntriesByType('resource').filter((x) => /\.js/.test(x.name)).length }; });

const results = []; const only = process.argv[2];
const test = async (name, f) => { if (only && !name.includes(only) && results.length) return; const at = Date.now(); try { await f(); results.push(true); console.log(`ok    ${name}  ${Date.now() - at} ms`); } catch (e) { results.push(false); console.log(`FAIL  ${name}\n      ${e.message}`); console.log('     ', JSON.stringify(await state().catch((x) => x.message)).slice(0, 600)); await shot(`fail-${results.length}`).catch(() => {}); } };

if (!process.env.DISPLAY) { start('Xvfb', [':97', '-screen', '0', '1280x1000x24', '-nolisten', 'tcp']); process.env.DISPLAY = ':97'; await sleep(800); }
if (!(await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false))) { start('bash', ['tests/e2e/server.sh']); await until('server', () => fetch(`${BASE}/api/health`).then((r) => r.ok), 90_000); }
start('WebKitWebDriver', [`--port=${PORT}`]);
await until('driver', () => wd('GET', '/status'));
const opened = await wd('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: MINI, args: ['--automation'] } } } });
session = opened.sessionId; console.log(`${opened.capabilities.browserName} ${opened.capabilities.browserVersion}`);
await s('POST', '/timeouts', { script: 20_000, pageLoad: 40_000, implicit: 0 }); await s('POST', '/window/rect', { x: 0, y: 0, width: 420, height: 900 });

await test('onboarding builds a program', async () => {
  await go('/'); if (await js(() => document.documentElement.lang !== 'he')) await tap('עברית'); await tap('לבנות תוכנית'); await tap('המשך'); await tap('מסת שריר'); for (let i = 0; i < 7; i++) await tap('המשך'); await tap('מתאים לי'); await tap('אחר כך'); await sees('להתחיל אימון'); await shot('today');
  assert.equal((await rows('program')).length, 1);
});
await test('right to left, and nothing sticks out', async () => {
  for (const path of ['/', '/training', '/training/library', '/exercise/lat-pulldown', '/nutrition', '/nutrition/targets', '/progress', '/recovery', '/coach', '/science', '/settings', '/login', '/welcome']) {
    await go(path); await sleep(500);
    const r = await js(() => ({ dir: getComputedStyle(document.documentElement).direction, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, out: [...document.querySelectorAll('main *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && !e.closest('.scroll, .tbl-wrap, svg, .sr-only') && (b.left < -1 || b.right > innerWidth + 1); }).map((e) => e.className || e.tagName).slice(0, 3) }));
    assert.equal(r.dir, 'rtl', path); assert.ok(r.wide <= 1, `${path} scrolls sideways by ${r.wide}`); assert.deepEqual(r.out, [], path);
  }
});
await test('a logged set and the rest timer survive a reload', async () => {
  await go('/'); await tap('להתחיל אימון'); await tap('לדלג על החימום'); for (let i = 0; i < 3; i++) await tap('משקל: יותר'); await tap('לרשום סט 1'); await until('second set', () => find(button('לרשום סט 2')));
  const clock = () => js(() => /\d+:\d\d/.exec(document.querySelector('[role=timer] .time')?.textContent ?? '')?.[0] ?? null);
  const sec = (x) => { const [m, y] = x.split(':'); return m * 60 + +y; };
  const before = sec(await until('timer', clock)); await shot('workout'); await sleep(2500); await s('POST', '/refresh'); await until('second set after reload', () => find(button('לרשום סט 2')));
  const after = sec(await until('timer after reload', clock)); assert.ok(after <= before - 2 && after > before - 25, `${before} then ${after}`);
  const sets = await rows('set'); assert.equal(sets.length, 1); assert.ok(sets[0].data.weight > 0);
});
await test('typing: numbers, Hebrew text and the coach', async () => {
  await go('/workout'); const box = await until('weight', () => find("//input[@aria-label='משקל']")); const mode = await s('GET', `/element/${box}/attribute/inputmode`); assert.equal(mode, 'decimal');
  await s('POST', `/element/${box}/click`); await s('POST', `/element/${box}/clear`); await s('POST', `/element/${box}/value`, { text: '42,5' }); await tap('לרשום סט 2');
  await until('saved', async () => (await rows('set')).some((x) => x.data.weight === 42.5));
  await go('/coach'); const say = await until('message box', () => find('//textarea')); await s('POST', `/element/${say}/value`, { text: 'מה התרגיל הבא?' }); await tap('לשלוח'); await until('an answer', async () => (await rows('message')).some((m) => m.data.role === 'assistant' && m.data.text.length > 5)); await shot('coach');
  const small = await js(() => [...document.querySelectorAll('input:not([type=file]):not([type=checkbox]), textarea, select')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length); assert.equal(small, 0, 'text fields under 16px make iOS zoom in');
});
await test('the keyboard reaches and shows focus', async () => {
  await go('/training'); const seen = []; for (let i = 0; i < 6; i++) { await s('POST', '/actions', { actions: [{ type: 'key', id: 'k', actions: [{ type: 'keyDown', value: '\uE004' }, { type: 'keyUp', value: '\uE004' }] }] }); seen.push(await js(() => { const e = document.activeElement, c = getComputedStyle(e); return e === document.body ? null : { name: (e.ariaLabel || e.textContent || '').trim().slice(0, 20), ring: c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0, fv: e.matches(':focus-visible')}; })); }
  const on = seen.filter(Boolean); assert.ok(on.length >= 4, JSON.stringify(seen)); // Without a window manager the page is never the active window, and WebKit then matches no :focus-visible at all.
  if (await js(() => document.hasFocus())) assert.ok(on.every((x) => x.ring), JSON.stringify(on)); else console.log('      order only: the window is not active, so the focus ring cannot be judged');
});
await test('no camera: the barcode screen says so and typing works', async () => {
  await go('/nutrition/scan?mode=barcode'); await sleep(1500);
  const r = await js(() => ({ text: document.body.innerText, field: !!document.querySelector('input[aria-label="מספר הברקוד"]'), file: document.querySelector('[data-testid="barcode-file"]')?.accept })); await shot('barcode');
  assert.ok(r.field, r.text.slice(0, 200)); assert.match(r.text, /אין מצלמה|חסומה|לכוון/); assert.equal(r.file, 'image/*');
});
await test('photos: a large one is decoded; private mode refusing to keep it is reported, not thrown away silently', async () => {
  const r = await jsAsync(async () => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; c.getContext('2d').fillRect(0, 0, 3000, 2000); const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8)); const m = await createImageBitmap(b); return { width: m.width, type: b.type }; });
  assert.deepEqual(r, { width: 3000, type: 'image/jpeg' });
  await go('/progress/photos'); const png = `${process.cwd()}/dist/icon-512.png`; await until('photo field', () => find("//input[@type='file']")).then((e) => s('POST', `/element/${e}/value`, { text: png })); await sees('תמונה חדשה'); await sleep(600); await tap('שמירה'); await sees('התמונה לא נשמרה');
});
await test('what iOS needs is declared', async () => {
  await go('/'); const r = await js(() => ({ view: document.querySelector('meta[name=viewport]')?.content, icon: !!document.querySelector('link[rel=apple-touch-icon]'), manifest: !!document.querySelector('link[rel=manifest]'), lang: document.documentElement.lang })); assert.match(r.view, /viewport-fit=cover/); assert.doesNotMatch(r.view, /user-scalable=no|maximum-scale=1/); assert.ok(r.icon && r.manifest); assert.equal(r.lang, 'he');
});
await test('accessibility rules in both themes', async () => {
  const axe = readFileSync('node_modules/axe-core/axe.min.js', 'utf8'); const bad = [];
  for (const theme of ['dark', 'light']) for (const path of ['/', '/workout', '/nutrition', '/progress', '/coach', '/science']) {
    await go(path); await js((t) => { document.documentElement.dataset.theme = t; }, theme); await sleep(600); await s('POST', '/execute/sync', { script: axe, args: [] });
    const v = await jsAsync(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((x) => `${x.id}: ${x.nodes[0].target}`)); if (v.length || v.error) bad.push(`${theme} ${path} ${JSON.stringify(v)}`);
  }
  assert.deepEqual(bad, []);
});
await test('the opening page runs', async () => { await go('/welcome'); await sleep(3000); await shot('opening'); assert.ok(await js(() => document.body.innerText.trim().length > 40)); });

await s('DELETE', '').catch(() => {}); stop();
const failed = results.filter((x) => !x).length; console.log(`${results.length - failed} passed${failed ? `, ${failed} failed` : ''}`); process.exit(failed ? 1 : 0);
