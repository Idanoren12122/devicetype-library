import { describe, expect, it } from 'vitest';
import { type BodyMeasure, type DiaryDay, type Macros, type Meal, type MealItem, NutritionTarget, type Profile } from '../../src/shared/model';
import * as N from '../../src/shared/engine/nutrition';
import { addDays, daysBetween } from '../../src/shared/engine/util';
import { SOURCES } from '../../src/shared/content/sources';
import { ENERGY_REFS, NUTRITION_SOURCES } from '../../src/shared/content/nutrition-sources';

// Invented people only.
const TODAY = '2026-12-27';
const person = (o: Partial<Profile> = {}): Profile => ({
  name: 'T', birthDate: '1996-06-01', sex: 'male', heightCm: 180, experience: 'intermediate', goals: ['hypertrophy'], muscleGoals: {}, exerciseGoals: {}, daysPerWeek: 4, sessionMinutes: 60, preferredDays: [], equipment: [], gymId: null, priorityMuscles: [], limitations: [], favorites: [], dislikes: [],
  activity: 'sedentary', bodyGoal: 'maintain', movement: { steps: 6000, trainingPerWeek: 0, trainingMinutes: 0, otherMinutesPerWeek: 0 }, care: [], diet: [], principles: {}, onboardedAt: 1, ...o,
});
const move = (o: Partial<Profile['movement']>) => ({ steps: 6000, trainingPerWeek: 0, trainingMinutes: 0, otherMinutesPerWeek: 0, ...o });
const at = (kg: number, date = TODAY) => ({ kg, date });
const weigh = (date: string, kg: number | null): BodyMeasure => ({ date, weightKg: kg, fatPct: null, fatMethod: null, girths: {} });
const compare = (o: Partial<Profile> = {}, kg = 80, date = TODAY) => N.compareAt({ profile: person(o), weight: at(kg, date), today: TODAY });
const opt = (c: N.Comparison, g: N.EnergyGoal) => c.options.find((o) => o.goal === g)!;
const M = (o: Partial<Macros> = {}): Macros => ({ kcal: 200, protein: 10, carbs: 20, fat: 8, fiber: null, ...o });
const item = (macros: Macros, o: Partial<MealItem> = {}): MealItem => ({ name: 'x', foodId: null, grams: 100, macros, source: 'user', estimated: false, unit: 'g', per100: null, sourceId: null, sourceVersion: null, amountSource: 'weighed', range: null, fraction: 1, preparation: '', ...o });

describe('totals', () => {
  it('half of 150 g at 200 kcal and 10 g protein per 100 g is 150 kcal and 7.5 g', () => {
    // 200 × (150 × 0.5) / 100 = 150 · 10 × 75 / 100 = 7.5
    const eaten = N.portion(M(), 150, 0.5); expect(eaten.kcal).toBe(150); expect(eaten.protein).toBe(7.5);
  });
  it('keeps precision; rounding is left to the display', () => { expect(N.scale(M({ protein: 0.33 }), 0.5).protein).toBe(0.165); expect(N.sum(Array.from({ length: 10 }, () => M({ kcal: 0.1 }))).kcal).toBe(1); });
  it('scales micros and never invents the missing ones', () => {
    const s = N.scale(M({ micros: { sodium: 400 } }), 0.75); expect(s.micros).toEqual({ sodium: 300 }); expect(s.micros!.iron).toBeUndefined(); expect(s.fiber).toBeNull(); expect(N.scale(M(), 2)).not.toHaveProperty('micros');
  });
  it('a partial micro total is marked, a fully missing one is not zero', () => {
    const items = [{ macros: M({ fiber: 3, micros: { sodium: 300, iron: 2 } }) }, { macros: M({ micros: { sodium: 100 } }) }]; const r = N.sumMicros(items);
    expect(r.sodium).toEqual({ total: 400, known: 2, of: 2 }); expect(r.iron).toEqual({ total: 2, known: 1, of: 2 }); expect(r.calcium).toEqual({ total: 0, known: 0, of: 2 }); expect(r.fiber).toEqual({ total: 3, known: 1, of: 2 });
    expect(N.sum(items.map((i) => i.macros)).micros).toEqual({ sodium: 400 });
  });
});

describe('resting energy, worked by hand', () => {
  it('Mifflin–St Jeor for a man and a woman', () => {
    expect(N.bmr(80, 180, 30, 'male')).toBe(1780); // 800 + 1125 − 150 + 5
    expect(N.bmr(60, 165, 40, 'female')).toBe(1270.25); // 600 + 1031.25 − 200 − 161
    expect(N.bmr(80, 180, 30, 'unspecified')).toBe((1780 + 1614) / 2);
  });
  it('counts birthdays correctly', () => { expect(N.ageOn('2008-12-28', TODAY)).toBe(17); expect(N.ageOn('2008-12-27', TODAY)).toBe(18); });
});

describe('daily expenditure', () => {
  const a = (o: Partial<N.ActivityInput> = {}): N.ActivityInput => ({ activity: 'sedentary', steps: 6000, trainingPerWeek: 0, trainingMinutes: 0, otherMinutesPerWeek: 0, ...o });
  it('reproduces the FAO office day: 36.7 PAR-hours / 24 = 1.53', () => expect(N.activityLevel(a()).pal).toBeCloseTo(36.7 / 24, 6));
  it('jobs land inside the FAO lifestyle bands', () => {
    const pal = (x: Profile['activity']) => N.activityLevel(a({ activity: x, steps: null })).pal; expect(pal('sedentary')).toBeGreaterThan(1.4); expect(pal('light')).toBeLessThan(1.7);
    expect(pal('moderate')).toBeGreaterThanOrEqual(1.69); expect(pal('high')).toBeLessThan(2); expect(pal('very_high')).toBeGreaterThan(2);
  });
  it('training is one explicit part and is never counted twice', () => {
    // 4 × 60 min a week = 4/7 h a day × (3.5 − 1.4) / 24 = 0.05 of resting energy. For 1780 kcal: 89 kcal a day.
    const off = N.activityLevel(a()), on = N.activityLevel(a({ trainingPerWeek: 4, trainingMinutes: 60 })); expect(on.training).toBeCloseTo(0.05, 6); expect(on.pal - off.pal).toBeCloseTo(0.05, 6); expect(on.base).toBe(off.base);
    const x = N.dailyExpenditure(person({ movement: move({ trainingPerWeek: 4, trainingMinutes: 60 }) }), 80, 30).total - N.dailyExpenditure(person(), 80, 30).total; expect(x).toBeCloseTo(89, 6);
  });
  it('training four times a week does not change what the rest of the day is assumed to be', () => { for (const activity of ['sedentary', 'light', 'moderate', 'high'] as const) { const k = N.activityLevel(a({ activity })), t = N.activityLevel(a({ activity, trainingPerWeek: 4, trainingMinutes: 75 })); expect(t.base).toBe(k.base); expect(t.steps).toBe(k.steps); } });
  it('steps already contained in the job add nothing', () => {
    expect(N.activityLevel(a({ activity: 'moderate', steps: 10000 })).steps).toBe(0);
    expect(N.activityLevel(a({ steps: 12000 })).steps).toBeCloseTo(1.8 / 24, 6); // one extra hour of walking: (3.2 − 1.4) / 24
  });
  it('stays inside the sustainable limits', () => { expect(N.activityLevel(a({ activity: 'very_high', steps: 25000, trainingPerWeek: 14, trainingMinutes: 180, otherMinutesPerWeek: 3000 }))).toMatchObject({ pal: 2.4, capped: true }); expect(N.activityLevel(a({ steps: 0 })).pal).toBeGreaterThanOrEqual(1.4); });
  it('a full worked day with a rounded range', () => {
    // 1780 × (36.7/24 + 0.05) = 2810.9. Error: √(0.1² + (0.15/1.579)²) = 13.8% → 2425–3200, rounded to 50.
    const x = N.dailyExpenditure(person({ movement: move({ trainingPerWeek: 4, trainingMinutes: 60 }) }), 80, 30); expect(x.total).toBeCloseTo(1780 * (36.7 / 24 + 0.05), 6); expect(x.range.low).toBe(2400); expect(x.range.high).toBe(3200);
  });
  it('unknown answers widen the range and are listed', () => { const known = N.dailyExpenditure(person(), 80, 30), unknown = N.dailyExpenditure(person({ sex: 'unspecified', movement: move({ steps: null }) }), 80, 30, { weightAgeDays: 30 }); expect(unknown.assumed).toEqual(['steps']); expect(unknown.range.high - unknown.range.low).toBeGreaterThan(known.range.high - known.range.low); });
});

describe('eligibility', () => {
  const e = (o: Partial<Profile> = {}, w: N.WeightNow | null = at(80)) => N.eligibility(person(o), w, TODAY);
  it('asks for what is missing', () => { expect(e({ birthDate: null, heightCm: null }, null)).toMatchObject({ status: 'incomplete', missing: ['birth', 'height', 'weight'] }); expect(e({ heightCm: 90 })).toMatchObject({ status: 'incomplete', missing: ['check_numbers'] }); });
  it('an old weigh-in is not treated as current', () => { expect(e({}, at(80, addDays(TODAY, -61)))).toMatchObject({ status: 'incomplete', missing: ['weight_stale'], weightAgeDays: 61 }); expect(e({}, at(80, addDays(TODAY, -60))).status).toBe('ok'); });
  it.each(['pregnant', 'breastfeeding', 'eating_disorder', 'medical'] as const)('%s moves to tracking, with no number at all', (care) => { const c = compare({ care: [care], bodyGoal: 'lose' }); expect(c.eligibility.status).toBe('track_only'); expect(c.options).toEqual([]); expect(c.expenditure).toBeNull(); expect(N.initialTarget({ profile: person({ care: [care] }), weightKg: 80, today: TODAY })).toBeNull(); expect(N.CARE_TEXT[care].he.length).toBeGreaterThan(20); });
  it('minors and ages outside the formula move to tracking', () => { expect(compare({ birthDate: '2010-01-01' }).eligibility).toMatchObject({ status: 'track_only', care: ['minor'] }); expect(compare({ birthDate: '1940-01-01' }).eligibility.care).toEqual(['age_out_of_range']); });
  it('low weight for height never gets a deficit, but keeps the other two', () => {
    const c = compare({}, 58); // BMI 17.9
    expect(c.eligibility).toMatchObject({ status: 'ok', deficit: false, underweight: true }); expect(opt(c, 'lose').available).toBe(false); expect(opt(c, 'lose').conflicts[0]!.level).toBe('block'); expect(opt(c, 'maintain').available && opt(c, 'gain').available).toBe(true);
    expect(N.initialTarget({ profile: person({ bodyGoal: 'lose' }), weightKg: 58, today: TODAY })!.target.goal).toBe('maintain');
  });
  it('tracking only gets no target', () => expect(N.initialTarget({ profile: person({ bodyGoal: 'track' }), weightKg: 80, today: TODAY })).toBeNull());
});

describe('three goals for the same adult', () => {
  const c = compare({ movement: move({ trainingPerWeek: 4, trainingMinutes: 60 }) });
  it('worked example: maintain 2,810, lose 2,400, gain 3,020', () => {
    // BMI 80 / 1.8² = 24.69 → deficit 10% + 4.69 × 1% = 14.69% of 2810.9 = 413 → 2398 → 2400
    // Intermediate: 7.5% of 2810.9 = 210.8 (pace limit 0.35% × 80 × 7700 / 7 = 308 not reached) → 3021.7 → 3020
    expect(c.options.map((o) => [o.goal, o.target.macros.kcal])).toEqual([['lose', 2400], ['maintain', 2810], ['gain', 3020]]);
    // −410 × 7 / 7700 = −0.37 kg a week
    expect(opt(c, 'lose').weeklyKg).toBe(-0.37); expect(opt(c, 'maintain').change).toBe(0);
    // Lose: 2.0 × 80 = 160 g protein (640 kcal), fat 25% = 66.7 → 67 g (603 kcal), carbs (2400 − 640 − 603) / 4 = 289
    expect(opt(c, 'lose').target.macros).toMatchObject({ protein: 160, fat: 67, carbs: 289 });
  });
  it('the change is personal, not one fixed number', () => {
    const cut = (o: Partial<Profile>, kg: number) => opt(compare(o, kg), 'lose').change; expect(new Set([cut({}, 66), cut({}, 80), cut({}, 100), cut({ sex: 'female', heightCm: 160 }, 62)]).size).toBe(4);
    expect(Math.abs(opt(compare({}, 100), 'lose').changePct)).toBeGreaterThan(Math.abs(opt(compare({}, 66), 'lose').changePct));
    const up = (experience: Profile['experience']) => opt(compare({ experience, movement: move({ trainingPerWeek: 3, trainingMinutes: 60 }) }), 'gain').change; expect(up('beginner')).toBeGreaterThan(up('intermediate')); expect(up('intermediate')).toBeGreaterThan(up('advanced'));
  });
  it('every option stores what it was based on and passes the schema', () => {
    for (const o of c.options) { expect(NutritionTarget.safeParse(o.target).success).toBe(true); expect(o.target).toMatchObject({ method: N.METHOD, goal: o.goal, mode: 'auto', reviewOn: '2027-01-24' }); expect(o.target.inputs).toMatchObject({ weightKg: 80, weightDate: TODAY, heightCm: 180, trainingPerWeek: 4, resting: 1780 }); expect(o.target.range!.low).toBeLessThan(o.target.macros.kcal); expect(o.target.range!.high).toBeGreaterThan(o.target.macros.kcal); }
  });
  it('gaining without strength training is questioned', () => expect(opt(compare(), 'gain').conflicts.map((x) => x.code)).toContain('no_strength_training'));
  it('one odd weigh-in barely moves the numbers', () => { const body = Array.from({ length: 10 }, (_, i) => weigh(addDays(TODAY, i - 9), i === 9 ? 84 : 80)); expect(N.currentWeight(body, TODAY)!.kg).toBeLessThan(80.5); });
});

describe('properties over many people', () => {
  const people = (['male', 'female', 'unspecified'] as const).flatMap((sex) => [150, 165, 180, 200].flatMap((h) => [19, 21, 25, 31, 42].flatMap((b) => [19, 40, 70].flatMap((age) => (['sedentary', 'moderate', 'very_high'] as const).flatMap((activity) => (['beginner', 'advanced'] as const).map((experience) => ({ kg: Math.round(b * (h / 100) ** 2 * 10) / 10, b, p: person({ sex, heightCm: h, birthDate: `${2026 - age}-01-01`, activity, experience, movement: move({ trainingPerWeek: 3, trainingMinutes: 60 }) }) })))))));
  it(`holds for ${people.length} combinations`, () => {
    for (const { kg, p } of people) {
      const c = N.compareAt({ profile: p, weight: at(kg), today: TODAY }); const [lose, keep, gain] = [opt(c, 'lose'), opt(c, 'maintain'), opt(c, 'gain')]; const x = c.expenditure!; const tag = `${p.sex} ${p.heightCm} ${kg} ${p.birthDate} ${p.activity}`;
      for (const o of c.options) { const m = o.target.macros; expect(Math.abs(N.macroEnergy(m) - m.kcal), tag).toBeLessThanOrEqual(N.MACRO_TOLERANCE); expect(m.carbs, tag).toBeGreaterThan(0); expect(m.fat * 9, tag).toBeGreaterThanOrEqual(m.kcal * 0.2); expect(m.protein / N.referenceKg(kg, p.heightCm!), tag).toBeGreaterThan(1.55); expect(m.protein / kg).toBeLessThan(2.4); expect(m.carbs < 130 ? o.conflicts.some((q) => q.code === 'low_carbs') : true, tag).toBe(true); }
      expect(gain.change, tag).toBeGreaterThan(0); expect(gain.change, tag).toBeLessThanOrEqual(0.1 * x.total + 10); expect(Math.abs(keep.target.macros.kcal - x.total), tag).toBeLessThanOrEqual(5);
      if (lose.available) { expect(c.eligibility.bmi!, tag).toBeGreaterThanOrEqual(20); expect(lose.target.macros.kcal, tag).toBeGreaterThanOrEqual(Math.max(1200, x.resting)); expect(-lose.change, tag).toBeLessThanOrEqual(0.2 * x.total + 10); expect(-lose.change, tag).toBeLessThanOrEqual(510); expect(-lose.weeklyKg / kg, tag).toBeLessThanOrEqual(0.0075); }
      if (c.eligibility.bmi! < 20) expect(lose.available, tag).toBe(false);
    }
  });
  it('small budgets trim fat and protein to their floors and say so', () => { const r = N.splitMacros(1300, 80, 2); expect(r.macros.protein).toBe(128); expect(r.conflicts.map((c) => c.code)).toEqual(['protein_reduced', 'low_carbs']); expect(Math.abs(N.macroEnergy(r.macros) - 1300)).toBeLessThanOrEqual(N.MACRO_TOLERANCE); });
});

describe('manual and professional targets', () => {
  const c = compare(); const codes = (m: Parameters<typeof N.checkManual>[0], mode: 'manual' | 'professional' = 'manual', x = c) => N.checkManual(m, mode, x).map((q) => `${q.code}:${q.level}`);
  it('accepts numbers that add up', () => expect(codes({ kcal: 2600, protein: 160, carbs: 310, fat: 80 })).toEqual([])); // 640 + 1240 + 720 = 2600
  it('flags macros that do not add up', () => expect(codes({ kcal: 2600, protein: 160, carbs: 200, fat: 80 })).toEqual(['energy_mismatch:block']));
  it('a self-set crash target is stopped, a professional one is only questioned', () => { const low = { kcal: 1000, protein: 100, carbs: 90, fat: 27 }; expect(codes(low)).toContain('below_resting:block'); expect(codes(low, 'professional').every((x) => x.endsWith(':warn'))).toBe(true); });
  it('low weight cannot set its own deficit', () => expect(codes({ kcal: 1750, protein: 110, carbs: 220, fat: 47 }, 'manual', compare({}, 58))).toContain('low_weight:block'));
});

describe('the active target', () => {
  const t = (from: string, mode: 'auto' | 'professional' = 'auto') => ({ ...opt(compare(), 'maintain').target, from, mode });
  it('is one, the latest, and disappears when only tracking', () => {
    const all = [t('2026-12-20'), t('2026-11-01'), t('2027-01-05')]; expect(N.activeTarget(all, person(), TODAY)!.from).toBe('2026-12-20'); expect(N.activeTarget(all, person({ bodyGoal: 'track' }), TODAY)).toBeNull(); expect(N.activeTarget(all, person({ care: ['pregnant'] }), TODAY)).toBeNull();
    expect(N.activeTarget([t('2026-12-20', 'professional')], person({ care: ['pregnant'] }), TODAY)).not.toBeNull(); expect(N.activeTarget(all, person({ bodyGoal: 'track' }), TODAY, '2026-11-10')!.from).toBe('2026-11-01');
  });
});

describe('calibration', () => {
  const FROM = addDays(TODAY, -28); const NO: N.Checks = { activity: false, fluids: false, logging: false, portions: false };
  const profile = person({ movement: move({ trainingPerWeek: 4, trainingMinutes: 60 }) }); const target = (goal: N.EnergyGoal, from = FROM) => ({ ...opt(N.compareAt({ profile, weight: at(80), today: from }), goal).target, from });
  const meal = (date: string, kcal: number, o: Partial<MealItem> = {}): Meal => ({ date, at: 0, slot: 'lunch', note: '', scanId: null, items: [item(M({ kcal }), o)] });
  const span = (n: number) => Array.from({ length: n }, (_, i) => addDays(FROM, i)); const mark = (date: string, complete = true): DiaryDay => ({ date, complete, at: 1 });
  /** Weigh-ins every other day at a steady pace, with alternating ±0.1 kg noise. */
  const body = (start: number, perWeek: number) => span(29).filter((_, i) => i % 2 === 0).map((d, i) => weigh(d, start + (perWeek * daysBetween(FROM, d)) / 7 + (i % 2 ? 0.1 : -0.1)));
  const run = (goal: N.EnergyGoal, perWeek: number, kcal: number, o: Partial<N.CalibrateInput> = {}) => N.calibrate({ profile, current: target(goal), body: body(80, perWeek), meals: span(28).map((d) => meal(d, kcal)), marks: span(28).map((d) => mark(d)), today: TODAY, checks: NO, ...o });

  it('on track keeps the target', () => expect(run('lose', -0.4, 2400).status).toBe('keep'));
  it('sustained deviation asks first, then suggests one small step', () => {
    expect(run('lose', 0, 2400, { checks: null }).status).toBe('ask');
    const r = run('lose', 0, 2400); if (r.status !== 'propose') throw new Error(r.status); const { target: next, previous } = r.proposal;
    // Stable at 2400 means expenditure is about 2400. 5% of 2400 = 120 → 2280, still above resting energy (1780).
    expect(r.expenditure.kcal).toBe(2400); expect(previous.macros.kcal).toBe(2400); expect(next.macros.kcal).toBe(2280); expect(Math.abs(N.macroEnergy(next.macros) - 2280)).toBeLessThanOrEqual(2);
    expect(next.reviewOn).toBe(addDays(TODAY, 28)); expect(next.inputs).toMatchObject({ previousKcal: 2400, observed: 2400 }); expect(NutritionTarget.safeParse(next).success).toBe(true);
    expect(N.calibrationOf(next)).toBeLessThan(0); // the comparison keeps what was learned
    const again = opt(N.compareAt({ profile, weight: at(80), today: TODAY, calibration: N.calibrationOf(next) }), 'lose').target.macros.kcal; expect(Math.abs(again - 2280)).toBeLessThanOrEqual(30);
  });
  it.each(['activity', 'fluids', 'logging', 'portions'] as const)('a yes to %s holds the target', (k) => expect(run('lose', 0, 2400, { checks: { ...NO, [k]: true } }).status).toBe('hold'));
  it('losing too fast raises the target', () => { const r = run('lose', -1.3, 2400); if (r.status !== 'propose') throw new Error(r.status); expect(r.proposal.target.macros.kcal).toBe(2520); });
  it('eating differently from the target is not a reason to change it', () => expect(run('maintain', 0.4, 3250).status).toBe('keep')); // 3250 − 0.4 × 7700 / 7 = 2810: the target was right
  it('unlogged and partial days are never zero and never enough', () => {
    const some = span(28).filter((_, i) => i % 2 === 0); const missing = run('lose', 0, 2400, { meals: some.map((d) => meal(d, 2400)), marks: some.map((d) => mark(d)) }); expect(missing.status).toBe('collecting');
    expect(run('lose', 0, 2400, { marks: [] }).status).toBe('collecting'); expect(run('lose', 0, 2400, { marks: span(28).map((d) => mark(d, false)) }).status).toBe('collecting');
    const intake = N.completeIntake([meal(FROM, 2400), meal(addDays(FROM, 1), 300)], [mark(FROM), mark(addDays(FROM, 1), false), mark(addDays(FROM, 2))], FROM, TODAY); expect(intake.days).toEqual([{ date: FROM, kcal: 2400 }]); expect(intake.partial).toBe(1);
  });
  it('photo-only logging never leads to a proposal', () => { const r = run('lose', 0, 2400, { meals: span(28).map((d) => meal(d, 2400, { source: 'ai', estimated: true, amountSource: 'visual' })) }); if (r.status !== 'collecting') throw new Error(r.status); expect(r.needs.map((n) => n.key)).toEqual(['visual']); });
  it('an outlier weigh-in changes nothing', () => {
    const odd = body(80, -0.4).map((b, i) => (i === 14 ? { ...b, weightKg: 85 } : b)); expect(run('lose', -0.4, 2400, { body: odd }).status).toBe('keep');
    const pts = body(80, -0.4).map((b, i) => ({ date: b.date, kg: i === 7 ? 90 : b.weightKg! })); expect(N.robustSlope(pts).slope * 7).toBeCloseTo(-0.4, 1);
  });
  it('one weigh-in or one meal is never enough', () => { expect(run('lose', 0, 2400, { body: [weigh(TODAY, 83)] }).status).toBe('collecting'); const meals = [...span(28).map((d) => meal(d, 2400)), meal(addDays(TODAY, -1), 1500)]; expect(run('lose', -0.4, 2400, { meals }).status).toBe('keep'); });
  it('noisy weight says nothing', () => { const noisy = body(80, 0).map((b, i) => ({ ...b, weightKg: b.weightKg! + [2, -1.5, 0.4, -2.2, 1.6][i % 5]! })); expect(run('lose', 0, 2400, { body: noisy }).status).toBe('collecting'); });
  it('waits for a target to be in use, and never touches a manual or professional one', () => {
    expect(run('lose', 0, 2400, { current: target('lose', addDays(TODAY, -10)) }).status).toBe('collecting'); for (const mode of ['manual', 'professional'] as const) expect(run('lose', 0, 2400, { current: { ...target('lose'), mode } })).toEqual({ status: 'off', why: 'not_automatic' });
    expect(run('lose', 0, 2400, { profile: { ...profile, care: ['medical'] } })).toEqual({ status: 'off', why: 'not_eligible' }); expect(run('lose', 0, 2400, { current: null })).toEqual({ status: 'off', why: 'no_target' });
  });
  it('never goes below the floor', () => { const cur = { ...target('lose'), macros: M({ kcal: 1790, protein: 150, carbs: 175, fat: 54 }) }; const r = run('lose', 0, 1960, { current: cur }); expect(r.status === 'propose' ? r.proposal.target.macros.kcal : 1790).toBeGreaterThanOrEqual(1780); });
  it('in the background nothing is proposed without marks and answers', () => { const meals = span(28).map((d) => meal(d, 2400)), marks = span(28).map((d) => mark(d)); expect(N.proposeTarget(profile, target('lose'), body(80, 0), meals, TODAY)).toBeNull(); expect(N.proposeTarget(profile, target('lose'), body(80, 0), meals, TODAY, marks)).toBeNull(); expect(N.proposeTarget(profile, target('lose'), body(80, 0), meals, TODAY, marks, NO)).not.toBeNull(); });
});

describe('sources', () => {
  it('every id behind the calculation exists', () => { const ids = new Set(SOURCES.map((s) => s.id)); for (const r of ENERGY_REFS) expect(ids.has(r), r).toBe(true); for (const s of NUTRITION_SOURCES) expect(s.url).toBe(`https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/`); });
});

describe('protein planning across goals', () => {
  it('includes secondary lifting goals regardless of order', () => {
    for (const goals of [['health', 'strength'], ['strength', 'health']] as Profile['goals'][]) {
      expect(N.proteinPlan({ goals, bodyGoal: 'maintain' })).toEqual({ low: 1.6, aim: 1.8, high: 2 });
    }
  });
  it('distinguishes recorded lifting from no lifting in a deficit', () => {
    const base = person({ goals: ['health'], bodyGoal: 'lose' });
    expect(N.proteinPerKg(base)).toBe(1.6);
    expect(N.proteinPerKg({ ...base, movement: move({ trainingPerWeek: 3 }) })).toBe(2);
  });
});

it('keeps a moderate deficit distinct and uses DXA only above the reference', () => {
  const p = person({ bodyGoal: 'lose' });
  expect(N.dailyProtein(p, 80, 180, 68, 2300, 2500, 65)).toMatchObject({ older: true, weight: 80, perKg: 1.8 });
  expect(N.dailyProtein(p, 100, 170, 30, 2100, 2500, 84)).toMatchObject({ adjusted: true, weight: 84, perKg: 2 });
  expect(N.dailyProtein(p, 100, 170, 30, 2100, 2500, 101).adjusted).toBe(false);
});
