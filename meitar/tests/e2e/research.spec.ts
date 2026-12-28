import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { onboard, overflow } from './helpers';

test.use({ serviceWorkers: 'block' }); // so the stand-in answers can be served

const study = { pmid: '40000001', doi: '10.1000/new', title: 'Rest between sets and muscle growth: a very recent meta-analysis', authors: 'Levi A, Cohen B', year: 2026, journal: 'J Test', kind: 'meta_analysis', conclusion: 'Longer rest <img src=x onerror=alert(1)> helped a little.' };

test('new studies: only on tap, only topic words leave, kept apart from the vetted library', async ({ page }) => {
  await onboard(page);
  const sent: string[] = []; await page.route('**/api/research/search**', (r) => { sent.push(new URL(r.request().url()).searchParams.get('q')!); return r.fulfill({ json: { studies: [study, { ...study, pmid: '39205815', doi: null }], query: 'x' } }); });
  await page.goto('/science'); await page.getByRole('searchbox').fill('כמה זמן מנוחה 83.5 קילו'); const live = page.getByRole('region', { name: 'מחקרים חדשים' });
  await expect(live.getByText('rest interval')).toBeVisible(); expect(sent).toEqual([]);
  await live.getByRole('button', { name: 'לחפש ב-PubMed' }).click(); await expect(live.getByText(/לא נבדקו על ידינו/)).toBeVisible(); expect(sent).toEqual(['rest interval']);
  await expect(live.getByRole('link')).toHaveCount(2); await expect(live.getByText('כבר במאגר')).toHaveCount(1); // Singer 2024 is vetted, so it opens with its reviewed limits
  expect(await overflow(page)).toEqual([]); expect((await new AxeBuilder({ page: page as never }).analyze()).violations.map((v) => v.id)).toEqual([]);
  await live.getByRole('link').first().click(); await expect(page).toHaveURL(/pubmed-40000001/); await expect(page.getByText(/לא נבדקו על ידינו/)).toBeVisible(); await expect(page.getByText('<img src=x')).toBeVisible();
  await expect(page.getByRole('link', { name: 'PubMed' })).toHaveAttribute('href', 'https://pubmed.ncbi.nlm.nih.gov/40000001/'); await page.setViewportSize({ width: 320, height: 640 }); expect(await overflow(page)).toEqual([]);
  await page.reload(); await expect(page.getByText(study.title)).toBeVisible(); // still readable without a connection
});

test('new studies: failure is said plainly, and Hebrew without a known topic asks for English', async ({ page }) => {
  await onboard(page);
  await page.route('**/api/research/search**', (r) => r.abort()); await page.goto('/science'); await page.getByRole('searchbox').fill('sleep'); await page.getByRole('button', { name: 'לחפש ב-PubMed' }).click(); await expect(page.getByText(/אין חיבור כרגע/)).toBeVisible();
  await page.getByRole('searchbox').fill('שלום'); await expect(page.getByText(/נושא באנגלית/)).toBeVisible(); await expect(page.getByRole('button', { name: 'לחפש ב-PubMed' })).toHaveCount(0);
});

test('without AI, a question about research leads to the study search', async ({ page }) => {
  await onboard(page);
  await page.goto('/coach'); await page.getByRole('textbox').fill('מה אומר המחקר על קפאין'); await page.getByRole('button', { name: 'לשלוח' }).click(); await page.getByRole('button', { name: 'לחיפוש מחקרים' }).click(); await expect(page).toHaveURL(/science\?q=caffeine/);
});

test('a store that does not answer is explained, instead of an empty page', async ({ page }) => {
  await page.addInitScript(() => { const never = {} as IDBOpenDBRequest; IDBFactory.prototype.open = () => never; });
  await page.goto('/'); await expect(page.getByText(/האחסון במכשיר לא עונה כרגע/)).toBeVisible({ timeout: 15_000 }); await expect(page.getByRole('button')).toHaveCount(1);
});
