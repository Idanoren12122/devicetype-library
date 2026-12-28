import { type Page, type Route } from '@playwright/test';

const DAY = 864e5; export const iso = (back = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(Date.now() - back * DAY);
export interface Seed { type: string; id: string; data: Record<string, unknown>; a?: string; b?: string }
const dated = new Set(['meal', 'water', 'diaryDay', 'supplementLog', 'scan', 'nutritionTarget']);
/** Opens the app as a guest or as a signed-in account with these records on the device. All values are made up. */
export async function seed(p: Page, o: { rows?: Seed[]; prefs?: Record<string, unknown>; signedIn?: boolean; ai?: boolean; path?: string } = {}) {
  const db = o.signedIn ? 'meitar-u1' : 'meitar-guest';
  await p.route('**/api/**', (r: Route) => { const u = new URL(r.request().url()).pathname; if (u === '/api/health') return r.fulfill({ json: { ok: true, features: { ai: o.ai ?? true, usda: false, push: false } } }); if (u === '/api/catalog') return r.fulfill({ json: { version: 0, exercises: {}, templates: [], contraindications: [], announcement: null } }); return r.fulfill({ status: o.signedIn ? 503 : 401, json: { error: { code: o.signedIn ? 'mock' : 'unauthorized', message: '' } } }); });
  if (o.signedIn) await p.addInitScript(() => localStorage.setItem('meitar.account', JSON.stringify({ id: 'u1', username: 'demo', name: 'Demo', role: 'user' })));
  await p.goto('/science'); await p.waitForFunction(async (db) => (await indexedDB.databases()).some((d) => d.name === db), db);
  const rows: Seed[] = [{ type: 'profile', id: 'profile', data: PROFILE }, { type: 'prefs', id: 'prefs', data: { ...PREFS, ...o.prefs } }, ...(o.rows ?? [])];
  await p.evaluate(([db, rows]) => new Promise<void>((ok, no) => { const q = indexedDB.open(db as string); q.onerror = () => no(q.error); q.onsuccess = () => { const x = q.result.transaction('rec', 'readwrite'); for (const r of rows as Record<string, unknown>[]) x.objectStore('rec').put(r); x.oncomplete = () => { q.result.close(); ok(); }; x.onerror = () => no(x.error); }; }),
    [db, rows.map((r) => ({ id: r.id, type: r.type, data: r.data, hlc: '1700000000000-0000-aaaaaaaa', deleted: 0, dirty: 1, a: r.a ?? (dated.has(r.type) ? String(r.data.date ?? r.data.from) : ''), b: r.b ?? '' }))] as const);
  await p.goto(o.path ?? '/nutrition');
}
const PROFILE = { name: '', birthDate: null, sex: 'unspecified', heightCm: 175, experience: 'intermediate', goals: ['hypertrophy'], muscleGoals: {}, exerciseGoals: {}, daysPerWeek: 3, sessionMinutes: 60, preferredDays: [], equipment: ['barbell', 'bodyweight'], gymId: null, priorityMuscles: [], limitations: [], favorites: [], dislikes: [], activity: 'light', bodyGoal: 'maintain', diet: [], principles: {}, onboardedAt: 1_700_000_000_000, care: [], movement: { steps: null, trainingPerWeek: null, trainingMinutes: null, otherMinutesPerWeek: null } };
const PREFS = { lang: 'he', units: 'kg', theme: 'system', restAutoStart: true, restSound: true, modules: { nutrition: true, recovery: true }, notify: { rest: true }, notifyTimes: { workout: '17:00', nutrition: '20:30', sleep: '08:30', water: ['12:00', '16:00'], weeklyDay: 6, weekly: '19:00' }, aiConsent: false, photoConsent: false, hideCalories: false, quiet: { on: true, from: '22:30', to: '07:00' }, aiShare: { nutrition: true, recovery: true, body: true, limitations: true } };
export const mealItem = (name: string, grams: number, per100: { kcal: number; protein: number; carbs: number; fat: number; fiber: number | null }, x: Record<string, unknown> = {}) => { const k = grams / 100; return { name, foodId: null, grams, macros: { kcal: per100.kcal * k, protein: per100.protein * k, carbs: per100.carbs * k, fat: per100.fat * k, fiber: per100.fiber === null ? null : per100.fiber * k }, source: 'moh', estimated: false, unit: 'g', per100, sourceId: null, sourceVersion: '2026-01-01', amountSource: 'user', range: null, fraction: 1, preparation: '', ...x }; };
export const meal = (id: string, date: string, slot: string, items: unknown[], at = Date.now()): Seed => ({ type: 'meal', id, data: { date, at, slot, items, note: '', scanId: null } });
export const target = (date: string): Seed => ({ type: 'nutritionTarget', id: 'nt', data: { from: date, macros: { kcal: 2400, protein: 150, carbs: 280, fat: 75, fiber: 32 }, waterMl: 2500, mode: 'manual', reason: { he: '', en: '' }, goal: null, range: null, method: '', inputs: {} } });

/** A plate drawn on a canvas, saved as a JPEG that also carries Exif with a GPS position. */
export async function photo(p: Page, o: { gps?: boolean; text?: string; blur?: boolean; w?: number; h?: number } = {}): Promise<Buffer> {
  const bytes = await p.evaluate(async (o) => {
    const c = document.createElement('canvas'); c.width = o.w ?? 1600; c.height = o.h ?? 1200; const g = c.getContext('2d')!; g.fillStyle = '#8a6b4f'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#eee'; g.beginPath(); g.arc(c.width / 2, c.height / 2, c.height * 0.42, 0, 7); g.fill(); for (let i = 0; i < 900; i++) { g.fillStyle = `hsl(${30 + (i % 40)} 70% ${40 + (i % 45)}%)`; g.fillRect(c.width * (0.32 + ((i * 37) % 100) / 280), c.height * (0.25 + ((i * 61) % 100) / 200), 16, 9); }
    if (o.blur) { const s = document.createElement('canvas'); s.width = 24; s.height = 18; s.getContext('2d')!.drawImage(c, 0, 0, 24, 18); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, c.width, c.height); }
    if (o.text) { g.fillStyle = '#000'; g.font = '40px sans-serif'; g.fillText(o.text, 80, 80); } const b = await new Promise<Blob>((ok) => c.toBlob((x) => ok(x!), 'image/jpeg', 0.92)); return [...new Uint8Array(await b.arrayBuffer())];
  }, o);
  const jpeg = Buffer.from(bytes); return o.gps === false ? jpeg : Buffer.concat([jpeg.subarray(0, 2), exif(), jpeg.subarray(2)]);
}
/** Minimal Exif block: camera maker, orientation 6 (rotated) and a GPS latitude/longitude. */
function exif(): Buffer {
  const maker = Buffer.from('SECRETCAM\0'); const t = Buffer.alloc(180); t.write('II', 0); t.writeUInt16LE(42, 2); t.writeUInt32LE(8, 4); const tag = (o: number, id: number, type: number, n: number, v: number) => { t.writeUInt16LE(id, o); t.writeUInt16LE(type, o + 2); t.writeUInt32LE(n, o + 4); t.writeUInt32LE(v, o + 8); };
  t.writeUInt16LE(3, 8); tag(10, 0x010f, 2, maker.length, 50); tag(22, 0x0112, 3, 1, 6); tag(34, 0x8825, 4, 1, 64); maker.copy(t, 50);
  t.writeUInt16LE(4, 64); tag(66, 1, 2, 2, 0x4e); tag(78, 2, 5, 3, 120); tag(90, 3, 2, 2, 0x45); tag(102, 4, 5, 3, 144); [32, 1, 5, 1, 0, 1, 34, 1, 46, 1, 0, 1].forEach((v, i) => t.writeUInt32LE(v, 120 + i * 4));
  const body = Buffer.concat([Buffer.from('Exif\0\0'), t]); const head = Buffer.from([0xff, 0xe1, 0, 0]); head.writeUInt16BE(body.length + 2, 2); return Buffer.concat([head, body]);
}
