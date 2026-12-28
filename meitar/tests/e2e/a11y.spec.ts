import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { onboard, overflow, start, toWork } from './helpers';

const ROUTES = ['/', '/training', '/training/library', '/exercise/lat-pulldown', '/history', '/nutrition', '/nutrition/targets', '/progress', '/recovery', '/coach', '/recommendations', '/science', '/settings', '/settings/data', '/settings/ai', '/friends', '/workout', '/login', '/register'];
for (const scheme of ['light', 'dark'] as const) test(`no WCAG A/AA violations, ${scheme}`, async ({ page }) => {
  test.setTimeout(120_000); await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' }); await onboard(page); await start(page); const bad: string[] = [];
  for (const r of ROUTES) { await page.goto(r); await page.waitForTimeout(500); const res = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze(); for (const v of res.violations) bad.push(`${r} ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`); }
  expect(bad).toEqual([]);
});

test('enlarged text and an open keyboard: save stays reachable, nothing is cut sideways', async ({ page }) => {
  await onboard(page); await start(page); await toWork(page); await page.evaluate(() => document.documentElement.style.setProperty('font-size', '26px', 'important')); await page.setViewportSize({ width: 393, height: 380 }); // what is left above the iOS keyboard
  await page.getByLabel(/^משקל/).filter({ visible: true }).first().click(); const save = page.getByRole('button', { name: /לרשום סט 1/ }); await expect(save).toBeInViewport({ ratio: 0.95 }); expect(await overflow(page)).toEqual([]);
});

test('large text does not break any screen', async ({ page }) => {
  test.setTimeout(90_000); await onboard(page); const bad: string[] = [];
  for (const r of ROUTES) { await page.goto(r); await page.evaluate(() => document.documentElement.style.setProperty('font-size', '26px', 'important')); await page.waitForTimeout(400); const o = await overflow(page); if (o.length) bad.push(`${r} → ${o.join(' ; ')}`); }
  expect(bad).toEqual([]);
});

test('sheets trap focus, close with Escape and return focus', async ({ page }) => {
  await onboard(page); await page.goto('/training'); const add = page.getByRole('button', { name: 'תוכנית חדשה' }); await add.focus(); await page.keyboard.press('Enter'); const dlg = page.getByRole('dialog'); await expect(dlg).toBeVisible();
  for (let i = 0; i < 40; i++) await page.keyboard.press('Tab'); expect(await page.evaluate(() => !document.activeElement || document.activeElement === document.body || !!document.activeElement.closest('dialog, [role=dialog]'))).toBe(true);
  await page.keyboard.press('Escape'); await expect(dlg).toBeHidden(); await expect(add).toBeFocused();
});
