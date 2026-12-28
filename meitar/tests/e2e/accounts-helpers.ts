import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto';
import { type APIRequestContext, type Browser, type BrowserContext, type Page, expect, request } from '@playwright/test';
import type { Change, EntityType, Profile, Program } from '../../src/shared/model';

export const BASE = process.env.PW_BASE ?? `http://localhost:${process.env.E2E_PORT ?? 8799}`;
const SETUP = 'e2e-setup-code-0123456789';
export const OWNER = { username: 'e2e_owner', name: 'Owner', password: 'owner-pass-for-tests' };
export interface Person { id: string; username: string; name: string; password: string; api: APIRequestContext }

/** Every person comes from an address of their own, so rate limits of different tests never meet. */
export const ip = () => `10.${[...randomBytes(3)].join('.')}`;
export const stretch = (secret: string, username: string) => pbkdf2Sync(secret, `meitar|${username}`, 600_000, 32, 'sha256').toString('hex');
export const client = (address = ip()) => request.newContext({ baseURL: BASE, extraHTTPHeaders: { Origin: BASE, 'X-Meitar': '1', 'CF-Connecting-IP': address } });
export const context = (browser: Browser, o: Parameters<Browser['newContext']>[0] = {}) => browser.newContext({ baseURL: BASE, locale: 'he-IL', timezoneId: 'Asia/Jerusalem', viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'CF-Connecting-IP': ip() }, ...o });

let theOwner: Promise<Person> | undefined;
/** One sign-in per test worker: the owner's account has a login limit too. */
export const owner = () => (theOwner ??= signInOwner());
async function signInOwner(): Promise<Person> {
  const api = await client(); const key = stretch(OWNER.password, OWNER.username);
  let r = await api.post('/api/auth/login', { data: { username: OWNER.username, key } });
  if (!r.ok()) r = await api.post('/api/auth/register', { data: { username: OWNER.username, name: OWNER.name, key, recoveryKey: stretch('unused', OWNER.username), setupCode: SETUP } });
  if (!r.ok()) r = await api.post('/api/auth/login', { data: { username: OWNER.username, key } }); // another worker was faster
  expect(r.ok(), await r.text()).toBe(true); return { ...OWNER, id: (await r.json()).user.id, api };
}
export const inviteCode = async (from: Person, data = {}) => (await (await from.api.post('/api/invites', { data })).json()).code as string;
export async function person(name = 'Dana'): Promise<Person> {
  const o = await owner(); const inviteCode_ = await inviteCode(o); const username = `u_${randomBytes(5).toString('hex')}`; const password = `pass-${randomBytes(6).toString('hex')}`; const api = await client();
  const r = await api.post('/api/auth/register', { data: { username, name, key: stretch(password, username), recoveryKey: stretch('unused', username), inviteCode: inviteCode_ } }); expect(r.status(), await r.text()).toBe(201);
  return { id: (await r.json()).user.id, username, name, password, api };
}

let tick = 0;
export const hlc = (device = 'e2e00000', at = Date.now()) => `${String(at).padStart(13, '0')}-${String(++tick % 10000).padStart(4, '0')}-${device}`;
export const change = (type: EntityType, id: string, data: unknown, extra: Partial<Change> = {}): Change => ({ id, type, hlc: hlc(), deleted: data === null, data, ...extra });
export async function push(p: Person, changes: Change[]) { const r = await p.api.post('/api/sync', { data: { cursor: 0, changes } }); expect(r.ok(), await r.text()).toBe(true); const b = await r.json(); expect(b.rejected).toEqual([]); return b; }
export async function pull(p: Person): Promise<Change[]> { const out: Change[] = []; let cursor = 0; for (;;) { const b = await (await p.api.post('/api/sync', { data: { cursor, changes: [] } })).json(); out.push(...b.changes); cursor = b.cursor; if (!b.more) return out; } }

export const profile = (o: Partial<Profile> = {}): Profile => ({
  name: 'Dana', birthDate: '1995-05-05', sex: 'female', heightCm: 168, experience: 'intermediate', goals: ['hypertrophy'], muscleGoals: {}, exerciseGoals: {}, daysPerWeek: 3, sessionMinutes: 60, preferredDays: [0, 2, 4],
  equipment: ['machine', 'cable', 'barbell', 'dumbbell', 'smith', 'plate_loaded', 'bench', 'pullup_bar', 'bodyweight'], gymId: null, priorityMuscles: [], limitations: [], favorites: [], dislikes: [], activity: 'light', bodyGoal: 'maintain', diet: [], principles: {}, onboardedAt: 1_700_000_000_000, care: [],
  movement: { steps: null, trainingPerWeek: null, trainingMinutes: null, otherMinutesPerWeek: null }, ...o });
export const item = (exerciseId: string, o = {}) => ({ id: randomUUID(), exerciseId, machineId: null, sets: 3, repMin: 6, repMax: 12, rir: 1, restSec: null, warmup: null, note: '', ...o });
export const program = (o: Partial<Program> = {}): Program => ({ name: 'הבסיס שלי', kind: 'full_body', active: true, revision: 1, origin: 'manual', rationale: [], createdAt: 1_700_000_000_000, source: null, days: [{ id: 'day-a', name: 'כל הגוף א|Full A', items: [item('barbell-bench-press'), item('lat-pulldown'), item('leg-press')] }, { id: 'day-b', name: 'כל הגוף ב|Full B', items: [item('leg-extension'), item('triceps-pushdown')] }], ...o });
/** An account that has finished onboarding, with one active program. */
export async function settled(name = 'Dana'): Promise<Person> { const p = await person(name); await push(p, [change('profile', 'profile', profile({ name })), change('program', 'prog-1', program())]); return p; }

export async function signIn(page: Page, p: Pick<Person, 'username' | 'password' | 'name'>) {
  await page.goto('/login'); await page.locator('input[name=username]').fill(p.username); await page.locator('input[name=password]').fill(p.password); await page.locator('form button.primary').click();
  await page.waitForURL((u) => u.pathname === '/', { timeout: 20_000 }); await expect(page.locator('.tabs')).toBeVisible({ timeout: 15_000 });
}
export async function asGuest(ctx: BrowserContext, onboarded = true) {
  const page = await ctx.newPage(); await page.goto('/welcome'); await expect(page.getByRole('button', { name: 'לבנות תוכנית' }).first()).toBeVisible();
  if (onboarded) { await seed(page, 'guest', [['profile', 'profile', profile({ name: 'אורח' })], ['program', 'prog-g', program({ name: 'תוכנית אורח' })]]); await page.goto('/'); await expect(page.locator('.tabs')).toBeVisible(); }
  return page;
}
/** Writes rows straight into a local database, the way a used device would look. */
export const seed = (page: Page, account: string, rows: [EntityType, string, unknown, string?, string?][]) => page.evaluate(async ({ account: a, rows: list }) => {
  const d = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(`meitar-${a}`); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); const s = d.transaction('rec', 'readwrite'); 
  list.forEach(([type, id, data, x = '', y = ''], i) => s.objectStore('rec').put({ id, type, data, hlc: `1700000000000-${String(i).padStart(4, '0')}-aaaaaaaa`, deleted: 0, dirty: 1, a: x, b: y })); await new Promise((ok) => { s.oncomplete = ok; }); d.close();
}, { account, rows });
export const local = <T = Record<string, unknown>>(page: Page, account: string, store: 'rec' | 'kv' | 'photos') => page.evaluate(async ({ account: a, store: st }) => {
  const d = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(`meitar-${a}`); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); if (!d.objectStoreNames.contains(st)) { d.close(); return []; }
  const out = await new Promise((ok) => { const r = d.transaction(st).objectStore(st).getAll(); r.onsuccess = () => ok(r.result); }); d.close(); return out;
}, { account, store }) as Promise<T[]>;
export const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
