import { type Page, expect, test } from '@playwright/test';

// Synthetic people only. Seeds the on-device database directly, so the spec does not depend on onboarding.
const iso = (back = 0) => { const d = new Date(Date.now() - back * 86_400_000); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(d); };
const PROFILE = { name: '', birthDate: '1996-06-01', sex: 'male', heightCm: 180, experience: 'intermediate', goals: ['hypertrophy'], muscleGoals: {}, exerciseGoals: {}, daysPerWeek: 4, sessionMinutes: 60, preferredDays: [], equipment: ['machine'], gymId: null, priorityMuscles: [], limitations: [], favorites: [], dislikes: [], activity: 'sedentary', bodyGoal: 'maintain', movement: { steps: 6000, trainingPerWeek: 3.5, trainingMinutes: 60, otherMinutesPerWeek: 0 }, care: [] as string[], diet: [], principles: {}, onboardedAt: 1 };
const EMPTY = { ...PROFILE, birthDate: null, sex: 'unspecified', heightCm: null, movement: { steps: null, trainingPerWeek: null, trainingMinutes: null, otherMinutesPerWeek: null } };
type Seed = { type: string; id: string; data: Record<string, unknown> };
const profile = (o: object = {}): Seed => ({ type: 'profile', id: 'profile', data: { ...PROFILE, ...o } });
const weigh = (back: number, kg: number): Seed => ({ type: 'body', id: `b${back}`, data: { date: iso(back), weightKg: kg, fatPct: null, fatMethod: null, girths: {} } });
const target = (back: number, o: object = {}): Seed => ({ type: 'nutritionTarget', id: 'old', data: { from: iso(back), macros: { kcal: 2390, protein: 160, carbs: 288, fat: 66, fiber: 33 }, waterMl: 2000, mode: 'auto', reason: { he: 'א', en: 'a' }, goal: 'lose', range: { low: 2000, high: 2800 }, method: 'meitar-energy-1', inputs: { calibration: 0 }, reviewOn: null, ...o } });
const weeks = (o: { visual?: boolean } = {}): Seed[] => [...Array.from({ length: 15 }, (_, i) => weigh(28 - i * 2, 80 + (i % 2 ? 0.1 : -0.1))), ...Array.from({ length: 27 }, (_, i) => iso(i + 1)).flatMap((date, i): Seed[] => [{ type: 'meal', id: `m${i}`, data: { date, at: 1, slot: 'lunch', note: '', scanId: null, items: [{ name: 'x', foodId: null, grams: 100, macros: { kcal: 2390, protein: 160, carbs: 288, fat: 66, fiber: null }, source: o.visual ? 'ai' : 'user', estimated: !!o.visual, amountSource: o.visual ? 'visual' : 'weighed' }] } }, { type: 'diaryDay', id: `d${i}`, data: { date, complete: true, at: 1 } }])];
async function open(page: Page, seed: Seed[], prefs: object = {}) {
  await page.goto('/welcome'); await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'meitar-guest'));
  await page.evaluate(async ({ seed, prefs }) => {
    const db = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('meitar-guest'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); const tx = db.transaction('rec', 'readwrite');
    const P = { lang: 'he', units: 'kg', theme: 'system', restAutoStart: true, restSound: true, modules: { nutrition: true, recovery: true }, notify: {}, notifyTimes: { workout: '17:00', nutrition: '20:30', sleep: '08:30', water: [], weeklyDay: 6, weekly: '19:00' }, aiConsent: false, photoConsent: false, hideCalories: false, quiet: { on: true, from: '22:30', to: '07:00' }, aiShare: { nutrition: true, recovery: true, body: true, limitations: true }, ...prefs };
    for (const s of [...seed, { type: 'prefs', id: 'prefs', data: P }]) { const d = s.data as Record<string, string>; tx.objectStore('rec').put({ ...s, hlc: '1700000000000-0000-aaaaaaaa', deleted: 0, dirty: 1, a: d.date ?? d.from ?? '', b: '' }); }
    await new Promise((ok) => { tx.oncomplete = ok; }); db.close();
  }, { seed, prefs });
  await page.goto('/nutrition/targets'); await expect(page.getByRole('heading', { level: 1, name: 'כמה לאכול ביום?' })).toBeVisible();
}
const rows = (page: Page, type: string) => page.evaluate(async (type) => { const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('meitar-guest'); r.onsuccess = () => ok(r.result); }); const all = await new Promise<{ id: string; type: string; deleted: number; data: Record<string, any> }[]>((ok) => { const r = db.transaction('rec').objectStore('rec').getAll(); r.onsuccess = () => ok(r.result); }); db.close(); return all.filter((x) => x.type === type && !x.deleted); }, type);
const col = (page: Page, name: string) => page.getByRole('article', { name, exact: true });

test('from nothing to a target: asks only what is missing, saves it, one goal active, undo', async ({ page }) => {
  await open(page, [profile(EMPTY)]); await page.getByRole('button', { name: /חיטוב הדרגתי/ }).click();
  await page.getByRole('button', { name: 'המשך' }).click(); await expect(page.getByRole('alert')).toContainText('תאריך לידה');
  await page.getByLabel('תאריך לידה').fill('1996-06-01'); await page.getByRole('button', { name: 'לא, שום דבר' }).click(); await page.getByRole('button', { name: 'המשך' }).click();
  await page.getByRole('radio', { name: 'זכר' }).click(); await page.getByLabel('גובה בס״מ').fill('180'); await page.getByLabel(/^משקל/).fill('80'); await page.getByRole('button', { name: 'המשך' }).click();
  await page.getByRole('button', { name: /^ישיבה/ }).click(); await page.getByRole('button', { name: 'כשעה', exact: true }).click(); await page.getByRole('button', { name: 'המשך' }).click();
  await page.getByRole('button', { name: '3–4' }).click(); await page.getByRole('button', { name: '60', exact: true }).first().click(); await page.getByText('פעילות נוספת, דקות בשבוע').locator('..').getByRole('button', { name: 'אין' }).click(); await page.getByRole('button', { name: 'לחישוב' }).click();
  await expect(col(page, 'שמירה')).toBeVisible(); await expect(page.getByRole('article')).toHaveCount(3); expect(await rows(page, 'nutritionTarget')).toHaveLength(0); // nothing is chosen for the person
  const [p] = await rows(page, 'profile'); expect(p!.data).toMatchObject({ birthDate: '1996-06-01', sex: 'male', heightCm: 180, activity: 'sedentary', bodyGoal: 'lose', care: [], movement: { steps: 6000, trainingPerWeek: 3.5, trainingMinutes: 60, otherMinutesPerWeek: 0 } }); expect((await rows(page, 'body'))[0]!.data).toMatchObject({ weightKg: 80, date: iso() });
  await col(page, 'חיטוב').getByRole('button').click(); await expect(col(page, 'חיטוב')).toContainText('היעד שלך'); await col(page, 'מסה').getByRole('button').click(); await expect(page.getByText('היעד שלך', { exact: true })).toHaveCount(1); await expect(col(page, 'מסה')).toContainText('היעד שלך');
  const t = await rows(page, 'nutritionTarget'); expect(t).toHaveLength(1); expect(t[0]!.data).toMatchObject({ goal: 'gain', mode: 'auto', method: 'meitar-energy-1' }); const m = t[0]!.data.macros; expect(Math.abs(m.protein * 4 + m.carbs * 4 + m.fat * 9 - m.kcal)).toBeLessThanOrEqual(2);
  await page.getByRole('button', { name: 'ביטול' }).click(); await expect(col(page, 'חיטוב')).toContainText('היעד שלך'); expect((await rows(page, 'profile'))[0]!.data.bodyGoal).toBe('lose');
});

for (const [name, seed] of [['a minor', profile({ birthDate: iso(365 * 15) })], ['pregnancy', profile({ care: ['pregnant'] })], ['an eating-disorder concern', profile({ care: ['eating_disorder'] })]] as const) test(`${name}: tracking and a referral, no numbers`, async ({ page }) => {
  await open(page, [seed, weigh(0, 60), target(10)]); await expect(page.getByRole('heading', { name: 'יומן בלי יעד אוטומטי' })).toBeVisible(); await expect(page.getByRole('article')).toHaveCount(0); await expect(page.getByText(/קק״ל/)).toHaveCount(0);
  await page.getByRole('button', { name: /יעד שקיבלת מאיש מקצוע/ }).click(); await page.getByLabel('קק״ל ליום').fill('2200'); await page.getByLabel('חלבון, גרם').fill('90'); await page.getByLabel('שומן, גרם').fill('75'); await page.getByRole('button', { name: /השלמת פחמימות/ }).click(); await page.getByRole('button', { name: 'שמירת היעד' }).click();
  await expect(page.getByText('היעד שלך, מאיש מקצוע')).toBeVisible(); expect((await rows(page, 'nutritionTarget')).map((x) => x.data.mode).sort()).toEqual(['auto', 'professional']);
});

test('low weight for height: no fat-loss option', async ({ page }) => { await open(page, [profile(), weigh(0, 58)]); await expect(col(page, 'חיטוב').getByRole('button')).toHaveCount(0); await expect(col(page, 'חיטוב')).toContainText('נמוך יחסית לגובה'); await expect(col(page, 'מסה').getByRole('button')).toBeVisible(); });

test('an old weigh-in is not used until it is refreshed', async ({ page }) => {
  await open(page, [profile(), weigh(100, 80)]); await expect(page.getByRole('heading', { name: 'צריך שקילה עדכנית' })).toBeVisible(); await expect(page.getByRole('article')).toHaveCount(0);
  await page.getByLabel(/^משקל/).fill('78.5'); await page.getByRole('button', { name: 'שמירה', exact: true }).click(); await expect(page.getByRole('article')).toHaveCount(3); expect((await rows(page, 'body')).map((b) => b.data.weightKg).sort()).toEqual([78.5, 80]);
});

test('a crash target typed by hand is stopped', async ({ page }) => {
  await open(page, [profile(), weigh(0, 80)]); await page.getByRole('button', { name: /יעד ידני/ }).click(); await page.getByLabel('קק״ל ליום').fill('1000'); await page.getByLabel('חלבון, גרם').fill('100'); await page.getByLabel('שומן, גרם').fill('30'); await page.getByRole('button', { name: /השלמת פחמימות/ }).click();
  await expect(page.getByText(/נמוך ממה שהגוף צורך במנוחה/)).toBeVisible(); await expect(page.getByRole('button', { name: 'שמירת היעד' })).toBeDisabled();
});

test('hidden calories stay hidden, the rest still works', async ({ page }) => {
  await open(page, [profile(), weigh(0, 80), target(5)]); await expect(page.getByText(/קק״ל/).first()).toBeVisible(); await page.getByRole('switch', { name: /הסתרת קלוריות/ }).click(); await expect(page.getByText(/קק״ל/)).toHaveCount(0); await expect(col(page, 'שמירה')).toContainText('חלבון');
  await page.getByRole('button', { name: /איך חישבנו/ }).click(); await expect(page.getByRole('dialog')).toBeVisible(); await expect(page.getByRole('dialog').getByText('Mifflin MD 1990', { exact: false })).toBeVisible();
});

test('how it was calculated: data, assumptions, sources, version', async ({ page }) => {
  await open(page, [profile(), weigh(0, 80)]); await page.getByRole('button', { name: /איך חישבנו/ }).click(); const d = page.getByRole('dialog'); await expect(d).toContainText('1,780'); await expect(d).toContainText('קלוריות משעון לא מתווספות'); await expect(d.getByText(/FAO\/WHO\/UNU/)).toBeVisible(); await expect(d).toContainText('meitar-energy-1');
});

test('calibration: asks first, then a small step; decline, accept and undo', async ({ page }) => {
  await open(page, [profile({ bodyGoal: 'lose' }), target(28), ...weeks()]); const no = page.getByRole('radio', { name: 'לא', exact: true }); await expect(no).toHaveCount(4); for (let i = 0; i < 4; i++) await no.nth(i).click();
  await expect(page.getByText('2,270')).toBeVisible(); // 5% of 2,390 = 119.5 → 120
  await page.getByRole('button', { name: 'להשאיר את היעד הנוכחי' }).click(); await expect(page.getByText(/היעד נשאר לפי הבחירה שלך/)).toBeVisible(); await page.getByRole('button', { name: 'ביטול' }).click();
  await page.getByRole('button', { name: 'לאשר את השינוי' }).click(); await expect.poll(async () => (await rows(page, 'nutritionTarget')).map((x) => x.data.macros.kcal).sort()).toEqual([2270, 2390]); await expect.poll(async () => (await rows(page, 'recommendation'))[0]?.data.status).toBe('accepted');
  await page.getByRole('button', { name: 'ביטול' }).click(); await expect.poll(async () => (await rows(page, 'nutritionTarget')).map((x) => x.data.macros.kcal)).toEqual([2390]); await expect.poll(async () => (await rows(page, 'recommendation'))[0]?.data.status).toBe('undone');
});
test('calibration: a yes holds the target, photos alone never change it', async ({ page }) => {
  await open(page, [profile({ bodyGoal: 'lose' }), target(28), ...weeks()]); const no = page.getByRole('radio', { name: 'לא', exact: true }); await expect(no).toHaveCount(4); await no.nth(0).click(); await page.getByRole('radio', { name: 'כן', exact: true }).nth(1).click(); await no.nth(2).click(); await no.nth(3).click();
  await expect(page.getByText(/נוזלים יכולים להזיז/)).toBeVisible(); await page.reload(); await expect(page.getByText(/נוזלים יכולים להזיז/)).toBeVisible(); expect(await rows(page, 'nutritionTarget')).toHaveLength(1);
});
test('calibration: photo-only logging collects, never proposes', async ({ page }) => { await open(page, [profile({ bodyGoal: 'lose' }), target(28), ...weeks({ visual: true })]); await expect(page.getByText(/שהוערכה מתמונות/)).toBeVisible(); await expect(page.getByRole('button', { name: 'לאשר את השינוי' })).toHaveCount(0); });

for (const [w, font] of [[320, null], [320, '26px'], [390, '26px'], [1280, null]] as const) test(`three goals fit at ${w}px${font ? ' with large text' : ''}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 800 }); await open(page, [profile(), target(5), weigh(0, 80), weigh(3, 80.4)]); if (font) await page.evaluate((f) => document.documentElement.style.setProperty('font-size', f, 'important'), font); await expect(page.getByRole('article')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.tg-col, .tg-col *:not(.sr)')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => `${e.className} ${e.textContent}`))).toEqual([]);
});
