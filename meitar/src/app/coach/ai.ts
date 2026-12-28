/** Client for the AI layer. Protocol: src/worker/ai.ts. */
import type { ChatMessage, WithId } from '../../shared/model';
import type { NewStudy } from '../../shared/research';
import type { ScienceSource } from '../../shared/science';
import { ApiError, api } from '../lib/api';
import { byA, db, getKv, setKv, write } from '../lib/db';
import { getLang, t } from '../lib/i18n';
import { foundStudies, loadSources } from '../lib/science';
import { type Chip, chip } from './brain';
import { DETAILS, buildContext, fingerprint } from './context';
import { atomic } from './ops';
import type { Env } from './state';
import { type Turn, runTool } from './tools';

type Block = { type: string; id?: string; name?: string; input?: unknown; text?: string; tool_use_id?: string; [k: string]: unknown };
interface Raw { role: 'user' | 'assistant'; content: string | Block[] }
interface Done { input: Raw; content: Block[]; stop_reason: string }
export class AiError extends Error { constructor(readonly code: string) { super(code); } }
/** The server allows about six calls per question. */
export const MAX_CALLS = 6;
const SILENCE = 60_000, MAX_MESSAGES = 80, MAX_BYTES = 190 * 1024;

export async function* events(body: ReadableStream<Uint8Array>, silence = SILENCE): AsyncGenerator<{ event: string; data: string }> {
  const reader = body.getReader(), text = new TextDecoder(); let buf = '';
  try {
    for (;;) {
      let timer: ReturnType<typeof setTimeout> | undefined; const quiet = new Promise<never>((_, no) => { timer = setTimeout(() => no(new AiError('ai_timeout')), silence); });
      const { done, value } = await Promise.race([reader.read(), quiet]).finally(() => clearTimeout(timer)); buf += done ? text.decode() : text.decode(value, { stream: true }); buf = buf.replace(/\r\n/g, '\n');
      for (let i = buf.indexOf('\n\n'); i >= 0; i = buf.indexOf('\n\n')) { const block = buf.slice(0, i); buf = buf.slice(i + 2); let event = 'message'; const data: string[] = []; for (const l of block.split('\n')) { if (l.startsWith('event:')) event = l.slice(6).trim(); else if (l.startsWith('data:')) data.push(l.slice(5).replace(/^ /, '')); } if (data.length) yield { event, data: data.join('\n') }; }
      if (done) return;
    }
  } finally { void reader.cancel().catch(() => {}); }
}
async function call(messages: Raw[], context: string, signal: AbortSignal, onText: (d: string) => void): Promise<Done> {
  let res: Response; try { res = await api<Response>('/ai/coach', { raw: true, signal, body: { messages, context, lang: getLang() } }); } catch (e) { if (signal.aborted) throw new AiError('cancelled'); throw new AiError(e instanceof ApiError ? e.code : 'ai_failed'); }
  if (!res.body) throw new AiError('ai_failed');
  try {
    for await (const { event, data } of events(res.body)) {
      const x = JSON.parse(data) as Record<string, unknown>; if (event === 'text' && typeof x.delta === 'string') onText(x.delta); else if (event === 'error') throw new AiError(String(x.code));
      else if (event === 'done') { if (!Array.isArray(x.content) || !x.input || typeof x.stop_reason !== 'string') throw new AiError('ai_failed'); return x as unknown as Done; }
    }
  } catch (e) { if (signal.aborted) throw new AiError('cancelled'); throw e instanceof AiError ? e : new AiError(e instanceof SyntaxError ? 'ai_failed' : 'ai_interrupted'); }
  throw new AiError(signal.aborted ? 'cancelled' : 'ai_interrupted');
}

const isRaw = (r: unknown): r is Raw => !!r && typeof r === 'object' && 'role' in r && 'content' in r;
/** Exactly what was stored, in order. Only whole turns are ever stored, so a tool call always has its result. */
export const history = (messages: WithId<ChatMessage>[]): Raw[] => messages.flatMap((m) => (isRaw(m.raw) ? [m.raw] : []));
const canon = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)) ?? '';
const hash = (s: string) => { let a = 0x811c9dc5, b = 0x1b873593; for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 0x01000193); b = Math.imul(b ^ s.charCodeAt(i), 0x5bd1e995); } return (a >>> 0).toString(16) + (b >>> 0).toString(16); };

/** Once a topic is switched off, what the AI already read about it is not sent again: the AI starts afresh from this question. */
async function shareable(env: Env, messages: WithId<ChatMessage>[], at: number) {
  const k = `coach.share:${env.conv}`; const now = env.prefs.aiShare, was = await getKv<{ share: typeof now; from: number }>(k);
  const narrowed = !!was && (Object.keys(now) as (keyof typeof now)[]).some((x) => was.share[x] && !now[x]); const from = narrowed ? at : was?.from ?? 0;
  await setKv(k, { share: now, from }); return messages.filter((m) => m.at >= from);
}

/** A study may only be named if it is in the vetted library. Anything else is pointed out to the reader. */
export function checkCitations(text: string, sources: ScienceSource[]): { known: ScienceSource[]; unknown: string[] } {
  const known = new Map<string, ScienceSource>(), unknown = new Set<string>(); const low = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const m of text.matchAll(/([A-Z\u00c0-\u017f][\p{L}'’-]+)(?:\s+(?:et al\.?|ואחרים|ועמיתיו|ועמיתים|and colleagues|(?:&|and|ו-?)\s*[A-Z][\p{L}'’-]+))?,?\s*\(?((?:19|20)\d{2})\)?/gu)) {
    if (/^(?:In|Since|From|Until|By|January|February|March|April|May|June|July|August|September|October|November|December|Week|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/.test(m[1]!)) continue;
    const s = sources.find((x) => String(x.year) === m[2] && low(x.authors).includes(low(m[1]!))); if (s) known.set(s.id, s); else unknown.add(`${m[1]} ${m[2]}`);
  }
  for (const m of text.matchAll(/\b10\.\d{4,9}\/[^\s)\],;]+|PMID:?\s*(\d{5,9})/gi)) { const s = sources.find((x) => (m[1] ? x.pmid === m[1] : x.doi?.toLowerCase() === m[0].replace(/\.$/, '').toLowerCase())); if (s) known.set(s.id, s); else unknown.add(m[0]); }
  return { known: [...known.values()], unknown: [...unknown] };
}

/** Citations outside the library that a live search on this device really returned. They stay marked as unreviewed. */
export function checkNew(cited: string[], found: NewStudy[]): { known: NewStudy[]; unknown: string[] } {
  const known = new Map<string, NewStudy>(); const low = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const unknown = cited.filter((c) => {
    const id = /^PMID:?\s*(\d+)$/i.exec(c)?.[1], by = /^(.+) (\d{4})$/.exec(c); const doi = c.replace(/\.$/, '').toLowerCase();
    const s = found.find((x) => (id ? x.pmid === id : c.startsWith('10.') ? x.doi?.toLowerCase() === doi : !!by && String(x.year) === by[2] && low(x.authors).includes(low(by[1]!)))); if (s) known.set(s.pmid, s); return !s;
  });
  return { known: [...known.values()], unknown };
}

export const errorText = (code: string): string => {
  switch (code) {
    case 'offline': return t('אין חיבור כרגע. רישום ושאלות על הנתונים שלך עובדים גם בלי אינטרנט.', 'No connection right now. Logging and questions about your data still work offline.');
    case 'ai_limit': return t('נגמרו שאלות ה-AI להיום. רישום ושאלות על הנתונים שלך ממשיכים לעבוד.', 'Today’s AI questions are used up. Logging and questions about your data keep working.');
    case 'ai_budget': return t('מכסת ה-AI החודשית של השירות נגמרה. רישום ושאלות על הנתונים שלך ממשיכים לעבוד.', 'The service’s monthly AI budget is used up. Logging and questions about your data keep working.');
    case 'ai_user_budget': return t('החלק שלך במכסת ה-AI החודשית נגמר. רישום ושאלות על הנתונים שלך ממשיכים לעבוד.', 'Your share of this month’s AI budget is used up. Logging and questions about your data keep working.');
    case 'rate_limited': return t('יותר מדי שאלות ברצף. אפשר לנסות שוב בעוד דקה.', 'Too many questions in a row. Try again in a minute.');
    case 'ai_timeout': return t('התשובה לקחה יותר מדי זמן. אפשר לנסות שוב.', 'The answer took too long. You can try again.');
    case 'ai_busy': return t('שירות ה-AI עמוס. אפשר לנסות שוב עוד מעט.', 'The AI service is busy. Try again shortly.');
    case 'ai_unavailable': return t('ה-AI לא זמין בשרת הזה. רישום ושאלות על הנתונים שלך עובדים כרגיל.', 'AI isn’t available on this server. Logging and questions about your data work as usual.');
    case 'unauthorized': case 'http_401': return t('צריך להתחבר מחדש כדי להשתמש ב-AI.', 'Sign in again to use the AI.');
    case 'cancelled': return t('נעצר.', 'Stopped.');
    case 'too_long': case 'ai_bad_request': return t('השיחה הזו ארוכה מדי ל-AI. בשיחה חדשה אפשר להמשיך.', 'This conversation is too long for the AI. A new one can pick up from here.');
    case 'refusal': return t('על זה ה-AI לא יכול לענות. אפשר לנסח אחרת, או לפנות לאיש מקצוע אם זה עניין רפואי.', 'The AI can’t answer that one. Try another wording, or ask a professional if it is medical.');
    default: return t('התשובה נקטעה. אפשר לנסות שוב.', 'The answer was cut off. You can try again.');
  }
};
const RETRY = new Set(['offline', 'rate_limited', 'ai_timeout', 'ai_busy', 'cancelled', 'ai_interrupted', 'ai_truncated', 'ai_failed']);

export interface Progress { text: string; tool: string | null }
/**
 * Answers one user message that is already saved. Raw messages are stored together at the end of the whole turn, so a
 * failure in the middle leaves the history valid; what tools recorded stays, is shown, and is not written again on retry.
 */
export async function answerWithAi(messageId: string, env: Env, signal: AbortSignal, on: (p: Progress) => void): Promise<void> {
  const base = db(); const same = () => { if (db() !== base) throw new AiError('cancelled'); };
  const messages = (await byA('message', env.conv)).sort((a, b) => a.at - b.at); const q = messages.find((m) => m.id === messageId); if (!q || messages.some((m) => m.id === `${messageId}-r`)) return;
  const before = history(await shareable(env, messages, q.at)); const turn: Turn = { env, said: messages.filter((m) => m.role === 'user' && m.at <= q.at).slice(-6).map((m) => m.text), chips: [], foods: new Map() };
  const reply = (text: string, raw: Raw | null, chips: Chip[], at = Date.now()) => ({ type: 'message' as const, id: `${messageId}-r`, data: { conversationId: env.conv, at: Math.max(at, q.at + 1), role: 'assistant' as const, text: text.slice(0, 20_000), raw, via: raw ? 'ai' as const : 'device' as const, chips: chips.slice(0, 30) } });
  try {
    const context = await buildContext(env, messages.filter((m) => m.id !== messageId)); const key = `coach.ctx:${env.conv}`, print = hash(fingerprint(context)); const fresh = !before.length || (await getKv<string>(key)) !== print;
    const log: { raw: Raw; text: string }[] = []; let next: Raw = { role: 'user', content: q.text }; const results = new Map<string, Block>(), counts = new Map<string, number>(); let shown = '';
    for (let n = 0; ; n++) {
      const list = [...before, ...log.map((x) => x.raw), next]; if (list.length > MAX_MESSAGES || new TextEncoder().encode(JSON.stringify(list)).length > MAX_BYTES) throw new AiError('too_long');
      let part = ''; const done = await call(list, n === 0 && fresh ? context : '', signal, (d) => { part += d; on({ text: shown ? `${shown}\n\n${part}` : part, tool: null }); }); same();
      if (done.stop_reason === 'refusal') throw new AiError('refusal');
      const said = done.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('').trim(); if (said) shown = shown ? `${shown}\n\n${said}` : said;
      log.push({ raw: done.input, text: '' }, { raw: { role: 'assistant', content: done.content }, text: said });
      const calls = done.stop_reason === 'tool_use' ? done.content.filter((b) => b.type === 'tool_use') : [];
      if (!calls.length) {
        const cut = done.stop_reason === 'max_tokens' ? `\n\n${t('(התשובה קוצרה)', '(cut short)')}` : ''; const c = checkCitations(shown, await loadSources()); const n2 = checkNew(c.unknown, await foundStudies()); c.unknown = n2.unknown; const warn = c.unknown.length ? `${DETAILS}${t(`לא נמצא במאגר המקורות המאומת: ${c.unknown.join(', ')}. לא כדאי להסתמך על האזכור הזה.`, `Not in the vetted library: ${c.unknown.join(', ')}. Don’t rely on that citation.`)}` : '';
        const chips = [...turn.chips, ...c.known.map((s) => chip('src', s.id, `${s.authors.split(',')[0]} ${s.year}`)), ...n2.known.map((s) => chip('go', `/science/pubmed-${s.pmid}`, t(`${s.authors.split(',')[0]} ${s.year}, מחקר חדש שלא נבדק`, `${s.authors.split(',')[0]} ${s.year}, new and unreviewed`)))]; same();
        await atomic(async () => {
          // Ordered by time: question, then each tool round, then the answer.
          const { id: _id, ...user } = q; const out: Parameters<typeof write>[0] = [{ type: 'message', id: q.id, data: { ...user, raw: log[0]!.raw, via: 'ai' } }]; const last = log.length - 1; const end = Date.now();
          log.slice(1, last).forEach((x, i) => out.push({ type: 'message', id: `${messageId}-t${i}`, data: { conversationId: env.conv, at: q.at + 1 + i, role: 'tool', text: '', raw: x.raw, via: 'ai', chips: [] } }));
          out.push(reply(shown ? shown + cut + warn : t('אין לי תשובה טובה לזה.', 'I don’t have a good answer to that.'), log[last]!.raw, chips, Math.max(end, q.at + 1 + last))); await write(out); await setKv(key, print);
        });
        return;
      }
      if (n + 1 >= MAX_CALLS) throw new AiError('ai_interrupted');
      const out: Block[] = [];
      for (const b of calls) {
        const id = String(b.id); if (out.some((x) => x.tool_use_id === id)) continue; same(); if (signal.aborted) throw new AiError('cancelled');
        let r = results.get(id);
        if (!r) {
          on({ text: shown, tool: b.name ?? '' });
          if (n + 2 >= MAX_CALLS) r = { type: 'tool_result', tool_use_id: id, content: 'Tool limit reached for this question. Answer now with what you have.', is_error: true };
          else {
            // Counting identical calls lets "two sets of 5" be two sets, while a retry of the same message lands on the same ids.
            const call = `${b.name}|${canon(b.input)}`; const k = counts.get(call) ?? 0; counts.set(call, k + 1); const x = await runTool(String(b.name), b.input, `${messageId}.${hash(call)}.${k}`, turn); r = { type: 'tool_result', tool_use_id: id, content: x.content, ...(x.error ? { is_error: true } : {}) };
          }
          results.set(id, r);
        }
        out.push(r);
      }
      next = { role: 'user', content: out };
    }
  } catch (e) {
    if (db() !== base) return; const code = e instanceof AiError ? e.code : 'ai_failed'; const kept = turn.chips.length ? ` ${t('מה שכבר נרשם נשמר.', 'What was already recorded is saved.')}` : '';
    const more = code === 'too_long' || code === 'ai_bad_request' ? [chip('go', '/coach?new=1', t('שיחה חדשה', 'New conversation'))] : RETRY.has(code) ? [chip('ai', messageId, t('לנסות שוב', 'Try again'))] : []; await write([reply(errorText(code) + kept, null, [...turn.chips, ...more])]);
  }
}
