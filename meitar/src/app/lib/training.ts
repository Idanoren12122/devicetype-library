import type { Entity, LibraryExercise, Machine, Program, ProgramDay, ProgramItem, Session, SessionItem, SetLog, WithId } from '../../shared/model';
import { adviseLoad, type LoadAdvice } from '../../shared/engine/progression';
import { exposures } from '../../shared/engine/history';
import { nextDay } from '../../shared/engine/planner';
import { prescribe } from '../../shared/engine/defaults';
import { learnRest, recommendRest } from '../../shared/engine/rest';
import { planWarmup, type WarmupSet } from '../../shared/engine/warmup';
import { mergeSleep, readiness } from '../../shared/engine/recovery';
import { type Exposure, type SetRow, pairSets, toDate } from '../../shared/engine/util';
import type { Muscle, Profile } from '../../shared/model';
import { all, byA, byB, db, get, getKv, patch, put, remove, setKv, setsOfSessions, withoutId, write } from './db';
import { isTimed } from '../../shared/content/flags';
import { saveWithRest, stopRest } from './rest-timer';
import { getUnits, stepOf, t } from './i18n';

export const uid = () => crypto.randomUUID();
export type Active = WithId<Session>;
/** The exercise last in view, kept on this device only. */
export interface Focus { session: string; item: string; at: number }
export type Row = WithId<SetLog>;
/** A load asked for before the next set. It fills the field and is used by the next set; nothing is logged by it. */
export interface NextLoad { session: string; item: string; kg: number; at: number }
/** What was decided for one exercise before its first work set: the load, the warm-up steps made for it, and whether they are skipped. Kept on this device, for the running workout only. */
export interface Plan { session: string; item: string; exercise: string; machine: string | null; kg: number | null; steps: WarmupSet[]; skip: boolean; at: number }
const plans = async (sessionId: string) => ((await getKv<Plan[]>('plans')) ?? []).filter((p) => p.session === sessionId);
/** Replaces the plan of this exercise on this machine and drops what is left of older workouts. Returns the undo. A load asked for earlier in the coach gives way to it, unless `asked` says the plan came from there. */
export async function savePlan(p: Omit<Plan, 'at'>, asked = false): Promise<() => Promise<unknown>> {
  const d = db(); const swap = (next: Plan | null) => d.transaction('rw', d.kv, async () => {
    const l = await plans(p.session); const mine = (x: Plan) => x.item === p.item && x.exercise === p.exercise && x.machine === p.machine; const old = l.find(mine) ?? null;
    await setKv('plans', [...l.filter((x) => !mine(x)), ...(next ? [next] : [])]); if (next && !asked && (await getKv<NextLoad>('nextLoad'))?.item === p.item) await setKv('nextLoad', null); return old;
  });
  const old = await swap({ ...p, at: Date.now() }); return () => swap(old && { ...old, at: Date.now() });
}

export const activeSession = async (): Promise<Active | null> => (await byB('session', 'active')).sort((a, b) => b.startedAt - a.startedAt)[0] ?? null;
export const activeProgram = async () => (await all('program')).filter((p) => p.active).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
export async function upNext(program: Program): Promise<ProgramDay> { return nextDay(program, (await byB('session', 'done')).map((s) => ({ dayId: s.dayId, startedAt: s.startedAt }))); }

export async function startWorkout(from: { program: WithId<Program>; day: ProgramDay } | { name: string; items: ProgramItem[] }, gymId: string | null = null): Promise<string> {
  const now = Date.now(); const id = uid(); const isProgram = 'program' in from; const items = isProgram ? from.day.items : from.items;
  // Looking and writing in one step: two quick taps open one workout.
  const d = db(); const open = await d.transaction('rw', d.rec, d.kv, async () => { const running = await activeSession(); if (running) return running.id; await put('session', id, {
    name: isProgram ? from.day.name : from.name, date: toDate(now), startedAt: now, endedAt: null, status: 'active', programId: isProgram ? from.program.id : null, programRevision: isProgram ? from.program.revision : null,
    dayId: isProgram ? from.day.id : null, gymId, readiness: null, note: '', items: items.map((i) => ({ ...i, id: uid(), skipped: false, replacedFrom: null })),
  }); return id; });
  if (open === id) await stopRest();
  return open;
}
export async function editItems(sessionId: string, f: (items: SessionItem[]) => SessionItem[]) { const s = await get('session', sessionId); if (s) await patch('session', sessionId, { items: f(s.items) }); }
/** A load asked for on one exercise or machine means nothing on another. */
const dropAsked = async (itemId: string) => { if ((await getKv<NextLoad>('nextLoad'))?.item === itemId) await setKv('nextLoad', null); };
export async function updateItem(sessionId: string, itemId: string, c: Partial<SessionItem>) { await editItems(sessionId, (l) => l.map((i) => (i.id === itemId ? { ...i, ...c } : i))); if ('machineId' in c) await dropAsked(itemId); }

export function newItem(ex: LibraryExercise, profile: Profile, machineId: string | null = null): ProgramItem {
  const p = prescribe(profile, ex, ex.id);
  return { id: uid(), exerciseId: ex.id, machineId, sets: p.sets, repMin: p.repMin, repMax: p.repMax, rir: p.rir, restSec: null, warmup: null, note: '' };
}
export async function addExercise(sessionId: string, ex: LibraryExercise, profile: Profile) { const it = { ...newItem(ex, profile), skipped: false, replacedFrom: null }; await editItems(sessionId, (l) => [...l, it]); return it.id; }
/** Logged sets stay with the original exercise; the replacement becomes a new item. */
export async function swapExercise(sessionId: string, itemId: string, ex: LibraryExercise, profile: Profile) {
  const mine = ((await byB('set', sessionId)) as SetRow[]).filter((s) => s.itemId === itemId); const logged = mine.length > 0; const fresh = newItem(ex, profile);
  // What was replaced is over: it keeps what was done and no longer waits as unfinished.
  const did = pairSets(mine.filter((s) => s.kind === 'work')).length; const over = (i: SessionItem): SessionItem => (did ? { ...i, sets: Math.min(i.sets, did) } : { ...i, skipped: true });
  await editItems(sessionId, (l) => l.flatMap((i) => { if (i.id !== itemId) return [i]; const n: SessionItem = { ...i, ...fresh, sets: i.sets, id: logged ? fresh.id : i.id, skipped: false, replacedFrom: i.exerciseId }; return logged ? [over(i), n] : [n]; })); await dropAsked(itemId);
}

const maxOrder = (sets: Row[]) => sets.reduce((m, s) => Math.max(m, s.order), 0);
export type NewSet = Pick<SetLog, 'weight' | 'reps'> & Partial<Omit<SetLog, 'sessionId' | 'itemId' | 'exerciseId' | 'machineId' | 'order' | 'at'>>;
/** Written to IndexedDB before the UI reacts, so a crash can't lose a set. `id` makes retries idempotent. */
export async function logSet(session: Active, item: SessionItem, ex: Pick<LibraryExercise, 'load'>, s: NewSet, opts: { autoRest?: number | null; id?: string } = {}): Promise<Row> {
  const sets = await byB('set', session.id); const now = Date.now(); const id = opts.id ?? uid();
  const prev = sets.filter((x) => x.itemId === item.id && x.kind === 'work').sort((a, b) => b.at - a.at)[0]; const rest = await getKv<{ startedAt: number; target: number }>('rest');
  // The second side of a pair isn't "rest".
  const on = (side: SetLog['side']) => sets.filter((x) => x.itemId === item.id && x.kind === 'work' && x.side === side).length;
  const pairEnd = (s.side === 'left' && on('left') < on('right')) || (s.side === 'right' && on('right') < on('left'));
  // Rest ends when the set starts. If that moment was marked it is measured; otherwise the set's own length is subtracted and the value is an estimate.
  const mark = await getKv<number>('setStart'); const measured = !!prev && !!mark && mark > prev.at; const setLen = isTimed(item.exerciseId) ? s.reps : s.reps * 4;
  const restSec = s.kind !== 'warmup' && prev && !pairEnd ? Math.min(7200, Math.max(0, Math.round((measured ? mark - prev.at : now - prev.at - setLen * 1000) / 1000))) : null;
  const data: SetLog = {
    kind: 'work', load: ex.load, repsMax: null, partials: 0, side: 'both', rir: null, failure: false, technique: null, rom: null, pain: null, painNote: '', certainty: 'exact', note: '',
    restTargetSec: rest?.target ?? null, restSec, restMeasured: restSec !== null && measured, ...s, sessionId: session.id, itemId: item.id, exerciseId: item.exerciseId, machineId: item.machineId, order: maxOrder(sets) + 1, at: now,
  };
  await saveWithRest(async () => { await put('set', id, data); await setKv('setStart', null); if (data.kind === 'work') await setKv('nextLoad', null); }, opts.autoRest || null);
  return { ...data, id };
}
export async function deleteSet(id: string) { const s = await get('set', id); if (!s) return null; await remove('set', id); return s; }
export const restoreSet = (s: Row) => put('set', s.id, withoutId(s) as SetLog);

export async function finishWorkout(id: string): Promise<'saved' | 'discarded'> {
  const sets = await byB('set', id); await stopRest(); await setKv('plans', null);
  if (!sets.length) { await remove('session', id); return 'discarded'; }
  // An abandoned workout closed days later must not get a days-long duration.
  const last = Math.max(...sets.map((s) => s.at)); const now = Date.now();
  await patch('session', id, { status: 'done', endedAt: now - last > 3 * 3_600_000 ? last : now }); return 'saved';
}
export async function deleteWorkout(id: string) { const sets = await byB('set', id); const s = await get('session', id); await write([...sets.map((x) => ({ type: 'set' as const, id: x.id, data: null })), { type: 'session', id, data: null }]); return async () => { if (s) await write([{ type: 'session', id, data: withoutId(s) as Session }, ...sets.map((x) => ({ type: 'set' as const, id: x.id, data: withoutId(x) as SetLog }))]); }; }

/** The usual empty bar: Olympic for compound lifts, a short or curl bar for the rest. */
const barFor = (compound: boolean) => (getUnits() === 'lb' ? (compound ? 45 : 20) * 0.45359237 : compound ? 20 : 10);
/* ------------------------------------------------------------- briefing */
export interface Brief { exerciseId: string; machineId: string | null; history: Exposure[]; last: Exposure | null; lastRaw: Row[]; advice: LoadAdvice; rest: number; warmup: WarmupSet[]; warmupInput?: Parameters<typeof planWarmup>[0]; plan: Plan | null; skipWarm: boolean; increment: number; machine: WithId<Machine> | null; notes: WithId<Entity<'exerciseNote'>>[]; load: SetLog['load'] }
/** Everything the workout screen, and the coach, need to know about one exercise right now. */
export async function brief(session: Active, item: SessionItem, ex: LibraryExercise, profile: Profile, lookup: (id: string) => LibraryExercise | undefined): Promise<Brief> {
  const sets = (await byA('set', item.exerciseId)) as SetRow[]; const ids = [...new Set(sets.map((s) => s.sessionId))];
  const sessions = new Map<string, WithId<Session>>(); for (const id of ids) { const s = await get('session', id); if (s) sessions.set(id, s); }
  const history = exposures(sets, sessions, item.exerciseId, item.machineId, session.id); const last = history[0] ?? null;
  const machine = item.machineId ? ((await get('machine', item.machineId)) ?? null) : null; const increment = stepOf(machine?.increment ?? ex.increment); const load = machine?.load ?? ex.load;
  const ready = readiness(mergeSleep(await byA('sleep', session.date)), (await byA('recovery', session.date))[0] ?? null);
  const advice = adviseLoad({ repMin: item.repMin, repMax: item.repMax, sets: item.sets, history, increment, today: session.date, lowReadiness: ready.level === 'low', bodyweight: load === 'bodyweight' });
  const here = (await byB('set', session.id)) as SetRow[]; const mine = here.filter((s) => s.itemId === item.id && s.kind === 'work').sort((a, b) => b.at - a.at)[0] ?? null;
  const rx = prescribe(profile, ex, ex.id); const rest = recommendRest(rx, ex, mine, learnRest(sets), item.restSec);
  const warmed = new Set<Muscle>(here.filter((s) => s.kind === 'work' && s.itemId !== item.id).flatMap((s) => lookup(s.exerciseId)?.primary ?? []));
  const indirect = new Set<Muscle>(here.filter((s) => s.kind === 'work' && s.itemId !== item.id).flatMap((s) => lookup(s.exerciseId)?.secondary ?? []));
  const warmupInput = { workWeight: advice.weight, exercise: { ...ex, load }, repMax: item.repMax, increment, warmedDirect: warmed, warmedIndirect: indirect, experience: profile.experience, limitedAreas: new Set(profile.limitations.map((l) => l.area)), routine: item.warmup, bar: ex.equipment.includes('barbell') && load === 'total' ? barFor(ex.compound) : 0 };
  const chosen = (await plans(session.id)).filter((p) => p.item === item.id && p.exercise === item.exerciseId); const plan = chosen.find((p) => p.machine === item.machineId) ?? null;
  // Steps that were already shown stay as they were, whatever else is logged meanwhile.
  const warmup = plan?.steps ?? planWarmup(warmupInput);
  return { exerciseId: item.exerciseId, machineId: item.machineId, history, last, lastRaw: last ? sets.filter((s) => s.sessionId === last.sessionId && s.kind === 'work' && s.machineId === item.machineId).sort((a, b) => a.order - b.order) : [], advice, rest, warmupInput: ex.pattern === 'mobility' ? undefined : warmupInput, warmup: ex.pattern === 'mobility' ? [] : warmup, plan, skipWarm: chosen.some((p) => p.skip), increment, machine, notes: (await byA('exerciseNote', item.exerciseId)).sort((a, b) => b.at - a.at), load };
}

/** All exposures grouped per exercise+machine. Used by analytics; heavy, so call it from analytics screens only. */
export async function allExposures(): Promise<{ exerciseId: string; machineId: string | null; hist: Exposure[] }[]> {
  const [sets, ses] = await Promise.all([all('set'), all('session')]); const sessions = new Map(ses.map((s) => [s.id, s])); const g = new Map<string, SetRow[]>();
  for (const s of sets) { if (s.kind !== 'work') continue; const k = `${s.exerciseId}|${s.machineId ?? ''}`; const l = g.get(k); if (l) l.push(s); else g.set(k, [s]); }
  return [...g.values()].map((l) => ({ exerciseId: l[0]!.exerciseId, machineId: l[0]!.machineId, hist: exposures(l, sessions, l[0]!.exerciseId, l[0]!.machineId) }));
}

/* ------------------------------------------------------------- programs */
/** Every program edit is a new revision with a snapshot of what it replaced. Past workouts keep their own copies. */
export async function saveProgram(id: string, change: Partial<Pick<Program, 'name' | 'kind' | 'days'>>, reason: string, actor: 'user' | 'engine' | 'coach' = 'user') {
  const p = await get('program', id); if (!p) return; const cur = withoutId(p) as Program;
  await write([
    { type: 'programRevision', id: `${id}:${p.revision}`, data: { programId: id, revision: p.revision, name: p.name, kind: p.kind, days: p.days, reason, actor, at: Date.now() } },
    { type: 'program', id, data: { ...cur, ...change, revision: p.revision + 1 } },
  ]);
}
/** Carries a change made during a workout into the program, as a new revision. Returns the undo, or null when there was nothing to change. */
async function intoProgram(session: Pick<Session, 'programId' | 'dayId'>, f: (items: ProgramItem[]) => ProgramItem[], reason: string) {
  const p = session.programId ? await get('program', session.programId) : null; const day = p?.days.find((d) => d.id === session.dayId); if (!p || !day) return null;
  const items = f(day.items); if (JSON.stringify(items) === JSON.stringify(day.items)) return null;
  await saveProgram(p.id, { days: p.days.map((d) => (d.id === day.id ? { ...d, items } : d)) }, reason); return () => saveProgram(p.id, { days: p.days }, `undo:${reason}`);
}
export async function orderInProgram(sessionId: string) {
  const s = await get('session', sessionId); if (!s) return null; const at = (id: string) => { const n = s.items.findIndex((i) => i.exerciseId === id || i.replacedFrom === id); return n < 0 ? Infinity : n; };
  return intoProgram(s, (l) => l.map((x, i) => ({ x, i })).sort((a, b) => (at(a.x.exerciseId) === at(b.x.exerciseId) ? a.i - b.i : at(a.x.exerciseId) - at(b.x.exerciseId))).map((o) => o.x), t('סדר מהאימון', 'Order from a workout'));
}
export const swapInProgram = (session: Pick<Session, 'programId' | 'dayId'>, from: string, ex: LibraryExercise, profile: Profile) => intoProgram(session, (l) => { const n = l.findIndex((i) => i.exerciseId === from); return n < 0 ? l : l.map((i, k) => (k === n ? { ...newItem(ex, profile), id: i.id, sets: i.sets } : i)); }, t('הוחלף תרגיל', 'Exercise replaced'));
export async function restoreRevision(programId: string, revId: string) { const r = await get('programRevision', revId); if (r) await saveProgram(programId, { name: r.name, kind: r.kind, days: r.days }, `restore:${r.revision}`); }
export async function activateProgram(id: string) { const list = await all('program'); await write(list.filter((p) => p.active !== (p.id === id)).map((p) => ({ type: 'program' as const, id: p.id, data: { ...(withoutId(p) as Program), active: p.id === id } }))); }
export async function addProgram(p: Program) { const id = uid(); await put('program', id, { ...p, active: false }); if (p.active) await activateProgram(id); return id; }
export { setKv, setsOfSessions };
