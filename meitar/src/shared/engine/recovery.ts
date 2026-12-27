import type { L10n, Muscle, Recovery, Sleep } from '../model';
import { type Exposure, L, addDays, mean, median, round1, spearman, weekStart } from './util';
import { best } from './analytics';

/* ----------------------------------------------------------------- clocks */
const fmts = new Map<string, Intl.DateTimeFormat>();
/** The device's zone when `tz` is empty or unknown to this browser. */
export const validTz = (tz: string): string => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined }); return tz || Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return Intl.DateTimeFormat().resolvedOptions().timeZone; } };
function wall(ms: number, tz: string) {
  let f = fmts.get(tz); if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: validTz(tz), hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); fmts.set(tz, f); }
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value])) as Record<string, string>;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, utc: Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!) };
}
export const wallTime = (ms: number, tz: string) => { const { date, time } = wall(ms, tz); return { date, time }; };
const offset = (ms: number, tz: string) => wall(ms, tz).utc - Math.floor(ms / 1000) * 1000;
/** Clock time in a zone → instant. A time skipped by summer time moves forward; one that happens twice means the first. */
export function zoned(date: string, time: string, tz: string): number {
  const [y, m, d] = date.split('-').map(Number), [h, min] = time.split(':').map(Number); const guess = Date.UTC(y!, m! - 1, d!, h!, min!);
  const cands = [...new Set([offset(guess - 86_400_000, tz), offset(guess + 86_400_000, tz)])].map((o) => guess - o);
  const exact = cands.filter((c) => wall(c, tz).utc === guess); return exact.length ? Math.min(...exact) : Math.max(...cands);
}

export interface SleepSpan { bedAt: number; wakeAt: number; minutes: number; /** Clock change during the sleep, in minutes. +60 = the night was an hour shorter than the clock suggests. */ shift: number }
/**
 * `date` is the day of waking up. An evening time belongs to the day before, a daytime sleep to the same day.
 * Minutes are real elapsed time, so a night with a clock change is an hour shorter or longer than it looks.
 */
export function sleepSpan(date: string, asleep: string, wake: string, tz: string, wakeTz = tz): SleepSpan | null {
  const re = /^([01]\d|2[0-3]):[0-5]\d$/; if (!re.test(asleep) || !re.test(wake) || (asleep === wake && tz === wakeTz)) return null;
  const wakeAt = zoned(date, wake, wakeTz); let bedAt = zoned(date, asleep, tz); if (bedAt >= wakeAt) bedAt = zoned(addDays(date, -1), asleep, tz);
  const minutes = Math.round((wakeAt - bedAt) / 60_000); if (minutes <= 0 || minutes > 1440) return null;
  return { bedAt, wakeAt, minutes, shift: tz === wakeTz ? Math.round((offset(wakeAt, tz) - offset(bedAt, tz)) / 60_000) : 0 };
}

/* ------------------------------------------------------------------- days */
const known = (s: Sleep) => s.asleepKnown !== false;
export interface SleepDay { date: string; /** Time asleep, or time in bed when that is all we know. */ minutes: number; asleep: boolean; inBed: number | null; quality: number | null; parts: number }
/** A night and a nap, or a split sleep after a shift, are one day. A day holding any unknown part is not "time asleep". */
export function sleepDays(sleeps: Sleep[]): SleepDay[] {
  const by = new Map<string, Sleep[]>(); for (const s of sleeps) { const l = by.get(s.date); if (l) l.push(s); else by.set(s.date, [s]); }
  return [...by].map(([date, l]) => {
    const longest = [...l].sort((a, b) => b.minutes - a.minutes).find((s) => s.quality !== null); const bed = l.map((s) => s.inBedMinutes ?? (known(s) ? null : s.minutes));
    return { date, minutes: Math.min(1440, l.reduce((a, s) => a + s.minutes, 0)), asleep: l.every(known), inBed: bed.every((b) => b !== null && b !== undefined) ? bed.reduce<number>((a, b) => a + b!, 0) : null, quality: longest?.quality ?? null, parts: l.length };
  }).sort((a, b) => a.date.localeCompare(b.date));
}
/** All sleep of one day as a single record, for the rules below. */
export function mergeSleep(list: Sleep[]): Sleep | null {
  const d = sleepDays(list)[0]; if (!d) return null; if (list.length === 1) return list[0]!;
  return { date: d.date, bedAt: null, wakeAt: null, minutes: d.minutes, quality: d.quality, asleepKnown: d.asleep, inBedMinutes: d.inBed, tz: list[0]!.tz };
}
/** Averages use logged days only. Time in bed is averaged apart and never mixed into time asleep. */
export function recentSleep(sleeps: Sleep[], today: string, days = 7): { n: number; avg: number | null; bedN: number; bedAvg: number | null } {
  const from = addDays(today, -days + 1); const d = sleepDays(sleeps.filter((x) => x.date >= from && x.date <= today)); const a = d.filter((x) => x.asleep), b = d.filter((x) => !x.asleep);
  return { n: a.length, avg: a.length ? mean(a.map((x) => x.minutes)) : null, bedN: b.length, bedAvg: b.length ? mean(b.map((x) => x.minutes)) : null };
}
/** One row per calendar week, missing weeks included as null, so a chart can show the hole. */
export function weekly<T extends { date: string }>(rows: T[], value: (r: T) => number | null, from: string, to: string): { date: string; y: number | null; n: number }[] {
  const by = new Map<string, number[]>(); for (const r of rows) { const v = value(r); if (v === null || r.date < from || r.date > to) continue; const w = weekStart(r.date); const l = by.get(w); if (l) l.push(v); else by.set(w, [v]); }
  const out = []; for (let w = weekStart(from); w <= to; w = addDays(w, 7)) { const l = by.get(w); out.push({ date: w, y: l ? mean(l) : null, n: l?.length ?? 0 }); } return out;
}

/* -------------------------------------------------------------- readiness */
export interface Readiness { level: 'normal' | 'reduced' | 'low' | 'unknown'; reasons: L10n[]; options: L10n[] }
/** A nudge from self-report, not a score. The person's own feeling outranks sleep hours. */
export function readiness(sleep: Sleep | null, rec: Recovery | null, dayMuscles: Muscle[] = []): Readiness {
  const reasons: L10n[] = []; let pts = 0;
  if (sleep) {
    // Time in bed is an upper limit on sleep, so a short one still counts and a long one proves nothing.
    const h = round1(sleep.minutes / 60); const [he, en] = known(sleep) ? ['שעות שינה', 'of sleep'] : ['שעות במיטה', 'in bed'];
    if (sleep.minutes < 300) { pts += 2; reasons.push(L(`${h} ${he} בלילה האחרון`, `${h}h ${en} last night`)); } else if (sleep.minutes < 390) { pts += 1; reasons.push(L(`${h} ${he}`, `${h}h ${en}`)); }
  }
  if (rec) {
    if ((rec.readiness ?? 3) <= 2) { pts += 2; reasons.push(L('תחושת מוכנות נמוכה', 'Low sense of readiness')); } else if ((rec.readiness ?? 3) >= 4) pts -= 1;
    if ((rec.fatigue ?? 0) >= 4) { pts += 1; reasons.push(L('עייפות גבוהה', 'High fatigue')); }
    if ((rec.stress ?? 0) >= 5) { pts += 1; reasons.push(L('סטרס גבוה', 'High stress')); }
    if ((rec.soreness ?? 0) >= 4 && rec.soreMuscles.some((m) => dayMuscles.includes(m))) { pts += 1; reasons.push(L('כאבי שרירים באזור של האימון היום', 'Soreness in muscles trained today')); }
  }
  const answered = !!rec && [rec.fatigue, rec.soreness, rec.stress, rec.readiness, rec.motivation].some((x) => x !== null);
  if (!sleep && !answered) return { level: 'unknown', reasons, options: [] };
  const level = pts >= 3 ? 'low' : pts >= 1 ? 'reduced' : 'normal';
  const options = level === 'low'
    ? [L('להתאמן כרגיל אם מרגישים טוב בחימום; אימון בודד אחרי לילה קצר לא פוגע בתהליך', 'Train as planned if the warm-up feels good; one session after a short night does no lasting harm'), L('לקצר: רק התרגילים הראשונים, סט אחד פחות בכל תרגיל', 'Shorten it: first exercises only, one set fewer each'), L('לדחות למחר. התוכנית ממשיכה מאותה נקודה', 'Move it to tomorrow. The program continues from the same point')]
    : level === 'reduced' ? [L('להתאמן כרגיל ולהחליט לפי החימום אם להוריד סט', 'Train as planned; let the warm-up decide whether to drop a set')] : [];
  return { level, reasons, options };
}

/** Sets logged with notable pain lately. Used to say "stop and get it checked", never to name a cause. */
export function painSignals(sets: { exerciseId: string; pain: number | null; painNote: string; at: number }[], now: number, days = 14): { exerciseId: string; max: number; times: number; note: string }[] {
  const by = new Map<string, { exerciseId: string; max: number; days: Set<number>; note: string; at: number }>();
  for (const s of sets) {
    if ((s.pain ?? 0) < 4 || s.at < now - days * 86_400_000 || s.at > now) continue; const day = Math.floor(s.at / 86_400_000);
    const o = by.get(s.exerciseId) ?? { exerciseId: s.exerciseId, max: 0, days: new Set<number>(), note: '', at: 0 }; o.max = Math.max(o.max, s.pain!); o.days.add(day); if (s.painNote && s.at >= o.at) { o.note = s.painNote; o.at = s.at; } by.set(s.exerciseId, o);
  }
  return [...by.values()].map((o) => ({ exerciseId: o.exerciseId, max: o.max, times: o.days.size, note: o.note })).sort((a, b) => b.max - a.max || b.times - a.times);
}

/* ------------------------------------------------------------ association */
export interface PerfDay { date: string; at: number; /** Relative to that exercise's own recent level, 0 = as usual. */ rel: number; n: number }
/** Comparable performance per training day: each exercise on each machine against its own last four sessions. */
export function performanceDays(byExercise: Exposure[][]): PerfDay[] {
  const per = new Map<string, { at: number; v: number[] }>();
  for (const hist of byExercise) {
    const h = [...hist].reverse().map((e) => ({ e, v: best(e)?.e1rm ?? null }));
    for (let i = 3; i < h.length; i++) {
      const v = h[i]!.v; if (!v) continue; const base = median(h.slice(Math.max(0, i - 4), i).map((x) => x.v).filter((x): x is number => x !== null)); if (!base) continue;
      const { date, at } = h[i]!.e; const l = per.get(date); if (l) { l.v.push(v / base - 1); l.at = Math.min(l.at, at); } else per.set(date, { at, v: [v / base - 1] });
    }
  }
  return [...per].map(([date, x]) => ({ date, at: x.at, rel: mean(x.v), n: x.v.length })).sort((a, b) => a.date.localeCompare(b.date));
}

export const NEED = 14;
export interface Association { n: number; rho: number; status: 'insufficient' | 'none' | 'possible'; low: number | null; high: number | null; text: L10n }
interface Words { need: (n: number) => L10n; same: (n: number) => L10n; link: (n: number, low: string, high: string) => L10n; no: (n: number) => L10n }
/** Lowest third against highest third, called a link only past the ~95% threshold. Never causal. */
function associate(pts: { x: number; y: number }[], spread: number, w: Words): Association {
  const n = pts.length; const none = { n, rho: 0, status: 'insufficient' as const, low: null, high: null }; if (n < NEED) return { ...none, text: w.need(n) };
  pts.sort((a, b) => a.x - b.x); const third = Math.floor(n / 3); const lo = pts.slice(0, third), hi = pts.slice(-third);
  if (mean(hi.map((p) => p.x)) - mean(lo.map((p) => p.x)) < spread) return { ...none, text: w.same(n) };
  const rho = spearman(pts.map((p) => p.x), pts.map((p) => p.y)); const low = mean(lo.map((p) => p.y)) * 100, high = mean(hi.map((p) => p.y)) * 100;
  const real = Math.abs(rho) >= 1.96 / Math.sqrt(n - 1); // approx. 95% threshold for Spearman
  const f = (x: number) => `\u2066${x > 0 ? '+' : ''}${round1(x)}%\u2069`; // isolated, so the sign stays put in Hebrew
  return { n, rho, status: real ? 'possible' : 'none', low, high, text: real ? w.link(n, f(low), f(high)) : w.no(n) };
}
/** Sleep before a workout vs performance relative to that exercise's recent level. */
export function sleepVsPerformance(byExercise: Exposure[][], sleeps: Sleep[]): Association {
  const by = new Map<string, Sleep[]>(); for (const s of sleeps) if (known(s)) { const l = by.get(s.date); if (l) l.push(s); else by.set(s.date, [s]); }
  const pts = performanceDays(byExercise).flatMap((p) => {
    // A nap after the workout can't have affected it.
    const l = (by.get(p.date) ?? []).filter((s) => s.wakeAt === null || s.wakeAt <= p.at); return l.length ? [{ x: l.reduce((a, s) => a + s.minutes, 0), y: p.rel }] : [];
  });
  return associate(pts, 60, {
    need: (n) => L(`${n} מתוך ${NEED} אימונים עם תיעוד שינה. מוקדם להסיק.`, `${n} of ${NEED} workouts with sleep data. Too early to say.`),
    same: (n) => L(`ב-${n} אימונים הלילות היו דומים באורכם, ולכן אין מה להשוות.`, `Over ${n} workouts your nights were similar in length, so there is nothing to compare.`),
    link: (n, low, high) => L(`ב-${n} אימונים, אחרי הלילות הקצרים הביצועים היו ${low} מהרמה הרגילה ואחרי הארוכים ${high}. זה קשר, לא הוכחה לסיבה.`, `Over ${n} workouts, performance was ${low} vs your usual after the shorter nights and ${high} after the longer ones. An association, not proof of cause.`),
    no: (n) => L(`ב-${n} אימונים לא נמצא קשר ברור בין שינה לביצועים.`, `Across ${n} workouts there is no clear link between sleep and performance.`),
  });
}
/** Food of the day before a workout, only from days the person marked as fully logged: a gap in the diary is not a small meal. */
export function foodVsPerformance(byExercise: Exposure[][], full: Map<string, number>): Association {
  const pts = performanceDays(byExercise).flatMap((p) => { const x = full.get(addDays(p.date, -1)); return x ? [{ x, y: p.rel }] : []; });
  return associate(pts, 300, {
    need: (n) => L(`${n} מתוך ${NEED} אימונים שביום שלפניהם היומן סומן כמלא. מוקדם להסיק.`, `${n} of ${NEED} workouts with a diary marked complete the day before. Too early to say.`),
    same: (n) => L(`לפני ${n} אימונים האכילה הייתה דומה, ולכן אין מה להשוות.`, `Before ${n} workouts you ate about the same, so there is nothing to compare.`),
    link: (n, low, high) => L(`ב-${n} אימונים, אחרי ימים של אכילה מועטה יותר הביצועים היו ${low} מהרמה הרגילה ואחרי ימים של אכילה מרובה יותר ${high}. זה קשר, לא הוכחה לסיבה.`, `Over ${n} workouts, performance was ${low} vs your usual after days of eating less and ${high} after days of eating more. An association, not proof of cause.`),
    no: (n) => L(`ב-${n} אימונים לא נמצא קשר ברור בין האכילה ביום הקודם לביצועים.`, `Across ${n} workouts there is no clear link between the previous day’s food and performance.`),
  });
}
