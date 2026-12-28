import { type Page, expect, test } from '@playwright/test';
import { CAST, prefs, seed, story } from './progress-seed';
import { rows } from './helpers';
import { toDate } from '../../src/shared/engine/util';

/** What an automatic WCAG scan cannot see: the order digits are drawn in, reachable messages, focus and target size. Synthetic data only. */
const today = toDate(Date.now());
const EXTRA = [
  { id: 'mt', type: 'meal', data: { date: today, at: Date.now(), slot: 'breakfast', note: '', scanId: null, items: [{ name: 'Test yogurt', foodId: null, grams: 200, macros: { kcal: 1130, protein: 48, carbs: 120, fat: 30, fiber: null }, source: 'user', estimated: true, unit: 'g', per100: null, sourceId: null, sourceVersion: null, amountSource: 'user', range: null, fraction: 1, preparation: '' }] } },
  { id: 'wt', type: 'water', data: { date: today, at: Date.now(), ml: 750 } }, { id: 'su', type: 'supplement', data: { name: 'Test pill', dose: '', active: true } },
];
const open = async (p: Page, path: string, lang: 'he' | 'en' = 'he') => { await p.emulateMedia({ reducedMotion: 'reduce' }); await seed(p, [...story({ weeks: 6, prefsOver: { lang } }), ...EXTRA] as never, path); };

/** Number runs ("8–12", "+2.5", "0 / 75") whose characters are not drawn from left to right. */
const reversed = (p: Page) => p.evaluate(() => {
  const bad: string[] = []; const inline = (e: Element) => ['inline', 'contents'].includes(getComputedStyle(e).display); const blocks = new Map<Element, Text[]>(); const w = document.createTreeWalker(document.querySelector('dialog[open]') ?? document.querySelector('main')!, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { let e = w.currentNode.parentElement!; if (e.closest('.sr, svg')) continue; while (e.parentElement && inline(e)) e = e.parentElement; if (e.checkVisibility()) blocks.set(e, [...(blocks.get(e) ?? []), w.currentNode as Text]); }
  for (const nodes of blocks.values()) {
    const at = nodes.flatMap((n) => [...Array(n.data.length).keys()].map((i) => [n, i] as const)); const s = nodes.map((n) => n.data).join('');
    for (const m of s.matchAll(/(?<![\p{L}\d])[+−≥≈]?\d(?:[\d.,:]*\d)?(?: ?[–/×] ?[+−]?\d(?:[\d.,:]*\d)?)*/gu)) { if (!/[+−≥≈–/×]/.test(m[0])) continue; let x = -1e9, y: number | null = null;
      for (let i = m.index; i < m.index + m[0].length; i++) { if (s[i] === ' ') continue; const r = document.createRange(); r.setStart(at[i]![0], at[i]![1]); r.setEnd(at[i]![0], at[i]![1] + 1); const b = r.getBoundingClientRect(); if (!b.width) continue; if (y !== null && Math.abs(b.top - y) > 12) break; y = b.top; if (b.left < x - 1) { bad.push(`${m[0]} in "${s.slice(Math.max(0, m.index - 20), m.index + 25)}"`); break; } x = b.left; } }
  }
  return bad;
});

test('Hebrew: ranges, signs and ratios are drawn left to right', async ({ page }) => {
  test.setTimeout(90_000); await open(page, '/'); const bad: string[] = [];
  for (const r of ['/', '/training/program/p1', `/exercise/${CAST.up}`, '/nutrition', '/nutrition/targets', '/progress', '/progress/strength', `/progress/exercise/${CAST.up}`, '/progress/week', '/recovery', '/settings', '/settings/schedule', '/settings/principles']) { await page.goto(r); await expect(page.locator('main h1').first()).toBeVisible(); await page.waitForTimeout(350); bad.push(...(await reversed(page)).map((x) => `${r}: ${x}`)); }
  expect(bad).toEqual([]);
});
test('Hebrew coach: a prefix hyphen stays beside its letter and a range stays in order', async ({ page }) => {
  await open(page, '/'); await seed(page, [{ id: 'c1', type: 'conversation', data: { title: 'Test', createdAt: Date.now(), updatedAt: Date.now() } }, { id: 'm1', type: 'message', data: { conversationId: 'c1', role: 'assistant', text: 'אפשר לעלות מ-35 ל-37.5 בטווח 8–12', at: Date.now(), via: 'device', raw: null, chips: [] } }] as never, '/coach?c=c1');
  const n = page.locator('.talk bdi.n'); await expect(n.first()).toBeVisible(); expect(await n.allTextContents()).toEqual(['35', '37.5', '8–12']);
});

test('a message and its undo work while a sheet is open', async ({ page }) => {
  await open(page, '/nutrition'); await page.getByRole('button', { name: 'עריכה' }).click(); const sheet = page.getByRole('dialog'); await sheet.getByRole('button', { name: 'מחיקת Test pill' }).click();
  await expect.poll(async () => (await rows(page, 'supplement')).length).toBe(0); const undo = page.locator('.toast').getByRole('button', { name: 'ביטול' }); await expect(page.locator('.toast')).toHaveCount(1);
  await undo.click({ timeout: 3000 }); await expect.poll(async () => (await rows(page, 'supplement')).length).toBe(1); await expect(sheet).toBeVisible();
});
test('deleting a drink can be undone', async ({ page }) => {
  await open(page, '/nutrition', 'en'); await page.getByRole('button', { name: /750.*details/ }).click(); const sheet = page.getByRole('dialog'); await sheet.getByRole('button', { name: 'Delete 750 ml' }).click(); await expect.poll(async () => (await rows(page, 'water')).length).toBe(0);
  await sheet.getByRole('button', { name: 'Undo' }).click(); await expect.poll(async () => (await rows(page, 'water')).length).toBe(1);
});

test('onboarding: every step opens at its top, on its question', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 }); await page.goto('/'); await page.getByRole('button', { name: 'לבנות תוכנית' }).first().click(); const next = page.locator('.ob-foot button'); await next.click();
  await page.getByRole('button', { name: /מסת שריר/ }).click(); await page.evaluate(() => scrollTo(0, 9999)); expect(await page.evaluate(() => scrollY)).toBeGreaterThan(40); await next.click();
  const h = page.getByRole('heading', { level: 1, name: /ניסיון/ }); await expect(h).toBeFocused(); expect(await page.evaluate(() => scrollY)).toBe(0); await expect(h).toBeInViewport();
});
test('a new screen takes focus to its heading instead of losing it', async ({ page }) => {
  await open(page, '/settings', 'en'); await page.getByRole('link', { name: /Goals/ }).focus(); await page.keyboard.press('Enter'); await expect(page.getByRole('heading', { level: 1, name: /goals/i })).toBeFocused();
});
for (const lang of ['he', 'en'] as const) test(`choices follow the arrow keys, ${lang}`, async ({ page }) => {
  await open(page, '/progress/strength', lang); const r = page.getByRole('radiogroup').first().getByRole('radio'); const on = await r.evaluateAll((l) => l.findIndex((x) => x.getAttribute('aria-checked') === 'true')); await r.nth(on).focus();
  await page.keyboard.press(lang === 'he' ? 'ArrowLeft' : 'ArrowRight'); await expect(r.nth(on + 1)).toBeFocused(); await expect(r.nth(on + 1)).toHaveAttribute('aria-checked', 'true'); await page.keyboard.press(lang === 'he' ? 'ArrowRight' : 'ArrowLeft'); await expect(r.nth(on)).toHaveAttribute('aria-checked', 'true');
});

for (const lang of ['he', 'en'] as const) test(`short text buttons have a 44 px target and choices keep apart in large text, ${lang}`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 }); await open(page, '/', lang); const bad: string[] = [];
  for (const r of ['/', `/exercise/${CAST.up}`, `/progress/exercise/${CAST.up}`, '/progress/compare', '/nutrition', '/nutrition/add', '/settings/profile', '/recovery']) { await page.goto(r); await page.waitForTimeout(350); await page.evaluate(() => document.documentElement.style.setProperty('font-size', '22px', 'important'));
    bad.push(...(await page.evaluate(() => { const out: string[] = []; const t = (e: Element) => e.textContent!.slice(0, 20);
      for (const e of document.querySelectorAll('main .link, main button.n-huge')) { if (!e.matches('a, button')) continue; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); const x = b.left + b.width / 2, y = b.top + b.height / 2; if (b.height < 43.5) out.push(`${t(e)}: low`); for (const d of [-21, 21]) if (!e.contains(document.elementFromPoint(x + d, y))) out.push(`${t(e)}: narrow`); }
      for (const e of document.querySelectorAll('main .seg button')) if (e.scrollWidth > e.clientWidth + 1) out.push(`${t(e)}: spills`); if (document.documentElement.scrollWidth > innerWidth) out.push('page overflow'); return out; })).map((x) => `${r} ${x}`)); }
  expect(bad).toEqual([]);
});
test('program changes point forward in English', async ({ page }) => {
  await seed(page, story({ weeks: 4, prefsOver: prefs({ lang: 'en' }) }) as never, '/training/program/p1'); await page.getByRole('main').getByRole('button', { name: /options|menu|more/i }).first().click(); await page.getByRole('dialog').getByRole('button', { name: /adapt/i }).click(); const row = page.getByRole('dialog').locator('.list .cap').first(); await expect(row).toContainText('→'); await expect(row).not.toContainText('←');
});

test.describe('on an iPhone in Safari', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  test('the first setup step says to add the app to the Home Screen before filling anything in', async ({ page: p }) => {
    await p.goto('/'); await p.getByRole('button', { name: 'לבנות תוכנית' }).first().click(); const s = p.getByText('באייפון כדאי להוסיף קודם למסך הבית'); await expect(s).toBeVisible(); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/ob1.png` });
    await s.click(); await expect(p.getByText('בספארי, ללחוץ על כפתור השיתוף')).toBeVisible(); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/ob2.png` }); await p.getByRole('button', { name: 'דילוג' }).click(); await expect(s).toHaveCount(0);
  });
});
