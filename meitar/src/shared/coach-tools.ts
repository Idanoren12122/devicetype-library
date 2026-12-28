/**
 * Tools the AI coach may call. They run on the device against the active account's own data.
 * `COACH_TOOLS` is what the model sees (plain JSON Schema, byte-stable for prompt caching); `TOOL_INPUT` is what the
 * device enforces before anything runs. tests/unit/coach.test.ts keeps the two in step.
 */
import { z } from 'zod';

type Tool = { name: string; description: string; input_schema: { type: 'object'; properties: Record<string, unknown>; required: string[]; additionalProperties: false } };
const t = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = Object.keys(properties)): Tool => ({ name, description, input_schema: { type: 'object', properties, required, additionalProperties: false } });
const str = (description: string) => ({ type: 'string', description });
const num = (description: string) => ({ type: 'number', description });
const nul = (type: string, description: string) => ({ type: [type, 'null'], description });
const EX = str('Exercise id from find_exercise or from the current workout');

export const COACH_TOOLS: Tool[] = [
  t('get_today', 'Current state: active workout with logged sets and next exercise, or the next planned workout; today’s nutrition, sleep and check-in if tracked and shared.'),
  t('find_exercise', 'Look up exercises by name, nickname or muscle (Hebrew or English). Returns ids.', { query: str('Name or muscle') }),
  t('get_exercise_history', 'Recent sessions, records, trend and load advice for one exercise. Different machines are reported separately and are not comparable.', { exercise_id: EX }),
  t('analyze_plateau', 'Tests possible explanations for stalled progress against logged data. Each is supported (a finding), not_supported or unknown (only a hypothesis).', { exercise_id: EX }),
  t('get_volume', 'Weekly direct and indirect work sets per muscle for the last N weeks.', { weeks: { type: 'integer', description: '1-12' } }),
  t('get_program', 'The active program with days, exercises, sets, rep ranges and recent revisions.'),
  t('get_nutrition', 'Targets, logged intake for the last N days, body-weight trend and estimated expenditure.', { days: { type: 'integer', description: '1-30' } }),
  t('compare_nutrition_goals', 'Runs the calorie calculator for losing, maintaining and gaining with the user’s own data. Read only: the goal is not changed.'),
  t('get_recovery', 'Sleep and check-ins for the last N days, and whether sleep is associated with performance.', { days: { type: 'integer', description: '1-60' } }),
  t('search_evidence', 'Search the vetted scientific library. Always try this before search_new_studies.', { query: str('General English keywords without personal details, e.g. "rep range hypertrophy trained"') }),
  t('search_new_studies', 'Search PubMed for reviews and trials when search_evidence has nothing that fits. Results are new and unreviewed: usable to inform an answer, never as source_ids for a program change.', { query: str('2-5 general English topic words, no personal details, e.g. "rest interval hypertrophy"') }),
  t('search_food', 'Search food databases for nutrition values per 100 g.', { query: str('Food name') }),
  t('start_workout', 'Start the next planned workout, or a specific program day.', { day_id: nul('string', 'Program day id, null for next') }),
  t('log_set', 'Log a work set the user says they performed, in the active workout. Refused unless the user stated the numbers or referred to the previous set ("same weight").', {
    exercise_id: EX, weight_kg: nul('number', 'Load in kg; null if the user did not say'), reps: { type: 'integer', description: 'Full reps. For "6 each side" this is 6, never 12' }, partials: { type: 'integer', description: 'Partial reps, 0 if none. 5.5 reps = 5 full and 1 partial' },
    side: { type: 'string', enum: ['both', 'left', 'right'] }, rir: nul('number', 'Reps in reserve if stated'), warmup: { type: 'boolean' } }),
  t('edit_last_set', 'Correct the most recently logged set, or the most recent set of one exercise.', { exercise_id: nul('string', 'Exercise id, null for the most recent set'), weight_kg: nul('number', 'New load, null = unchanged'), reps: nul('integer', 'New reps, null = unchanged') }),
  t('delete_last_set', 'Remove the most recently logged set of the active workout.'),
  t('swap_exercise', 'Replace an exercise in the active workout only.', { from_exercise_id: EX, to_exercise_id: EX }),
  t('skip_exercise', 'Skip an exercise in the active workout only.', { exercise_id: EX }),
  t('log_meal', 'Prepare a meal for the diary. It becomes a draft card that the user must approve; it is not saved until then. Use values from search_food when possible; otherwise your estimate, which will be marked as an estimate.', {
    slot: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
    items: { type: 'array', items: { type: 'object', properties: { name: str('Food'), food_id: nul('string', 'Id from search_food'), grams: num('Amount in grams'), kcal: num('kcal for this amount'), protein: num('g'), carbs: num('g'), fat: num('g') }, required: ['name', 'food_id', 'grams', 'kcal', 'protein', 'carbs', 'fat'], additionalProperties: false } } }),
  t('adjust_meal_draft', 'Change how much of each item in the open meal draft was eaten. Recalculates and shows the draft again for approval.', {
    items: { type: 'array', items: { type: 'object', properties: { name: str('Item name as in the draft'), fraction: num('Share eaten, 0 to 1') }, required: ['name', 'fraction'], additionalProperties: false } } }),
  t('log_sleep', 'Log last night’s sleep.', { hours: num('Hours slept, as the user said') }),
  t('log_body_weight', 'Log body weight for today.', { kg: num('Weight in kg, as the user said') }),
  t('propose_program_change', 'Propose changes to the active program. Shown to the user for approval; nothing changes until they accept.', {
    reason_he: str('Short reason in Hebrew'), reason_en: str('Short reason in English'), certainty: { type: 'string', enum: ['low', 'moderate', 'high'] }, source_ids: { type: 'array', items: { type: 'string' }, description: 'Ids returned by search_evidence in this conversation; empty if none' },
    changes: { type: 'array', items: { type: 'object', properties: { day_id: str('Program day id'), exercise_id: EX, op: { type: 'string', enum: ['update', 'remove', 'add', 'replace'] }, new_exercise_id: nul('string', 'For replace'), sets: nul('integer', 'null = unchanged'), rep_min: nul('integer', 'null = unchanged'), rep_max: nul('integer', 'null = unchanged'), rir: nul('number', 'null = unchanged') }, required: ['day_id', 'exercise_id', 'op', 'new_exercise_id', 'sets', 'rep_min', 'rep_max', 'rir'], additionalProperties: false } } }),
  t('propose_nutrition_target', 'Propose new daily targets. Shown for approval. Rejected if below safe limits, for minors in a deficit, or when the profile calls for a professional.', { kcal: num('kcal'), protein: num('g'), carbs: num('g'), fat: num('g'), reason_he: str('Hebrew'), reason_en: str('English') }),
];

const id = z.string().min(1).max(80), query = z.string().trim().min(1).max(120), none = z.strictObject({}), reason = z.string().trim().min(1).max(600);
const grams = z.number().min(0).max(3000);
export const TOOL_INPUT = {
  get_today: none, get_program: none, delete_last_set: none, compare_nutrition_goals: none,
  find_exercise: z.strictObject({ query }), search_evidence: z.strictObject({ query }), search_new_studies: z.strictObject({ query }), search_food: z.strictObject({ query: query.min(2) }),
  get_exercise_history: z.strictObject({ exercise_id: id }), analyze_plateau: z.strictObject({ exercise_id: id }), skip_exercise: z.strictObject({ exercise_id: id }),
  get_volume: z.strictObject({ weeks: z.number().int().min(1).max(12) }), get_nutrition: z.strictObject({ days: z.number().int().min(1).max(30) }), get_recovery: z.strictObject({ days: z.number().int().min(1).max(60) }),
  start_workout: z.strictObject({ day_id: id.nullable() }),
  log_set: z.strictObject({ exercise_id: id, weight_kg: z.number().min(0).max(1000).nullable(), reps: z.number().int().min(0).max(200), partials: z.number().int().min(0).max(50), side: z.enum(['both', 'left', 'right']), rir: z.number().min(0).max(10).nullable(), warmup: z.boolean() }),
  edit_last_set: z.strictObject({ exercise_id: id.nullable(), weight_kg: z.number().min(0).max(1000).nullable(), reps: z.number().int().min(0).max(200).nullable() }).refine((x) => x.weight_kg !== null || x.reps !== null, 'nothing to change'),
  swap_exercise: z.strictObject({ from_exercise_id: id, to_exercise_id: id }).refine((x) => x.from_exercise_id !== x.to_exercise_id, 'same exercise'),
  log_meal: z.strictObject({ slot: z.enum(['breakfast', 'lunch', 'dinner', 'snack']), items: z.array(z.strictObject({ name: z.string().trim().min(1).max(200), food_id: id.nullable(), grams: z.number().positive().max(5000), kcal: z.number().min(0).max(10000), protein: grams, carbs: grams, fat: grams })
    .refine((i) => i.protein + i.carbs + i.fat <= i.grams * 1.05 + 1 && i.kcal <= i.grams * 9.05 + 5, 'physically impossible values')).min(1).max(30) }),
  adjust_meal_draft: z.strictObject({ items: z.array(z.strictObject({ name: z.string().trim().min(1).max(200), fraction: z.number().min(0).max(1) })).min(1).max(40) }),
  log_sleep: z.strictObject({ hours: z.number().positive().max(16) }), log_body_weight: z.strictObject({ kg: z.number().min(30).max(350) }),
  propose_program_change: z.strictObject({ reason_he: reason, reason_en: reason, certainty: z.enum(['low', 'moderate', 'high']), source_ids: z.array(id).max(10),
    changes: z.array(z.strictObject({ day_id: id, exercise_id: id, op: z.enum(['update', 'remove', 'add', 'replace']), new_exercise_id: id.nullable(), sets: z.number().int().min(1).max(10).nullable(), rep_min: z.number().int().min(1).max(50).nullable(), rep_max: z.number().int().min(1).max(50).nullable(), rir: z.number().min(0).max(5).nullable() })).min(1).max(20) }),
  propose_nutrition_target: z.strictObject({ kcal: z.number().min(0).max(10000), protein: z.number().min(0).max(500), carbs: z.number().min(0).max(1500), fat: z.number().min(0).max(500), reason_he: reason, reason_en: reason }),
} as const;
export type ToolName = keyof typeof TOOL_INPUT;
export type ToolArgs<T extends ToolName> = z.infer<(typeof TOOL_INPUT)[T]>;
/** Tools that write something. Everything else only reads. */
export const WRITE_TOOLS: ReadonlySet<string> = new Set<ToolName>(['start_workout', 'log_set', 'edit_last_set', 'delete_last_set', 'swap_exercise', 'skip_exercise', 'log_meal', 'adjust_meal_draft', 'log_sleep', 'log_body_weight', 'propose_program_change', 'propose_nutrition_target']);
