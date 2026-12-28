import type { Exercise } from '../model';
import type { Prescription } from './defaults';
import { type SetRow, clamp, median, pairSets } from './util';

const BIG = new Set(['quads', 'hamstrings', 'glutes', 'lats', 'upper_back', 'chest', 'chest_upper']);

export interface RestLearning { n: number; short: { rest: number; drop: number } | null; long: { rest: number; drop: number } | null; suggest: number | null }

/** Compares rep drop-off after shorter vs longer rests between equal-weight sets of the same exercise. Association only. */
export function learnRest(sets: SetRow[]): RestLearning {
  const groups = new Map<string, SetRow[]>();
  for (const s of sets) { if (s.kind !== 'work') continue; const k = `${s.sessionId}|${s.itemId}`; const g = groups.get(k); if (g) g.push(s); else groups.set(k, [s]); }
  const pairs: { rest: number; drop: number }[] = [];
  for (const g of groups.values()) {
    const w = pairSets(g);
    for (let i = 1; i < w.length; i++) {
      const a = w[i - 1]!, b = w[i]!;
      if (a.weight !== null && a.weight === b.weight && b.restSec !== null && b.restSec >= 20 && b.restSec <= 900 && a.reps > 0) pairs.push({ rest: b.restSec, drop: (a.reps - b.reps) / a.reps });
    }
  }
  const none = { n: pairs.length, short: null, long: null, suggest: null };
  if (pairs.length < 12) return none;
  pairs.sort((a, b) => a.rest - b.rest);
  const h = pairs.length >> 1; const lo = pairs.slice(0, h), hi = pairs.slice(-h);
  const short = { rest: median(lo.map((p) => p.rest)), drop: median(lo.map((p) => p.drop)) };
  const long = { rest: median(hi.map((p) => p.rest)), drop: median(hi.map((p) => p.drop)) };
  if (long.rest - short.rest < 30) return none; // no real contrast to learn from
  return { n: pairs.length, short, long, suggest: short.drop - long.drop >= 0.08 ? long.rest : long.drop >= short.drop ? short.rest : null };
}

export function recommendRest(p: Prescription, ex: Pick<Exercise, 'compound' | 'primary'>, last: { failure: boolean; rir: number | null } | null, learned: RestLearning | null, fixed: number | null): number {
  if (fixed !== null) return fixed;
  let s = ex.compound ? p.restCompound : p.restIsolation;
  if (ex.compound && !ex.primary.some((m) => BIG.has(m))) s -= 30;
  if (last?.failure || last?.rir === 0) s += 30;
  if (learned?.suggest) s = (s + learned.suggest) / 2; // move halfway, evidence is observational
  return clamp(Math.round(s / 15) * 15, 45, 300);
}
