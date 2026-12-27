import type { ChatMessage, WithId } from '../../shared/model';
import { activeTarget, mealTotal, sum } from '../../shared/engine/nutrition';
import { localName } from '../../shared/engine/planner';
import { sleepDays } from '../../shared/engine/recovery';
import { addDays, round1, toDate } from '../../shared/engine/util';
import { all, byA, range } from '../lib/db';
import { activeProgram, brief } from '../lib/training';
import { openDraft, draftItems } from './food';
import { type Env, currentItem, exName, live, machineName, planned } from './state';

export const DETAILS = '\n\n---\n\n';
export const split = (text: string): [string, string | null] => { const i = text.indexOf(DETAILS); return i < 0 ? [text, null] : [text.slice(0, i), text.slice(i + DETAILS.length)]; };
export const setView = (s: { weight: number | null; reps: number; partials: number; certainty: string; side?: string; kind?: string }) => ({ kg: s.weight, reps: s.reps, ...(s.partials ? { partials: s.partials } : {}), ...(s.side && s.side !== 'both' ? { side: s.side } : {}), ...(s.kind === 'warmup' ? { warmup: true } : {}), ...(s.certainty !== 'exact' ? { certainty: s.certainty } : {}) });

/** The state of today, shared with the model only as far as the privacy settings allow. */
export async function todayView(env: Env) {
  const d = toDate(Date.now()); const share = env.prefs.aiShare; const l = await live(); const next = l ? null : await planned(); const cur = l ? currentItem(l) : null; const e = cur ? env.ex(cur.exerciseId) : undefined; const b = l && cur && e ? await brief(l.session, cur, e, env.profile, env.ex) : null;
  const meals = share.nutrition && env.prefs.modules.nutrition ? await byA('meal', d) : null; const target = meals ? activeTarget(await all('nutritionTarget'), env.profile, d) : null; const draft = share.nutrition ? await openDraft() : null;
  const sleep = share.recovery ? sleepDays(await byA('sleep', d))[0] : undefined, check = share.recovery ? (await byA('recovery', d))[0] : undefined;
  return {
    date: d,
    active_workout: l && { name: localName(l.session.name, env.prefs.lang), minutes_so_far: Math.round((Date.now() - l.session.startedAt) / 60_000), current_exercise_id: cur?.exerciseId ?? null,
      load_advice: b && { kg: b.advice.weight, estimated: b.advice.estimated, why: b.advice.reason.en, rest_sec: b.rest }, exercises: await Promise.all(l.session.items.map(async (i) => ({ exercise_id: i.exerciseId, name: exName(env.ex(i.exerciseId)), machine: await machineName(i.machineId), planned: `${i.sets}x${i.repMin}-${i.repMax}`, ...(i.skipped ? { skipped: true } : {}), logged: l.sets.filter((s) => s.itemId === i.id).map(setView) }))) },
    next_workout: next && { day_id: next.day.id, name: localName(next.day.name, env.prefs.lang), exercises: next.day.items.map((i) => ({ exercise_id: i.exerciseId, name: exName(env.ex(i.exerciseId)), planned: `${i.sets}x${i.repMin}-${i.repMax}` })) },
    ...(meals ? { nutrition: { logged_meals: meals.length, eaten: total(meals.map(mealTotal)), target: target && { kcal: target.macros.kcal, protein: target.macros.protein, carbs: target.macros.carbs, fat: target.macros.fat, set_by: target.mode } } } : {}),
    ...(draft ? { open_meal_draft: (await draftItems(draft)).map((i) => ({ name: i.name, grams: i.grams, fraction_eaten: i.fraction })) } : {}),
    ...(share.recovery ? { sleep_hours: sleep ? round1(sleep.minutes / 60) : null, check_in: check ? { fatigue: check.fatigue, soreness: check.soreness, stress: check.stress, readiness: check.readiness } : null } : {}),
  };
}
export const total = (l: Parameters<typeof sum>[0]) => { const m = sum(l); return { kcal: Math.round(m.kcal), protein: Math.round(m.protein), carbs: Math.round(m.carbs), fat: Math.round(m.fat) }; };

export async function buildContext(env: Env, messages: WithId<ChatMessage>[]): Promise<string> {
  const p = env.profile, share = env.prefs.aiShare; const now = new Date(); const program = await activeProgram(); const d = toDate(now.getTime());
  // These sentences can be about anything, so they are left out as soon as one topic is not shared.
  const device = !Object.values(share).every(Boolean) ? [] : messages.filter((m) => m.via === 'device' && m.raw === null).slice(-8).map((m) => ({ from: m.role === 'user' ? 'user' : 'app', text: split(m.text)[0].slice(0, 300) }));
  const base = {
    now: { date: d, weekday: now.toLocaleDateString('en-US', { weekday: 'long' }), time: now.toTimeString().slice(0, 5) }, units: env.prefs.units,
    profile: { experience: p.experience, goals: p.goals, days_per_week: p.daysPerWeek, session_minutes: p.sessionMinutes, priority_muscles: p.priorityMuscles, preferences: p.principles, avoids: p.dislikes, favourites: p.favorites, exercise_goals: p.exerciseGoals, minor: p.birthDate ? d < addDays(p.birthDate, Math.ceil(365.25 * 18)) : null, ...(share.nutrition ? { body_goal: p.bodyGoal, diet: p.diet } : {}), ...(share.limitations ? { limitations: p.limitations, needs_professional_for_nutrition: p.care.length > 0 } : {}) },
    program: program && { name: localName(program.name, env.prefs.lang), days: program.days.map((x) => ({ day_id: x.id, name: localName(x.name, env.prefs.lang) })) }, workouts_last_14_days: (await range('session', addDays(d, -13), d)).filter((s) => s.status === 'done').length,
    not_shared_by_user: Object.entries(share).filter(([, on]) => !on).map(([k]) => k), today: await todayView(env),
  };
  const size = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length; let recent = device; while (recent.length && size({ ...base, recent_on_device_messages: recent }) > 11_500) recent = recent.slice(1);
  const full = { ...base, recent_on_device_messages: recent }; if (size(full) <= 11_500) return JSON.stringify(full);
  const { today, ...rest } = base; return JSON.stringify({ ...rest, profile: { ...rest.profile, limitations: undefined, avoids: undefined, favourites: undefined, exercise_goals: undefined }, today: { date: today.date, active_workout: today.active_workout && { current_exercise_id: today.active_workout.current_exercise_id }, note: 'shortened, use get_today' } });
}
/** What decides whether a fresh snapshot is worth sending again. The clock alone is not a change. */
export const fingerprint = (context: string) => { try { const x = JSON.parse(context) as Record<string, unknown> & { today?: { active_workout?: { minutes_so_far?: number } | null } }; delete x.now; if (x.today?.active_workout) delete x.today.active_workout.minutes_so_far; return JSON.stringify(x); } catch { return context; } };
