import { type Entity, MealItem, type Meal, type Scan, type WithId } from '../../shared/model';
import { MealScanResult } from '../../shared/meal-scan';
import { corrections, type Draft, toMealItems } from '../../shared/food/scan';
import { api, ApiError } from './api';
import { db, get, getKv, setKv, withoutId, write } from './db';
import { getLang } from './i18n';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

/* ---------------------------------------------------------------- quality */
export interface Quality { sharpness: number; mean: number; dark: number; bright: number; issue: 'blur' | 'dark' | 'bright' | null }
/** Cut-offs for a 256 px greyscale copy. They only trigger a hint, and the photo can always be used anyway. */
const LIMIT = { sharp: 45, dark: 48, bright: 215, clipped: 0.45 };
/** Variance of the Laplacian (focus) and the share of crushed or burnt pixels (exposure). */
export function quality(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Quality {
  const g = new Float32Array(w * h); let sum = 0, dark = 0, bright = 0;
  for (let i = 0; i < g.length; i++) { const v = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!; g[i] = v; sum += v; if (v < 16) dark++; if (v > 248) bright++; }
  let s = 0, s2 = 0, n = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const l = 4 * g[i]! - g[i - 1]! - g[i + 1]! - g[i - w]! - g[i + w]!; s += l; s2 += l * l; n++; }
  const mean = sum / g.length, sharpness = n ? s2 / n - (s / n) ** 2 : 0; dark /= g.length; bright /= g.length;
  return { sharpness, mean, dark, bright, issue: mean < LIMIT.dark || dark > LIMIT.clipped * 1.4 ? 'dark' : mean > LIMIT.bright && bright > LIMIT.clipped ? 'bright' : sharpness < LIMIT.sharp ? 'blur' : null };
}

/* ------------------------------------------------------------------- jpeg */
/** Drops every metadata segment (Exif with location, XMP, IPTC, comments) and keeps only what is needed to draw the picture. */
export function stripJpeg(b: Uint8Array): Uint8Array {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error('not a jpeg'); const out: Uint8Array[] = [b.subarray(0, 2)]; let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const m = b[i + 1]!; if (m === 0xff) { i++; continue; } if (m === 0xda) break; const len = (b[i + 2]! << 8) | b[i + 3]!; if (len < 2) throw new Error('bad jpeg');
    const colour = m === 0xe2 && String.fromCharCode(...b.subarray(i + 4, i + 15)) === 'ICC_PROFILE'; if (!(m >= 0xe1 && m <= 0xef) && m !== 0xfe || colour) out.push(b.subarray(i, i + 2 + len)); i += 2 + len;
  }
  // Anything after the end of the picture (some phones append extra data there) goes too.
  let end = b.length; for (let k = b.length - 2; k >= i; k--) if (b[k] === 0xff && b[k + 1] === 0xd9) { end = k + 2; break; }
  out.push(b.subarray(i, end)); const r = new Uint8Array(out.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of out) { r.set(x, o); o += x.length; } return r;
}
export const hasMetadata = (b: Uint8Array) => { const s = new TextDecoder('latin1').decode(b); return /Exif\0\0|http:\/\/ns\.adobe\.com|Photoshop 3\.0/.test(s); };
export const toBase64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

/* ---------------------------------------------------------------- prepare */
export class ImageError extends Error { constructor(readonly code: 'unsupported' | 'too_small' | 'too_large') { super(code); } }
/** Fractions of the picture, 0..1. */
export interface Crop { x: number; y: number; w: number; h: number }
export interface Prepared { blob: Blob; width: number; height: number; quality: Quality }
/** Per photo, before base64. Enough detail for a plate, and light on a phone connection. */
export const MAX_BYTES = 400_000;

/** The platform decodes the file (HEIC works where the system supports it, such as iPhone) and applies the stored rotation. */
async function decode(file: Blob): Promise<{ src: CanvasImageSource; w: number; h: number; close: () => void }> {
  try { const b = await createImageBitmap(file, { imageOrientation: 'from-image' }); return { src: b, w: b.width, h: b.height, close: () => b.close() }; } catch { /* some systems decode HEIC only through an image element */ }
  const url = URL.createObjectURL(file); const img = new Image(); img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw new ImageError('unsupported'); }
  return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
}
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const jpeg = (c: HTMLCanvasElement, q: number) => new Promise<Uint8Array>((ok, no) => c.toBlob((b) => (b ? void b.arrayBuffer().then((a) => ok(new Uint8Array(a)), no) : no(new ImageError('unsupported'))), 'image/jpeg', q));
/** Redraws the photo on a canvas and encodes it again, so nothing but pixels is left. Labels keep more detail because small print has to stay readable. */
export async function prepare(file: Blob, o: { crop?: Crop; label?: boolean } = {}): Promise<Prepared> {
  if (file.size > 60_000_000) throw new ImageError('too_large');
  const d = await decode(file);
  try {
    const c = o.crop ?? { x: 0, y: 0, w: 1, h: 1 }; const sw = Math.round(d.w * c.w), sh = Math.round(d.h * c.h); if (Math.min(sw, sh) < 120) throw new ImageError('too_small');
    const draw = (max: number) => { const k = Math.min(1, max / Math.max(sw, sh)); const cv = canvas(Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k))); const g = cv.getContext('2d', { willReadFrequently: max <= 256 })!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.imageSmoothingQuality = 'high'; g.drawImage(d.src, d.w * c.x, d.h * c.y, sw, sh, 0, 0, cv.width, cv.height); return { cv, g }; };
    const small = draw(256); const q = quality(small.g.getImageData(0, 0, small.cv.width, small.cv.height).data, small.cv.width, small.cv.height);
    for (const [max, quality_] of o.label ? [[1600, 0.85], [1600, 0.72], [1600, 0.6], [1300, 0.6], [1000, 0.6]] as const : [[1400, 0.82], [1400, 0.7], [1100, 0.7], [900, 0.65], [700, 0.6]] as const) {
      const { cv } = draw(max); const bytes = stripJpeg(await jpeg(cv, quality_)); if (bytes.length <= MAX_BYTES) return { blob: new Blob([bytes as BlobPart], { type: 'image/jpeg' }), width: cv.width, height: cv.height, quality: q };
    }
    throw new ImageError('too_large');
  } finally { d.close(); }
}

/* ---------------------------------------------------------------- analyse */
export type ScanFailure = 'cancelled' | 'offline' | 'timeout' | 'signed_out' | 'limit' | 'slow_down' | 'budget' | 'unavailable' | 'busy' | 'refused' | 'image' | 'failed';
export class ScanError extends Error { constructor(readonly kind: ScanFailure) { super(kind); } }
/** AbortSignal.any is missing before iOS 17.4. */
const either = (...s: AbortSignal[]) => { const c = new AbortController(); for (const x of s) { if (x.aborted) c.abort(); else x.addEventListener('abort', () => c.abort(), { once: true }); } return c.signal; };
export const SCAN_TIMEOUT = 75_000;
const BY_CODE: Partial<Record<string, ScanFailure>> = { ai_scan_limit: 'limit', ai_limit: 'limit', rate_limited: 'slow_down', ai_budget: 'budget', ai_user_budget: 'budget', ai_busy: 'busy', ai_unavailable: 'unavailable', ai_timeout: 'timeout', ai_refused: 'refused', bad_image: 'image', image_location: 'image', too_large: 'image' };
/** One request, no silent retries: every retry is a tap. The body is refused here if any metadata survived. */
export async function analyse(images: Blob[], o: { hint?: string; signal: AbortSignal }): Promise<MealScanResult> {
  const bytes = await Promise.all(images.slice(0, 2).map(async (b) => new Uint8Array(await b.arrayBuffer()))); if (bytes.some(hasMetadata)) throw new ScanError('failed');
  const clock = AbortSignal.timeout(SCAN_TIMEOUT); let raw: unknown;
  try { raw = await api<unknown>('/ai/meal-scan', { signal: either(o.signal, clock), body: { images: bytes.map((b) => ({ media_type: 'image/jpeg', data: toBase64(b) })), ...(o.hint?.trim() ? { hint: o.hint.trim().slice(0, 300) } : {}), lang: getLang() } }); }
  catch (e) {
    if (o.signal.aborted) throw new ScanError('cancelled'); if (clock.aborted) throw new ScanError('timeout'); if (!(e instanceof ApiError)) throw new ScanError('failed');
throw new ScanError(e.status === 0 ? 'offline' : e.status === 401 ? 'signed_out' : BY_CODE[e.code] ?? (e.status === 429 ? 'limit' : e.status === 503 ? 'unavailable' : 'failed'));
  }
  const r = MealScanResult.safeParse(raw); if (!r.success) throw new ScanError('failed'); return r.data;
}
/** Free text for foods the on-device parser could not place. */
export async function analyseText(text: string, signal: AbortSignal): Promise<MealItem[]> { const r = await api<{ items: unknown[] }>('/ai/meal', { signal: either(signal, AbortSignal.timeout(45_000)), body: { text: text.slice(0, 1000), lang: getLang() } }); return r.items.flatMap((i) => { const p = MealItem.safeParse(i); return p.success ? [p.data] : []; }); }

/* ---------------------------------------------------------------- barcode */
let detector: Promise<{ detect: (s: ImageBitmapSource) => Promise<{ rawValue: string }[]> }> | null = null;
/** The reader and its WebAssembly file are served from this site; frames never leave the device. */
export function barcodeReader() {
  detector ??= import('barcode-detector/ponyfill').then(({ BarcodeDetector, prepareZXingModule }) => { prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => (p.endsWith('.wasm') ? wasmUrl : prefix + p) } }); return new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }); });
  detector.catch(() => { detector = null; }); return detector;
}

/* ------------------------------------------------------------------ store */
/** A photo waiting for a connection. It lives only in this browser's database: it is not synced, not exported, and deleted once processed. */
export interface PhotoDraft { id: string; at: number; date: string; slot: Meal['slot']; label: boolean; hint: string; images: Blob[] }
const DRAFTS = 'photoDrafts';
export const photoDrafts = async () => (await getKv<PhotoDraft[]>(DRAFTS)) ?? [];
export const keepPhotoDraft = (p: PhotoDraft) => db().transaction('rw', db().kv, async () => { const l = await photoDrafts(); await setKv(DRAFTS, [...l.filter((x) => x.id !== p.id), p].slice(-5)); });
export const dropPhotoDraft = (id: string) => db().transaction('rw', db().kv, async () => { await setKv(DRAFTS, (await photoDrafts()).filter((x) => x.id !== id)); });

type Slot = Meal['slot'];
export const mealIdOf = (scanId: string) => `meal-${scanId}`;
export async function storeReading(id: string, r: MealScanResult, date: string, at = Date.now()) { const data: Entity<'scan'> = { date, at, status: 'needs_review', kind: r.kind, model: r.model, reading: r, items: [], corrections: [], mealId: null }; await write([{ type: 'scan', id, data }]); }
let chain: Promise<unknown> = Promise.resolve();
/** One tap or ten: the meal id comes from the scan id and a confirmed scan is never written again. */
export function confirmItems(scan: WithId<Scan>, items: MealItem[], fixed: Scan['corrections'], slot: Slot, date: string): Promise<{ mealId: string; wrote: boolean }> {
  const run = chain.then(async () => {
    const mealId = mealIdOf(scan.id); const now = await get('scan', scan.id); if (now?.status === 'confirmed') return { mealId, wrote: false };
    if (!items.length) throw new Error('empty meal'); const data = withoutId(scan) as Scan;
    await write([{ type: 'meal', id: mealId, data: { date, at: Date.now(), slot, items, note: '', scanId: scan.id } }, { type: 'scan', id: scan.id, data: { ...data, date, status: 'confirmed', items, corrections: fixed, mealId } }]); return { mealId, wrote: true };
  });
  chain = run.catch(() => {}); return run;
}
export const confirmScan = (scan: WithId<Scan>, before: Draft, after: Draft, slot: Slot, date: string) => confirmItems(scan, toMealItems(after), corrections(before, after), slot, date);
/** Takes the meal out of the diary and puts the reading back to waiting for review. */
export async function undoScan(scanId: string) { const s = await get('scan', scanId); await write([{ type: 'meal', id: mealIdOf(scanId), data: null }, ...(s ? [{ type: 'scan' as const, id: scanId, data: { ...(withoutId(s) as Scan), status: 'needs_review' as const, mealId: null } }] : [])]); }
export async function discardScan(id: string) { const s = await get('scan', id); if (s) await write([{ type: 'scan', id, data: { ...(withoutId(s) as Scan), status: 'discarded', reading: null, items: [] } }]); }
