import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import { OWNER, asGuest, change, client, context, hlc, inviteCode, item, local, noSideScroll, owner, person, profile, program, pull, push, seed, settled, signIn, stretch } from './accounts-helpers';

test.setTimeout(90_000);
const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name });
const toFile = (data: unknown) => ({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) });

test('invitation → register → recovery code → guest data moves in → sign out → recover', async ({ browser }) => {
  const o = await owner(); const code = await inviteCode(o, { maxUses: 1 }); const ctx = await context(browser, { permissions: ['clipboard-read', 'clipboard-write'] }); const page = await asGuest(ctx); const username = `n_${code.slice(0, 8).toLowerCase()}`;
  await page.goto(`/i/${code}`); await expect(page.getByRole('heading', { name: /הזמנה מאת/ })).toBeVisible(); await page.getByRole('link', { name: 'יצירת חשבון' }).click();
  await expect(page.locator('input[name=invite]')).toHaveValue(code); await expect(page.locator('input[name=password]')).toHaveAttribute('autocomplete', 'new-password'); await expect(page.locator('input[name=username]')).toHaveAttribute('autocomplete', 'username');
  await page.locator('form button.primary').click(); await expect(page.getByText('צריך שם')).toBeVisible(); await expect(page.locator('input[name=name]')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('input[name=name]').fill('נועם'); await page.locator('input[name=username]').fill(username); await page.locator('input[name=password]').fill('first-password-1'); await page.locator('form button.primary').click();
  // The code is shown until it is confirmed, even across a reload.
  await expect(page.locator('.code')).toBeVisible({ timeout: 20_000 }); await expect(button(page, 'סיום')).toBeDisabled(); const shown = (await page.locator('.code span').allTextContents()).join('-'); expect(shown.replaceAll('-', '')).toHaveLength(24);
  page.on('dialog', (d) => void d.accept()); await page.reload(); await expect(page.locator('.code')).toBeVisible(); expect((await page.locator('.code span').allTextContents()).join('-')).toBe(shown);
  await button(page, 'העתקה').click(); expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown); await page.getByRole('switch').check(); await button(page, 'סיום').click();
  await page.waitForURL((u) => u.pathname === '/'); await expect(page.locator('.tabs')).toBeVisible();
  await page.goto('/training'); await expect(page.getByText('תוכנית אורח').first()).toBeVisible();
  const me = { id: '', username, name: 'נועם', password: 'first-password-1', api: await client() }; const key = stretch(me.password, username); const login = await me.api.post('/api/auth/login', { data: { username, key } }); expect(login.ok()).toBe(true);
  await expect.poll(async () => (await pull(me)).filter((c) => c.type === 'program').length).toBe(1);
  // The invitation was for one person.
  const again = await (await client()).post('/api/auth/register', { data: { username: `${username}x`, name: 'x', key, recoveryKey: key, inviteCode: code } }); expect(again.status()).toBe(403);
  await page.goto('/settings/account'); await button(page, 'התנתקות').click(); await button(page, 'להתנתק ולמחוק מהמכשיר').click(); await page.waitForURL(/welcome|login|\/$/);
  await page.goto('/recover'); await page.locator('input[name=username]').fill(username); await page.locator('input[name=recovery-code]').fill(shown.toLowerCase()); await page.locator('input[name=password]').fill('second-password-2'); await page.locator('form button.primary').click();
  await expect(page.locator('.code')).toBeVisible({ timeout: 20_000 }); expect((await page.locator('.code span').allTextContents()).join('-')).not.toBe(shown);
  await page.getByRole('switch').check(); await button(page, 'סיום').click(); await page.waitForURL((u) => u.pathname === '/'); await page.goto('/training'); await expect(page.getByText('תוכנית אורח').first()).toBeVisible();
  expect((await (await client()).post('/api/auth/login', { data: { username, key } })).status()).toBe(401); await ctx.close();
});

test('wrong password and unreachable server say what happened, in Hebrew', async ({ browser }) => {
  const p = await person(); const ctx = await context(browser); const page = await ctx.newPage(); await page.goto('/login'); await page.locator('input[name=username]').fill(p.username); await page.locator('input[name=password]').fill('not-the-password'); await page.locator('form button.primary').click();
  await expect(page.getByRole('alert')).toContainText(/לא נכונ/, { timeout: 15_000 }); await expect(page.locator('input[name=username]')).toHaveValue(p.username);
  await ctx.setOffline(true); await page.locator('form button.primary').click(); await expect(page.getByRole('alert')).toContainText(/חיבור/, { timeout: 15_000 }); await ctx.close();
});

test('changing the goal shows the difference first, keeps the old program and can be undone', async ({ browser }) => {
  const ctx = await context(browser); const page = await asGuest(ctx); await page.goto('/settings/goals'); const before = (await local<any>(page, 'guest', 'rec')).find((r) => r.id === 'prog-g');
  await button(page, 'כוח').click(); await button(page, /^מסת שריר/).click(); await button(page, 'שמירה').click(); const dialog = page.getByRole('dialog'); await expect(dialog).toContainText('מה ישתנה בתוכנית');
  expect((await local<any>(page, 'guest', 'rec')).find((r) => r.id === 'prog-g').data).toEqual(before.data);
  await dialog.getByRole('button', { name: 'לעדכן את התוכנית' }).click(); await expect(dialog).toBeHidden();
  const rows = await local<any>(page, 'guest', 'rec'); const now = rows.find((r) => r.id === 'prog-g').data; expect(now.revision).toBe(2); expect(now.days[0].items[0].repMax).toBeLessThan(12); expect(rows.filter((r) => r.type === 'programRevision' && !r.deleted)).toHaveLength(1); expect(rows.filter((r) => r.type === 'goalLog' && !r.deleted)).toHaveLength(1);
  await button(page, 'ביטול').last().click(); await expect.poll(async () => (await local<any>(page, 'guest', 'rec')).find((r) => r.id === 'prog-g').data.days[0].items[0].repMax).toBe(12);
  expect((await local<any>(page, 'guest', 'rec')).find((r) => r.id === 'profile').data.goals).toEqual(['hypertrophy']); await ctx.close();
});

test('principles: a personal rule is marked and resets to the goal', async ({ browser }) => {
  const ctx = await context(browser); const page = await asGuest(ctx); await page.goto('/settings/principles'); const row = page.locator('.tall').first(); await expect(row.getByText('לפי המטרה')).toBeVisible();
  await row.getByRole('button', { name: /פחות|להפחית|−|הפחתה/ }).first().click(); const save = button(page, 'שמירה'); if (await save.isVisible().catch(() => false)) await save.click();
  const dialog = page.getByRole('dialog'); await page.waitForTimeout(400); if (await dialog.isVisible()) await dialog.locator('.btn.primary').click();
  await expect(row.getByRole('button', { name: /איפוס/ })).toBeVisible(); await expect.poll(async () => (await local<any>(page, 'guest', 'rec')).find((r) => r.id === 'profile').data.principles.workSets).toBeGreaterThan(0); await ctx.close();
});

test('backup: preview first, nothing twice, damaged file refused', async ({ browser }) => {
  const a = await context(browser, { acceptDownloads: true }); const page = await asGuest(a); await page.goto('/settings/data'); const wait = page.waitForEvent('download'); await button(page, /גיבוי מלא/).click(); const file = await (await wait).path();
  const b = await context(browser); const other = await asGuest(b, false); await other.goto('/settings/data'); const input = other.locator('input[type=file]');
  await input.setInputFiles(toFile('{"half":')); await expect(other.getByRole('alert')).toBeVisible(); expect((await local(other, 'guest', 'rec')).filter((r: any) => r.type === 'program')).toHaveLength(0);
  await input.setInputFiles(file); const dialog = other.getByRole('dialog'); await expect(dialog).toBeVisible(); expect((await local(other, 'guest', 'rec')).filter((r: any) => r.type === 'program')).toHaveLength(0);
  await dialog.getByRole('button', { name: 'לאשר ולייבא' }).click(); await expect(other.locator('.note[role=status]')).toContainText('נוספו'); const count = (await local(other, 'guest', 'rec')).length; expect((await local(other, 'guest', 'rec')).filter((r: any) => r.type === 'program')).toHaveLength(1);
  await input.setInputFiles(file); await expect(dialog).toContainText('כבר יובא'); expect((await local(other, 'guest', 'rec')).length).toBe(count); await a.close(); await b.close();
});

test('invitations: create, copy, cancel', async ({ browser }) => {
  const p = await settled(); const ctx = await context(browser, { permissions: ['clipboard-read', 'clipboard-write'] }); const page = await ctx.newPage(); await signIn(page, p); await page.goto('/friends'); await button(page, 'קישור הזמנה חדש').click(); await page.getByRole('dialog').getByRole('button', { name: 'יצירה והעתקה' }).click();
  await expect(page.locator('.link-box')).toHaveCount(1); const link = await page.evaluate(() => navigator.clipboard.readText()); expect(link).toMatch(/\/i\/[^/]+$/); const code = link.split('/').pop()!; const anon = await client(); expect((await (await anon.get(`/api/invites/${code}`)).json()).valid).toBe(true);
  await button(page, 'ביטול').click(); await page.getByRole('dialog').getByRole('button', { name: 'ביטול הקישור' }).click(); await expect(page.locator('.link-box')).toHaveCount(0); expect((await (await anon.get(`/api/invites/${code}`)).json()).valid).toBe(false);
  await page.goto(`/i/${code}`); await expect(page.getByRole('heading', { name: 'ההזמנה כבר לא בתוקף' })).toBeVisible(); await ctx.close();
});

test('a shared program carries its structure only, and a copy is independent', async ({ browser }) => {
  const p = await settled('Dana'); const custom = { name: { he: 'לחיצה שלי', en: 'My press' }, aliases: ['הלחיצה'], pattern: 'horizontal_press', compound: true, unilateral: false, equipment: ['machine'], primary: ['chest'], secondary: [], stresses: [], stability: 4, load: 'total', increment: 2.5, cues: { he: ['חזה פתוח'], en: [] }, mistakes: { he: [], en: [] }, alternatives: [] };
  await push(p, [change('exercise', 'mine-1', custom), change('program', 'prog-1', program({ days: [{ id: 'd', name: 'יום א|Day A', items: [item('mine-1', { note: 'PRIVATE-NOTE', machineId: 'PRIVATE-MACHINE' }), item('back-squat')] }] }))]);
  const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, p); await page.goto('/friends'); await button(page, /הבסיס שלי/).click(); const dialog = page.getByRole('dialog'); await expect(dialog).toContainText('יום א / Day A'); await expect(dialog).toContainText('לחיצה שלי / My press'); await expect(dialog).toContainText('הלחיצה'); await expect(dialog).toContainText('חזה פתוח');
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/shares') && r.request().method() === 'POST'); await dialog.getByRole('button', { name: 'יצירת קישור' }).click(); const code = (await (await reply).json()).code as string; expect(await (await (await client()).get(`/api/shares/${code}`)).text()).not.toContain('PRIVATE');
  // A guest whose gym has no barbell copies it, adapted.
  const g = await context(browser); const guest = await asGuest(g); await seed(guest, 'guest', [['profile', 'profile', profile({ name: 'אורח', equipment: ['machine', 'cable', 'bodyweight'] })]]); await guest.goto(`/s/${code}`); await expect(guest.getByRole('heading', { name: 'הבסיס שלי' })).toBeVisible(); await expect(guest.getByText('תרגיל אחד להחלפה')).toBeVisible();
  await button(guest, 'הוספה לתוכניות שלי').click(); await guest.waitForURL(/training/); const rows = await local<any>(guest, 'guest', 'rec'); const copy = rows.find((r) => r.type === 'program' && r.data?.source?.kind === 'share'); expect(copy.data.source.id).toBe(code); expect(copy.data.active).toBe(false); const ids = copy.data.days[0].items.map((i: any) => i.exerciseId); expect(ids).not.toContain('back-squat'); expect(ids).not.toContain('mine-1'); expect(rows.some((r) => r.type === 'exercise' && r.id === ids[0] && r.data.name.he === 'לחיצה שלי')).toBe(true);
  // Revoked: the link is dead, the copy is not.
  await page.goto('/friends'); await button(page, 'ביטול הקישור').click(); await page.getByRole('dialog').getByRole('button', { name: 'ביטול הקישור' }).click(); await expect(page.locator('.link-box')).toHaveCount(0); await guest.goto(`/s/${code}`); await expect(guest.getByRole('heading', { name: 'הקישור כבר לא פעיל' })).toBeVisible(); expect((await local<any>(guest, 'guest', 'rec')).find((r) => r.id === copy.id).deleted).toBe(0); await ctx.close(); await g.close();
});

test('a brand new visitor can save a shared program before onboarding', async ({ browser }) => {
  const p = await settled(); const { code } = await (await p.api.post('/api/shares', { data: { v: 1, name: 'מתנה', kind: 'custom', exercises: {}, days: program().days } })).json(); const ctx = await context(browser); const page = await ctx.newPage(); await page.goto(`/s/${code}`); await button(page, 'הוספה לתוכניות שלי').click(); await page.waitForURL(/welcome/); expect((await local<any>(page, 'guest', 'rec')).filter((r) => r.type === 'program')).toHaveLength(1); await ctx.close();
});

test('changing the password signs other devices out', async ({ browser }) => {
  const p = await settled(); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, p); await page.goto('/settings/account'); await button(page, 'החלפת סיסמה').click(); await page.locator('input[name=current]').fill('wrong-password-x'); await page.locator('input[name=new]').fill('brand-new-pass-9'); await button(page, 'החלפה').click(); await expect(page.getByRole('alert')).toContainText('הסיסמה הנוכחית לא נכונה', { timeout: 15_000 });
  await page.locator('input[name=current]').fill(p.password); await button(page, 'החלפה').click(); await expect(page.getByRole('dialog')).toBeHidden({ timeout: 15_000 }); expect((await p.api.get('/api/auth/me')).status()).toBe(401); await button(page, 'לסנכרן עכשיו').click(); await expect(page.locator('[data-sync=synced]')).toBeVisible(); await ctx.close();
});

test('deleting the account needs the password and empties server and device', async ({ browser }) => {
  const p = await settled(); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, p); await page.goto('/settings/account'); await button(page, 'מחיקת החשבון').click(); await page.locator('dialog input[name=password]').fill('wrong-password-x'); await button(page, 'למחוק את החשבון לתמיד').click(); await expect(page.getByRole('dialog').getByRole('alert')).toContainText('לא נמחק', { timeout: 15_000 }); expect((await p.api.get('/api/auth/me')).ok()).toBe(true);
  await page.locator('dialog input[name=password]').fill(p.password); await button(page, 'למחוק את החשבון לתמיד').click(); await expect.poll(async () => (await p.api.get('/api/auth/me')).status(), { timeout: 15_000 }).toBe(401); expect((await (await client()).post('/api/auth/login', { data: { username: p.username, key: stretch(p.password, p.username) } })).status()).toBe(401);
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name)).catch(() => ['busy']), { timeout: 10_000 }).not.toContain(`meitar-${p.id}`); await ctx.close();
});

test('administration: counts and accounts, never content; closed to everyone else', async ({ browser }) => {
  const p = await settled('פרטי'); const u = await context(browser); const up = await u.newPage(); await signIn(up, p); await up.goto('/admin'); await up.waitForURL(/settings/); expect((await p.api.get('/api/admin/overview')).status()).toBe(403); await u.close();
  const o = await owner(); await push(o, [change('profile', 'profile', profile({ name: OWNER.name })), change('program', 'prog-1', program())]); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, OWNER); await page.goto('/admin'); await expect(page.locator('.figures')).toBeVisible(); await expect(page.getByText('לא נגישים למנהל')).toBeVisible(); await noSideScroll(page);
  await page.goto('/admin/users'); const search = page.getByRole('searchbox'); await expect(page.locator('.list').first()).toBeVisible(); if (await search.isVisible()) await search.fill(p.username); const row = page.locator('.list > div', { hasText: p.username }); await row.getByRole('button', { name: 'להשבית' }).click(); await page.getByRole('dialog').getByRole('button', { name: 'השבתה' }).click(); await expect(row.getByText('מושבת')).toBeVisible(); expect((await p.api.get('/api/auth/me')).ok()).toBe(false); await row.getByRole('button', { name: 'להפעיל' }).click(); await expect(row.getByText('מושבת')).toBeHidden(); await ctx.close();
});

test('catalog: publish a template, meet a concurrent publish without overwriting it', async ({ browser }) => {
  const o = await owner(); await push(o, [change('profile', 'profile', profile({ name: OWNER.name })), change('program', 'prog-1', program())]); const start = await (await o.api.get('/api/catalog')).json(); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, OWNER); await page.goto('/admin/catalog');
  await button(page, 'תבנית מתוכנית שלי').click(); const dialog = page.getByRole('dialog'); await dialog.getByRole('button', { name: /הבסיס שלי/ }).click(); await dialog.getByLabel('תיאור בעברית').fill('תבנית בדיקה'); await dialog.getByRole('button', { name: 'שמירה בטיוטה' }).click();
  // Someone else publishes an announcement first.
  const live = await (await o.api.get('/api/catalog')).json(); const theirs = await o.api.put('/api/admin/catalog', { data: { ...live, announcement: { he: 'הודעה של אחר', en: 'Theirs' } } }); expect(theirs.ok(), await theirs.text()).toBe(true);
  await button(page, /^פרסום גרסה/).click(); await page.getByRole('dialog').getByRole('button', { name: 'פרסום', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('מישהו פרסם בינתיים'); await button(page, 'להחיל ולפרסם').click(); await expect(page.getByText(/גרסה \d+ פורסמה/)).toBeVisible();
  const end = await (await o.api.get('/api/catalog')).json(); expect(end.announcement.he).toBe('הודעה של אחר'); expect(end.templates.some((t: any) => t.description.he === 'תבנית בדיקה')).toBe(true); expect(end.version).toBe(live.version + 2);
  expect((await o.api.put('/api/admin/catalog', { data: { ...start, version: end.version } })).ok()).toBe(true); await ctx.close();
});

test('settings, sharing and account screens: accessible, no sideways scroll', async ({ browser }) => {
  test.setTimeout(180_000); const p = await settled(); const bad: string[] = [];
  for (const colorScheme of ['light', 'dark'] as const) { const ctx = await context(browser, { colorScheme, reducedMotion: 'reduce', viewport: { width: 320, height: 700 } }); await push(p, [{ ...change('gym', 'g', { name: 'סטודיו', equipment: ['machine'] }), hlc: hlc() }]); const page = await ctx.newPage(); await signIn(page, p); await page.evaluate((s) => document.documentElement.setAttribute('data-test-scheme', s), colorScheme);
    for (const r of ['/settings', '/settings/profile', '/settings/goals', '/settings/schedule', '/settings/equipment', '/settings/limitations', '/settings/exercises', '/settings/principles', '/settings/app', '/settings/notifications', '/settings/ai', '/settings/data', '/settings/account', '/settings/conflicts', '/settings/install', '/settings/about', '/friends', '/register', '/login', '/recover']) { await page.goto(r); await expect(page.locator('h1')).toBeVisible(); await page.waitForTimeout(350); await noSideScroll(page); for (const v of (await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations) bad.push(`${colorScheme} ${r} ${v.id}: ${v.nodes[0]!.target.join(' ')}`); } await ctx.close(); }
  expect(bad).toEqual([]);
});
