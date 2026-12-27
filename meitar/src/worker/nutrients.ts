import { MICRO_UNITS, type Macros, type Micro } from '../shared/model';

/** Micrograms in one of each unit. */
const MASS = { g: 1e6, mg: 1e3, 'µg': 1 } as const;
export type MassUnit = keyof typeof MASS;

/** Five significant digits: more than any label has, and no 0.30000000000000004. */
const tidy = (n: number) => Number(n.toPrecision(5));

/** Present in traces only: more than 1 g per 100 g is a unit mistake in the source (vitamin C powder does exist). */
const TRACE: Micro[] = ['iron', 'zinc', 'vitA', 'vitD', 'vitE', 'vitB1', 'vitB2', 'vitB3', 'vitB6', 'folate', 'vitB12'];

/** Converts to the unit MICRO_UNITS prescribes. null when the food cannot contain that much. */
export function toMicro(key: Micro, amount: number, unit: MassUnit, limitGrams = 100): number | null {
  const micrograms = amount * MASS[unit];
  if (TRACE.includes(key) && micrograms > (limitGrams / 100) * MASS.g) return null;
  return micrograms >= 0 && micrograms <= limitGrams * MASS.g ? tidy(micrograms / MASS[MICRO_UNITS[key]]) : null;
}

/** Regulation (EU) 1169/2011, Annex I: salt = sodium × 2.5. */
export const saltToSodium = (salt: number) => salt / 2.5;

type Core = Omit<Macros, 'micros'>;
const round = (n: number) => Math.round(n * 10) / 10;

/** null when a value is negative or physically impossible in 100 g or 100 ml. */
export function plausiblePer100({ kcal, protein, carbs, fat, fiber }: Core): Core | null {
  if (![kcal, protein, carbs, fat].every((n) => Number.isFinite(n) && n >= 0)) return null;
  if (kcal > 905 || protein + carbs + fat > 105) return null;
  return {
    kcal: Math.round(kcal), protein: round(protein), carbs: round(carbs), fat: round(fat),
    fiber: fiber !== null && fiber >= 0 && fiber <= 100 ? round(fiber) : null,
  };
}

/** Labels differ from 4/4/9 for good reasons (fibre, alcohol, polyols), so a mismatch only lowers trust. */
export const energyMismatch = ({ kcal, protein, carbs, fat }: Core) =>
  Math.abs(4 * protein + 4 * carbs + 9 * fat - kcal) > Math.max(40, kcal * 0.25);

/** Drops details that contradict the macros they are part of. */
export function withMicros(core: Core, micros: Partial<Record<Micro, number>>): Macros {
  const out = { ...micros };
  if (out.sugars !== undefined && out.sugars > core.carbs + 1) delete out.sugars;
  if (out.satFat !== undefined && out.satFat > core.fat + 1) delete out.satFat;
  if (out.transFat !== undefined && out.transFat > core.fat + 1) delete out.transFat;
  return Object.keys(out).length ? { ...core, micros: out } : core;
}
