import { expect, test, type Page } from '@playwright/test';
import { iso, meal, mealItem, seed, target } from './food';
import { overflow, rows } from './helpers';

const RICE = { kcal: 130, protein: 2.6, carbs: 28, fat: 0.3, fiber: 0.4 }, HALF = { kcal: 200, protein: 10, carbs: 20, fat: 8, fiber: null };
const search = async (p: Page, q: string) => { await p.getByLabel('חיפוש מזון').fill(q); return p.getByTestId('results').getByRole('button').first(); };

test('search on the device, log by weight, edit, delete and undo', async ({ page: p }) => {
  await seed(p); await p.getByRole('link', { name: 'הוספת אוכל' }).click(); await (await search(p, 'קוטג')).click(); const sheet = p.getByRole('dialog'); await expect(sheet.getByRole('heading')).toContainText('קוטג');
  await sheet.getByRole('button', { name: 'ג׳', exact: true }).click(); await sheet.getByRole('textbox', { name: 'כמות' }).fill('150'); await sheet.getByRole('button', { name: 'הוספה ליומן' }).click(); await expect(p.getByRole('status').getByText(/נוסף ל/)).toBeVisible();
  const [m] = await rows(p, 'meal'); expect(m!.data.items[0]).toMatchObject({ grams: 150, source: 'moh', estimated: false, fraction: 1 }); expect(m!.data.items[0].macros.micros.calcium).toBeGreaterThan(0);
  await p.goto('/nutrition'); await p.getByRole('button', { name: /קוטג/ }).click(); await p.getByRole('radio', { name: '½' }).click(); await p.getByRole('button', { name: 'שמירה' }).click(); await expect.poll(async () => (await rows(p, 'meal'))[0]!.data.items[0].fraction).toBe(0.5);
  await p.getByRole('button', { name: /קוטג/ }).click(); await p.getByRole('dialog').getByRole('button', { name: 'מחיקה' }).click(); await expect.poll(async () => (await rows(p, 'meal')).length).toBe(0); await p.getByRole('button', { name: 'ביטול' }).click(); await expect(p.getByRole('button', { name: /קוטג/ })).toBeVisible();
});
test('the day shows what is known, what is partial, and stays factual over the target', async ({ page: p }) => {
  await seed(p, { rows: [target(iso(5)), meal('a', iso(), 'lunch', [mealItem('אורז', 1000, RICE), mealItem('מנה', 1000, HALF)])] });
  await expect(p.getByText('900 מעל היעד, 2,400')).toBeVisible(); await expect(p.getByText('≥4', { exact: true })).toBeVisible(); await p.getByRole('button', { name: 'כל הערכים' }).click(); await expect(p.getByRole('dialog').getByText('חלקי: ידוע ב-1 מתוך 2')).toBeVisible(); await expect(p.getByRole('dialog').getByText('אין נתון').first()).toBeVisible();
});
test('without a target only consumption is shown; hidden calories stay hidden', async ({ page: p }) => {
  await seed(p, { rows: [meal('a', iso(), 'lunch', [mealItem('אורז', 200, RICE)])], prefs: { hideCalories: true } }); await expect(p.getByText('אורז')).toBeVisible(); await expect(p.getByText('קק״ל')).toHaveCount(0); await expect(p.getByText(/נשארו|מעל היעד/)).toHaveCount(0);
  await p.getByRole('button', { name: /אורז/ }).click(); await expect(p.getByRole('dialog').getByText('קק״ל')).toHaveCount(0);
});
test('one tap repeats a recent food; yesterday can be copied and undone', async ({ page: p }) => {
  await seed(p, { rows: [meal('a', iso(1), 'breakfast', [mealItem('דייסה', 250, RICE)]), meal('b', iso(1), 'lunch', [mealItem('תבשיל', 300, HALF)])] });
  await p.getByRole('button', { name: 'כמו ביום הקודם' }).click(); await expect.poll(async () => (await rows(p, 'meal')).filter((x) => x.data.date === iso()).length).toBe(2); await p.getByRole('button', { name: 'ביטול' }).click(); await expect.poll(async () => (await rows(p, 'meal')).filter((x) => x.data.date === iso()).length).toBe(0);
  await p.goto('/nutrition/add?slot=breakfast'); await p.getByRole('button', { name: 'הוספת דייסה' }).click(); await expect.poll(async () => (await rows(p, 'meal')).filter((x) => x.data.date === iso() && x.data.items[0].name === 'דייסה').length).toBe(1);
});
test('repeating the last breakfast logs it once and then offers to correct it', async ({ page: p }) => {
  await seed(p, { path: '/nutrition/add?slot=breakfast', rows: [meal('a', iso(1), 'breakfast', [mealItem('דייסה', 250, RICE)])] }); const mine = async () => (await rows(p, 'meal')).filter((x) => x.data.date === iso()).length;
  await p.getByRole('button', { name: /^כמו ב/ }).click(); const added = p.getByRole('button', { name: /^נוסף\. לשינוי כמויות/ }); await expect(added).toBeVisible(); expect(await mine()).toBe(1);
  await p.getByRole('button', { name: 'ביטול' }).click(); await expect(p.getByRole('button', { name: /^כמו ב/ })).toBeVisible(); expect(await mine()).toBe(0);
  await p.waitForTimeout(450); // the guard against a double tap
  await p.getByRole('button', { name: /^כמו ב/ }).click(); await added.click(); await expect(p).toHaveURL(/\/nutrition$/); await expect(p.getByRole('button', { name: /דייסה/ }).first()).toBeVisible(); expect(await mine()).toBe(1);
});
test('free text goes through review and asks for a missing amount', async ({ page: p }) => {
  await seed(p, { path: '/nutrition/add?slot=lunch' }); let calls = 0; await p.route('**/api/ai/**', (r) => { calls++; return r.abort(); }); await p.getByRole('button', { name: 'טקסט' }).click(); await p.getByRole('textbox', { name: 'מה אכלת' }).fill('200 גרם חזה עוף, 2 ביצים, אורז'); await p.getByRole('button', { name: 'המשך לבדיקה' }).click();
  const add = p.getByRole('dialog').getByRole('button', { name: 'הוספה ליומן' }); await expect(add).toBeDisabled(); await p.getByTestId('draft').getByRole('button', { name: /חסרה כמות/ }).click(); await p.getByRole('dialog').last().getByRole('textbox', { name: 'כמות' }).fill('150'); await p.getByRole('button', { name: 'סיום' }).click(); await add.click();
  await expect.poll(async () => (await rows(p, 'meal'))[0]?.data.items.map((i: any) => Math.round(i.grams))).toEqual([200, expect.any(Number), 150]); expect(calls).toBe(0);
});
test('own food from a kJ label per 100 ml, then a quick energy-only entry', async ({ page: p }) => {
  await seed(p, { path: '/nutrition/add?slot=snack' }); await p.getByLabel('חיפוש מזון').fill('משקה בדיקה'); await p.getByRole('button', { name: 'ליצור מזון חדש' }).click(); const d = p.getByRole('dialog'); await d.getByRole('radio', { name: '100 מ״ל' }).click(); await d.getByRole('radio', { name: 'kJ' }).click(); await d.getByLabel('אנרגיה').first().fill('418.4'); await d.getByRole('button', { name: 'שמירה' }).click(); await expect(d.getByRole('alert')).toContainText('חלבון');
  await d.getByLabel('חלבון (ג׳)').fill('5'); await d.getByLabel('פחמימות (ג׳)').fill('10'); await d.getByLabel('שומן (ג׳)').fill('4'); await d.getByRole('button', { name: 'שמירה' }).click(); await p.getByRole('dialog').getByRole('button', { name: 'הוספה ליומן' }).click(); await expect.poll(async () => (await rows(p, 'food'))[0]?.data).toMatchObject({ basis: 'ml', per100: { fiber: null } }); expect((await rows(p, 'food'))[0]!.data.per100.kcal).toBeCloseTo(100);
  await p.getByRole('button', { name: 'ניקוי' }).click(); await p.getByRole('button', { name: 'ערכים' }).click(); await p.getByLabel('קלוריות').fill('300'); await p.getByRole('dialog').getByRole('button', { name: 'הוספה ליומן' }).click(); await expect.poll(async () => (await rows(p, 'meal')).length).toBe(2); await p.goto('/nutrition'); await expect(p.locator('.n-huge').nth(1)).toContainText('≥');
});
test('a recipe with a final weight is logged by grams', async ({ page: p }) => {
  await seed(p, { rows: [{ type: 'recipe', id: 'r1', data: { name: 'תבשיל בדיקה', kind: 'recipe', portions: 4, yieldG: null, items: [mealItem('אורז', 500, HALF), mealItem('עוף', 300, HALF)], instructions: '', favorite: false } }], path: '/nutrition/recipes/r1' });
  await p.getByLabel('משקל אחרי בישול (ג׳)').fill('1000'); await expect(p.getByText('ל-100 ג׳ מוכן')).toBeVisible(); await p.getByRole('button', { name: 'הוספה ליומן' }).click(); await p.getByRole('radio', { name: 'גרמים' }).click(); await p.getByLabel('משקל שנאכל', { exact: true }).fill('200'); await p.getByRole('dialog').getByRole('button', { name: 'הוספה ליומן' }).click(); await expect.poll(async () => (await rows(p, 'meal'))[0]?.data.items[0].macros.kcal).toBeCloseTo(320);
});
test('water, supplements and marking the day', async ({ page: p }) => {
  await seed(p, { rows: [meal('a', iso(), 'lunch', [mealItem('אורז', 200, RICE)]), { type: 'supplement', id: 's1', data: { name: 'ויטמין D', dose: '', active: true } }] });
  await p.getByRole('button', { name: 'הוספת 250 מ״ל' }).click(); await expect.poll(async () => (await rows(p, 'water')).length).toBe(1); await p.getByRole('checkbox', { name: 'ויטמין D' }).click(); await expect(p.getByRole('checkbox', { name: 'ויטמין D' })).toBeChecked(); await p.getByRole('radio', { name: 'תועד הכול' }).click(); await expect.poll(async () => (await rows(p, 'diaryDay'))[0]?.data.complete).toBe(true);
});
test('online search only on tap, and it says when it is unavailable', async ({ page: p }) => {
  let asked = 0; await seed(p, { signedIn: true, path: '/nutrition/add?slot=lunch' }); await p.route('**/api/foods/search**', (r) => { asked++; return r.fulfill({ status: 502, json: { error: { code: 'foods_unavailable', message: '' } } }); }); await (await search(p, 'לחם')).waitFor(); await p.waitForTimeout(500); expect(asked).toBe(0); await p.getByRole('button', { name: 'לחפש גם במאגרים ברשת' }).click(); await expect(p.getByText('החיפוש ברשת לא זמין כרגע.')).toBeVisible(); await expect(p.getByTestId('results')).toBeVisible();
});
for (const lang of ['he', 'en'] as const) test(`fits a 320 px screen in ${lang}`, async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 640 }); await seed(p, { prefs: { lang }, rows: [target(iso(3)), meal('a', iso(), 'lunch', [mealItem('שם ארוך מאוד של מזון שלא נגמר בשורה אחת', 1234, HALF)]), { type: 'water', id: 'w', data: { date: iso(), ml: 2750, at: 1 } }] });
  for (const u of ['/nutrition', '/nutrition/add?slot=lunch', '/nutrition/scan?mode=barcode', '/nutrition/scan', '/nutrition/recipes', '/nutrition/foods']) { await p.goto(u); await p.waitForTimeout(250); expect(await overflow(p), u).toEqual([]); expect(await p.evaluate(() => document.documentElement.scrollWidth), u).toBeLessThanOrEqual(320); }
});
const own = (o: object = {}) => ({ type: 'food', id: 'f1', data: { name: 'גרנולה', brand: '', barcode: null, per100: HALF, basis: 'g', density: null, preparation: null, servings: [{ name: 'כף', g: 12 }, { name: 'קערה', g: 60 }], source: 'user', sourceId: null, sourceVersion: null, favorite: false, estimated: true, usedAt: null, ...o } });
test('renaming a food keeps all its units and its estimate mark; new values clear the mark', async ({ page: p }) => {
  await seed(p, { rows: [own()], path: '/nutrition/foods' }); const d = p.getByRole('dialog'); const edit = () => p.getByRole('button', { name: /^גרנולה/ }).click(); const food = async () => (await rows(p, 'food'))[0]!.data;
  await edit(); await d.getByLabel('שם', { exact: true }).fill('גרנולה ביתית'); await d.getByRole('button', { name: 'שמירה' }).click(); await expect.poll(async () => (await food()).name).toBe('גרנולה ביתית'); expect(await food()).toMatchObject({ estimated: true, servings: [{ name: 'כף', g: 12 }, { name: 'קערה', g: 60 }] });
  await p.waitForTimeout(450); await edit(); await d.getByLabel('חלבון (ג׳)').fill('12'); await d.getByRole('button', { name: 'שמירה' }).click(); await expect.poll(food).toMatchObject({ estimated: false, per100: { protein: 12 }, servings: [{ name: 'כף' }, { name: 'קערה' }] });
});
test('two quick taps save one food and one energy entry', async ({ page: p }) => {
  await seed(p, { path: '/nutrition/foods' }); const d = p.getByRole('dialog'); await p.getByRole('button', { name: 'מזון חדש' }).last().click(); await d.getByLabel('שם', { exact: true }).fill('בדיקה'); await d.getByLabel('אנרגיה').first().fill('100'); await d.getByLabel('חלבון (ג׳)').fill('5'); await d.getByLabel('פחמימות (ג׳)').fill('10'); await d.getByLabel('שומן (ג׳)').fill('4');
  await d.getByRole('button', { name: 'שמירה' }).evaluate((b: HTMLElement) => { b.click(); b.click(); }); await p.waitForTimeout(500); expect(await rows(p, 'food')).toHaveLength(1);
  await p.goto('/nutrition/add?slot=snack'); await p.getByRole('button', { name: 'ערכים' }).click(); await p.getByLabel('קלוריות').fill('300'); await d.getByRole('button', { name: 'הוספה ליומן' }).evaluate((b: HTMLElement) => { b.click(); b.click(); }); await p.waitForTimeout(500); expect((await rows(p, 'meal')).flatMap((m) => m.data.items)).toHaveLength(1);
});
test('recipe notes survive leaving right after the last letter', async ({ page: p }) => {
  await seed(p, { rows: [{ type: 'recipe', id: 'r1', data: { name: 'מרק', kind: 'recipe', portions: 1, yieldG: null, items: [mealItem('אורז', 100, RICE)], instructions: '', favorite: false } }], path: '/nutrition/recipes' }); await p.getByRole('link', { name: /מרק/ }).click();
  await p.getByLabel('הערות והכנה').evaluate((e: HTMLTextAreaElement) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(e, 'להוסיף מלח'); e.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(() => history.back(), 40); });
  await expect(p.getByLabel('הערות והכנה')).toHaveCount(0); await expect.poll(async () => (await rows(p, 'recipe'))[0]!.data.instructions).toBe('להוסיף מלח');
});
