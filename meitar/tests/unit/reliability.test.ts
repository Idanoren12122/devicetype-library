import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Change, EntityType, Gym, Session } from '../../src/shared/model';

const store = new Map<string, string>();
vi.hoisted(() => { const g = globalThis as Record<string, unknown>; const none = () => {}; g.addEventListener = none; g.document = { addEventListener: none, hidden: false }; g.location = { assign: none }; });
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
const { ACCOUNT_KEY, startSync, syncNow: run, syncStore, syncWord } = await import('../../src/app/lib/sync');
const D = await import('../../src/app/lib/db'); const { all, applyRemote, db, get, getKv, listConflicts, openDb, patch, put, remove, restamp, setKv, write } = D;
const { DEFAULT_PREFS, DEFAULT_PROFILE, signIn: enter } = await import('../../src/app/lib/app');
const { importBackup, previewBackup } = await import('../../src/app/lib/backup');
const { mkSession, mkSet } = await import('./fixtures');

/** Last writer wins, sequence numbers, a body limit and a storage limit counted in records. */
class Server {
  rows = new Map<string, Change & { seq: number }>(); seq = 0; calls = 0; bodies: number[] = []; room = Infinity; refuse = new Set<string>();
  handle(body: { cursor: number; changes: Change[] }) {
    this.calls++; const extra: Change[] = [], rejected: { id: string; code: string }[] = []; const mine = new Set<string>(); const from = body.cursor > this.seq ? 0 : body.cursor;
    let room = this.room - [...this.rows.values()].filter((r) => !r.deleted).length;
    for (const c of body.changes) {
      if (this.refuse.has(c.id)) { rejected.push({ id: c.id, code: 'invalid' }); continue; }
      if (!c.deleted && room-- <= 0) { rejected.push({ id: c.id, code: 'quota' }); continue; }
      const o = this.rows.get(c.id); if (o && o.hlc >= c.hlc) { if (o.hlc > c.hlc) extra.push(o); continue; }
      this.rows.set(c.id, { ...c, seq: ++this.seq }); mine.add(c.id);
    }
    return { cursor: this.seq, changes: [...new Map([...[...this.rows.values()].filter((r) => r.seq > from && !mine.has(r.id)), ...extra].map((c) => [c.id, c])).values()], conflicts: [], more: false, rejected };
  }
}
let server = new Server(); let n = 0; let id = '';
vi.stubGlobal('fetch', async (url: string, init: { body?: string }) => {
  if (url === '/api/health') return Response.json({ now: Date.now() });
  const bytes = new TextEncoder().encode(init.body!).length; server.bodies.push(bytes); if (bytes > 8 * 1024 * 1024) return Response.json({ error: { code: 'too_large', message: '' } }, { status: 413 });
  if (server.calls > 60) throw new Error('the client never stops'); return Response.json(server.handle(JSON.parse(init.body!)));
});
const syncNow = async () => { await run(); while (syncStore.get().status === 'syncing') await new Promise((r) => setTimeout(r, 1)); };
const at = (ms: number, dev = 'ffffffff') => `${String(Date.now() + ms).padStart(13, '0')}-0000-${dev}`;
const gym = (name: string): Gym => ({ name, equipment: [] }); const from = (type: EntityType, rid: string, data: unknown, hlc = at(1000)): Change => ({ id: rid, type, hlc, deleted: false, base: null, data });
const program = (o = {}) => ({ name: 'P', kind: 'custom' as const, active: true, days: [{ id: 'd', name: 'A', items: [] }], revision: 1, origin: 'manual' as const, rationale: [], createdAt: 1, source: null, ...o });
const session = (o: Partial<Session> = {}) => { const { id: _, ...s } = mkSession('x', '2026-12-20', { status: 'active', endedAt: null, ...o }); return s; };
beforeEach(async () => { server = new Server(); store.clear(); id = `rel${++n}`; store.set(ACCOUNT_KEY, JSON.stringify({ id })); await openDb(id); startSync(true); await syncNow(); });

describe('a phone that has not been updated yet', () => {
  it('does not erase a field it does not know when it edits the record', async () => {
    server.handle({ cursor: 0, changes: [from('gym', 'g', { ...gym('A'), city: 'later field' }, at(0))] }); await syncNow(); expect(await get('gym', 'g')).toEqual({ id: 'g', ...gym('A') });
    await patch('gym', 'g', { name: 'B' }); await syncNow(); expect(server.rows.get('g')!.data).toEqual({ name: 'B', equipment: [], city: 'later field' });
  });
  it('a new choice in the settings holds back that field only, and survives an edit of another one', async () => {
    await put('prefs', 'prefs', DEFAULT_PREFS); await syncNow();
    server.handle({ cursor: 0, changes: [from('prefs', 'prefs', { ...DEFAULT_PREFS, lang: 'en', homeHide: ['week', 'part_from_the_future'] }, at(50))] }); await syncNow();
    expect((await get('prefs', 'prefs'))).toMatchObject({ lang: 'en' }); expect((await get('prefs', 'prefs'))!.homeHide).toBeUndefined();
    await patch('prefs', 'prefs', { theme: 'light' }); await syncNow(); expect(server.rows.get('prefs')!.data).toMatchObject({ lang: 'en', theme: 'light', homeHide: ['week', 'part_from_the_future'] });
    await patch('prefs', 'prefs', { homeHide: ['food'] }); await syncNow(); expect(server.rows.get('prefs')!.data).toMatchObject({ homeHide: ['food'] });
  });
  it('after the update a field that was only carried is read, before a default can replace it', async () => {
    const { SCHEMAS } = await import('../../src/shared/model'); const now = SCHEMAS.prefs; const old = now.omit({ hideCalories: true }); const all = { ...DEFAULT_PREFS, hideCalories: true, homeHide: ['still_ahead'] };
    (SCHEMAS as Record<string, unknown>).prefs = old; try { await put('prefs', 'prefs', { ...DEFAULT_PREFS, hideCalories: undefined } as never); await syncNow(); server.handle({ cursor: 0, changes: [from('prefs', 'prefs', all, at(50))] }); await syncNow(); expect((await get('prefs', 'prefs'))!.hideCalories).toBeUndefined(); } finally { (SCHEMAS as Record<string, unknown>).prefs = now; }
    await openDb('other'); await openDb(id); expect((await get('prefs', 'prefs'))!.hideCalories).toBe(true); expect((await get('prefs', 'prefs'))!.homeHide).toBeUndefined();
    await patch('prefs', 'prefs', { theme: 'light' }); await syncNow(); expect(server.rows.get('prefs')!.data).toMatchObject({ hideCalories: true, theme: 'light', homeHide: ['still_ahead'] });
  });
  it('a record it cannot read waits on the device and appears after the update, without a new version number', async () => {
    const later = { ...gym('A'), equipment: ['future_machine'] }; server.handle({ cursor: 0, changes: [from('gym', 'g', later)] }); await syncNow(); expect(await get('gym', 'g')).toBeUndefined();
    const { SCHEMAS } = await import('../../src/shared/model'); const spy = vi.spyOn(SCHEMAS.gym, 'safeParse').mockImplementation((d) => ({ success: true, data: d }) as never);
    try { await syncNow(); expect(await get('gym', 'g')).toMatchObject({ equipment: ['future_machine'] }); } finally { spy.mockRestore(); }
  });
  it('what an older app version left out is fetched once more', async () => {
    server.handle({ cursor: 0, changes: [from('gym', 'g', gym('A'))] }); await setKv('cursor', server.seq); await setKv('skippedAt', 'test'); await syncNow(); expect(await get('gym', 'g')).toMatchObject({ name: 'A' });
  });
});

describe('the upload queue', () => {
  it('200 long messages go up in requests the server accepts, and a hopeless one is reported', async () => {
    const text = 'א'.repeat(60_000); const msg = (raw: unknown) => ({ conversationId: 'c', at: 1, role: 'assistant' as const, text: '', raw, via: 'ai' as const, chips: [] });
    await write([...Array.from({ length: 200 }, (_, i) => ({ type: 'message' as const, id: `m${i}`, data: msg(text) })), { type: 'message', id: 'huge', data: msg('x'.repeat(9_000_000)) }]); await syncNow();
    expect(server.rows.size).toBe(200); expect(Math.max(...server.bodies)).toBeLessThan(8 * 1024 * 1024); expect(syncStore.get()).toMatchObject({ status: 'idle', pending: 0, rejected: 1 }); expect(await get('message', 'huge')).toBeTruthy();
  });
  it('in a full account a deletion gets through although hundreds of new records wait before it', async () => {
    await put('gym', 'zz', gym('old')); await syncNow(); server.room = 1; await write(Array.from({ length: 250 }, (_, i) => ({ type: 'gym' as const, id: `a${String(i).padStart(3, '0')}`, data: gym('x') })));
    await syncNow(); expect(syncStore.get().code).toBe('quota'); await remove('gym', 'zz'); await syncNow(); expect(server.rows.get('zz')!.deleted).toBe(true);
  });
  it('hundreds of edits that wait for an app update do not make it loop', async () => {
    const ids = Array.from({ length: 200 }, (_, i) => `g${i}`); server.handle({ cursor: 0, changes: ids.map((g) => from('gym', g, { ...gym('later'), equipment: ['future'] }, at(100_000))) });
    await write(ids.map((g) => ({ type: 'gym' as const, id: g, data: gym('mine') }))); await syncNow(); expect(server.calls).toBeLessThan(10); expect((await get('gym', 'g1'))!.name).toBe('mine');
  });
  it('a refusal is over once the corrected record is accepted', async () => {
    server.refuse.add('g'); await put('gym', 'g', gym('A')); await syncNow(); expect(syncStore.get().rejected).toBe(1); server.refuse.clear();
    await put('gym', 'g', gym('B')); await syncNow(); await vi.waitFor(() => expect(syncStore.get()).toMatchObject({ rejected: 0, pending: 0 })); expect(syncWord(syncStore.get())).toBe('synced');
  });
  it('gives a server that went back to a backup what it lost, deletions included', async () => {
    await put('gym', 'a', gym('A')); await put('gym', 'b', gym('B')); await syncNow(); const old = new Server(); old.handle({ cursor: 0, changes: [server.rows.get('b')!] });
    await put('gym', 'c', gym('C')); await remove('gym', 'b'); await syncNow(); server = old; await syncNow();
    expect([...server.rows.values()].filter((r) => !r.deleted).map((r) => r.id).sort()).toEqual(['a', 'c']); expect(await listConflicts()).toEqual([]); expect(syncStore.get().pending).toBe(0);
  });
  it('an edit made after the clock was corrected is still later than the version it edits', async () => {
    await applyRemote([from('gym', 'g', gym('theirs'), at(240_000))] as never); await restamp(Date.now()); await put('gym', 'g', gym('mine')); const r = (await db().rec.get('g'))!; expect(r.hlc > r.base!).toBe(true);
    await restamp(Date.now()); const s = (await db().rec.get('g'))!; expect(s.hlc > s.base!).toBe(true);
  });
});

it('two changes at the same moment both stay', async () => {
  await put('profile', 'profile', DEFAULT_PROFILE); await Promise.all([patch('profile', 'profile', { name: 'N' }), patch('profile', 'profile', { heightCm: 170 }), patch('profile', 'profile', { daysPerWeek: 5 })]);
  expect(await get('profile', 'profile')).toMatchObject({ name: 'N', heightCm: 170, daysPerWeek: 5 });
});
it('a save the device has no room for is announced, also inside a larger step, and leaves nothing half done', async () => {
  const heard: boolean[] = []; const off = D.onWriteFailed((full) => heard.push(full)); const full = Object.assign(new Error('no space'), { name: 'QuotaExceededError' });
  const spy = vi.spyOn(db().kv, 'bulkPut').mockImplementation((() => { throw full; }) as never);
  await expect(put('gym', 'g', gym('A'))).rejects.toThrow(); expect(heard).toEqual([true]); heard.length = 0;
  await expect(patch('gym', 'none', { name: 'x' })).resolves.toBeUndefined(); const d = db(); await expect(d.transaction('rw', d.rec, d.kv, () => put('gym', 'h', gym('B')))).rejects.toThrow(); await new Promise((ok) => { setTimeout(ok, 20); }); expect(heard).toEqual([true]);
  spy.mockRestore(); off(); expect(await all('gym')).toEqual([]);
});

describe('from no account into an account', () => {
  const guest = async () => { await openDb('guest'); await Promise.all([db().rec.clear(), db().kv.clear(), db().photos.clear()]); await put('program', `p-${id}`, program()); };
  const draft = (x: string) => ({ id: x, at: 1, date: '2026-12-20', slot: 'lunch', label: false, hint: '', images: [new Blob([x])] });
  it('meal photos waiting for a connection and a program saved from a link come along; the connection of the guest does not', async () => {
    const acc = `${id}-new`; await guest(); await setKv('photoDrafts', [draft('one')]); await setKv('sharedProgram', 'p1'); await setKv('cursor', 7); await setKv('pendingRecovery', { code: 'SECRET' });
    await enter({ id: acc, username: 'u', name: 'U', role: 'user' }, true); expect(db().account).toBe(acc);
    expect(await getKv<{ id: string }[]>('photoDrafts')).toMatchObject([{ id: 'one' }]); expect(await getKv('sharedProgram')).toBe('p1'); expect(await getKv('cursor')).toBeUndefined(); expect(await getKv('pendingRecovery')).toBeUndefined();
    await openDb('guest'); expect(await db().rec.count()).toBe(0); expect(await db().kv.count()).toBe(0);
  });
  it('an account with an open workout keeps it as the only one; the one from here is kept as finished', async () => {
    const acc = `${id}-old`; await openDb(acc); await put('session', 'mine', session({ startedAt: 5000 })); await setKv('rest', { endsAt: 1 }); await setKv('photoDrafts', [draft('two')]);
    await guest(); await put('session', 'guest-s', session({ startedAt: 9000 })); const { id: _, ...s } = mkSet({ sessionId: 'guest-s', exerciseId: 'x', at: 9500 }); await put('set', 'gs', s); await setKv('rest', { endsAt: 2 }); await setKv('focus', { session: 'guest-s' }); await setKv('photoDrafts', [draft('one')]);
    await enter({ id: acc, username: 'u', name: 'U', role: 'user' }, false, true);
    expect((await D.byB('session', 'active')).map((x) => x.id)).toEqual(['mine']); expect(await get('session', 'guest-s')).toMatchObject({ status: 'done', endedAt: 9500 }); expect(await getKv('rest')).toEqual({ endsAt: 1 }); expect(await getKv('focus')).toBeUndefined();
    expect((await getKv<{ id: string }[]>('photoDrafts'))!.map((x) => x.id)).toEqual(['two', 'one']); expect(await get('set', 'gs')).toBeTruthy();
  });
  it('a workout and its running rest continue in an account that once had a rest of its own', async () => {
    const acc = `${id}-rest`; await openDb(acc); await setKv('rest', null); await guest(); await put('session', 's', session()); await setKv('rest', { endsAt: 2 });
    await enter({ id: acc, username: 'u', name: 'U', role: 'user' }, false, true); expect(await getKv('rest')).toEqual({ endsAt: 2 }); expect(await D.byB('session', 'active')).toHaveLength(1);
  });
});

it('the file "what the server holds about you" can be read back in', async () => {
  const f = new Blob([JSON.stringify({ format: 'meitar-export', v: 1, exportedAt: Date.now(), account: {}, sessions: [], records: [{ id: 'g', type: 'gym', hlc: at(0), deleted: false, data: gym('A') }, { id: 'x', type: 'gym', hlc: at(0), deleted: true, data: null }] })]);
  expect(await previewBackup(f)).toMatchObject({ counts: { gym: 1 }, invalid: 0 }); expect(await importBackup(f, { profile: false })).toMatchObject({ added: 1, invalid: 0 }); expect(await get('gym', 'g')).toMatchObject({ name: 'A' });
});
