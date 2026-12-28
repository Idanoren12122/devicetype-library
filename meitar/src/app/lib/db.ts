import Dexie, { type Table } from 'dexie';
import { type Change, type Entity, type EntityType, SCHEMAS, SINGLETONS, type WithId } from '../../shared/model';
import { newDeviceId, nextHlc } from '../../shared/hlc';

/** `base` is the server version (HLC) this row was last in step with: null = never on the server, absent = unknown (rows from before conflicts existed).
 * `newer`: fields a later app version wrote and this one cannot read. They are never shown, and go back out with the next edit instead of being erased. */
export interface Rec { id: string; type: EntityType; data: unknown; hlc: string; deleted: 0 | 1; dirty: 0 | 1; a: string; b: string; base?: string | null; newer?: Record<string, unknown> }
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
/** Whose records are open right now. */
export const openAccount = () => current?.account ?? null;
/** What someone logged on this device without an account, without opening it. Settings alone do not count. */
export async function guestWork(): Promise<number> {
  if (!(await LocalDb.exists('meitar-guest'))) return 0; const d = current?.account === 'guest' ? current : new LocalDb('guest'); if (d !== current) await d.open();
  try { return (await d.rec.filter((r) => !r.deleted && r.type !== 'profile' && r.type !== 'prefs').count()) + (await d.photos.count()); } finally { if (d !== current) d.close(); }
}
export async function openDb(account: string) { if (current?.account === account) return current; current?.close(); current = new LocalDb(account); await current.open(); await readHeld(current); return current; }
export async function getKv<T>(k: string): Promise<T | undefined> { return (await db().kv.get(k))?.v as T | undefined; }
export const setKv = (k: string, v: unknown) => db().kv.put({ k, v });

type Listener = () => void; const listeners = new Set<Listener>();
export const onWrite = (f: Listener) => { listeners.add(f); return () => { listeners.delete(f); }; };

type FailListener = (full: boolean) => void; const failListeners = new Set<FailListener>();
/** A save the device refused. Most callers do not wait for the result, so the person is told in one place. */
export const onWriteFailed = (f: FailListener) => { failListeners.add(f); return () => { failListeners.delete(f); }; };
export const isFull = (e: unknown): boolean => !!e && typeof e === 'object' && (/quota/i.test(`${(e as Error).name} ${(e as Error).message}`) || isFull((e as { inner?: unknown }).inner));
const failed = (e: unknown) => { if ((e as Error | null)?.name !== 'DatabaseClosedError') failListeners.forEach((f) => f(isFull(e))); };

export type Write = { [T in EntityType]: { type: T; id: string; data: Entity<T> | null } }[EntityType];
/** Atomic local write. Validates, stamps an HLC and marks dirty for sync. `data: null` deletes. */
export async function write(items: Write[]): Promise<void> {
  if (!items.length) return;
  const d = db();
  const parsed = items.map((i) => ({ ...i, data: i.data === null ? null : SCHEMAS[i.type].parse(i.data) }));
  // Inside a caller's transaction nothing is saved until the outermost one commits (an inner one "completes" sooner), and a listener's own reads would close it early.
  let outer = Dexie.currentTransaction as (typeof Dexie.currentTransaction & { parent?: typeof Dexie.currentTransaction }) | null; while (outer?.parent) outer = outer.parent;
  if (outer) { outer.on('complete', tell); const o = outer; o.on('abort' as 'error', (e: unknown) => { if (!told.has(o)) { told.add(o); failed((e as { target?: { error?: unknown } } | null)?.target?.error); } }); }
  await d.transaction('rw', d.rec, d.kv, async () => {
    const device = ((await d.kv.get('device'))?.v as string) ?? newDeviceId(); let hlc = ((await d.kv.get('hlc'))?.v as string) ?? null; const rows: Rec[] = [];
    const offset = ((await d.kv.get('clockOffset'))?.v as number) ?? 0;
    const before = new Map((await d.rec.bulkGet(parsed.map((i) => i.id))).flatMap((r) => (r ? [[r.id, r] as const] : [])));
    for (const r of before.values()) if (!hlc || r.hlc > hlc) hlc = r.hlc; // an edit is always later than what it edits, also after the clock was corrected
    for (const i of parsed) {
      hlc = nextHlc(hlc, device, Date.now() + offset); const old = before.get(i.id);
      if (i.data === null) { if (!old) continue; rows.push({ ...old, data: null, deleted: 1, dirty: 1, hlc, a: '', b: '', base: baseOf(old), newer: undefined }); }
      else rows.push({ id: i.id, type: i.type, data: i.data, deleted: 0, dirty: 1, hlc, base: baseOf(old), newer: carried(old, i.type, i.data as Record<string, unknown>), ...keys(i.type, i.data as Record<string, unknown>) });
    }
    await d.rec.bulkPut(rows); await d.kv.bulkPut([{ k: 'device', v: device }, { k: 'hlc', v: hlc }]);
  }).catch((e) => { if (outer) told.add(outer); failed(e); throw e; });
  if (!outer) tell();
}
/** Steps whose failure was already announced: once is enough, and the first cause is the precise one. */
const told = new WeakSet<object>();
const tell = () => listeners.forEach((f) => f());
export const put = <T extends EntityType>(type: T, id: string, data: Entity<T>) => write([{ type, id, data } as Write]);
export const remove = (type: EntityType, id: string) => write([{ type, id, data: null } as Write]);
export async function patch<T extends EntityType>(type: T, id: string, change: Partial<Entity<T>>) {
  const d = db(); await d.transaction('rw', d.rec, d.kv, async () => { const old = await get(type, id); if (old) await put(type, id, { ...(strip(old) as object), ...change } as Entity<T>); }); // read and write in one step: of two quick changes, neither undoes the other
}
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

/* --------------------------------------------- written by a later version */
const LATER = 'later:';
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const known = (type: EntityType, k: string) => Object.hasOwn(SCHEMAS[type].shape, k);
/** What this version understands of a record, and what it only carries. null: nothing usable, so the record waits for an update. */
function readable(type: EntityType, raw: unknown, old: Rec | undefined): { data: Record<string, unknown>; newer?: Record<string, unknown> } | null {
  const schema = SCHEMAS[type]; if (!schema || !isObject(raw)) return null; const p = schema.safeParse(raw); const newer = Object.fromEntries(Object.entries(raw).filter(([k]) => !known(type, k)));
  const out = (data: unknown) => ({ data: data as Record<string, unknown>, ...(Object.keys(newer).length ? { newer } : {}) }); if (p.success) return out(p.data);
  // One new choice in the settings or profile must not hold back everything else in it: that field alone keeps its present value here.
  if (!SINGLETONS.includes(type) || !old || old.deleted) return null; const have = old.data as Record<string, unknown>; const fixed = { ...raw };
  for (const i of p.error.issues) { const k = String(i.path[0]); newer[k] = raw[k]; if (have[k] === undefined) delete fixed[k]; else fixed[k] = have[k]; }
  const q = schema.safeParse(fixed); return q.success ? out(q.data) : null;
}
/** A field changed here by the person is theirs now; everything else a later version wrote stays as it was. */
function carried(old: Rec | undefined, type: EntityType, data: Record<string, unknown>) {
  if (!old?.newer || old.type !== type) return undefined; const was = old.data as Record<string, unknown>; const l = Object.entries(old.newer).filter(([k]) => !known(type, k) || JSON.stringify(canon(data[k])) === JSON.stringify(canon(was[k]))); return l.length ? Object.fromEntries(l) : undefined;
}
const HELD = 'held';
/** After an update: fields that were only carried until now and that this version can read take their place in the record, before a default could be shown or saved instead. */
async function readHeld(d: LocalDb) {
  if (!(await d.kv.get(HELD))) return;
  await d.transaction('rw', d.rec, d.kv, async () => {
    const l = await d.rec.filter((r) => !!r.newer).toArray(); let left = 0;
    for (const r of l) {
      const rest = { ...r.newer }; let data = r.data as Record<string, unknown>; if (r.deleted) { await d.rec.update(r.id, { newer: undefined }); continue; }
      for (const k of Object.keys(rest)) { const p = known(r.type, k) ? SCHEMAS[r.type].safeParse({ ...data, [k]: rest[k] }) : null; if (p?.success) { data = p.data as Record<string, unknown>; delete rest[k]; } } // one by one: a field still ahead of this version does not hold back the others
      const more = Object.keys(rest).length > 0; if (more) left++;
      await d.rec.put({ ...r, data, newer: more ? rest : undefined, ...keys(r.type, data) }); // the same version of the record, only better read: nothing to send
    }
    if (!left) await d.kv.delete(HELD);
  });
}
/** Records that arrived before this version could read them: tried again on every sync, so an update brings them in. */
export async function readWaiting(d = db()) {
  await readHeld(d);
  await d.transaction('rw', d.rec, d.kv, async () => {
    const l = (await d.kv.where('k').startsWith(LATER).toArray()).map((r) => r.v as Remote).filter((c) => SCHEMAS[c.type]?.safeParse(c.data).success); if (!l.length) return;
    await d.kv.bulkDelete(l.map((c) => LATER + c.id)); await merge(d, l);
  });
}

const baseOf = (r: Rec | undefined) => (!r ? null : r.base !== undefined ? r.base : r.dirty ? undefined : r.hlc);
const deviceOf = (hlc: string) => hlc.slice(-8);

/* ------------------------------------------------------------- conflicts */
/** A version that lost to a newer edit made without knowing about it. It is kept until the user chooses. */
export interface Conflict { key: string; id: string; type: EntityType; hlc: string; deleted: boolean; data: unknown; at: number; from: 'here' | 'other' }
const CONFLICT = 'conflict:';
/** Types where a lost edit matters to a person, with the fields that change by themselves and are ignored. */
const MEANINGFUL: Partial<Record<EntityType, string[]>> = {
  profile: ['onboardedAt'], program: ['active', 'revision', 'rationale', 'origin', 'source', 'createdAt'], template: [], session: ['endedAt'], set: ['order', 'at', 'restSec', 'restTargetSec', 'restMeasured'], exercise: [], gym: [], machine: [], exerciseNote: ['at'],
  body: [], food: ['usedAt'], meal: [], recipe: [], nutritionTarget: [], sleep: [], recovery: [], supplement: [],
};
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v);
interface Version { deleted: 0 | 1 | boolean; data: unknown }
export function sameContent(type: EntityType, x: Version, y: Version) {
  if (x.deleted || y.deleted) return !!x.deleted === !!y.deleted;
  const f = (v: Version) => { const p = SCHEMAS[type].safeParse(v.data); const o = { ...((p.success ? p.data : v.data) as Record<string, unknown>) }; for (const k of MEANINGFUL[type] ?? []) delete o[k]; return JSON.stringify(canon(o)); };
  return f(x) === f(y);
}
const keepLoser = (d: LocalDb, v: Omit<Conflict, 'key' | 'at'>) => { const key = `${CONFLICT}${v.id}:${v.hlc}`; return d.kv.put({ k: key, v: { ...v, key, at: Date.now() } satisfies Conflict }); };
/** Open conflicts with the version in use now. One that no longer differs from it has settled itself. */
export async function listConflicts(d = db()): Promise<{ conflict: Conflict; current: Rec | undefined }[]> {
  const rows = (await d.kv.where('k').startsWith(CONFLICT).toArray()).map((r) => r.v as Conflict); const now = await d.rec.bulkGet(rows.map((r) => r.id));
  // A version this app cannot read yet stays stored and is offered after an update.
  return rows.map((conflict, i) => ({ conflict, current: now[i] })).filter(({ conflict: c, current }) => (c.deleted || SCHEMAS[c.type]?.safeParse(c.data).success) && (!current || !sameContent(c.type, c, current))).sort((x, y) => y.conflict.at - x.conflict.at);
}
/** `other`: brings the losing version back as a normal new edit. `current`: keeps things as they are. */
export async function resolveConflict(c: Conflict, choice: 'current' | 'other') {
  if (choice === 'other') await write([{ type: c.type, id: c.id, data: c.deleted ? null : c.data } as Write]);
  await db().kv.delete(c.key); listeners.forEach((f) => f());
}

type Remote = { id: string; type: EntityType; hlc: string; deleted: boolean; data: unknown; base?: string | null };
/** Applies server changes; newer HLC wins, so an unsynced local edit is never lost to an older remote one. A newer one that replaces an unsynced local edit leaves that edit behind as a conflict. */
export const applyRemote = (changes: Remote[], d = db()) => d.transaction('rw', d.rec, d.kv, () => merge(d, changes));
async function merge(d: LocalDb, changes: Remote[]) {
  const old = new Map((await d.rec.bulkGet(changes.map((c) => c.id))).flatMap((r) => (r ? [[r.id, r] as const] : []))); let max = ((await d.kv.get('hlc'))?.v as string) ?? ''; const rows = new Map<string, Rec>(); let held = false;
  for (const c of changes) {
    if (c.hlc > max) max = c.hlc;
    const o = rows.get(c.id) ?? old.get(c.id); if (o && o.hlc >= c.hlc) continue;
    const p = c.deleted ? null : readable(c.type, c.data, o); if (!p && !c.deleted) { await d.kv.put({ k: LATER + c.id, v: c }); continue; } // written by a newer app version
    const row: Rec = p ? { id: c.id, type: c.type, ...p, deleted: 0, dirty: 0, hlc: c.hlc, base: c.hlc, ...keys(c.type, p.data) } : { id: c.id, type: c.type, data: null, deleted: 1, dirty: 0, hlc: c.hlc, base: c.hlc, a: '', b: '' };
    // `c.base === o.hlc`: the other device had already seen this edit; only our receipt for it went missing.
    if (o?.dirty && o.type === c.type && MEANINGFUL[c.type] && c.base !== o.hlc && !sameContent(c.type, o, row)) await keepLoser(d, { id: o.id, type: o.type, hlc: o.hlc, deleted: !!o.deleted, data: o.data, from: 'here' });
    rows.set(c.id, row); held ||= !!p?.newer;
  }
  await d.rec.bulkPut([...rows.values()]); if (held) await d.kv.put({ k: HELD, v: true }); if (max) await d.kv.put({ k: 'hlc', v: max });
}

/** One sync reply, applied as a whole: a crash can lose neither the receipt nor a replaced version. `retry` stays queued.
 * A cursor behind the one that was sent means the server went back to a backup: everything here is offered to it again, or it would exist on this device only. */
export async function applySync(d: LocalDb, sent: Rec[], reply: { cursor: number; changes: Change[]; conflicts?: Change[] }, retry: ReadonlySet<string>, refused: { id: string; code: string }[], from = 0): Promise<boolean> {
  const back = reply.cursor < from;
  await d.transaction('rw', d.rec, d.kv, async () => {
    await merge(d, reply.changes as Remote[]);
    const no = new Set(refused.map((r) => r.id)); const beaten = new Set(reply.changes.filter((c) => sent.some((r) => r.id === c.id && c.hlc > r.hlc)).map((c) => c.id));
    for (const r of sent) {
      if (retry.has(r.id) || beaten.has(r.id)) continue;
      const now = await d.rec.get(r.id); if (!now) continue;
      // Edited again meanwhile → stays queued, now on top of the version the server has just taken.
      if (now.hlc === r.hlc) await d.rec.update(r.id, no.has(r.id) ? { dirty: 0 } : { dirty: 0, base: r.hlc }); else if (now.dirty && !no.has(r.id)) await d.rec.update(r.id, { base: r.hlc });
    }
    const device = (await d.kv.get('device'))?.v as string | undefined; const mine = new Map(sent.map((r) => [r.id, r]));
    for (const c of reply.conflicts ?? []) {
      const r = mine.get(c.id); const type = c.type as EntityType; if (!r || r.type !== type || !MEANINGFUL[type] || deviceOf(c.hlc) === device || c.hlc === r.base) continue;
      const p = c.deleted ? null : SCHEMAS[type].safeParse(c.data);
      const loser = { deleted: c.deleted, data: p ? (p.success ? p.data : c.data) : null }; if (!sameContent(type, loser, r)) await keepLoser(d, { id: c.id, type, hlc: c.hlc, ...loser, from: 'other' });
    }
    // Whatever was sent now has a fresh answer; an old refusal of it is over.
    const was = ((await d.kv.get('rejected'))?.v ?? []) as { id: string; code: string }[]; if (refused.length || was.some((x) => mine.has(x.id))) await d.kv.put({ k: 'rejected', v: [...was.filter((x) => !mine.has(x.id) && !no.has(x.id)), ...refused].slice(-200) });
    if (back) await d.rec.where('dirty').equals(0).modify((r) => { r.dirty = 1; delete r.base; });
    await d.kv.put({ k: 'cursor', v: reply.cursor });
  });
  return back;
}
/** Puts what the server refused back in the queue, e.g. after an app update. */
export async function retryRefused() {
  const d = db(); await d.transaction('rw', d.rec, d.kv, async () => { for (const x of ((await d.kv.get('rejected'))?.v ?? []) as { id: string }[]) await d.rec.update(x.id, { dirty: 1 }); await d.kv.delete('rejected'); });
  listeners.forEach((f) => f());
}

/** The device clock runs ahead of the server: unsynced edits are re-stamped with corrected time, in their original order. */
export async function restamp(serverNow: number, d = db()) {
  const offset = serverNow - Date.now();
  await d.transaction('rw', d.rec, d.kv, async () => {
    const device = ((await d.kv.get('device'))?.v as string) ?? newDeviceId(); const dirty = (await d.rec.where('dirty').equals(1).toArray()).sort((x, y) => (x.hlc < y.hlc ? -1 : 1)); let hlc: string | null = null;
    for (const r of dirty) { if (r.base && (!hlc || r.base > hlc)) hlc = r.base; hlc = nextHlc(hlc, device, serverNow); r.hlc = hlc; }
    await d.rec.bulkPut(dirty); await d.kv.bulkPut([{ k: 'clockOffset', v: Math.abs(offset) > 5000 ? offset : 0 }, { k: 'hlc', v: hlc ?? nextHlc(null, device, serverNow) }]);
  });
}
