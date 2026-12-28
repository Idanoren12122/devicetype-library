/** Synthetic training history written straight into the guest database. Every number is made up. */
import type { Page } from '@playwright/test';
import { EXERCISES } from '../../src/shared/content/exercises';
import type { EntityType, LibraryExercise } from '../../src/shared/model';
import { addDays, toDate, weekStart } from '../../src/shared/engine/util';

export interface SeedRow { id: string; type: EntityType; data: Record<string, unknown> }
const DAY = 86_400_000; const byId = new Map(EXERCISES.map((e) => [e.id, e])); const find = (f: (e: LibraryExercise) => boolean) => EXERCISES.find(f)!;
/** The exercises the story is told with: one rising, one stuck, one falling, one counted in reps, and filler. */
export const CAST = {
  up: find((e) => e.pattern === 'incline_press' && e.load === 'total').id, stuck: find((e) => e.pattern === 'elbow_flexion' && e.load === 'total' && !e.unilateral).id, down: find((e) => e.pattern === 'horizontal_pull' && e.equipment.includes('machine') && e.load === 'total').id,
  reps: find((e) => e.load === 'bodyweight' && e.pattern === 'vertical_pull').id, legs: find((e) => e.pattern === 'squat' && e.load === 'total').id, press: find((e) => e.pattern === 'elbow_extension' && e.load === 'total').id,
};
export const nameOf = (id: string) => byId.get(id)!.name;
const item = (exerciseId: string, i: number) => ({ id: `it${i}`, exerciseId, machineId: null, sets: 2, repMin: 4, repMax: 6, rir: 1, restSec: null, warmup: null, note: '' });
export const PROFILE = { name: '', birthDate: '1995-05-05', sex: 'unspecified', heightCm: 175, experience: 'intermediate', goals: ['hypertrophy'], muscleGoals: {}, exerciseGoals: {}, daysPerWeek: 3, sessionMinutes: 60, preferredDays: [], equipment: ['machine', 'cable', 'barbell', 'dumbbell'], gymId: null, priorityMuscles: ['calves'], limitations: [], favorites: [], dislikes: [], activity: 'light', bodyGoal: 'maintain', movement: { steps: null, trainingPerWeek: null, trainingMinutes: null, otherMinutesPerWeek: null }, care: [], diet: [], principles: {}, onboardedAt: 1 };
export const prefs = (o: object = {}) => ({ lang: 'he', units: 'kg', theme: 'system', restAutoStart: true, restSound: true, modules: { nutrition: true, recovery: true }, notify: {}, notifyTimes: { workout: '17:00', nutrition: '20:30', sleep: '08:30', water: [], weeklyDay: 6, weekly: '19:00' }, aiConsent: false, photoConsent: false, hideCalories: false, quiet: { on: true, from: '22:30', to: '07:00' }, aiShare: { nutrition: true, recovery: true, body: true, limitations: true }, ...o });
export const setOf = (o: object) => ({ machineId: null, kind: 'work', order: 1, weight: 100, load: 'total', reps: 5, repsMax: null, partials: 0, side: 'both', rir: null, failure: false, technique: null, rom: null, pain: null, painNote: '', restTargetSec: null, restSec: null, restMeasured: false, certainty: 'exact', note: '', at: 1, ...o });

export function story({ weeks = 26, prefsOver = {}, extraPerSession = 0 }: { weeks?: number; prefsOver?: object; extraPerSession?: number } = {}): SeedRow[] {
  let r = 7; const rnd = () => ((r = (r * 16807) % 2147483647) - 1) / 2147483646; const now = new Date(); now.setHours(18, 0, 0, 0); const today = toDate(now.getTime()); const out: SeedRow[] = []; const put = (type: EntityType, id: string, data: Record<string, unknown>) => out.push({ type, id, data });
  put('profile', 'profile', PROFILE); put('prefs', 'prefs', prefs(prefsOver)); put('machine', 'm-new', { exerciseId: CAST.up, gymId: null, name: 'Row 2', increment: 2.5, load: null, note: '' });
  const A = [CAST.up, CAST.stuck, CAST.legs, CAST.reps], B = [CAST.down, CAST.press, CAST.legs, CAST.up]; put('program', 'p1', { name: 'A/B', kind: 'custom', active: true, days: [{ id: 'dA', name: 'אימון א|Workout A', items: A.map(item) }, { id: 'dB', name: 'אימון ב|Workout B', items: B.map(item) }], revision: 1, origin: 'manual', rationale: [], createdAt: 1, source: null });
  const start = addDays(weekStart(today), -7 * (weeks - 1)); let n = 0; const filler = EXERCISES.filter((e) => e.pattern !== 'mobility' && e.load === 'total').slice(0, 24).map((e) => e.id);
  for (let w = 0; w < weeks; w++) for (const dow of w % 6 === 5 ? [0, 3] : [0, 2, 4]) {
    const date = addDays(start, w * 7 + dow); if (date >= today) continue; const id = `s${String(n).padStart(4, '0')}`; const at = new Date(`${date}T18:00:00`).getTime(); const list = n % 2 ? B : A; const p = w / weeks; let order = 0;
    put('session', id, { name: n % 2 ? 'אימון ב|Workout B' : 'אימון א|Workout A', date, startedAt: at, endedAt: at + (52 + Math.round(rnd() * 16)) * 60_000, status: 'done', programId: 'p1', programRevision: 1, dayId: n % 2 ? 'dB' : 'dA', gymId: null, items: list.map((e, i) => ({ ...item(e, i), skipped: false, replacedFrom: null })), readiness: null, note: '' });
    list.forEach((e, i) => { const kg = e === CAST.up ? 60 + Math.floor(p * 8) * 2.5 : e === CAST.stuck ? 35 : e === CAST.down ? 70 - Math.floor(p * 5) * 2.5 : e === CAST.legs ? 100 + Math.floor(p * 6) * 5 : e === CAST.reps ? 0 : 30 + Math.floor(p * 4) * 2.5; const load = byId.get(e)!.load; const base = e === CAST.reps ? 6 + Math.round(p * 5) : e === CAST.stuck ? 6 : 5;
      for (let k = 0; k < 2; k++) put('set', `${id}-${i}-${k}`, setOf({ sessionId: id, itemId: `it${i}`, exerciseId: e, machineId: e === CAST.up && date >= addDays(today, -14) ? /* two or three sessions, whatever the weekday */ 'm-new' : null, order: ++order, weight: kg, load, reps: base + (rnd() > 0.55 ? 1 : 0) - (k && rnd() > 0.5 ? 1 : 0), restSec: k ? 95 + Math.round(rnd() * 100) : null, restMeasured: rnd() > 0.4, certainty: e === CAST.legs && n % 17 === 3 ? 'estimated' : 'exact', at: at + order * 180_000 })); });
    for (let x = 0; x < extraPerSession; x++) put('set', `${id}-x${x}`, setOf({ sessionId: id, itemId: `x${x >> 1}`, exerciseId: filler[(n + (x >> 1)) % 24], order: ++order, weight: 40 + Math.floor(p * 20), reps: 6 + (x % 3), restSec: x % 2 ? 120 : null, at: at + order * 120_000 })); n++;
  }
  const days = Math.min(weeks * 7, 400);
  for (let d = days; d >= 1; d--) {
    const date = addDays(today, -d); const wake = new Date(`${date}T07:00:00`).getTime(); const p = 1 - d / days;
    if (d % 9 !== 4 && !(d > 40 && d < 52)) { const m = 330 + Math.round(rnd() * 150); const bedOnly = d % 23 === 6; put('sleep', `sl${d}`, { date, bedAt: wake - m * 60_000, wakeAt: wake, minutes: m, quality: 2 + Math.floor(rnd() * 4), asleepKnown: !bedOnly, inBedMinutes: bedOnly ? m : null, tz: 'Asia/Jerusalem' }); }
    if (d % 4 === 1) put('recovery', `rc${d}`, { date, fatigue: 1 + Math.floor(rnd() * 4), soreness: 2, stress: 1 + Math.floor(rnd() * 4), readiness: 2 + Math.floor(rnd() * 4), motivation: null, soreMuscles: ['quads'], note: '' });
    if (d % 7 < 5 && !(d > 60 && d < 95)) put('meal', `ml${d}`, { date, at: wake + 6 * 3_600_000, slot: 'lunch', note: '', scanId: null, items: [{ name: 'Test meal', foodId: null, grams: 500, macros: { kcal: 2050 + Math.round(rnd() * 700), protein: 105 + Math.round(rnd() * 50), carbs: 200, fat: 70, fiber: null }, source: 'user', estimated: false, unit: 'g', per100: null, sourceId: null, sourceVersion: null, amountSource: 'user', range: null, fraction: 1, preparation: '' }] });
    if (d % 7 === 3) put('diaryDay', `dd${d}`, { date, complete: d % 2 === 0, at: wake });
    if (d % 3 === 0 && !(d > 70 && d < 100)) put('body', `bd${d}`, { date, weightKg: Math.round((76 + p * 2.4 + rnd() * 1.2) * 10) / 10, fatPct: d % 45 === 0 ? 19 - p : null, fatMethod: d % 45 === 0 ? (d % 90 === 0 ? 'dexa' : 'bia') : null, girths: d % 30 === 0 ? { waist: 84 - Math.round(p * 20) / 10, arm: 35 + Math.round(p * 15) / 10 } : {} });
  }
  put('nutritionTarget', 't1', { from: addDays(today, -300), macros: { kcal: 2200, protein: 120, carbs: 250, fat: 70, fiber: 30 }, waterMl: 2000, mode: 'manual', reason: { he: '', en: '' }, goal: 'maintain', range: null, method: '', inputs: {}, reviewOn: null }); put('nutritionTarget', 't2', { from: addDays(today, -45), macros: { kcal: 2450, protein: 135, carbs: 280, fat: 75, fiber: 32 }, waterMl: 2000, mode: 'manual', reason: { he: '', en: '' }, goal: 'gain', range: null, method: '', inputs: {}, reviewOn: null });
  put('goalLog', 'g1', { date: addDays(today, -300), at: now.getTime() - 300 * DAY, goals: ['strength'], bodyGoal: 'maintain', note: '' }); put('goalLog', 'g2', { date: addDays(today, -45), at: now.getTime() - 45 * DAY, goals: ['hypertrophy'], bodyGoal: 'gain', note: '' }); return out;
}

/** Opens the app once so that it creates the database, then fills it and reloads. */
export async function seed(page: Page, rows: SeedRow[], path = '/progress') {
  await page.goto('/settings/data'); await page.waitForFunction(async () => (await indexedDB.databases()).some((d) => d.name === 'meitar-guest'));
  await page.evaluate((rows) => new Promise<void>((ok, no) => {
    const s = (v: unknown) => (typeof v === 'string' ? v : ''); const K: Record<string, [string, string]> = { set: ['exerciseId', 'sessionId'], session: ['date', 'status'], machine: ['exerciseId', ''], exerciseNote: ['exerciseId', ''], nutritionTarget: ['from', ''], recommendation: ['key', 'status'], food: ['barcode', ''], message: ['conversationId', ''] };
    const q = indexedDB.open('meitar-guest'); q.onerror = () => no(q.error); q.onsuccess = () => { const tx = q.result.transaction('rec', 'readwrite'); const st = tx.objectStore('rec'); for (const r of rows) { const [a, b] = K[r.type] ?? ['date', '']; st.put({ ...r, hlc: '1700000000000-0000-aaaaaaaa', deleted: 0, dirty: 1, a: s(r.data[a]), b: b ? s(r.data[b]) : '' }); } tx.oncomplete = () => { q.result.close(); ok(); }; tx.onerror = () => no(tx.error); };
  }), rows); await page.goto(path);
}
