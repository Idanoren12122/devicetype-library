import type { L10n, Muscle, Recovery, Sleep } from '../model';
import { type Exposure, L, addDays, mean, median, round1, spearman } from './util';
import { best } from './analytics';

export interface Readiness { level: 'normal' | 'reduced' | 'low' | 'unknown'; reasons: L10n[]; options: L10n[] }
/** A nudge from self-report, not a score. The person's own feeling outranks sleep hours. */
export function readiness(sleep: Sleep | null, rec: Recovery | null, dayMuscles: Muscle[] = []): Readiness {
  const reasons: L10n[] = []; let pts = 0;
  if (sleep) { const h = round1(sleep.minutes / 60); if (sleep.minutes < 300) { pts += 2; reasons.push(L(`${h} שעות שינה בלילה האחרון`, `${h}h of sleep last night`)); } else if (sleep.minutes < 390) { pts += 1; reasons.push(L(`${h} שעות שינה`, `${h}h of sleep`)); } }
  if (rec) {
    if ((rec.readiness ?? 3) <= 2) { pts += 2; reasons.push(L('תחושת מוכנות נמוכה', 'Low sense of readiness')); } else if ((rec.readiness ?? 3) >= 4) pts -= 1;
    if ((rec.fatigue ?? 0) >= 4) { pts += 1; reasons.push(L('עייפות גבוהה', 'High fatigue')); }
    if ((rec.stress ?? 0) >= 5) { pts += 1; reasons.push(L('סטרס גבוה', 'High stress')); }
    if ((rec.soreness ?? 0) >= 4 && rec.soreMuscles.some((m) => dayMuscles.includes(m))) { pts += 1; reasons.push(L('כאבי שרירים באזור של האימון היום', 'Soreness in muscles trained today')); }
  }
  if (!sleep && !rec) return { level: 'unknown', reasons, options: [] };
  const level = pts >= 3 ? 'low' : pts >= 1 ? 'reduced' : 'normal';
  const options = level === 'low'
    ? [L('להתאמן כרגיל אם מרגישים טוב בחימום; אימון בודד אחרי לילה קצר לא פוגע בתהליך', 'Train as planned if the warm-up feels good; one session after a short night does no lasting harm'), L('לקצר: רק התרגילים הראשונים, סט אחד פחות בכל תרגיל', 'Shorten it: first exercises only, one set fewer each'), L('לדחות למחר. התוכנית ממשיכה מאותה נקודה', 'Move it to tomorrow. The program continues from the same point')]
    : level === 'reduced' ? [L('להתאמן כרגיל ולהחליט לפי החימום אם להוריד סט', 'Train as planned; let the warm-up decide whether to drop a set')] : [];
  return { level, reasons, options };
}

export interface Association { n: number; rho: number; status: 'insufficient' | 'none' | 'possible'; low: number | null; high: number | null; text: L10n }
/** Sleep the night before vs performance relative to that exercise's recent level. Never causal. */
export function sleepVsPerformance(byExercise: Exposure[][], sleeps: Sleep[]): Association {
  const s = new Map(sleeps.map((x) => [x.date, x.minutes])); const per = new Map<string, number[]>();
  for (const hist of byExercise) {
    const h = [...hist].reverse();
    for (let i = 3; i < h.length; i++) {
      const base = median(h.slice(Math.max(0, i - 4), i).map((e) => best(e)?.e1rm ?? NaN).filter(Number.isFinite)); const v = best(h[i]!)?.e1rm;
      if (base && v) { const d = h[i]!.date; const l = per.get(d); const x = v / base - 1; if (l) l.push(x); else per.set(d, [x]); }
    }
  }
  const pts = [...per].flatMap(([d, v]) => (s.has(d) ? [{ x: s.get(d)!, y: mean(v) }] : [])); const n = pts.length;
  const need = 14;
  if (n < need) return { n, rho: 0, status: 'insufficient', low: null, high: null, text: L(`${n} מתוך ${need} אימונים עם תיעוד שינה. מוקדם להסיק.`, `${n} of ${need} workouts with sleep data. Too early to say.`) };
  const rho = spearman(pts.map((p) => p.x), pts.map((p) => p.y));
  pts.sort((a, b) => a.x - b.x); const t = Math.floor(n / 3); const low = mean(pts.slice(0, t).map((p) => p.y)) * 100, high = mean(pts.slice(-t).map((p) => p.y)) * 100;
  const real = Math.abs(rho) >= 1.96 / Math.sqrt(n - 1); // approx. 95% threshold for Spearman
  return { n, rho, status: real ? 'possible' : 'none', low, high, text: real
    ? L(`ב-${n} אימונים, אחרי לילות קצרים הביצועים היו ${round1(low)}% מהרמה הרגילה ואחרי ארוכים ${round1(high)}%. זה קשר, לא הוכחה לסיבה.`, `Over ${n} workouts, performance was ${round1(low)}% vs your usual after short nights and ${round1(high)}% after long ones. An association, not proof of cause.`)
    : L(`ב-${n} אימונים לא נמצא קשר ברור בין שינה לביצועים.`, `Across ${n} workouts there is no clear link between sleep and performance.`) };
}

export const recentSleep = (sleeps: Sleep[], today: string, days = 7) => { const from = addDays(today, -days + 1); const s = sleeps.filter((x) => x.date >= from && x.date <= today); return { n: s.length, avg: s.length ? mean(s.map((x) => x.minutes)) : null }; };
