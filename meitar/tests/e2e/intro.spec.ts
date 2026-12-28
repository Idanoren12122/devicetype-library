import { expect, test } from '@playwright/test';

const HEADS = ['נגיעה אחת, והסט רשום', 'עוד 2.5?', 'לנוח', 'כמה נשאר להיום?', 'ככה זה נראה', 'נשאר אצלך', 'מתחילים מהמטרה'];
test('the opening page tells its seven scenes in order and starts a program from either end', async ({ page }) => {
  await page.goto('/'); const heads = page.locator('.intro').getByRole('heading'); await expect(heads).toHaveCount(7);
  for (const [i, h] of HEADS.entries()) await expect(heads.nth(i)).toHaveAccessibleName(h);
  await page.locator('.intro.live').waitFor(); await expect(page.getByRole('button', { name: 'לבנות תוכנית' })).toHaveCount(2);
  await page.getByRole('button', { name: 'לבנות תוכנית' }).last().scrollIntoViewIfNeeded(); await page.getByRole('button', { name: 'לבנות תוכנית' }).last().click(); await expect(page.locator('.intro')).toHaveCount(0);
});
for (const [width, height] of [[320, 568], [390, 760], [844, 390], [1440, 900]] as const) test(`every headline and text is on the screen, clear of each other, at ${width}×${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await page.goto('/'); await page.locator('.intro.live').waitFor(); await page.evaluate(() => document.fonts.ready);
  for (const n of [2, 3, 4, 6, 7]) for (const k of [0.05, 0.95]) {
    await page.evaluate(([n, k]) => { const s = document.querySelector(`[data-scene="${n}"]`)!, r = s.getBoundingClientRect(); scrollTo({ top: r.top + scrollY + (r.height - innerHeight) * k!, behavior: 'instant' }); }, [n, k]); await page.waitForTimeout(300);
    const at = await page.evaluate((n) => { const s = document.querySelector(`[data-scene="${n}"]`)!; const [a, b] = ['.in-big', '.in-small'].map((c) => s.querySelector(c)!.getBoundingClientRect()); return { inside: [a!, b!].every((r) => r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1), cross: !(a!.bottom <= b!.top + 1 || b!.bottom <= a!.top + 1 || a!.right <= b!.left || b!.right <= a!.left) }; }, n);
    expect(at, `scene ${n} at ${k}`).toEqual({ inside: true, cross: false });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
test('with reduced motion nothing moves: pictures, all texts, and no 3D code', async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: 'reduce', locale: 'he-IL', viewport: { width: 390, height: 760 } }); const js: string[] = []; page.on('request', (r) => { if (r.url().includes('/assets/intro/')) js.push(r.url()); });
  await page.goto('/'); await expect(page.locator('.intro').getByRole('heading')).toHaveCount(7); const stills = page.locator('.in-still img'); await expect(stills).toHaveCount(5);
  for (const i of [0, 1, 2, 3, 4]) { await stills.nth(i).scrollIntoViewIfNeeded(); await expect.poll(() => stills.nth(i).evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(100); }
  await expect(page.locator('.intro.live')).toHaveCount(0); expect(js).toEqual([]); await page.close();
});
test('the gallery moves sideways', async ({ page }) => {
  await page.goto('/'); await page.locator('.intro.live').waitFor(); const g = page.getByRole('group', { name: 'מסכים מהאפליקציה' }); await g.scrollIntoViewIfNeeded(); await expect(g.locator('img')).toHaveCount(6);
  const x = () => g.locator('figure').nth(1).evaluate((e) => e.getBoundingClientRect().left); const from = await x(); await g.evaluate((e) => e.scrollBy({ left: -300 })); await expect.poll(async () => (await x()) - from).toBeGreaterThan(100);
});
