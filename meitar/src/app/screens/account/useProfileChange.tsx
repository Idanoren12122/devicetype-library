import { type ReactNode, useState } from 'react';
import type { Entity, Profile, Program, WithId } from '../../../shared/model';
import { generateProgram, localName } from '../../../shared/engine/planner';
import { toDate } from '../../../shared/engine/util';
import { useApp } from '../../lib/app';
import { put, remove, withoutId, write } from '../../lib/db';
import { getLang, t } from '../../lib/i18n';
import { activateProgram, activeProgram, addProgram, restoreRevision, saveProgram, uid } from '../../lib/training';
import { Sheet, toast } from '../../ui/kit';
import { FitList } from './FitList';
import { type Fit, represcribe, swapUnfit } from './fit';

type Plan = { next: Profile; program: WithId<Program>; reason: string } & ({ kind: 'adapt'; fit: Fit } | { kind: 'rebuild'; fresh: Program });
/**
 * Saves a profile change. When it would alter the active program, the differences are shown first; the program is only
 * touched on approval, and the version it replaces stays in its history. Past workouts are never rewritten.
 */
export function useProfileChange(): { apply: (change: Partial<Profile>, mode: 'prescription' | 'fit' | 'schedule' | 'none', reason: string) => Promise<void>; sheet: ReactNode } {
  const { profile, library, catalog, setProfile } = useApp(); const [plan, setPlan] = useState<Plan | null>(null); const [busy, setBusy] = useState(false);
  const commit = async (next: Profile, p: Plan | null) => {
    if (!profile || busy) return; setBusy(true);
    const was = withoutId(profile) as Profile; const goals = JSON.stringify(was.goals) !== JSON.stringify(next.goals) || was.bodyGoal !== next.bodyGoal; const log = goals ? uid() : null; const now = Date.now();
    if (log) await write([{ type: 'profile', id: 'profile', data: next }, { type: 'goalLog', id: log, data: { date: toDate(now), at: now, goals: next.goals, bodyGoal: next.bodyGoal, note: '' } satisfies Entity<'goalLog'> }]); else await setProfile(next);
    let made: string | null = null;
    if (p?.kind === 'adapt') await saveProgram(p.program.id, { days: p.fit.days }, p.reason, 'engine'); else if (p) made = await addProgram(p.fresh);
    setPlan(null); setBusy(false);
    toast(p ? t('נשמר, והתוכנית עודכנה', 'Saved, and the program is updated') : t('נשמר', 'Saved'), async () => {
      await put('profile', 'profile', was); if (log) await remove('goalLog', log);
      if (p?.kind === 'adapt') await restoreRevision(p.program.id, `${p.program.id}:${p.program.revision}`); else if (p && made) { await activateProgram(p.program.id); await remove('program', made); }
    });
  };
  const apply = async (change: Partial<Profile>, mode: 'prescription' | 'fit' | 'schedule' | 'none', reason: string) => {
    if (!profile) { await setProfile(change); return; }
    const was = withoutId(profile) as Profile; const next = { ...was, ...change }; const program = mode === 'none' ? null : await activeProgram();
    if (!program) return commit(next, null);
    if (mode === 'schedule') { setPlan({ kind: 'rebuild', next, program, reason, fresh: generateProgram(next, { library, catalog: catalog?.principles, uid, now: Date.now() }) }); return; }
    const fit: Fit = mode === 'fit' ? { ...swapUnfit(program.days, next, library, was), changes: [] } : { ...represcribe(program.days, was, next, library, catalog?.principles), swaps: [] };
    if (fit.changes.length || fit.swaps.some((s) => s.to)) setPlan({ kind: 'adapt', next, program, reason, fit }); else await commit(next, null);
  };
  const lang = getLang();
  const sheet = plan && <Sheet open onClose={() => setPlan(null)} title={plan.kind === 'adapt' ? t('מה ישתנה בתוכנית', 'What changes in your program') : t('לבנות תוכנית חדשה?', 'Build a new program?')}>
    {plan.kind === 'adapt' ? <><p className="sub">{t(`״${localName(plan.program.name, lang)}״ תתעדכן מהאימון הבא. הגרסה הנוכחית נשמרת ואפשר לחזור אליה, ואימוני העבר לא משתנים.`, `“${localName(plan.program.name, lang)}” updates from the next workout. The current version is kept, and past workouts don’t change.`)}</p><FitList {...plan.fit} /></>
      : <><p className="sub">{t(`״${localName(plan.program.name, lang)}״ נבנתה ללוח הקודם. היא תישאר ברשימת התוכניות שלך בכל מקרה.`, `“${localName(plan.program.name, lang)}” was built for the previous schedule. It stays in your programs either way.`)}</p><div className="list">{plan.fresh.days.map((d) => <div key={d.id}><span className="grow b">{localName(d.name, lang)}</span><span className="sub">{t(`${d.items.length} תרגילים`, `${d.items.length} exercises`)}</span></div>)}</div></>}
    <div className="stack-s"><button className="btn primary block" disabled={busy} onClick={() => void commit(plan.next, plan)}>{plan.kind === 'adapt' ? t('לעדכן את התוכנית', 'Update the program') : t('לעבור לתוכנית החדשה', 'Switch to the new program')}</button><button className="btn block" disabled={busy} onClick={() => void commit(plan.next, null)}>{plan.kind === 'adapt' ? t('לשמור בלי לשנות תוכנית', 'Save without changing the program') : t('להישאר עם התוכנית הנוכחית', 'Keep the current program')}</button></div>
  </Sheet>;
  return { apply, sheet };
}
