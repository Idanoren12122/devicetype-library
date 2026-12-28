import type { LibraryExercise, Muscle } from '../model';

const CHEST: Muscle[] = ['chest', 'chest_upper']; const BACK: Muscle[] = ['lats', 'upper_back'];
type Ex = Pick<LibraryExercise, 'primary' | 'compound' | 'pattern'>;
/** Two chest exercises, or two back exercises, count as the same muscle even when the emphasis differs. */
const area = (e: Ex): string => (CHEST.includes(e.primary[0]!) ? 'chest' : BACK.includes(e.primary[0]!) ? 'back' : e.primary[0]!);

/** The rule fits days that train both chest and back and have no muscle the person put first. */
export const alternates = (list: Ex[], priority: ReadonlySet<Muscle>) => priority.size === 0 && list.some((e) => area(e) === 'chest') && list.some((e) => area(e) === 'back');

/**
 * Upper-body and full-body days without a priority muscle: chest and back open the workout and take turns while both remain,
 * then the rest follows, compound before isolation, keeping two exercises for one muscle apart when something else can go between.
 * Order only: the same exercises come back, none added or dropped.
 */
export function orderDay<T>(items: T[], of: (x: T) => Ex, o: { priority: ReadonlySet<Muscle>; compoundFirst: boolean }): T[] {
  if (!alternates(items.map(of), o.priority)) return items;
  // Mobility work at the start is the warm-up, and stays there.
  const lead = items.findIndex((x) => of(x).pattern !== 'mobility'); if (lead > 0) return [...items.slice(0, lead), ...orderDay(items.slice(lead), of, o)];
  const tier = (x: T) => { const e = of(x); return (o.compoundFirst && !e.compound ? 1 : 0) + (e.pattern.startsWith('trunk') ? 2 : 0); };
  const byTier = (l: T[]) => l.map((x, i) => ({ x, i })).sort((a, b) => tier(a.x) - tier(b.x) || a.i - b.i).map((v) => v.x);
  const at = (x: T) => area(of(x)); const groups = { chest: byTier(items.filter((x) => at(x) === 'chest')), back: byTier(items.filter((x) => at(x) === 'back')) };
  // The side with more compound lifts opens, so its last one doesn't end up behind an isolation exercise.
  const heavy = (l: T[]) => l.filter((x) => of(x).compound).length; const first = items.find((x) => at(x) === 'chest' || at(x) === 'back')!;
  let turn: 'chest' | 'back' = heavy(groups.chest) === heavy(groups.back) ? (at(first) as 'chest' | 'back') : heavy(groups.chest) > heavy(groups.back) ? 'chest' : 'back';
  const out: T[] = [];
  while (groups.chest.length && groups.back.length) { out.push(groups[turn].shift()!); turn = turn === 'chest' ? 'back' : 'chest'; }
  // One side is done. The other closes the turn right away, unless that is an isolation exercise and heavier work is still waiting.
  if (groups[turn].length && (out.length === 1 || !o.compoundFirst || of(groups[turn][0]!).compound)) out.push(groups[turn].shift()!);
  const rest = byTier([...groups.chest, ...groups.back, ...items.filter((x) => at(x) !== 'chest' && at(x) !== 'back')]);
  while (rest.length) {
    const last = out.length ? at(out.at(-1)!) : ''; const free = rest.filter((x) => at(x) !== last); const count = (a: string) => rest.filter((x) => at(x) === a).length;
    // A muscle with more than half of what is left has to go now, or its exercises would pile up at the end.
    const next = free.find((x) => count(at(x)) * 2 > rest.length) ?? free[0] ?? rest[0]!;
    rest.splice(rest.indexOf(next), 1); out.push(next);
  }
  return out;
}
