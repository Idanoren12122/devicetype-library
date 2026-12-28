import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, ChevronDown, MessagesSquare, Square, SquarePen, Trash2, UserRound } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { DEFAULT_PROFILE, useAll, useApp, useByA } from '../lib/app';
import { getKv } from '../lib/db';
import { ago, t } from '../lib/i18n';
import { daysBetween, toDate } from '../../shared/engine/util';
import { uid } from '../lib/training';
import { Sheet, toast } from '../ui/kit';
import { About } from './About';
import type { Progress } from './ai';
import type { Pending } from './brain';
import { type Ai, choose, command, retry, send } from './chat';
import { split } from './context';
import { deleteConversation, pendingKey, pruneOps } from './ops';
import { Chips, Text } from './Parts';
import type { Env } from './state';
import { type Suggestion, suggest } from './suggest';
import './coach.css';

export const FRESH = 12 * 3_600_000;
export default function Coach() { const [q] = useSearchParams(); return q.get('view') === 'about' ? <About /> : <Chat />; }

export const working = (tool: string | null) => (!tool ? t('חושב', 'Thinking') : /evidence/.test(tool) ? t('מחפש במאגר המחקרים', 'Searching the studies') : /food|meal|nutrition/.test(tool) ? t('בודק תזונה', 'Checking nutrition') : /^(?:log|edit|delete|swap|skip|start|adjust)/.test(tool) ? t('רושם', 'Recording') : /propose/.test(tool) ? t('מכין הצעה', 'Preparing a proposal') : t('בודק ביומן', 'Checking your log'));

/** How much of the screen the on-screen keyboard covers, for whatever has to stay above it. */
export function useKeyboard() {
  useEffect(() => { const v = visualViewport; if (!v) return; const f = () => { const kb = Math.max(0, innerHeight - v.height - v.offsetTop); document.documentElement.style.setProperty('--kb', `${kb > 80 ? kb : 0}px`); document.documentElement.classList.toggle('typing-on', kb > 80); }; v.addEventListener('resize', f); v.addEventListener('scroll', f); return () => { v.removeEventListener('resize', f); v.removeEventListener('scroll', f); document.documentElement.classList.remove('typing-on'); document.documentElement.style.removeProperty('--kb'); }; }, []);
}

function Chat() {
  const app = useApp(); const { account, features, prefs } = app; const [q] = useSearchParams(); const nav = useNavigate(); const conversations = useAll('conversation'); const [blank] = useState<string>(uid); const [made, setMade] = useState<string | null>(null);
  const recent = useMemo(() => [...(conversations ?? [])].sort((a, b) => b.updatedAt - a.updatedAt), [conversations]); const latest = recent[0] && Date.now() - recent[0].updatedAt < FRESH ? recent[0].id : null; const conv = q.get('c') ?? (q.get('new') ? (made ?? blank) : (latest ?? made ?? blank));
  const env = useMemo<Env>(() => ({ conv, prefs, library: app.library, ex: app.ex, aliases: app.aliases, catalog: app.catalog, profile: app.profile ?? { ...DEFAULT_PROFILE, id: 'profile' } }), [conv, prefs, app.library, app.ex, app.aliases, app.catalog, app.profile]);
  const all = useByA('message', conv); const pending = useLiveQuery(async () => (await getKv<Pending>(pendingKey(conv))) ?? null, [conv]); const messages = useMemo(() => (all ?? []).filter((m) => m.role !== 'tool').sort((a, b) => a.at - b.at), [all]); const last = messages.at(-1);
  const [list, setList] = useState(false), [run, setRun] = useState<{ conv: string; p: Progress | null } | null>(null); const stop = useRef<AbortController | null>(null); const off: Ai['off'] = !features.ai ? 'unavailable' : !account ? 'signed_out' : !prefs.aiConsent ? 'consent' : null;
  useEffect(() => { document.title = `${t('מאמן', 'Coach')} · ${t('מיתר', 'Meitar')}`; void pruneOps(); return () => stop.current?.abort(); }, []);
  const busy = !!run; const work = useCallback(async (f: (ai: Ai) => Promise<void>) => {
    if (stop.current) return; const c = new AbortController(); stop.current = c; setRun({ conv, p: null }); try { await f({ off, signal: c.signal, on: (p) => setRun({ conv, p }) }); } catch { toast(t('זה לא נשמר. אפשר לנסות שוב.', 'That was not saved. Try again.')); } finally { stop.current = null; setRun(null); }
  }, [conv, off]);
  const ask = (text: string, id: string = uid(), force = false) => work((ai) => send(text, id, env, ai, force)); const pickAi = (ref: string, replyId: string) => work((ai) => retry(ref || replyId.replace(/-r$/, ''), env, ai));

  const pick = (s: Suggestion) => void (s.cmd ? work(() => command(s.label, s.cmd!, uid(), env)) : ask(s.label));

  /* Stay at the newest message unless the reader scrolled up. Our own scrolling only ever goes down. */
  const near = useRef(true); const [away, setAway] = useState(false); const down = (smooth = true) => { window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' }); };
  useEffect(() => { let y = scrollY; const f = () => { const at = document.documentElement.scrollHeight - scrollY - innerHeight < 120; if (at) near.current = true; else if (scrollY < y) near.current = false; y = scrollY; setAway(!near.current); }; addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  useLayoutEffect(() => { if (messages.length) { near.current = true; down(false); } else scrollTo(0, 0); }, [conv, messages.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (near.current || last?.role === 'user') down(); }, [last?.id, last?.role, run?.p?.text, pending?.id]);
  // Suggestions and cards load a moment after the answer. Opening details later must not move the page.
  const settle = useRef(0), body = useRef<HTMLElement>(null); useEffect(() => { settle.current = Date.now() + 900; }, [last?.id, conv, busy]);
  useEffect(() => { const e = body.current; if (!e) return; const o = new ResizeObserver(() => { if (near.current && Date.now() < settle.current && e.querySelector('.mine')) down(false); }); o.observe(e); return () => o.disconnect(); }, []);
  useKeyboard();

  const fresh = () => { stop.current?.abort(); setMade(uid()); setList(false); nav('/coach?new=1', { replace: true }); };
  const loading = all === undefined || conversations === undefined;
  return <main className="page coach" ref={body}><header><h1 className="grow">{t('מאמן', 'Coach')}</h1><div className="row tight"><button className="icon-btn" aria-label={t('מה המאמן יודע עליי', 'What the coach knows')} onClick={() => nav('/coach?view=about')}><UserRound size={22} /></button>{recent.length > 0 && <button className="icon-btn" aria-label={t('שיחות קודמות', 'Past conversations')} onClick={() => setList(true)}><MessagesSquare size={22} /></button>}{messages.length > 0 && <button className="icon-btn" aria-label={t('שיחה חדשה', 'New conversation')} onClick={fresh}><SquarePen size={22} /></button>}</div></header>
    {loading ? <div aria-busy="true" /> : <>{!messages.length && !busy && <Hero env={env} onPick={pick} aiOff={off} />}
      <div className="thread">{messages.map((m) => { const [text, details] = split(m.text); return m.role === 'user' ? <div key={m.id} className="mine" dir="auto">{m.text}</div> : <article key={m.id} className="talk"><Text>{text}</Text>{details && !m.chips.some((c) => c.kind === 'scan') && <Details>{details}</Details>}<Chips chips={m.chips} env={env} aiReady={!off} onAi={(ref) => void pickAi(ref, m.id)} />
        {pending?.id === m.id && !busy && pending.options.length > 0 && <div className="opts" role="group" aria-label={t('תשובות אפשריות', 'Possible answers')}>{pending.options.map((o, i) => <button key={o.label} className={i === 0 ? 'opt first' : 'opt'} onClick={() => void work(() => choose(m.id, i, env))}><Text>{o.label}</Text></button>)}</div>}
        {m === last && details && m.via === 'device' && !off && !busy && !pending && <button className="quiet" onClick={() => { const u = messages.at(-2); if (u) void ask(u.text, uid(), true); }}>{t('להעמיק עם AI', 'Go deeper with AI')}</button>}</article>; })}
        {run && run.conv === conv && (run.p?.text ? <article className="talk"><Text>{run.p.text}</Text>{run.p.tool && <p className="status">{working(run.p.tool)}</p>}</article> : run.p ? <p className="status">{working(run.p.tool)}</p> : last?.role === 'user' ? <Wait /> : null)}</div>
      {!busy && last?.role === 'assistant' && pending === null && <Quick env={env} onPick={pick} />}</>}
    <p className="sr" role="status" aria-live="polite">{busy ? '' : last?.role === 'assistant' ? split(last.text)[0].replace(/\*\*/g, '') : ''}</p>
    <Composer busy={busy} streaming={!!run?.p || (busy && last?.role === 'user')} onSend={(text, id) => void ask(text, id)} onStop={() => stop.current?.abort()} away={away && messages.length > 0} onDown={() => down()} active={!loading} />
    <Sheet open={list} onClose={() => setList(false)} title={t('שיחות', 'Conversations')}><button className="btn primary block" onClick={fresh}><SquarePen size={18} aria-hidden />{t('שיחה חדשה', 'New conversation')}</button><div className="list">{recent.map((c) => <div key={c.id} className="convo"><button className="grow" aria-current={c.id === conv || undefined} onClick={() => { stop.current?.abort(); setList(false); nav(`/coach?c=${encodeURIComponent(c.id)}`, { replace: true }); }}><span className="trunc" dir="auto">{c.title}</span><span className="cap">{ago(daysBetween(toDate(c.updatedAt), toDate(Date.now())))}</span></button><button className="icon-btn" aria-label={t(`למחוק את ״${c.title}״`, `Delete “${c.title}”`)} onClick={() => { if (c.id === conv) { stop.current?.abort(); setMade(uid()); nav('/coach?new=1', { replace: true }); } void deleteConversation(c.id).then((undo) => toast(t('השיחה נמחקה', 'Conversation deleted'), undo)); setList(false); }}><Trash2 size={18} /></button></div>)}</div></Sheet>
  </main>;
}
/** "Thinking" appears only when an answer takes long enough to notice. */
export function Wait() { const [on, set] = useState(false); useEffect(() => { const x = setTimeout(() => set(true), 250); return () => clearTimeout(x); }, []); return on ? <p className="status">{working(null)}</p> : null; }
export function Details({ children }: { children: string }) { const [open, set] = useState(false); return <div className="more"><button className="quiet" aria-expanded={open} onClick={() => set(!open)}>{open ? t('פחות', 'Less') : t('פירוט', 'Details')}<ChevronDown size={15} aria-hidden /></button>{open && <div className="body"><Text>{children}</Text></div>}</div>; }

/** What fits this moment, under the last answer. */
function Quick({ env, onPick }: { env: Env; onPick: (s: Suggestion) => void }) { const s = useLiveQuery(() => suggest(env), [env]); return s?.items.length ? <div className="opts soft" role="group" aria-label={t('הצעות', 'Suggestions')}>{s.items.slice(0, 3).map((x) => <button key={x.label} className="opt" onClick={() => onPick(x)}>{x.label}</button>)}</div> : null; }
function Hero({ env, onPick, aiOff }: { env: Env; onPick: (s: Suggestion) => void; aiOff: Ai['off'] }) {
  const s = useLiveQuery(() => suggest(env), [env]); const nav = useNavigate(); if (!s) return <div className="hero" aria-busy="true" />;
  return <section className="hero">{s.eyebrow && <p className="eyebrow">{s.eyebrow}</p>}<div className="say"><Text>{s.title}</Text></div>{s.sub && <div className="sub"><Text>{s.sub}</Text></div>}
    <div className="opts">{s.items.map((x) => <button key={x.label} className="opt" onClick={() => onPick(x)}>{x.label}</button>)}</div>
    {aiOff === 'consent' && <button className="quiet" onClick={() => nav('/settings/ai')}>{t('להפעיל AI לשאלות פתוחות', 'Turn on AI for open questions')}</button>}</section>;
}

export function Composer({ busy, streaming, onSend, onStop, away, onDown, active }: { busy: boolean; streaming: boolean; onSend: (text: string, id: string) => void; onStop: () => void; away: boolean; onDown: () => void; active: boolean }) {
  const [text, setText] = useState(''); const id = useRef<string>(uid()), box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const e = box.current; if (e) { e.style.height = 'auto'; e.style.height = `${Math.min(e.scrollHeight, 132)}px`; } }, [text]);
  // The draft keeps its id until it is gone, so a double tap sends the same message once.
  const go = () => { if (busy || !text.trim() || !active) return; onSend(text, id.current); id.current = uid(); setText(''); box.current?.focus({ preventScroll: true }); };
  return <>{away && <button className="to-end" aria-label={t('להודעה האחרונה', 'Latest message')} onClick={onDown}><ArrowDown size={20} /></button>}
    <form className="composer" onSubmit={(e) => { e.preventDefault(); go(); }}><textarea ref={box} rows={1} dir={text ? 'auto' : undefined} value={text} maxLength={4000} enterKeyHint="send" aria-label={t('הודעה למאמן', 'Message to the coach')} placeholder={t('115 ל־5, או שאלה', '115 for 5, or a question')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }} />
      {busy && streaming && !text.trim() ? <button type="button" className="send" aria-label={t('לעצור', 'Stop')} onClick={onStop}><Square size={16} fill="currentColor" /></button> : <button type="submit" className="send" aria-label={t('לשלוח', 'Send')} disabled={!text.trim() || busy}><ArrowUp size={22} strokeWidth={2.4} /></button>}</form></>;
}
