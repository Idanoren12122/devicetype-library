import type { Change } from '../../shared/model';
import { restart } from './host';
import { ApiError, api } from './api';
import { applySync, db, isFull, listConflicts, type LocalDb, onWrite, readWaiting, type Rec, restamp } from './db';

/** `pending`, `conflicts` and `rejected` are read back from the device, so they survive a restart. */
export type SyncState = { status: 'local' | 'idle' | 'syncing' | 'offline' | 'error' | 'signed_out'; pending: number; at: number | null; rejected: number; conflicts: number; code: string | null };
const EMPTY: SyncState = { status: 'local', pending: 0, at: null, rejected: 0, conflicts: 0, code: null };
let state = EMPTY;
const subs = new Set<() => void>();
export const syncStore = { get: () => state, subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; } };
const set = (p: Partial<SyncState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
/** The one sentence shown to people: saved here, synced, or something needs them. */
export const syncWord = (s: SyncState): 'device' | 'synced' | 'attention' => (s.conflicts || s.rejected || s.status === 'signed_out' || s.code === 'quota' || s.code === 'account_disabled' || s.code === 'clock_skew' || s.code === 'device_full' ? 'attention' : s.status === 'idle' && s.at && !s.pending ? 'synced' : 'device');

interface SyncResponse { cursor: number; changes: Change[]; conflicts?: Change[]; more: boolean; rejected: { id: string; code: string }[] }
let enabled = false, running: Promise<void> | null = null, again = false, timer: ReturnType<typeof setTimeout> | undefined, backoff = 0;

const PUSH = 200;
/** One request may hold 8 MB. Counted in characters, of which none takes more than three bytes. */
const MAX_CHARS = 2_000_000, MAX_ONE = 256 * 1024;
/** The next records to send. Deletions go first: in a full account they are what makes room. `tried` keeps one that stays queued from being sent for ever. */
async function nextBatch(d: LocalDb, tried: Set<string>) {
  const pick = (gone: 0 | 1, n: number) => (n > 0 ? d.rec.where('dirty').equals(1).filter((r) => r.deleted === gone && !tried.has(r.id + r.hlc)).limit(n).toArray() : Promise.resolve([] as Rec[]));
  const gone = await pick(1, PUSH); const rows = [...gone, ...(await pick(0, PUSH - gone.length))]; const send: Rec[] = [], big: Rec[] = []; let size = 0;
  for (const r of rows) { const n = JSON.stringify(outgoing(r))?.length ?? 0; if (n > MAX_ONE) big.push(r); else if (size + n > MAX_CHARS) break; else { size += n; send.push(r); } }
  for (const r of [...send, ...big]) tried.add(r.id + r.hlc);
  return { send, big, more: rows.length === PUSH || send.length + big.length < rows.length };
}
const outgoing = (r: Rec) => (r.newer && !r.deleted ? { ...(r.data as object), ...r.newer } : r.data);
export const ACCOUNT_KEY = 'meitar.account', HOLD_KEY = 'meitar.auth';
const signedInId = () => { try { return (JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? 'null') as { id?: string } | null)?.id ?? null; } catch { return null; } };
/** While someone signs in, the session cookie may already belong to another account: no tab may sync until that settles. */
export const holdSync = (on: boolean) => { if (on) localStorage.setItem(HOLD_KEY, String(Date.now())); else localStorage.removeItem(HOLD_KEY); };
const held = () => Date.now() - Number(localStorage.getItem(HOLD_KEY) ?? 0) < 60_000;
/** The local database, the signed-in account and the cookie must be one and the same person. */
const mayTalk = (d: LocalDb) => d.isOpen() && db() === d && signedInId() === d.account && !held();

async function round(d: LocalDb, allowed: (d: LocalDb) => boolean) {
  const kv = async <T,>(k: string) => (await d.kv.get(k))?.v as T | undefined; let more = true, restamped = false; const tried = new Set<string>(); await readWaiting(d);
  // Versions before `readWaiting` only noted that something had been left out: one full pull brings it.
  if (await kv<string | null>('skippedAt')) await d.kv.bulkPut([{ k: 'skippedAt', v: null }, { k: 'cursor', v: 0 }]);
  while (more) {
    const batch = await nextBatch(d, tried); const cursor = (await kv<number>('cursor')) ?? 0;
    if (!allowed(d)) return;
    const res = await api<SyncResponse>('/sync', { account: d.account, body: { cursor, changes: batch.send.map((r) => ({ id: r.id, type: r.type, hlc: r.hlc, deleted: !!r.deleted, base: r.base, data: outgoing(r) })) } });
    if (!d.isOpen()) return; // signed out and wiped mid-flight
    const later = res.rejected.filter((r) => r.code === 'clock_skew' || r.code === 'quota'); const retry = new Set(later.map((r) => r.id));
    const back = await applySync(d, [...batch.send, ...batch.big], res, retry, [...res.rejected.filter((r) => !retry.has(r.id)), ...batch.big.map((r) => ({ id: r.id, code: 'too_large' }))], cursor); if (back) tried.clear();
    if (later.some((r) => r.code === 'clock_skew')) { if (restamped) throw new ApiError(0, 'clock_skew', 'The device clock is wrong.'); restamped = true; await restamp((await api<{ now: number }>('/health')).now, d); more = true; continue; }
    if (retry.size) throw new ApiError(0, 'quota', 'The account is full.');
    more = res.more || batch.more || back;
  }
  // A clock that was wrong may have been put right since: the correction must not outlive the mistake.
  if (!restamped && (await kv<number>('clockOffset'))) { const offset = (await api<{ now: number }>('/health')).now - Date.now(); if (d.isOpen()) await d.kv.put({ k: 'clockOffset', v: Math.abs(offset) > 5000 ? offset : 0 }); }
  if (d.isOpen()) await d.kv.put({ k: 'syncedAt', v: Date.now() });
}
export async function refreshState() {
  const d = db(); const [pending, conflicts, rejected, at] = await Promise.all([d.rec.where('dirty').equals(1).count(), listConflicts(d), d.kv.get('rejected'), d.kv.get('syncedAt')]);
  if (db() === d) set({ pending, conflicts: conflicts.length, rejected: ((rejected?.v ?? []) as unknown[]).length, at: (at?.v as number | undefined) ?? null });
}
export function syncNow(): Promise<void> {
  if (!enabled) return Promise.resolve();
  if (running) { again = true; return running; }
  const d = db(); if (!mayTalk(d)) return Promise.resolve();
  if (state.status !== 'signed_out') set({ status: 'syncing' });
  running = round(d, mayTalk).then(async () => { backoff = 0; await refreshState(); set({ status: 'idle', code: null }); })
    .catch(async (e) => {
      const code = e instanceof ApiError ? e.code : isFull(e) ? 'device_full' : 'unknown'; await refreshState().catch(() => {});
      if (e instanceof ApiError && e.status === 401) { set({ status: 'signed_out', code }); return; }
      set({ status: code === 'offline' ? 'offline' : 'error', code });
      backoff = Math.min(300, (backoff || 5) * 2); clearTimeout(timer); timer = setTimeout(() => void syncNow(), backoff * 1000);
    })
    .finally(() => { running = null; if (again) { again = false; void syncNow(); } });
  return running;
}
/** First pull right after signing in, so the app opens with the account's data instead of an empty profile. */
export const firstPull = (d: LocalDb) => round(d, () => true);

const soon = () => { void refreshState().catch(() => {}); if (!enabled) return; clearTimeout(timer); timer = setTimeout(() => void syncNow(), 1500); };
let wired = false;
export function startSync(on: boolean) {
  enabled = on; set({ ...EMPTY, status: on ? 'idle' : 'local' }); clearTimeout(timer);
  if (!wired) {
    wired = true; onWrite(soon);
    addEventListener('online', () => void syncNow()); addEventListener('focus', () => void syncNow());
    document.addEventListener('visibilitychange', () => void syncNow());
    // Another tab signed in or out: this one must not keep showing, or writing to, the previous account.
    addEventListener('storage', (ev) => { const e = ev as StorageEvent; if ((e.key === ACCOUNT_KEY || e.key === null) && signedInId() !== (db().account === 'guest' ? null : db().account)) restart(); });
  }
  void refreshState().catch(() => {}); if (on) void syncNow();
}
