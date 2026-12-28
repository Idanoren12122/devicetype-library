import type { Session, WithId } from '../model';
import { type Exposure, type SetRow, pairSets, toDate } from './util';

export const historyKey = (exerciseId: string, machineId: string | null) => `${exerciseId}|${machineId ?? ''}`;

/** Newest first. Only sets with the same exercise AND machine are comparable. */
export function exposures(sets: SetRow[], sessions: Map<string, WithId<Session>>, exerciseId: string, machineId: string | null, excludeSession?: string): Exposure[] {
  const by = new Map<string, SetRow[]>();
  for (const s of sets) {
    if (s.kind !== 'work' || s.exerciseId !== exerciseId || s.machineId !== machineId || s.sessionId === excludeSession) continue;
    const list = by.get(s.sessionId); if (list) list.push(s); else by.set(s.sessionId, [s]);
  }
  const out: Exposure[] = [];
  for (const [sessionId, list] of by) {
    const ses = sessions.get(sessionId); const at = ses?.startedAt ?? Math.min(...list.map((s) => s.at));
    const items = ses?.items.filter((i) => !i.skipped) ?? [];
    out.push({ sessionId, at, date: ses?.date ?? toDate(at), sets: pairSets(list), position: Math.max(0, items.findIndex((i) => i.id === list[0]!.itemId)) });
  }
  return out.sort((a, b) => b.at - a.at);
}
