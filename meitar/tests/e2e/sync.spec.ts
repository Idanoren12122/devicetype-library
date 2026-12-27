import { type Page, expect, test } from '@playwright/test';
import { change, client, context, hlc, local, person, profile, program, pull, push, settled, signIn, stretch } from './accounts-helpers';

test.setTimeout(90_000);
const synced = (p: Page) => expect(p.locator('[data-sync=synced]')).toBeVisible({ timeout: 15_000 });
const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name });
/** Screens open offline once the service worker has stored them, a few seconds into the very first visit. */
const installed = (p: Page) => p.evaluate(async () => { await navigator.serviceWorker.ready; });
/** Moves inside the app: a real reload needs the service worker, a link does not. */
const rename = async (p: Page, name: string) => { await p.locator('a[href="/settings/profile"]').click(); await p.getByLabel('איך לקרוא לך?').fill(name); await p.getByLabel('איך לקרוא לך?').blur(); await p.waitForTimeout(300); await p.goBack(); };

test('offline edits upload once, however often the connection returns', async ({ browser }) => {
  const p = await settled(); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, p); await page.goto('/settings/account'); await synced(page); await page.goto('/settings'); await installed(page); await ctx.setOffline(true); await rename(page, 'Offline Name'); await page.locator('a[href="/settings/account"]').first().click(); await expect(page.locator('[data-sync=device]')).toBeVisible(); await expect(page.locator('.state')).toContainText('נשמר במכשיר');
  const pushes: string[] = []; page.on('request', (r) => { if (r.url().endsWith('/api/sync')) pushes.push(...(r.postDataJSON().changes as { id: string; hlc: string }[]).map((c) => `${c.id}@${c.hlc}`)); });
  await ctx.setOffline(false); await page.evaluate(() => { dispatchEvent(new Event('online')); dispatchEvent(new Event('online')); }); await synced(page); await page.evaluate(() => dispatchEvent(new Event('online'))); await page.waitForTimeout(1500);
  expect(pushes.length).toBe(new Set(pushes).size); expect((await pull(p)).filter((c) => c.id === 'profile').map((c) => (c.data as { name: string }).name)).toEqual(['Offline Name']); await ctx.close();
});

test('two devices edit the same item offline: both versions are kept until someone chooses', async ({ browser }) => {
  const p = await settled(); const a = await context(browser), b = await context(browser); const A = await a.newPage(), B = await b.newPage(); await signIn(A, p); await signIn(B, p); await A.goto('/settings'); await B.goto('/settings'); await expect(A.locator('a[href="/settings/profile"]')).toBeVisible(); await expect(B.locator('a[href="/settings/profile"]')).toBeVisible(); await installed(A); await installed(B); await A.waitForTimeout(1000); await a.setOffline(true); await b.setOffline(true);
  await rename(A, 'From A'); await rename(B, 'From B'); await a.setOffline(false); await A.evaluate(() => dispatchEvent(new Event('online'))); await A.locator('a[href="/settings/account"]').first().click(); await synced(A);
  await b.setOffline(false); await B.evaluate(() => dispatchEvent(new Event('online'))); await B.locator('a[href="/settings/account"]').first().click(); await expect(B.locator('[data-sync=attention]')).toBeVisible({ timeout: 15_000 }); await expect(B.locator('.state')).toContainText('נדרש טיפול');
  await B.getByRole('link', { name: 'לבחור בין שתי גרסאות' }).click(); const versions = B.locator('.version'); await expect(versions).toHaveCount(2); await expect(versions.nth(0)).toContainText('From B'); await expect(versions.nth(1)).toContainText('From A');
  await versions.nth(1).getByRole('button', { name: 'לחזור לזו' }).click(); await expect(B.getByText('אין מה לבחור')).toBeVisible(); await B.goto('/settings/account'); await synced(B); expect((await pull(p)).find((c) => c.id === 'profile')!.data).toMatchObject({ name: 'From A' });
  // Settled for everyone: the first device gets the choice, not a new question.
  await button(A, 'לסנכרן עכשיו').click(); await A.waitForTimeout(1200); await synced(A); await expect(A.getByRole('heading', { level: 1 })).toBeVisible(); expect((await local<any>(A, p.id, 'rec')).find((r) => r.id === 'profile').data.name).toBe('From A'); await a.close(); await b.close();
});

test('an unsynced edit beaten by a newer one is kept as the other version', async ({ browser }) => {
  const p = await settled(); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, p); await page.goto('/settings'); await installed(page); await page.waitForTimeout(800); await ctx.setOffline(true); await rename(page, 'Mine'); await push(p, [change('profile', 'profile', profile({ name: 'Newer' }), { hlc: hlc('ffffffff', Date.now() + 5000) })]);
  await ctx.setOffline(false); await page.evaluate(() => dispatchEvent(new Event('online'))); await page.locator('a[href="/settings/account"]').first().click(); await expect(page.locator('[data-sync=attention]')).toBeVisible({ timeout: 15_000 }); await page.goto('/settings/conflicts'); await expect(page.locator('.version').nth(1)).toContainText('Mine'); await page.locator('.version').nth(0).getByRole('button', { name: 'להשאיר את זו' }).click(); await expect(page.getByText('אין מה לבחור')).toBeVisible(); await page.goto('/settings/account'); await synced(page); expect((await pull(p)).find((c) => c.id === 'profile')!.data).toMatchObject({ name: 'Newer' }); await ctx.close();
});

test('accounts on one device never see each other', async ({ browser }) => {
  const a = await settled('Alma'), b = await person('Ben'); await push(a, [change('program', 'prog-1', program({ name: 'SECRET-OF-A' }))]); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, a); await page.goto('/training'); await expect(page.getByText('SECRET-OF-A').first()).toBeVisible();
  await page.evaluate(async (id) => { const d = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(`meitar-${id}`); r.onsuccess = () => ok(r.result); }); const s = d.transaction(['photos', 'kv'], 'readwrite'); s.objectStore('photos').put({ id: 'photo-a', date: '2026-01-01', blob: new Blob(['x']) }); s.objectStore('kv').put({ k: 'wakeups', v: [{ at: Date.now(), kind: 'workout', he: 'SECRET-WAKEUP', en: 'x', url: '/' }] }); await new Promise((ok) => { s.oncomplete = ok; }); d.close(); }, a.id);
  await page.goto('/settings/account'); await button(page, 'התנתקות').click(); await button(page, 'להתנתק ולהשאיר את הנתונים במכשיר').click(); await page.waitForURL((u) => !u.pathname.startsWith('/settings'));
  expect(await page.evaluate(async () => (await (await caches.open('meitar-meta')).match('/account'))?.text() ?? 'guest')).toBe('guest'); expect(JSON.stringify(await local(page, 'guest', 'rec'))).not.toContain('SECRET');
  await page.goto('/login'); await page.locator('input[name=username]').fill(b.username); await page.locator('input[name=password]').fill(b.password); await page.locator('form button.primary').click(); await page.waitForURL(/welcome|\/$/, { timeout: 20_000 }); await page.waitForTimeout(1500);
  for (const store of ['rec', 'kv', 'photos'] as const) expect(JSON.stringify(await local(page, b.id, store))).not.toMatch(/SECRET|photo-a/); expect(await page.evaluate(async () => (await (await caches.open('meitar-meta')).match('/account'))?.text())).toBe(b.id); expect(JSON.stringify(await pull(b))).not.toContain('SECRET');
  // The first account's own copy is intact, and opens only for its owner.
  expect((await local<any>(page, a.id, 'rec')).some((r) => r.data?.name === 'SECRET-OF-A')).toBe(true); expect(await local(page, a.id, 'photos')).toHaveLength(1); await ctx.close();
});

test('signing out with changes that did not upload warns, and removing them is explicit', async ({ browser }) => {
  const p = await settled(); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, p); await page.goto('/settings'); await installed(page); await page.waitForTimeout(800); await ctx.setOffline(true); await rename(page, 'Not uploaded'); await page.locator('a[href="/settings/account"]').first().click(); await button(page, 'התנתקות').click(); const d = page.getByRole('dialog'); await expect(d.getByRole('alert')).toContainText('עוד לא הועל', { timeout: 20_000 }); await expect(d).toContainText('יימחקו לתמיד');
  expect((await local<any>(page, p.id, 'rec')).find((r) => r.id === 'profile').dirty).toBe(1); await ctx.close();
});

test('an expired session keeps the changes and asks to sign in again', async ({ browser }) => {
  const p = await settled(); const ctx = await context(browser); const page = await ctx.newPage(); await signIn(page, p); await page.goto('/settings'); await page.waitForTimeout(800); const other = await client(); const key = stretch(p.password, p.username); await other.post('/api/auth/login', { data: { username: p.username, key } }); expect((await other.post('/api/auth/password', { data: { key, newKey: key } })).ok()).toBe(true);
  await rename(page, 'After expiry'); await page.locator('a[href="/settings/account"]').first().click(); await expect(page.locator('[data-sync=attention]')).toBeVisible({ timeout: 15_000 }); await expect(page.locator('.state')).toContainText('ההתחברות פגה'); await page.getByRole('link', { name: 'כניסה מחדש' }).click(); await page.locator('input[name=username]').fill(p.username); await page.locator('input[name=password]').fill(p.password); await page.locator('form button.primary').click(); await page.waitForURL((u) => u.pathname === '/', { timeout: 20_000 }); await expect.poll(async () => { const r = await (await other.post('/api/sync', { data: { cursor: 0, changes: [] } })).json(); return r.changes.find((c: any) => c.id === 'profile').data.name; }, { timeout: 15_000 }).toBe('After expiry'); await ctx.close();
});
