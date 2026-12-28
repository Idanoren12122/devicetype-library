import { Hono } from 'hono';
import type { Food, Micro } from '../shared/model';
import { requireUser } from './auth';
import { ApiError, DAY, type AppEnv, type Env } from './env';
import { energyMismatch, plausiblePer100, saltToSodium, toMicro, withMicros, type MassUnit } from './nutrients';
import { limit } from './ratelimit';

type FoundFood = Food & { id: string };
type Source = 'off' | 'usda';

const PAGE = 20;
const OFF_FIELDS = 'code,product_name,product_name_he,product_name_en,brands,serving_size,serving_quantity,serving_quantity_unit,product_quantity_unit,nutrition_data_per,last_modified_t,nutriments';

/* ----------------------------------------------------------------- mapping */

const num = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};
const round = (n: number) => Math.round(n * 10) / 10;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

interface Values { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null }
/** null when energy or a macro is missing or impossible. `estimated` marks values that do not add up. */
function nutrition({ kcal, protein, carbs, fat, fiber }: Values, micros: Partial<Record<Micro, number>>) {
  if (kcal === null || protein === null || carbs === null || fat === null) return null;
  const core = plausiblePer100({ kcal, protein, carbs, fat, fiber });
  return core && { per100: withMicros(core, micros), estimated: energyMismatch(core) };
}

const food = (f: Omit<FoundFood, 'favorite' | 'usedAt' | 'density'>): FoundFood => ({ ...f, density: null, favorite: false, usedAt: null });
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** `quantity` is in the food's own basis. */
function serving(label: unknown, quantity: unknown, basis: Food['basis']): Food['servings'] {
  const g = num(quantity);
  return g !== null && g >= 0.1 && g <= 5000 ? [{ name: str(label, 60) || `${round(g)} ${basis}`, g: round(g) }] : [];
}

/**
 * Open Food Facts stores every weight, vitamins included, in grams per 100 g or 100 ml, whatever the label says.
 * https://world.openfoodfacts.org/data/data-fields.txt
 */
const OFF_MICROS: Record<Micro, string[]> = {
  sugars: ['sugars'], satFat: ['saturated-fat'], transFat: ['trans-fat'], cholesterol: ['cholesterol'], sodium: ['sodium'], potassium: ['potassium'],
  calcium: ['calcium'], iron: ['iron'], magnesium: ['magnesium'], phosphorus: ['phosphorus'], zinc: ['zinc'],
  vitA: ['vitamin-a'], vitC: ['vitamin-c'], vitD: ['vitamin-d'], vitE: ['vitamin-e'], vitB1: ['vitamin-b1'], vitB2: ['vitamin-b2'], vitB3: ['vitamin-pp'],
  vitB6: ['vitamin-b6'], folate: ['vitamin-b9', 'folates'], vitB12: ['vitamin-b12'],
};
function offMicros(n: Record<string, unknown>) {
  const out: Partial<Record<Micro, number>> = {};
  for (const [key, names] of Object.entries(OFF_MICROS) as [Micro, string[]][]) {
    let grams = names.map((name) => num(n[`${name}_100g`])).find((v) => v !== null) ?? null;
    if (key === 'sodium' && grams === null) {
      const salt = num(n.salt_100g);
      grams = salt === null ? null : saltToSodium(salt);
    }
    const value = grams === null ? null : toMicro(key, grams, 'g');
    if (value !== null) out[key] = value;
  }
  return out;
}

/** `nutrition_data_per` says "100g" for drinks too, so the package size decides. */
function offBasis(p: Record<string, unknown>): Food['basis'] {
  const volume = (unit: unknown) => /^(ml|cl|dl|l)$/i.test(String(unit ?? ''));
  if (p.nutrition_data_per === '100ml') return 'ml';
  return volume(p.product_quantity_unit || p.serving_quantity_unit) ? 'ml' : 'g';
}

export function fromOff(p: Record<string, unknown>, lang: string): FoundFood | null {
  const code = String(p.code ?? '');
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const kj = num(n['energy-kj_100g']);
  const kcal = num(n['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184);
  const values = nutrition({ kcal, protein: num(n.proteins_100g), carbs: num(n.carbohydrates_100g), fat: num(n.fat_100g), fiber: num(n.fiber_100g) }, offMicros(n));
  const name = str(p[`product_name_${lang}`], 200) || str(p.product_name, 200) || str(p.product_name_en, 200) || str(p.product_name_he, 200);
  if (!values || !name || !/^\d{4,24}$/.test(code)) return null;
  // The search service returns brands as ["xx:brand-name"], the product API as "Brand, Other".
  const brands = Array.isArray(p.brands) ? String(p.brands[0] ?? '').replace(/^[a-z]{2}:/, '').replace(/-/g, ' ') : String(p.brands ?? '').split(',')[0];
  const basis = offBasis(p);
  const unit = String(p.serving_quantity_unit ?? '').toLowerCase();
  const modified = num(p.last_modified_t);
  return food({
    id: `off-${code}`, name, brand: str(brands, 120), barcode: code, ...values, basis, preparation: null,
    servings: !unit || unit === basis ? serving(p.serving_size, p.serving_quantity, basis) : [], // grams of a drink sold by volume are no millilitres
    source: 'off', sourceId: code, sourceVersion: isoDay(modified ? modified * 1000 : Date.now()),
  });
}

/** FoodData Central nutrient ids, preferred first. Vitamin D 1114 is in µg; 1110 is the same in IU and is not used. */
const FDC_MICROS: Record<Micro, number[]> = {
  sugars: [2000, 1063], satFat: [1258], transFat: [1257], cholesterol: [1253], sodium: [1093], potassium: [1092], calcium: [1087], iron: [1089],
  magnesium: [1090], phosphorus: [1091], zinc: [1095], vitA: [1106], vitC: [1162], vitD: [1114], vitE: [1109], vitB1: [1165], vitB2: [1166],
  vitB3: [1167], vitB6: [1175], folate: [1190, 1177], vitB12: [1178],
};
const FDC_UNITS: Record<string, MassUnit> = { G: 'g', MG: 'mg', UG: 'µg' };

export function fromFdc(p: Record<string, unknown>): FoundFood | null {
  const nutrients = new Map(((p.foodNutrients ?? []) as { nutrientId?: number; unitName?: string; value?: unknown }[]).map((n) => [n.nutrientId, n]));
  const get = (...ids: number[]) => ids.map((id) => num(nutrients.get(id)?.value)).find((v) => v !== null) ?? null;
  const micros: Partial<Record<Micro, number>> = {};
  for (const [key, ids] of Object.entries(FDC_MICROS) as [Micro, number[]][]) {
    const found = ids.map((id) => nutrients.get(id)).find((n) => n && num(n.value) !== null);
    const unit = FDC_UNITS[String(found?.unitName ?? '').toUpperCase()]; // any other unit, such as IU, stays unknown
    const value = found && unit ? toMicro(key, num(found.value)!, unit) : null;
    if (value !== null) micros[key] = value;
  }
  const values = nutrition({ kcal: get(1008, 2048, 2047), protein: get(1003), carbs: get(1005), fat: get(1004), fiber: get(1079) }, micros);
  const name = str(p.description, 200);
  const id = String(p.fdcId ?? '');
  if (!values || !name || !/^\d+$/.test(id)) return null;
  const isGrams = /^(g|grm)$/i.test(String(p.servingSizeUnit ?? ''));
  return food({
    id: `usda-${id}`, name, brand: str(p.brandName ?? p.brandOwner, 120), barcode: null, ...values, basis: 'g',
    preparation: /\bcooked\b/i.test(name) ? 'cooked' : /\braw\b/i.test(name) ? 'raw' : null,
    servings: isGrams ? serving(p.householdServingFullText, p.servingSize, 'g') : [], source: 'usda', sourceId: id,
    sourceVersion: str(p.publishedDate, 40) || isoDay(Date.now()),
  });
}

/* ---------------------------------------------------------------- upstream */

export async function getJson(url: string, headers: Record<string, string> = {}): Promise<Record<string, unknown> | null> {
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

export const readCache = async <T>(env: Env, key: string) => {
  const row = await env.DB.prepare('SELECT data FROM foods_cache WHERE k = ?1 AND expires_at > ?2').bind(key, Date.now()).first<{ data: string }>();
  return row ? (JSON.parse(row.data) as T) : null;
};
export const writeCache = (env: Env, key: string, value: unknown, ttl: number) =>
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
    const key = `v2|search|${lang}|${useFdc ? 'fdc' : ''}|${q}`;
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
    const key = `v2|barcode|${lang}|${code}`;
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
