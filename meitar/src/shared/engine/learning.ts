import type { L10n } from '../model';
import { type Exposure, L, linreg, mean, daysBetween, round1 } from './util';
import { best } from './analytics';
import type { RestLearning } from './rest';

export interface Insight { key: string; title: L10n; text: L10n; n: number; ready: boolean }

/** Progress rate per rep zone; needs ≥3 exercises per zone with ≥5 exposures each before comparing. */
export function repZoneInsight(byExercise: Exposure[][]): Insight {
  const zones = new Map<string, number[]>();
  for (const h of byExercise) {
    const pts = [...h].reverse().map((e) => ({ d: e.date, b: best(e) })).filter((p) => p.b?.e1rm); if (pts.length < 5) continue;
    const reps = mean(pts.map((p) => p.b!.reps)); const z = reps <= 6 ? '1–6' : reps <= 10 ? '7–10' : '11+';
    const { slope } = linreg(pts.map((p) => daysBetween(pts[0]!.d, p.d)), pts.map((p) => p.b!.e1rm!)); const r = ((slope * 28) / mean(pts.map((p) => p.b!.e1rm!))) * 100;
    const l = zones.get(z); if (l) l.push(r); else zones.set(z, [r]);
  }
  const ok = [...zones].filter(([, v]) => v.length >= 3).map(([z, v]) => ({ z, r: mean(v), n: v.length })).sort((a, b) => b.r - a.r);
  const n = [...zones.values()].reduce((s, v) => s + v.length, 0); const title = L('טווחי חזרות', 'Rep ranges');
  if (ok.length < 2) return { key: 'reps', title, n, ready: false, text: L('צריך לפחות שלושה תרגילים עם חמישה אימונים בשני טווחים שונים כדי להשוות.', 'Needs at least three exercises with five sessions in two different ranges.') };
  return { key: 'reps', title, n, ready: true, text: L(`ההתקדמות החודשית הממוצעת: ${ok.map((o) => `${o.z} חזרות ${round1(o.r)}%`).join(', ')}. התרגילים שונים, אז זה רמז ולא הוכחה.`, `Average monthly progress: ${ok.map((o) => `${o.z} reps ${round1(o.r)}%`).join(', ')}. The exercises differ, so treat it as a hint.`) };
}
export function restInsight(r: RestLearning): Insight {
  const title = L('מנוחה בין סטים', 'Rest between sets');
  if (!r.short || !r.long) return { key: 'rest', title, n: r.n, ready: false, text: L(`${r.n} זוגות סטים עם זמן מנוחה. צריך לפחות 12 ופער אמיתי בין מנוחות קצרות לארוכות.`, `${r.n} set pairs with rest times. Needs 12 and a real spread between short and long rests.`) };
  const f = (x: number) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`; const p = (x: number) => Math.round(x * 100);
  if (Math.abs(p(r.long.drop) - p(r.short.drop)) < 2) return { key: 'rest', title, n: r.n, ready: true, text: L(`בלי הבדל ממשי בין מנוחה של כ-${f(r.short.rest)} לכ-${f(r.long.rest)}. אפשר לבחור לפי ההרגשה.`, `No real difference between about ${f(r.short.rest)} and ${f(r.long.rest)} of rest. Go by feel.`) };
  return { key: 'rest', title, n: r.n, ready: true, text: L(`אחרי מנוחה של כ-${f(r.long.rest)} הירידה לסט הבא היא ${p(r.long.drop)}%, מול ${p(r.short.drop)}% אחרי ${f(r.short.rest)}. קשר, לא בהכרח סיבה.`, `After about ${f(r.long.rest)} rest, reps drop ${p(r.long.drop)}% to the next set, vs ${p(r.short.drop)}% after ${f(r.short.rest)}. An association, not necessarily a cause.`) };
}
