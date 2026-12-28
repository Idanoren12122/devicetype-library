/** Everything the progress screens need, computed once from the raw log. Pure: no storage, no React. */
import type { GoalLog, LibraryExercise, Machine, Meal, Muscle, NutritionTarget, Session, WithId } from '../../../shared/model';
import { MUSCLES } from '../../../shared/model';
import { isTimed } from '../../../shared/content/flags';
import { type MuscleVolume, type Records, type WeekVolume, TREND_DAYS, type Trend, fit, records, series, weeklyVolume } from '../../../shared/engine/analytics';
import { exposures } from '../../../shared/engine/history';
import { macroMissing } from '../../../shared/food/calc';
import { mealTotal, sum } from '../../../shared/engine/nutrition';
import { type Exposure, type SetRow, type WorkSet, addDays, daysBetween, e1rm, median, weekStart } from '../../../shared/engine/util';

export type Period = 'week' | 'month' | 'quarter' | 'year' | 'all';
export const DAYS_IN: Record<Exclude<Period, 'all'>, number> = { week: 7, month: 30, quarter: 91, year: 365 };
export const periodStart = (p: Period, today: string, first: string) => (p === 'all' ? first : addDays(today, -DAYS_IN[p] + 1));

export type Metric = 'e1rm' | 'reps' | 'seconds';
export interface TrackPt { date: string; at: number; sessionId: string; y: number; set: WorkSet; hollow: boolean }
export interface Track {
  key: string; ex: LibraryExercise; machineId: string | null; machine: string | null; increment: number; load: LibraryExercise['load'];
  hist: Exposure[]; /** Oldest first, only sessions that can be compared on this metric. */ pts: TrackPt[];
  metric: Metric; /** For rep metrics: the load the reps are counted at. */ atLoad: number | null; records: Records; first: string; last: string;
}
export interface RecordEvent { date: string; sessionId: string; key: string; kind: 'e1rm' | 'reps'; weight: number; reps: number; before: { weight: number; reps: number } }
export interface Rest { date: string; sec: number; compound: boolean; measured: boolean; exerciseId: string }
export interface Data {
  today: string; first: string; sessions: WithId<Session>[]; byId: Map<string, WithId<Session>>; sets: SetRow[]; tracks: Track[]; byKey: Map<string, Track>;
  weeks: WeekVolume[]; rests: Rest[]; events: RecordEvent[]; workSets: Map<string, number>;
}
export const trackKey = (ex: string, m: string | null) => `${ex}|${m ?? ''}`;

function track(ex: LibraryExercise, m: WithId<Machine> | undefined, machineId: string | null, hist: Exposure[]): Track {
  const load = m?.load ?? ex.load; const timed = isTimed(ex.id); const { metric, atLoad, pts } = series(hist, timed || load === 'bodyweight');
  return { key: trackKey(ex.id, machineId), ex, machineId, machine: m?.name ?? null, increment: m?.increment ?? ex.increment, load, hist, pts, metric: timed ? 'seconds' : metric, atLoad, records: records(hist), first: hist.at(-1)!.date, last: hist[0]!.date };
}

/** A best is news only against an earlier session on the same machine, and only with a confirmed weight. */
export function recordEvents(key: string, hist: Exposure[]): RecordEvent[] {
  const out: RecordEvent[] = []; let top: { v: number; weight: number; reps: number } | null = null; const at = new Map<number, number>();
  for (const e of [...hist].reverse()) {
    const ok = e.sets.filter((s) => s.weight !== null && s.certainty === 'exact' && s.reps > 0); let hit: RecordEvent | null = null;
    for (const s of ok) {
      const v = e1rm(s.weight!, s.reps); const prev = at.get(s.weight!);
      if (v !== null && top && v > top.v + 1e-6 && (!hit || hit.kind === 'reps' || v > e1rm(hit.weight, hit.reps)!)) hit = { date: e.date, sessionId: e.sessionId, key, kind: 'e1rm', weight: s.weight!, reps: s.reps, before: { weight: top.weight, reps: top.reps } };
      else if (!hit && prev !== undefined && s.reps > prev) hit = { date: e.date, sessionId: e.sessionId, key, kind: 'reps', weight: s.weight!, reps: s.reps, before: { weight: s.weight!, reps: prev } };
    }
    if (hit) out.push(hit);
    for (const s of ok) { const v = e1rm(s.weight!, s.reps); if (v !== null && (!top || v > top.v)) top = { v, weight: s.weight!, reps: s.reps }; if (s.reps > (at.get(s.weight!) ?? 0)) at.set(s.weight!, s.reps); }
  }
  return out;
}

export function analyze(allSets: SetRow[], allSessions: WithId<Session>[], machines: WithId<Machine>[], ex: (id: string) => LibraryExercise | undefined, today: string): Data {
  // The workout that is still running would look like a drop.
  const sessions = allSessions.filter((s) => s.status === 'done' && s.date <= today).sort((a, b) => a.startedAt - b.startedAt); const byId = new Map(sessions.map((s) => [s.id, s])); const M = new Map(machines.map((m) => [m.id, m]));
  const sets: SetRow[] = []; const groups = new Map<string, SetRow[]>(); const rests: Rest[] = []; const workSets = new Map<string, number>();
  for (const s of allSets) {
    const w = byId.get(s.sessionId); if (!w || s.kind !== 'work') continue; sets.push(s); workSets.set(w.id, (workSets.get(w.id) ?? 0) + (s.side === 'both' ? 1 : 0.5));
    const k = trackKey(s.exerciseId, s.machineId); const g = groups.get(k); if (g) g.push(s); else groups.set(k, [s]);
    const e = s.restSec === null ? undefined : ex(s.exerciseId); if (e && s.restSec! >= 20 && s.restSec! <= 900) rests.push({ date: w.date, sec: s.restSec!, compound: e.compound, measured: s.restMeasured, exerciseId: s.exerciseId });
  }
  const tracks: Track[] = []; for (const g of groups.values()) { const { exerciseId, machineId } = g[0]!; const e = ex(exerciseId); if (e && e.pattern !== 'mobility') tracks.push(track(e, machineId ? M.get(machineId) : undefined, machineId, exposures(g, byId, exerciseId, machineId))); }
  tracks.sort((a, b) => b.last.localeCompare(a.last) || b.hist.length - a.hist.length);
  const first = sessions[0]?.date ?? today; const n = Math.floor(daysBetween(weekStart(first), weekStart(today)) / 7) + 1;
  return { today, first, sessions, byId, sets, tracks, byKey: new Map(tracks.map((t) => [t.key, t])), weeks: weeklyVolume(sets, sessions, ex, today, n), rests, events: tracks.flatMap((t) => recordEvents(t.key, t.hist)).sort((a, b) => a.date.localeCompare(b.date)), workSets };
}

/* ----------------------------------------------------------------- trends */
export { MIN_DAYS, MIN_POINTS, type Trend } from '../../../shared/engine/analytics';
/** The same verdict the coach and the suggestions give, whatever period is on screen. */
export const trendOf = (t: Pick<Track, 'pts' | 'metric'>): Trend => fit(t.pts, t.metric === 'e1rm' ? 'e1rm' : 'reps');
export const trendFrom = (x: Pick<Track, 'last'>) => addDays(x.last, -TREND_DAYS);

/* ----------------------------------------------------------------- volume */
export interface VolumeRow { muscle: Muscle; direct: number; indirect: number; /** Direct plus half of indirect, the scale the target range is written in. */ total: number }
/** Weekly average over whole weeks. The running week counts only when it is all we were asked about. */
export function averageVolume(d: Data, p: Period): { rows: VolumeRow[]; weeks: number; partial: boolean } {
  const n = p === 'week' ? 1 : p === 'month' ? 4 : p === 'quarter' ? 13 : p === 'year' ? 52 : Infinity; const full = d.weeks.slice(0, -1); const partial = p === 'week' || !full.length; const l = partial ? d.weeks.slice(-1) : full.slice(-Math.min(n, full.length));
  const rows = MUSCLES.map((muscle) => { const avg = (k: keyof MuscleVolume) => l.reduce((s, w) => s + w.volume[muscle][k], 0) / Math.max(1, l.length); const direct = avg('direct'), indirect = avg('indirect'); return { muscle, direct, indirect, total: direct + indirect / 2 }; });
  return { rows, weeks: l.length, partial };
}
/** Days a week with direct work, per muscle, over exactly `weeks` weeks from `from`. */
export function frequency(d: Data, ex: (id: string) => LibraryExercise | undefined, from: string, weeks: number): Map<Muscle, number> {
  const by = new Map<Muscle, Set<string>>(); const to = addDays(from, Math.max(1, weeks) * 7); for (const s of d.sets) { const date = d.byId.get(s.sessionId)!.date; if (date < from || date >= to) continue; for (const m of ex(s.exerciseId)?.primary ?? []) { const x = by.get(m); if (x) x.add(date); else by.set(m, new Set([date])); } }
  return new Map([...by].map(([m, s]) => [m, s.size / Math.max(1, weeks)]));
}

/* ---------------------------------------------------------------- compare */
export interface Side { from: string; to: string; workouts: number; perWeek: number; sets: number; minutes: number | null; rest: number | null; restN: number; records: number }
export function side(d: Data, from: string, to: string): Side {
  const inside = (x: string) => x >= from && x <= to; const s = d.sessions.filter((x) => inside(x.date)); const weeks = (daysBetween(from, to) + 1) / 7; const mins = s.filter((x) => x.endedAt !== null).map((x) => (x.endedAt! - x.startedAt) / 60_000).filter((m) => m > 0 && m < 480); const r = d.rests.filter((x) => inside(x.date));
  return { from, to, workouts: s.length, perWeek: s.length / weeks, sets: Math.round(s.reduce((a, x) => a + (d.workSets.get(x.id) ?? 0), 0)), minutes: mins.length ? median(mins) : null, rest: r.length >= 5 ? median(r.map((x) => x.sec)) : null, restN: r.length, records: d.events.filter((e) => inside(e.date)).length };
}
export interface Shift { track: Track; a: number; b: number; change: number }
/** Typical level (median) in each period, only where both have at least two comparable sessions on the same machine. */
export function shifts(d: Data, a: Side, b: Side): Shift[] {
  return d.tracks.flatMap((track) => { const v = (s: Side) => track.pts.filter((p) => p.date >= s.from && p.date <= s.to && !p.hollow).map((p) => p.y); const x = v(a), y = v(b); if (x.length < 2 || y.length < 2) return []; const m = median(x), n = median(y); return [{ track, a: m, b: n, change: track.metric === 'e1rm' ? (n / m - 1) * 100 : n - m }]; }).sort((p, q) => q.change - p.change);
}

/* -------------------------------------------------------------- nutrition */
export interface FoodDay { date: string; kcal: number; protein: number; /** Something that day was logged without its protein, so the sum is only a lower bound. */ vague: boolean; complete: boolean | null }
/** Only days with something logged. A day without a log is simply not here; it is never zero. */
export function foodDays(meals: Meal[], marks: Map<string, boolean>): FoodDay[] {
  const by = new Map<string, Meal[]>(); for (const m of meals) { if (!m.items.length) continue; const l = by.get(m.date); if (l) l.push(m); else by.set(m.date, [m]); }
  return [...by].map(([date, l]) => { const s = sum(l.map(mealTotal)); return { date, kcal: s.kcal, protein: s.protein, vague: l.some((m) => m.items.some((i) => macroMissing(i, 'protein'))), complete: marks.get(date) ?? null }; }).sort((a, b) => a.date.localeCompare(b.date));
}
/** Days that may enter an average: marked complete, or unmarked and over. Today is still being eaten. */
export const wholeDays = (days: FoodDay[], today: string) => days.filter((x) => x.complete ?? x.date < today);
/** Protein is averaged only over days where all of it is known. */
export const withProtein = (days: FoodDay[]) => days.filter((x) => !x.vague);
/** The target that applied on a date; past targets are not rewritten by the current one. */
export const targetOn = (targets: NutritionTarget[], date: string) => targets.filter((x) => x.from <= date).sort((a, b) => b.from.localeCompare(a.from))[0] ?? null;

/** Every change of goal after the first, for the time axes. */
export function goalChanges(log: GoalLog[]): { date: string; goals: GoalLog['goals']; bodyGoal: GoalLog['bodyGoal']; training: boolean; body: boolean }[] {
  const l = [...log].sort((a, b) => a.at - b.at); return l.flatMap((g, i) => { const p = l[i - 1]; if (!p) return []; const training = p.goals.join() !== g.goals.join(), body = p.bodyGoal !== g.bodyGoal; return training || body ? [{ date: g.date, goals: g.goals, bodyGoal: g.bodyGoal, training, body }] : []; });
}
