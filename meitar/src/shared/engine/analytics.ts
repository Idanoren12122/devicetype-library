import { type Exercise, type L10n, MUSCLES, type Muscle, type Session, type WithId } from '../model';
import { type Exposure, L, type SetRow, type WorkSet, addDays, daysBetween, e1rm, linreg, mean, round1, weekStart } from './util';

export type Lookup = (exerciseId: string) => Exercise | undefined;

/** Best comparable set of an exposure, by estimated 1RM; falls back to reps for bodyweight or high-rep work. */
export function best(e: Exposure): { weight: number | null; reps: number; e1rm: number | null } | null {
  let b: { weight: number | null; reps: number; e1rm: number | null } | null = null;
  for (const s of e.sets) {
    const r = s.weight === null ? null : e1rm(s.weight, s.reps);
    if (!b || (r ?? 0) > (b.e1rm ?? 0) || ((r ?? 0) === (b.e1rm ?? 0) && ((s.weight ?? 0) > (b.weight ?? 0) || ((s.weight ?? 0) === (b.weight ?? 0) && s.reps > b.reps)))) b = { weight: s.weight, reps: s.reps, e1rm: r };
  }
  return b;
}

export interface Records { heaviest: { weight: number; reps: number; date: string } | null; bestE1rm: { value: number; weight: number; reps: number; date: string } | null; repsAt: Map<number, { reps: number; date: string }> }
export function records(hist: Exposure[]): Records {
  const out: Records = { heaviest: null, bestE1rm: null, repsAt: new Map() };
  for (const e of [...hist].reverse()) for (const s of e.sets) {
    if (s.weight === null || s.certainty !== 'exact' || s.reps < 1) continue; // estimates never become records
    if (!out.heaviest || s.weight > out.heaviest.weight || (s.weight === out.heaviest.weight && s.reps > out.heaviest.reps)) out.heaviest = { weight: s.weight, reps: s.reps, date: e.date };
    const v = e1rm(s.weight, s.reps);
    if (v !== null && (!out.bestE1rm || v > out.bestE1rm.value + 1e-9)) out.bestE1rm = { value: v, weight: s.weight, reps: s.reps, date: e.date };
    const r = out.repsAt.get(s.weight); if (!r || s.reps > r.reps) out.repsAt.set(s.weight, { reps: s.reps, date: e.date });
  }
  return out;
}

export interface Point { date: string; at: number; sessionId: string; y: number; set: WorkSet; /** The load or the reps were not confirmed. */ hollow: boolean }
const mode = (a: (number | null)[]) => { const c = new Map<number | null, number>(); for (const x of a) c.set(x, (c.get(x) ?? 0) + 1); return [...c].sort((p, q) => q[1] - p[1])[0]?.[0] ?? null; };
/** One comparable number per session, oldest first: estimated 1RM, or reps at the usual load when a load says nothing (bodyweight, holds, very high reps). */
export function series(all: Exposure[], byReps = false): { metric: 'e1rm' | 'reps'; atLoad: number | null; pts: Point[] } {
  // Fewer reps at a load nobody wrote down may well be a heavier set, so those sessions can't be compared.
  const hist = byReps ? all : all.filter((e) => e.sets.some((s) => s.weight !== null));
  const top = hist.map((e) => { const b = best(e); return { e, s: b ? (e.sets.find((s) => s.weight === b.weight && s.reps === b.reps) ?? null) : null }; }); const strong = top.filter((x) => x.s && x.s.weight !== null && e1rm(x.s.weight, x.s.reps) !== null).length;
  const metric = !byReps && strong > 0 && strong >= top.length * 0.6 ? 'e1rm' : 'reps';
  // Reps mean something only at the same load, so sessions at another load are left out rather than mixed in.
  const atLoad = metric === 'e1rm' ? null : mode(top.slice(0, 3).map((x) => x.s?.weight ?? null)); const pts: Point[] = [];
  for (const { e, s } of top) {
    const c = metric === 'e1rm' ? s : (e.sets.filter((x) => x.weight === atLoad).sort((a, b) => b.reps - a.reps)[0] ?? null); if (!c) continue;
    const y = metric === 'e1rm' ? (c.weight === null ? null : e1rm(c.weight, c.reps)) : c.reps; if (y === null) continue;
    pts.push({ date: e.date, at: e.at, sessionId: e.sessionId, y, set: c, hollow: c.certainty !== 'exact' });
  }
  return { metric, atLoad, pts: pts.reverse() };
}

export interface Trend { status: 'insufficient' | 'up' | 'flat' | 'down'; /** Change along the fitted line, % for estimated 1RM and reps or seconds otherwise. */ change: number; pctPerWeek: number | null; n: number; days: number }
export const MIN_POINTS = 4, MIN_DAYS = 14, TREND_DAYS = 90;
/** Student’s t for n − 2 degrees of freedom, starting at three sessions. */
const T95 = [12.7, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23];
/**
 * The one verdict every screen, suggestion and coach answer uses: the last 90 days up to the latest session.
 * Up or down only when the slope stands out from the session-to-session scatter (95%, stricter when there are few sessions) and is worth at least one rep.
 */
export function fit(all: { date: string; y: number }[], metric: 'e1rm' | 'reps'): Trend {
  const last = all.at(-1)?.date; const p = last ? all.filter((x) => x.date >= addDays(last, -TREND_DAYS)) : []; const n = p.length; const days = n ? daysBetween(p[0]!.date, last!) : 0;
  if (n < MIN_POINTS || days < MIN_DAYS) return { status: 'insufficient', change: 0, pctPerWeek: null, n, days };
  const x = p.map((q) => daysBetween(p[0]!.date, q.date)), y = p.map((q) => q.y); const { slope, intercept } = linreg(x, y); const mx = mean(x), my = mean(y);
  const sse = x.reduce((s, v, i) => s + (y[i]! - intercept - slope * v) ** 2, 0); const se = Math.sqrt(sse / (n - 2) / x.reduce((s, v) => s + (v - mx) ** 2, 0));
  const total = slope * days; const rel = my ? (total / my) * 100 : 0; const clear = Math.abs(slope) >= (T95[n - 3] ?? 2.1) * se;
  // One rep moves an estimated max by about 2.5%, so anything smaller is not called a change.
  const size = metric === 'e1rm' ? rel / 2.5 : total;
  return { status: clear && size >= 1 ? 'up' : clear && size <= -1 ? 'down' : 'flat', change: metric === 'e1rm' ? rel : total, pctPerWeek: my ? round1(((slope * 7) / my) * 100) : 0, n, days };
}
export const trend = (hist: Exposure[], byReps = false): Trend => { const s = series(hist, byReps); return fit(s.pts, s.metric); };
/** The machine in use now: the one behind most of the last three sessions of the exercise, the latest when they all differ. */
export function current<T extends { hist: Exposure[] }>(groups: T[]): T | undefined {
  const last = groups.flatMap((g) => g.hist.slice(0, 3).map((h) => ({ g, at: h.at }))).sort((a, b) => b.at - a.at).slice(0, 3); const n = (g: T) => last.filter((x) => x.g === g).length;
  return last.length ? last.reduce((a, b) => (n(b.g) > n(a.g) ? b : a)).g : groups[0];
}

export interface MuscleVolume { direct: number; indirect: number }
/** Work sets only. Direct = 1; indirect counts are kept apart and shown apart. A left+right pair is one set. */
export function volume(sets: SetRow[], lookup: Lookup): Record<Muscle, MuscleVolume> {
  const out = Object.fromEntries(MUSCLES.map((m) => [m, { direct: 0, indirect: 0 }])) as Record<Muscle, MuscleVolume>;
  for (const s of sets) {
    if (s.kind !== 'work') continue;
    const ex = lookup(s.exerciseId); if (!ex || ex.pattern === 'mobility') continue;
    const k = s.side === 'both' ? 1 : 0.5;
    for (const m of ex.primary) out[m].direct += k;
    for (const m of ex.secondary) out[m].indirect += k;
  }
  return out;
}
export const fractional = (v: MuscleVolume) => v.direct + v.indirect * 0.5;

export interface WeekVolume { week: string; volume: Record<Muscle, MuscleVolume>; sessions: number }
export function weeklyVolume(sets: SetRow[], sessions: WithId<Session>[], lookup: Lookup, today: string, weeks: number): WeekVolume[] {
  const start = addDays(weekStart(today), -7 * (weeks - 1));
  const dateOf = new Map(sessions.map((s) => [s.id, s.date]));
  const by = new Map<string, SetRow[]>();
  for (const s of sets) { const d = dateOf.get(s.sessionId); if (!d || d < start || d > today) continue; const w = weekStart(d); const g = by.get(w); if (g) g.push(s); else by.set(w, [s]); }
  return Array.from({ length: weeks }, (_, i) => {
    const week = addDays(start, i * 7); const list = by.get(week) ?? [];
    return { week, volume: volume(list, lookup), sessions: new Set(list.map((s) => s.sessionId)).size };
  });
}

export function lastTrained(sets: SetRow[], sessions: Map<string, WithId<Session>>, lookup: Lookup): Partial<Record<Muscle, number>> {
  const out: Partial<Record<Muscle, number>> = {};
  for (const s of sets) {
    if (s.kind !== 'work') continue;
    const at = sessions.get(s.sessionId)?.startedAt ?? s.at;
    const ex = lookup(s.exerciseId); if (!ex || ex.pattern === 'mobility') continue;
    for (const m of ex.primary) if (at > (out[m] ?? 0)) out[m] = at;
  }
  return out;
}

export interface Hypothesis { key: string; title: L10n; detail: L10n; support: 'supported' | 'not_supported' | 'unknown' }
export interface PlateauInput {
  history: Exposure[]; repMin: number; repMax: number; recommendedRest: number; weeklySets: number | null; range: [number, number];
  avgSleepMin: number | null; sleepN: number; avgFatigue: number | null;
}
export function isPlateau(hist: Exposure[], byReps = false): boolean {
  const s = series(hist, byReps); const t = fit(s.pts, s.metric); if (t.n < 5 || t.days < 21 || t.status === 'up') return false;
  const v = s.pts.map((p) => p.y).reverse(); // newest first
  return Math.max(...v.slice(0, 3)) <= Math.max(...v.slice(3)) * 1.005;
}
/** Every explanation is tested against the user's own data and says so when it can't be. */
export function explainPlateau(i: PlateauInput): Hypothesis[] {
  const recent = i.history.slice(0, 5); const sets = recent.flatMap((e) => e.sets); const out: Hypothesis[] = [];
  const add = (key: string, title: L10n, ok: boolean | null, yes: L10n, no: L10n, unk = L('אין מספיק נתונים כדי לבדוק.', 'Not enough data to check.')) =>
    out.push({ key, title, support: ok === null ? 'unknown' : ok ? 'supported' : 'not_supported', detail: ok === null ? unk : ok ? yes : no });
  const low = sets.filter((s) => s.reps < i.repMin).length / Math.max(1, sets.length);
  add('load', L('המשקל כבד מדי לטווח', 'Load too heavy for the range'), sets.length ? low >= 0.4 : null,
    L(`${Math.round(low * 100)}% מהסטים האחרונים היו מתחת ל-${i.repMin} חזרות.`, `${Math.round(low * 100)}% of recent sets fell below ${i.repMin} reps.`), L('רוב הסטים בטווח המתוכנן.', 'Most sets are inside the planned range.'));
  const rests = sets.map((s) => s.restSec).filter((r): r is number => r !== null); const r = Math.round(mean(rests));
  add('rest', L('מנוחה קצרה', 'Short rest'), rests.length >= 4 ? r < i.recommendedRest * 0.75 : null,
    L(`מנוחה ממוצעת ${r} שניות, מול ${i.recommendedRest} מומלצות.`, `Average rest ${r}s vs ${i.recommendedRest}s suggested.`), L(`מנוחה ממוצעת ${r} שניות, סבירה.`, `Average rest ${r}s, reasonable.`));
  add('recovery', L('התאוששות', 'Recovery'), i.sleepN >= 7 && i.avgSleepMin !== null ? i.avgSleepMin < 390 || (i.avgFatigue ?? 0) >= 4 : null,
    L(`שינה ממוצעת ${round1((i.avgSleepMin ?? 0) / 60)} שעות${(i.avgFatigue ?? 0) >= 4 ? ' ועייפות גבוהה' : ''}.`, `Average sleep ${round1((i.avgSleepMin ?? 0) / 60)}h${(i.avgFatigue ?? 0) >= 4 ? ' with high fatigue' : ''}.`), L(`שינה ממוצעת ${round1((i.avgSleepMin ?? 0) / 60)} שעות.`, `Average sleep ${round1((i.avgSleepMin ?? 0) / 60)}h.`));
  const tech = sets.map((s) => s.technique).filter(Boolean);
  add('technique', L('טכניקה או טווח משתנים', 'Changing technique or range'), tech.length >= 4 ? tech.filter((t) => t !== 'good').length / tech.length >= 0.4 || sets.some((s) => s.rom === 'reduced') : null,
    L('חלק ניכר מהסטים סומן בטכניקה לא נקייה או בטווח חלקי.', 'Many sets were marked with imperfect technique or reduced range.'), L('הטכניקה סומנה יציבה.', 'Technique was marked as stable.'));
  add('volume_low', L('נפח נמוך', 'Low volume'), i.weeklySets === null ? null : i.weeklySets < i.range[0],
    L(`כ-${round1(i.weeklySets ?? 0)} סטים בשבוע לשריר. בטווח ${i.range[0]}–${i.range[1]} ייתכן שיפור.`, `About ${round1(i.weeklySets ?? 0)} weekly sets for this muscle; ${i.range[0]}–${i.range[1]} may do better.`), L(`כ-${round1(i.weeklySets ?? 0)} סטים בשבוע, בטווח.`, `About ${round1(i.weeklySets ?? 0)} weekly sets, within range.`));
  add('volume_high', L('נפח גבוה', 'High volume'), i.weeklySets === null ? null : i.weeklySets > i.range[1],
    L(`כ-${round1(i.weeklySets ?? 0)} סטים בשבוע, מעל הטווח המקובל.`, `About ${round1(i.weeklySets ?? 0)} weekly sets, above the usual range.`), L('לא מעל הטווח המקובל.', 'Not above the usual range.'));
  const pos = new Set(recent.map((e) => e.position));
  add('order', L('מיקום משתנה באימון', 'Changing exercise order'), recent.length >= 4 ? pos.size >= 3 : null,
    L('התרגיל בוצע במקומות שונים באימון, ולכן ההשוואה פחות נקייה.', 'It was done at different points in the session, which blurs comparison.'), L('המיקום באימון יציב.', 'Order was consistent.'));
  add('noise', L('תנודה רגילה', 'Normal fluctuation'), i.history.length < 8 ? true : null,
    L(`יש ${i.history.length} אימונים להשוואה. אצל מתקדמים שינוי אמיתי יכול לקחת שבועות.`, `${i.history.length} comparable sessions. For trained lifters real change can take weeks.`), L('', ''), L('אי אפשר לשלול.', 'Can’t be ruled out.'));
  const o = { supported: 0, unknown: 1, not_supported: 2 }; return out.sort((a, b) => o[a.support] - o[b.support]);
}
