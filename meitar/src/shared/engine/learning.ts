import type { L10n, Muscle } from '../model';
import { type Exposure, L, addDays, linreg, mean, daysBetween, round1, spearman } from './util';
import { type Trend, best } from './analytics';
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

/* ------------------------------------------------ exercises, muscles, volume, program */
/** One exercise on the machine in use now. */
export interface Lift { name: L10n; muscle: Muscle; metric: 'e1rm' | 'reps'; pts: { date: string; y: number }[]; tr: Trend }
const list = (l: L10n[], lang: 'he' | 'en', max = 3) => l.slice(0, max).map((x) => x[lang]).join(', ') + (l.length > max ? (lang === 'he' ? ` ועוד ${l.length - max}` : ` and ${l.length - max} more`) : '');
const signed = (x: number) => `\u2066${x > 0 ? '+' : ''}${round1(x)}%\u2069`;
const NEED_LIFTS = 3, NEED_BLOCKS = 12, BLOCK = 28;

/** Which exercises keep moving for this person, by the same verdict every other screen shows. */
export function exerciseInsight(lifts: Lift[]): Insight {
  const title = L('תרגילים שמתאימים לך', 'Exercises that suit you'); const known = lifts.filter((x) => x.tr.status !== 'insufficient'); const n = known.length;
  if (n < NEED_LIFTS) return { key: 'exercises', title, n, ready: false, text: L(`${n} מתוך ${NEED_LIFTS} תרגילים עם מספיק אימונים להשוואה.`, `${n} of ${NEED_LIFTS} exercises have enough sessions to compare.`) };
  const size = (x: Lift) => x.tr.pctPerWeek ?? 0; const up = known.filter((x) => x.tr.status === 'up').sort((a, b) => size(b) - size(a)).map((x) => x.name), not = known.filter((x) => x.tr.status !== 'up').sort((a, b) => size(a) - size(b)).map((x) => x.name);
  return { key: 'exercises', title, n, ready: true, text: L([up.length ? `מתקדמים בשלושת החודשים האחרונים: ${list(up, 'he')}.` : 'אף תרגיל לא מראה עלייה ברורה כרגע.', not.length ? `בלי עלייה ברורה: ${list(not, 'he')}.` : '', 'תרגיל שלא עולה הוא לא בהכרח תרגיל לא טוב. לפעמים הוא רק מאוחר באימון.'].filter(Boolean).join(' '), [up.length ? `Improving over the last three months: ${list(up, 'en')}.` : 'No exercise shows a clear rise right now.', not.length ? `No clear rise: ${list(not, 'en')}.` : '', 'An exercise that isn’t rising isn’t necessarily a bad one. Sometimes it only comes late in the workout.'].filter(Boolean).join(' ')) };
}
/** Muscles where several exercises agree. One exercise alone is a remark about that exercise, not about the muscle. */
export function muscleInsight(lifts: Lift[], names: Record<Muscle, L10n>): Insight {
  const title = L('שרירים שמתקשים להתקדם', 'Muscles that struggle to progress'); const by = new Map<Muscle, Lift[]>();
  for (const x of lifts) if (x.tr.status !== 'insufficient') by.set(x.muscle, [...(by.get(x.muscle) ?? []), x]);
  const judged = [...by].filter(([, v]) => v.length >= 2); const n = judged.length;
  if (!n) return { key: 'muscles', title, n, ready: false, text: L('צריך לפחות שני תרגילים לאותו שריר עם מספיק אימונים. תרגיל אחד לבד לא אומר כלום על השריר.', 'Needs at least two exercises for the same muscle with enough sessions. One exercise alone says nothing about the muscle.') };
  const slow = judged.filter(([, v]) => v.every((x) => x.tr.status !== 'up')).map(([m]) => names[m]);
  return { key: 'muscles', title, n, ready: true, text: slow.length ? L(`${list(slow, 'he')}: אף אחד מהתרגילים לא עולה כרגע. כדאי לבדוק קודם סטים בשבוע ומנוחה.`, `${list(slow, 'en')}: none of the exercises is rising right now. Check weekly sets and rest first.`) : L(`בכל השרירים שאפשר לבדוק (${n}) לפחות תרגיל אחד עולה.`, `In every muscle that can be checked (${n}), at least one exercise is rising.`) };
}
/**
 * Four-week calendar periods of one muscle: the mean rate of its exercises against its weekly sets, each compared with that muscle's own average.
 * Certainty counts periods, not exercises: a good month lifts every exercise together, so ten exercises in one month are one observation.
 */
export function volumeInsight(lifts: Lift[], weeks: { week: string; sets: Partial<Record<Muscle, number>> }[]): Insight {
  const title = L('כמה סטים מתאימים לך', 'How many sets suit you'); const pts: { sets: number; rate: number }[] = []; const periods = new Set<string>(); const raw: number[] = [];
  const start = lifts.flatMap((x) => x.pts.slice(0, 1).map((p) => p.date)).sort()[0], end = lifts.flatMap((x) => x.pts.slice(-1).map((p) => p.date)).sort().at(-1);
  if (start && end) for (const m of new Set(lifts.map((x) => x.muscle))) {
    const mine: { from: string; sets: number; rate: number }[] = []; const own = lifts.filter((x) => x.muscle === m);
    const block = (x: Lift, from: string) => { const to = addDays(from, BLOCK); const p = x.pts.filter((q) => q.date >= from && q.date < to); const my = mean(p.map((q) => q.y)); return p.length < 3 || !my || daysBetween(p[0]!.date, p.at(-1)!.date) < 14 ? null : ((linreg(p.map((q) => daysBetween(p[0]!.date, q.date)), p.map((q) => q.y)).slope * BLOCK) / my) * 100; };
    const rates = own.map((x) => { const r = new Map<string, number>(); for (let from = start; addDays(from, BLOCK) <= addDays(end, 7); from = addDays(from, BLOCK)) { const v = block(x, from); if (v !== null) r.set(from, v); } const avg = mean([...r.values()]); return r.size < 3 ? new Map<string, number>() : new Map([...r].map(([k, v]) => [k, v - avg])); });
    for (let from = start; addDays(from, BLOCK) <= addDays(end, 7); from = addDays(from, BLOCK)) {
      const w = weeks.filter((q) => q.week >= addDays(from, -6) && q.week < addDays(from, BLOCK)); const r = rates.flatMap((x) => x.get(from) ?? []); if (r.length && w.length >= 3) mine.push({ from, sets: mean(w.map((q) => q.sets[m] ?? 0)), rate: mean(r) });
    }
    if (mine.length < 3) continue; const s = mean(mine.map((q) => q.sets)), v = mean(mine.map((q) => q.rate));
    for (const q of mine) { pts.push({ sets: q.sets - s, rate: q.rate - v }); raw.push(q.sets); periods.add(q.from); }
  }
  const n = periods.size; if (n < NEED_BLOCKS) return { key: 'volume', title, n, ready: false, text: L(`${n} מתוך ${NEED_BLOCKS} תקופות של ארבעה שבועות. ההשוואה היא של אותו תרגיל מול עצמו, ולכן היא דורשת כשנה של תיעוד.`, `${n} of ${NEED_BLOCKS} four-week periods. Each exercise is compared with itself, so this takes about a year of logging.`) };
  pts.sort((a, b) => a.sets - b.sets); const third = Math.floor(pts.length / 3), lo = pts.slice(0, third), hi = pts.slice(-third); const usual = mean(raw), a = usual + mean(lo.map((p) => p.sets)), b = usual + mean(hi.map((p) => p.sets));
  if (b - a < 2) return { key: 'volume', title, n, ready: false, text: L('מספר הסטים כמעט לא השתנה לאורך הזמן, ולכן אין מה להשוות.', 'The number of sets has hardly changed over time, so there is nothing to compare.') };
  const real = Math.abs(spearman(pts.map((p) => p.sets), pts.map((p) => p.rate))) >= 1.96 / Math.sqrt(n - 1); const ra = mean(lo.map((p) => p.rate)), rb = mean(hi.map((p) => p.rate));
  return { key: 'volume', title, n, ready: true, text: real ? L(`בתקופות עם כ-${round1(rb > ra ? b : a)} סטים שבועיים לשריר ההתקדמות הייתה ${signed(Math.max(ra, rb))} בחודש מול הממוצע של אותו תרגיל, ועם כ-${round1(rb > ra ? a : b)} סטים ${signed(Math.min(ra, rb))}. קשר, לא הוכחה.`, `In blocks with about ${round1(rb > ra ? b : a)} weekly sets for the muscle, progress was ${signed(Math.max(ra, rb))} a month against the exercise’s own average, and ${signed(Math.min(ra, rb))} with about ${round1(rb > ra ? a : b)}. An association, not proof.`)
    : L(`בין כ-${round1(a)} לכ-${round1(b)} סטים שבועיים לא רואים אצלך הבדל ברור בקצב ההתקדמות. אפשר לבחור לפי הזמן שיש.`, `Between about ${round1(a)} and ${round1(b)} weekly sets, your rate of progress shows no clear difference. Choose by the time you have.`) };
}
/** Level just before the last change of program against the level now, for exercises that stayed in both. */
export function programInsight(lifts: Lift[], changes: string[]): Insight {
  const title = L('מה קרה אחרי שינוי בתוכנית', 'What happened after a program change');
  for (const at of [...changes].sort().reverse()) {
    const d = lifts.flatMap((x) => { const a = x.pts.filter((p) => p.date < at && p.date >= addDays(at, -42)).slice(-3), b = x.pts.filter((p) => p.date >= at); if (a.length < 3 || b.length < 3 || daysBetween(at, b.at(-1)!.date) < 21) return []; const from = mean(a.map((p) => p.y)); return from ? [((mean(b.slice(-3).map((p) => p.y)) - from) / from) * 100] : []; });
    if (d.length < 2) continue; const up = d.filter((x) => x >= 2.5).length, down = d.filter((x) => x <= -2.5).length; const when = `${Number(at.slice(8))}.${Number(at.slice(5, 7))}.${at.slice(0, 4)}`; const avg = signed(mean(d));
    return { key: 'program', title, n: d.length, ready: true, text: L(`מאז השינוי ב-${when}, מתוך ${d.length} תרגילים שנשארו: ${up} עלו, ${down} ירדו, ובממוצע ${avg}. שינויים אחרים באותו זמן יכלו להשפיע גם הם.`, `Since the change on ${when}, of ${d.length} exercises that stayed: ${up} rose, ${down} fell, ${avg} on average. Other changes at the same time may have played a part.`) };
  }
  return { key: 'program', title, n: 0, ready: false, text: L('צריך שינוי בתוכנית, ואחריו שלושה שבועות עם לפחות שני תרגילים שנשארו מהתוכנית הקודמת.', 'Needs a program change followed by three weeks with at least two exercises kept from before it.') };
}
