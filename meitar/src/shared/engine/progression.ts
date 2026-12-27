import type { L10n } from '../model';
import { type Exposure, L, daysBetween, e1rm, floorTo, repsAt, round1 } from './util';

export interface LoadAdvice {
  action: 'increase' | 'hold' | 'decrease' | 'calibrate';
  weight: number | null;
  /** Based on logged-but-uncertain data. */
  estimated: boolean;
  reason: L10n;
  notes: L10n[];
  /** Rep target for the next session, when holding. */
  target: number | null;
  /** An increase is due as soon as the previous load is confirmed. */
  verify?: boolean;
}
export interface LoadInput {
  repMin: number; repMax: number; sets: number;
  history: Exposure[]; // newest first, same exercise & machine, excluding the running session
  increment: number;
  today: string;
  /** Poor sleep / low readiness never changes the load by itself, it only adds context. */
  lowReadiness?: boolean;
  bodyweight?: boolean;
}

const kg = (x: number) => `${round1(x)}`;
const reps = (e: Exposure) => e.sets.map((s) => s.reps).join('/');

/**
 * Flexible double progression.
 * Load goes up only when EVERY planned set beat the top of the range with acceptable technique:
 * in 4–6, 6/6 holds, 7/5 holds, 7/7 goes up.
 */
export function adviseLoad(inp: LoadInput): LoadAdvice {
  const { repMin, repMax, increment } = inp;
  const notes: L10n[] = [];
  const known = inp.history.filter((e) => e.sets.some((s) => s.weight !== null));
  const last = known[0];
  if (!last) {
    const hasReps = inp.history.length > 0;
    return { action: 'calibrate', weight: null, estimated: false, target: repMin, notes,
      reason: hasReps
        ? L('המשקל באימון הקודם לא תועד, אז אין על מה לבסס המלצה. בוחרים משקל שמאפשר את הטווח.', 'Last time’s weight wasn’t recorded, so there is nothing to base a suggestion on. Pick a load that fits the range.')
        : L('פעם ראשונה כאן. עולים בהדרגה עד משקל שמאפשר את טווח החזרות בטכניקה טובה.', 'First time here. Ramp up to a load that fits the rep range with good technique.') };
  }
  const sets = last.sets.filter((s) => s.weight !== null);
  const estimated = sets.some((s) => s.certainty !== 'exact');
  const weights = [...new Set(sets.map((s) => s.weight!))].sort((a, b) => a - b);
  const gap = daysBetween(last.date, inp.today);
  const base = weights.length === 1 ? weights[0]! : Math.max(...sets.filter((s) => s.reps >= repMin).map((s) => s.weight!), weights[0]!);
  const out = (action: LoadAdvice['action'], weight: number, reason: L10n, target: number | null = null): LoadAdvice => ({ action, weight, estimated, reason, notes, target });

  if (inp.lowReadiness) notes.push(L('ההתאוששות היום נמוכה מהרגיל. אם הסט הראשון חלש, זה הסבר סביר ולא סימן לנסיגה.', 'Recovery is lower than usual today. A weak first set would be expected, not a sign of regression.'));
  if (estimated) notes.push(L('המשקל הקודם סומן כמשוער. כדאי לאמת אותו.', 'The previous weight is marked as an estimate – worth verifying.'));
  const lop = Math.max(0, ...sets.map((s) => s.imbalance ?? 0));
  if (lop >= 2) notes.push(L(`פער של ${lop} חזרות בין הצדדים. ההמלצה לפי הצד החלש.`, `${lop}-rep gap between sides. Advice follows the weaker side.`));

  const pain = Math.max(0, ...sets.map((s) => s.pain ?? 0));
  if (pain >= 4) return out('hold', base, L(`דווח כאב ${pain}/10 בפעם הקודמת. לא מעלים משקל; אם הכאב חוזר, להחליף תרגיל ולשקול איש מקצוע.`, `Pain ${pain}/10 was logged last time. Don’t add load; if it returns, swap the exercise and consider seeing a professional.`));

  if (gap > 28) {
    const cut = gap > 120 ? 0.8 : 0.9;
    return out('decrease', Math.max(increment, floorTo(base * cut, increment)), L(`עברו ${gap} ימים. מתחילים קצת נמוך וחוזרים מהר לרמה הקודמת.`, `${gap} days since last time. Start a little lighter; strength returns quickly.`), repMax);
  }
  if (weights.length > 1) return out('hold', base, L('הסטים היו במשקלים שונים. מיישרים לאותו משקל כדי שאפשר יהיה להשוות.', 'Sets used different weights. Use one weight so results are comparable.'), repMax);

  const beat = sets.every((s) => s.reps > repMax);
  if (beat) {
    if (sets.length < inp.sets) return out('hold', base, L(`בוצע רק ${sets.length} מתוך ${inp.sets} סטים. צריך את כולם מעל ${repMax} לפני העלאה.`, `Only ${sets.length} of ${inp.sets} sets were done. All must beat ${repMax} before adding load.`), repMax + 1);
    if (sets.some((s) => s.oneSided)) return out('hold', base, L('תועד רק צד אחד באחד הסטים. מעלים כששני הצדדים עוברים את הטווח.', 'Only one side was logged in one of the sets. Add load once both sides beat the range.'), repMax + 1);
    if (sets.some((s) => s.technique === 'poor')) return out('hold', base, L('החזרות מספיקות, אבל הטכניקה סומנה כחלשה. מבססים ביצוע לפני העלאה.', 'Reps are there, but technique was marked poor. Own the weight before adding more.'), repMax + 1);
    if (estimated) return { ...out('hold', base, L(`${reps(last)}: מספיק להעלאה, אבל המשקל הקודם (${kg(base)} ק״ג) לא אומת. קודם מאשרים אותו על המכשיר.`, `${reps(last)} would earn an increase, but last time’s load (${kg(base)} kg) isn’t verified. Confirm it on the machine first.`), repMax + 1), verify: true };
    if (sets.some((s) => s.rom === 'reduced')) return out('hold', base, L('טווח התנועה היה חלקי. חוזרים על המשקל בטווח מלא לפני העלאה.', 'Range of motion was reduced. Repeat this load through full range first.'), repMax + 1);
    if (inp.bodyweight && base === 0) return { ...out('increase', 0, L(`${reps(last)}: כל הסטים עברו ${repMax}. הזמן להוסיף משקל או לעבור לווריאציה קשה יותר.`, `${reps(last)}: every set beat ${repMax}. Time to add load or move to a harder variation.`), repMax + 1) };
    const next = Math.round((base + increment) * 100) / 100;
    const worst = Math.min(...sets.map((s) => s.reps));
    const est = e1rm(base, worst);
    if (!inp.bodyweight && est !== null && base > 0) {
      const predicted = repsAt(est, next);
      if (predicted < repMin - 1) {
        const target = worst + 2;
        return out('hold', base, L(`הקפיצה הקטנה ביותר (${kg(increment)} ק״ג) היא ${Math.round((increment / base) * 100)}% מהמשקל. קודם מגיעים ל-${target} חזרות.`, `The smallest jump (${kg(increment)} kg) is ${Math.round((increment / base) * 100)}% of the load. Reach ${target} reps first.`), target);
      }
    }
    return out('increase', next, L(`${reps(last)} ב-${kg(base)} ק״ג: כל הסטים עברו ${repMax} חזרות.`, `${reps(last)} at ${kg(base)} kg: every set beat ${repMax} reps.`), repMin);
  }

  const under = (e: Exposure | undefined) => !!e && e.sets.filter((s) => s.weight !== null).length > 0 && e.sets.every((s) => s.reps < repMin) && Math.max(...e.sets.map((s) => s.weight ?? 0)) >= base;
  if (under(last) && under(known[1])) {
    return out('decrease', Math.max(increment, floorTo(Math.min(base * 0.95, base - increment), increment)), L(`פעמיים ברצף מתחת ל-${repMin} חזרות. ירידה קטנה תחזיר לטווח.`, `Below ${repMin} reps twice in a row. A small drop puts you back in range.`), repMax);
  }
  if (under(last)) return out('hold', base, L(`${reps(last)}: מתחת לטווח. אימון אחד לא משנה תוכנית; מנסים שוב.`, `${reps(last)}: under the range. One session changes nothing; try again.`), repMin);
  if (sets.some((s) => s.partials > 0) && sets.every((s) => s.reps >= repMax)) return out('hold', base, L(`${reps(last)} עם חזרות חלקיות. החלקיות נשמרות, אבל להעלאה צריך ${repMax + 1} חזרות מלאות בכל סט.`, `${reps(last)} plus partials. Partials are kept on record, but adding load takes ${repMax + 1} full reps in every set.`), repMax + 1);
  const lowest = Math.min(...sets.map((s) => s.reps));
  return out('hold', base, L(`${reps(last)} ב-${kg(base)} ק״ג. מעלים כשכל הסטים עוברים ${repMax}.`, `${reps(last)} at ${kg(base)} kg. Add load once every set beats ${repMax}.`), Math.min(lowest + 1, repMax + 1));
}
