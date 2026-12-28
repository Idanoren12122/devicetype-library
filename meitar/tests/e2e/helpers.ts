import { type Page, expect } from '@playwright/test';

export interface Row { id: string; type: string; data: any; deleted: number; dirty: number }
/** Reads the on-device store directly: what is really saved, not what the screen says. */
export const rows = (p: Page, type: string, db = 'meitar-guest') => p.evaluate(([type, db]) => new Promise<any[]>((ok, no) => { const q = indexedDB.open(db!); q.onerror = () => no(q.error); q.onsuccess = () => { const g = q.result.transaction('rec').objectStore('rec').getAll(); g.onsuccess = () => { q.result.close(); ok(g.result.filter((x) => x.type === type && !x.deleted)); }; }; }), [type, db]) as Promise<Row[]>;

export async function onboard(p: Page, o: { goal?: RegExp; exp?: RegExp; days?: number; method?: RegExp } = {}) {
  await p.goto('/'); await p.getByRole('button', { name: 'לבנות תוכנית' }).first().click();
  const next = () => p.getByRole('button', { name: 'המשך' }).click(); await next(); // training and food
  await p.getByRole('button', { name: o.goal ?? /מסת שריר/ }).click(); await next();
  if (o.exp) await p.getByRole('button', { name: o.exp }).click(); await next();
  if (o.days) await p.getByRole('radio', { name: String(o.days), exact: true }).or(p.getByRole('button', { name: String(o.days), exact: true })).first().click(); await next();
  await next(); await next(); await next();
  if (o.method) await p.getByRole('button', { name: o.method }).click(); await next();
  await p.getByRole('button', { name: 'מתאים לי' }).click(); await p.getByRole('button', { name: 'אחר כך' }).click(); await expect(p.getByRole('button', { name: 'להתחיל אימון' })).toBeVisible();
}
export async function start(p: Page) { await p.goto('/'); await p.getByRole('button', { name: 'להתחיל אימון' }).click(); await expect(p).toHaveURL(/workout/); }
/** From choosing a load to the first work set, without warming up. `kg` is typed as the working weight; left out, it stays as offered. */
export async function toWork(p: Page, kg?: number) {
  const skip = p.getByRole('button', { name: 'לדלג על החימום' }); await expect(skip).toBeVisible(); await expect(p.getByRole('button', { name: /^לרשום סט/ })).toHaveCount(0);
  if (kg !== undefined) await p.getByRole('textbox', { name: 'משקל עבודה', exact: true }).fill(String(kg)); await skip.click(); await expect(p.getByRole('button', { name: /^לרשום סט 1/ })).toBeEnabled();
}
/** Anything in the page content that sticks out of the viewport. */
export const overflow = (p: Page) => p.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && !e.closest('.scroll, .tbl-wrap, svg, .sr-only') && (r.left < -1 || r.right > innerWidth + 1); }).slice(0, 4).map((e) => `${e.tagName}.${e.className}: ${e.textContent?.slice(0, 40)}`));
