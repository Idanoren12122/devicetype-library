import { randomBytes } from 'node:crypto';
import { type Page, expect, test } from '@playwright/test';
import { asGuest, change, context, hlc, inviteCode, local, owner, person, profile, program, pull, push, settled, signIn } from './accounts-helpers';

test.setTimeout(90_000);
const themes = (p: Page) => p.getByRole('radio', { name: 'בהיר' }).or(p.getByRole('button', { name: 'בהיר', exact: true })).first();
const rec = async (p: Page, account: string, id: string) => (await local<{ id: string; data: Record<string, unknown>; dirty: number }>(p, account, 'rec')).find((r) => r.id === id);
const HIDE = { lang: 'he', units: 'kg', theme: 'dark', restAutoStart: true, restSound: true, modules: { nutrition: true, recovery: true }, notify: { rest: true }, notifyTimes: { workout: '17:00', nutrition: '20:30', sleep: '08:30', water: [], weeklyDay: 6, weekly: '19:00' }, aiConsent: false, aiShare: { nutrition: true, recovery: true, body: true, limitations: true } };

test('a full device says that a change was not saved', async ({ browser }) => {
  const ctx = await context(browser); const page = await asGuest(ctx); await page.goto('/settings/app'); await expect(themes(page)).toBeVisible();
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await themes(page).click(); await expect(page.getByText('לא נשמר: אין מקום פנוי במכשיר.')).toBeVisible(); expect(await rec(page, 'guest', 'prefs')).toBeUndefined(); await ctx.close();
});

test('two tabs, offline, then a reload and the connection: every change arrives once', async ({ browser }) => {
  const p = await settled('Two'); const ctx = await context(browser); const a = await ctx.newPage(); await signIn(a, p); await a.evaluate(() => navigator.serviceWorker.ready.then(() => 0)); await a.reload(); await expect(a.locator('.tabs')).toBeVisible();
  const b = await ctx.newPage(); await b.goto('/settings/app'); await expect(themes(b)).toBeVisible(); await a.goto('/settings/app'); await expect(themes(a)).toBeVisible(); await ctx.setOffline(true);
  await themes(a).click(); await expect.poll(async () => (await rec(b, p.id, 'prefs'))?.data.theme).toBe('light'); await expect(b.locator('html')).toHaveAttribute('data-theme', 'light');
  await b.getByRole('radio', { name: 'פאונד' }).or(b.getByRole('button', { name: 'פאונד', exact: true })).first().click(); await expect(b.getByRole('radio', { name: 'פאונד' })).toBeChecked(); await b.reload(); await expect(themes(b)).toBeVisible();
  await expect.poll(async () => (await rec(b, p.id, 'prefs'))?.data).toMatchObject({ theme: 'light', units: 'lb' }); await ctx.setOffline(false);
  await expect.poll(async () => (await pull(p)).filter((c) => c.type === 'prefs').map((c) => c.data)).toMatchObject([{ theme: 'light', units: 'lb' }]); await ctx.close();
});

test('settings with a choice from a newer app open, and an edit here does not erase it there', async ({ browser }) => {
  const p = await settled('Newer'); await push(p, [change('prefs', 'prefs', { ...HIDE, homeHide: ['week'] })]); const ctx = await context(browser, { serviceWorkers: 'block' }); const page = await ctx.newPage(); await signIn(page, p);
  // The server is always the newest version; what a later one would send is written into its reply here.
  await page.route('**/api/sync', async (r) => { const res = await r.fetch(); const j = await res.json(); const c = change('prefs', 'prefs', { ...HIDE, units: 'lb', homeHide: ['week', 'not_yet'], later: 1 }, { hlc: hlc('ffffffff', Date.now() + 1000) }); await r.fulfill({ json: { ...j, changes: [...j.changes.filter((x: { id: string }) => x.id !== 'prefs'), c] } }); }, { times: 1 });
  await page.goto('/settings/app'); await expect.poll(async () => (await rec(page, p.id, 'prefs'))?.data.units).toBe('lb'); await page.waitForTimeout(1200);
  const sent = page.waitForRequest((r) => r.url().endsWith('/api/sync') && (r.postDataJSON() as { changes: unknown[] }).changes.length > 0); await themes(page).click();
  expect((await sent).postDataJSON().changes).toMatchObject([{ id: 'prefs', data: { theme: 'light', units: 'lb', homeHide: ['week', 'not_yet'], later: 1 } }]); await ctx.close();
});

test('a program saved from a link before signing up is offered in the questions of the new account', async ({ browser }) => {
  const friend = await person('Kobi'); const { code } = await (await friend.api.post('/api/shares', { data: { v: 1, name: 'מתנה', kind: 'custom', exercises: {}, days: program().days } })).json(); const invite = await inviteCode(await owner());
  const ctx = await context(browser); const page = await ctx.newPage(); await page.goto(`/s/${code}`); await page.getByRole('button', { name: 'הוספה לתוכניות שלי' }).click(); await page.waitForURL(/welcome/);
  await page.goto('/register'); const username = `l_${randomBytes(5).toString('hex')}`; await page.locator('input[name=name]').fill('נועה'); await page.locator('input[name=username]').fill(username); await page.locator('input[name=password]').fill('long-password-1'); await page.locator('input[name=invite]').fill(invite); await page.locator('form button.primary').click();
  await expect(page.locator('.code')).toBeVisible({ timeout: 20_000 }); await page.getByRole('switch').check(); await page.getByRole('button', { name: 'סיום' }).click(); await page.waitForURL(/welcome/); await expect(page.locator('main')).toBeVisible();
  const id = await page.evaluate(() => (JSON.parse(localStorage.getItem('meitar.account')!) as { id: string }).id); const kv = await local<{ k: string; v: unknown }>(page, id, 'kv'); const saved = kv.find((x) => x.k === 'sharedProgram')?.v as string;
  expect((await rec(page, id, saved))?.data.name).toBe('מתנה'); expect(kv.some((x) => x.k === 'pendingRecovery' && x.v)).toBe(false); await ctx.close();
});

test('a workout in progress survives a reload in the middle of a save, and a second person on the phone sees none of it', async ({ browser }) => {
  const a = await settled('First'); const b = await person('Second'); await push(b, [change('profile', 'profile', profile({ name: 'Second' }))]); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, a);
  await page.getByRole('button', { name: 'להתחיל אימון' }).click(); await expect(page).toHaveURL(/workout/); await expect.poll(async () => (await local<{ type: string }>(page, a.id, 'rec')).filter((r) => r.type === 'session').length).toBe(1);
  await page.reload(); await expect(page).toHaveURL(/workout/); expect((await local<{ type: string }>(page, a.id, 'rec')).filter((r) => r.type === 'session')).toHaveLength(1);
  await page.goto('/settings/account'); await page.getByRole('button', { name: 'התנתקות' }).click(); await page.getByRole('button', { name: 'להתנתק ולהשאיר את הנתונים במכשיר' }).click(); await page.waitForURL(/welcome|\/$/);
  await signIn(page, b); expect((await local<{ type: string }>(page, b.id, 'rec')).filter((r) => r.type === 'session' || r.type === 'program')).toEqual([]);
  const kv = (await local<{ k: string; v: unknown }>(page, b.id, 'kv')).filter((x) => x.v).map((x) => x.k); for (const k of ['rest', 'nextLoad', 'warmSkip', 'focus', 'setStart']) expect(kv).not.toContain(k);
  expect((await pull(b)).some((c) => c.type === 'session')).toBe(false); await ctx.close();
});
