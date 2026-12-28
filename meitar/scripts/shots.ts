import { type Page, test } from '@playwright/test';
import { CAST, type SeedRow, seed, story } from '../tests/e2e/progress-seed';
import { toDate } from '../src/shared/engine/util';

const save = (p: Page, name: string) => p.screenshot({ path: `test-results/shots-png/${name}.png` });
for (const [suffix, viewport] of [['', { width: 430, height: 932 }], ['-wide', { width: 1600, height: 900 }]] as const)
  test(`stills${suffix}`, async ({ browser }) => {
    const p = await browser.newPage({ viewport, locale: 'he-IL' }); await p.goto('/welcome'); await p.locator('.intro.live').waitFor(); await p.addStyleTag({ content: '.in-top, .in-scene { visibility: hidden }' }).catch(() => p.evaluate(() => document.querySelectorAll<HTMLElement>('.in-top, .in-scene').forEach((e) => { e.style.visibility = 'hidden'; })));
    for (const n of [1, 2, 3, 4, 6, 7]) { await p.evaluate((n) => scrollTo({ top: document.querySelector<HTMLElement>(`[data-scene="${n}"]`)!.getBoundingClientRect().top + scrollY + 2, behavior: 'instant' }), n); await p.waitForTimeout(4500); await save(p, n === 1 ? `string${suffix}` : `scene${n}${suffix}`); }
  });

const meal = (id: string, slot: string, hour: number, items: [string, number, number, number, number, number][]): SeedRow => { const d = new Date(); const date = toDate(d.getTime()); d.setHours(hour, 0, 0, 0); return { id, type: 'meal', data: { date, at: d.getTime(), slot, note: '', scanId: null, items: items.map(([name, grams, kcal, protein, carbs, fat]) => ({ name, foodId: null, grams, macros: { kcal, protein, carbs, fat, fiber: null }, source: 'user', estimated: false, unit: 'g', per100: null, sourceId: null, sourceVersion: null, amountSource: 'weighed', fraction: 1, preparation: null, confidence: null, kcalRange: null })) } }; };
for (const lang of ['he', 'en'] as const) test(`app ${lang}`, async ({ browser }) => {
  const he = lang === 'he'; const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: he ? 'he-IL' : 'en-GB', reducedMotion: 'reduce' }); const base = story({ weeks: 26, prefsOver: { lang, theme: 'dark', restAutoStart: true } });
  // Invented meals; the caption beside the pictures says so.
  await seed(p, [...base, meal('now1', 'breakfast', 8, [[he ? 'יוגורט 3%' : 'Yoghurt 3%', 200, 122, 9, 9, 6], [he ? 'שיבולת שועל' : 'Oats', 50, 190, 7, 30, 4], [he ? 'בננה' : 'Banana', 110, 98, 1, 25, 0]]), meal('now2', 'lunch', 13, [[he ? 'חזה עוף בגריל' : 'Grilled chicken breast', 180, 297, 56, 0, 7], [he ? 'אורז לבן מבושל' : 'Cooked white rice', 220, 286, 6, 62, 1], [he ? 'סלט ירקות' : 'Vegetable salad', 200, 60, 2, 10, 1]])], '/');
  await p.waitForTimeout(1200); await save(p, `today-${lang}`);
  for (const [path, name] of [['/nutrition', 'food'], ['/progress', 'progress'], [`/progress/exercise/${CAST.legs}`, 'trend']] as const) { await p.goto(path); await p.waitForTimeout(1200); await save(p, `${name}-${lang}`); }
  await p.goto('/coach'); await p.waitForTimeout(1000); await p.getByRole('textbox').first().fill(he ? 'מה כדאי לשפר?' : 'What should I improve?'); await p.keyboard.press('Enter'); await p.waitForTimeout(2500); await save(p, `coach-${lang}`);
  await p.goto('/'); await p.getByRole('button', { name: he ? 'להתחיל אימון' : 'Start workout' }).click(); await p.waitForURL('**/workout'); await p.waitForTimeout(800); const skip = p.getByRole('button', { name: he ? 'לדלג על החימום' : 'Skip the warm-up' }); await skip.click(); await p.locator('.toast').waitFor(); await p.locator('.toast').waitFor({ state: 'detached' }); await p.getByRole('button', { name: he ? 'לרשום סט 1' : 'Log set 1' }).click(); await p.waitForTimeout(3600); await save(p, `workout-${lang}`);
});
