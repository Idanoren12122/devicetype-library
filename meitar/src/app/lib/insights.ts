import type { LibraryExercise, Muscle, Recommendation } from '../../shared/model';
import { current, explainPlateau, fractional, isPlateau, weeklyVolume } from '../../shared/engine/analytics';
import { byReps } from '../../shared/content/flags';
import { prescribe } from '../../shared/engine/defaults';
import { calibrate } from '../../shared/engine/nutrition';
import { recentSleep } from '../../shared/engine/recovery';
import { type ExerciseHistory, gapRecommendations, judge, loadRecommendation, mint, plateauRecommendation, targetCheckRecommendation, volumeRecommendations } from '../../shared/engine/recommend';
import { learnRest, recommendRest } from '../../shared/engine/rest';
import { type SetRow, addDays, mean, stepIn, toDate } from '../../shared/engine/util';
import { loadLibrary, loadPrefs, loadProfile } from './app';
import { all, range, withoutId, write, type Write } from './db';
import { activeProgram, allExposures } from './training';

export async function histories(library: LibraryExercise[]): Promise<ExerciseHistory[]> {
  const { units } = await loadPrefs(); const lib = new Map(library.map((e) => [e.id, e])); const machines = new Map((await all('machine')).map((m) => [m.id, m]));
  return (await allExposures()).flatMap((g) => { const ex = lib.get(g.exerciseId); if (!ex || ex.pattern === 'mobility') return []; const m = g.machineId ? machines.get(g.machineId) : undefined; return [{ ex, machineId: g.machineId, machineName: m?.name ?? null, increment: stepIn(m?.increment ?? ex.increment, units), hist: g.hist }]; });
}
export async function plateauReasons(e: ExerciseHistory, library: LibraryExercise[]) {
  const profile = await loadProfile(); const today = toDate(Date.now()); const p = prescribe(profile, e.ex, e.ex.id); const program = await activeProgram(); const item = program?.days.flatMap((d) => d.items).find((i) => i.exerciseId === e.ex.id);
  const sets = (await all('set')) as SetRow[]; const sessions = await all('session'); const lib = new Map(library.map((x) => [x.id, x])); const wv = weeklyVolume(sets, sessions, (id) => lib.get(id), today, 5).slice(0, 4); const m = e.ex.primary[0]!; const active = wv.filter((x) => x.sessions);
  const sl = recentSleep(await range('sleep', addDays(today, -28), today), today, 28); const fat = (await range('recovery', addDays(today, -14), today)).map((r) => r.fatigue).filter((x): x is number => x !== null);
  return explainPlateau({ history: e.hist, repMin: item?.repMin ?? p.repMin, repMax: item?.repMax ?? p.repMax, recommendedRest: recommendRest(p, e.ex, null, learnRest(sets.filter((s) => s.exerciseId === e.ex.id)), item?.restSec ?? null), weeklySets: active.length >= 2 ? mean(active.map((x) => fractional(x.volume[m]))) : null, range: p.weekly, avgSleepMin: sl.avg, sleepN: sl.n, avgFatigue: fat.length >= 4 ? mean(fat) : null });
}

/** Runs after a workout and once a day. Adds new suggestions, never touches the program or targets. */
export async function refreshInsights(now = Date.now()) {
  const library = await loadLibrary(); const lib = new Map(library.map((e) => [e.id, e])); const look = (id: string) => lib.get(id); const [profile, prefs, program, existing, hist] = await Promise.all([loadProfile(), loadPrefs(), activeProgram(), all('recommendation'), histories(library)]);
  const today = toDate(now); const seen = new Set(existing.map((r) => r.key)); const items = program?.days.flatMap((d) => d.items) ?? []; const found = []; const out: Write[] = [];
  const trains = prefs.modules.training !== false;
  for (const h of trains ? hist.filter((x) => current(hist.filter((o) => o.ex.id === x.ex.id)) === x) : []) { // a machine that was left behind raises no alerts
    const it = items.find((i) => i.exerciseId === h.ex.id && i.machineId === h.machineId) ?? items.find((i) => i.exerciseId === h.ex.id); if (!it) continue;
    const r = loadRecommendation(h, it, today); if (r) found.push(r);
    if (isPlateau(h.hist, byReps(h.ex))) { const p = plateauRecommendation(h, await plateauReasons(h, library)); if (p) found.push(p); }
  }
  const [sets, sessions] = await Promise.all([all('set'), all('session')]); const planned = new Set<Muscle>(items.flatMap((i) => { const e = lib.get(i.exerciseId); return e && e.pattern !== 'mobility' ? e.primary.slice(0, 1) : []; }));
  if (trains) found.push(...gapRecommendations(profile, sets as SetRow[], sessions, look, planned, now), ...volumeRecommendations(profile, sets as SetRow[], sessions, look, today));
  if (prefs.modules.nutrition) { const cur = (await all('nutritionTarget')).filter((x) => x.from <= today).sort((a, b) => b.from.localeCompare(a.from))[0]; if (cur) { const from = addDays(today, -28); const c = calibrate({ profile, current: cur, body: await range('body', addDays(today, -60), today), meals: await range('meal', from, today), marks: await range('diaryDay', from, today), today }); if (c.status === 'ask') found.push(targetCheckRecommendation(c.text, today)); } }
  const dismissedPlateau = new Set(existing.filter((r) => r.kind === 'plateau' && r.status === 'open').map((r) => r.key));
  for (const r of found) {
    // A plateau may be raised again a month after the last time it was answered.
    const past = existing.filter((x) => x.key === r.key); if (r.kind === 'plateau' ? dismissedPlateau.has(r.key) || past.some((x) => now - (x.respondedAt ?? x.createdAt) < 30 * 86_400_000) : seen.has(r.key)) continue;
    // The id follows from the reason, so two devices that notice the same thing write one suggestion.
    out.push({ type: 'recommendation', id: `rec:${r.key}${r.kind === 'plateau' ? `:${today.slice(0, 7)}` : ''}`.slice(0, 200), data: mint(r, now) });
  }
  // Load suggestions are superseded by newer training; judge accepted ones.
  const liveKeys = new Set(found.map((r) => r.key));
  for (const r of existing) {
    if (r.status === 'open' && (r.kind === 'load_increase' || r.kind === 'muscle_gap') && !liveKeys.has(r.key)) out.push({ type: 'recommendation', id: r.id, data: null });
    const h = hist.find((x) => r.key.startsWith(`load:${x.ex.id}:${x.machineId ?? ''}:`) || r.key === `plateau:${x.ex.id}:${x.machineId ?? ''}`); const o = h ? judge(r, h.hist, now) : null; if (o) out.push({ type: 'recommendation', id: r.id, data: { ...(withoutId(r) as Recommendation), outcome: o } });
  }
  await write(out);
}
