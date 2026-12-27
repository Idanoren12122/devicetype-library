import Dexie, { type Table } from 'dexie';
import { type Entity, type EntityType, SCHEMAS, type WithId } from '../../shared/model';
import { newDeviceId, nextHlc } from '../../shared/hlc';

export interface Rec { id: string; type: EntityType; data: unknown; hlc: string; deleted: 0 | 1; dirty: 0 | 1; a: string; b: string }
export interface Photo { id: string; date: string; pose: 'front' | 'side' | 'back'; blob: Blob }
interface KV { k: string; v: unknown }

/** Secondary keys. Deliberately non-unique (older WebKit loses rows when a unique index rejects a put). */
function keys(type: EntityType, d: Record<string, unknown>): { a: string; b: string } {
  const s = (v: unknown) => (typeof v === 'string' ? v : '');
  switch (type) {
    case 'set': return { a: s(d.exerciseId), b: s(d.sessionId) };
    case 'session': return { a: s(d.date), b: s(d.status) };
    case 'programRevision': return { a: s(d.programId), b: '' };
    case 'exerciseNote': case 'machine': return { a: s(d.exerciseId), b: '' };
    case 'nutritionTarget': return { a: s(d.from), b: '' };
    case 'recommendation': return { a: s(d.key), b: s(d.status) };
    case 'message': return { a: s(d.conversationId), b: '' };
    case 'food': return { a: s(d.barcode), b: '' };
    default: return { a: s(d.date), b: '' };
  }
}

export class LocalDb extends Dexie {
  rec!: Table<Rec, string>; kv!: Table<KV, string>; photos!: Table<Photo, string>;
  constructor(readonly account: string) {
    super(`meitar-${account}`);
    this.version(1).stores({ rec: 'id, type, [type+a], [type+b], dirty', kv: 'k', photos: 'id, date' });
  }
}

let current: LocalDb | null = null;
export const db = () => { if (!current) throw new Error('database not open'); return current; };
export async function openDb(account: string) { if (current?.account === account) return current; current?.close(); current = new LocalDb(account); await current.open(); return current; }
export async function getKv<T>(k: string): Promise<T | undefined> { return (await db().kv.get(k))?.v as T | undefined; }
export const setKv = (k: string, v: unknown) => db().kv.put({ k, v });

type Listener = () => void; const listeners = new Set<Listener>();
export const onWrite = (f: Listener) => { listeners.add(f); return () => { listeners.delete(f); }; };

export type Write = { [T in EntityType]: { type: T; id: string; data: Entity<T> | null } }[EntityType];
/** Atomic local write. Validates, stamps an HLC and marks dirty for sync. `data: null` deletes. */
export async function write(items: Write[]): Promise<void> {
  if (!items.length) return;
  const d = db();
  const parsed = items.map((i) => ({ ...i, data: i.data === null ? null : SCHEMAS[i.type].parse(i.data) }));
  await d.transaction('rw', d.rec, d.kv, async () => {
    const device = ((await d.kv.get('device'))?.v as string) ?? newDeviceId(); let hlc = ((await d.kv.get('hlc'))?.v as string) ?? null; const rows: Rec[] = [];
    const offset = ((await d.kv.get('clockOffset'))?.v as number) ?? 0;
    for (const i of parsed) {
      hlc = nextHlc(hlc, device, Date.now() + offset);
      if (i.data === null) { const old = await d.rec.get(i.id); if (!old) continue; rows.push({ ...old, data: null, deleted: 1, dirty: 1, hlc, a: '', b: '' }); }
      else rows.push({ id: i.id, type: i.type, data: i.data, deleted: 0, dirty: 1, hlc, ...keys(i.type, i.data as Record<string, unknown>) });
    }
    await d.rec.bulkPut(rows); await d.kv.bulkPut([{ k: 'device', v: device }, { k: 'hlc', v: hlc }]);
  });
  listeners.forEach((f) => f());
}
export const put = <T extends EntityType>(type: T, id: string, data: Entity<T>) => write([{ type, id, data } as Write]);
export const remove = (type: EntityType, id: string) => write([{ type, id, data: null } as Write]);
export async function patch<T extends EntityType>(type: T, id: string, change: Partial<Entity<T>>) { const old = await get(type, id); if (old) await put(type, id, { ...(strip(old) as object), ...change } as Entity<T>); }
const strip = <T,>(x: WithId<T>): T => { const { id: _, ...r } = x; return r as T; };
export const withoutId = strip;

const live = <T extends EntityType>(rows: Rec[]): WithId<Entity<T>>[] => rows.filter((r) => !r.deleted).map((r) => ({ ...(r.data as object), id: r.id }) as WithId<Entity<T>>);
export async function get<T extends EntityType>(type: T, id: string): Promise<WithId<Entity<T>> | undefined> { const r = await db().rec.get(id); return r && r.type === type && !r.deleted ? live<T>([r])[0] : undefined; }
export const all = async <T extends EntityType>(type: T) => live<T>(await db().rec.where('type').equals(type).toArray());
export const byA = async <T extends EntityType>(type: T, a: string) => live<T>(await db().rec.where('[type+a]').equals([type, a]).toArray());
export const byB = async <T extends EntityType>(type: T, b: string) => live<T>(await db().rec.where('[type+b]').equals([type, b]).toArray());
/** Inclusive range over key `a` (dates). */
export const range = async <T extends EntityType>(type: T, from: string, to = '\uffff') => live<T>(await db().rec.where('[type+a]').between([type, from], [type, to], true, true).toArray());
export const setsOfSessions = async (ids: string[]) => live<'set'>(await db().rec.where('[type+b]').anyOf(ids.map((i) => ['set', i])).toArray());

/** Applies server changes; newer HLC wins, so an unsynced local edit is never lost to an older remote one. */
export async function applyRemote(changes: { id: string; type: EntityType; hlc: string; deleted: boolean; data: unknown }[]) {
  const d = db();
  await d.transaction('rw', d.rec, d.kv, async () => {
    const old = await d.rec.bulkGet(changes.map((c) => c.id)); const rows: Rec[] = []; let skipped = false; let max = ((await d.kv.get('hlc'))?.v as string) ?? '';
    changes.forEach((c, i) => {
      if (c.hlc > max) max = c.hlc;
      const o = old[i]; if (o && o.hlc >= c.hlc) return;
      if (c.deleted) { rows.push({ id: c.id, type: c.type, data: null, deleted: 1, dirty: 0, hlc: c.hlc, a: '', b: '' }); return; }
      const p = SCHEMAS[c.type]?.safeParse(c.data); if (!p?.success) { skipped = true; return; } // written by a newer app version: re-pulled after an update
      rows.push({ id: c.id, type: c.type, data: p.data, deleted: 0, dirty: 0, hlc: c.hlc, ...keys(c.type, p.data as Record<string, unknown>) });
    });
    await d.rec.bulkPut(rows); if (max) await d.kv.put({ k: 'hlc', v: max }); if (skipped) await d.kv.put({ k: 'skippedAt', v: __APP_VERSION__ });
  });
}

/** The device clock runs ahead of the server: unsynced edits are re-stamped with corrected time, in their original order. */
export async function restamp(serverNow: number) {
  const d = db(); const offset = serverNow - Date.now();
  await d.transaction('rw', d.rec, d.kv, async () => {
    const device = ((await d.kv.get('device'))?.v as string) ?? newDeviceId(); const dirty = (await d.rec.where('dirty').equals(1).toArray()).sort((x, y) => (x.hlc < y.hlc ? -1 : 1)); let hlc: string | null = null;
    for (const r of dirty) { hlc = nextHlc(hlc, device, serverNow); r.hlc = hlc; }
    await d.rec.bulkPut(dirty); await d.kv.bulkPut([{ k: 'clockOffset', v: Math.abs(offset) > 5000 ? offset : 0 }, { k: 'hlc', v: hlc ?? nextHlc(null, device, serverNow) }]);
  });
}
