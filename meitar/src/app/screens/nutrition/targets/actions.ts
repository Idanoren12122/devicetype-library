import type { NutritionTarget, Profile } from '../../../../shared/model';
import type { TargetProposal } from '../../../../shared/engine/nutrition';
import { mint, targetRecommendation } from '../../../../shared/engine/recommend';
import { type Write, all, get, withoutId, write } from '../../../lib/db';
import { uid } from '../../../lib/training';
import { today } from './inputs';

/** Makes one target the active one: anything else dated today is replaced, earlier days keep theirs. `target: null` = tracking only. Returns an undo. */
export async function activate(target: NutritionTarget | null, bodyGoal: Profile['bodyGoal'] | null): Promise<() => Promise<void>> {
  const now = Date.now(), date = today(); const p = await get('profile', 'profile'); const same = (await all('nutritionTarget')).filter((x) => x.from >= date); const id = `target-${date}`; const out: Write[] = [], back: Write[] = [];
  for (const o of same) { back.push({ type: 'nutritionTarget', id: o.id, data: withoutId(o) as NutritionTarget }); if (o.id !== id || !target) out.push({ type: 'nutritionTarget', id: o.id, data: null }); }
  if (target) { out.push({ type: 'nutritionTarget', id, data: { ...target, from: date } }); if (!same.some((o) => o.id === id)) back.push({ type: 'nutritionTarget', id, data: null }); }
  if (p && bodyGoal && p.bodyGoal !== bodyGoal) {
    const was = p.bodyGoal; const log = uid(); out.push({ type: 'profile', id: 'profile', data: { ...(withoutId(p) as Profile), bodyGoal } }, { type: 'goalLog', id: log, data: { date, at: now, goals: p.goals, bodyGoal, note: '' } });
    await write(out); return async () => { const q = await get('profile', 'profile'); await write([...back, { type: 'goalLog', id: log, data: null }, ...(q ? [{ type: 'profile' as const, id: 'profile', data: { ...(withoutId(q) as Profile), bodyGoal: was } }] : [])]); };
  }
  await write(out); return () => write(back);
}
/** Records the suggestion with the answer, so it can be looked back on. */
export async function answer(p: TargetProposal, yes: boolean): Promise<() => Promise<void>> {
  const now = Date.now(); const id = uid(); const rec = { ...mint(targetRecommendation(p, p.previous), now), respondedAt: now }; const undo = yes ? await activate(p.target, p.target.goal) : async () => {};
  await write([{ type: 'recommendation', id, data: { ...rec, status: yes ? 'accepted' : 'dismissed' } }]);
  return async () => { await undo(); await write([{ type: 'recommendation', id, data: yes ? { ...rec, status: 'undone', respondedAt: Date.now() } : null }]); };
}
