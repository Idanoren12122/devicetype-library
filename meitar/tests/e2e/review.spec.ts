import { type Page, expect, test } from '@playwright/test';
import { asGuest, item, local, program, seed } from './accounts-helpers';
import { toWork } from './helpers';

/** One test per defect the independent review found in a screen. */
const EX = 'leg-press', DAY = 86_400_000; const jer = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' });
const set = (o: object) => ({ sessionId: 's1', itemId: 'i1', exerciseId: EX, machineId: null, kind: 'work', order: 1, weight: 100, load: 'total', reps: 8, repsMax: null, partials: 0, side: 'both', rir: null, failure: false, technique: null, rom: null, pain: null, painNote: '', restTargetSec: null, restSec: null, restMeasured: false, certainty: 'exact', note: '', at: 1, ...o });
const ses = (date: string, startedAt: number) => ({ name: 'A', date, startedAt, endedAt: startedAt + 3_600_000, status: 'done', programId: null, programRevision: null, dayId: null, gymId: null, items: [], readiness: null, note: '' });
const rows = async (p: Page, type: string) => (await local<any>(p, 'guest', 'rec')).filter((r) => r.type === type && !r.deleted);
const meal = (name: string) => ({ name, foodId: null, grams: 100, macros: { kcal: 100, protein: 10, carbs: 1, fat: 1, fiber: null }, source: 'user', estimated: false, unit: 'g', per100: null, sourceId: null, sourceVersion: null, amountSource: 'user', range: null, fraction: 1, preparation: '' });
const machine = (name: string) => ({ exerciseId: EX, gymId: null, name, increment: 5, load: null, note: '' });
const start = (p: Page) => p.getByRole('button', { name: 'להתחיל אימון' });

test('another machine brings its own load, never the one from the machine before', async ({ context }) => {
  const p = await asGuest(context); const t0 = Date.now() - 3 * DAY, t1 = Date.now() - 6 * DAY;
  await seed(p, 'guest', [['program', 'prog-g', program({ days: [{ id: 'day-a', name: 'A', items: [item(EX, { machineId: 'mA', repMin: 6, repMax: 10, sets: 2 })] }] })], ['machine', 'mA', machine('MachA'), EX], ['machine', 'mB', machine('MachB'), EX],
    ['session', 's1', ses(jer(t0), t0), jer(t0), 'done'], ['session', 's2', ses(jer(t1), t1), jer(t1), 'done'], ['set', 'a1', set({ machineId: 'mA', weight: 200, at: t0 }), EX, 's1'], ['set', 'b1', set({ sessionId: 's2', machineId: 'mB', weight: 80, at: t1 }), EX, 's2']]);
  await p.goto('/'); await start(p).click(); const kg = p.getByRole('textbox', { name: 'משקל עבודה', exact: true }); await expect(kg).toHaveValue('200'); await kg.fill('205');
  await p.getByRole('button', { name: 'MachA' }).click(); await p.getByRole('button', { name: /MachB/ }).click(); await expect(kg).toHaveValue('80');
  await toWork(p); await expect(p.getByRole('textbox', { name: 'משקל', exact: true })).toHaveValue('80'); await p.getByRole('button', { name: /לרשום סט 1/ }).click(); await expect.poll(async () => (await rows(p, 'set')).filter((r) => !['a1', 'b1'].includes(r.id)).map((r) => [r.data.machineId, r.data.weight])).toEqual([['mB', 80]]);
});

test('editing only the note of a workout does not move it, also from another time zone', async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: 'America/New_York', locale: 'he-IL' }); const p = await asGuest(ctx); const at = Date.UTC(2026, 10, 20, 23, 0); // 01:00 on the 21st in Jerusalem
  await seed(p, 'guest', [['session', 's1', ses('2026-11-21', at), '2026-11-21', 'done'], ['set', 'a1', set({ at: at + 60_000 }), EX, 's1']]); await p.goto('/session/s1'); await p.getByRole('button', { name: 'עריכת פרטי האימון' }).click(); await p.getByLabel('הערה').last().fill('hello'); await p.getByRole('button', { name: 'שמירה' }).last().click();
  await expect.poll(async () => (await rows(p, 'session')).find((r) => r.id === 's1')!.data).toMatchObject({ note: 'hello', startedAt: at, endedAt: at + 3_600_000, date: '2026-11-21' }); expect((await rows(p, 'set'))[0].data.at).toBe(at + 60_000); await ctx.close();
});

test('two taps start one workout and copy a day once', async ({ context }) => {
  const p = await asGuest(context); const y = jer(Date.now() - DAY); await seed(p, 'guest', [['meal', 'm1', { date: y, slot: 'lunch', at: Date.now() - DAY, items: [meal('Aa')], note: '', scanId: null }, y]]); const twice = (b: HTMLElement) => { b.click(); b.click(); };
  await p.goto('/nutrition'); await p.getByRole('button', { name: 'כמו ביום הקודם' }).evaluate(twice); await expect(p.getByRole('button', { name: /Aa/ })).toHaveCount(1); await p.waitForTimeout(600); expect((await rows(p, 'meal')).filter((r) => r.data.date !== y)).toHaveLength(1);
  await p.goto('/'); await start(p).evaluate(twice); await expect(p).toHaveURL(/workout/); expect(await rows(p, 'session')).toHaveLength(1);
});

test('the diary moves on to the new day at midnight', async ({ context }) => {
  const p = await asGuest(context); await p.clock.install({ time: new Date('2026-12-27T23:55:00+02:00') }); await p.goto('/nutrition'); await expect(p.locator('header')).toContainText('27'); await p.clock.fastForward(10 * 60_000); await expect(p.locator('header')).toContainText('28');
  await p.getByRole('button', { name: 'הוספת 250 מ״ל' }).click(); await expect.poll(async () => (await rows(p, 'water')).map((r) => r.data.date)).toEqual(['2026-12-28']);
});

test('removing an exercise of your own keeps logged workouts and an open one working', async ({ context }) => {
  const p = await asGuest(context); const id = '11111111-2222-4333-8444-555555555555'; const own = { name: { he: 'תרגיל שלי', en: 'Mine' }, aliases: [], pattern: 'squat', compound: true, unilateral: false, equipment: ['machine'], primary: ['quads'], secondary: [], stresses: [], stability: 4, load: 'total', increment: 5, cues: { he: [], en: [] }, mistakes: { he: [], en: [] }, alternatives: [] };
  const t0 = Date.now() - 3 * DAY; await seed(p, 'guest', [['exercise', id, own], ['program', 'prog-g', program({ days: [{ id: 'day-a', name: 'A', items: [item(id)] }] })], ['session', 's1', ses(jer(t0), t0), jer(t0), 'done'], ['set', 'a1', set({ exerciseId: id, at: t0 }), id, 's1']]);
  await p.goto(`/exercise/${id}`); await p.getByRole('button', { name: 'מחיקת התרגיל' }).click(); await expect(p.getByText('הוסר מהספרייה')).toBeVisible(); await p.goto('/training/library'); await p.getByRole('searchbox').fill('תרגיל שלי'); await expect(p.getByRole('button', { name: /תרגיל שלי/ })).toHaveCount(0);
  await p.goto('/session/s1'); await expect(p.getByRole('heading', { name: 'תרגיל שלי' })).toBeVisible(); await p.goto('/'); await start(p).click(); await expect(p.getByRole('heading', { name: 'תרגיל שלי' })).toBeVisible(); await toWork(p); await p.getByRole('button', { name: /לרשום סט 1/ }).click(); await expect.poll(async () => (await rows(p, 'set')).length).toBe(2);
});
