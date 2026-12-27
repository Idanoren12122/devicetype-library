import type { MealScanResult } from '../../src/shared/meal-scan';
const unknown = { id: 'unknown', label_he: 'לא יודע/ת', label_en: 'Don’t know' };
const item = (id: string, he: string, en: string, preparation: string, low: number, estimate: number, high: number, x: Partial<MealScanResult['items'][number]> = {}): MealScanResult['items'][number] => ({ id, name_he: he, name_en: en, alternatives: [], preparation, portion: { unit: 'g', low, estimate, high, source: 'visual' }, identity_confidence: 'high', portion_confidence: 'medium', unknowns: [], is_whole_dish: false, estimate_per100: null, ...x });
/** Made-up readings with the shape the server returns. */
export const PLATE: MealScanResult = { status: 'needs_review', kind: 'plate', reason: null, model: 'mock', label: null,
  items: [item('i1', 'חזה עוף', 'chicken breast', 'grilled', 130, 160, 200, { unknowns: ['added_oil'], alternatives: ['פרגית'] }), item('i2', 'אורז לבן', 'white rice', 'cooked', 120, 150, 200), item('i3', 'סלט ירקות', 'vegetable salad', 'raw', 80, 120, 160, { unknowns: ['dressing'], portion_confidence: 'low' })],
  questions: [{ id: 'q1', text_he: 'נוסף שמן לעוף?', text_en: 'Was oil added to the chicken?', item_id: 'i1', options: [{ id: 'none', label_he: 'בלי שמן', label_en: 'No oil' }, { id: 'one_tbsp', label_he: 'כף', label_en: 'One tablespoon' }, unknown] }] };
/** A drink label printed per 100 ml, with calcium but without iron. */
export const LABEL: MealScanResult = { status: 'needs_review', kind: 'label', reason: null, model: 'mock', items: [], questions: [], label: { basis: 'ml', serving_size: 200, energy_unit: 'kj', per_basis: { kcal: 45, protein: 3.3, carbs: 4.8, fat: 1.5, fiber: null, micros: { calcium: 120 } }, name: 'משקה סויה לבדיקה', barcode: '7290000000008' } };
