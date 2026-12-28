/**
 * What POST /api/ai/meal-scan returns: a draft to review, never a logged meal.
 * The server builds it from the model's answer and validates it; the client validates it again before showing it.
 */
import { z } from 'zod';
import { Macros, MICROS } from './model';

const confidence = z.enum(['low', 'medium', 'high']);
const amount = z.number().positive().max(10_000);
const id = z.string().min(1).max(40);

export const ScanItem = z.object({
  id,
  name_he: z.string().min(1).max(200),
  name_en: z.string().min(1).max(200),
  /** Other foods it could be, in the requested language, most likely first. */
  alternatives: z.array(z.string().min(1).max(120)).max(5),
  /** Free text such as "grilled"; '' when it cannot be seen. */
  preparation: z.string().max(60),
  /** Amount served, not necessarily eaten. `label` = printed on the package. */
  portion: z.object({ unit: z.enum(['g', 'ml']), low: amount, estimate: amount, high: amount, source: z.enum(['visual', 'label']) })
    .refine((p) => p.low <= p.estimate && p.estimate <= p.high, { path: ['estimate'] }),
  identity_confidence: confidence,
  portion_confidence: confidence,
  /** Things a photo cannot settle, as snake_case keys: added_oil, sauce, sugar, filling, fat_percentage, … */
  unknowns: z.array(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/)).max(8),
  /** true: a complete dish counted as one entry; its ingredients are not listed separately. */
  is_whole_dish: z.boolean(),
  /** Typical values per 100 `portion.unit`, a fallback when no database entry matches. */
  estimate_per100: Macros.nullable(),
});
export type ScanItem = z.infer<typeof ScanItem>;

const printed = z.number().min(0).max(100_000).nullable();
export const ScanLabel = z.object({
  /** What the printed values refer to: 100 g, 100 ml, or one serving. */
  basis: z.enum(['g', 'ml', 'serving']),
  /** Size of one serving as printed. Its unit is grams, or millilitres for a drink; null when not printed. */
  serving_size: z.number().positive().max(10_000).nullable(),
  /** The unit energy was read in. `per_basis.kcal` is always kcal: the server has already converted kJ. */
  energy_unit: z.enum(['kcal', 'kj']),
  /** null / absent = not printed or not legible, never zero. Micro units: MICRO_UNITS. */
  per_basis: z.object({
    kcal: printed, protein: printed, carbs: printed, fat: printed, fiber: printed,
    micros: z.partialRecord(z.enum(MICROS), z.number().min(0).max(1_000_000)).optional(),
  }),
  name: z.string().max(200).nullable(),
  barcode: z.string().regex(/^\d{6,14}$/).nullable(),
});
export type ScanLabel = z.infer<typeof ScanLabel>;

export const ScanQuestion = z.object({
  id, text_he: z.string().min(1).max(200), text_en: z.string().min(1).max(200),
  item_id: id.nullable(),
  /** Always contains one option with id `unknown`. */
  options: z.array(z.object({ id, label_he: z.string().min(1).max(80), label_en: z.string().min(1).max(80) })).min(2).max(6),
});
export type ScanQuestion = z.infer<typeof ScanQuestion>;

export const MealScanResult = z.object({
  status: z.enum(['needs_review', 'no_food', 'unusable']),
  kind: z.enum(['plate', 'packaged', 'label', 'barcode', 'mixed']),
  /** Short explanation in the requested language, mainly for `unusable`. */
  reason: z.string().max(300).nullable(),
  model: z.string().max(80),
  items: z.array(ScanItem).max(30),
  label: ScanLabel.nullable(),
  questions: z.array(ScanQuestion).max(2),
});
export type MealScanResult = z.infer<typeof MealScanResult>;
