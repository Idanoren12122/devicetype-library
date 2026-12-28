import type { LibraryExercise, Muscle, Principles, Profile, ProgramDay, ProgramItem } from '../../shared/model';
import { prescribe } from '../../shared/engine/defaults';
import { orderDay } from '../../shared/engine/order';
import { itemMinutes, usable } from '../../shared/engine/planner';

export interface WeekInput {
  days: ProgramDay[]; nextId: string; /** Workouts that still fit this week. */ slots: number;
  /** Program days already done this week. */ doneDays: string[];
  /** Direct work sets this week. */ trained: Partial<Record<Muscle, number>>; /** Hours since direct work. */ hours: Partial<Record<Muscle, number>>;
  profile: Profile; library: LibraryExercise[]; catalog?: Partial<Principles>;
}
export interface WeekPlan {
  /** true: the program already fits; nothing was merged. */ asIs: boolean;
  sessions: { dayId: string | null; items: ProgramItem[]; muscles: Muscle[]; minutes: number }[];
  /** Muscles the program trains that this week will not reach. */ missed: Muscle[];
  /** Left out of the first session because they were trained too recently. */ resting: Muscle[];
}
const SIZE: Muscle[] = ['quads', 'chest_upper', 'chest', 'lats', 'upper_back', 'hamstrings', 'glutes', 'side_delts', 'biceps', 'triceps', 'calves', 'rear_delts', 'front_delts'];

/**
 * A one-week adaptation. Uses only exercises and prescriptions the person already has in the program, puts what was
 * not trained this week first, and never touches the program itself.
 */
export function planWeek(i: WeekInput): WeekPlan {
  const ex = new Map(i.library.map((e) => [e.id, e])); const start = Math.max(0, i.days.findIndex((d) => d.id === i.nextId)); const queue = [...i.days.slice(start), ...i.days.slice(0, start)];
  const gear = new Set(i.profile.equipment); const rest = i.profile.principles.minHoursBetweenDirect ?? i.catalog?.minHoursBetweenDirect ?? 48;
  const lead = (it: ProgramItem) => { const e = ex.get(it.exerciseId); return e && e.pattern !== 'mobility' ? e.primary[0]! : null; };
  const minutes = (it: ProgramItem) => { const e = ex.get(it.exerciseId)!; const p = prescribe(i.profile, e, e.id, i.catalog); return itemMinutes(it, it.restSec ?? (e.compound ? p.restCompound : p.restIsolation), e.compound); };
  const all = [...new Set(queue.flatMap((d) => d.items.flatMap((it) => lead(it) ?? [])))]; const isResting = (m: Muscle) => (i.hours[m] ?? Infinity) < rest;
  const view = (items: ProgramItem[], dayId: string | null) => ({ dayId, items, muscles: [...new Set(items.flatMap((it) => lead(it) ?? []))], minutes: Math.round(items.filter(lead).reduce((s, it) => s + minutes(it), 5) / 5) * 5 });
  const left = queue.filter((d) => !i.doneDays.includes(d.id));
  const finish = (sessions: WeekPlan['sessions'], asIs: boolean): WeekPlan => { const hit = new Set(sessions.flatMap((s) => s.muscles)); return { asIs, sessions, missed: all.filter((m) => !hit.has(m) && !i.trained[m]), resting: sessions[0] ? all.filter((m) => isResting(m) && !sessions[0]!.muscles.includes(m)) : [] }; };
  if (left.length <= i.slots) return finish(left.map((d) => view(d.items, d.id)), true);

  const pool = queue.flatMap((d) => d.items).filter((it, n, l) => { const e = ex.get(it.exerciseId); return !!e && !!lead(it) && usable(e, gear) && !i.profile.dislikes.includes(e.id) && l.findIndex((x) => x.exerciseId === it.exerciseId) === n; });
  const times = new Map<Muscle, number>(all.map((m) => [m, i.trained[m] ? 1 : 0])); const used = new Set<string>(); const sessions: WeekPlan['sessions'] = [];
  const size = (m: Muscle) => { const n = SIZE.indexOf(m); return (n < 0 ? 50 : n) - (i.profile.priorityMuscles.includes(m) ? 100 : 0); };
  for (let s = 0; s < i.slots; s++) {
    const items: ProgramItem[] = []; const here = new Set<Muscle>(); let min = 5;
    // One exercise per muscle, least-trained first; muscles still recovering wait for a later session.
    for (const m of [...all].sort((a, b) => times.get(a)! - times.get(b)! || size(a) - size(b))) {
      if (here.has(m) || (s === 0 && isResting(m))) continue; const options = pool.filter((it) => lead(it) === m); const it = options.find((x) => !used.has(x.exerciseId)) ?? options[0]; if (!it || items.some((x) => x.exerciseId === it.exerciseId)) continue;
      const add = minutes(it); if (items.length >= 3 && min + add > i.profile.sessionMinutes) continue;
      items.push(it); used.add(it.exerciseId); min += add; here.add(m);
    }
    for (const m of here) times.set(m, times.get(m)! + 1);
    items.sort((a, b) => Number(ex.get(b.exerciseId)!.compound) - Number(ex.get(a.exerciseId)!.compound));
    if (items.length) sessions.push(view(orderDay(items, (x) => ex.get(x.exerciseId)!, { priority: new Set(i.profile.priorityMuscles), compoundFirst: i.profile.principles.compoundFirst ?? i.catalog?.compoundFirst ?? true }), null));
  }
  return finish(sessions, false);
}
