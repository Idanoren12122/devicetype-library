import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Change, Gym } from '../../src/shared/model';

const storage = new Map<string, string>();
vi.hoisted(() => { const g = globalThis as Record<string, unknown>; const none = () => {}; g.addEventListener = none; g.document = { addEventListener: none, hidden: false }; g.location = { assign: none }; });
vi.stubGlobal('localStorage', { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v), removeItem: (k: string) => void storage.delete(k) });
const { ACCOUNT_KEY, firstPull, holdSync, startSync, syncNow: run, syncStore, syncWord } = await import('../../src/app/lib/sync');
const { db, get, listConflicts, openDb, put } = await import('../../src/app/lib/db');

/** The server's documented behaviour: last writer wins, sequence numbers, replaced versions reported. */
class Server {
  rows = new Map<string, Change & { seq: number }>(); seq = 0; calls = 0; loseReply = false; offline = false; status = 200; skewMs: number | null = null; reject: string | null = null; tooNew = false;
  handle(body: { cursor: number; changes: Change[] }) {
    this.calls++; const conflicts: Change[] = [], extra: Change[] = [], rejected: { id: string; code: string }[] = []; const mine = new Set<string>();
    for (const c of body.changes) {
      if (this.skewMs !== null && Number(c.hlc.slice(0, 13)) > Date.now() + this.skewMs + 300_000) { rejected.push({ id: c.id, code: 'clock_skew' }); continue; }
      if (this.reject) { rejected.push({ id: c.id, code: this.reject }); continue; }
      const o = this.rows.get(c.id); if (o && o.hlc >= c.hlc) { if (o.hlc > c.hlc) extra.push(o); continue; }
      if (o && c.base !== undefined && o.hlc !== c.base && o.hlc.slice(-8) !== c.hlc.slice(-8)) conflicts.push(o);
      this.rows.set(c.id, { ...c, seq: ++this.seq }); mine.add(c.id);
    }
    const changes = [...[...this.rows.values()].filter((r) => r.seq > body.cursor && !mine.has(r.id)), ...extra]; return { cursor: this.seq, changes: [...new Map(changes.map((c) => [c.id, c])).values()], conflicts, more: false, rejected };
  }
}
let server = new Server(); let n = 0; let id = '';
vi.stubGlobal('fetch', async (url: string, init: { body?: string }) => {
  if (server.offline) throw new TypeError('offline');
  if (url === '/api/health') return Response.json({ now: Date.now() + (server.skewMs ?? 0) });
  if (server.status !== 200) return Response.json({ error: { code: 'unauthorized', message: '' } }, { status: server.status });
  const out = server.handle(JSON.parse(init.body!)); if (server.loseReply) { server.loseReply = false; throw new TypeError('connection lost'); } return Response.json(out);
});
const gym = (name: string): Gym => ({ name, equipment: [] }); const hlc = (ms: number, dev = 'ffffffff') => `${String(Date.now() + ms).padStart(13, '0')}-0000-${dev}`;
/** Waits until nothing is running, including a round queued while another one ran. */
const syncNow = async () => { await run(); while (syncStore.get().status === 'syncing') await new Promise((r) => setTimeout(r, 1)); };
const signIn = async (account: string) => { storage.set(ACCOUNT_KEY, JSON.stringify({ id: account })); await openDb(account); startSync(true); await syncNow(); };
const other = (rid: string, name: string, ms = 0, base?: string | null) => server.handle({ cursor: 0, changes: [{ id: rid, type: 'gym', hlc: hlc(ms), deleted: false, base, data: gym(name) }] });
beforeEach(async () => { server = new Server(); storage.clear(); id = `u${++n}`; await signIn(id); });

describe('queue', () => {
  it('states: saved on device → synced → offline keeps the count', async () => {
    await put('gym', 'g', gym('A')); await syncNow(); await vi.waitFor(() => expect(syncStore.get()).toMatchObject({ status: 'idle', pending: 0 })); expect(syncWord(syncStore.get())).toBe('synced'); expect(server.rows.size).toBe(1);
    server.offline = true; await put('gym', 'h', gym('B')); await syncNow(); expect(syncStore.get()).toMatchObject({ status: 'offline', pending: 1 }); expect(syncWord(syncStore.get())).toBe('device'); expect(syncStore.get().at).toBeGreaterThan(0);
  });
  it('a lost reply and a double reconnect store each record once and raise no conflict', async () => {
    server.loseReply = true; await put('gym', 'g', gym('A')); await syncNow(); expect(syncStore.get().pending).toBe(1);
    await put('gym', 'g', gym('A2')); await Promise.all([syncNow(), syncNow(), syncNow()]);
    expect(server.rows.size).toBe(1); expect(server.rows.get('g')?.data).toMatchObject({ name: 'A2' }); expect(server.seq).toBe(2); expect(await listConflicts()).toEqual([]);
  });
  it('a signed-out session needs attention and loses nothing', async () => { server.status = 401; await put('gym', 'g', gym('A')); await syncNow(); expect(syncStore.get()).toMatchObject({ status: 'signed_out', pending: 1 }); expect(syncWord(syncStore.get())).toBe('attention'); });
  it('quota keeps the records queued; invalid ones are set aside and reported', async () => {
    server.reject = 'quota'; await put('gym', 'g', gym('A')); await syncNow(); expect(syncStore.get()).toMatchObject({ status: 'error', code: 'quota', pending: 1 });
    server.reject = 'invalid'; await syncNow(); expect(syncStore.get()).toMatchObject({ pending: 0, rejected: 1 }); expect(syncWord(syncStore.get())).toBe('attention');
  });
  it('a device clock far ahead is corrected and the push succeeds', async () => { server.skewMs = -3_600_000; await put('gym', 'g', gym('A')); await syncNow(); expect(server.rows.size).toBe(1); expect(syncStore.get().status).toBe('idle'); });
});

describe('two devices edit the same record', () => {
  it('my newer edit wins and their version is kept', async () => {
    await put('gym', 'g', gym('base')); await syncNow(); const base = server.rows.get('g')!.hlc; other('g', 'theirs', 1, base); await new Promise((r) => setTimeout(r, 5));
    await put('gym', 'g', gym('mine')); await syncNow(); expect((await get('gym', 'g'))?.name).toBe('mine');
    expect(await listConflicts()).toMatchObject([{ conflict: { from: 'other', data: { name: 'theirs' } } }]); expect(syncStore.get().conflicts).toBe(1); expect(syncWord(syncStore.get())).toBe('attention');
    await syncNow(); await syncNow(); expect(await listConflicts()).toHaveLength(1);
  });
  it('their newer edit wins and my version is kept', async () => {
    await put('gym', 'g', gym('base')); await syncNow(); await put('gym', 'g', gym('mine')); other('g', 'theirs', 5000, null); await syncNow();
    expect((await get('gym', 'g'))?.name).toBe('theirs'); expect(await listConflicts()).toMatchObject([{ conflict: { from: 'here', data: { name: 'mine' } } }]); expect(syncStore.get().pending).toBe(0);
  });
  it('an edit made on top of mine, after my receipt was lost, is not a conflict', async () => {
    server.loseReply = true; await put('gym', 'g', gym('mine')); await syncNow(); other('g', 'after mine', 5000, server.rows.get('g')!.hlc); await syncNow();
    expect((await get('gym', 'g'))?.name).toBe('after mine'); expect(await listConflicts()).toEqual([]);
  });
});

describe('accounts on one device', () => {
  it('B sees nothing of A, and A’s unsynced work waits for A', async () => {
    server.offline = true; await put('gym', 'g', gym('A')); await syncNow(); server = new Server(); await signIn(`${id}-b`); expect(await get('gym', 'g')).toBeUndefined(); expect(server.rows.size).toBe(0);
    await signIn(id); expect(server.rows.size).toBe(1);
  });
  it('never sends one account’s data while another is signed in or signing in', async () => {
    server.offline = true; await put('gym', 'g', gym('A')); await syncNow(); server.offline = false; const calls = server.calls;
    storage.set(ACCOUNT_KEY, JSON.stringify({ id: 'someone-else' })); await syncNow(); storage.delete(ACCOUNT_KEY); await syncNow();
    storage.set(ACCOUNT_KEY, JSON.stringify({ id })); holdSync(true); await syncNow(); expect(server.calls).toBe(calls);
    holdSync(false); await syncNow(); expect(server.rows.size).toBe(1);
  });
  it('the first pull fills an account before it is opened', async () => { other('g', 'cloud'); const d = await openDb(`${id}-new`); await firstPull(d); expect(db()).toBe(d); expect((await get('gym', 'g'))?.name).toBe('cloud'); });
});
