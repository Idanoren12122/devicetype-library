import { expect, test } from '@playwright/test';
import { onboard, overflow, rows, start, toWork } from './helpers';

const more = (p: any, n: number) => (async () => { for (let i = 0; i < n; i++) await p.getByRole('button', { name: 'משקל: יותר' }).click(); })();

test('beginner and advanced users get different programs, with nothing personal prefilled', async ({ browser }) => {
  const make = async (o: Parameters<typeof onboard>[1]) => { const c = await browser.newContext(); const p = await c.newPage(); await onboard(p, o); const [prog] = await rows(p, 'program'); const [prof] = await rows(p, 'profile'); const sets = await rows(p, 'set'); await c.close(); return { prog: prog!.data, prof: prof!.data, sets }; };
  const a = await make({ exp: /עד שנה/, days: 2 }); const b = await make({ goal: /^כוח/, exp: /מעל 3/, days: 4 });
  expect(a.prog.days).toHaveLength(2); expect(b.prog.days).toHaveLength(4);
  expect(a.prog.days[0].items[0].rir).toBeGreaterThan(0); expect(b.prog.days[0].items[0].repMax).toBeLessThan(a.prog.days[0].items[0].repMax);
  for (const x of [a, b]) { expect(x.sets).toHaveLength(0); expect(x.prof.limitations).toEqual([]); expect(x.prof.name).toBe(''); expect(x.prof.principles).toEqual({}); }
});

test('sets survive closing the app offline; the rest timer is restored', async ({ page, context }) => {
  await onboard(page); await page.evaluate(() => navigator.serviceWorker.ready); await start(page); await toWork(page); await more(page, 4); const kg = Number(await page.getByRole('textbox', { name: 'משקל', exact: true }).inputValue()); expect(kg).toBeGreaterThan(0);
  await context.setOffline(true); await page.getByRole('button', { name: 'לרשום סט 1' }).click(); await expect(page.getByRole('button', { name: 'לרשום סט 2' })).toBeVisible();
  await page.close(); const p = await context.newPage(); await p.goto('/workout');
  await expect(p.getByRole('button', { name: 'לרשום סט 2' })).toBeVisible(); await expect(p.getByText(/^[12]:\d\d$/).first()).toBeVisible();
  await p.getByRole('button', { name: 'לרשום סט 2' }).click(); await expect.poll(async () => (await rows(p, 'set')).length).toBe(2);
  const s = await rows(p, 'set'); expect(s.every((x) => x.data.weight === kg && x.data.kind === 'work')).toBe(true); expect(s.find((x) => x.data.restSec !== null)!.data.restMeasured).toBe(false);
});

test('marking the start of a set makes the rest measured', async ({ page }) => {
  await onboard(page); await start(page); await toWork(page); await more(page, 2); await page.getByRole('button', { name: 'לרשום סט 1' }).click(); await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'סיום מנוחה' }).click(); await page.getByRole('button', { name: 'לרשום סט 2' }).click();
  await expect.poll(async () => (await rows(page, 'set')).some((x) => x.data.restMeasured === true)).toBe(true);
});

test('a finished workout moves the queue on; a missed one does not reset it; history stays as logged', async ({ page }) => {
  await onboard(page, { days: 2 }); const first = await page.locator('.hero h1').textContent(); await start(page); await toWork(page); await more(page, 4);
  await page.getByRole('button', { name: 'לרשום סט 1' }).click(); await page.getByRole('button', { name: 'סיום', exact: true }).click(); await page.getByRole('button', { name: 'לסיים ולשמור' }).click();
  await expect.poll(async () => (await rows(page, 'session'))[0]?.data.status).toBe('done'); const before = JSON.stringify([await rows(page, 'set'), (await rows(page, 'session'))[0]!.data.items]);
  await page.goto('/'); await expect(page.locator('.hero h1')).not.toHaveText(first!); const second = await page.locator('.hero h1').textContent();
  await page.clock.install({ time: new Date(Date.now() + 9 * 86_400_000) }); await page.reload(); await expect(page.locator('.hero h1')).toHaveText(second!);
  const id = (await rows(page, 'program'))[0]!.id; await page.goto(`/training/program/${id}`); await page.locator('.list button').first().click(); await page.getByRole('button', { name: 'להסיר', exact: true }).click();
  await expect.poll(async () => (await rows(page, 'programRevision')).length).toBe(1); expect(JSON.stringify([await rows(page, 'set'), (await rows(page, 'session'))[0]!.data.items])).toBe(before);
});

test('a program version can be restored', async ({ page }) => {
  await onboard(page); const p0 = (await rows(page, 'program'))[0]!; await page.goto(`/training/program/${p0.id}`); await page.locator('.list button').first().click(); await page.getByRole('button', { name: 'להסיר', exact: true }).click();
  await expect.poll(async () => (await rows(page, 'program'))[0]!.data.revision).toBe(2); await page.getByRole('button', { name: 'אפשרויות', exact: true }).click(); await page.getByRole('button', { name: /גרסאות קודמות/ }).click(); await page.getByRole('button', { name: 'שחזור' }).first().click();
  await expect.poll(async () => (await rows(page, 'program'))[0]!.data.days[0].items.length).toBe(p0.data.days[0].items.length);
});

test('warm-up sets are saved apart from work sets', async ({ page }) => {
  await onboard(page); await start(page); for (let i = 0; i < 16; i++) await page.getByRole('button', { name: 'משקל עבודה: יותר' }).click(); await page.getByRole('button', { name: 'לחימום' }).click(); await page.getByRole('button', { name: 'סיימתי חימום 1' }).click();
  await expect.poll(async () => (await rows(page, 'set')).map((s) => s.data.kind)).toEqual(['warmup']); await page.getByRole('button', { name: 'סיימתי חימום 2' }).click(); const third = page.getByRole('button', { name: 'סיימתי חימום 3' }), log = page.getByRole('button', { name: 'לרשום סט 1' }); await expect(third.or(log)).toBeVisible(); if (await third.isVisible()) await third.click();
  await expect(page.getByRole('button', { name: 'לרשום סט 1' })).toBeVisible();
});

test('the exercise in view is still in view after leaving the workout', async ({ page }) => {
  await onboard(page); await start(page); const name = page.locator('main h1').first(); const first = await name.textContent(); await page.locator('.strand button').nth(2).click(); await expect(name).not.toHaveText(first!); const third = (await name.textContent())!;
  await page.goto('/'); await page.getByRole('button', { name: /להמשיך/ }).first().click(); await expect(name).toHaveText(third);
});

test('the core works with every network call failing', async ({ page }) => {
  await page.route('**/api/**', (r) => r.abort()); await onboard(page); await start(page); await toWork(page); await more(page, 1); await page.getByRole('button', { name: 'לרשום סט 1' }).click(); await expect(page.getByRole('button', { name: 'לרשום סט 2' })).toBeVisible();
});

const ROUTES = ['/', '/training', '/training/library', '/exercise/lat-pulldown', '/history', '/nutrition', '/nutrition/targets', '/progress', '/recovery', '/coach', '/recommendations', '/science', '/settings', '/settings/data', '/settings/ai', '/friends', '/workout'];
for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [1280, 800]] as const) for (const lang of ['he', 'en'] as const) test(`no sideways overflow at ${w}px, ${lang}`, async ({ page }) => {
  test.setTimeout(90_000); await page.setViewportSize({ width: w, height: h }); await onboard(page); await start(page);
  if (lang === 'en') await page.evaluate(() => new Promise<void>((ok) => { const q = indexedDB.open('meitar-guest'); q.onsuccess = () => { const s = q.result.transaction('rec', 'readwrite').objectStore('rec'); const g = s.getAll(); g.onsuccess = () => { const p = g.result.find((x) => x.type === 'prefs'); s.put({ ...(p ?? { id: 'prefs', type: 'prefs', deleted: 0, dirty: 1, a: '', b: '', hlc: '1700000000000-0000-aaaaaaaa' }), data: { ...p?.data, lang: 'en' } }); s.transaction.oncomplete = () => ok(); }; }; }));
  const bad: string[] = []; for (const r of ROUTES) { await page.goto(r); await page.waitForTimeout(450); const o = await overflow(page); if (o.length) bad.push(`${r} → ${o.join(' ; ')}`); if (!(await page.locator('main').count())) bad.push(`${r} is empty`); }
  expect(bad).toEqual([]);
});
