import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MICRO_UNITS, type Food, type MealItem, type WithId } from '../../src/shared/model';
import { sumMicros } from '../../src/shared/engine/nutrition';
import { doubt, editAmount, type FoodRef, household, kjToKcal, labelPer100, macroMissing, makeItem, recipeItem, recipeTotals, toBasis } from '../../src/shared/food/calc';
import { matchFood } from '../../src/shared/food/match';
import { prepOf } from '../../src/shared/food/text';
import { STAPLES } from '../../src/shared/food/staples';
import { attachMicros, buildTable, indexOwn, type MicroFile, recentItems, searchLocal, type TableFile, validBarcode } from '../../src/app/lib/foods';

const file = JSON.parse(readFileSync('public/data/foods-il.json', 'utf8')) as TableFile; const micro = JSON.parse(readFileSync('public/data/foods-il-micros.json', 'utf8')) as MicroFile;
const he = buildTable(file, 'he'), en = buildTable(file, 'en'); const names = (q: string, n = 5, t = he) => searchLocal(q, [], t, n).map((f) => f.name); const first = (q: string, t = he) => names(q, 1, t)[0];
const food = (x: Partial<FoodRef> = {}): FoodRef => ({ id: 'f', name: 'x', per100: { kcal: 200, protein: 10, carbs: 20, fat: 5, fiber: 2 }, basis: 'g', density: null, preparation: null, servings: [], source: 'user', sourceId: null, sourceVersion: null, estimated: false, ...x });
const line = (f: FoodRef, amount: number, x: Partial<Parameters<typeof makeItem>[1]> = {}) => makeItem(f, { amount, from: 'user', ...x });

describe('Israeli food table', () => {
  it('is complete, unique and dated, with the nutrient file aligned to it', () => {
    expect(file.rows.length).toBeGreaterThan(4000); expect(new Set(file.rows.map((r) => r[0])).size).toBe(file.rows.length); expect(file.fetched).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(micro.fetched).toBe(file.fetched); expect(micro.rows).toHaveLength(file.rows.length); expect(micro.keys.every((k) => k in MICRO_UNITS)).toBe(true); expect(micro.rows.every((r) => r.length === micro.keys.length)).toBe(true);
    for (const [, , , kcal, p, c, f] of file.rows) { expect(kcal).toBeLessThanOrEqual(905); expect(p + c + f).toBeLessThanOrEqual(106); }
  });
  it('every everyday name points at a row that exists', () => { for (const [code] of STAPLES) expect(he.byId.has(`moh-${code}`), code).toBe(true); });
  it('uses the units of the model: known foods land near published reference values', () => {
    const v = (code: string, k: MicroFile['keys'][number]) => attachMicros(he.byId.get(`moh-${code}`)!.ref, he, micro).per100.micros![k];
    const banana = '63107010', carrot = '73101010', almond = '42101000'; // USDA FoodData Central: K 358 mg, vit C 8.7 mg; vit A 835 µg RAE; Mg 270 mg, vit E 25.6 mg
    expect(v(banana, 'potassium')).toBeGreaterThan(300); expect(v(banana, 'potassium')).toBeLessThan(450); expect(v(banana, 'vitC')).toBeGreaterThan(5); expect(v(banana, 'vitC')).toBeLessThan(13);
    expect(v(carrot, 'vitA')).toBeGreaterThan(500); expect(v(carrot, 'vitA')).toBeLessThan(1200); expect(v(almond, 'magnesium')).toBeGreaterThan(200); expect(v(almond, 'magnesium')).toBeLessThan(340);
  });
  it('keeps a value the source does not give as unknown', () => { const i = micro.rows.findIndex((r) => r.includes(null)); const row = file.rows[i]!; const m = attachMicros(he.byId.get(`moh-${row[0]}`)!.ref, he, micro).per100.micros!; expect(micro.keys[micro.rows[i]!.indexOf(null)]! in m).toBe(false); });
});

describe('search', () => {
  it.each([['אורז', /^אורז לבן מבושל/], ['חזה עוף', /^חזה עוף/], ['ביצה', /^ביצה/], ['קוטג׳', /^קוטג/], ['לחם', /^לחם/], ['טחינה', /^טחינה/], ['שניצל', /^שניצל/], ['סלט', /^סלט ירקות/], ['המבורגר', /^המבורגר/], ['גלידה', /^גליד/]])('%s finds the everyday food first', (q, re) => expect(first(q)).toMatch(re));
  it.each([['האורז', 'אורז'], ['ביצים', 'ביצה'], ['קוטג', 'קוטג׳'], ["קוטג'", 'קוטג׳'], ['לחמים', 'לחם'], ['עוף חזה', 'חזה עוף'], ['שניצלים', 'שניצל'], ['קוטאג', 'קוטג׳']])('%s gives the same first food as %s', (a, b) => expect(first(a)).toBe(first(b)));
  it('keeps results while the last word is still being typed', () => { expect(first('אורז מ')).toBe(first('אורז')); expect(names('חזה ע')[0]).toMatch(/חזה עוף/); });
  it('works in English', () => { expect(first('white rice', en)).toMatch(/rice/i); expect(first('grilled chicken', en)).toMatch(/chicken/i); });
  it('returns nothing for nonsense and does not repeat a food', () => { expect(names('קשקשתא בלבל')).toEqual([]); const l = searchLocal('עוף', [], he, 40).map((f) => f.id); expect(new Set(l).size).toBe(l.length); });
  it('puts own foods first', () => { const own: WithId<Food> = { ...food({ name: 'אורז של הבית' }), id: 'own', brand: '', barcode: null, favorite: false, usedAt: null }; expect(searchLocal('אורז', indexOwn([own]), he)[0]!.id).toBe('own'); });
  it('ranks what is usually eaten at this meal first', () => { const m = (slot: 'breakfast' | 'dinner', n: string, at: number) => ({ date: '2026-01-01', at, slot, note: '', scanId: null, items: [line(food({ id: n, name: n }), 100)] }); expect(recentItems([m('breakfast', 'שיבולת', 1000), m('dinner', 'פסטה', 2000)], 'breakfast')[0]!.item.name).toBe('שיבולת'); });
});

describe('matching a recognised food', () => {
  const match = (n: string[], preparation = '', whole = false) => matchFood({ names: n, preparation, whole }, he.index).best;
  it('chooses the row for how it was cooked', () => { expect(match(['חזה עוף', 'chicken breast'], 'fried')!.name).toMatch(/מטוגן/); expect(match(['חזה עוף', 'chicken breast'], 'grilled')!.name).toMatch(/צלוי/); expect(match(['תפוחי אדמה', 'potatoes'], 'baked')!.name).toMatch(/אפוי/); });
  it.each([[['בננה', 'banana'], 'cooked', /^בננה$/], [['תפוח', 'apple'], 'cooked', /^תפוח$/], [['ביצה', 'egg'], 'cooked', /^ביצה קשה$/], [['ביצה', 'egg'], 'fried', /חביתה/], [['כרובית', 'cauliflower'], 'cooked', /^כרובית, מבושלת/], [['חציל', 'eggplant'], 'fried', /^חצילים מטוגנים/], [['עדשים', 'lentils'], 'cooked', /מבושל/], [['אורז', 'rice'], 'raw', /לא מבושל/], [['פסטה', 'pasta'], 'raw', /לא מבושל/], [['טופו', 'tofu'], 'sliced', /^טופו/]] as [string[], string, RegExp][])('%j %s is not another food', (n, p, want) => expect(match(n, p)!.name).toMatch(want));
  it('leaves it to the person when only a different food is left', () => { expect(match(['עדשים', 'lentils'], 'fried')).toBeNull(); expect(match(['אורז', 'rice'], 'fried')).toBeNull(); });
  it('"brown, cooked" is not "uncooked"', () => { expect(prepOf('אורז מלא מבושל')).toBe('boiled'); expect(prepOf('אורז מלא, לא מבושל')).toBe('raw'); expect(prepOf('עדשים יבשים, מבושלים עם מלח')).toBe('boiled'); });
  it('never picks a component for a whole dish', () => { expect(match(['קערת פוקי סלמון', 'salmon poke bowl'], '', true)).toBeNull(); expect(match(['שווארמה בפיתה', 'shawarma in pita'], '', true)).toBeNull(); });
  it('understands descriptions', () => { expect(match(['סלט ירקות קצוץ', 'chopped vegetable salad'])!.name).toMatch(/סלט ירקות/); expect(match(['רוטב טחינה', 'tahini sauce'])!.name).toMatch(/טחינה/); });
});

describe('amounts', () => {
  it('200 kcal and 10 g protein per 100 g, half of 150 g', () => { const i = line(food(), 150, { fraction: 0.5 }); expect(i.macros.kcal).toBeCloseTo(150); expect(i.macros.protein).toBeCloseTo(7.5); expect(i.grams).toBe(150); });
  it('edits from the values stored with the line', () => { const i = editAmount(line(food(), 150), { fraction: 0.5 }); expect(i.macros.kcal).toBeCloseTo(150); const j = editAmount(i, { amount: 300 }); expect(j.macros.kcal).toBeCloseTo(300); expect(j.amountSource).toBe('user'); });
  it('does not turn volume into weight without a density', () => { expect(toBasis(food(), 100, 'ml')).toBeNull(); expect(toBasis(food({ density: 1.03 }), 100, 'ml')).toBeCloseTo(103); expect(toBasis(food({ basis: 'ml', density: 0.5 }), 50, 'g')).toBeCloseTo(100); });
  it('uses the food’s own household weights, and says when there are none', () => { const f = food({ servings: [{ name: 'כוס', g: 158 }, { name: 'כף', g: 12 }] }); expect(household(f, 0.5, 'כוס')).toEqual({ amount: 79, name: 'כוס' }); expect(household(f, 2, 'כפות')!.amount).toBe(24); expect(household(food(), 1, 'כוס')).toBeNull(); expect(household(food({ basis: 'ml' }), 1, 'כוס')!.amount).toBe(240); });
  it('a missing nutrient stays missing in the total', () => { const a = line(food({ per100: { ...food().per100, micros: { iron: 2 } } }), 100), b = line(food(), 100); const s = sumMicros([a, b]).iron; expect(s).toEqual({ total: 2, known: 1, of: 2 }); expect(sumMicros([b]).iron.known).toBe(0); });
  it('a quick entry with energy only does not claim zero protein', () => { const q = (protein: number): MealItem => ({ ...line(food(), 100), source: 'quick', macros: { kcal: 400, protein, carbs: 0, fat: 0, fiber: null } }); expect(macroMissing(q(0), 'protein')).toBe(true); expect(macroMissing(q(30), 'protein')).toBe(false); expect(macroMissing(q(30), 'carbs')).toBe(true); expect(macroMissing(q(100), 'carbs')).toBe(false); });
});

describe('labels', () => {
  const base = { basis: 'g' as const, servingSize: null, servingUnit: 'g' as const, energyUnit: 'kcal' as const, energy: 100, protein: 5, carbs: 10, fat: 4, fiber: null };
  it('converts kJ', () => { expect(kjToKcal(418.4)).toBeCloseTo(100); const r = labelPer100({ ...base, energyUnit: 'kj', energy: 418.4 }); expect('per100' in r && r.per100.kcal).toBeCloseTo(100); });
  it('keeps the 100 ml basis and a missing fibre value', () => { const r = labelPer100({ ...base, basis: 'ml', micros: { calcium: 120 } }); if (!('per100' in r)) throw new Error('incomplete'); expect(r.basis).toBe('ml'); expect(r.per100.fiber).toBeNull(); expect(r.per100.micros).toEqual({ calcium: 120 }); });
  it('scales from a serving, and asks for its size', () => { const r = labelPer100({ ...base, basis: 'serving', servingSize: 40 }); expect('per100' in r && r.per100.protein).toBeCloseTo(12.5); expect(labelPer100({ ...base, basis: 'serving' })).toEqual({ missing: ['servingSize'] }); });
  it('lists what was not read instead of using zero', () => expect(labelPer100({ ...base, protein: null, fat: null })).toEqual({ missing: ['protein', 'fat'] }));
  it('notices impossible values', () => { expect(doubt({ kcal: 1200, protein: 1, carbs: 1, fat: 1, fiber: null }, 'g')).toBe('impossible'); expect(doubt({ kcal: 300, protein: 1, carbs: 1, fat: 1, fiber: null }, 'g')).toBe('energy'); expect(doubt({ kcal: 57, protein: 3, carbs: 5, fat: 3, fiber: null }, 'ml')).toBeNull(); });
  it('checks barcodes', () => { expect(validBarcode('4006381333931')).toBe(true); expect(validBarcode('4006381333932')).toBe(false); expect(validBarcode('96385074')).toBe(true); expect(validBarcode('123')).toBe(false); });
});

describe('recipes', () => {
  const r = { id: 'r', name: 'תבשיל', items: [line(food({ per100: { ...food().per100, micros: { iron: 1 } } }), 500), line(food(), 300)], portions: 4, yieldG: 1000 };
  it('weight changes in cooking do not change the total', () => { const t = recipeTotals(r); expect(t.total.kcal).toBeCloseTo(1600); expect(t.per100!.kcal).toBeCloseTo(160); expect(t.perPortion.kcal).toBeCloseTo(400); expect(t.total.micros?.iron).toBeUndefined(); });
  it('logs by weight or by serving', () => { expect(recipeItem(r, { grams: 250 }).macros.kcal).toBeCloseTo(400); expect(recipeItem(r, { portions: 0.5 }).macros.kcal).toBeCloseTo(200); expect(recipeItem({ ...r, yieldG: null }, { portions: 1 }).grams).toBeNull(); });
});
