import { type Exercise, type L10n, MUSCLES, type Muscle, type Session, type WithId } from '../model';
import { type Exposure, L, type SetRow, addDays, daysBetween, e1rm, linreg, mean, round1, weekStart } from './util';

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

export interface Trend { status: 'insufficient' | 'up' | 'flat' | 'down'; pctPerWeek: number | null; n: number; days: number }
/** Needs ≥4 exposures over ≥14 days; a single session can never flip it. */
export function trend(hist: Exposure[]): Trend {
  const pts = [...hist].reverse().map((e) => ({ d: e.date, v: best(e)?.e1rm ?? null })).filter((p): p is { d: string; v: number } => p.v !== null).slice(-10);
  const days = pts.length ? daysBetween(pts[0]!.d, pts.at(-1)!.d) : 0;
  if (pts.length < 4 || days < 14) return { status: 'insufficient', pctPerWeek: null, n: pts.length, days };
  const { slope } = linreg(pts.map((p) => daysBetween(pts[0]!.d, p.d)), pts.map((p) => p.v));
  const pct = ((slope * 7) / mean(pts.map((p) => p.v))) * 100;
  return { status: pct > 0.25 ? 'up' : pct < -0.5 ? 'down' : 'flat', pctPerWeek: round1(pct * 10) / 10, n: pts.length, days };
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
export function isPlateau(hist: Exposure[]): boolean {
  const t = trend(hist); if (t.n < 5 || t.days < 21 || t.status === 'up' || t.status === 'insufficient') return false;
  const v = hist.map((e) => best(e)?.e1rm ?? 0); // newest first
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
