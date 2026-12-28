import type { L10n } from '../model';
import { type Exposure, L, daysBetween, floorTo } from './util';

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

const kg = (x: number) => `${Math.round(x * 100) / 100}`;

/** Full reps every planned set needs before the load goes up: 6 in 2 × 4–6, one past the top of the range elsewhere. */
export const loadThreshold = (i: Pick<LoadInput, 'sets' | 'repMin' | 'repMax'>) =>
  i.sets === 2 && i.repMin === 4 && i.repMax === 6 ? 6 : i.repMax + 1;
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
  const logged = last.sets.filter((s) => s.weight !== null);
  // An extra set after the planned ones is a bonus. A tired seventh set can't cancel what the plan earned.
  const sets = logged.slice(0, inp.sets);
  const reps = sets.map((s) => s.reps).join('/');
  const estimated = sets.some((s) => s.certainty !== 'exact');
  const weights = [...new Set(sets.map((s) => s.weight!))].sort((a, b) => a - b);
  const gap = daysBetween(last.date, inp.today);
  const base = weights.length === 1 ? weights[0]! : Math.max(...sets.filter((s) => s.reps >= repMin).map((s) => s.weight!), weights[0]!);
  /** A reduction never raises the load, and never lands on an empty bar or stack by rounding. */
  const down = (x: number) => { const v = Math.max(0, Math.min(base, floorTo(x, increment))); return v > 0 || inp.bodyweight ? v : base; };
  const out = (action: LoadAdvice['action'], weight: number, reason: L10n, target: number | null = null): LoadAdvice => ({ action, weight, estimated, reason, notes, target });

  if (inp.lowReadiness) notes.push(L('ההתאוששות היום נמוכה מהרגיל. אם הסט הראשון חלש, זה הסבר סביר ולא סימן לנסיגה.', 'Recovery is lower than usual today. A weak first set would be expected, not a sign of regression.'));
  if (estimated) notes.push(L('המשקל הקודם סומן כמשוער. כדאי לאמת אותו.', 'The previous weight is marked as an estimate – worth verifying.'));
  const lop = Math.max(0, ...sets.map((s) => s.imbalance ?? 0));
  if (lop >= 2) notes.push(L(`פער של ${lop} חזרות בין הצדדים. ההמלצה לפי הצד החלש.`, `${lop}-rep gap between sides. Advice follows the weaker side.`));

  const pain = Math.max(0, ...logged.map((s) => s.pain ?? 0));
  if (pain >= 4) return out('hold', base, L(`דווח כאב ${pain}/10 בפעם הקודמת. לא מעלים משקל; אם הכאב חוזר, להחליף תרגיל ולשקול איש מקצוע.`, `Pain ${pain}/10 was logged last time. Don’t add load; if it returns, swap the exercise and consider seeing a professional.`));

  if (gap > 28) {
    const cut = gap > 120 ? 0.8 : 0.9;
    const lighter = down(base * cut);
    if (lighter === base) return out('hold', base, L(`עברו ${gap} ימים. מתחילים באותו משקל עם פחות חזרות, ועולים שוב לפי ההרגשה.`, `${gap} days since last time. Start with the same load and fewer reps, then build back up.`), repMin);
    return out('decrease', lighter, L(`עברו ${gap} ימים. מתחילים קצת נמוך וחוזרים מהר לרמה הקודמת.`, `${gap} days since last time. Start a little lighter; strength returns quickly.`), repMax);
  }
  if (weights.length > 1) return out('hold', base, L('הסטים היו במשקלים שונים. מיישרים לאותו משקל כדי שאפשר יהיה להשוות.', 'Sets used different weights. Use one weight so results are comparable.'), repMax);

  const threshold = loadThreshold(inp);
  const beat = sets.every((s) => s.reps >= threshold && !(s.reps === repMax && s.partials > 0));
  if (beat) {
    if (sets.length < inp.sets) return out('hold', base, L(`בוצע רק ${sets.length} מתוך ${inp.sets} סטים. צריך את כולם עם לפחות ${threshold} חזרות לפני העלאה.`, `Only ${sets.length} of ${inp.sets} sets were done. All must reach ${threshold} before adding load.`), threshold);
    if (sets.some((s) => s.oneSided)) return out('hold', base, L('תועד רק צד אחד באחד הסטים. מעלים כששני הצדדים מגיעים ליעד.', 'Only one side was logged in one of the sets. Add load once both sides reach the target.'), threshold);
    if (sets.some((s) => s.technique === 'poor')) return out('hold', base, L('החזרות מספיקות, אבל הטכניקה סומנה כחלשה. מבססים ביצוע לפני העלאה.', 'Reps are there, but technique was marked poor. Own the weight before adding more.'), threshold);
    if (estimated) return { ...out('hold', base, L(`${reps}: מספיק להעלאה, אבל המשקל הקודם (${kg(base)} ק״ג) לא אומת. קודם מאשרים אותו על המכשיר.`, `${reps} would earn an increase, but last time’s load (${kg(base)} kg) isn’t verified. Confirm it on the machine first.`), threshold), verify: true };
    if (sets.some((s) => s.rom === 'reduced')) return out('hold', base, L('טווח התנועה היה חלקי. חוזרים על המשקל בטווח מלא לפני העלאה.', 'Range of motion was reduced. Repeat this load through full range first.'), threshold);
    if (inp.bodyweight && base === 0) return { ...out('increase', 0, L(`${reps}: כל הסטים השלימו לפחות ${threshold}. הזמן להוסיף משקל או לעבור לווריאציה קשה יותר.`, `${reps}: every set reached ${threshold}. Time to add load or move to a harder variation.`), threshold) };
    const next = Math.round((base + increment) * 100) / 100;
    if (!inp.bodyweight && base > 0) {
      // One fixed target, from this load and this jump alone, so that reaching it always earns the increase. Beyond 12 reps the estimate says nothing.
      const target = Math.min(13, Math.ceil(30 * ((next / base) * (1 + (repMin - 1) / 30) - 1) - 1e-9));
      // Nobody is sent past the top of the range for a coarse stack; whoever already got there still goes up.
      if (threshold === repMax && target > repMax && Math.min(...sets.map((s) => s.reps)) < target) {
        return out('hold', base, L('היעד הושג, אבל הקפיצה הבאה גדולה מדי לטווח הזה. עדיף לחפש תוספת קטנה יותר או מכונה אחרת, בלי לעבור 6 חזרות.', 'Target reached. Try a smaller increment or another machine instead of exceeding six reps.'), repMax);
      }
      if (Math.min(...sets.map((s) => s.reps)) < target) {
        return out('hold', base, L(`הקפיצה הקטנה ביותר (${kg(increment)} ק״ג) היא ${Math.round((increment / base) * 100)}% מהמשקל. קודם מגיעים ל-${target} חזרות.`, `The smallest jump (${kg(increment)} kg) is ${Math.round((increment / base) * 100)}% of the load. Reach ${target} reps first.`), target);
      }
    }
    return out('increase', next, L(`${reps} ב-${kg(base)} ק״ג: כל הסטים השלימו לפחות ${threshold} חזרות.`, `${reps} at ${kg(base)} kg: every set reached ${threshold} reps.`), repMin);
  }

  const under = (e: Exposure | undefined) => !!e && e.sets.filter((s) => s.weight !== null).length > 0 && e.sets.every((s) => s.reps < repMin) && Math.max(...e.sets.map((s) => s.weight ?? 0)) >= base;
  if (under(last) && under(known[1])) {
    const lighter = down(Math.min(base * 0.95, base - increment));
    if (lighter === base) return out('hold', base, L(`פעמיים ברצף מתחת ל-${repMin} חזרות, ואין משקל קטן יותר. אפשר לבחור וריאציה קלה יותר או טווח חזרות נמוך יותר.`, `Below ${repMin} reps twice in a row, and there is no lighter load. Consider an easier variation or a lower rep range.`), repMin);
    return out('decrease', lighter, L(`פעמיים ברצף מתחת ל-${repMin} חזרות. ירידה קטנה תחזיר לטווח.`, `Below ${repMin} reps twice in a row. A small drop puts you back in range.`), repMax);
  }
  if (under(last)) return out('hold', base, L(`${reps}: מתחת לטווח. אימון אחד לא משנה תוכנית; מנסים שוב.`, `${reps}: under the range. One session changes nothing; try again.`), repMin);
  if (sets.some((s) => s.partials > 0) && sets.every((s) => s.reps >= repMax)) return out('hold', base, L(`${reps} עם חזרות חלקיות. כדי לאמת ביצוע נקי חוזרים על ${threshold} חזרות מלאות בכל סט.`, `${reps} plus partials. Repeat clean sets of ${threshold} full reps in every set.`), threshold);
  const lowest = Math.min(...sets.map((s) => s.reps));
  return out('hold', base, L(`${reps} ב-${kg(base)} ק״ג. מעלים כשכל הסטים מגיעים ל-${threshold} חזרות מלאות.`, `${reps} at ${kg(base)} kg. Add load once every set reaches ${threshold} full reps.`), Math.min(lowest + 1, threshold));
}
