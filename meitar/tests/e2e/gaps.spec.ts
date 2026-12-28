import { type Page, expect, test } from '@playwright/test';
import { asGuest, item, local, person, profile, program, seed, settled, signIn, context } from './accounts-helpers';
import { onboard, overflow, start, toWork } from './helpers';

/** Paths the coverage review found missing. */
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const rows = async (p: Page, type: string, account = 'guest') => (await local<any>(p, account, 'rec')).filter((r) => r.type === type && !r.deleted); const next = async (p: Page) => { const h = p.locator('.ob-step h1'); const was = (await h.textContent())!; if (/להשיג/.test(was)) await p.getByRole('button', { name: /מסת שריר/ }).click(); await button(p, 'המשך').click(); await expect(h).not.toHaveText(was); };

test('the first set of a new exercise asks for its load, and an unknown one is saved as unknown', async ({ page }) => {
  await onboard(page); await start(page); await toWork(page); await button(page, 'לרשום סט 1').click(); const dlg = page.getByRole('dialog', { name: 'כמה משקל היה?' }); await expect(dlg).toBeVisible(); expect(await rows(page, 'set')).toHaveLength(0); await expect(dlg.getByRole('button', { name: 'לרשום את הסט' })).toBeDisabled();
  await dlg.getByRole('button', { name: 'לא ידוע, לרשום בלי משקל' }).click(); await expect(button(page, 'לרשום סט 2')).toBeVisible(); expect((await rows(page, 'set'))[0].data).toMatchObject({ weight: null, certainty: 'unverified' });
  await page.waitForTimeout(800); await button(page, 'סיום מנוחה').click(); await button(page, 'לרשום סט 2').click(); await expect.poll(async () => (await rows(page, 'set')).length).toBe(2); // asked once, not nagged
});

test('two quick taps log one set, and the rest screen fits a 320 px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 }); await onboard(page); await start(page); await toWork(page); for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'משקל: יותר' }).click();
  const log = page.getByRole('button', { name: /^לרשום סט/ }); await log.evaluate((b: HTMLElement) => { b.click(); b.click(); }); await page.waitForTimeout(900); expect(await rows(page, 'set')).toHaveLength(1);
  await expect(page.getByText(/^[12]:\d\d$/).first()).toBeVisible(); await expect(log).toBeInViewport({ ratio: 0.95 }); expect((await overflow(page)).filter((x) => !x.startsWith('DIV.rest-line'))).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); // the string is drawn edge to edge on purpose
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main button, main a')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 43.5 || r.height < 43.5) && !e.closest('p'); }).map((e) => e.getAttribute('aria-label') ?? e.textContent)); expect(small).toEqual([]);
});

test('food only: no program, no training tab, and the diary comes first', async ({ page }) => {
  await page.goto('/welcome'); await button(page, 'לבנות תוכנית').first().click(); await page.getByRole('button', { name: /רק תזונה/ }).click(); await next(page); await button(page, 'אחר כך').click();
  await expect(page.getByRole('link', { name: 'להוסיף אוכל' }).first()).toBeVisible(); await expect(page.getByRole('navigation', { name: 'ניווט ראשי' }).getByText('אימונים')).toHaveCount(0); await expect(button(page, 'להתחיל אימון')).toHaveCount(0); expect(await rows(page, 'program')).toHaveLength(0);
  await page.goto('/progress'); await expect(page.getByText('נפח לפי שריר')).toHaveCount(0); await page.goto('/settings/app'); await page.getByRole('switch', { name: /אימונים/ }).click(); await expect(page.getByRole('navigation', { name: 'ניווט ראשי' }).getByText('אימונים')).toBeVisible();
});

test('the first program can be split differently and edited before it is saved', async ({ page }) => {
  await page.goto('/welcome'); await button(page, 'לבנות תוכנית').first().click(); for (let i = 0; i < 8; i++) await next(page); await expect(page.getByRole('heading', { name: 'התוכנית שלך' })).toBeVisible(); await button(page, 'עליון / תחתון').click(); await expect(page.locator('.ob-step h2').first()).toContainText('עליון');
  const first = page.locator('.ob-step .list button').first(); const name = (await first.locator('span').first().textContent())!; const n = await page.locator('.ob-step .list button').count(); await first.click(); await button(page, 'להסיר מהאימון').click(); await expect(page.locator('.ob-step .list button')).toHaveCount(n - 1); await expect(first.locator('span').first()).not.toHaveText(name);
  await button(page, 'מתאים לי').click(); await button(page, 'אחר כך').click(); await expect(button(page, 'להתחיל אימון')).toBeVisible(); const [p] = await rows(page, 'program'); expect(p.data.days.flatMap((d: any) => d.items)).toHaveLength(n - 1); expect(p.data.days[0].name).toMatch(/עליון/);
});

test('a friend who opens a shared program gets it fitted and active at the end of the questions', async ({ browser }) => {
  const p = await person('Kobi'); const { code } = await (await p.api.post('/api/shares', { data: { v: 1, name: 'מתנה', kind: 'custom', exercises: {}, days: program({ days: [{ id: 'd', name: 'A', items: [item('barbell-bench-press'), item('leg-press')] }] }).days } })).json(); const ctx = await context(browser); const page = await ctx.newPage(); await page.goto(`/s/${code}`); await button(page, 'הוספה לתוכניות שלי').click(); await page.waitForURL(/welcome/);
  for (let i = 0; i < 9 && !(await page.getByRole('heading', { name: 'התוכנית שלך' }).isVisible()); i++) { await next(page); await page.waitForTimeout(150); } await button(page, 'מתאים לי').click(); await button(page, 'אחר כך').click(); await expect(button(page, 'להתחיל אימון')).toBeVisible();
  const l = await rows(page, 'program'); expect(l).toHaveLength(1); expect(l[0].data).toMatchObject({ active: true, source: { kind: 'share', id: code } }); expect(await rows(page, 'set')).toHaveLength(0); await ctx.close();
});

test('a supplement reminder is set per product', async ({ context }) => {
  const p = await asGuest(context); await seed(p, 'guest', [['supplement', 'v1', { name: 'ויטמין סודי', dose: '1', active: true }]]); await p.goto('/nutrition?sheet=supplements'); const dlg = p.getByRole('dialog'); await expect(dlg.getByText('ויטמין סודי').first()).toBeVisible();
  await dlg.getByRole('button', { name: 'לקבוע שעה' }).click(); await dlg.locator('input[type=time]').first().fill('21:30'); await dlg.locator('input[type=time]').first().blur(); await expect.poll(async () => (await rows(p, 'supplement'))[0].data.remind).toBe('21:30');
});

test('a new program can be built with a chosen split, and the share entry opens the share sheet', async ({ browser }) => {
  const u = await settled('Shir'); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, u);
  await page.goto('/training'); await button(page, 'תוכנית חדשה').click(); await button(page, 'דחיפה / משיכה / רגליים').click(); await button(page, 'לבנות לי תוכנית').click(); await page.waitForURL(/program\//); await expect(page.getByRole('heading', { name: /דחיפה/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'אפשרויות', exact: true }).click(); await page.getByRole('link', { name: 'לשתף' }).click(); await expect(page.getByRole('dialog', { name: 'זה מה שישותף' })).toBeVisible(); await ctx.close();
});

test('the movement is shown in the workout and on the exercise page, also offline, and can be paused', async ({ page, context }) => {
  await onboard(page); await page.evaluate(() => navigator.serviceWorker.ready); await start(page); await page.waitForTimeout(500); await context.setOffline(true); await button(page, 'איך עושים').click(); const d = page.getByRole('dialog'); const art = d.locator('.demo-svg'); await expect(art).toBeVisible(); await expect(d.locator('ol li').first()).toBeVisible();
  const at = () => art.locator('g path').evaluateAll((l) => l.map((x) => x.getAttribute('d')).join()); const a = await at(); await expect.poll(at).not.toBe(a); await button(page, 'השהיה של ההדגמה').click(); const b = await at(); await page.waitForTimeout(400); expect(await at()).toBe(b);
  await page.keyboard.press('Escape'); await context.setOffline(false); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/exercise/lat-pulldown'); await expect(page.locator('.demo-svg')).toHaveCount(2); expect(await overflow(page)).toEqual([]);
});

test('with several goals, editing an exercise asks what matters there, once, and sets the range', async ({ context }) => {
  const p = await asGuest(context);
  await seed(p, 'guest', [['profile', 'profile', profile({ goals: ['strength', 'endurance'], exerciseGoals: {}, muscleGoals: {}, principles: {} })], ['program', 'p1', program()]]); await p.goto('/training/program/p1');
  await p.locator('main').getByRole('button', { name: /\d × \d/ }).first().click(); const dlg = p.getByRole('dialog'); await expect(dlg.getByText('מה חשוב לך יותר בתרגיל הזה?')).toBeVisible();
  const max = dlg.getByLabel('מקסימום'); await dlg.getByRole('button', { name: /סיבולת/ }).click(); await expect.poll(async () => Number(await max.inputValue())).toBeGreaterThanOrEqual(15);
  await p.keyboard.press('Escape'); await expect(dlg).toBeHidden(); await p.locator('main').getByRole('button', { name: /\d × \d/ }).first().click(); await expect(dlg.getByText('מה חשוב לך יותר בתרגיל הזה?')).toHaveCount(0);
});
