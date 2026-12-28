import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addDays, toDate } from '../../src/shared/engine/util';
import { overflow, rows } from './helpers';
import { CAST, type SeedRow, nameOf, prefs, PROFILE, seed, setOf, story } from './progress-seed';

if (process.env.PW_BASE) test.use({ baseURL: process.env.PW_BASE });
test.use({ timezoneId: 'Asia/Jerusalem', locale: 'he-IL' });
const he = (id: string) => nameOf(id).he; const today = () => toDate(Date.now()); const BASIC: SeedRow[] = [{ id: 'profile', type: 'profile', data: PROFILE }, { id: 'prefs', type: 'prefs', data: prefs() }];
const SCREENS = ['/progress', '/progress/strength', `/progress/exercise/${CAST.up}`, '/progress/volume', '/progress/consistency', '/progress/rest', '/progress/compare', '/progress/week', '/progress/learned', '/progress/body', '/progress/photos', '/progress/nutrition', '/recovery', '/history', '/session/s0040'];

test('strength: direction, separate machines, no trend before there is enough', async ({ page }) => {
  await seed(page, story(), '/progress/strength');
  const group = (t: string) => page.locator('section', { has: page.getByRole('heading', { name: t, exact: true }) }).last();
  await expect(group('עולה')).toContainText(he(CAST.legs)); await expect(group('יורד')).toContainText(he(CAST.down)); await expect(group('מוקדם לומר')).toContainText('Row 2');
  await page.goto(`/progress/exercise/${CAST.up}?m=m-new`); await expect(page.getByText('כל מכונה נמדדת לבד', { exact: false })).toBeVisible(); await expect(page.locator('svg.chart').first()).toBeVisible();
  await page.getByRole('button', { name: 'טבלה' }).first().click(); await expect(page.getByRole('table').first()).toBeVisible();
});

test('nothing logged: every screen says so, without an error or an empty chart', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message)); await seed(page, BASIC);
  for (const s of SCREENS) { await page.goto(s); await expect(page.locator('main h1')).toBeVisible(); await page.waitForTimeout(250); expect(await page.locator('main svg.chart').count(), s).toBe(0); expect((await page.locator('main').innerText()).length, s).toBeGreaterThan(25); expect(await page.locator('main').innerText(), s).not.toMatch(/NaN|undefined|null|Infinity/); }
  expect(errors).toEqual([]);
});

test('no overflow at 320, no accessibility violations, both languages', async ({ page }) => {
  test.setTimeout(150_000); await page.setViewportSize({ width: 320, height: 700 }); await page.emulateMedia({ reducedMotion: 'reduce' }); const bad: string[] = [];
  for (const lang of ['he', 'en']) { await seed(page, story({ prefsOver: { lang } })); for (const s of SCREENS) { await page.goto(s); await page.waitForTimeout(400); const o = await overflow(page); if (o.length) bad.push(`${lang} ${s} ${o.join(' ; ')}`); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), s).toBeLessThanOrEqual(0); if (lang === 'he') for (const v of (await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations) bad.push(`${s} ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`); } }
  expect(bad).toEqual([]);
});

test('history: filter by exercise, then edit, add and delete sets with undo', async ({ page }) => {
  await seed(page, story({ weeks: 6 }), `/history?ex=${CAST.down}`); const first = page.locator('main .list a').first(); await expect(first).toContainText('×'); await first.click(); await expect(page).toHaveURL(/session\//); const id = page.url().split('/').at(-1)!; const n = async () => (await rows(page, 'set')).filter((r) => r.data.sessionId === id).length; const before = await n();
  await page.getByRole('button', { name: 'להוסיף סט' }).first().click(); const dlg = page.getByRole('dialog'); await dlg.getByRole('button', { name: 'הוספה', exact: true }).click(); await expect.poll(n).toBe(before + 1);
  await page.getByRole('button', { name: /^סט 1:/ }).first().click(); await dlg.getByRole('button', { name: /מחיקה|למחוק/ }).click(); await expect.poll(n).toBe(before); await page.getByRole('button', { name: 'ביטול', exact: true }).last().click(); await expect.poll(n).toBe(before + 1);
});

test('session: moving the date moves its sets; delete can be undone; template and repeat', async ({ page }) => {
  await seed(page, story({ weeks: 6 }), '/session/s0010'); const s0 = (await rows(page, 'session')).find((r) => r.id === 's0010')!.data; const at0 = (await rows(page, 'set')).filter((r) => r.data.sessionId === 's0010').map((r) => r.data.at).sort();
  const day = addDays(s0.date, -1); await page.getByRole('button', { name: 'עריכת פרטי האימון' }).click(); await page.getByLabel('תאריך', { exact: true }).fill(day); await page.getByRole('button', { name: 'שמירה' }).click();
  await expect.poll(async () => (await rows(page, 'session')).find((r) => r.id === 's0010')!.data.date).toBe(day); const s1 = (await rows(page, 'session')).find((r) => r.id === 's0010')!.data; const shift = s1.startedAt - s0.startedAt; expect(shift).not.toBe(0); expect(s1.endedAt - s1.startedAt).toBe(s0.endedAt - s0.startedAt); expect((await rows(page, 'set')).filter((r) => r.data.sessionId === 's0010').map((r) => r.data.at).sort()).toEqual(at0.map((x) => x + shift));
  await page.getByRole('button', { name: 'לשמור כתבנית' }).click(); await expect.poll(async () => (await rows(page, 'template')).length).toBe(1);
  await page.getByRole('button', { name: 'למחוק את האימון' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'למחוק', exact: true }).click(); await expect(page).toHaveURL(/history/); await expect.poll(async () => (await rows(page, 'session')).some((r) => r.id === 's0010')).toBe(false); await page.getByRole('button', { name: 'ביטול', exact: true }).last().click(); await expect.poll(async () => (await rows(page, 'set')).filter((r) => r.data.sessionId === 's0010').length).toBe(at0.length);
  await page.goto('/session/s0010'); await page.getByRole('button', { name: 'לחזור על האימון הזה היום' }).click(); await expect(page).toHaveURL(/workout/); expect((await rows(page, 'session')).filter((r) => r.data.status === 'active')).toHaveLength(1);
});

test('after a workout: a real record is named, feeling is optional, one way home', async ({ page }) => {
  const now = Date.now(); const it = { id: 'i', exerciseId: CAST.legs, machineId: null, sets: 1, repMin: 4, repMax: 6, rir: 1, restSec: null, warmup: null, note: '', skipped: false, replacedFrom: null }; const ses = (at: number, status: string) => ({ name: 'A', date: toDate(at), startedAt: at, endedAt: status === 'done' ? at + 3_000_000 : null, status, programId: null, programRevision: null, dayId: null, gymId: null, items: [it], readiness: null, note: '' });
  await seed(page, [...BASIC, { id: 'old', type: 'session', data: ses(now - 7 * 86_400_000, 'done') }, { id: 'new', type: 'session', data: ses(now - 2_400_000, 'active') }, { id: 'x1', type: 'set', data: setOf({ sessionId: 'old', itemId: 'i', exerciseId: CAST.legs, weight: 100, reps: 5, at: now - 7 * 86_400_000 }) }, { id: 'x2', type: 'set', data: setOf({ sessionId: 'new', itemId: 'i', exerciseId: CAST.legs, weight: 100, reps: 7, at: now - 600_000 }) }], '/workout');
  await page.getByRole('button', { name: /לסיים|סיום/ }).filter({ visible: true }).first().click(); const c = page.getByRole('dialog').getByRole('button', { name: /לסיים|סיום/ }); if (await c.first().isVisible().catch(() => false)) await c.first().click();
  await expect(page.getByRole('heading', { name: 'האימון נשמר' })).toBeVisible(); await expect(page.getByText('שיא אחד')).toBeVisible(); await expect(page.getByText('100 × 5')).toBeVisible();
  await page.getByRole('radio', { name: 'טוב', exact: true }).or(page.getByRole('button', { name: 'טוב', exact: true })).first().click(); await expect.poll(async () => (await rows(page, 'session')).find((r) => r.id === 'new')!.data.readiness).toBe(4); await page.getByRole('button', { name: 'סיום', exact: true }).click(); await expect(page).toHaveURL(/\/$/);
});

test('sleep: across midnight, time in bed is not sleep, undo, and an optional check-in', async ({ page }) => {
  await seed(page, BASIC, '/recovery'); const save = page.getByRole('button', { name: 'שמירה', exact: true });
  await page.getByRole('button', { name: 'לרשום שינה' }).click(); await page.getByLabel('נרדמתי').fill('23:40'); await page.getByLabel('התעוררתי').fill('06:10'); await expect(page.getByRole('dialog').getByRole('status')).toContainText('6:30'); await save.click();
  await expect.poll(async () => (await rows(page, 'sleep')).map((r) => r.data)).toMatchObject([{ date: today(), minutes: 390, asleepKnown: true, tz: 'Asia/Jerusalem' }]);
  await page.getByRole('button', { name: 'ביטול', exact: true }).last().click(); await expect.poll(async () => (await rows(page, 'sleep')).length).toBe(0);
  await page.getByRole('button', { name: 'היום הקודם' }).click(); await page.getByRole('button', { name: 'לרשום שינה' }).click(); await page.getByRole('switch').click(); await page.getByLabel('נכנסתי למיטה').fill('08:00'); await page.getByLabel('התעוררתי').fill('15:00'); await save.click();
  await expect.poll(async () => (await rows(page, 'sleep')).map((r) => r.data)).toMatchObject([{ date: addDays(today(), -1), minutes: 420, inBedMinutes: 420, asleepKnown: false }]); await expect(page.locator('main').getByText('זמן במיטה').first()).toBeVisible(); await expect(page.getByText('אין ממוצע שינה', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'להוסיף עייפות, כאבים וסטרס' }).click(); await save.click(); await expect.poll(async () => (await rows(page, 'recovery')).length).toBe(1);
});

test('sharp pain: stop and get checked, never finish the set', async ({ page }) => {
  await seed(page, [...BASIC, { id: 's', type: 'session', data: { name: 'A', date: today(), startedAt: Date.now() - 7_200_000, endedAt: Date.now() - 3_600_000, status: 'done', programId: null, programRevision: null, dayId: null, gymId: null, items: [], readiness: null, note: '' } }, { id: 'p', type: 'set', data: setOf({ sessionId: 's', itemId: 'i', exerciseId: CAST.up, pain: 7, at: Date.now() - 4_000_000 }) }], '/recovery');
  await expect(page.getByText('לעצור את התרגיל', { exact: false })).toBeVisible(); await expect(page.getByText('לרופא או לפיזיותרפיסט', { exact: false })).toBeVisible();
});

test('five years of training: screens open quickly', async ({ page }) => {
  test.setTimeout(120_000); const data = story({ weeks: 260, extraPerSession: 18 }); const n = data.filter((r) => r.type === 'set').length; expect(n).toBeGreaterThan(18_000); await seed(page, data); await page.locator('main svg').first().waitFor(); const out: Record<string, number> = {};
  for (const [s, ready] of [['/progress', 'main .pg-tally'], [`/progress/exercise/${CAST.up}`, 'main svg.chart'], ['/progress/volume', 'main .pg-track'], ['/history', 'main .list a'], ['/recovery', 'main svg.chart'], ['/session/s0700', 'main .sets']] as const) { const t = Date.now(); await page.goto(s); await page.locator(ready).first().waitFor(); out[s] = Date.now() - t; }
  await page.goto('/progress'); await page.locator('main .pg-tally').waitFor(); const t = Date.now(); await page.getByRole('radio', { name: 'הכול' }).or(page.getByRole('button', { name: 'הכול', exact: true })).first().click(); await page.locator('main .pg-tally').waitFor(); out['switch to all'] = Date.now() - t;
  console.info(`${n} sets, ms from cold load:`, JSON.stringify(out)); for (const [k, v] of Object.entries(out)) expect(v, k).toBeLessThan(6000);
});

test('photos: stay on the device, side by side, delete with undo', async ({ page }) => {
  await seed(page, BASIC, '/progress/photos'); const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 400; c.getContext('2d')!.fillRect(0, 0, 300, 400); return c.toDataURL('image/png').split(',')[1]!; }), 'base64'); const sent: string[] = []; page.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); });
  const count = () => page.evaluate(() => new Promise<number>((ok) => { const q = indexedDB.open('meitar-guest'); q.onsuccess = () => { const g = q.result.transaction('photos').objectStore('photos').count(); g.onsuccess = () => { q.result.close(); ok(g.result); }; }; }));
  for (let i = 1; i <= 2; i++) { await page.locator('input[type=file]').first().setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png }); const d = page.getByRole('dialog'); await d.locator('input[type=date]').fill(addDays(today(), i === 1 ? -30 : 0)); await d.getByRole('button', { name: 'שמירה', exact: true }).click(); await expect.poll(count).toBe(i); await expect(d).toBeHidden(); }
  await expect(page.locator('.pg-duo img')).toHaveCount(2); expect(await page.locator('.pg-duo img').evaluateAll((l) => l.every((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true); expect(sent.filter((u) => /photo|sync/.test(u))).toEqual([]);
  await page.locator('.pg-shot').first().click(); await page.getByRole('button', { name: 'מחיקת התמונה' }).click(); await expect.poll(count).toBe(1); await page.getByRole('button', { name: 'ביטול', exact: true }).last().click(); await expect.poll(count).toBe(2);
});

const eat = (date: string, kcal: number, protein: number): SeedRow => ({ id: `e${date}`, type: 'meal', data: { date, at: Date.now(), slot: 'lunch', note: '', scanId: null, items: [{ name: 'x', foodId: null, grams: 100, macros: { kcal, protein, carbs: 0, fat: 0, fiber: null }, source: 'user', estimated: false, unit: 'g', per100: null, sourceId: null, sourceVersion: null, amountSource: 'user', range: null, fraction: 1, preparation: '' }] } });
test('food: days before the first target are not counted as missed', async ({ page }) => {
  const from = addDays(today(), -3); await seed(page, [...BASIC, ...Array.from({ length: 10 }, (_, i) => eat(addDays(today(), -i - 1), 2000, 150)), { id: 'nt', type: 'nutritionTarget', data: { from, macros: { kcal: 2000, protein: 150, carbs: 200, fat: 60, fiber: 30 }, waterMl: 2000, mode: 'manual', reason: { he: '', en: '' }, goal: null, range: null, method: '', inputs: {} } }], '/progress/nutrition');
  await expect(page.getByText('3 מתוך 3 ימים הגיעו ליעד').first()).toBeVisible();
});
test('sleep: two quick taps save one sleep, and one that overlaps yesterday is refused', async ({ page }) => {
  await seed(page, BASIC, '/recovery'); const d = page.getByRole('dialog'); const save = d.getByRole('button', { name: 'שמירה' }); const twice = () => save.evaluate((b: HTMLElement) => { b.click(); b.click(); });
  await page.getByRole('button', { name: 'היום הקודם' }).click(); await page.getByRole('button', { name: 'לרשום שינה' }).click(); await d.getByRole('radio', { name: 'לפי משך' }).click(); await d.getByRole('textbox', { name: /שעות/ }).first().fill('7'); await twice(); await page.waitForTimeout(500); expect(await rows(page, 'sleep')).toHaveLength(1);
  const at = (h: string) => new Date(`${addDays(today(), -1)}T${h}:00`).getTime(); await seed(page, [...BASIC, { id: 'nap', type: 'sleep', data: { date: addDays(today(), -1), bedAt: at('20:00'), wakeAt: at('22:00'), minutes: 120, quality: null, asleepKnown: true, inBedMinutes: null, tz: 'Asia/Jerusalem' } }], '/recovery');
  await page.getByRole('button', { name: 'לרשום שינה' }).click(); await page.getByLabel('נרדמתי').fill('21:00'); await page.getByLabel('התעוררתי').fill('06:00'); await save.click(); await expect(d.getByRole('alert')).toContainText('חופפים');
});
