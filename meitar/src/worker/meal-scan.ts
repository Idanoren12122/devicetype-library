/**
 * POST /api/ai/meal-scan
 *
 * Request  { images: [{ media_type: 'image/jpeg'|'image/png'|'image/webp', data: base64 }], hint?: string ≤ 300, lang: 'he'|'en' }
 *   1–2 images, ≤ 2 000 000 base64 characters each; aim for 400 KB (long edge about 1600 px, JPEG quality about 0.75).
 *   Two images are two angles of one meal. Re-encode on the device: that applies the orientation and drops the
 *   metadata. A JPEG that still carries a location is refused.
 *   Any other field is refused, so a calorie target can never reach the model.
 * Response MealScanResult (src/shared/meal-scan.ts): a draft. Nothing is stored; the client saves it only after approval.
 *
 * Errors   400 bad_request | bad_image | image_location, 413 too_large, 422 ai_refused, 429 ai_scan_limit | rate_limited,
 *          502 ai_failed, 503 ai_unavailable | ai_busy | ai_budget, 504 ai_timeout.
 *          A failed reading does not count against the daily limit. One the user cancels does: it may have been billed.
 *
 * The images exist only in the memory of this request and in the one call to the AI provider. They are never logged.
 */
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { Hono } from 'hono';
import { z } from 'zod';
import { MealScanResult, type ScanItem, type ScanLabel, type ScanQuestion } from '../shared/meal-scan';
import { MICROS, type Micro } from '../shared/model';
import { client, common, countScan, effort, isCutOff, lastText, reserve, toApiError, type Charge } from './ai-core';
import { modelFor } from './ai-models';
import { SCAN_SYSTEM } from './coach-prompt';
import { ApiError, intVar, type AppEnv, type Env } from './env';
import { plausiblePer100, saltToSodium, toMicro, type MassUnit } from './nutrients';
import { limit } from './ratelimit';
import { fromB64, parseBody } from './util';

const MAX_IMAGE_CHARS = 2_000_000;
const MAX_TOKENS = 8000; // includes thinking
/** Two images of the largest size the model looks at (4784 tokens each) plus prompt and schema. */
export const SCAN_RESERVE_TOKENS = { input_tokens: 2 * 4784 + 4000, output_tokens: MAX_TOKENS };
export const scanModel = (env: Env) => modelFor(env, 'scan');

/* ------------------------------------------------------------------- input */

const Body = z.strictObject({
  images: z.array(z.strictObject({ media_type: z.enum(['image/jpeg', 'image/png', 'image/webp']), data: z.string().min(1) })).min(1).max(2),
  hint: z.string().trim().max(300).optional(),
  lang: z.enum(['he', 'en']),
});
type Image = z.infer<typeof Body>['images'][number];

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

function sniff(b: Uint8Array): Image['media_type'] | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (ascii(b, 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Looks for a GPS block in the metadata segments at the start of a JPEG. */
function jpegHasLocation(b: Uint8Array): boolean {
  for (let at = 2; at + 4 <= b.length && b[at] === 0xff; ) {
    const marker = b[at + 1]!;
    if (marker === 0xda || marker === 0xd9) return false; // pixels start here
    const end = at + 2 + ((b[at + 2]! << 8) | b[at + 3]!);
    if (marker === 0xe1) {
      const segment = b.subarray(at + 4, end);
      if (ascii(segment, 0, 4) === 'Exif' ? exifHasGps(segment.subarray(6)) : new TextDecoder().decode(segment).includes('GPSLatitude')) return true;
    }
    at = end;
  }
  return false;
}

function exifHasGps(tiff: Uint8Array): boolean {
  if (tiff.length < 8) return false;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = tiff[0] === 0x49;
  const directory = view.getUint32(4, little);
  if (directory + 2 > tiff.length) return false;
  const entries = view.getUint16(directory, little);
  for (let i = 0; i < entries; i++) {
    const entry = directory + 2 + i * 12;
    if (entry + 12 > tiff.length) return false;
    if (view.getUint16(entry, little) === 0x8825) return true; // GPS IFD pointer
  }
  return false;
}

function checkImage({ media_type, data }: Image) {
  if (data.length > MAX_IMAGE_CHARS) throw new ApiError(413, 'too_large', 'The photo is too large.');
  const bad = new ApiError(400, 'bad_image', 'This is not a readable JPEG, PNG or WebP photo.');
  let head: Uint8Array;
  try {
    // Metadata comes first, and one segment is at most 64 KB. CPU time is scarce, so the pixels are not decoded.
    head = fromB64(data.slice(0, 90_000));
  } catch {
    throw bad;
  }
  if (data.length % 4 !== 0 || head.length < 16 || sniff(head) !== media_type) throw bad;
  if (media_type === 'image/jpeg' && jpegHasLocation(head)) throw new ApiError(400, 'image_location', 'The photo still contains a location.');
}

/* ------------------------------------------------------------ model output */

const level = z.enum(['low', 'medium', 'high']);
const UNKNOWNS = ['added_oil', 'butter', 'sauce', 'dressing', 'tahini', 'sugar', 'fat_percentage', 'filling', 'breading', 'cooking_method', 'amount_hidden'] as const;

/** Every field is required and plain, which is what structured outputs handle best. Converted by `toResult`. */
const Reading = z.object({
  usable: z.enum(['ok', 'no_food', 'unusable']),
  reason: z.string(),
  scene: z.enum(['plate', 'packaged', 'label', 'barcode', 'mixed']),
  items: z.array(z.object({
    name_he: z.string(), name_en: z.string(), alternatives: z.array(z.string()), preparation: z.string(),
    whole_dish: z.boolean(), part_of: z.number().nullable(),
    unit: z.enum(['g', 'ml']), amount_low: z.number(), amount: z.number(), amount_high: z.number(), amount_printed: z.boolean(),
    identity: level, portion: level, unknowns: z.array(z.enum(UNKNOWNS)),
    kcal: z.number(), protein: z.number(), carbs: z.number(), fat: z.number(), fiber: z.number().nullable(),
  })),
  label: z.object({
    basis: z.enum(['g', 'ml', 'serving']), serving_size: z.number().nullable(), name: z.string(), barcode: z.string(),
    values: z.array(z.object({
      nutrient: z.enum(['energy', 'protein', 'carbs', 'fat', 'fiber', 'salt', ...MICROS]),
      amount: z.number(), unit: z.enum(['kcal', 'kj', 'g', 'mg', 'ug']),
    })),
  }).nullable(),
  questions: z.array(z.object({ he: z.string(), en: z.string(), item: z.number().nullable(), options: z.array(z.object({ he: z.string(), en: z.string() })) })),
});
type Reading = z.infer<typeof Reading>;

const cut = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max).trim();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A photo can never support a statement about allergens, so none gets through, whatever the model wrote. */
const ALLERGY = /allerg|gluten|celiac|coeliac|\b(?:nut|dairy|lactose|egg|soy)[- ]free|אלרג|גלוטן|צליאק|ללא (?:אגוז|בוטנ|חלב|לקטוז|ביצ|סויה)/i;
const neutral = (s: string) => (ALLERGY.test(s) ? '' : s);

function toItems(items: Reading['items']) {
  const ids = new Map<number, string>();
  const out: ScanItem[] = [];
  items.forEach((item, index) => {
    const parent = item.part_of === null ? undefined : items[item.part_of];
    if (parent && parent !== item && parent.whole_dish && parent.part_of === null) return; // already counted in the dish
    const name_he = cut(item.name_he, 200) || cut(item.name_en, 200);
    const name_en = cut(item.name_en, 200) || name_he;
    const preparation = cut(neutral(item.preparation), 60);
    // One entry per food is the rule, so a repeat is the second photo counted again.
    if (out.some((o) => same(o.name_en, name_en) && same(o.name_he, name_he) && same(o.preparation, preparation))) return;
    if (!name_he || !(item.amount > 0) || item.amount > 10_000 || !Number.isFinite(item.amount_low + item.amount_high) || out.length >= 30) return;
    const estimate = Math.max(1, Math.round(item.amount));
    const id = `item-${out.length + 1}`;
    ids.set(index, id);
    out.push({
      id, name_he, name_en, preparation,
      alternatives: [...new Set(item.alternatives.map((a) => cut(a, 120)))].filter((a) => a && !same(a, name_he) && !same(a, name_en)).slice(0, 5),
      portion: {
        unit: item.unit, estimate, source: item.amount_printed ? 'label' : 'visual',
        low: Math.min(estimate, Math.max(1, Math.round(item.amount_low))),
        high: Math.min(10_000, Math.max(estimate, Math.round(item.amount_high))),
      },
      identity_confidence: item.identity, portion_confidence: item.portion,
      unknowns: [...new Set(item.unknowns)].slice(0, 8), is_whole_dish: item.whole_dish,
      estimate_per100: plausiblePer100(item),
    });
  });
  return { items: out, ids };
}

/** GTIN check digit: a misread digit must not fetch somebody else's product. */
function validBarcode(code: string) {
  if (!/^(?:\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((total, d, i) => total + d * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function toLabel(label: Reading['label']): ScanLabel | null {
  if (!label) return null;
  const serving = label.serving_size !== null && label.serving_size > 0 && label.serving_size <= 10_000 ? label.serving_size : null;
  const values = label.values.filter((v) => Number.isFinite(v.amount) && v.amount >= 0);
  const energy = (unit: 'kcal' | 'kj') => values.find((v) => v.nutrient === 'energy' && v.unit === unit)?.amount;
  const [kcal, kj] = [energy('kcal'), energy('kj')];
  const mass = (nutrient: string) => {
    const v = values.find((x) => x.nutrient === nutrient && x.unit !== 'kcal' && x.unit !== 'kj');
    return v ? { amount: v.amount, unit: (v.unit === 'ug' ? 'µg' : v.unit) as MassUnit } : null;
  };
  const grams = (nutrient: string) => {
    const v = mass(nutrient);
    return v ? Math.round((v.unit === 'g' ? v.amount : v.unit === 'mg' ? v.amount / 1e3 : v.amount / 1e6) * 1000) / 1000 : null;
  };
  const per_basis: ScanLabel['per_basis'] = {
    kcal: kcal ?? (kj === undefined ? null : Math.round((kj / 4.184) * 10) / 10),
    protein: grams('protein'), carbs: grams('carbs'), fat: grams('fat'), fiber: grams('fiber'),
  };
  const heaviest = label.basis === 'serving' ? serving ?? 10_000 : 100;
  const micros: Partial<Record<Micro, number>> = {};
  const add = (key: Micro, v: { amount: number; unit: MassUnit } | null) => {
    const amount = v && toMicro(key, v.amount, v.unit, heaviest);
    if (amount !== null) micros[key] = amount;
  };
  for (const key of MICROS) add(key, mass(key));
  const salt = mass('salt');
  if (micros.sodium === undefined && salt) add('sodium', { ...salt, amount: saltToSodium(salt.amount) });
  if (Object.keys(micros).length) per_basis.micros = micros;
  // Impossible per 100: a digit or the column was misread. Better to ask for the numbers than to show wrong ones.
  if (label.basis !== 'serving' && ((per_basis.kcal ?? 0) > 905 || (per_basis.protein ?? 0) + (per_basis.carbs ?? 0) + (per_basis.fat ?? 0) > 105)) {
    Object.assign(per_basis, { kcal: null, protein: null, carbs: null, fat: null });
  }
  const digits = label.barcode.replace(/[\s-]/g, '');
  const barcode = validBarcode(digits) ? digits : null;
  if (!values.length && !barcode) return null;
  return { basis: label.basis, serving_size: serving, energy_unit: kcal === undefined && kj !== undefined ? 'kj' : 'kcal', per_basis, name: cut(label.name, 200) || null, barcode };
}

const DONT_KNOW = /לא יודע|לא ידוע|לא בטוח|not sure|don['’]?t know|unknown|unsure/i;
function toQuestions(questions: Reading['questions'], ids: Map<number, string>): ScanQuestion[] {
  const out: ScanQuestion[] = [];
  for (const q of questions) {
    const text_he = cut(neutral(q.he), 200);
    const text_en = cut(neutral(q.en), 200);
    const options = q.options.map((o) => ({ label_he: cut(o.he, 80), label_en: cut(o.en, 80) }))
      .filter((o) => o.label_he && o.label_en && !DONT_KNOW.test(`${o.label_he} ${o.label_en}`)).slice(0, 5)
      .map((o, i) => ({ id: `o${i + 1}`, ...o }));
    if (out.length === 2 || !text_he || !text_en || !options.length || (q.item !== null && !ids.has(q.item))) continue;
    out.push({
      id: `q${out.length + 1}`, text_he, text_en, item_id: q.item === null ? null : ids.get(q.item)!,
      options: [...options, { id: 'unknown', label_he: 'לא ידוע', label_en: 'Not sure' }],
    });
  }
  return out;
}

/** Turns the model's answer into the contract. The answer is untrusted; what cannot be right is dropped, not repaired. */
function toResult(reading: Reading, model: string): MealScanResult {
  const base = { kind: reading.scene, reason: cut(neutral(reading.reason), 300) || null, model: model.slice(0, 80) };
  const empty = { items: [], label: null, questions: [] };
  if (reading.usable !== 'ok') return MealScanResult.parse({ ...base, ...empty, status: reading.usable });
  const { items, ids } = toItems(reading.items);
  const label = toLabel(reading.label);
  // A package or label was seen but nothing on it could be used: that is a bad photo, not a photo without food.
  if (!items.length && !label) return MealScanResult.parse({ ...base, ...empty, status: reading.scene === 'plate' ? 'no_food' : 'unusable' });
  return MealScanResult.parse({ ...base, status: 'needs_review', items, label, questions: toQuestions(reading.questions, ids) });
}

/* ------------------------------------------------------------------- route */

export const scan = new Hono<AppEnv>().post('/', async (c) => {
  const { env } = c;
  const anthropic = client(env);
  const { images, hint, lang } = await parseBody(c, Body, 2 * MAX_IMAGE_CHARS + 4096);
  images.forEach(checkImage);
  await limit(c, ['ai_user', c.get('user').id]);

  const model = scanModel(env);
  const gone = c.req.raw.signal;
  const failed = new ApiError(502, 'ai_failed', 'The photo could not be read. Try another photo or enter the meal by hand.');
  const refund = await countScan(c);

  const read = async () => {
    let charge: Charge | undefined;
    try {
      charge = await reserve(c, model, SCAN_RESERVE_TOKENS.input_tokens, MAX_TOKENS);
      const response = await anthropic.beta.messages.create({
        ...common(model),
        max_tokens: MAX_TOKENS,
        output_config: { effort: effort(env.SCAN_EFFORT), format: betaZodOutputFormat(Reading) },
        system: SCAN_SYSTEM,
        messages: [{
          role: 'user',
          content: [
            ...images.map((image) => ({ type: 'image' as const, source: { type: 'base64' as const, ...image } })),
            {
              type: 'text' as const,
              text: `${images.length === 2 ? 'Two photos of the same meal or product, from two angles.' : 'One photo.'}\nRequested language: ${lang === 'he' ? 'Hebrew' : 'English'}${hint ? `\n<hint>${hint.replace(/</g, '‹')}</hint>` : ''}`,
            },
          ],
        }],
      }, { signal: gone, timeout: intVar(env.AI_SCAN_TIMEOUT_MS, 60_000), maxRetries: 0 });
      await charge.settle(response.usage, response.model);
      charge = undefined;
      if (response.stop_reason === 'refusal') throw new ApiError(422, 'ai_refused', 'The AI service declined to read this photo.');
      const reply = lastText(response);
      if (!reply) throw failed;
      return toResult(Reading.parse(JSON.parse(reply)), response.model);
    } catch (error) {
      await Promise.all([gone.aborted ? undefined : refund(), charge && (isCutOff(error) ? charge.assume() : charge.cancel())]);
      if (error instanceof SyntaxError || error instanceof z.ZodError) throw failed;
      const mapped = toApiError(error);
      throw mapped.code === 'ai_bad_request' ? new ApiError(400, 'bad_image', 'The photo could not be read. Try another one.') : mapped;
    }
  };
  // Lets the bookkeeping finish when the user cancels and the connection is gone.
  const result = read();
  c.executionCtx.waitUntil(result.catch(() => {}));
  return c.json(await result);
});
