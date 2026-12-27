import type { BodyMeasure, L10n, Macros, Meal, NutritionTarget, Profile } from '../model';
import { L, addDays, clamp, daysBetween, mean, round1 } from './util';

export const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725, very_high: 1.9 } as const;
export const ageOn = (birth: string, today: string) => { const a = +today.slice(0, 4) - +birth.slice(0, 4); return today.slice(5) < birth.slice(5) ? a - 1 : a; };

/** Mifflin–St Jeor. With sex unspecified, the midpoint of both constants is used and the result is wider. */
export const bmr = (kg: number, cm: number, age: number, sex: Profile['sex']) => 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : sex === 'female' ? -161 : -78);

export const proteinPerKg = (p: Pick<Profile, 'goals' | 'bodyGoal'>) => {
  const g = p.goals[0]; if (p.bodyGoal === 'lose' || g === 'recomposition') return 2.0;
  return g === 'hypertrophy' || g === 'strength' ? 1.8 : g === 'performance' || g === 'endurance' ? 1.6 : 1.4;
};
/* Water is drinks only: about 80% of EFSA's 2.0 / 2.5 L a day, the rest comes from food (efsa-2010-water). */
export interface TargetInput { profile: Profile; weightKg: number; today: string; expenditure?: number }
export interface TargetResult { target: NutritionTarget; bmr: number; tdee: number; minor: boolean }

export function initialTarget({ profile: p, weightKg, today, expenditure }: TargetInput): TargetResult | null {
  if (!p.birthDate || !p.heightCm) return null;
  const age = ageOn(p.birthDate, today); const minor = age < 18;
  const b = bmr(weightKg, p.heightCm, age, p.sex); const tdee = expenditure ?? b * ACTIVITY[p.activity];
  const bmi = weightKg / (p.heightCm / 100) ** 2;
  // Minors and people already lean/underweight never receive a deficit.
  const goal = p.bodyGoal === 'lose' && (minor || bmi < 20) ? 'maintain' : p.bodyGoal;
  let kcal = goal === 'lose' ? tdee - Math.min(500, tdee * 0.2) : goal === 'gain' ? tdee + clamp(tdee * 0.08, 150, 350) : tdee;
  kcal = Math.round(Math.max(kcal, b, 1200) / 10) * 10;
  const refKg = p.heightCm ? Math.min(weightKg, 27.5 * (p.heightCm / 100) ** 2) : weightKg; // avoids absurd protein at high body fat
  const protein = Math.round(refKg * (minor ? Math.min(1.6, proteinPerKg(p)) : proteinPerKg(p)));
  const fat = Math.round(Math.max(refKg * 0.8, (kcal * 0.25) / 9));
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const reason = minor ? L('מתחת לגיל 18 היעד הוא תחזוקה בלבד. לשינויי משקל כדאי להתייעץ עם רופא או דיאטן.', 'Under 18 the target is maintenance only. For weight change, talk to a doctor or dietitian.')
    : goal !== p.bodyGoal ? L('המשקל הנוכחי נמוך יחסית לגובה, לכן היעד הוא תחזוקה ולא גירעון.', 'Current weight is low for height, so the target is maintenance rather than a deficit.')
    : goal === 'lose' ? L('גירעון מתון, עד 20%, ששומר על מסת שריר.', 'A moderate deficit, up to 20%, that protects muscle.')
    : goal === 'gain' ? L('עודף קטן. עודף גדול מוסיף בעיקר שומן.', 'A small surplus. A large one mostly adds fat.') : L('תחזוקה לפי ההוצאה המשוערת.', 'Maintenance at estimated expenditure.');
  return { bmr: Math.round(b), tdee: Math.round(tdee), minor, target: { from: today, mode: 'auto', reason, waterMl: p.sex === 'female' ? 1600 : p.sex === 'male' ? 2000 : 1800, macros: { kcal, protein, carbs, fat, fiber: Math.round((kcal / 1000) * 14) } } };
}

export const sum = (ms: Macros[]): Macros => ms.reduce<Macros>((a, m) => ({ kcal: a.kcal + m.kcal, protein: a.protein + m.protein, carbs: a.carbs + m.carbs, fat: a.fat + m.fat, fiber: m.fiber === null ? a.fiber : (a.fiber ?? 0) + m.fiber }), { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null });
export const scale = (m: Macros, k: number): Macros => ({ kcal: round1(m.kcal * k), protein: round1(m.protein * k), carbs: round1(m.carbs * k), fat: round1(m.fat * k), fiber: m.fiber === null ? null : round1(m.fiber * k) });
export const mealTotal = (m: Meal) => sum(m.items.map((i) => i.macros));

export interface WeightPoint { date: string; raw: number; trend: number }
/** Exponentially smoothed weight, gap-aware, so one weigh-in barely moves it. */
export function weightTrend(body: BodyMeasure[]): WeightPoint[] {
  const pts = body.filter((b) => b.weightKg !== null).sort((a, b) => a.date.localeCompare(b.date)); const out: WeightPoint[] = [];
  for (const p of pts) {
    const prev = out.at(-1); const raw = p.weightKg!;
    const a = prev ? 1 - 0.9 ** Math.max(1, daysBetween(prev.date, p.date)) : 1;
    out.push({ date: p.date, raw, trend: prev ? prev.trend + a * (raw - prev.trend) : raw });
  }
  return out;
}

export interface Expenditure { kcal: number; loggedDays: number; weighIns: number; kgPerWeek: number }
/** Real expenditure from intake and weight trend. Null until there is a solid 3-week window. */
export function estimateExpenditure(body: BodyMeasure[], meals: Meal[], today: string): Expenditure | null {
  const from = addDays(today, -21);
  const w = body.filter((b) => b.weightKg !== null && b.date >= from && b.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  if (w.length < 6 || daysBetween(w[0]!.date, w.at(-1)!.date) < 14) return null;
  const days = new Map<string, number>(); for (const m of meals) if (m.date >= from && m.date < today) days.set(m.date, (days.get(m.date) ?? 0) + mealTotal(m).kcal);
  const full = [...days.values()].filter((k) => k >= 800); // half-logged days would fake a deficit
  if (full.length < 14) return null;
  const x = w.map((p) => daysBetween(w[0]!.date, p.date)), y = w.map((p) => p.weightKg!); const mx = mean(x), my = mean(y);
  const slope = x.reduce((s, v, i) => s + (v - mx) * (y[i]! - my), 0) / (x.reduce((s, v) => s + (v - mx) ** 2, 0) || 1);
  return { kcal: Math.round((mean(full) - slope * 7700) / 10) * 10, loggedDays: full.length, weighIns: w.length, kgPerWeek: round1(slope * 70) / 10 };
}

export interface TargetProposal { target: NutritionTarget; expenditure: Expenditure; reason: L10n }
/** At most every two weeks, only for a real difference, and never more than ±250 kcal per step. */
export function proposeTarget(p: Profile, current: NutritionTarget, body: BodyMeasure[], meals: Meal[], today: string): TargetProposal | null {
  if (current.mode !== 'auto' || daysBetween(current.from, today) < 14) return null;
  const e = estimateExpenditure(body, meals, today); const weight = weightTrend(body).at(-1)?.trend; if (!e || !weight) return null;
  const r = initialTarget({ profile: p, weightKg: weight, today, expenditure: e.kcal }); if (!r) return null;
  const delta = clamp(r.target.macros.kcal - current.macros.kcal, -250, 250); if (Math.abs(delta) < 100) return null;
  const kcal = current.macros.kcal + delta; if (kcal < r.bmr) return null;
  const { protein, fat } = r.target.macros; const macros = { ...r.target.macros, kcal, carbs: Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4)) };
  const reason = L(`לפי ${e.loggedDays} ימי תיעוד ו-${e.weighIns} שקילות, ההוצאה המשוערת היא ${e.kcal} קק״ל וקצב השינוי ${e.kgPerWeek} ק״ג בשבוע.`, `From ${e.loggedDays} logged days and ${e.weighIns} weigh-ins, estimated expenditure is ${e.kcal} kcal and weight is changing ${e.kgPerWeek} kg/week.`);
  return { target: { ...r.target, macros, reason }, expenditure: e, reason };
}
