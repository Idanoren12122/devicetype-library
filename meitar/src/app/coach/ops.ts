/**
 * Every write the coach makes goes through `run`: one atomic transaction, keyed by an operation id, that stores what
 * the records looked like before and after. The same id never runs twice, and any operation can be undone or redone
 * as long as nobody changed those records in the meantime.
 */
import type { EntityType, SessionItem } from '../../shared/model';
import { all, byB, db, getKv, setKv, withoutId, get, write, type Write } from '../lib/db';

export interface Ref { type: EntityType; id: string }
export interface OpItem extends Ref { before: unknown; after: unknown }
export interface Op { id: string; at: number; label: string; items: OpItem[]; undone: boolean }
const KEY = 'coach.op:';
const canon = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)) ?? 'null';
const same = (a: unknown, b: unknown) => canon(a) === canon(b);
const snap = async (r: Ref) => { const x = await get(r.type, r.id); return x ? (withoutId(x) as unknown) : null; };
/** Every table is included, so writes made by shared helpers join this transaction instead of starting their own. */
export const atomic = <T,>(f: () => Promise<T>): Promise<T> => { const d = db(); return d.transaction('rw', d.tables, f); };

export const getOp = (id: string) => getKv<Op>(KEY + id);
/** `touch`: records that may change. `fn` returns ids it created. Throws leave nothing behind. */
export function run(id: string, label: string | (() => string), touch: Ref[], fn: () => Promise<Ref[] | void>): Promise<{ op: Op; fresh: boolean }> {
  return atomic(async () => {
    const old = await getOp(id); if (old) return { op: old, fresh: false };
    const before = await Promise.all(touch.map(snap)); const made = (await fn()) ?? [];
    const items: OpItem[] = [];
    for (const [i, r] of [...touch, ...made].entries()) { if (items.some((x) => x.id === r.id)) continue; const b = i < touch.length ? before[i] : null, after = await snap(r); if (!same(b, after)) items.push({ type: r.type, id: r.id, before: b, after }); }
    const op: Op = { id, at: Date.now(), label: (typeof label === 'string' ? label : label()).slice(0, 200), items, undone: false };
    await setKv(KEY + id, op); return { op, fresh: true };
  });
}
export const ops = async (): Promise<Op[]> => (await db().kv.where('k').startsWith(KEY).toArray()).map((x) => x.v as Op).sort((a, b) => b.at - a.at);
export const lastOp = async () => (await ops()).find((o) => !o.undone && o.items.length) ?? null;
/** Old undo records are dropped; the data they describe stays. */
export async function pruneOps(now = Date.now()) { const old = (await ops()).filter((o, i) => i > 300 || now - o.at > 60 * 86_400_000).map((o) => KEY + o.id); if (old.length) await db().kv.bulkDelete(old); }

/** A workout keeps moving after a swap or skip, so only the exercises this operation touched are put back. */
function mergeSession(now: { items: SessionItem[] }, from: { items: SessionItem[] }, to: { items: SessionItem[] }): object | null {
  const rest = <T extends { items: SessionItem[] }>(x: T) => ({ ...x, items: 0 }); if (!same(rest(from), rest(to))) return null;
  const at = (l: SessionItem[], id: string) => l.find((i) => i.id === id); const changed = [...new Set([...from.items, ...to.items].map((i) => i.id))].filter((id) => !same(at(from.items, id), at(to.items, id)));
  if (!changed.length || changed.some((id) => !same(at(now.items, id), at(from.items, id)))) return null;
  const items = now.items.flatMap((i) => (changed.includes(i.id) ? (at(to.items, i.id) ?? []) : i));
  for (const id of changed) if (!at(items, id)) { const x = at(to.items, id)!; items.splice(Math.min(to.items.indexOf(x), items.length), 0, x); }
  return { ...now, items };
}
export type Undone = 'ok' | 'changed' | 'has_sets' | 'missing';
/** Puts records back (or forward again). Refuses rather than overwriting newer edits. */
export function toggleOp(id: string, undone: boolean): Promise<Undone> {
  return atomic(async () => {
    const op = await getOp(id); if (!op) return 'missing'; if (op.undone === undone) return 'ok';
    const out: Write[] = [];
    for (const i of op.items) {
      const from = undone ? i.after : i.before, to = undone ? i.before : i.after; const now = await snap(i); let next = to;
      if (!same(now, from)) { const m = i.type === 'session' && now && from && to ? mergeSession(now as never, from as never, to as never) : null; if (!m) return 'changed'; next = m; }
      // Undoing "start workout" must not orphan sets that were logged since.
      if (i.type === 'session') { const own = new Set(op.items.map((x) => x.id)); const sets = await byB('set', i.id); const left = next ? new Set((next as { items: SessionItem[] }).items.map((x) => x.id)) : new Set<string>(); if (sets.some((s) => !own.has(s.id) && !left.has(s.itemId))) return 'has_sets'; }
      out.push({ type: i.type, id: i.id, data: next } as Write);
    }
    await write(out); await setKv(KEY + id, { ...op, undone }); return 'ok';
  });
}

/* ------------------------------------------------------- open question */
/** One open question per conversation, kept on the device so that closing the app does not lose it. */
export const pendingKey = (conv: string) => `coach.ask:${conv}`;
/** Deletes a conversation with its messages and returns an undo. */
export async function deleteConversation(id: string): Promise<() => Promise<void>> {
  const c = await get('conversation', id); const msgs = (await all('message')).filter((m) => m.conversationId === id); const pending = await getKv(pendingKey(id));
  await write([{ type: 'conversation', id, data: null }, ...msgs.map((m) => ({ type: 'message' as const, id: m.id, data: null }))]); await db().kv.delete(pendingKey(id));
  return async () => { if (c) await write([{ type: 'conversation', id, data: withoutId(c) as never }, ...msgs.map((m) => ({ type: 'message' as const, id: m.id, data: withoutId(m) as never }))]); if (pending) await setKv(pendingKey(id), pending); };
}
