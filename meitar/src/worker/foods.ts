import { Hono } from 'hono';
import type { Food } from '../shared/model';
import { requireUser } from './auth';
import { ApiError, DAY, type AppEnv, type Env } from './env';
import { limit } from './ratelimit';

type FoundFood = Food & { id: string };
type Source = 'off' | 'usda';

const PAGE = 20;
const OFF_FIELDS = 'code,product_name,product_name_he,product_name_en,brands,serving_size,serving_quantity,nutriments';

/* ----------------------------------------------------------------- mapping */

const num = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};
const round = (n: number) => Math.round(n * 10) / 10;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** null when energy or a macro is missing or physically impossible per 100 g. */
function per100(kcal: number | null, protein: number | null, carbs: number | null, fat: number | null, fiber: number | null) {
  if (kcal === null || protein === null || carbs === null || fat === null) return null;
  if (kcal > 905 || protein + carbs + fat > 105) return null;
  // Labels differ from 4/4/9 for good reasons (fibre, alcohol, polyols), so a mismatch only lowers trust.
  const expected = 4 * protein + 4 * carbs + 9 * fat;
  const estimated = Math.abs(expected - kcal) > Math.max(40, kcal * 0.25);
  const plausibleFiber = fiber !== null && fiber <= 100 ? round(fiber) : null;
  return { macros: { kcal: Math.round(kcal), protein: round(protein), carbs: round(carbs), fat: round(fat), fiber: plausibleFiber }, estimated };
}

const food = (f: Pick<FoundFood, 'id' | 'name' | 'brand' | 'barcode' | 'per100' | 'servings' | 'source' | 'sourceId' | 'estimated'>): FoundFood => ({ ...f, favorite: false, usedAt: null });

function serving(label: unknown, grams: unknown): Food['servings'] {
  const g = num(grams);
  return g !== null && g >= 0.1 && g <= 5000 ? [{ name: str(label, 60) || `${round(g)} g`, g: round(g) }] : [];
}

export function fromOff(p: Record<string, unknown>, lang: string): FoundFood | null {
  const code = String(p.code ?? '');
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const kj = num(n['energy-kj_100g']);
  const kcal = num(n['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184);
  const macros = per100(kcal, num(n.proteins_100g), num(n.carbohydrates_100g), num(n.fat_100g), num(n.fiber_100g));
  const name = str(p[`product_name_${lang}`], 200) || str(p.product_name, 200) || str(p.product_name_en, 200) || str(p.product_name_he, 200);
  if (!macros || !name || !/^\d{4,24}$/.test(code)) return null;
  // The search service returns brands as ["xx:brand-name"], the product API as "Brand, Other".
  const brands = Array.isArray(p.brands) ? String(p.brands[0] ?? '').replace(/^[a-z]{2}:/, '').replace(/-/g, ' ') : String(p.brands ?? '').split(',')[0];
  return food({
    id: `off-${code}`, name, brand: str(brands, 120), barcode: code, per100: macros.macros, estimated: macros.estimated,
    servings: serving(p.serving_size, p.serving_quantity), source: 'off', sourceId: code,
  });
}

export function fromFdc(p: Record<string, unknown>): FoundFood | null {
  const nutrients = new Map(((p.foodNutrients ?? []) as { nutrientId?: number; value?: unknown }[]).map((n) => [n.nutrientId, num(n.value)]));
  const get = (...ids: number[]) => ids.map((id) => nutrients.get(id)).find((v) => v != null) ?? null;
  const macros = per100(get(1008, 2048, 2047), get(1003), get(1005), get(1004), get(1079));
  const name = str(p.description, 200);
  const id = String(p.fdcId ?? '');
  if (!macros || !name || !/^\d+$/.test(id)) return null;
  const isGrams = /^(g|grm)$/i.test(String(p.servingSizeUnit ?? ''));
  return food({
    id: `usda-${id}`, name, brand: str(p.brandName ?? p.brandOwner, 120), barcode: null, per100: macros.macros, estimated: macros.estimated,
    servings: isGrams ? serving(p.householdServingFullText, p.servingSize) : [], source: 'usda', sourceId: id,
  });
}

/* ---------------------------------------------------------------- upstream */

async function getJson(url: string, headers: Record<string, string> = {}): Promise<Record<string, unknown> | null> {
  const response = await fetch(url, { headers: { 'User-Agent': 'Meitar/1.0', Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(6000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  return response.json();
}

const present = <T>(items: (T | null)[]) => items.filter((x): x is T => x !== null);

async function searchOff(env: Env, q: string, lang: string) {
  const params = new URLSearchParams({ q, page_size: String(PAGE), fields: OFF_FIELDS, langs: lang === 'he' ? 'he,en' : 'en' });
  const data = await getJson(`${env.OFF_SEARCH_URL ?? 'https://search.openfoodfacts.org'}/search?${params}`);
  return present(((data?.hits ?? []) as Record<string, unknown>[]).map((hit) => fromOff(hit, lang)));
}

async function searchFdc(env: Env, q: string) {
  const params = new URLSearchParams({ query: q, pageSize: String(PAGE), dataType: 'Foundation,SR Legacy,Survey (FNDDS)' });
  const data = await getJson(`${env.FDC_URL ?? 'https://api.nal.usda.gov/fdc/v1'}/foods/search?${params}`, { 'X-Api-Key': env.FDC_API_KEY! });
  return present(((data?.foods ?? []) as Record<string, unknown>[]).map(fromFdc));
}

/* ------------------------------------------------------------------- cache */

const readCache = async <T>(env: Env, key: string) => {
  const row = await env.DB.prepare('SELECT data FROM foods_cache WHERE k = ?1 AND expires_at > ?2').bind(key, Date.now()).first<{ data: string }>();
  return row ? (JSON.parse(row.data) as T) : null;
};
const writeCache = (env: Env, key: string, value: unknown, ttl: number) =>
  env.DB.prepare('INSERT INTO foods_cache (k, data, expires_at) VALUES (?1, ?2, ?3) ON CONFLICT (k) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at')
    .bind(key, JSON.stringify(value), Date.now() + ttl).run();

/* ------------------------------------------------------------------ routes */

interface SearchResult { foods: FoundFood[]; sources: Source[] }

export const foods = new Hono<AppEnv>()
  .use(requireUser)
  .get('/search', async (c) => {
    // Letters, digits and spaces only: the search service treats the rest as query syntax.
    const q = (c.req.query('q') ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}%.' ]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    const lang = c.req.query('lang') === 'en' ? 'en' : 'he';
    if (q.length < 2) throw new ApiError(400, 'bad_request', 'Search for at least 2 characters.');
    await limit(c, ['foods_user', c.get('user').id]);

    const { env } = c;
    // USDA is English only.
    const useFdc = !!env.FDC_API_KEY && !/\p{Script=Hebrew}/u.test(q);
    const key = `search|${lang}|${useFdc ? 'fdc' : ''}|${q}`;
    const cached = await readCache<SearchResult>(env, key);
    if (cached) return c.json(cached);

    const jobs: [Source, Promise<FoundFood[]>][] = [['off', searchOff(env, q, lang)]];
    if (useFdc) jobs.push(['usda', searchFdc(env, q)]);
    const settled = await Promise.allSettled(jobs.map(([, job]) => job));
    const result: SearchResult = { foods: [], sources: [] };
    settled.forEach((outcome, i) => {
      if (outcome.status === 'rejected') return;
      result.sources.push(jobs[i]![0]);
      result.foods.push(...outcome.value);
    });
    if (!result.sources.length) throw new ApiError(502, 'foods_unavailable', 'The food databases did not answer. Try again.');
    if (result.sources.length === jobs.length) await writeCache(env, key, result, 7 * DAY);
    return c.json(result);
  })

  .get('/barcode/:code', async (c) => {
    const code = c.req.param('code');
    if (!/^\d{6,14}$/.test(code)) throw new ApiError(400, 'bad_request', 'A barcode has 6 to 14 digits.');
    await limit(c, ['foods_user', c.get('user').id]);

    const lang = c.req.query('lang') === 'en' ? 'en' : 'he';
    const key = `barcode|${lang}|${code}`;
    let result = await readCache<{ food: FoundFood | null }>(c.env, key);
    if (!result) {
      let data: Record<string, unknown> | null;
      try {
        data = await getJson(`${c.env.OFF_URL ?? 'https://world.openfoodfacts.org'}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`);
      } catch {
        throw new ApiError(502, 'foods_unavailable', 'The food database did not answer. Try again.');
      }
      result = { food: data?.product ? fromOff(data.product as Record<string, unknown>, lang) : null };
      await writeCache(c.env, key, result, result.food ? 30 * DAY : DAY);
    }
    if (!result.food) throw new ApiError(404, 'not_found', 'This product is not in the database.');
    return c.json(result);
  });
