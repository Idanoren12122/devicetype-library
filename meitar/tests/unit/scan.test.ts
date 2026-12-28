import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import type { MealItem } from '../../src/shared/model';
import type { MealScanResult } from '../../src/shared/meal-scan';
import { buildTable, type TableFile } from '../../src/app/lib/foods';
import { all, get, openDb } from '../../src/app/lib/db';
import { confirmScan, discardScan, dropPhotoDraft, hasMetadata, keepPhotoDraft, photoDrafts, quality, storeReading, stripJpeg, undoScan } from '../../src/app/lib/scan';
import { active, addExtra, answer, applyShares, change, corrections, draftFromItems, draftFromScan, draftFromText, habits, leftovers, setAmount, setFood, setPreparation, toMealItems, totals, unresolved } from '../../src/shared/food/scan';
import { dishes, parseCsv, report, splitOf, type Predicted, type Reading, type TruthItem } from '../../src/shared/food/evaluate';
import { PLATE } from '../e2e/foodScan';

const t = buildTable(JSON.parse(readFileSync('public/data/foods-il.json', 'utf8')) as TableFile, 'he'); const ref = (c: string) => t.byId.get(`moh-${c}`)!.ref; const oil = ref('82104000');
const read = (x: Partial<MealScanResult> = {}): MealScanResult => ({ ...PLATE, ...x }); const [chicken, rice, salad] = PLATE.items as [MealScanResult['items'][number], MealScanResult['items'][number], MealScanResult['items'][number]]; const draft = (r = read(), photos = 1) => draftFromScan(r, t.index, 'he', photos);
const est = { kcal: 180, protein: 9, carbs: 20, fat: 7, fiber: null };

describe('reading → draft', () => {
  it('takes values from the table, by how the food was cooked, and never from the model when a row exists', () => { const d = draft(read({ items: [{ ...chicken, estimate_per100: est }] })); expect(d.items[0]!.food!.source).toBe('moh'); expect(d.items[0]!.food!.name).toMatch(/צלוי/); });
  it('falls back to the model’s typical values only for an unknown food, and marks them', () => { const d = draft(read({ items: [{ ...chicken, id: 'x', name_he: 'קערת פוקי סלמון', name_en: 'salmon poke bowl', is_whole_dish: true, estimate_per100: est }] })); expect(d.items[0]!.food).toMatchObject({ source: 'ai', estimated: true }); expect(toMealItems(d)[0]).toMatchObject({ estimated: true, source: 'ai' }); });
  it('an unknown food without any values has to be completed', () => expect(unresolved(draft(read({ items: [{ ...chicken, name_he: 'קשקשתא', name_en: 'qwzx' }] })))).toHaveLength(1));
  it('a dish and its own ingredient are not both counted', () => { const whole = { ...chicken, id: 'w', name_he: 'עוף עם אורז', name_en: 'chicken with rice', is_whole_dish: true, estimate_per100: est }; const d = draft(read({ items: [whole, { ...rice, name_he: 'אורז' }, salad] })); expect(active(d).map((i) => i.id)).toEqual(['w', 'i3']); expect(d.items[1]!.partOf).toBe('w'); });
  it('two angles of one plate are one food; two portions in one photo are not merged', () => { const twice = read({ items: [rice, { ...rice, id: 'again', portion: { ...rice.portion, low: 100, high: 230 } }] }); const two = draft(twice, 2); expect(two.items).toHaveLength(1); expect(two.items[0]).toMatchObject({ amount: 150, low: 100, high: 230 }); expect(draft(twice, 1).items).toHaveLength(2); });
  it('a volume without a density is left for the user', () => { const d = draft(read({ items: [{ ...rice, portion: { unit: 'ml', low: 100, estimate: 200, high: 300, source: 'visual' } }] })); const i = d.items[0]!; if (i.unit === 'g' && i.food!.servings.every((s) => s.name !== 'כוס')) expect(i.amount).toBeNull(); else expect(i.amount).not.toBe(200); });
});

describe('totals and range', () => {
  it('the range is the sum of the item ranges plus a stated tablespoon of oil per unknown fat', () => {
    const d = draft(); const s = totals(d); const k = d.items.map((i) => i.food!.per100.kcal); expect(s.macros.kcal).toBeCloseTo((k[0]! * 160 + k[1]! * 150 + k[2]! * 120) / 100, 1); expect(s.low).toBeCloseTo((k[0]! * 130 + k[1]! * 120 + k[2]! * 80) / 100, 1); expect(s.fatAllowance).toBe(2); expect(s.high).toBeCloseTo((k[0]! * 200 + k[1]! * 200 + k[2]! * 160) / 100 + 2 * 88.4, 1);
  });
  it('a weight from the user removes the guess and its range', () => { const d = change(draft(read({ items: [rice] })), 'i2', (i) => setAmount(i, 180, 'weighed')); const s = totals(d); expect(s.low).toBe(s.high); expect(toMealItems(d)[0]).toMatchObject({ grams: 180, amountSource: 'weighed', range: null, estimated: false }); });
  it('a visual amount stays marked as an estimate with its range', () => expect(toMealItems(draft())[1]).toMatchObject({ estimated: true, amountSource: 'visual', range: { low: 120, high: 200 }, unit: 'g' }));
});

describe('corrections without a new upload', () => {
  it('"half the rice and all the chicken"', () => { const r = applyShares(draft(), 'חצי מהאורז וכל העוף')!; expect(r.draft.items.map((i) => i.fraction)).toEqual([1, 0.5, 1]); expect(r.missed).toEqual([]); expect(applyShares(draft(), 'שלום')).toBeNull(); });
  it('oil becomes its own line and settles the unknown', () => { const d = addExtra(draft(), 'i1', oil, 10); expect(totals(d).fatAllowance).toBe(1); expect(totals(d).macros.kcal - totals(draft()).macros.kcal).toBeCloseTo(88.4, 0); expect(addExtra(d, 'i1', oil, 20).items).toHaveLength(4); });
  it('answers: no oil, a spoon, or don’t know', () => {
    const q = PLATE.questions[0]!; const none = answer(draft(), q, 'none', t.index, oil), spoon = answer(draft(), q, 'one_tbsp', t.index, oil), unknown = answer(draft(), q, 'unknown', t.index, oil);
    expect(totals(none).fatAllowance).toBe(1); expect(none.items).toHaveLength(3); expect(spoon.items[1]).toMatchObject({ amount: 10, food: { id: 'moh-82104000' } }); expect(totals(unknown)).toEqual(totals(draft())); expect(unknown.answers.q1).toBe('unknown');
  });
  it('changing the food or the preparation recalculates', () => { const d = change(draft(), 'i1', (i) => setPreparation(i, 'מטוגן', t.index)); expect(d.items[0]!.food!.name).toMatch(/מטוגן|שניצל/); expect(d.items[0]!.unknowns).toEqual([]); const f = change(draft(), 'i2', (i) => setFood(i, ref('63107010'))); expect(toMealItems(f)[1]!.name).toBe('בננה'); });
  it('leftovers are proposals per item', () => { const after = read({ items: [{ ...rice, portion: { ...rice.portion, low: 60, estimate: 75, high: 90 } }] }); expect(leftovers(draft(), after)).toEqual([{ id: 'i1', name: 'חזה עוף', fraction: 1 }, { id: 'i2', name: 'אורז לבן', fraction: 0.5 }, { id: 'i3', name: 'סלט ירקות', fraction: 1 }]); });
  it('records what was corrected, and offers it only after it repeats', () => {
    const a = draft(); let b = change(a, 'i2', (i) => setAmount(i, 220)); b = change(b, 'i3', (i) => ({ ...i, removed: true })); const c = corrections(a, b); expect(c).toEqual([{ item: 'אורז לבן', field: 'grams', from: '150', to: '220' }, { item: 'סלט ירקות', field: 'removed', from: 'סלט ירקות', to: '' }]);
    const s = { status: 'confirmed' as const, at: 1, corrections: c }; expect(habits([s]).size).toBe(0); expect(habits([s, { ...s, at: 2 }]).get('אורז לבנ')?.grams ?? [...habits([s, s]).values()][0]!.grams).toBe(220);
  });
});

describe('free text', () => {
  it('reads amounts, household units and assumes one piece only as an estimate', () => { const d = draftFromText('200 גרם חזה עוף, 2 ביצים, בננה, אורז', t.index); expect(d.items[0]).toMatchObject({ amount: 200, from: 'user' }); expect(d.items[1]!.amount).toBeGreaterThan(80); expect(d.items[1]!.from).toBe('household'); expect(d.items[2]!.from).toBe('unknown'); expect(d.items[3]!.amount).toBeNull(); expect(unresolved(d)).toHaveLength(1); });
  it('keeps an unknown food as a question', () => expect(draftFromText('100 גרם קשקשתא', t.index).items[0]).toMatchObject({ food: null, amount: 100 }));
});

describe('photo preparation', () => {
  const seg = (m: number, body: string) => { const b = Buffer.from(body, 'latin1'); const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); }; const soi = Buffer.from([0xff, 0xd8]), scan = Buffer.concat([seg(0xda, 'xx'), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd9])]);
  it('removes Exif with location, XMP, IPTC, comments and trailing data; keeps the picture', () => {
    const jfif = seg(0xe0, 'JFIF\0'), table = seg(0xdb, 'qqqq'), icc = seg(0xe2, 'ICC_PROFILE\0data'); const dirty = Buffer.concat([soi, jfif, seg(0xe1, 'Exif\0\0GPS32.1N'), seg(0xe1, 'http://ns.adobe.com/xap/1.0/\0gps'), icc, seg(0xe2, 'MPF\0x'), seg(0xed, 'Photoshop 3.0\0city'), seg(0xfe, 'comment'), table, scan, Buffer.from('trailing Exif\0\0')]);
    expect(hasMetadata(dirty)).toBe(true); const clean = Buffer.from(stripJpeg(dirty)); expect(clean.equals(Buffer.concat([soi, jfif, icc, table, scan]))).toBe(true); expect(hasMetadata(clean)).toBe(false); expect(() => stripJpeg(Buffer.from('nope'))).toThrow();
  });
  const img = (f: (x: number, y: number) => number) => { const a = new Uint8ClampedArray(64 * 64 * 4); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) a.fill(f(x, y), (y * 64 + x) * 4, (y * 64 + x) * 4 + 3); return quality(a, 64, 64).issue; };
  it('notices blur, darkness and overexposure', () => { expect(img((x, y) => ((x >> 1) + (y >> 1)) % 2 ? 180 : 70)).toBeNull(); expect(img((x) => 90 + x)).toBe('blur'); expect(img((x) => (x % 2) * 12)).toBe('dark'); expect(img(() => 254)).toBe('bright'); });
});

describe('saving', () => {
  beforeEach(async () => { await openDb(`scan-${crypto.randomUUID()}`); });
  const setup = async () => { await storeReading('s1', PLATE, '2026-01-05', 1); return { row: (await get('scan', 's1'))!, d: draft() }; };
  it('five quick taps write one meal', async () => { const { row, d } = await setup(); const r = await Promise.all(Array.from({ length: 5 }, () => confirmScan(row, d, d, 'lunch', '2026-01-05'))); expect(r.filter((x) => x.wrote)).toHaveLength(1); const meals = await all('meal'); expect(meals).toHaveLength(1); expect(meals[0]).toMatchObject({ id: 'meal-s1', scanId: 's1', slot: 'lunch' }); expect((await get('scan', 's1'))!.status).toBe('confirmed'); });
  it('nothing is logged before approval, and undo returns to review', async () => { const { row, d } = await setup(); expect(await all('meal')).toHaveLength(0); await confirmScan(row, d, d, 'lunch', '2026-01-05'); await undoScan('s1'); expect(await all('meal')).toHaveLength(0); expect((await get('scan', 's1'))!.status).toBe('needs_review'); await discardScan('s1'); expect(await get('scan', 's1')).toMatchObject({ status: 'discarded', reading: null }); });
  it('the stored reading holds no image', async () => { await setup(); expect(JSON.stringify(await all('scan'))).not.toMatch(/data:image|base64|\/9j\//); });
  it('a kept photo stays outside the synced records and can be deleted', async () => { await keepPhotoDraft({ id: 'p', at: 1, date: '2026-01-05', slot: 'lunch', label: false, hint: '', images: [new Blob(['x'])] }); expect(await photoDrafts()).toHaveLength(1); expect(await all('scan')).toHaveLength(0); await dropPhotoDraft('p'); expect(await photoDrafts()).toHaveLength(0); });
});

/* Invented numbers, worked out by hand. They test the arithmetic and say nothing about how well a model reads photos. */
describe('evaluation arithmetic', () => {
  const it1 = (name: string, grams: number, kcal: number, protein: number): TruthItem => ({ name, grams, kcal, protein }); const guess = (kcal: number, protein: number, low: number, high: number, items: Predicted['items'] = [], open = 0): Predicted => ({ kcal, protein, low, high, open, items });
  const all: Reading[] = [
    { dish: 'a', split: 'dev', truth: [it1('אורז לבן', 200, 260, 5), it1('חזה עוף', 150, 240, 45)], before: guess(600, 40, 450, 700, [{ names: ['אורז לבן מבושל', 'white rice'], grams: 250 }, { names: ['סלט'], grams: 80 }]), failure: null, after: { kcal: 510, protein: 49, edits: 2 }, ms: 4000 }, // +100 kcal, −10 g
    { dish: 'b', split: 'dev', truth: [it1('banana', 100, 300, 10)], before: guess(240, 14, 250, 290, [{ names: ['בננה', 'banana'], grams: 90 }]), failure: null, after: { kcal: 300, protein: 10, edits: 0 }, ms: 8000 }, // −60 kcal, +4 g
    { dish: 'c', split: 'test', truth: [it1('soup', 300, 200, 8)], before: guess(0, 0, 0, 0, [{ names: ['soup'], grams: null }], 1), failure: null, after: { kcal: 230, protein: 8, edits: 1 }, ms: 6000 },
    { dish: 'd', split: 'test', truth: [it1('pita', 100, 270, 9)], before: null, failure: 'ai_timeout', after: null, ms: 75000 },
  ];
  it('error, bias, range, portions, corrections and time', () => { const r = report(all); expect(r).toMatchObject({ n: 4, read: 3, open: 1, failed: { ai_timeout: 1 } }); expect(r.before.kcal).toEqual({ n: 2, mae: 80, median: 80, bias: 20, relative: 160 / 800 }); expect(r.before.protein).toMatchObject({ mae: 7, bias: -3 }); expect(r.after.kcal).toMatchObject({ n: 3, mae: 40 / 3, bias: 40 / 3 }); expect(r.paired).toMatchObject({ before: { n: 2, mae: 80 }, after: { n: 2, mae: 5 } }); expect(r.inRange).toEqual({ n: 2, share: 0.5 }); expect(r.items).toMatchObject({ weighed: 4, matched: 3, missed: 1, extra: 1, grams: { n: 2, mae: 30, bias: 20 } }); expect(r.corrected).toEqual({ n: 3, share: 2 / 3, edits: 1 }); expect(r.latency).toEqual({ n: 3, median: 6000, p95: 8000 }); });
  it('keeps the splits apart and does not invent a number without data', () => { expect(report(all, 'dev').n).toBe(2); expect(report(all, 'test').before.kcal).toEqual({ n: 0, mae: null, median: null, bias: null, relative: null }); expect(report([]).inRange.share).toBeNull(); });
  it('reads the weighing table and refuses a broken one', () => {
    const rows = parseCsv('\ufeffdish,photo,photo2,split,item,grams,kcal,protein\r\na,1.jpg,2.jpg,test,"rice, ""white""",200,260,5\r\na,1.jpg,2.jpg,test,chicken,150,240,45\r\n'); const [d] = dishes(rows); expect(d).toMatchObject({ dish: 'a', photos: ['1.jpg', '2.jpg'], split: 'test' }); expect(d!.items.map((i) => i.name)).toEqual(['rice, "white"', 'chicken']);
    const bad = (x: Partial<Record<string, string>>) => () => dishes([rows[0]!, { ...rows[1]!, ...x } as Record<string, string>]); expect(bad({ grams: '' })).toThrow('grams'); expect(bad({ split: 'dev' })).toThrow('different'); expect(bad({ dish: 'b' })).toThrow('two dishes'); expect(splitOf('dish 1')).toBe(splitOf('dish 1'));
  });
});

it('a stored draft opens again with the same numbers', () => {
  const m = { name: 'אורז', foodId: 'f1', grams: 200, macros: { kcal: 130, protein: 2.5, carbs: 28, fat: 0.3, fiber: null }, source: 'moh', estimated: false, unit: 'g', per100: { kcal: 130, protein: 2.5, carbs: 28, fat: 0.3, fiber: null }, sourceId: null, sourceVersion: null, amountSource: 'user', range: null, fraction: 0.5, preparation: '' } as MealItem;
  const [out] = toMealItems(draftFromItems([m])); expect(out).toMatchObject({ grams: 200, fraction: 0.5, macros: { kcal: 130 }, name: 'אורז' });
  const { per100: _, ...bare } = m; expect(toMealItems(draftFromItems([{ ...bare, per100: null }]))[0]!.macros.kcal).toBeCloseTo(130, 0);
});
