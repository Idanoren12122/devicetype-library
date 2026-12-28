import AxeBuilder from '@axe-core/playwright';
import { type BrowserContext, type Page, expect, test } from '@playwright/test';
import { asGuest, item, local, program, seed } from './accounts-helpers';
import { overflow } from './helpers';

/** The three stages of an exercise: choose the load, warm up, log work sets. */
const BENCH = 'barbell-bench-press', DAY = 86_400_000; const jer = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' });
const rows = async (p: Page, type: string) => (await local<any>(p, 'guest', 'rec')).filter((r) => r.type === type && !r.deleted);
const kv = async (p: Page, k: string) => (await local<any>(p, 'guest', 'kv')).find((x) => x.k === k)?.v ?? null;
const today = async (p: Page) => (await rows(p, 'set')).filter((r) => !r.id.startsWith('old')).sort((a, b) => a.data.order - b.data.order).map((r) => [r.data.kind, r.data.weight, r.data.reps]);
const past = (exerciseId: string, weight: number, reps: number[], o: object = {}, s = 1) => { const at = Date.now() - (2 + s) * DAY; const id = `old-${s}`; return [['session', id, { name: 'A', date: jer(at), startedAt: at, endedAt: at + 3_600_000, status: 'done', programId: null, programRevision: null, dayId: null, gymId: null, items: [], readiness: null, note: '' }, jer(at), 'done'],
  ...reps.map((r, i) => ['set', `${id}-${i}`, { sessionId: id, itemId: 'i1', exerciseId, machineId: null, kind: 'work', order: i + 1, weight, load: 'total', reps: r, repsMax: null, partials: 0, side: 'both', rir: null, failure: false, technique: null, rom: null, pain: null, painNote: '', restTargetSec: null, restSec: null, restMeasured: false, certainty: 'exact', note: '', at: at + i * 200_000, ...o }, exerciseId, id])] as any[]; };
/** A used phone with these exercises in today's workout, opened on the first one. */
async function open(ctx: BrowserContext, items: object[], extra: any[] = [], prefs: object = {}) {
  const p = await asGuest(ctx); await seed(p, 'guest', [['program', 'prog-g', program({ days: [{ id: 'day-a', name: 'A', items: items as any }] })], ...extra]);
  if (Object.keys(prefs).length) await seed(p, 'guest', [['prefs', 'prefs', { ...(await rows(p, 'prefs'))[0]?.data, ...prefs }]]);
  await p.goto('/'); await p.getByRole('button', { name: /להתחיל אימון|Start workout/ }).click(); await expect(p.locator('.wo-pos')).toBeVisible(); return p;
}
const heavy = (id = BENCH, o = {}) => item(id, { sets: 2, repMin: 4, repMax: 6, ...o });
const b = (p: Page, name: string | RegExp) => p.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }); const load = (p: Page) => p.getByRole('textbox', { name: 'משקל עבודה', exact: true }); const weight = (p: Page) => p.getByRole('textbox', { name: 'משקל', exact: true });
const warm = (p: Page) => p.getByRole('region', { name: 'חימום' }); const pos = (p: Page) => p.locator('.wo-pos'); const step = (p: Page) => p.locator('.dock-step');
const bead = (p: Page, n: number) => p.locator('.strand button').nth(n).click();

test('the chosen load and the warm-up steps survive a reload, another exercise and sets logged there', async ({ context }) => {
  const p = await open(context, [heavy(), item('machine-chest-press')], past(BENCH, 60, [6, 5])); await expect(load(p)).toHaveValue('60'); await load(p).fill('80'); await b(p, 'לחימום').click();
  const steps = async () => (await warm(p).locator('.set .b').allTextContents()).map((x) => x.trim()); await expect(step(p)).toBeVisible(); const all = await steps(); expect(all).toEqual(['32.5 × 8', '52.5 × 4', '67.5 × 2']);
  await p.reload(); await expect(pos(p)).toContainText('חימום 1 מתוך 3'); expect(await steps()).toEqual(all); await b(p, 'סיימתי חימום 1').click(); await expect(pos(p)).toContainText('חימום 2 מתוך 3');
  // Work on the same muscle would normally shorten the warm-up. Steps already shown stay.
  await bead(p, 1); await b(p, 'לדלג על החימום').click(); await weight(p).fill('40'); await b(p, 'לרשום סט 1').click(); await expect.poll(async () => (await today(p)).length).toBe(2);
  await bead(p, 0); await expect(pos(p)).toContainText('חימום 2 מתוך 3'); expect(await steps()).toEqual(all); await expect(warm(p)).toContainText('80');
  await p.reload(); await expect(pos(p)).toContainText('תרגיל 1'); await b(p, 'סיימתי חימום 2').click(); await b(p, 'סיימתי חימום 3').click(); await expect(weight(p)).toHaveValue('80'); await expect(b(p, 'לרשום סט 1')).toBeEnabled(); await p.reload(); await expect(weight(p)).toHaveValue('80'); await expect(b(p, 'לרשום סט 1')).toBeVisible();
});

test('a known load reaches a logged work set in two taps, and undoing the skip returns to the same stage', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 6])); await expect(load(p)).toHaveValue('62.5'); await b(p, 'לדלג על החימום').click(); await b(p, 'ביטול').click();
  await expect(load(p)).toHaveValue('62.5'); await expect(b(p, /^לרשום סט/)).toHaveCount(0); await load(p).fill('65'); await b(p, 'לדלג על החימום').click(); await expect(weight(p)).toHaveValue('65'); await p.reload(); await expect(weight(p)).toHaveValue('65');
  await b(p, 'לרשום סט 1').click(); await expect.poll(() => today(p)).toEqual([['work', 65, 4]]); await b(p, 'לרשום סט 2').click(); await expect.poll(() => today(p)).toEqual([['work', 65, 4], ['work', 65, 4]]);
});

test('skipping halfway keeps what was done, and its undo returns to the next step', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 5])); await b(p, 'לחימום').click(); await b(p, 'סיימתי חימום 1').click(); await b(p, 'לדלג על החימום').click(); await expect(b(p, 'לרשום סט 1')).toBeVisible(); await b(p, 'ביטול').click(); await expect(pos(p)).toContainText('חימום 2 מתוך 3'); expect(await today(p)).toEqual([['warmup', 25, 8]]);
  await b(p, 'לדלג על החימום').click(); await expect(b(p, 'לרשום סט 1')).toBeVisible(); await p.reload(); await p.locator('.warm-log summary').click(); await b(p, 'לחזור לחימום').click(); await expect(pos(p)).toContainText('חימום 2 מתוך 3'); // also long after the message is gone
});

test('one side at a time: the load is for one side, and an undone side is the side to log again', async ({ context }) => {
  const p = await open(context, [heavy('bulgarian-split-squat')]); await expect(p.locator('.dock')).toContainText('לכל צד'); await load(p).fill('20'); await b(p, 'לדלג על החימום').click(); const side = (n: string) => p.getByRole('radio', { name: n, exact: true }); await side('ימין').click(); await b(p, 'לרשום סט 1').click(); await expect(side('שמאל')).toBeChecked(); await expect(pos(p)).toContainText('סט 1 מתוך 2');
  await b(p, 'לבטל את סט 1').click(); await expect(side('ימין')).toBeChecked(); await expect(weight(p)).toHaveValue('20'); await b(p, 'לרשום סט 1').click(); await expect(side('שמאל')).toBeChecked(); await b(p, 'לרשום סט 1').click(); await expect(pos(p)).toContainText('סט 2 מתוך 2'); expect((await rows(p, 'set')).map((s) => s.data.side).sort()).toEqual(['left', 'right']);
});

test('a warm-up step is undone or corrected in place, and undoing the only work set stays with the work sets', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 5])); await b(p, 'לחימום').click(); await b(p, 'סיימתי חימום 1').click(); await b(p, 'לבטל את חימום 1').click(); await expect(pos(p)).toContainText('חימום 1 מתוך 3'); await b(p, 'ביטול').click(); await expect(pos(p)).toContainText('חימום 2 מתוך 3');
  await b(p, /^חימום 1: 25 × 8/).click(); const dlg = p.getByRole('dialog', { name: 'סט חימום' }); await dlg.getByRole('textbox', { name: 'חזרות' }).fill('10'); await dlg.getByRole('button', { name: 'שמירה' }).click(); await expect.poll(() => today(p)).toEqual([['warmup', 25, 10]]); await expect(pos(p)).toContainText('חימום 2 מתוך 3');
  await b(p, 'סיימתי חימום 2').click(); await b(p, 'סיימתי חימום 3').click(); await weight(p).fill('62.5'); await p.getByRole('textbox', { name: 'חזרות', exact: true }).fill('5'); await b(p, 'לרשום סט 1').click(); await b(p, 'לבטל את סט 1').click();
  await expect(b(p, 'לרשום סט 1')).toBeVisible(); await expect(weight(p)).toHaveValue('62.5'); await expect(p.getByRole('textbox', { name: 'חזרות', exact: true })).toHaveValue('5'); await expect(load(p)).toHaveCount(0); expect((await today(p)).filter((s) => s[0] === 'work')).toEqual([]);
  await p.locator('.warm-log summary').click(); await b(p, 'להוסיף סט חימום').click(); await p.getByRole('dialog').getByRole('button', { name: 'לרשום חימום' }).click(); await expect.poll(async () => (await today(p)).filter((s) => s[0] === 'warmup').length).toBe(4); await expect(b(p, 'לרשום סט 1')).toBeVisible();
});

test('rest follows every warm-up, also the last, and never blocks the next set', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 5])); await expect(p.getByRole('timer')).toHaveCount(0); await b(p, 'לחימום').click();
  for (const [i, sec] of [[1, 45], [2, 60], [3, 120]] as const) { await b(p, `סיימתי חימום ${i}`).click(); await expect.poll(async () => (await kv(p, 'rest'))?.target).toBe(sec); await expect(p.getByRole('timer')).toBeVisible(); }
  const end = p.getByRole('timer').getByRole('button').last(); await expect(end).toHaveText('סיום מנוחה'); await expect(end).toHaveAccessibleName('סיום מנוחה'); await expect(b(p, 'לרשום סט 1')).toBeEnabled(); await end.click(); await expect(p.getByRole('timer')).toHaveCount(0); expect((await today(p)).map((s) => s[0])).toEqual(['warmup', 'warmup', 'warmup']); // ending the rest logs nothing
});

test('changing the load recalculates only the steps ahead, measured against the planned load', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 5])); await b(p, 'לחימום').click(); await b(p, 'סיימתי חימום 1').click(); await b(p, 'שינוי משקל').click(); await expect(load(p)).toHaveValue('60'); await load(p).fill('100'); await expect(p.getByRole('region', { name: 'בחירת משקל עבודה' })).toContainText('25 × 8');
  await b(p, 'לחימום').click(); await expect(pos(p)).toContainText('חימום 2 מתוך 3'); await expect(step(p)).toContainText('65'); await expect(warm(p).locator('.set.now')).toContainText('65%'); expect(await today(p)).toEqual([['warmup', 25, 8]]);
});

test('another machine asks for its own load and goes on from the next step; coming back finds the first plan', async ({ context }) => {
  const m = (name: string) => ({ exerciseId: 'leg-press', gymId: null, name, increment: 5, load: null, note: '' });
  const p = await open(context, [heavy('leg-press', { machineId: 'mA' })], [['machine', 'mA', m('MachA'), 'leg-press'], ['machine', 'mB', m('MachB'), 'leg-press'], ...past('leg-press', 200, [6, 5], { machineId: 'mA' }), ...past('leg-press', 80, [6, 5], { machineId: 'mB' }, 2)]);
  await load(p).fill('220'); await b(p, 'לחימום').click(); await b(p, 'סיימתי חימום 1').click(); const pick = async (from: string, to: RegExp) => { await b(p, from).click(); await p.getByRole('dialog').getByRole('button', { name: to }).click(); await expect(p.getByRole('dialog')).toHaveCount(0); };
  await pick('MachA', /MachB/); await expect(load(p)).toHaveValue('80'); await b(p, 'לחימום').click(); await expect(pos(p)).toContainText('חימום 2 מתוך 3'); await expect(step(p)).toContainText('50');
  await pick('MachB', /MachA/); await expect(warm(p)).toContainText('220'); await expect(pos(p)).toContainText('חימום 2 מתוך 3'); await b(p, 'לדלג על החימום').click(); await expect(weight(p)).toHaveValue('220'); await pick('MachA', /MachB/); await expect(weight(p)).toHaveValue('80'); await expect(b(p, 'לרשום סט 1')).toBeVisible(); // skipped is skipped, on any machine
});

test('a swap in the middle of the warm-up starts the new exercise and leaves nothing unfinished behind', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 5])); await b(p, 'לחימום').click(); await b(p, 'סיימתי חימום 1').click(); await b(p, 'תפוס? להחליף').click(); await p.getByRole('dialog').locator('.list button').first().click();
  await expect(p.locator('main h1').first()).not.toHaveText('לחיצת חזה עם מוט'); await expect(pos(p)).toContainText('בחירת משקל עבודה'); await expect(load(p)).toHaveValue(''); const items = (await rows(p, 'session')).find((s) => s.data.status === 'active')!.data.items; expect(items).toHaveLength(2); expect(items[1]).toMatchObject({ sets: 2, replacedFrom: BENCH });
  await b(p, 'לדלג על החימום').click(); await weight(p).fill('20'); await b(p, 'לרשום סט 1').click(); await b(p, 'לרשום סט 2').click(); await expect(b(p, 'לסיים אימון')).toBeVisible(); // not sent back to the replaced one
});

test('no history, no idea of the load: steps by feel, and nothing invented is saved', async ({ context }) => {
  const p = await open(context, [heavy()]); await expect(load(p)).toHaveValue(''); await b(p, 'אין לי הערכה · להתחיל קל').click(); await expect(step(p)).toHaveText('8 חזרות · משקל קל'); await expect(warm(p)).not.toContainText('%'); await b(p, 'סיימתי חימום 1').click(); await expect.poll(() => today(p)).toEqual([['warmup', null, 8]]); await expect(b(p, /^חימום 1: 8 חזרות/)).toBeVisible();
  await b(p, 'לדלג על החימום').click(); await expect(weight(p)).toHaveValue(''); await b(p, 'לרשום סט 1').click(); await expect(p.getByRole('dialog', { name: 'כמה משקל היה?' })).toBeVisible(); expect(await today(p)).toHaveLength(1);
});

test('per side, bodyweight, timed and mobility exercises each start where they should', async ({ context }) => {
  const p = await open(context, [item('dumbbell-bench-press'), item('dips'), item('plank', { repMin: 30, repMax: 60 }), item('knee-to-wall-ankle-mobilization'), item(BENCH, { warmup: [] })], past('dumbbell-bench-press', 20, [8, 8, 8], { load: 'perSide' }));
  await expect(p.locator('.dock')).toContainText('לכל צד'); await b(p, 'לחימום').click(); await expect(step(p)).toContainText('לכל צד'); await expect(step(p)).toContainText('8 ק״ג');
  await bead(p, 1); await expect(step(p)).toHaveText('8 חזרות · בקלות'); await expect(warm(p)).not.toContainText('שינוי משקל'); await b(p, 'סיימתי חימום 1').click(); await expect(b(p, 'לרשום סט 1')).toBeVisible(); await b(p, 'לרשום סט 1').click(); await expect.poll(async () => (await today(p)).at(-1)?.slice(0, 2)).toEqual(['work', 0]);
  for (const n of [2, 3, 4]) { await bead(p, n); await expect(b(p, 'לרשום סט 1')).toBeVisible(); await expect(p.locator('.warm-log')).toHaveCount(0); } // timed, mobility, and a plan saved with no warm-up
});

test('pounds stay pounds from the chooser to the log', async ({ context }) => {
  const p = await open(context, [heavy()], [], { units: 'lb' }); await load(p).fill('135'); await b(p, 'לחימום').click(); await expect(step(p)).toContainText('55 lb'); await b(p, 'לדלג על החימום').click(); await expect(weight(p)).toHaveValue('135'); await b(p, 'לרשום סט 1').click(); await expect.poll(async () => Math.round(((await today(p))[0]?.[1] ?? 0) * 2.20462)).toBe(135);
});

test('the coach during a warm-up: a new load re-plans it, a warm-up counts as the step, a work set moves on', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 5])); await b(p, 'לחימום').click(); await expect(step(p)).toContainText('25'); const d = p.getByRole('dialog', { name: 'מאמן' });
  const say = async (x: string) => { await b(p, 'לשאול את המאמן בלי לצאת מהאימון').click(); await d.getByRole('textbox', { name: /הודעה למאמן/ }).fill(x); await d.getByRole('button', { name: 'לשלוח' }).click(); await expect(d.locator('.talk').last()).toBeVisible(); };
  const close = async () => { await d.getByRole('button', { name: 'סגירה' }).first().click(); await expect(d).toHaveCount(0); };
  await say('תעלה את המשקל בעשרים קילו'); await expect(d.locator('.talk').last()).toContainText('80'); await close(); await expect(warm(p)).toContainText('80'); await expect(step(p)).toContainText('32.5'); await b(p, 'סיימתי חימום 1').click(); await expect(pos(p)).toContainText('חימום 2'); await p.reload(); await expect(warm(p)).toContainText('80'); await expect(pos(p)).toContainText('חימום 2 מתוך 3');
  await say('חימום 50 ל־4'); await expect.poll(() => today(p)).toEqual([['warmup', 32.5, 8], ['warmup', 50, 4]]); expect((await kv(p, 'rest')).target).toBe(60); await close(); await expect(pos(p)).toContainText('חימום 3 מתוך 3');
  await say('80 ל־5'); await expect.poll(async () => (await today(p)).at(-1)).toEqual(['work', 80, 5]); await close(); await expect(b(p, 'לרשום סט 2')).toBeVisible();
});

test('6/6 raises 2 × 4–6, other ranges wait for one past the top, and the plan is not touched', async ({ context }) => {
  const p = await open(context, [heavy(), item('leg-press', { sets: 2, repMin: 8, repMax: 12 }), item('lat-pulldown', { sets: 2, repMin: 8, repMax: 12 })], [...past(BENCH, 60, [6, 6]), ...past('leg-press', 100, [12, 12], {}, 2), ...past('lat-pulldown', 50, [13, 13], {}, 3)]); const before = JSON.stringify((await rows(p, 'program'))[0].data);
  await expect(load(p)).toHaveValue('62.5'); await bead(p, 1); await expect(load(p)).toHaveValue('100'); await bead(p, 2); await expect.poll(async () => Number(await load(p).inputValue())).toBeGreaterThan(50); expect(JSON.stringify((await rows(p, 'program'))[0].data)).toBe(before);
});

test('two quick taps never run through two stages, and finishing leaves no plan behind', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 5])); const dbl = (x: string | RegExp) => b(p, x).evaluate((e: HTMLElement) => { const q = () => (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') as HTMLElement)?.click(); const r = e.getBoundingClientRect(); q(); return new Promise<void>((ok) => { setTimeout(() => { q(); ok(); }, 250); }); });
  await dbl('לחימום'); await p.waitForTimeout(300); expect(await today(p)).toEqual([]); await dbl('סיימתי חימום 1'); await p.waitForTimeout(300); expect(await today(p)).toHaveLength(1); expect(await kv(p, 'plans')).toHaveLength(1);
  await b(p, 'סיום').click(); await b(p, 'לסיים ולשמור').click(); await expect.poll(() => kv(p, 'plans')).toBeNull();
});

const STAGES = async (p: Page, look: (stage: string) => Promise<void>) => { const main = p.locator('.dock .btn.primary'); await expect(main).toBeEnabled(); await look('choose'); await main.click(); await expect(step(p)).toBeVisible(); await look('warm'); await main.click(); await expect(p.getByRole('timer')).toBeVisible(); await look('warm+rest'); for (let i = 0; i < 2; i++) { await expect(main).toBeEnabled(); await main.click(); } await expect(p.locator('.dock-fields')).toBeVisible(); await look('work+rest'); await expect(main).toBeEnabled(); await main.click(); await expect(p.locator('.set.done')).not.toHaveCount(0); await look('set 2+rest'); };
for (const [w, h] of [[390, 760], [393, 664], [375, 667], [430, 932], [320, 568]] as const) for (const lang of ['he', 'en'] as const) for (const big of [false, true]) test(`every stage keeps its row and its button in view at ${w}×${h}, ${lang}${big ? ', large text' : ''}`, async ({ context }) => {
  const p = await open(context, [heavy('machine-chest-press'), item('lat-pulldown')], past('machine-chest-press', 60, [6, 6]), { lang }); await p.setViewportSize({ width: w, height: h }); if (big) await p.evaluate(() => document.documentElement.style.setProperty('font-size', '22px', 'important')); const bad: string[] = [];
  await STAGES(p, async (stage) => { await p.waitForTimeout(450); bad.push(...(await p.evaluate((large) => { const out: string[] = []; const dock = document.querySelector('.dock')!.getBoundingClientRect(), top = document.querySelector('.wo-top')!.getBoundingClientRect().bottom; const row = document.querySelector('.set.now')?.getBoundingClientRect(); if (row && row.bottom > dock.top + 1) out.push(`row ${Math.round(row.bottom - dock.top)} behind the panel`); if (row && row.top < top) out.push('row above the top bar'); const time = document.querySelector('.rest .time bdi')?.getBoundingClientRect(); if (time) for (const e of document.querySelectorAll('.rest-acts button')) { const r = e.getBoundingClientRect(); if (r.left < time.right && r.right > time.left && r.top < time.bottom && r.bottom > time.top) out.push(`rest time over ${e.textContent}`); } const acts = document.querySelector('.rest-acts')?.getBoundingClientRect(); if (!large && time && acts && acts.top > time.bottom) out.push('rest controls on a second line'); if (dock.bottom > innerHeight + 1 || dock.top < top) out.push('panel cut'); 
    for (const e of document.querySelectorAll<HTMLElement>('main button, main a, main summary')) { if (e.matches('.wo-chips .chip:not(:first-child)') && e.scrollWidth > e.clientWidth + 1) out.push(`chip cut: ${e.textContent}`); const r = e.getBoundingClientRect(); if (r.width > 0 && (r.width < 43.5 || r.height < 43.5)) out.push(`small: ${e.getAttribute('aria-label') ?? e.textContent}`); if (e.closest('.dock') && e.scrollWidth > e.clientWidth + 1) out.push(`text cut: ${e.textContent}`); } return out; }, big)).map((x) => `${stage}: ${x}`), ...(await overflow(p)).filter((x) => !x.startsWith('DIV.rest-line')).map((x) => `${stage}: ${x}`)); });
  expect(bad).toEqual([]);
});

test('with the keyboard open the field and the button of every stage stay in view', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 6])); await p.setViewportSize({ width: 390, height: 400 }); await load(p).click(); await expect(load(p)).toBeInViewport({ ratio: 0.95 }); await expect(b(p, 'לחימום')).toBeInViewport({ ratio: 0.95 }); await b(p, 'לחימום').click(); await b(p, 'סיימתי חימום 1').click(); await expect(b(p, 'סיימתי חימום 2')).toBeInViewport({ ratio: 0.95 });
  await b(p, 'לדלג על החימום').click(); await weight(p).click(); await expect(weight(p)).toBeInViewport({ ratio: 0.95 }); await expect(b(p, 'לרשום סט 1')).toBeInViewport({ ratio: 0.95 });
});

for (const theme of ['light', 'dark'] as const) test(`no WCAG A/AA violations in any stage, ${theme}`, async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [6, 6]), { theme }); await p.emulateMedia({ reducedMotion: 'reduce' }); const bad: string[] = [];
  await STAGES(p, async (stage) => { await p.waitForTimeout(800); const r = await new AxeBuilder({ page: p as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze(); bad.push(...r.violations.map((v) => `${stage} ${v.id}: ${v.nodes[0]!.target.join(' ')}`)); }); expect(bad).toEqual([]);
});

test('no rest timer after the last set of the workout, and one between sets', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [5, 5])); await b(p, 'לדלג על החימום').click(); await b(p, 'לרשום סט 1').click(); await expect(p.locator('.dock .rest')).toBeVisible();
  await b(p, 'לרשום סט 2').click(); await expect(p.getByRole('button', { name: /לסיים אימון/ })).toBeVisible(); await expect(p.locator('.dock .rest')).toHaveCount(0); expect(await kv(p, 'rest')).toBeFalsy();
});
test('the coach over the workout keeps its title and the rest timer in view', async ({ context }) => {
  const p = await open(context, [heavy()], past(BENCH, 60, [5, 5])); await b(p, 'לדלג על החימום').click(); await b(p, 'לרשום סט 1').click(); await p.getByRole('button', { name: /^לשאול את המאמן/ }).click(); const d = p.getByRole('dialog', { name: 'מאמן' }); const box = d.getByRole('textbox');
  for (const x of ['כמה לנוח בין סטים?', 'המשקל כבד מדי', 'כמה עשיתי בפעם שעברה?']) { await box.fill(x); await box.press('Enter'); await expect(d.locator('.mine').last()).toHaveText(x); await expect(d.locator('.thread > :last-child')).toHaveClass(/talk/); }
  const at = await d.evaluate((e) => { const y = (q: string) => { const r = e.querySelector(q)!.getBoundingClientRect(); return [r.top, r.bottom]; }; return { sheet: y('.sheet-body'), head: y('.sheet-head'), rest: y('.rest'), scrolled: e.querySelector('.sheet-body')!.scrollTop }; });
  expect(at.scrolled).toBeGreaterThan(0); expect(at.head[0]).toBeGreaterThanOrEqual(at.sheet[0]! - 1); expect(at.rest[0]).toBeGreaterThanOrEqual(at.head[1]! - 1); expect(at.rest[1]).toBeLessThan(at.sheet[1]!); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/coach-in.png` });
});
test('a message with undo leaves finish and the coach button free, above the dock', async ({ context }) => {
  const p = await open(context, [heavy(), item('machine-chest-press')], past(BENCH, 60, [5, 5])); await b(p, 'לדלג על החימום').click(); await expect(p.locator('.toast')).toBeVisible(); await p.waitForTimeout(400);
  const y = async (q: string) => (await p.locator(q).boundingBox())!; const toast = await y('.toast'), dock = await y('.dock'), top = await y('.wo-top'); expect(toast.y + toast.height).toBeLessThanOrEqual(dock.y); expect(toast.y).toBeGreaterThan(top.y + top.height); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/toast.png` });
  await p.getByRole('button', { name: /^לשאול את המאמן/ }).click({ timeout: 3000 }); await expect(p.getByRole('dialog', { name: 'מאמן' })).toBeVisible();
});
