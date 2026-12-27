/** Held positions: "reps" are seconds. */
const TIMED = new Set(['plank', 'side-plank', 'copenhagen-plank', 'weighted-calf-stretch']);
export const isTimed = (exerciseId: string) => TIMED.has(exerciseId);
/** A load says nothing about these, so they are judged by reps or seconds. */
export const byReps = (ex: Pick<import('../model').LibraryExercise, 'id' | 'load'>) => ex.load === 'bodyweight' || isTimed(ex.id);
/** Free-weight lifts and set-ups that take practice. Kept out of a beginner's first program while something simpler does the same job; always there to pick by hand. */
const LATER = new Set(['hack-squat', 'back-squat', 'belt-squat', 'romanian-deadlift', 'dumbbell-romanian-deadlift', 'conventional-deadlift', 'trap-bar-deadlift', 'kettlebell-swing', 'barbell-bench-press', 'barbell-row', 't-bar-row', 'overhead-press', 'skull-crusher', 'straight-arm-pulldown', 'dumbbell-pullover', 'nordic-curl', 'reverse-nordic', 'copenhagen-plank', 'hanging-leg-raise', 'pull-up', 'dips', 'bulgarian-split-squat', 'bayesian-curl', 'hip-thrust']);
export const isLater = (exerciseId: string) => LATER.has(exerciseId);
