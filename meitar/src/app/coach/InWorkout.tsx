import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_PROFILE, useApp, useByA } from '../lib/app';
import { all, getKv } from '../lib/db';
import { t } from '../lib/i18n';
import { uid } from '../lib/training';
import { Sheet, Toaster, toast } from '../ui/kit';
import type { Progress } from './ai';
import type { Pending } from './brain';
import { type Ai, choose, command, retry, send } from './chat';
import { split } from './context';
import { Composer, Details, FRESH, Wait, useKeyboard, working } from './index';
import { pendingKey } from './ops';
import { Chips, Text } from './Parts';
import type { Env } from './state';
import { type Suggestion, suggest } from './suggest';
import './coach.css';

/** The coach over a running workout: same conversation and same rules as the coach tab, with the rest timer still in view. */
export function CoachSheet({ onClose, rest }: { onClose: () => void; rest: ReactNode }) {
  useKeyboard(); const [opened] = useState(() => Date.now()); const [blank] = useState<string>(uid);
  const conv = useLiveQuery(async () => { const l = (await all('conversation')).filter((c) => c.id === blank || opened - c.updatedAt < FRESH).sort((a, b) => b.updatedAt - a.updatedAt); return l[0]?.id ?? blank; }, []);
  return <Sheet open onClose={onClose} title={t('מאמן', 'Coach')}>{rest}{conv && <Talk conv={conv} opened={opened} />}<Toaster top /></Sheet>;
}
function Talk({ conv, opened }: { conv: string; opened: number }) {
  const app = useApp(); const { account, features, prefs } = app; const [run, setRun] = useState<{ p: Progress | null } | null>(null); const stop = useRef<AbortController | null>(null); const end = useRef<HTMLDivElement>(null);
  const env = useMemo<Env>(() => ({ conv, prefs, library: app.library, ex: app.ex, aliases: app.aliases, catalog: app.catalog, profile: app.profile ?? { ...DEFAULT_PROFILE, id: 'profile' } }), [conv, prefs, app.library, app.ex, app.aliases, app.catalog, app.profile]);
  const off: Ai['off'] = !features.ai ? 'unavailable' : !account ? 'signed_out' : !prefs.aiConsent ? 'consent' : null; const rows = useByA('message', conv);
  // Only what was said since the sheet opened: mid-set there is no time to scroll through an old talk.
  const messages = useMemo(() => (rows ?? []).filter((m) => m.role !== 'tool' && m.at >= opened).sort((a, b) => a.at - b.at), [rows, opened]); const last = messages.at(-1); const busy = !!run;
  const pending = useLiveQuery(async () => (await getKv<Pending>(pendingKey(conv))) ?? null, [conv]); const ideas = useLiveQuery(() => suggest(env), [env]);
  useEffect(() => () => stop.current?.abort(), []); useLayoutEffect(() => { if (last) end.current?.scrollIntoView({ block: 'end' }); }, [last?.id, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  const work = useCallback(async (f: (ai: Ai) => Promise<void>) => { if (stop.current) return; const c = new AbortController(); stop.current = c; setRun({ p: null }); try { await f({ off, signal: c.signal, on: (p) => setRun({ p }) }); } catch { toast(t('זה לא נשמר. אפשר לנסות שוב.', 'That was not saved. Try again.')); } finally { stop.current = null; setRun(null); } }, [off]);
  const pick = (s: Suggestion) => void work((ai) => (s.cmd ? command(s.label, s.cmd, uid(), env) : send(s.label, uid(), env, ai)));
  return <div className="coach-in">
    {!messages.length && ideas && <div className="stack-s"><p className="cap">{ideas.eyebrow}</p><p className="b">{t('אפשר לכתוב כמו שמדברים, או להכתיב עם המיקרופון שבמקלדת.', 'Write the way you talk, or dictate with the microphone on the keyboard.')}</p><p className="sub">{t('״עשיתי שש חזרות״ · ״המכונה תפוסה״ · ״כמה עשיתי בפעם שעברה?״', '“did six reps” · “the machine is taken” · “what did I do last time?”')}</p></div>}
    <div className="thread" role="log">{messages.map((m) => { const [text, details] = split(m.text); return m.role === 'user' ? <div key={m.id} className="mine" dir="auto">{m.text}</div> : <article key={m.id} className="talk"><Text>{text}</Text>{details && !m.chips.some((c) => c.kind === 'scan') && <Details>{details}</Details>}<Chips chips={m.chips} env={env} aiReady={!off} onAi={(ref) => void work((ai) => retry(ref || m.id.replace(/-r$/, ''), env, ai))} />
      {pending?.id === m.id && !busy && pending.options.length > 0 && <div className="opts" role="group" aria-label={t('תשובות אפשריות', 'Possible answers')}>{pending.options.map((o, i) => <button key={o.label} className={i === 0 ? 'opt first' : 'opt'} onClick={() => void work(() => choose(m.id, i, env))}><Text>{o.label}</Text></button>)}</div>}</article>; })}
      {run && (run.p?.text ? <article className="talk"><Text>{run.p.text}</Text></article> : run.p ? <p className="status">{working(run.p.tool)}</p> : last?.role === 'user' ? <Wait /> : null)}</div>
    {!busy && pending === null && ideas && ideas.items.length > 0 && <div className="opts soft" role="group" aria-label={t('הצעות', 'Suggestions')}>{ideas.items.slice(0, 4).map((x) => <button key={x.label} className="opt" onClick={() => pick(x)}>{x.label}</button>)}</div>}
    <Composer busy={busy} streaming={!!run?.p} onSend={(text, id) => void work((ai) => send(text, id, env, ai))} onStop={() => stop.current?.abort()} away={false} onDown={() => {}} active /><div ref={end} />
  </div>;
}
