/** Tools the AI coach may call. They run on the device against the user's own data. */
type Tool = { name: string; description: string; input_schema: { type: 'object'; properties: Record<string, unknown>; required: string[]; additionalProperties: false } };
const t = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = Object.keys(properties)): Tool => ({ name, description, input_schema: { type: 'object', properties, required, additionalProperties: false } });
const str = (description: string) => ({ type: 'string', description });
const num = (description: string) => ({ type: 'number', description });
const nul = (type: string, description: string) => ({ type: [type, 'null'], description });
const EX = str('Exercise id from find_exercise or from the current workout');

export const COACH_TOOLS: Tool[] = [
  t('get_today', 'Current state: active workout with logged sets and next exercise, or the next planned workout; today’s nutrition, sleep and check-in if tracked.'),
  t('find_exercise', 'Look up exercises by name, nickname or muscle (Hebrew or English). Returns ids.', { query: str('Name or muscle') }),
  t('get_exercise_history', 'Recent sessions, records, trend and load advice for one exercise. Different machines are reported separately.', { exercise_id: EX }),
  t('analyze_plateau', 'Tests possible explanations for stalled progress against logged data. Each is supported, not_supported or unknown.', { exercise_id: EX }),
  t('get_volume', 'Weekly direct and indirect work sets per muscle for the last N weeks.', { weeks: { type: 'integer', description: '1-12' } }),
  t('get_program', 'The active program with days, exercises, sets, rep ranges and recent revisions.'),
  t('get_nutrition', 'Targets, logged intake for the last N days, body-weight trend and estimated expenditure.', { days: { type: 'integer', description: '1-30' } }),
  t('get_recovery', 'Sleep and check-ins for the last N days, and whether sleep is associated with performance.', { days: { type: 'integer', description: '1-60' } }),
  t('search_evidence', 'Search the vetted scientific library. The only allowed origin for citations.', { query: str('English keywords, e.g. "rep range hypertrophy trained"') }),
  t('search_food', 'Search food databases for nutrition values per 100 g.', { query: str('Food name') }),
  t('start_workout', 'Start the next planned workout, or a specific program day.', { day_id: nul('string', 'Program day id, null for next') }),
  t('log_set', 'Log a work set the user says they performed. Never call with a weight or reps the user did not state or explicitly refer to ("same weight").', {
    exercise_id: EX, weight_kg: nul('number', 'Load in kg; null if the user did not say'), reps: { type: 'integer', description: 'Full reps' }, partials: { type: 'integer', description: 'Partial reps, 0 if none' },
    side: { type: 'string', enum: ['both', 'left', 'right'] }, rir: nul('number', 'Reps in reserve if stated'), warmup: { type: 'boolean' } }),
  t('edit_last_set', 'Correct the most recently logged set.', { weight_kg: nul('number', 'New load, null = unchanged'), reps: nul('integer', 'New reps, null = unchanged') }),
  t('delete_last_set', 'Remove the most recently logged set.'),
  t('swap_exercise', 'Replace an exercise in the active workout only.', { from_exercise_id: EX, to_exercise_id: EX }),
  t('skip_exercise', 'Skip an exercise in the active workout only.', { exercise_id: EX }),
  t('log_meal', 'Log food. Use values from search_food when possible; otherwise your estimate, which will be marked as an estimate.', {
    slot: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
    items: { type: 'array', items: { type: 'object', properties: { name: str('Food'), food_id: nul('string', 'Id from search_food'), grams: num('Amount in grams'), kcal: num('kcal for this amount'), protein: num('g'), carbs: num('g'), fat: num('g') }, required: ['name', 'food_id', 'grams', 'kcal', 'protein', 'carbs', 'fat'], additionalProperties: false } } }),
  t('log_sleep', 'Log last night’s sleep.', { hours: num('Hours slept') }),
  t('log_body_weight', 'Log body weight for today.', { kg: num('Weight in kg') }),
  t('propose_program_change', 'Propose changes to the active program. Shown to the user for approval; nothing changes until they accept.', {
    reason_he: str('Short reason in Hebrew'), reason_en: str('Short reason in English'), certainty: { type: 'string', enum: ['low', 'moderate', 'high'] }, source_ids: { type: 'array', items: { type: 'string' } },
    changes: { type: 'array', items: { type: 'object', properties: { day_id: str('Program day id'), exercise_id: EX, op: { type: 'string', enum: ['update', 'remove', 'add', 'replace'] }, new_exercise_id: nul('string', 'For replace'), sets: nul('integer', ''), rep_min: nul('integer', ''), rep_max: nul('integer', ''), rir: nul('number', '') }, required: ['day_id', 'exercise_id', 'op', 'new_exercise_id', 'sets', 'rep_min', 'rep_max', 'rir'], additionalProperties: false } } }),
  t('propose_nutrition_target', 'Propose new daily targets. Shown for approval. Rejected if below safe limits or for minors in a deficit.', { kcal: num('kcal'), protein: num('g'), carbs: num('g'), fat: num('g'), reason_he: str('Hebrew'), reason_en: str('English') }),
];
