/**
 * Runs the tools the model asks for: input is checked against the schema and against what is really in the app, on the
 * active account's own data. Numbers must come from the user. Program, targets and meals only ever become a card that
 * waits for a tap.
 */
import type { MealItem, Muscle, ProgramDay, Recommendation } from '../../shared/model';
import { TOOL_INPUT, type ToolArgs, type ToolName } from '../../shared/coach-tools';
import { byReps } from '../../shared/content/flags';
import { current, records, trend, weeklyVolume } from '../../shared/engine/analytics';
import { normalize, parse, saidNumbers, target } from '../../shared/engine/parse';
import { activeTarget, calibrationOf, checkManual, compareGoals, evidence, mealTotal, weightTrend } from '../../shared/engine/nutrition';
import { localName, usable } from '../../shared/engine/planner';
import { sleepDays, sleepVsPerformance } from '../../shared/engine/recovery';
import { type SetRow, addDays, round1, toDate } from '../../shared/engine/util';
import type { FoodRef } from '../../shared/food/calc';
import { doc, queryWords, score } from '../../shared/food/text';
import { all, byA, get, put, range } from '../lib/db';
import { foodTable, indexOwn, itemOf, searchLocal, searchOnline } from '../lib/foods';
import { fromUnit, t, tl } from '../lib/i18n';
import { histories, plateauReasons } from '../lib/insights';
import { ApiError } from '../lib/api';
import { loadSources, searchStudies, vetted } from '../lib/science';
import { activeProgram, brief, newItem } from '../lib/training';
import { type Chip, type Cmd, blank, chip, exec, lastLogged } from './brain';
import { setView, todayView, total } from './context';
import { applyShares, createDraft, draftItems, matchItem, openDraft } from './food';
import { getOp, run } from './ops';
import { type Env, exName, live } from './state';

export interface Turn { env: Env; /** The user's own recent messages; the only place a logged number may come from. */ said: string[]; chips: Chip[]; foods: Map<string, FoodRef> }
export class Refused extends Error {}
const no = (why: string): never => { throw new Refused(why); };
const notShared = (what: string) => no(`The user turned off sharing ${what} data with the AI. Say so and point to Settings.`);

/** `op` identifies the write, also across retries, so a repeated call never writes twice. */
export async function runTool(name: string, input: unknown, op: string, turn: Turn): Promise<{ content: string; error: boolean }> {
  try {
    if (!Object.hasOwn(TOOL_INPUT, name)) no(`Unknown tool ${name.slice(0, 60)}`); const schema = TOOL_INPUT[name as ToolName];
    const r = schema.safeParse(input); if (!r.success) return no(`Invalid input: ${r.error.issues.slice(0, 4).map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`);
    const out = await (RUN[name as ToolName] as (a: unknown, op: string, t: Turn) => Promise<unknown>)(r.data, op, turn); const s = JSON.stringify(out); return { content: s.length > 24_000 ? `${s.slice(0, 24_000)}… (cut)` : s, error: false };
  } catch (e) { return { content: e instanceof Refused ? e.message : 'The app could not do this. Nothing was saved.', error: true }; }
}

/** Turns a device command into a tool result. A device question back to the user is not a success. */
async function via(cmd: Cmd, op: string, turn: Turn) {
  const done = await getOp(op); const r = done ? null : await exec(cmd, op, turn.env); const o = done ?? (await getOp(op)); if (!o) return no(`Not done. The app needs the user to decide: ${r!.text}`);
  card(turn, chip('op', op, o.label)); if (done) return { saved: true, recorded: o.label, note: 'Already recorded earlier; not written again.' };
  return { saved: true, recorded: o.label, ...(r!.ask ? { still_missing: r!.text } : { app_message: r!.text }) };
}
const card = (turn: Turn, c: Chip) => { if (!turn.chips.some((x) => x.kind === c.kind && x.ref === c.ref)) turn.chips.push(c); };
const exercise = (id: string, env: Env) => env.ex(id) ?? no('Unknown exercise id. Use find_exercise.');
const inWorkout = async (id: string) => { const l = (await live()) ?? no('There is no active workout.'); return { l, item: l.session.items.find((i) => i.exerciseId === id && !i.skipped) ?? no('That exercise is not in the active workout.') }; };
const spoken = (turn: Turn) => new Set(turn.said.flatMap((s) => saidNumbers(s)));
/** A weight counts as stated in either unit, because people mix them. */
const saidWeight = (kg: number, nums: Set<number>) => [...nums].some((n) => Math.abs(n - kg) < 0.26 || Math.abs(fromUnit(n) - kg) < 0.3 || Math.abs(n * 0.45359237 - kg) < 0.3);
const AGAIN = /שוב|אותו|אותה|כנל|עוד (?:סט|אחד|אחת)|גם|same|again|another/;

const RUN: { [T in ToolName]: (a: ToolArgs<T>, op: string, turn: Turn) => Promise<unknown> } = {
  get_today: (_a, _op, { env }) => todayView(env),
  find_exercise: async ({ query }, _op, { env }) => {
    const x = target(query, env.aliases); const n = normalize(query); const m = new Set<Muscle>(x.muscles);
    const list = [...new Set([...x.ids.flatMap((id) => env.ex(id) ?? []), ...env.library.filter((e) => [e.name.he, e.name.en, ...e.aliases].some((a) => normalize(a).includes(n))), ...env.library.filter((e) => m.has(e.primary[0]!))])].slice(0, 12); const l = await live();
    return { matches: list.map((e) => ({ exercise_id: e.id, name_he: e.name.he, name_en: e.name.en, muscles: e.primary, in_active_workout: !!l?.session.items.some((i) => i.exerciseId === e.id && !i.skipped), available: usable(e, new Set(env.profile.equipment)) })) };
  },
  get_exercise_history: async ({ exercise_id }, _op, { env }) => {
    const e = exercise(exercise_id, env); const hist = (await histories(env.library)).filter((h) => h.ex.id === e.id); const l = await live(); const p = await activeProgram(); const it = l?.session.items.find((i) => i.exerciseId === e.id) ?? p?.days.flatMap((d) => d.items).find((i) => i.exerciseId === e.id) ?? newItem(e, env.profile);
    const b = await brief(l?.session ?? { id: '-', name: '', date: toDate(Date.now()), startedAt: Date.now(), endedAt: null, status: 'active', programId: null, programRevision: null, dayId: null, gymId: null, readiness: null, note: '', items: [] }, { ...it, skipped: false, replacedFrom: null }, e, env.profile, env.ex);
    return { name: tl(e.name), load_type: e.load, planned: { sets: it.sets, reps: `${it.repMin}-${it.repMax}` }, load_advice: { kg: b.advice.weight, action: b.advice.action, estimated: b.advice.estimated, why: b.advice.reason.en, machine: b.machine?.name ?? null }, by_machine: hist.map((h) => { const r = records(h.hist); return { machine: h.machineName, trend: trend(h.hist, byReps(h.ex)), records: { heaviest: r.heaviest, best_estimated_1rm: r.bestE1rm && { ...r.bestE1rm, value: round1(r.bestE1rm.value) } }, sessions: h.hist.slice(0, 6).map((x) => ({ date: x.date, sets: x.sets.map((s) => ({ ...setView(s), rir: s.rir, rest_sec: s.restSec })) })) }; }) };
  },
  analyze_plateau: async ({ exercise_id }, _op, { env }) => { const e = exercise(exercise_id, env); const h = current((await histories(env.library)).filter((x) => x.ex.id === e.id)) ?? no('Nothing logged for this exercise.'); const why = await plateauReasons(h, env.library); return { name: tl(e.name), machine: h.machineName, trend: trend(h.hist, byReps(e)), explanations: why.filter((x) => env.prefs.aiShare.recovery || x.key !== 'recovery').map((x) => ({ explanation: x.title.en, status: x.support, detail: x.detail.en })) }; },
  get_volume: async ({ weeks }, _op, { env }) => ({ weeks: weeklyVolume((await all('set')) as SetRow[], await all('session'), env.ex, toDate(Date.now()), weeks).map((x) => ({ week_of: x.week, workouts: x.sessions, sets: Object.fromEntries(Object.entries(x.volume).filter(([, v]) => v.direct || v.indirect).map(([m, v]) => [m, { direct: v.direct, indirect: v.indirect }])) })) }),
  get_program: async (_a, _op, { env }) => { const p = (await activeProgram()) ?? no('No active program.'); const rev = (await byA('programRevision', p.id)).sort((a, b) => b.revision - a.revision).slice(0, 5); return { name: localName(p.name, env.prefs.lang), revision: p.revision, days: p.days.map((d) => ({ day_id: d.id, name: localName(d.name, env.prefs.lang), exercises: d.items.map((i) => ({ exercise_id: i.exerciseId, name: exName(env.ex(i.exerciseId)), sets: i.sets, rep_min: i.repMin, rep_max: i.repMax, rir: i.rir, rest_sec: i.restSec })) })), recent_changes: rev.map((r) => ({ date: toDate(r.at), reason: r.reason.slice(0, 200), by: r.actor })) }; },
  get_nutrition: async ({ days }, _op, { env }) => {
    if (!env.prefs.aiShare.nutrition) notShared('nutrition'); const d = toDate(Date.now()), from = addDays(d, -days + 1); const meals = await range('meal', from, d); const marks = await range('diaryDay', from, d); const by = new Map<string, typeof meals>(); for (const m of meals) by.set(m.date, [...(by.get(m.date) ?? []), m]); const tg = activeTarget(await all('nutritionTarget'), env.profile, d);
    const body = env.prefs.aiShare.body ? await range('body', addDays(d, -90), d) : null; const wt = body ? weightTrend(body).slice(-14) : null; const x = body ? evidence(body, await range('meal', addDays(d, -30), d), await range('diaryDay', addDays(d, -30), d), d).expenditure : null;
    return { target: tg && { ...total([tg.macros]), set_by: tg.mode, goal: tg.goal, since: tg.from }, days_logged: by.size, note: 'Days that are not listed were not logged; they are not zero.', days: [...by].map(([date, l]) => ({ date, ...total(l.map(mealTotal)), marked_complete: marks.some((m) => m.date === date && m.complete), has_estimates: l.some((m) => m.items.some((i) => i.estimated)) })), ...(wt ? { weight_trend_kg: wt.map((p) => ({ date: p.date, trend: round1(p.trend) })), estimated_expenditure: x && { kcal: x.kcal, logged_days: x.loggedDays } } : { body_weight: 'not shared by the user' }) };
  },
  compare_nutrition_goals: async (_a, _op, { env }) => {
    if (!env.prefs.aiShare.nutrition || !env.prefs.aiShare.body) notShared('nutrition or body'); const c = await compareNow(env); if (c.eligibility.status !== 'ok') return no(c.eligibility.status === 'track_only' ? 'The calculator does not give this user an automatic target. Suggest a doctor or dietitian, without numbers.' : `Missing: ${c.eligibility.missing.join(', ')}. Ask the user to fill it in under Nutrition, Targets.`);
    return { current_goal: env.profile.bodyGoal, goal_changed: false, expenditure_kcal: c.expenditure && { estimate: Math.round(c.expenditure.total), low: Math.round(c.expenditure.range.low), high: Math.round(c.expenditure.range.high) }, options: c.options.map((o) => ({ goal: o.goal, available: o.available, ...total([o.target.macros]), change_kcal: o.change, kg_per_week: o.weeklyKg, notes: o.conflicts.map((x) => x.text.en) })) };
  },
  get_recovery: async ({ days }, _op, { env }) => {
    if (!env.prefs.aiShare.recovery) notShared('recovery'); const d = toDate(Date.now()), from = addDays(d, -days + 1); const s = await range('sleep', from, d); const a = sleepVsPerformance((await histories(env.library)).map((h) => h.hist), await all('sleep'));
    return { sleep: sleepDays(s).map((x) => ({ date: x.date, hours: round1(x.minutes / 60), quality: x.quality, ...(x.asleep ? {} : { note: 'time in bed, not time asleep' }) })), check_ins: (await range('recovery', from, d)).map((r) => ({ date: r.date, fatigue: r.fatigue, soreness: r.soreness, stress: r.stress, readiness: r.readiness })), sleep_vs_performance: { status: a.status, workouts: a.n, summary: a.text.en } };
  },
  search_evidence: async ({ query }) => {
    const q = queryWords(query); const list = (await loadSources()).map((s) => { const d = doc([`${s.title} ${s.topics.join(' ').replace(/_/g, ' ')} ${s.goals.join(' ')}`, `${s.finding.en} ${s.authors}`]); return { s, n: q.reduce((n, x) => n + score([x], d, true), 0) }; }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || b.s.year - a.s.year).slice(0, 6);
    return { sources: list.map(({ s }) => ({ source_id: s.id, first_author: s.authors.split(',')[0], year: s.year, title: s.title, type: s.kind, finding: s.finding.en, limitations: s.limitations.en, population: s.population.en, certainty: s.certainty, conflicts_of_interest: s.conflicts?.en ?? null, disagrees_with: s.disagreesWith })), ...(list.length ? {} : { note: 'Nothing in the library. Say this is general practice and cite nothing.' }) };
  },
  search_new_studies: async ({ query }) => {
    const r = await searchStudies(query).catch((e: unknown) => no(e instanceof ApiError && e.code === 'bad_request' ? 'Use general English topic words.' : 'PubMed could not be reached. Say so, and cite nothing new.')); const have = await loadSources(); const list = r.studies.filter((s) => !vetted(s, have));
    return { status: 'new, not reviewed for this app', studies: list.map((s) => ({ first_author: s.authors.split(',')[0], year: s.year, title: s.title, type: s.kind, journal: s.journal, authors_conclusion: s.conclusion, pmid: s.pmid })), ...(list.length ? {} : { note: 'Nothing new found. Cite nothing.' }) };
  },
  search_food: async ({ query }, _op, turn) => {
    const own = indexOwn(turn.env.prefs.aiShare.nutrition ? await all('food') : []); const table = await foodTable().catch(() => null); let list = searchLocal(query, own, table, 8); if (list.length < 3) { try { list = [...list, ...(await searchOnline(query)).foods.slice(0, 6)]; } catch { /* the local table is enough */ } }
    for (const f of list) turn.foods.set(f.id, f); return { foods: list.map((f) => ({ food_id: f.id, name: f.name, brand: f.brand || undefined, per_100: { unit: f.basis, ...total([f.per100]) }, servings: f.servings.slice(0, 5), source: f.source, estimated: f.estimated })) };
  },

  start_workout: async ({ day_id }, op, turn) => { if (await getOp(op)) return via({ do: 'none' }, op, turn); if (await live()) no('A workout is already active.'); const p = (await activeProgram()) ?? no('No active program.'); if (day_id && !p.days.some((d) => d.id === day_id)) no('Unknown day id. Use get_program.'); return via({ do: 'start', day: day_id }, op, turn); },
  log_set: async (a, op, turn) => {
    const { env } = turn; const e = exercise(a.exercise_id, env); if (await getOp(op)) return via({ do: 'none' }, op, turn); const { l, item } = await inWorkout(a.exercise_id); const last = l.sets.filter((s) => s.itemId === item.id).sort((x, y) => y.order - x.order)[0]; const nums = spoken(turn); const again = AGAIN.test(normalize(turn.said.at(-1) ?? ''));
    if (a.weight_kg !== null && !saidWeight(a.weight_kg, nums) && last?.weight !== a.weight_kg) no('The user did not state this weight. Ask, or pass null.');
    if (!nums.has(a.reps) && !nums.has(a.reps + 0.5) && !(last && again && last.reps === a.reps)) no('The user did not state this number of reps. Ask them.');
    // "6 each side" is six, whatever the model adds up.
    const own = turn.said.map((s) => parse(s, env.aliases, env.prefs.units)).findLast((x) => x?.type === 'log'); const each = own?.type === 'log' && own.eachSide; if (each && !own.reps.includes(a.reps)) no(`The user said ${own.reps.join(', ')} per side. Log that number, not a total.`);
    return via({ do: 'log', item: item.id, exercise: e.id, log: blank({ weight: a.weight_kg, sets: [{ reps: a.reps, repsMax: null, partials: a.partials }], side: a.side, eachSide: a.side === 'both' && each, rir: a.rir, warmup: a.warmup }) }, op, turn);
  },
  edit_last_set: async (a, op, turn) => {
    if (await getOp(op)) return via({ do: 'none' }, op, turn); if (a.exercise_id) exercise(a.exercise_id, turn.env); const l = (await lastLogged(a.exercise_id ?? undefined)) ?? no('There is no set from today to correct.'); const nums = spoken(turn); if (a.weight_kg !== null && !saidWeight(a.weight_kg, nums)) no('The user did not state this weight.'); if (a.reps !== null && !nums.has(a.reps)) no('The user did not state this number of reps.');
    return via({ do: 'fix', edits: l.rows.map((r) => ({ set: r.id, weight: a.weight_kg, reps: a.reps, ...(a.reps !== null ? { repsMax: null, partials: 0 } : {}) })) }, op, turn);
  },
  delete_last_set: async (_a, op, turn) => { if (await getOp(op)) return via({ do: 'none' }, op, turn); const l = await lastLogged(); if (!l?.open) return no('No set in an active workout. Sets of finished workouts are deleted by the user on the workout page.'); return via({ do: 'delete', ids: l.rows.map((r) => r.id) }, op, turn); },
  swap_exercise: async (a, op, turn) => { if (await getOp(op)) return via({ do: 'none' }, op, turn); const to = exercise(a.to_exercise_id, turn.env); const { item } = await inWorkout(a.from_exercise_id); return via({ do: 'swap', item: item.id, to: to.id }, op, turn); },
  skip_exercise: async (a, op, turn) => { if (await getOp(op)) return via({ do: 'none' }, op, turn); const { item } = await inWorkout(a.exercise_id); return via({ do: 'skip', item: item.id }, op, turn); },
  log_sleep: async ({ hours }, op, turn) => { if (!spoken(turn).has(hours) && !turn.said.some((s) => { const p = parse(s, turn.env.aliases); return p?.type === 'sleep' && Math.abs(p.minutes - hours * 60) < 6; })) no('The user did not state this number of hours.'); return via({ do: 'sleep', minutes: Math.round(hours * 60), feel: false }, op, turn); },
  log_body_weight: async ({ kg }, op, turn) => { if (!saidWeight(kg, spoken(turn))) no('The user did not state this weight.'); return via({ do: 'body', kg }, op, turn); },

  log_meal: async ({ slot, items }, op, turn) => {
    const id = `${op}-m`; const rows: MealItem[] = []; const nums = spoken(turn);
    for (const x of items) {
      const f = x.food_id ? turn.foods.get(x.food_id) : undefined; const k = 100 / x.grams; const from = nums.has(x.grams) ? 'user' as const : 'unknown' as const;
      // A looked-up food is recalculated here from the table; only the amount comes from the model.
      if (f) rows.push(await itemOf(f, { amount: x.grams, from }));
      else rows.push({ name: x.name, foodId: null, grams: x.grams, unit: 'g', macros: { kcal: x.kcal, protein: x.protein, carbs: x.carbs, fat: x.fat, fiber: null }, per100: { kcal: x.kcal * k, protein: x.protein * k, carbs: x.carbs * k, fat: x.fat * k, fiber: null }, source: 'ai', estimated: true, sourceId: null, sourceVersion: null, amountSource: from, range: null, fraction: 1, preparation: '' });
    }
    await run(op, t('טיוטת ארוחה', 'Meal draft'), [], async () => { await createDraft(id, rows, 'coach', slot); return [{ type: 'scan', id }]; }); card(turn, chip('scan', id, t('ארוחה לאישור', 'Meal to approve'))); return { saved: false, status: 'A draft card is shown. It is added to the diary only when the user taps approve.' };
  },
  adjust_meal_draft: async ({ items }, op, turn) => {
    const s = (await openDraft()) ?? no('There is no open meal draft.'); const list = await draftItems(s); const shares = items.map((x) => { const hit = matchItem(x.name, list); return { item: hit.length === 1 ? hit[0]! : no(hit.length ? `"${x.name}" fits several items. Ask the user which.` : `"${x.name}" is not in the draft.`), fraction: x.fraction, grams: null }; });
    await applyShares(s.id, shares, op, turn.env); card(turn, chip('scan', s.id, t('ארוחה לאישור', 'Meal to approve'))); const now = await get('scan', s.id); return { saved: false, status: 'Draft updated and waiting for the user to approve.', items: now?.items.map((i) => ({ name: i.name, grams: i.grams, fraction: i.fraction, kcal: Math.round(i.macros.kcal) })) };
  },
  propose_program_change: async (a, op, turn) => {
    const { env } = turn; const p = (await activeProgram()) ?? no('No active program.'); const known = new Set((await loadSources()).map((s) => s.id)); const bad = a.source_ids.filter((x) => !known.has(x)); if (bad.length) no(`Unknown source ids: ${bad.join(', ')}. Use only ids from search_evidence, or none.`);
    let days: ProgramDay[] = p.days; const data: Recommendation['data'] = []; const gear = new Set(env.profile.equipment); type Item = ProgramDay['items'][number]; const show = (i: Item) => `${i.sets}×${i.repMin}–${i.repMax}`;
    for (const c of a.changes) {
      const day = days.find((d) => d.id === c.day_id) ?? no(`Unknown day_id ${c.day_id}.`); const at = day.items.findIndex((i) => i.exerciseId === c.exercise_id); const old = day.items[at]; const e = exercise(c.exercise_id, env); let items = day.items, line = '';
      const fields = (i: Item) => { const n = { ...i, sets: c.sets ?? i.sets, repMin: c.rep_min ?? i.repMin, repMax: c.rep_max ?? i.repMax, rir: c.rir ?? i.rir }; if (n.repMin > n.repMax) no('rep_min is above rep_max.'); return n; };
      if (c.op === 'add') { if (old) no(`${e.name.en} is already in that day.`); if (!usable(e, gear)) no(`${e.name.en} needs equipment the user does not have.`); const n = fields(newItem(e, env.profile)); items = [...items, n]; line = `+ ${show(n)}`; }
      else if (!old) return no(`${e.name.en} is not in that day.`);
      else if (c.op === 'remove') { if (items.length < 2) no('A day needs at least one exercise.'); items = items.filter((_, i) => i !== at); line = `${show(old)} → ✕`; }
      else if (c.op === 'replace') { const to = exercise(c.new_exercise_id ?? no('new_exercise_id is required for replace.'), env); if (!usable(to, gear)) no(`${to.name.en} needs equipment the user does not have.`); if (items.some((i) => i.exerciseId === to.id)) no(`${to.name.en} is already in that day.`); const n = fields({ ...newItem(to, env.profile), sets: old.sets }); items = items.map((i, k) => (k === at ? n : i)); line = `→ ${tl(to.name)} ${show(n)}`; }
      else { const n = fields(old); if (show(n) === show(old) && n.rir === old.rir) no(`Nothing changes for ${e.name.en}.`); items = items.map((i, k) => (k === at ? n : i)); line = show(n) === show(old) ? `RIR ${old.rir ?? '–'} → ${n.rir}` : `${show(old)} → ${show(n)}`; }
      data.push({ label: { he: `${localName(day.name, 'he')} · ${e.name.he}`, en: `${localName(day.name, 'en')} · ${e.name.en}` }, value: line.slice(0, 200) }); days = days.map((d) => (d.id === day.id ? { ...d, items } : d));
    }
    return propose(op, turn, { kind: 'program_change', key: `coach:${op}`, title: { he: 'שינוי בתוכנית', en: 'Program change' }, reason: { he: a.reason_he, en: a.reason_en }, data, sourceIds: a.source_ids, certainty: a.certainty, alternatives: [], action: { type: 'replace_program', programId: p.id, days }, baseline: { revision: p.revision } });
  },
  propose_nutrition_target: async (a, op, turn) => {
    const { env } = turn; if (!env.prefs.aiShare.nutrition || !env.prefs.aiShare.body) notShared('nutrition or body'); const c = await compareNow(env); if (c.eligibility.status !== 'ok') return no(c.eligibility.status === 'track_only' ? 'Not allowed for this user. Point to a doctor or dietitian, without numbers.' : `Missing: ${c.eligibility.missing.join(', ')}.`); const m = { kcal: a.kcal, protein: a.protein, carbs: a.carbs, fat: a.fat, fiber: null };
    const check = checkManual(m, 'manual', c), stop = check.filter((x) => x.level === 'block'); if (stop.length) no(`Rejected: ${stop.map((x) => x.text.en).join(' ')}`); const cur = activeTarget(await all('nutritionTarget'), env.profile, toDate(Date.now())); if (cur?.mode === 'professional') no('The current target was set by a professional. Do not propose another; suggest talking to them.'); const keep = c.options.find((o) => o.goal === 'maintain')!; const diff = a.kcal - keep.target.macros.kcal; const reason = { he: a.reason_he, en: a.reason_en };
    return propose(op, turn, { kind: 'nutrition_target', key: `coach:${op}`, title: { he: 'יעד תזונה', en: 'Nutrition target' }, reason, data: [{ label: { he: 'קלוריות', en: 'Calories' }, value: `${cur ? `${Math.round(cur.macros.kcal)} → ` : ''}${Math.round(a.kcal)} kcal` }, { label: { he: 'חלבון / פחמימות / שומן', en: 'Protein / carbs / fat' }, value: `${Math.round(a.protein)} / ${Math.round(a.carbs)} / ${Math.round(a.fat)} g` }], sourceIds: [], certainty: 'moderate', alternatives: check.slice(0, 6).map((x) => x.text),
      action: { type: 'set_target', target: { from: toDate(Date.now()), macros: m, waterMl: cur?.waterMl ?? keep.target.waterMl, mode: 'manual', reason, goal: diff < -50 ? 'lose' : diff > 50 ? 'gain' : 'maintain', range: null, method: '', inputs: {}, reviewOn: null } }, baseline: cur ? { kcal: cur.macros.kcal } : null });
  },
};
async function propose(op: string, turn: Turn, r: Omit<Recommendation, 'status' | 'respondedAt' | 'outcome' | 'createdAt'>) {
  const id = `${op}-p`; await run(op, tl(r.title), [], async () => { await put('recommendation', id, { ...r, status: 'open', respondedAt: null, outcome: null, createdAt: Date.now() }); return [{ type: 'recommendation', id }]; });
  card(turn, chip('rec', id, tl(r.title))); return { applied: false, status: 'A card is shown to the user. Nothing changes until they tap approve.' };
}
async function compareNow(env: Env) { const d = toDate(Date.now()); return compareGoals({ profile: env.profile, body: await range('body', addDays(d, -400), d), today: d, calibration: calibrationOf(activeTarget(await all('nutritionTarget'), env.profile, d)) }); }
