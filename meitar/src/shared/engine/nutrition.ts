/**
 * Daily energy and macro targets, and their calibration over time.
 * Every coefficient and limit is explained in docs/SCIENCE_POLICY.md ("Energy method"). A change there needs a new METHOD id.
 * Units: weight kg, height cm, energy kcal per day, macros g per day, activity in PAR-hours (multiples of resting energy x hours).
 */
import { type BodyMeasure, type DiaryDay, type L10n, MICROS, type Macros, type Meal, type MealItem, type Micro, type NutritionTarget, type Profile } from '../model';
import { L, addDays, clamp, daysBetween, mean, median, round1 } from './util';

export const METHOD = 'meitar-energy-1';
export type EnergyGoal = 'lose' | 'maintain' | 'gain';
export const ENERGY_GOALS: readonly EnergyGoal[] = ['lose', 'maintain', 'gain'];
const to = (x: number, step: number) => Math.round(x / step) * step;

/* ------------------------------------------------------------------ totals */

const KEYS = ['kcal', 'protein', 'carbs', 'fat'] as const;
const clean = (x: number) => Math.round(x * 1e6) / 1e6; // removes float dust only; rounding for people happens in the UI
export type Coverage = { total: number; known: number; of: number };
/** Totals that say how many of the items had a value. `known < of` means a partial total; `known = 0` means unknown, not zero. */
export function sumMicros(items: { macros: Macros }[]): Record<Micro | 'fiber', Coverage> {
  const one = (get: (m: Macros) => number | null | undefined): Coverage => { const v = items.map((i) => get(i.macros)).filter((x): x is number => x !== null && x !== undefined); return { total: clean(v.reduce((a, b) => a + b, 0)), known: v.length, of: items.length }; };
  return Object.fromEntries([['fiber', one((m) => m.fiber)], ...MICROS.map((k) => [k, one((m) => m.micros?.[k])])]) as Record<Micro | 'fiber', Coverage>;
}
/** Micros appear only when every part has them, because `Macros` cannot mark a partial total. Use `sumMicros` for partial ones. */
export function sum(ms: Macros[]): Macros {
  const fib = ms.map((m) => m.fiber).filter((x): x is number => x !== null); const out: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: fib.length ? clean(fib.reduce((a, b) => a + b, 0)) : null };
  for (const k of KEYS) out[k] = clean(ms.reduce((a, m) => a + m[k], 0));
  const full = MICROS.filter((k) => ms.length > 0 && ms.every((m) => m.micros?.[k] !== undefined)); if (full.length) out.micros = Object.fromEntries(full.map((k) => [k, clean(ms.reduce((a, m) => a + m.micros![k]!, 0))]));
  return out;
}
export function scale(m: Macros, k: number): Macros {
  const out: Macros = { kcal: clean(m.kcal * k), protein: clean(m.protein * k), carbs: clean(m.carbs * k), fat: clean(m.fat * k), fiber: m.fiber === null ? null : clean(m.fiber * k) };
  if (m.micros) out.micros = Object.fromEntries(Object.entries(m.micros).map(([n, v]) => [n, clean(v * k)])); return out;
}
/** Value per 100 x amount eaten / 100. `amount` must be in the same basis (g or ml) as `per100`. */
export const portion = (per100: Macros, amount: number, fraction = 1) => scale(per100, (amount * fraction) / 100);
export const mealTotal = (m: Meal) => sum(m.items.map((i) => i.macros));

/* ----------------------------------------------------------- resting energy */

export const ageOn = (birth: string, today: string) => { const a = +today.slice(0, 4) - +birth.slice(0, 4); return today.slice(5) < birth.slice(5) ? a - 1 : a; };
/** Mifflin–St Jeor 1990, kcal/day. With sex unspecified, the midpoint of both constants (5, −161) is used and the range is wider. */
export const bmr = (kg: number, cm: number, age: number, sex: Profile['sex']) => 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : sex === 'female' ? -161 : -78);
export const bmi = (kg: number, cm: number) => kg / (cm / 100) ** 2;

/* ------------------------------------------------------------ whole day */

/**
 * A factorial day (FAO/WHO/UNU table 5.1) in PAR-hours. 15 h of sleep, care, meals, chores, driving and leisure = 21.5,
 * 1 h of ordinary walking = 3.2, 8 h of work by job. An hour of exercise replaces an hour of leisure, so only the difference is added.
 */
export const DAY = {
  rest15h: 8 * 1 + 2.3 + 1.5 + 2.1 + 2.8 + 2.0 + 2 * 1.4, walkHour: 3.2, leisure: 1.4, workHours: 8, workDays: 5, dayOffPar: 1.5,
  job: { sedentary: 1.5, light: 1.8, moderate: 2.2, high: 3.3, very_high: 4.1 } satisfies Record<Profile['activity'], number>,
  /** Steps already contained in the day of each job. Only the difference from this counts. */
  steps: { sedentary: 6000, light: 7500, moderate: 10000, high: 12000, very_high: 12000 } satisfies Record<Profile['activity'], number>,
  stepsPerHour: 6000, maxSteps: 25000, strength: 3.5, other: 4.5, minPal: 1.4, maxPal: 2.4,
} as const;
export interface ActivityInput { activity: Profile['activity']; steps: number | null; trainingPerWeek: number; trainingMinutes: number; otherMinutesPerWeek: number }
export interface ActivityParts { base: number; steps: number; training: number; other: number; pal: number; capped: boolean }
/** Each part is a share of resting energy per day. Work, walking, training and other sport are asked separately and each enters once. */
export function activityLevel(a: ActivityInput): ActivityParts {
  const jobPar = (DAY.workDays * DAY.job[a.activity] + (7 - DAY.workDays) * DAY.dayOffPar) / 7;
  const base = (DAY.rest15h + DAY.walkHour + DAY.workHours * jobPar) / 24;
  const steps = a.steps === null ? 0 : ((Math.min(a.steps, DAY.maxSteps) - DAY.steps[a.activity]) / DAY.stepsPerHour) * (DAY.walkHour - DAY.leisure) / 24;
  const training = (a.trainingPerWeek * a.trainingMinutes / 60 / 7) * (DAY.strength - DAY.leisure) / 24;
  const other = (a.otherMinutesPerWeek / 60 / 7) * (DAY.other - DAY.leisure) / 24;
  const raw = base + steps + training + other; const pal = clamp(raw, DAY.minPal, DAY.maxPal);
  return { base, steps, training, other, pal, capped: raw !== pal };
}
/** Movement answers, with the planned program standing in for unanswered training (flagged, never silent). */
export function activityOf(p: Profile): { input: ActivityInput; assumed: ('steps' | 'training' | 'other')[] } {
  const m = p.movement ?? { steps: null, trainingPerWeek: null, trainingMinutes: null, otherMinutesPerWeek: null }; const assumed: ('steps' | 'training' | 'other')[] = [];
  if (m.steps === null) assumed.push('steps'); if (m.trainingPerWeek === null || (m.trainingPerWeek > 0 && m.trainingMinutes === null)) assumed.push('training'); if (m.otherMinutesPerWeek === null) assumed.push('other');
  return { assumed, input: { activity: p.activity, steps: m.steps, trainingPerWeek: m.trainingPerWeek ?? p.daysPerWeek, trainingMinutes: m.trainingMinutes ?? p.sessionMinutes, otherMinutesPerWeek: m.otherMinutesPerWeek ?? 0 } };
}

/* ------------------------------------------------------------- eligibility */

export interface WeightNow { kg: number; date: string }
export const WEIGHT_AGE = { fresh: 14, max: 60 } as const;
export type Missing = 'birth' | 'height' | 'weight' | 'weight_stale' | 'check_numbers';
export type CareReason = 'minor' | 'age_out_of_range' | Profile['care'][number];
export interface Eligibility {
  /** ok: calculate. incomplete: ask for `missing`. track_only: diary without an automatic number, plus a gentle referral. */
  status: 'ok' | 'incomplete' | 'track_only'; care: CareReason[]; missing: Missing[];
  /** False when weight is low for height: maintenance and gain stay available. */
  deficit: boolean; underweight: boolean; age: number | null; bmi: number | null; weightAgeDays: number | null;
}
export const LIMITS = { minAge: 18, maxAge: 78, deficitMinBmi: 20, underweightBmi: 18.5, plausibleBmi: [12, 75], minKcal: 1200, minCarbs: 130, minFatPerKg: 0.6, minFatShare: 0.2 } as const;
export function eligibility(p: Profile, weight: WeightNow | null, today: string): Eligibility {
  const care: CareReason[] = [...(p.care ?? [])]; const missing: Missing[] = []; const age = p.birthDate ? ageOn(p.birthDate, today) : null;
  if (age === null) missing.push('birth'); else if (age < LIMITS.minAge) care.unshift('minor'); else if (age > LIMITS.maxAge) care.unshift('age_out_of_range');
  if (p.heightCm === null) missing.push('height');
  const old = weight ? Math.max(0, daysBetween(weight.date, today)) : null; if (old === null) missing.push('weight'); else if (old > WEIGHT_AGE.max) missing.push('weight_stale');
  const b = weight && p.heightCm ? bmi(weight.kg, p.heightCm) : null; if (b !== null && (b < LIMITS.plausibleBmi[0] || b > LIMITS.plausibleBmi[1])) missing.push('check_numbers');
  return { status: care.length ? 'track_only' : missing.length ? 'incomplete' : 'ok', care, missing, deficit: b === null || b >= LIMITS.deficitMinBmi, underweight: b !== null && b < LIMITS.underweightBmi, age, bmi: b, weightAgeDays: old };
}
export const CARE_TEXT: Record<CareReason, L10n> = {
  minor: L('עד גיל 18 הגוף עדיין גדל, ולכן אין כאן יעד קלורי אוטומטי. שאלות על משקל ואכילה כדאי להביא לרופא או לדיאטן, יחד עם הורה.', 'Until 18 the body is still growing, so there is no automatic calorie target. A doctor or dietitian, together with a parent, is the right place for weight and food questions.'),
  age_out_of_range: L('הנוסחה לא נבדקה בגיל הזה. רופא או דיאטן יוכלו להתאים יעד מדויק יותר.', 'The formula was not tested at this age. A doctor or dietitian can set a better target.'),
  pregnant: L('בהיריון הצרכים משתנים, ולכן היעד נקבע עם רופא או דיאטן. אפשר להמשיך לתעד כאן.', 'Needs change during pregnancy, so a doctor or dietitian sets the target. Logging still works here.'),
  breastfeeding: L('בהנקה הצרכים גבוהים ומשתנים, ולכן היעד נקבע עם רופא או דיאטן. אפשר להמשיך לתעד כאן.', 'Needs are higher and changing while breastfeeding, so a doctor or dietitian sets the target. Logging still works here.'),
  eating_disorder: L('כאן לא יוצג יעד מספרי. אם האוכל מעסיק או מקשה, שיחה עם איש מקצוע יכולה לעזור, ואין צורך לחכות.', 'No numeric target is shown here. If food feels hard, talking to a professional can help, and there is no need to wait.'),
  medical: L('מצב רפואי יכול לשנות את הצרכים. רופא או דיאטן יקבעו יעד, ואפשר להזין אותו כאן.', 'A medical condition can change your needs. A doctor or dietitian can set a target, and it can be entered here.'),
};

/* ------------------------------------------------------------- expenditure */

export interface Range { low: number; high: number }
export interface ExpenditureEstimate { resting: number; total: number; range: Range; parts: ActivityParts; assumed: ReturnType<typeof activityOf>['assumed']; calibration: number }
/** `calibration` is the correction the user approved after weeks of data (kcal/day), limited to 20% of the formula. */
export function dailyExpenditure(p: Profile, kg: number, age: number, o: { weightAgeDays?: number; calibration?: number } = {}): ExpenditureEstimate {
  const resting = bmr(kg, p.heightCm!, age, p.sex); const { input, assumed } = activityOf(p); const parts = activityLevel(input); const formula = resting * parts.pal;
  const calibration = clamp(o.calibration ?? 0, -0.2 * formula, 0.2 * formula); const total = formula + calibration;
  // Independent errors add in quadrature: formula ±10%, activity ±0.15 (0.2 when something was assumed), sex constant ±83 kcal, an older weigh-in ±3%.
  const err = Math.hypot(0.1, (assumed.length ? 0.2 : 0.15) / parts.pal, p.sex === 'unspecified' ? 83 / resting : 0, (o.weightAgeDays ?? 0) > WEIGHT_AGE.fresh ? 0.03 : 0);
  return { resting, total, parts, assumed, calibration, range: { low: to(total * (1 - err), 50), high: to(total * (1 + err), 50) } };
}

/* -------------------------------------------------------------- goal change */

export const KCAL_PER_KG = 7700;
const kgPerWeek = (kcal: number) => (kcal * 7) / KCAL_PER_KG;
export const LEAN_FAT_PCT = { male: 12, female: 20, unspecified: 12 } as const;
export const SURPLUS = { beginner: { share: 0.1, rate: 0.005 }, intermediate: { share: 0.075, rate: 0.0035 }, advanced: { share: 0.05, rate: 0.0025 } } as const;
/** Change from maintenance, kcal/day. Always a share of this person's expenditure, limited by pace, never a fixed number. */
export function goalChange(goal: EnergyGoal, x: { total: number; resting: number; kg: number; bmi: number; age: number; sex: Profile['sex']; experience: Profile['experience']; strength: boolean; fatPct?: number | null }): number {
  if (goal === 'maintain') return 0;
  if (goal === 'gain') { const s = SURPLUS[x.strength ? x.experience : 'advanced']; return Math.min(x.total * s.share, (s.rate * x.kg * KCAL_PER_KG) / 7); }
  let share = clamp(0.1 + (x.bmi - 20) * 0.01, 0.1, 0.2); // 10% at BMI 20, 20% from BMI 30
  if (x.fatPct != null && x.fatPct <= LEAN_FAT_PCT[x.sex]) share = Math.min(share, 0.12); if (x.age >= 65) share = Math.min(share, 0.1);
  const cut = Math.min(x.total * share, 500, (0.007 * x.kg * KCAL_PER_KG) / 7); const floor = Math.max(x.resting, LIMITS.minKcal);
  return -Math.max(0, Math.min(cut, x.total - floor));
}

/* ------------------------------------------------------------------ macros */

export const ATWATER = { protein: 4, carbs: 4, fat: 9 } as const;
/** Whole grams cannot hit every number: carbs absorb the remainder, so the gap is at most 2 kcal. */
export const MACRO_TOLERANCE = 2;
export const macroEnergy = (m: Pick<Macros, 'protein' | 'carbs' | 'fat'>) => m.protein * 4 + m.carbs * 4 + m.fat * 9;
type ProteinProfile = Pick<Profile, 'goals' | 'bodyGoal'> & Partial<Pick<Profile, 'movement'>>;
// Practical planning bands, not biological thresholds or confidence intervals.
export function proteinPlan(p: ProteinProfile) {
  const has = (g: Profile['goals'][number]) => p.goals.includes(g);
  const lifting = has('strength') || has('hypertrophy') || has('recomposition') || (p.movement?.trainingPerWeek ?? 0) > 0;
  if (lifting && (p.bodyGoal === 'lose' || has('recomposition'))) return { low: 1.6, aim: 2, high: 2 };
  if (lifting) return { low: 1.6, aim: 1.8, high: 2 };
  if (has('performance') || has('endurance') || p.bodyGoal === 'lose') return { low: 1.4, aim: 1.6, high: 1.8 };
  return { low: 1.2, aim: 1.4, high: 1.6 };
}
export const proteinPerKg = (p: ProteinProfile) => proteinPlan(p).aim;
/** Above BMI 27.5 protein and fat follow the weight at BMI 27.5, so they do not grow with body fat. */
export const referenceKg = (kg: number, cm: number) => Math.min(kg, 27.5 * (cm / 100) ** 2);
export interface Conflict { code: 'low_carbs' | 'protein_reduced' | 'low_weight' | 'no_strength_training' | 'gain_high_bmi' | 'floor' | 'energy_mismatch' | 'below_resting' | 'low_fat' | 'big_change'; level: 'info' | 'warn' | 'block'; text: L10n }
export function splitMacros(kcal: number, refKg: number, perKg: number, proteinKg = refKg): { macros: Macros; conflicts: Conflict[] } {
  const conflicts: Conflict[] = []; const minFat = Math.max(LIMITS.minFatPerKg * refKg, (LIMITS.minFatShare * kcal) / 9); let fat = Math.ceil(Math.max(minFat, (0.25 * kcal) / 9)); let protein = Math.round(proteinKg * perKg);
  const carbs = () => Math.round((kcal - protein * 4 - fat * 9) / 4);
  // Not enough room: fat moves to its floor first, then protein, but not below 1.6 g/kg.
  if (carbs() < LIMITS.minCarbs) fat = Math.ceil(minFat);
  if (carbs() < LIMITS.minCarbs) { const least = Math.round(proteinKg * Math.min(perKg, 1.6)); const fit = Math.floor((kcal - LIMITS.minCarbs * 4 - fat * 9) / 4); const next = Math.max(least, Math.min(protein, fit)); if (next < protein) { protein = next; conflicts.push({ code: 'protein_reduced', level: 'info', text: L('החלבון הופחת מעט כדי להשאיר מקום לפחמימות.', 'Protein was lowered slightly to leave room for carbs.') }); } }
  const c = Math.max(0, carbs()); if (c < LIMITS.minCarbs) conflicts.push({ code: 'low_carbs', level: 'warn', text: L(`נשארו רק ${c} גרם פחמימות. שמירה על המשקל תשאיר יותר מקום לאנרגיה באימון.`, `Only ${c} g of carbs are left. Maintaining weight leaves more room for training energy.`) });
  return { macros: { kcal, protein, carbs: c, fat, fiber: Math.round((kcal / 1000) * 14) }, conflicts };
}

/* ------------------------------------------------------ three alternatives */

// Product heuristics for eligible adults. Keep fat allocation on the original reference.
// DXA lean mass is a lower bound on reference weight, never a second multiplier.
function recentLeanKg(body: BodyMeasure[], today: string) {
  const m = body.filter((v) => v.fatMethod === 'dexa' && v.fatPct != null && v.weightKg != null &&
    v.date <= today && daysBetween(v.date, today) <= 90).sort((x, y) => y.date.localeCompare(x.date))[0];
  return m ? m.weightKg! * (1 - m.fatPct! / 100) : null;
}
export function dailyProtein(p: ProteinProfile, kg: number, cm: number, age: number, kcal: number, maintenance: number, leanKg: number | null) {
  const base = proteinPlan(p);
  const ref = referenceKg(kg, cm);
  const weight = leanKg != null && leanKg > ref && leanKg <= kg ? leanKg : ref;
  const deficit = maintenance > 0 ? Math.max(0, 1 - kcal / maintenance) : 0;
  const mild = p.bodyGoal === 'lose' && base.aim === 2 && deficit < 0.12 && !p.goals.includes('recomposition');
  const aim = mild ? 1.8 : base.aim;
  return { low: Math.round(weight * base.low), high: Math.round(weight * base.high),
    perKg: aim, weight, adjusted: weight > ref, mild, older: age >= 65 };
}
export interface GoalOption {
  proteinInfo?: ReturnType<typeof dailyProtein>;
  goal: EnergyGoal; available: boolean; change: number; changePct: number;
  /** Expected early pace, kg per week. Slows down later as the body adapts. */
  weeklyKg: number; target: NutritionTarget; conflicts: Conflict[];
}
export interface Comparison { eligibility: Eligibility; weight: WeightNow | null; expenditure: ExpenditureEstimate | null; options: GoalOption[] }
export interface CompareInput { profile: Profile; body: BodyMeasure[]; today: string; calibration?: number }

/** The uncertainty around a target. Its low end never suggests eating below the safe floor. */
const around = (kcal: number, half: number, resting: number): Range => ({ low: Math.min(kcal, Math.max(to(kcal - half, 50), Math.ceil(Math.max(resting, LIMITS.minKcal) / 50) * 50)), high: to(kcal + half, 50) });

/** The weight to calculate with: the smoothed value on the last weigh-in, so one odd reading does not drive the target. */
export function currentWeight(body: BodyMeasure[], today: string): WeightNow | null { const p = weightTrend(body.filter((b) => b.date <= today)).at(-1); return p ? { kg: round1(p.trend), date: p.date } : null; }
const recentFat = (body: BodyMeasure[], today: string) => body.filter((b) => b.fatPct !== null && b.fatMethod !== null && b.fatMethod !== 'visual' && b.date <= today && daysBetween(b.date, today) <= 90).sort((a, b) => b.date.localeCompare(a.date))[0]?.fatPct ?? null;

/** The one calculation behind the targets screen and the coach. Reads only; choosing a goal is a separate, explicit step. */
export function compareGoals(i: CompareInput): Comparison { return compareAt({ ...i, weight: currentWeight(i.body, i.today), leanKg: recentLeanKg(i.body, i.today), fatPct: recentFat(i.body, i.today) }); }
export function compareAt({ profile: p, weight, today, calibration = 0, fatPct = null, leanKg = null }: { leanKg?: number | null; profile: Profile; weight: WeightNow | null; today: string; calibration?: number; fatPct?: number | null }): Comparison {
  const e = eligibility(p, weight, today); if (e.status !== 'ok' || !weight) return { eligibility: e, weight, expenditure: null, options: [] };
  const x = dailyExpenditure(p, weight.kg, e.age!, { weightAgeDays: e.weightAgeDays!, calibration }); const cm = p.heightCm!; const { input } = activityOf(p); const strength = input.trainingPerWeek > 0; const maintain = to(x.total, 10); const half = (x.range.high - x.range.low) / 2;
  const options = ENERGY_GOALS.map((goal): GoalOption => {
    const change = goalChange(goal, { total: x.total, resting: x.resting, kg: weight.kg, bmi: e.bmi!, age: e.age!, sex: p.sex, experience: p.experience, strength, fatPct });
    const kcal = goal === 'lose' ? Math.max(to(x.total + change, 10), Math.min(maintain, Math.ceil(Math.max(x.resting, LIMITS.minKcal) / 10) * 10)) : to(x.total + change, 10);
    const proteinInfo = dailyProtein({ ...p, bodyGoal: goal }, weight.kg, cm, e.age!, kcal, maintain, leanKg);
    const { macros, conflicts } = splitMacros(kcal, referenceKg(weight.kg, cm), proteinInfo.perKg, proteinInfo.weight); const real = kcal - maintain; const pct = Math.round((Math.abs(real) / maintain) * 1000) / 10;
    let available = true;
    if (goal === 'lose' && !e.deficit) { available = false; conflicts.unshift({ code: 'low_weight', level: 'block', text: L('המשקל נמוך יחסית לגובה, ולכן ירידה לא מוצעת. שמירה או עלייה הדרגתית יתאימו יותר.', 'Weight is low for height, so losing is not offered. Maintaining or a gradual gain fits better.') }); }
    else if (goal === 'lose' && real > -50) { available = false; conflicts.unshift({ code: 'floor', level: 'block', text: L('אין מקום להפחתה בטוחה מעל רמת המנוחה. שמירה על המשקל מתאימה יותר.', 'There is no safe room to cut above resting energy. Maintaining fits better.') }); }
    if (goal === 'gain' && !strength) conflicts.push({ code: 'no_strength_training', level: 'warn', text: L('בלי אימוני כוח, תוספת אכילה הופכת בעיקר לשומן. כדאי להתחיל בשני אימונים בשבוע או לבחור שמירה.', 'Without strength training, extra food mostly becomes fat. Two workouts a week, or maintaining, is a better start.') });
    if (goal === 'gain' && e.bmi! >= 30) conflicts.push({ code: 'gain_high_bmi', level: 'info', text: L('אפשר לבנות שריר גם בשמירה על המשקל, בלי תוספת.', 'Muscle can be built at maintenance too, without a surplus.') });
    const reason = goal === 'maintain' ? L('לאכול בערך כמו ההוצאה היומית.', 'Eat about what you spend in a day.') : goal === 'lose' ? L(`כ־${Math.round(pct)}% פחות מההוצאה היומית.`, `About ${Math.round(pct)}% below daily expenditure.`) : L(`כ־${Math.round(pct)}% מעל ההוצאה היומית.`, `About ${Math.round(pct)}% above daily expenditure.`);
    return { goal, proteinInfo, available, change: real, changePct: pct, weeklyKg: Math.round(kgPerWeek(real) * 100) / 100, conflicts, target: {
      from: today, macros, waterMl: p.sex === 'female' ? 1600 : p.sex === 'male' ? 2000 : 1800, mode: 'auto', reason, goal, range: around(kcal, half, x.resting), method: METHOD, reviewOn: addDays(today, CALIBRATION.reviewDays),
      inputs: { age: e.age!, sex: p.sex, heightCm: cm, weightKg: weight.kg, weightDate: weight.date, activity: p.activity, steps: input.steps, trainingPerWeek: input.trainingPerWeek, trainingMinutes: input.trainingMinutes, otherMinutesPerWeek: input.otherMinutesPerWeek, trainingGoal: p.goals[0] ?? null, experience: p.experience, fatPct, resting: Math.round(x.resting), pal: Math.round(x.parts.pal * 1000) / 1000, expenditure: maintain, calibration: Math.round(x.calibration) },
    } };
  });
  return { eligibility: e, weight, expenditure: x, options };
}
/** The approved correction carried by the active target, so a change of goal keeps what was learned. */
export const calibrationOf = (t: Pick<NutritionTarget, 'mode' | 'inputs'> | null | undefined) => (t?.mode === 'auto' && typeof t.inputs?.calibration === 'number' ? t.inputs.calibration : 0);

const outOfAge = (age: number) => age < LIMITS.minAge || age > LIMITS.maxAge;
/** The one target in force on `date`, or null for tracking only. Past days keep the target they had. */
export function activeTarget<T extends NutritionTarget>(targets: T[], p: Pick<Profile, 'bodyGoal' | 'care' | 'birthDate'> | null, today: string, date = today): T | null {
  const t = targets.filter((x) => x.from <= date).sort((a, b) => a.from.localeCompare(b.from)).at(-1) ?? null; if (!t || date < today || t.mode === 'professional') return t;
  return p && (p.bodyGoal === 'track' || p.care?.length || (p.birthDate && outOfAge(ageOn(p.birthDate, today)))) ? null : t;
}

/* ------------------------------------------------- manual / professional */

/** Checks numbers a person typed. `block` stops a self-set target; a professional's target is only questioned, never refused. */
export function checkManual(m: Pick<Macros, 'kcal' | 'protein' | 'carbs' | 'fat'>, mode: 'manual' | 'professional', c: Comparison): Conflict[] {
  const out: Conflict[] = []; const e = macroEnergy(m); const level = mode === 'professional' ? 'warn' as const : 'block' as const; const x = c.expenditure;
  if (Math.abs(e - m.kcal) > Math.max(25, m.kcal * 0.02)) out.push({ code: 'energy_mismatch', level, text: L(`המאקרו מסתכמים ב־${Math.round(e)} קק״ל, והיעד הוא ${m.kcal}. אפשר להתאים את הפחמימות.`, `The macros add up to ${Math.round(e)} kcal but the target is ${m.kcal}. Carbs can be adjusted to fit.`) });
  if (m.kcal < Math.max(LIMITS.minKcal, x?.resting ?? 0)) out.push({ code: 'below_resting', level, text: L('היעד נמוך ממה שהגוף צורך במנוחה. יעד כזה צריך להגיע מאיש מקצוע שמלווה אותך.', 'The target is below what the body uses at rest. A target like this should come from a professional who follows you.') });
  else if (mode === 'manual' && x && !c.eligibility.deficit && m.kcal < x.range.low) out.push({ code: 'low_weight', level: 'block', text: L('המשקל נמוך יחסית לגובה, ולכן כדאי שיעד נמוך מההוצאה ייקבע עם איש מקצוע.', 'Weight is low for height, so a target below expenditure should be set with a professional.') });
  else if (x && Math.abs(m.kcal - x.total) > Math.max(0.25 * x.total, x.range.high - x.total)) out.push({ code: 'big_change', level: 'warn', text: L('היעד רחוק מההוצאה המשוערת. שינוי קטן יותר קל יותר להחזיק ולבדוק.', 'The target is far from estimated expenditure. A smaller change is easier to keep and to check.') });
  if (m.fat * 9 < m.kcal * 0.15) out.push({ code: 'low_fat', level: 'warn', text: L('השומן נמוך מאוד. לרוב כדאי לפחות 20% מהאנרגיה.', 'Fat is very low. At least 20% of energy is usually advised.') });
  return out;
}

/* -------------------------------------------------- compatibility wrapper */

export interface TargetInput { profile: Profile; weightKg: number; today: string; weightDate?: string; calibration?: number }
export interface TargetResult { target: NutritionTarget; bmr: number; tdee: number; option: GoalOption }
/** Target for the profile's own goal. Null when the app must not calculate (see `eligibility`) or when the goal is tracking only. */
export function initialTarget({ profile: p, weightKg, today, weightDate = today, calibration }: TargetInput): TargetResult | null {
  if (p.bodyGoal === 'track') return null; const c = compareAt({ profile: p, weight: { kg: weightKg, date: weightDate }, today, calibration }); if (!c.expenditure) return null;
  const want = c.options.find((o) => o.goal === p.bodyGoal)!; const o = want.available ? want : c.options.find((q) => q.goal === 'maintain')!;
  return { option: o, bmr: Math.round(c.expenditure.resting), tdee: Math.round(c.expenditure.total), target: o === want ? o.target : { ...o.target, reason: want.conflicts[0]!.text } };
}

/* ------------------------------------------------------------ weight trend */

export interface WeightPoint { date: string; raw: number; trend: number }
/** Exponentially weighted moving average, gap-aware, so one weigh-in barely moves it. */
export function weightTrend(body: BodyMeasure[]): WeightPoint[] {
  const pts = body.filter((b) => b.weightKg !== null).sort((a, b) => a.date.localeCompare(b.date)); const out: WeightPoint[] = [];
  for (const p of pts) {
    const prev = out.at(-1); const raw = p.weightKg!;
    const a = prev ? 1 - 0.9 ** Math.max(1, daysBetween(prev.date, p.date)) : 1;
    out.push({ date: p.date, raw, trend: prev ? prev.trend + a * (raw - prev.trend) : raw });
  }
  return out;
}

/* ------------------------------------------------------------- calibration */

export const CALIBRATION = {
  windowDays: 28, reviewDays: 28, minTargetDays: 21, minWeighIns: 8, minSpanDays: 18, lastWeighInDays: 7, minCompleteDays: 16, minWeeks: 3, maxVisualShare: 0.4,
  /** 95% half-width of the weekly rate, kg. Wider than this is noise. */
  maxRateError: 0.35, stepShare: 0.05, minStepShare: 0.02, holdDays: 14,
  /** Acceptable pace, share of body weight per week. */
  band: { lose: [-0.01, -0.002], maintain: [-0.0025, 0.0025], gain: [0.0005, 0.005] } satisfies Record<EnergyGoal, [number, number]>,
} as const;

/** An amount read from a picture, not weighed, taken from a label or entered by the user. */
export const isVisual = (i: Pick<MealItem, 'amountSource' | 'source' | 'estimated'>) => i.amountSource === 'visual' || (i.source === 'ai' && i.estimated && !['weighed', 'label', 'user', 'household'].includes(i.amountSource));
export interface IntakeDays { days: { date: string; kcal: number }[]; visualShare: number; partial: number }
/** Only days the user marked complete count. A day with no mark, or marked partial, is unknown intake and never zero. */
export function completeIntake(meals: Meal[], marks: DiaryDay[], from: string, to_: string): IntakeDays {
  const latest = new Map<string, DiaryDay>(); for (const d of marks) { const o = latest.get(d.date); if (!o || o.at <= d.at) latest.set(d.date, d); }
  const by = new Map<string, MealItem[]>(); for (const m of meals) if (m.date >= from && m.date <= to_) by.set(m.date, [...(by.get(m.date) ?? []), ...m.items]);
  let all = 0, seen = 0, partial = 0; const days: IntakeDays['days'] = [];
  for (const [date, items] of [...by].sort()) {
    const kcal = items.reduce((a, i) => a + i.macros.kcal, 0); if (!latest.get(date)?.complete || kcal <= 0) { partial++; continue; }
    all += kcal; seen += items.filter(isVisual).reduce((a, i) => a + i.macros.kcal, 0); days.push({ date, kcal });
  }
  return { days, partial, visualShare: all ? seen / all : 0 };
}
/** Median of all pairwise slopes (Theil–Sen), kg/day: up to about a quarter of odd weigh-ins cannot turn it. */
export function robustSlope(pts: { date: string; kg: number }[]): { slope: number; error: number } {
  const x = pts.map((p) => daysBetween(pts[0]!.date, p.date)); const s: number[] = []; for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (x[j] !== x[i]) s.push((pts[j]!.kg - pts[i]!.kg) / (x[j]! - x[i]!));
  if (!s.length) return { slope: 0, error: Infinity }; const slope = median(s); const r = pts.map((p, i) => p.kg - slope * x[i]!); const c = median(r); const sd = 1.4826 * median(r.map((v) => Math.abs(v - c))); const mx = mean(x);
  return { slope, error: (1.96 * sd) / Math.sqrt(x.reduce((a, v) => a + (v - mx) ** 2, 0)) };
}

export interface Expenditure { kcal: number; loggedDays: number; weighIns: number; kgPerWeek: number; rateError: number; intake: number; visualShare: number }
export interface Need { key: 'target_age' | 'weigh_ins' | 'weigh_span' | 'recent_weigh_in' | 'complete_days' | 'weeks' | 'visual' | 'noise'; have: number; need: number; text: L10n }
/** What is still missing before the data may say anything. Empty means there is enough. */
export function evidence(body: BodyMeasure[], meals: Meal[], marks: DiaryDay[], today: string): { needs: Need[]; expenditure: Expenditure | null } {
  const C = CALIBRATION; const from = addDays(today, -C.windowDays); const yesterday = addDays(today, -1); const daily = new Map<string, number[]>();
  for (const b of body) if (b.weightKg !== null && b.date >= from && b.date <= today) daily.set(b.date, [...(daily.get(b.date) ?? []), b.weightKg]);
  const w = [...daily].sort().map(([date, v]) => ({ date, kg: mean(v) })); const span = w.length ? daysBetween(w[0]!.date, w.at(-1)!.date) : 0; const gap = w.length ? daysBetween(w.at(-1)!.date, today) : C.windowDays;
  const intake = completeIntake(meals, marks, from, yesterday); const weeks = new Set(intake.days.map((d) => Math.floor(daysBetween(from, d.date) / 7))).size; const needs: Need[] = [];
  const add = (key: Need['key'], have: number, need: number, he: string, en: string) => needs.push({ key, have, need, text: L(he, en) });
  if (w.length < C.minWeighIns) add('weigh_ins', w.length, C.minWeighIns, 'ימי שקילה', 'Days with a weigh-in'); else if (span < C.minSpanDays) add('weigh_span', span, C.minSpanDays, 'ימים בין השקילה הראשונה לאחרונה', 'Days between first and last weigh-in');
  if (w.length && gap > C.lastWeighInDays) add('recent_weigh_in', 0, 1, 'שקילה מהשבוע האחרון', 'A weigh-in from the last week');
  if (intake.days.length < C.minCompleteDays) add('complete_days', intake.days.length, C.minCompleteDays, 'ימי יומן שסומנו כשלמים', 'Diary days marked complete'); else if (weeks < C.minWeeks) add('weeks', weeks, C.minWeeks, 'שבועות עם ימים שלמים', 'Weeks with complete days');
  if (intake.days.length && intake.visualShare > C.maxVisualShare) add('visual', Math.round(intake.visualShare * 100), C.maxVisualShare * 100, 'אנרגיה שהוערכה מתמונות, צריך עד 40%', 'Energy judged from photos, 40% at most');
  if (needs.length) return { needs, expenditure: null };
  const s = robustSlope(w); if (s.error * 7 > C.maxRateError) { add('noise', round1(s.error * 7 * 10) / 10, C.maxRateError, 'אי־ודאות במגמת המשקל, צריך עד 0.35 ק״ג בשבוע', 'Uncertainty in the weight trend, 0.35 kg a week at most'); return { needs, expenditure: null }; }
  const avg = mean(intake.days.map((d) => d.kcal));
  return { needs, expenditure: { kcal: to(avg - s.slope * KCAL_PER_KG, 10), intake: Math.round(avg), loggedDays: intake.days.length, weighIns: w.length, kgPerWeek: Math.round(s.slope * 700) / 100, rateError: Math.round(s.error * 700) / 100, visualShare: intake.visualShare } };
}
export const estimateExpenditure = (body: BodyMeasure[], meals: Meal[], today: string, marks: DiaryDay[] = []): Expenditure | null => evidence(body, meals, marks, today).expenditure;

export type Check = 'activity' | 'fluids' | 'logging' | 'portions';
/** true = yes, this changed or happened. */
export type Checks = Record<Check, boolean>;
export const CHECKS: { key: Check; q: L10n; after: L10n }[] = [
  { key: 'activity', q: L('השתנתה הפעילות, למשל פחות או יותר אימונים או הליכה?', 'Has activity changed, like more or fewer workouts or walks?'), after: L('כדאי לעדכן את נתוני הפעילות. היעד יחושב לפיהם.', 'Update the activity details and the target will follow them.') },
  { key: 'fluids', q: L('היה משהו שמשנה נוזלים, למשל מחלה, חום, אוכל מלוח, מחזור או קריאטין?', 'Anything that shifts fluids, like illness, heat, salty food, a period or creatine?'), after: L('נוזלים יכולים להזיז את המשקל בלי שינוי בשומן. כדאי לחכות שבועיים.', 'Fluids can move weight without any change in fat. Give it two weeks.') },
  { key: 'logging', q: L('היו ארוחות, משקאות או נשנושים שלא נרשמו בימים שסומנו כשלמים?', 'Were meals, drinks or snacks left out on days marked complete?'), after: L('כדאי לתעד שבועיים מלאים לפני שמשנים יעד.', 'Log two full weeks before changing the target.') },
  { key: 'portions', q: L('חלק גדול מהכמויות נרשם לפי עין?', 'Were many amounts judged by eye?'), after: L('כדאי לשקול כמה מנות קבועות ולבדוק שוב בעוד שבועיים.', 'Weigh a few regular portions and look again in two weeks.') },
];
export interface TargetProposal { target: NutritionTarget; expenditure: Expenditure; reason: L10n; previous: NutritionTarget }
export type Calibration =
  | { status: 'off'; why: 'no_target' | 'not_automatic' | 'not_eligible' }
  | { status: 'collecting'; needs: Need[] }
  | { status: 'keep'; expenditure: Expenditure; text: L10n }
  | { status: 'ask'; expenditure: Expenditure; text: L10n }
  | { status: 'hold'; expenditure: Expenditure; text: L10n; until: string }
  | { status: 'propose'; expenditure: Expenditure; text: L10n; proposal: TargetProposal };
export interface CalibrateInput { profile: Profile; current: NutritionTarget | null; body: BodyMeasure[]; meals: Meal[]; marks: DiaryDay[]; today: string; checks?: Checks | null }

/** Reads weeks of data and at most suggests one small step. It never writes, never reacts to a single meal or weigh-in, and asks before it suggests. */
export function calibrate({ profile: p, current, body, meals, marks, today, checks }: CalibrateInput): Calibration {
  const C = CALIBRATION; if (!current) return { status: 'off', why: 'no_target' }; if (current.mode !== 'auto' || !current.goal) return { status: 'off', why: 'not_automatic' };
  const goal = current.goal; const weight = currentWeight(body, today); const elig = eligibility(p, weight, today); if (elig.status === 'track_only') return { status: 'off', why: 'not_eligible' };
  const { needs, expenditure: e } = evidence(body, meals, marks, today); const age = daysBetween(current.from, today);
  if (age < C.minTargetDays) needs.unshift({ key: 'target_age', have: Math.max(0, age), need: C.minTargetDays, text: L('ימים עם היעד הנוכחי', 'Days on the current target') });
  if (needs.length || !e || !weight) return { status: 'collecting', needs };
  const [lo, hi] = C.band[goal].map((b) => b * weight.kg) as [number, number]; const noise = e.rateError / 2; const off = e.kgPerWeek < lo - noise ? -1 : e.kgPerWeek > hi + noise ? 1 : 0;
  const v = Math.abs(e.kgPerWeek); const pace = v < 0.05 ? L('המשקל כמעט לא משתנה', 'Weight is barely changing') : e.kgPerWeek < 0 ? L(`המשקל יורד ב־${v} ק״ג בשבוע`, `Weight is going down by ${v} kg a week`) : L(`המשקל עולה ב־${v} ק״ג בשבוע`, `Weight is going up by ${v} kg a week`);
  if (goal === 'lose' && !elig.deficit) return { status: 'hold', expenditure: e, until: today, text: L('המשקל כבר נמוך יחסית לגובה. זה זמן טוב לעבור לשמירה.', 'Weight is now low for height. This is a good time to switch to maintaining.') };
  if (!off) return { status: 'keep', expenditure: e, text: L(`${pace.he}, כמו שמתאים למטרה. אין סיבה לשנות.`, `${pace.en}, in line with the goal. No reason to change.`) };
  // Sustained means the last two weeks still point the same way.
  const half = weightTrend(body.filter((b) => b.date <= today && b.date >= addDays(today, -C.windowDays))); const mid = half.filter((x) => x.date <= addDays(today, -14)).at(-1); const last = half.at(-1);
  const late = mid && last && last.date > mid.date ? ((last.trend - mid.trend) / daysBetween(mid.date, last.date)) * 7 : 0;
  if (off < 0 ? late >= lo : late <= hi) return { status: 'keep', expenditure: e, text: L('בשבועיים האחרונים הקצב חזר לטווח. כדאי להמשיך כרגיל.', 'The last two weeks are back in range. Carry on as usual.') };
  const review = addDays(today, C.holdDays);
  // The correction the data points to, then only a small part of it.
  const now = compareAt({ profile: p, weight, today, leanKg: recentLeanKg(body, today), calibration: calibrationOf(current), fatPct: recentFat(body, today) }); if (!now.expenditure || elig.status !== 'ok') return { status: 'collecting', needs: [] };
  const x = now.expenditure; const formula = x.total - x.calibration; if (e.kcal < x.resting * 1.1 || e.kcal > x.resting * 2.6) return { status: 'hold', expenditure: e, until: review, text: L('המספרים לא מסתדרים עם מה שהגוף צורך במנוחה. סביר שחלק מהאוכל לא נרשם. היעד נשאר.', 'The numbers do not fit what the body uses at rest. Some food was probably not logged. The target stays.') };
  const wanted = e.kcal + goalChange(goal, { total: e.kcal, resting: x.resting, kg: weight.kg, bmi: elig.bmi!, age: elig.age!, sex: p.sex, experience: p.experience, strength: activityOf(p).input.trainingPerWeek > 0, fatPct: recentFat(body, today) }) - current.macros.kcal;
  if (Math.sign(wanted) !== -off || Math.abs(wanted) < C.minStepShare * current.macros.kcal) return { status: 'keep', expenditure: e, text: L(`${pace.he}, אבל הצריכה בפועל (${e.intake} קק״ל בממוצע) שונה מהיעד. היעד עצמו נראה סביר, ואין צורך לפצות.`, `${pace.en}, but actual intake (${e.intake} kcal on average) differs from the target. The target itself looks reasonable, and there is nothing to make up for.`) };
  if (!checks) return { status: 'ask', expenditure: e, text: L(`${pace.he}, וזה שונה מהמתוכנן כבר כמה שבועות. לפני שמשנים יעד, ארבע שאלות קצרות.`, `${pace.en}, which has differed from plan for several weeks. Four short questions before changing anything.`) };
  const yes = CHECKS.find((c) => checks[c.key]); if (yes) return { status: 'hold', expenditure: e, until: review, text: yes.after };
  const step = to(clamp(wanted, -C.stepShare * current.macros.kcal, C.stepShare * current.macros.kcal), 10); const floor = goal === 'gain' ? 0 : Math.ceil(Math.max(x.resting, LIMITS.minKcal) / 10) * 10; const kcal = Math.max(current.macros.kcal + step, floor);
  const real = kcal - current.macros.kcal; if (Math.sign(real) !== -off) return { status: 'hold', expenditure: e, until: review, text: L('היעד כבר קרוב לרמת המנוחה ולא יורד עוד. אפשר לעבור לשמירה או להתייעץ עם דיאטן.', 'The target is already close to resting energy and will not go lower. Switch to maintaining, or talk to a dietitian.') };
  const o = now.options.find((q) => q.goal === goal)!; const protein = dailyProtein({ ...p, bodyGoal: goal }, weight.kg, p.heightCm!, elig.age!, kcal, e.kcal, recentLeanKg(body, today));
  const { macros } = splitMacros(kcal, referenceKg(weight.kg, p.heightCm!), protein.perKg, protein.weight); const width = (x.range.high - x.range.low) / 2; const calibration = Math.round(clamp(kcal - o.change - formula, -0.2 * formula, 0.2 * formula));
  const reason = L(`${pace.he} לפי ${e.weighIns} שקילות ו־${e.loggedDays} ימים שלמים, ולכן מוצע שינוי קטן של ${Math.abs(real)} קק״ל.`, `${pace.en} across ${e.weighIns} weigh-ins and ${e.loggedDays} complete days, so a small change of ${Math.abs(real)} kcal is suggested.`);
  const target: NutritionTarget = { ...o.target, macros, reason, range: around(kcal, width, x.resting), inputs: { ...o.target.inputs, calibration, expenditure: to(formula + calibration, 10), observed: e.kcal, observedDays: e.loggedDays, observedWeighIns: e.weighIns, previousKcal: current.macros.kcal } };
  return { status: 'propose', expenditure: e, text: reason, proposal: { target, expenditure: e, reason, previous: current } };
}

/** For background use. Without `marks` and answered `checks` there is never a proposal: the person is asked first, on the targets screen. */
export function proposeTarget(p: Profile, current: NutritionTarget, body: BodyMeasure[], meals: Meal[], today: string, marks: DiaryDay[] = [], checks: Checks | null = null): TargetProposal | null {
  const c = calibrate({ profile: p, current, body, meals, marks, today, checks }); return c.status === 'propose' ? c.proposal : null;
}
