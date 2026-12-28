import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../../src/shared/content/exercises';
import { Exercise, PATTERNS, MUSCLES, type Equipment, type Pattern } from '../../src/shared/model';

const byId = new Map(EXERCISES.map((e) => [e.id, e]));

/** Lowercase, no niqqud, no quotes/geresh, dashes as spaces. */
const norm = (s: string) => s.normalize('NFKD').toLowerCase()
  .replace(/[-\u2010-\u2015\u05be_]/g, ' ')
  .replace(/[\u0591-\u05c7\u0300-\u036f]/g, '')
  .replace(/['"`´‘’“”׳״]/g, '')
  .replace(/\s+/g, ' ').trim();

const REQUIRED = `incline-machine-press incline-dumbbell-press incline-smith-press machine-chest-press barbell-bench-press
dumbbell-bench-press pec-deck cable-fly low-to-high-cable-fly lat-pulldown neutral-grip-pulldown single-arm-pulldown pull-up
single-arm-cable-row seated-cable-row low-row-machine chest-supported-row t-bar-row barbell-row dumbbell-row
machine-lateral-raise cable-lateral-raise dumbbell-lateral-raise reverse-pec-deck cable-rear-delt-fly face-pull
machine-shoulder-press dumbbell-shoulder-press preacher-curl machine-curl cable-curl incline-dumbbell-curl hammer-curl
barbell-curl bayesian-curl triceps-pushdown overhead-cable-extension machine-triceps-extension skull-crusher dips
close-grip-bench-press push-up lying-leg-curl seated-leg-curl leg-extension leg-press hack-squat back-squat goblet-squat
smith-squat belt-squat bulgarian-split-squat reverse-lunge step-up romanian-deadlift conventional-deadlift trap-bar-deadlift
hip-thrust glute-drive-machine cable-pull-through standing-calf-raise seated-calf-raise leg-press-calf-raise hip-adduction
hip-abduction cable-crunch machine-crunch hanging-leg-raise plank pallof-press back-extension machine-back-extension shrug
wrist-curl knee-to-wall-ankle-mobilization weighted-calf-stretch banded-pull-apart inverted-row band-row dumbbell-floor-press
glute-bridge nordic-curl kettlebell-swing overhead-press landmine-press`.split(/\s+/);

/** Generic words people type → the exercise they must resolve to. */
const GENERIC: Record<string, string> = {
  'חזה עליון': 'incline-machine-press', 'לחיצת חזה עליון': 'incline-machine-press', 'פרפר': 'pec-deck',
  'גב מלמעלה': 'lat-pulldown', 'משיכה מלמעלה': 'lat-pulldown', 'חתירה חד צדדית': 'single-arm-cable-row',
  'חתירה מלמטה': 'low-row-machine', 'כתף צידית': 'machine-lateral-raise', 'כתף אחורית': 'reverse-pec-deck',
  'יד קדמית': 'machine-curl', 'יד אחורית': 'triceps-pushdown', 'פשיטת מרפקים מעל הראש': 'overhead-cable-extension',
  'כפיפת ברכיים': 'lying-leg-curl', 'פשיטת ברכיים': 'leg-extension', 'תאומים': 'standing-calf-raise',
  'פתיחת ירכיים': 'hip-abduction', 'סגירת ירכיים': 'hip-adduction', 'מרחיקים': 'hip-abduction', 'מקרבים': 'hip-adduction',
  'גב תחתון': 'back-extension', 'בטן בכבל': 'cable-crunch', 'טי בר': 't-bar-row',
};

const CORE: Pattern[] = [
  'horizontal_press', 'incline_press', 'vertical_press', 'vertical_pull', 'horizontal_pull', 'lateral_raise', 'rear_delt',
  'elbow_flexion', 'elbow_extension', 'squat', 'hinge', 'lunge', 'knee_flexion', 'hip_extension', 'calf_raise', 'trunk_flexion',
];
const PROFILES: { name: string; has: Equipment[]; patterns: readonly Pattern[] }[] = [
  { name: 'full gym', has: ['machine', 'cable', 'barbell', 'dumbbell', 'smith', 'plate_loaded', 'bench', 'pullup_bar', 'bodyweight', 'band', 'kettlebell'], patterns: PATTERNS },
  { name: 'dumbbells + bench', has: ['dumbbell', 'bench', 'bodyweight'], patterns: [...CORE, 'fly'] },
  { name: 'bodyweight + band', has: ['bodyweight', 'band'], patterns: CORE },
];

describe('exercise library', () => {
  it('has unique kebab-case ids and contains every required id', () => {
    expect(byId.size).toBe(EXERCISES.length);
    expect(EXERCISES.filter((e) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.id)).map((e) => e.id)).toEqual([]);
    expect(REQUIRED.filter((r) => !byId.has(r))).toEqual([]);
  });

  it.each(EXERCISES.map((e) => [e.id, e] as const))('%s is valid', (_, e) => {
    const { id, ...data } = e;
    expect(Exercise.parse(data)).toEqual(data);
    expect(e.name.he).toMatch(/[א-ת]/);
    expect(e.name.en).toMatch(/^[\x20-\x7e]+$/);
    for (const [min, max, t] of [[3, 5, e.cues], [2, 4, e.mistakes]] as const) {
      expect(t.he.length).toBeGreaterThanOrEqual(min);
      expect(t.he.length).toBeLessThanOrEqual(max);
      expect(t.en).toHaveLength(t.he.length);
      expect(t.he.every((s) => /[א-ת]/.test(s))).toBe(true);
      expect(t.en.some((s) => /[א-ת]/.test(s))).toBe(false);
    }
    const muscles = [...e.primary, ...e.secondary];
    expect(new Set(muscles).size).toBe(muscles.length);

    const alts = e.alternatives.map((a) => byId.get(a));
    expect(alts.length).toBeGreaterThan(0);
    expect(alts).not.toContain(undefined);
    expect(e.alternatives).not.toContain(id);
    expect(new Set(e.alternatives).size).toBe(alts.length);
    expect(alts.some((a) => a!.equipment.join() !== e.equipment.join())).toBe(true);
    // Same-pattern options come before everything else, when the library has any.
    const same = alts.map((a) => a!.pattern === e.pattern);
    if (EXERCISES.some((o) => o.id !== id && o.pattern === e.pattern)) expect(same[0]).toBe(true);
    expect(same.lastIndexOf(true)).toBe(same.filter(Boolean).length - 1);
  });

  it('never maps the same name or alias to two exercises', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const e of EXERCISES) {
      const own = [e.name.he, e.name.en, ...e.aliases].map(norm);
      if (new Set(own).size !== own.length) clashes.push(`${e.id}: repeated inside`);
      for (const a of new Set(own)) {
        if (seen.has(a)) clashes.push(`${a}: ${seen.get(a)} / ${e.id}`);
        seen.set(a, e.id);
      }
    }
    expect(clashes).toEqual([]);
    for (const [word, id] of Object.entries(GENERIC)) expect([word, seen.get(norm(word))]).toEqual([word, id]);
  });

  it.each(PROFILES)('$name covers its patterns', ({ has, patterns }) => {
    const usable = EXERCISES.filter((e) => e.equipment.every((q) => has.includes(q)));
    const covered = new Set(usable.map((e) => e.pattern));
    expect(patterns.filter((p) => !covered.has(p))).toEqual([]);
  });

  it('trains every muscle directly', () => {
    const direct = new Set(EXERCISES.flatMap((e) => e.primary));
    expect(MUSCLES.filter((m) => !direct.has(m))).toEqual([]);
  });

  it('keeps a full-gym option for the main patterns under each single limitation', () => {
    const main: Pattern[] = ['horizontal_pull', 'vertical_pull', 'elbow_flexion', 'elbow_extension', 'knee_flexion', 'hip_extension'];
    for (const area of ['ankle', 'knee', 'hip', 'lower_back', 'shoulder', 'elbow', 'wrist', 'neck'] as const) {
      const ok = new Set(EXERCISES.filter((e) => !e.stresses.includes(area)).map((e) => e.pattern));
      expect([area, main.filter((p) => !ok.has(p))]).toEqual([area, []]);
    }
    const ankleSquats = EXERCISES.filter((e) => e.pattern === 'squat' && !e.stresses.includes('ankle')).map((e) => e.id);
    expect(ankleSquats).toContain('leg-press');
  });
});
