import type { L10n, SetLog, WithId } from '../model';

export const L = (he: string, en: string): L10n => ({ he, en });
export const DAY = 86_400_000;
export type SetRow = WithId<SetLog>;

export const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
export const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y); const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const round1 = (x: number) => Math.round(x * 10) / 10;
export const roundTo = (x: number, step: number) => Math.round((Math.round(x / step) * step) * 100) / 100;
/** The small tolerance keeps a stored 43.09 kg (95 lb) on the 95 lb step instead of dropping it to 90. */
export const floorTo = (x: number, step: number) => Math.round((Math.floor(x / step + 0.01) * step) * 100) / 100;
const LB = 0.45359237;
/** The same plate jump on pound equipment: 2.5 kg is a 5 lb step there, not 5.5. A step that was entered in pounds is kept. */
export const stepIn = (kg: number, units: 'kg' | 'lb') => {
  if (units === 'kg') return kg;
  const half = (kg / LB) * 2; if (Math.abs(half - Math.round(half)) < 0.015) return (Math.round(half) / 2) * LB;
  return (kg <= 0.6 ? 1 : kg <= 1.6 ? 2.5 : Math.max(5, Math.round((kg * 2) / 5) * 5)) * LB;
};

/** Local calendar date (never UTC – a 00:30 workout belongs to that night). */
export const toDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const fromDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y!, m! - 1, d!).getTime(); };
export const addDays = (s: string, n: number) => { const [y, m, d] = s.split('-').map(Number); return toDate(new Date(y!, m! - 1, d! + n).getTime()); };
export const daysBetween = (a: string, b: string) => Math.round((fromDate(b) - fromDate(a)) / DAY);
/** Sunday-based week start, as used in Israel. */
export const weekStart = (s: string) => addDays(s, -new Date(fromDate(s)).getDay());

/** Epley. Beyond ~12 reps the estimate is too loose to be used, so return null. */
export const e1rm = (weight: number, reps: number) => (reps < 1 || reps > 12 || weight <= 0 ? null : reps === 1 ? weight : weight * (1 + reps / 30));
export const repsAt = (oneRm: number, weight: number) => 30 * (oneRm / weight - 1);

export function linreg(x: number[], y: number[]) {
  const n = x.length; const mx = mean(x); const my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i]! - mx) * (y[i]! - my); sxx += (x[i]! - mx) ** 2; syy += (y[i]! - my) ** 2; }
  const slope = sxx ? sxy / sxx : 0;
  return { slope, intercept: my - slope * mx, r2: sxx && syy ? (sxy * sxy) / (sxx * syy) : 0 };
}

/** Spearman rank correlation. */
export function spearman(x: number[], y: number[]) {
  const rank = (a: number[]) => {
    const idx = a.map((v, i) => [v, i] as const).sort((p, q) => p[0] - q[0]); const r = new Array<number>(a.length);
    for (let i = 0; i < idx.length;) { let j = i; while (j < idx.length && idx[j]![0] === idx[i]![0]) j++; for (let k = i; k < j; k++) r[idx[k]![1]] = (i + j - 1) / 2; i = j; }
    return r;
  };
  const rx = rank(x), ry = rank(y), mx = mean(rx), my = mean(ry);
  let a = 0, b = 0, c = 0;
  rx.forEach((v, i) => { a += (v - mx) * (ry[i]! - my); b += (v - mx) ** 2; c += (ry[i]! - my) ** 2; });
  return b && c ? a / Math.sqrt(b * c) : 0;
}

/** One effective work set: bilateral, or a left/right pair judged by its weaker side. */
export interface WorkSet { weight: number | null; reps: number; ids: string[]; technique: SetLog['technique']; rom: SetLog['rom']; pain: number | null; certainty: SetLog['certainty']; restSec: number | null; order: number; imbalance: number | null; partials: number; failure: boolean; rir: number | null; oneSided: boolean }

const one = (s: SetRow): WorkSet => ({ weight: s.weight, reps: s.reps, ids: [s.id], technique: s.technique, rom: s.rom, pain: s.pain, certainty: s.certainty, restSec: s.restSec, order: s.order, imbalance: null, partials: s.partials, failure: s.failure, rir: s.rir, oneSided: s.side !== 'both' });
const worst = <T,>(order: T[], a: T, b: T) => (order.indexOf(a) >= order.indexOf(b) ? a : b);

export function pairSets(sets: SetRow[]): WorkSet[] {
  const work = sets.filter((s) => s.kind === 'work').sort((a, b) => a.order - b.order);
  const both = work.filter((s) => s.side === 'both').map(one);
  const l = work.filter((s) => s.side === 'left'), r = work.filter((s) => s.side === 'right');
  for (let i = 0; i < Math.max(l.length, r.length); i++) {
    const a = l[i] && one(l[i]!), b = r[i] && one(r[i]!);
    if (!a || !b) { both.push((a ?? b)!); continue; }
    const weak = a.reps <= b.reps ? a : b;
    both.push({
      ...weak, oneSided: false, ids: [...a.ids, ...b.ids], weight: a.weight === null || b.weight === null ? null : Math.min(a.weight, b.weight),
      technique: worst([null, 'good', 'ok', 'poor'], a.technique, b.technique), rom: worst([null, 'full', 'reduced'], a.rom, b.rom),
      pain: a.pain === null && b.pain === null ? null : Math.max(a.pain ?? 0, b.pain ?? 0),
      certainty: worst(['exact', 'estimated', 'unverified'], a.certainty, b.certainty), restSec: weak.restSec ?? a.restSec ?? b.restSec, order: Math.min(a.order, b.order), imbalance: Math.abs(a.reps - b.reps),
    });
  }
  return both.sort((x, y) => x.order - y.order);
}

/** All work done for one exercise on one machine in one session. */
export interface Exposure { sessionId: string; date: string; at: number; sets: WorkSet[]; position: number }
