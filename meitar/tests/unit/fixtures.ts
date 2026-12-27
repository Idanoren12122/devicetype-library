import type { Session, SetLog, WithId } from '../../src/shared/model';
import type { SetRow } from '../../src/shared/engine/util';
let n = 0;
export const mkSet = (o: Partial<SetLog> & { sessionId: string }): SetRow => ({ id: `s${++n}`, itemId: `i-${o.exerciseId ?? 'ex'}`, exerciseId: 'ex', machineId: null, kind: 'work', order: n, weight: 100, load: 'total', reps: 5, repsMax: null, partials: 0, side: 'both', rir: null, failure: false, technique: null, rom: null, pain: null, painNote: '', restTargetSec: null, restSec: null, restMeasured: false, certainty: 'exact', note: '', at: n, ...o });
export const mkSession = (id: string, date: string, o: Partial<Session> = {}): WithId<Session> => ({ id, name: 'x', date, startedAt: new Date(`${date}T10:00:00`).getTime(), endedAt: null, status: 'done', programId: null, programRevision: null, dayId: null, gymId: null, items: [], readiness: null, note: '', ...o });
