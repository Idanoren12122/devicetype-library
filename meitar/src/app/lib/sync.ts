import type { Change, EntityType } from '../../shared/model';
import { ApiError, api } from './api';
import { applyRemote, db, getKv, onWrite, restamp, setKv } from './db';

export type SyncState = { status: 'local' | 'idle' | 'syncing' | 'offline' | 'error' | 'signed_out'; pending: number; at: number | null; rejected: number };
let state: SyncState = { status: 'local', pending: 0, at: null, rejected: 0 };
const subs = new Set<() => void>();
export const syncStore = { get: () => state, subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; } };
const set = (p: Partial<SyncState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

interface SyncResponse { cursor: number; changes: Change[]; more: boolean; rejected: { id: string; code: string }[] }
let enabled = false, running: Promise<void> | null = null, again = false, timer: ReturnType<typeof setTimeout> | undefined, backoff = 0;

const PUSH = 200;
async function round() {
  const d = db(); let more = true, restamped = false;
  const skipped = await getKv<string | null>('skippedAt'); if (skipped && skipped !== __APP_VERSION__) { await setKv('skippedAt', null); await setKv('cursor', 0); }
  while (more) {
    const dirty = await d.rec.where('dirty').equals(1).limit(PUSH).toArray();
    const cursor = (await getKv<number>('cursor')) ?? 0;
    const res = await api<SyncResponse>('/sync', { body: { cursor, changes: dirty.map((r) => ({ id: r.id, type: r.type, hlc: r.hlc, deleted: !!r.deleted, data: r.data })) } });
    if (db() !== d) return; // account switched mid-flight
    await applyRemote(res.changes as (Change & { type: EntityType })[]);
    const skew = res.rejected.some((r) => r.code === 'clock_skew'); const keep = new Set(res.rejected.filter((r) => r.code === 'clock_skew' || r.code === 'quota').map((r) => r.id)); const bad = new Set(res.rejected.filter((r) => !keep.has(r.id)).map((r) => r.id));
    await d.transaction('rw', d.rec, async () => {
      for (const r of dirty) { if (keep.has(r.id)) continue; const now = await d.rec.get(r.id); if (now && now.hlc === r.hlc) await d.rec.update(r.id, { dirty: 0 }); } // edited again meanwhile → stays dirty
    });
    if (bad.size) { await setKv('rejected', [...((await getKv<unknown[]>('rejected')) ?? []), ...res.rejected.filter((r) => bad.has(r.id))].slice(-50)); set({ rejected: state.rejected + bad.size }); }
    await setKv('cursor', res.cursor);
    if (skew) { if (restamped) throw new Error('clock_skew'); restamped = true; await restamp((await api<{ now: number }>('/health')).now); more = true; continue; }
    if (keep.size) throw new Error('quota');
    more = res.more || dirty.length === PUSH;
  }
}
export function syncNow(): Promise<void> {
  if (!enabled) return Promise.resolve();
  if (running) { again = true; return running; }
  set({ status: 'syncing' });
  running = round().then(async () => { backoff = 0; set({ status: 'idle', at: Date.now(), pending: await db().rec.where('dirty').equals(1).count() }); })
    .catch((e) => {
      if (e instanceof ApiError && e.status === 401) { set({ status: 'signed_out' }); return; }
      const offline = e instanceof ApiError && e.code === 'offline'; set({ status: offline ? 'offline' : 'error' });
      backoff = Math.min(300, (backoff || 5) * 2); clearTimeout(timer); timer = setTimeout(() => void syncNow(), backoff * 1000);
    })
    .finally(() => { running = null; if (again) { again = false; void syncNow(); } });
  return running;
}
const soon = () => { void db().rec.where('dirty').equals(1).count().then((pending) => set({ pending })); if (!enabled) return; clearTimeout(timer); timer = setTimeout(() => void syncNow(), 1500); };
let wired = false;
export function startSync(on: boolean) {
  enabled = on; set({ status: on ? 'idle' : 'local', pending: 0, at: null }); clearTimeout(timer);
  if (!wired) {
    wired = true; onWrite(soon);
    addEventListener('online', () => void syncNow()); addEventListener('focus', () => void syncNow());
    document.addEventListener('visibilitychange', () => void syncNow());
  }
  if (on) void syncNow();
}
