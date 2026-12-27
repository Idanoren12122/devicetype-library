/** Held positions: "reps" are seconds. */
const TIMED = new Set(['plank', 'side-plank', 'copenhagen-plank', 'weighted-calf-stretch']);
export const isTimed = (exerciseId: string) => TIMED.has(exerciseId);
