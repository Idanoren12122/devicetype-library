/**
 * The single source of truth for every synced entity.
 * Client (Dexie) and server (D1) both validate against these schemas.
 * Weights are always kg, lengths cm, dates local `YYYY-MM-DD`, instants epoch ms.
 */
import { z } from 'zod';

export const MUSCLES = [
  'chest_upper', 'chest', 'lats', 'upper_back', 'traps', 'lower_back',
  'front_delts', 'side_delts', 'rear_delts', 'biceps', 'triceps', 'forearms',
  'quads', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors', 'abs', 'obliques',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const EQUIPMENT = [
  'machine', 'cable', 'barbell', 'dumbbell', 'smith', 'plate_loaded', 'bench',
  'pullup_bar', 'bodyweight', 'band', 'kettlebell',
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const GOALS = ['hypertrophy', 'strength', 'endurance', 'performance', 'recomposition', 'health', 'mobility'] as const;
export type Goal = (typeof GOALS)[number];

export const PATTERNS = [
  'horizontal_press', 'incline_press', 'vertical_press', 'fly', 'vertical_pull', 'horizontal_pull',
  'lateral_raise', 'rear_delt', 'elbow_flexion', 'elbow_extension', 'squat', 'hinge', 'lunge',
  'knee_extension', 'knee_flexion', 'calf_raise', 'hip_adduction', 'hip_abduction', 'hip_extension',
  'trunk_flexion', 'trunk_extension', 'trunk_rotation', 'shrug', 'wrist', 'mobility',
] as const;
export type Pattern = (typeof PATTERNS)[number];

/** Joints/areas a user can flag; exercises declare which ones they load heavily. */
export const AREAS = ['ankle', 'knee', 'hip', 'lower_back', 'shoulder', 'elbow', 'wrist', 'neck'] as const;
export type Area = (typeof AREAS)[number];

export const LANGS = ['he', 'en'] as const;
export type Lang = (typeof LANGS)[number];
const text = (max = 2000) => z.string().max(max);
const L10n = z.object({ he: text(), en: text() });
export type L10n = z.infer<typeof L10n>;

const id = z.string().min(1).max(80);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ms = z.number().int().nonnegative();
const scale5 = z.number().int().min(1).max(5);
const muscle = z.enum(MUSCLES);
const goal = z.enum(GOALS);
const equipment = z.enum(EQUIPMENT);

/* ------------------------------------------------------------------ people */

export const Principles = z.object({
  workSets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(50),
  repMax: z.number().int().min(1).max(50),
  /** Target reps in reserve on work sets. 0 = technical failure. */
  rir: z.number().min(0).max(5),
  minHoursBetweenDirect: z.number().min(0).max(168),
  compoundFirst: z.boolean(),
  scheduledDeload: z.boolean(),
});
export type Principles = z.infer<typeof Principles>;

export const Profile = z.object({
  name: text(80),
  birthDate: date.nullable(),
  sex: z.enum(['male', 'female', 'unspecified']),
  heightCm: z.number().min(80).max(250).nullable(),
  experience: z.enum(['beginner', 'intermediate', 'advanced']),
  goals: z.array(goal).max(7), // ranked, first is primary
  muscleGoals: z.partialRecord(muscle, z.array(goal).max(3)),
  exerciseGoals: z.record(id, goal),
  daysPerWeek: z.number().int().min(1).max(7),
  sessionMinutes: z.number().int().min(15).max(240),
  preferredDays: z.array(z.number().int().min(0).max(6)).max(7), // 0 = Sunday
  equipment: z.array(equipment),
  gymId: id.nullable(),
  priorityMuscles: z.array(muscle),
  limitations: z.array(z.object({ area: z.enum(AREAS), kind: z.enum(['range', 'pain']), severity: z.enum(['mild', 'significant']), note: text(500) })).max(20),
  favorites: z.array(id).max(200),
  dislikes: z.array(id).max(200),
  activity: z.enum(['sedentary', 'light', 'moderate', 'high', 'very_high']),
  /** Nutrition goal, independent of the training goal. `track` = diary only, no numeric target. */
  bodyGoal: z.enum(['lose', 'maintain', 'gain', 'track']),
  /** Daily life and training are asked separately: training four times a week says nothing about the rest of the day. */
  movement: z.object({ steps: z.number().int().min(0).max(60000).nullable(), trainingPerWeek: z.number().min(0).max(14).nullable(), trainingMinutes: z.number().int().min(0).max(300).nullable(), otherMinutesPerWeek: z.number().int().min(0).max(3000).nullable() }).default({ steps: null, trainingPerWeek: null, trainingMinutes: null, otherMinutesPerWeek: null }),
  /** Self-declared situations in which the app only tracks and suggests a professional instead of setting a weight-change target. */
  care: z.array(z.enum(['pregnant', 'breastfeeding', 'eating_disorder', 'medical'])).default([]),
  diet: z.array(z.enum(['kosher', 'vegetarian', 'vegan', 'lactose_free', 'gluten_free'])),
  principles: Principles.partial(), // explicit personal overrides; engine fills the rest from goals
  onboardedAt: ms.nullable(),
});
export type Profile = z.infer<typeof Profile>;

export const NOTIFY = ['rest', 'workout', 'load_increase', 'trend', 'muscle_gap', 'nutrition', 'sleep', 'water', 'weekly', 'recovery', 'supplement'] as const;
export type NotifyKind = (typeof NOTIFY)[number];

/** What a person may take off the home screen. The workout itself always stays. */
export const HOME_PARTS = ['plan', 'week', 'sleep', 'insight', 'food'] as const;
export type HomePart = (typeof HOME_PARTS)[number];
export const Prefs = z.object({
  lang: z.enum(LANGS),
  units: z.enum(['kg', 'lb']),
  theme: z.enum(['system', 'light', 'dark']),
  restAutoStart: z.boolean(),
  restSound: z.boolean(),
  /** `training` came later: absent means shown. */
  modules: z.object({ nutrition: z.boolean(), recovery: z.boolean(), training: z.boolean().optional() }),
  /** Hidden home parts. Absent means everything shows. */
  homeHide: z.array(z.enum(HOME_PARTS)).max(HOME_PARTS.length).optional(),
  notify: z.partialRecord(z.enum(NOTIFY), z.boolean()),
  notifyTimes: z.object({ workout: text(5), nutrition: text(5), sleep: text(5), water: z.array(text(5)).max(8), weeklyDay: z.number().int().min(0).max(6), weekly: text(5) }),
  aiConsent: z.boolean(),
  /** Separate from the text coach: a meal photo leaves the device only with this. */
  photoConsent: z.boolean().default(false),
  hideCalories: z.boolean().default(false),
  quiet: z.object({ on: z.boolean(), from: text(5), to: text(5) }).default({ on: true, from: '22:30', to: '07:00' }),
  aiShare: z.object({ nutrition: z.boolean(), recovery: z.boolean(), body: z.boolean(), limitations: z.boolean() }),
});
export type Prefs = z.infer<typeof Prefs>;

/* --------------------------------------------------------------- exercises */

export const Exercise = z.object({
  name: L10n,
  aliases: z.array(text(80)).max(30),
  pattern: z.enum(PATTERNS),
  compound: z.boolean(),
  unilateral: z.boolean(),
  equipment: z.array(equipment).min(1),
  primary: z.array(muscle).min(1),
  secondary: z.array(muscle),
  /** Limb areas under notable load; used to filter for limitations. */
  stresses: z.array(z.enum(AREAS)),
  /** 1 (free, needs balance) .. 5 (fully supported/guided). */
  stability: z.number().int().min(1).max(5),
  /** Default load recording. perSide = number logged is for each side. */
  load: z.enum(['total', 'perSide', 'bodyweight']),
  increment: z.number().min(0.25).max(50), // kg, typical smallest jump
  cues: z.object({ he: z.array(text(300)).max(10), en: z.array(text(300)).max(10) }),
  mistakes: z.object({ he: z.array(text(300)).max(10), en: z.array(text(300)).max(10) }),
  alternatives: z.array(id).max(12),
  /** Taken off the list by its owner. Kept because logged workouts still refer to it. */
  hidden: z.boolean().optional(),
});
export type Exercise = z.infer<typeof Exercise>;
export type LibraryExercise = Exercise & { id: string };

export const Gym = z.object({ name: text(80), equipment: z.array(equipment) });
export type Gym = z.infer<typeof Gym>;

/** A concrete machine/variant. Histories of different machines are never compared. */
export const Machine = z.object({
  exerciseId: id,
  gymId: id.nullable(),
  name: text(80),
  increment: z.number().min(0.25).max(50).nullable(),
  load: z.enum(['total', 'perSide', 'bodyweight']).nullable(),
  note: text(500),
});
export type Machine = z.infer<typeof Machine>;

export const ExerciseNote = z.object({ exerciseId: id, machineId: id.nullable(), text: text(1000), at: ms });
export type ExerciseNote = z.infer<typeof ExerciseNote>;

/* ---------------------------------------------------------------- programs */

export const ProgramItem = z.object({
  id,
  exerciseId: id,
  machineId: id.nullable(),
  sets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(100),
  repMax: z.number().int().min(1).max(100),
  rir: z.number().min(0).max(5),
  restSec: z.number().int().min(0).max(900).nullable(), // null = smart
  /** null = smart ramp, [] = none, otherwise fixed routine. */
  warmup: z.array(z.object({ pct: z.number().min(0).max(1), reps: z.number().int().min(1).max(30) })).max(8).nullable(),
  note: text(500),
});
export type ProgramItem = z.infer<typeof ProgramItem>;

export const ProgramDay = z.object({ id, name: text(80), items: z.array(ProgramItem).max(30) });
export type ProgramDay = z.infer<typeof ProgramDay>;

export const PROGRAM_KINDS = ['full_body', 'upper_lower', 'ppl', 'custom'] as const;
export const Program = z.object({
  name: text(100),
  kind: z.enum(PROGRAM_KINDS),
  active: z.boolean(),
  days: z.array(ProgramDay).min(1).max(14),
  revision: z.number().int().min(1),
  origin: z.enum(['generated', 'manual', 'shared', 'template', 'coach']),
  rationale: z.array(L10n).max(30),
  createdAt: ms,
  /** Where a copy came from, so a newer version of a template can be offered (never applied over the copy). */
  source: z.object({ kind: z.enum(['template', 'share']), id: text(80), version: z.number().int() }).nullable().default(null),
});
export type Program = z.infer<typeof Program>;

export const ProgramRevision = z.object({
  programId: id, revision: z.number().int(), name: text(100), kind: z.enum(PROGRAM_KINDS),
  days: z.array(ProgramDay).max(14), reason: text(500), actor: z.enum(['user', 'engine', 'coach']), at: ms,
});
export type ProgramRevision = z.infer<typeof ProgramRevision>;

export const Template = z.object({ name: text(100), items: z.array(ProgramItem).max(30) });
export type Template = z.infer<typeof Template>;

/* ---------------------------------------------------------------- training */

export const SessionItem = ProgramItem.extend({
  skipped: z.boolean(),
  replacedFrom: id.nullable(),
});
export type SessionItem = z.infer<typeof SessionItem>;

export const Session = z.object({
  name: text(100),
  date,
  startedAt: ms,
  endedAt: ms.nullable(),
  status: z.enum(['active', 'done']),
  programId: id.nullable(),
  programRevision: z.number().int().nullable(),
  dayId: id.nullable(),
  gymId: id.nullable(),
  items: z.array(SessionItem).max(40),
  readiness: scale5.nullable(),
  note: text(2000),
});
export type Session = z.infer<typeof Session>;

export const SetLog = z.object({
  sessionId: id,
  itemId: id,
  exerciseId: id,
  machineId: id.nullable(),
  kind: z.enum(['warmup', 'work']),
  order: z.number(),
  weight: z.number().min(0).max(2000).nullable(), // null = unknown, never guessed
  load: z.enum(['total', 'perSide', 'bodyweight']),
  reps: z.number().int().min(0).max(500),
  repsMax: z.number().int().min(0).max(500).nullable(), // user remembered a range, e.g. 5–6
  partials: z.number().int().min(0).max(100),
  side: z.enum(['both', 'left', 'right']),
  rir: z.number().min(0).max(10).nullable(),
  failure: z.boolean(),
  technique: z.enum(['good', 'ok', 'poor']).nullable(),
  rom: z.enum(['full', 'reduced']).nullable(),
  pain: z.number().int().min(0).max(10).nullable(),
  painNote: text(300),
  restTargetSec: z.number().int().min(0).max(3600).nullable(),
  restSec: z.number().int().min(0).max(7200).nullable(), // rested before this set
  /** true only when the start of this set was marked; otherwise restSec is derived from logging times and set length. */
  restMeasured: z.boolean().default(false),
  certainty: z.enum(['exact', 'estimated', 'unverified']),
  note: text(500),
  at: ms,
});
export type SetLog = z.infer<typeof SetLog>;

/* -------------------------------------------------------------------- body */

export const BodyMeasure = z.object({
  date, weightKg: z.number().min(20).max(400).nullable(), fatPct: z.number().min(2).max(70).nullable(),
  fatMethod: z.enum(['bia', 'dexa', 'caliper', 'visual', 'other']).nullable(),
  girths: z.partialRecord(z.enum(['chest', 'waist', 'hips', 'arm', 'thigh', 'calf', 'shoulders', 'neck']), z.number().min(10).max(300)),
});
export type BodyMeasure = z.infer<typeof BodyMeasure>;

/* --------------------------------------------------------------- nutrition */

export const MICRO_UNITS = {
  sugars: 'g', satFat: 'g', transFat: 'g', cholesterol: 'mg', sodium: 'mg', potassium: 'mg', calcium: 'mg', iron: 'mg', magnesium: 'mg', phosphorus: 'mg', zinc: 'mg',
  vitA: 'µg', vitC: 'mg', vitD: 'µg', vitE: 'mg', vitB1: 'mg', vitB2: 'mg', vitB3: 'mg', vitB6: 'mg', folate: 'µg', vitB12: 'µg',
} as const;
export type Micro = keyof typeof MICRO_UNITS;
export const MICROS = Object.keys(MICRO_UNITS) as [Micro, ...Micro[]];

export const Macros = z.object({
  kcal: z.number().min(0).max(20000), protein: z.number().min(0).max(2000), carbs: z.number().min(0).max(3000),
  fat: z.number().min(0).max(1500), fiber: z.number().min(0).max(500).nullable(),
  /** Optional details. A key that is absent is unknown, never zero. Units: MICRO_UNITS. */
  micros: z.partialRecord(z.enum(MICROS), z.number().min(0).max(1_000_000)).optional(),
});
export type Macros = z.infer<typeof Macros>;

export const FOOD_SOURCES = ['user', 'moh', 'off', 'usda', 'ai', 'quick'] as const;
export const Food = z.object({
  name: text(200), brand: text(120), barcode: text(32).nullable(),
  /** Values per 100 of `basis`. Volume is never converted to weight unless `density` (g/ml) is known. */
  per100: Macros,
  basis: z.enum(['g', 'ml']).default('g'),
  density: z.number().min(0.1).max(5).nullable().default(null),
  preparation: z.enum(['raw', 'cooked']).nullable().default(null),
  servings: z.array(z.object({ name: text(60), g: z.number().min(0.1).max(5000) })).max(20),
  source: z.enum(FOOD_SOURCES), sourceId: text(80).nullable(),
  /** Dataset release or fetch date the values were taken from. */
  sourceVersion: text(40).nullable().default(null),
  favorite: z.boolean(), estimated: z.boolean(), usedAt: ms.nullable(),
});
export type Food = z.infer<typeof Food>;

export const MealItem = z.object({
  name: text(200), foodId: id.nullable(), grams: z.number().min(0).max(10000).nullable(),
  /** Values for the amount actually eaten (after `fraction`). */
  macros: Macros, source: z.enum(FOOD_SOURCES), estimated: z.boolean(),
  /** `grams` holds the served amount in this unit. */
  unit: z.enum(['g', 'ml']).default('g'),
  /** Snapshot of the values used, so amounts can be edited offline and later food edits never rewrite the diary. */
  per100: Macros.nullable().default(null),
  sourceId: text(80).nullable().default(null), sourceVersion: text(40).nullable().default(null),
  amountSource: z.enum(['weighed', 'label', 'household', 'user', 'visual', 'unknown']).default('user'),
  range: z.object({ low: z.number().min(0), high: z.number().min(0) }).nullable().default(null),
  fraction: z.number().min(0).max(1).default(1),
  preparation: text(60).default(''),
});
export type MealItem = z.infer<typeof MealItem>;

export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const Meal = z.object({ date, at: ms, slot: z.enum(MEAL_SLOTS), items: z.array(MealItem).max(60), note: text(500), scanId: id.nullable().default(null) });
export type Meal = z.infer<typeof Meal>;

/** Saved meal or recipe; macros are derived from items / portions. */
export const Recipe = z.object({
  name: text(120), kind: z.enum(['meal', 'recipe']), portions: z.number().min(0.25).max(100),
  /** Final cooked weight of the whole recipe, when known: lets a portion be logged by weight. */
  yieldG: z.number().min(1).max(50000).nullable().default(null),
  items: z.array(MealItem).max(60), instructions: text(4000), favorite: z.boolean(),
});
export type Recipe = z.infer<typeof Recipe>;

export const NutritionTarget = z.object({
  from: date, macros: Macros, waterMl: z.number().min(0).max(10000),
  mode: z.enum(['auto', 'manual', 'professional']), reason: L10n,
  goal: z.enum(['lose', 'maintain', 'gain']).nullable().default(null),
  range: z.object({ low: z.number(), high: z.number() }).nullable().default(null),
  /** Method version and the inputs it saw, so an old target can always be explained. */
  method: text(40).default(''), inputs: z.record(z.string().max(40), z.union([z.string().max(80), z.number(), z.null()])).default({}),
  reviewOn: date.nullable().default(null),
});
export type NutritionTarget = z.infer<typeof NutritionTarget>;

/** Marks whether a day's diary is whole. Days without a mark are never treated as zero intake. */
export const DiaryDay = z.object({ date, complete: z.boolean(), at: ms });
export type DiaryDay = z.infer<typeof DiaryDay>;

/** A photo / label / barcode reading waiting for review. Holds the reading and the corrections, never the image. */
export const Scan = z.object({
  date, at: ms, status: z.enum(['needs_review', 'confirmed', 'discarded', 'pending_offline']), kind: z.enum(['plate', 'packaged', 'label', 'barcode', 'mixed']),
  model: text(80), reading: z.unknown(), items: z.array(MealItem).max(40),
  corrections: z.array(z.object({ item: text(200), field: z.enum(['name', 'grams', 'fraction', 'preparation', 'removed', 'added']), from: text(200), to: text(200) })).max(100), mealId: id.nullable(),
});
export type Scan = z.infer<typeof Scan>;

export const Water = z.object({ date, ml: z.number().min(1).max(5000), at: ms });
export type Water = z.infer<typeof Water>;
export const Supplement = z.object({ name: text(100), dose: text(60), active: z.boolean(), /** Daily reminder, wall-clock time. */ remind: text(5).nullable().optional() });
export type Supplement = z.infer<typeof Supplement>;
export const SupplementLog = z.object({ supplementId: id, date, at: ms });
export type SupplementLog = z.infer<typeof SupplementLog>;

/* ---------------------------------------------------------------- recovery */

export const Sleep = z.object({
  date, // the morning you woke up
  bedAt: ms.nullable(), wakeAt: ms.nullable(), minutes: z.number().int().min(0).max(1440), quality: scale5.nullable(),
  /** true: `minutes` is time asleep. false: only time in bed is known. */
  asleepKnown: z.boolean().default(true), inBedMinutes: z.number().int().min(0).max(1440).nullable().default(null), tz: text(60).default(''),
});
export type Sleep = z.infer<typeof Sleep>;
export const Recovery = z.object({
  date, fatigue: scale5.nullable(), soreness: scale5.nullable(), stress: scale5.nullable(),
  readiness: scale5.nullable(), motivation: scale5.nullable(), soreMuscles: z.array(muscle), note: text(1000),
});
export type Recovery = z.infer<typeof Recovery>;

/** One row per change of goals, so progress can be read against the goal that applied then. */
export const GoalLog = z.object({ date, at: ms, goals: z.array(goal).max(7), bodyGoal: z.enum(['lose', 'maintain', 'gain', 'track']), note: text(300) });
export type GoalLog = z.infer<typeof GoalLog>;

/* --------------------------------------------------------- recommendations */

export const CERTAINTY = ['low', 'moderate', 'high'] as const;
export const Recommendation = z.object({
  kind: z.enum(['load_increase', 'load_decrease', 'plateau', 'volume', 'rest', 'rep_range', 'program_change', 'exercise_swap', 'nutrition_target', 'recovery', 'muscle_gap', 'goal_change']),
  /** Stable key so the engine never re-raises the same open suggestion. */
  key: text(200),
  title: L10n, reason: L10n,
  data: z.array(z.object({ label: L10n, value: text(200) })).max(20),
  sourceIds: z.array(id).max(10),
  certainty: z.enum(CERTAINTY),
  alternatives: z.array(L10n).max(6),
  /** What "accept" does. Applied by the app, never silently. */
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('none') }),
    z.object({ type: z.literal('replace_program'), programId: id, days: z.array(ProgramDay).max(14) }),
    z.object({ type: z.literal('set_target'), target: NutritionTarget }),
    z.object({ type: z.literal('set_principles'), principles: Principles.partial() }),
  ]),
  status: z.enum(['open', 'accepted', 'dismissed', 'undone']),
  createdAt: ms, respondedAt: ms.nullable(),
  /** Filled later by comparing metrics before/after. */
  outcome: z.object({ at: ms, verdict: z.enum(['helped', 'no_change', 'worse', 'unclear']), note: L10n }).nullable(),
  baseline: z.record(z.string().max(60), z.number()).nullable(),
});
export type Recommendation = z.infer<typeof Recommendation>;

/* ------------------------------------------------------------------- coach */

export const Conversation = z.object({ title: text(120), createdAt: ms, updatedAt: ms });
export type Conversation = z.infer<typeof Conversation>;
export const ChatMessage = z.object({
  conversationId: id, at: ms, role: z.enum(['user', 'assistant', 'tool']),
  text: text(20000),
  /** Raw provider blocks, replayed verbatim (append-only). null for on-device replies. */
  raw: z.unknown().nullable(),
  via: z.enum(['device', 'ai']),
  chips: z.array(z.object({ kind: text(30), ref: text(120), label: text(200) })).max(30),
});
export type ChatMessage = z.infer<typeof ChatMessage>;

/* ---------------------------------------------------------------- registry */

export const SCHEMAS = {
  profile: Profile, prefs: Prefs, exercise: Exercise, gym: Gym, machine: Machine, exerciseNote: ExerciseNote,
  program: Program, programRevision: ProgramRevision, template: Template, session: Session, set: SetLog,
  body: BodyMeasure, food: Food, meal: Meal, recipe: Recipe, nutritionTarget: NutritionTarget, water: Water,
  diaryDay: DiaryDay, scan: Scan, goalLog: GoalLog,
  supplement: Supplement, supplementLog: SupplementLog, sleep: Sleep, recovery: Recovery,
  recommendation: Recommendation, conversation: Conversation, message: ChatMessage,
} as const;
export type EntityType = keyof typeof SCHEMAS;
export type Entity<T extends EntityType> = z.infer<(typeof SCHEMAS)[T]>;
export type WithId<T> = T & { id: string };
export const ENTITY_TYPES = Object.keys(SCHEMAS) as EntityType[];

/** Entities that exist once per account and use a fixed id equal to the type. */
export const SINGLETONS: readonly EntityType[] = ['profile', 'prefs'];

/** One synced change. `hlc` orders concurrent edits; the server assigns `seq`. */
export const Change = z.object({
  id, type: z.enum(ENTITY_TYPES as [EntityType, ...EntityType[]]),
  hlc: z.string().regex(/^\d{13}-\d{4}-[a-z0-9]{8}$/),
  deleted: z.boolean(),
  /** The server version this edit started from. A different one on the server means two devices edited the same record. */
  base: z.string().max(40).nullable().optional(),
  data: z.unknown(), // validated against SCHEMAS[type] when !deleted
});
export type Change = z.infer<typeof Change>;

/* ------------------------------------------------------- shared & catalog */

/** What leaves an account when a program is shared: structure only. */
export const SharedProgram = z.object({
  v: z.literal(1), name: text(100), kind: z.enum(PROGRAM_KINDS), days: z.array(ProgramDay).min(1).max(14),
  /** Definitions of custom exercises used by the program. */
  exercises: z.record(id, Exercise),
});
export type SharedProgram = z.infer<typeof SharedProgram>;

/** Admin-managed content delivered to every client. No personal data. */
export const Catalog = z.object({
  version: z.number().int(),
  minClient: text(20).nullable(),
  announcement: L10n.nullable(),
  registration: z.enum(['open', 'invite']),
  principles: Principles.partial(), // default overrides for new users
  exercises: z.record(id, Exercise.partial()), // overrides/additions by id
  templates: z.array(z.object({ id, version: z.number().int().min(1).default(1), description: L10n, program: SharedProgram })).max(100),
});
export type Catalog = z.infer<typeof Catalog>;
