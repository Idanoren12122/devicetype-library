import { type Page, expect, test } from '@playwright/test';
import { onboard, overflow, rows, start, toWork } from './helpers';

test.use({ viewport: { width: 390, height: 760 } });
const shot = async (p: Page, n: string) => { if (process.env.SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${process.env.SHOTS}/${n}.png`, scale: 'css' }); } };
const b = (p: Page, name: string | RegExp) => p.getByRole('button', { name }).first();
const weigh = async (p: Page, kg: string, reps: string) => { await p.getByRole('textbox', { name: 'משקל', exact: true }).fill(kg); await p.getByRole('textbox', { name: 'חזרות', exact: true }).fill(reps); };
/** Ends the running workout and opens the same day again a week later. */
const again = async (p: Page, days: number) => {
  await b(p, 'סיום').click(); await b(p, 'לסיים ולשמור').click(); await expect.poll(async () => (await rows(p, 'session'))[0]?.data.status).toBe('done');
  await p.clock.install({ time: new Date(Date.now() + 7 * 86_400_000) }); await p.goto('/'); await b(p, 'אימון אחר').click(); await p.getByRole('dialog').getByRole('button').nth(1).click(); await expect(p).toHaveURL(/workout/); await toWork(p); void days;
};

test('last time is shown set by set and copied with one tap; a logged set is undone with one tap', async ({ page }) => {
  await onboard(page); await start(page); await b(page, 'איך עושים').click(); await expect(page.getByRole('dialog').getByText('עובדים בעיקר')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('.wo-pos')).toHaveText(/תרגיל 1 מתוך \d+ · בחירת משקל עבודה/); await toWork(page); await expect(page.locator('.wo-pos')).toHaveText(/תרגיל 1 מתוך \d+ · סט 1 מתוך \d/); await shot(page, '1-first');
  await weigh(page, '60', '8'); await b(page, 'לרשום סט 1').click(); await expect(page.locator('.wo-pos')).toContainText('סט 2'); await shot(page, '2-rest'); await weigh(page, '62.5', '6'); await page.waitForTimeout(750); await b(page, 'לרשום סט 2').click();
  await expect.poll(async () => (await rows(page, 'set')).length).toBe(2); await b(page, 'לבטל את סט 2').click(); await expect.poll(async () => (await rows(page, 'set')).length).toBe(1);
  await page.getByRole('button', { name: 'ביטול', exact: true }).click(); await expect.poll(async () => (await rows(page, 'set')).length).toBe(2);
  await again(page, 7); await expect(page.getByRole('region', { name: 'סטי עבודה' })).toContainText('60 × 8'); await shot(page, '3-again');
  await b(page, 'להעתיק 62.5 × 6 מהפעם הקודמת').click(); await expect(page.getByRole('textbox', { name: 'משקל', exact: true })).toHaveValue('62.5'); await expect(page.getByRole('textbox', { name: 'חזרות', exact: true })).toHaveValue('6');
  expect((await rows(page, 'set')).length).toBe(2); // copying fills the fields, it never logs
});

for (const [w, h] of [[390, 760], [393, 664], [375, 667], [430, 932]] as const) test(`nothing important hides behind the input panel at ${w}×${h}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  await onboard(page); await start(page); await toWork(page); await weigh(page, '60', '8'); await b(page, 'לרשום סט 1').click(); await again(page, 7);
  const y = await page.evaluate(() => { const top = document.querySelector('.dock')!.getBoundingClientRect().top; const low = (s: string) => Math.round(top - document.querySelector(s)!.getBoundingClientRect().bottom); return { advice: low('.advice'), now: low('.set.now') }; }); await shot(page, `7-${h}`);
  expect(y.advice).toBeGreaterThanOrEqual(0); expect(y.now).toBeGreaterThanOrEqual(0); expect(await overflow(page)).toEqual([]);
});

test('the coach opens over the workout, logs, and the rest timer keeps running', async ({ page }) => {
  await onboard(page); await start(page); await toWork(page); await weigh(page, '60', '8'); await b(page, 'לרשום סט 1').click(); await b(page, 'לשאול את המאמן בלי לצאת מהאימון').click();
  const d = page.getByRole('dialog', { name: 'מאמן' }); await expect(d.getByRole('timer')).toBeVisible(); await shot(page, '4-coach'); const say = async (x: string) => { await d.getByRole('textbox', { name: /הודעה למאמן/ }).fill(x); await d.getByRole('button', { name: 'לשלוח' }).click(); };
  await say('גם בשני שש'); await expect.poll(async () => (await rows(page, 'set')).map((s) => s.data.reps).sort()).toEqual([6, 8]); await expect(d.locator('.rcpt').last()).toBeVisible(); await shot(page, '5-coach-said');
  await d.locator('.rcpt').last().click(); await page.getByRole('button', { name: 'לבטל את הפעולה' }).click(); await expect.poll(async () => (await rows(page, 'set')).length).toBe(1);
  await say('תעלה את המשקל בחמישה קילו'); await expect(d.locator('.talk').last()).toContainText('65');
  await d.getByRole('button', { name: 'סגירה' }).first().click(); await expect(page).toHaveURL(/workout/); await expect(page.getByRole('timer')).toBeVisible(); await expect(page.getByRole('textbox', { name: 'משקל', exact: true })).toHaveValue('65');
});

test('a swap and a new order stay in this workout until the person sends them to the program', async ({ page }) => {
  await onboard(page); const before = (await rows(page, 'program'))[0]!.data; await start(page); const day = async () => (await rows(page, 'program'))[0]!.data.days[0].items.map((i: any) => i.exerciseId); const first = await day();
  await b(page, 'תפוס? להחליף').click(); await page.getByRole('dialog').locator('.list button').first().click(); await expect.poll(async () => (await rows(page, 'session'))[0]!.data.items[0].exerciseId).not.toBe(first[0]); expect(await day()).toEqual(first);
  await b(page, 'כן').click(); await expect.poll(async () => (await day())[0]).not.toBe(first[0]); expect((await rows(page, 'program'))[0]!.data.revision).toBe(before.revision + 1); await b(page, 'ביטול').click(); await expect.poll(day).toEqual(first);
  await b(page, 'אפשרויות לתרגיל').click(); await b(page, 'סדר התרגילים').click(); await page.getByRole('dialog').getByRole('button', { name: 'למטה' }).nth(1).click(); await expect.poll(async () => (await rows(page, 'session'))[0]!.data.items[2].exerciseId).toBe(first[1]); expect(await day()).toEqual(first);
  await b(page, 'לשמור את הסדר גם בתוכנית').click(); await expect.poll(async () => (await day())[2]).toBe(first[1]);
});

test('the warm-up can be skipped, and the skip can be undone', async ({ page }) => {
  await onboard(page); await start(page); const w = page.getByRole('region', { name: 'חימום' }), kg = page.getByRole('textbox', { name: 'משקל עבודה', exact: true }), log = b(page, 'לרשום סט 1'); await kg.fill('60'); await b(page, 'לחימום').click(); await expect(w).toBeVisible(); await shot(page, '6-warm');
  await b(page, 'לדלג על החימום').click(); await expect(w).toHaveCount(0); await expect(log).toBeVisible(); await b(page, 'ביטול').click(); await expect(w).toBeVisible(); await expect(log).toHaveCount(0);
});

test('the home screen shows what the person picked, and the workout button always stays', async ({ page }) => {
  await onboard(page); await page.goto('/'); await expect(page.locator('ol.run')).toBeVisible(); await expect(page.getByText('אימונים השבוע')).toBeVisible(); await shot(page, '10-home');
  await page.goto('/settings/app'); await page.getByRole('switch', { name: 'רשימת התרגילים של האימון הבא' }).click(); await page.getByRole('switch', { name: 'אימונים השבוע' }).click(); await page.getByRole('switch', { name: 'תזונה וקיצור להוספת אוכל' }).click();
  await expect.poll(async () => (await rows(page, 'prefs'))[0]?.data.homeHide).toEqual(['plan', 'week', 'food']);
  await page.goto('/'); await expect(b(page, 'להתחיל אימון')).toBeVisible(); await expect(page.locator('ol.run')).toHaveCount(0); await expect(page.getByText('אימונים השבוע')).toHaveCount(0); await expect(page.getByText('תזונה היום')).toHaveCount(0); await shot(page, '11-home-short');
});

test('an existing workout can be put in the chest and back order, with undo', async ({ page }) => {
  await onboard(page); const days = async () => (await rows(page, 'program'))[0]!.data.days as { items: { exerciseId: string }[] }[]; const ids = async () => (await days())[0]!.items.map((i) => i.exerciseId); const made = await ids();
  await page.goto(`/training/program/${(await rows(page, 'program'))[0]!.id}`); const menu = page.getByRole('button', { name: /^אפשרויות ל/ }).first(); await menu.click(); const fix = b(page, 'לסדר חזה וגב לסירוגין');
  await expect(fix).toHaveCount(0); await page.keyboard.press('Escape'); // already in order: nothing to offer
  await page.locator('.list').first().getByRole('button').first().click(); await b(page, 'לדחות').click(); await expect.poll(ids).not.toEqual(made); await page.keyboard.press('Escape'); const mixed = await ids();
  await menu.click(); await fix.click(); await expect.poll(ids).not.toEqual(mixed); const done = await ids(); expect([...done].sort()).toEqual([...made].sort());
  await page.getByRole('button', { name: 'ביטול', exact: true }).last().click(); await expect.poll(ids).toEqual(mixed);
});

test('screens for the eye', async ({ page }) => {
  test.skip(!process.env.SHOTS, 'only when screenshots are asked for');
  await onboard(page); for (const [n, u] of [['food', '/nutrition'], ['progress', '/progress'], ['coach', '/coach'], ['settings', '/settings/app'], ['training', '/training'], ['targets', '/nutrition/targets']] as const) { await page.goto(u); await page.waitForTimeout(500); expect(await overflow(page)).toEqual([]); await shot(page, `20-${n}`); }
  await page.goto('/settings/app'); await page.getByRole('radio', { name: 'בהיר' }).or(page.getByRole('button', { name: 'בהיר' })).first().click(); await page.getByRole('radio', { name: 'English' }).or(page.getByRole('button', { name: 'English' })).first().click(); await expect.poll(async () => { const x = (await rows(page, 'prefs'))[0]?.data; return [x?.lang, x?.theme]; }).toEqual(['en', 'light']);
  for (const [n, u] of [['home', '/'], ['food', '/nutrition'], ['progress', '/progress'], ['coach', '/coach']] as const) { await page.goto(u); await page.waitForTimeout(500); await shot(page, `30-${n}`); }
  await page.goto('/'); await page.getByRole('button', { name: 'Start workout' }).click(); await expect(page.locator('.wo-pos')).toBeVisible(); await shot(page, '30-workout');
});

test('at the end of every main screen the last item sits above the navigation bar', async ({ page }) => {
  await onboard(page);
  for (const u of ['/', '/training', '/nutrition', '/progress', '/settings', '/settings/app']) {
    await page.goto(u); await expect(page.locator('main')).toBeVisible(); await page.waitForTimeout(400); await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(150);
    const gap = await page.evaluate(() => { const nav = document.querySelector('.tabs')!.getBoundingClientRect().top; const low = Math.max(...[...document.querySelectorAll('main a, main button, main p, main label')].filter((e) => (e as HTMLElement).offsetParent && !e.closest('dialog,[role=dialog]')).map((e) => e.getBoundingClientRect().bottom)); return Math.round(nav - low); });
    expect(gap, u).toBeGreaterThanOrEqual(0);
  }
});
