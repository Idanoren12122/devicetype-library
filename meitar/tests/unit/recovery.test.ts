import { foodVsPerformance } from '../../src/shared/engine/recovery';
import { describe, expect, it } from 'vitest';
import type { Recovery, Sleep } from '../../src/shared/model';
import { mergeSleep, painSignals, performanceDays, readiness, recentSleep, sleepDays, sleepSpan, sleepVsPerformance, wallTime, weekly, zoned } from '../../src/shared/engine/recovery';
import { type Exposure, addDays } from '../../src/shared/engine/util';

const TLV = 'Asia/Jerusalem', NY = 'America/New_York';
const sl = (o: Partial<Sleep> & { date: string }): Sleep => ({ bedAt: null, wakeAt: null, minutes: 420, quality: null, asleepKnown: true, inBedMinutes: null, tz: '', ...o });
const rec = (o: Partial<Recovery>): Recovery => ({ date: '2026-12-27', fatigue: null, soreness: null, stress: null, readiness: null, motivation: null, soreMuscles: [], note: '', ...o });

describe('sleep times', () => {
  it('crosses midnight: evening belongs to the day before', () => {
    const s = sleepSpan('2026-12-27', '23:40', '07:10', TLV)!; expect(s.minutes).toBe(450); expect(s.shift).toBe(0);
    expect(wallTime(s.bedAt, TLV)).toEqual({ date: '2026-12-26', time: '23:40' }); expect(wallTime(s.wakeAt, TLV)).toEqual({ date: '2026-12-27', time: '07:10' });
  });
  it('after midnight stays on the same day', () => expect(wallTime(sleepSpan('2026-12-27', '00:30', '07:00', TLV)!.bedAt, TLV).date).toBe('2026-12-27'));
  it('daytime sleep after a night shift', () => { const s = sleepSpan('2026-12-27', '08:30', '14:15', TLV)!; expect(s.minutes).toBe(345); expect(wallTime(s.bedAt, TLV).date).toBe('2026-12-27'); });
  it('across the year end', () => expect(wallTime(sleepSpan('2027-01-01', '22:00', '06:00', TLV)!.bedAt, TLV).date).toBe('2026-12-31'));
  // Israel 2026: clocks go forward on Fri 27 March 02:00 and back on Sun 25 October 02:00.
  it('summer time starts: the night is an hour shorter', () => { const s = sleepSpan('2026-03-27', '23:00', '07:00', TLV)!; expect(s.minutes).toBe(420); expect(s.shift).toBe(60); });
  it('summer time ends: the night is an hour longer', () => { const s = sleepSpan('2026-10-25', '23:00', '07:00', TLV)!; expect(s.minutes).toBe(540); expect(s.shift).toBe(-60); });
  it('works the same in another zone (US spring change)', () => expect(sleepSpan('2026-03-08', '23:00', '07:00', NY)!.minutes).toBe(420));
  it('a clock time that was skipped moves forward, a doubled one means the first', () => {
    expect(wallTime(zoned('2026-03-27', '02:30', TLV), TLV).time).toBe('03:30');
    expect(zoned('2026-10-25', '01:30', TLV)).toBe(Date.UTC(2026, 9, 24, 22, 30));
  });
  it('slept on a flight: different zones for falling asleep and waking', () => { const s = sleepSpan('2026-07-10', '20:00', '08:00', NY, TLV)!; expect(s.minutes).toBe(300); });
  it('refuses impossible input instead of guessing', () => { expect(sleepSpan('2026-12-27', '07:00', '07:00', TLV)).toBeNull(); expect(sleepSpan('2026-12-27', '25:00', '07:00', TLV)).toBeNull(); expect(sleepSpan('2026-12-27', '', '07:00', TLV)).toBeNull(); });
  it('an unknown zone falls back to the device zone', () => expect(sleepSpan('2026-12-27', '23:00', '07:00', 'Mars/Base')!.minutes).toBe(480));
});

describe('days and averages', () => {
  it('a split sleep is one day', () => { const l = [sl({ date: '2026-12-27', minutes: 300, quality: 2 }), sl({ date: '2026-12-27', minutes: 90, quality: 5 })]; expect(sleepDays(l)).toEqual([{ date: '2026-12-27', minutes: 390, asleep: true, inBed: null, quality: 2, parts: 2 }]); expect(mergeSleep(l)!.minutes).toBe(390); });
  it('averages count days, not entries, and ignore days without a log', () => { const r = recentSleep([sl({ date: '2026-12-27', minutes: 300 }), sl({ date: '2026-12-27', minutes: 120 }), sl({ date: '2026-12-24', minutes: 480 })], '2026-12-27'); expect(r.n).toBe(2); expect(r.avg).toBe(450); });
  it('time in bed never enters the sleep average', () => { const r = recentSleep([sl({ date: '2026-12-26', minutes: 420 }), sl({ date: '2026-12-27', minutes: 540, asleepKnown: false, inBedMinutes: 540 })], '2026-12-27'); expect(r).toEqual({ n: 1, avg: 420, bedN: 1, bedAvg: 540 }); });
  it('nothing logged is null, not zero', () => { expect(recentSleep([], '2026-12-27').avg).toBeNull(); expect(mergeSleep([])).toBeNull(); });
  it('weeks without data stay as holes', () => { const w = weekly([{ date: '2026-12-01', y: 5 }, { date: '2026-12-20', y: 7 }], (r) => r.y, '2026-12-01', '2026-12-22'); expect(w.map((x) => x.y)).toEqual([5, null, null, 7]); });
});

describe('readiness', () => {
  it('one short night alone never reads as low', () => expect(readiness(sl({ date: '2026-12-27', minutes: 240 }), null).level).toBe('reduced'));
  it('feeling good outweighs a shortish night', () => expect(readiness(sl({ date: '2026-12-27', minutes: 360 }), rec({ readiness: 5 })).level).toBe('normal'));
  it('an empty check-in is not an answer', () => expect(readiness(null, rec({ note: 'x' })).level).toBe('unknown'));
  it('time in bed is worded as time in bed', () => expect(readiness(sl({ date: '2026-12-27', minutes: 240, asleepKnown: false }), null).reasons[0]!.en).toContain('in bed'));
  it('low always comes with more than one option', () => { const r = readiness(sl({ date: '2026-12-27', minutes: 240 }), rec({ readiness: 1, fatigue: 5 })); expect(r.level).toBe('low'); expect(r.options.length).toBeGreaterThan(1); });
  it('pain: only notable, recent, grouped by exercise', () => { const now = Date.UTC(2026, 11, 27); const s = (p: number | null, d: number, note = '') => ({ exerciseId: 'a', pain: p, painNote: note, at: now - d * 86_400_000 }); expect(painSignals([s(2, 1), s(6, 1, 'new'), s(5, 3, 'old'), s(9, 40), s(null, 1)], now)).toEqual([{ exerciseId: 'a', max: 6, times: 2, note: 'new' }]); });
});

describe('sleep and performance', () => {
  const ex = (i: number, w: number): Exposure => ({ sessionId: `s${i}`, date: addDays('2026-06-01', i * 3), at: zoned(addDays('2026-06-01', i * 3), '18:00', TLV), position: 0, sets: [{ weight: w, reps: 5, ids: [], technique: null, rom: null, pain: null, certainty: 'exact', restSec: null, order: 1, imbalance: null, oneSided: false, partials: 0, failure: false, rir: null }] });
  const run = (min: (i: number) => number, w: (i: number) => number, extra: Partial<Sleep> = {}) => { const h = Array.from({ length: 24 }, (_, i) => ex(i, w(i))); return sleepVsPerformance([[...h].reverse()], h.map((e, i) => sl({ date: e.date, minutes: min(i), ...extra }))); };
  const short = (i: number) => i % 3 === 0;
  it('too few workouts', () => { const h = Array.from({ length: 10 }, (_, i) => ex(i, 100)); const a = sleepVsPerformance([[...h].reverse()], h.map((e) => sl({ date: e.date }))); expect(a.status).toBe('insufficient'); expect(a.text.en).toContain('7 of 14'); });
  it('a real difference is called an association', () => { const a = run((i) => (short(i) ? 270 : 460 + (i % 4)), (i) => (short(i) ? 92 : 100 + (i % 4) * 0.1)); expect(a.status).toBe('possible'); expect(a.low!).toBeLessThan(a.high!); expect(a.text.en).toContain('association'); });
  it('nights of similar length can’t be compared', () => expect(run((i) => 420 + (i % 5), (i) => 100 + (i % 3)).text.en).toContain('similar'));
  it('time in bed is not used', () => expect(run((i) => (short(i) ? 270 : 460), () => 100, { asleepKnown: false }).n).toBe(0));
  it('a nap after the workout is not credited to it', () => expect(run(() => 60, () => 100, { wakeAt: zoned('2027-01-01', '12:00', TLV) }).n).toBe(0));
  it('machines are compared with themselves only', () => { const p = performanceDays([[4, 3, 2, 1, 0].map((i) => ex(i, 100)), [4, 3, 2, 1, 0].map((i) => ex(i, 40))]); expect(p.every((x) => x.rel === 0 && x.n === 2)).toBe(true); });
});

describe('food before a workout', () => {
  const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i * 3)).toISOString().slice(0, 10); const before = (i: number) => new Date(Date.UTC(2026, 0, i * 3)).toISOString().slice(0, 10);
  const hist = (y: (i: number) => number) => [Array.from({ length: 30 }, (_, i) => ({ sessionId: `s${i}`, date: day(i), at: Date.parse(day(i)) + 6e7, position: 0, sets: [{ weight: y(i), reps: 5, certainty: 'exact' }] })).reverse()] as never;
  it('counts only days marked as fully logged', () => { const r = foodVsPerformance(hist(() => 100), new Map([[before(5), 2500]])); expect(r).toMatchObject({ status: 'insufficient', n: 1 }); });
  it('finds a link that is there and stays silent when there is none', () => {
    const kcal = new Map(Array.from({ length: 30 }, (_, i) => [before(i), i % 2 ? 3000 : 2000])); const linked = foodVsPerformance(hist((i) => (i % 2 ? 104 : 100)), kcal); expect(linked.status).toBe('possible'); expect(linked.high!).toBeGreaterThan(linked.low!);
    expect(foodVsPerformance(hist((i) => [100, 101, 102, 100, 99, 101, 100][i % 7]!), kcal).status).toBe('none');
  });
});
