/** Conversations: saving messages, answering on the device first, and handing the rest to the AI. */
import type { ChatMessage } from '../../shared/model';
import { get, getKv, patch, put, remove, setKv } from '../lib/db';
import { t } from '../lib/i18n';
import { uid } from '../lib/training';
import { answerWithAi, type Progress } from './ai';
import { type Cmd, type Reply, chip, claimPending, device, exec, help, setPending } from './brain';
import { DETAILS } from './context';
import { pendingKey } from './ops';
import { researchQuery } from '../../shared/research';
import type { Env } from './state';

export interface Ai { /** null = ready; otherwise why the AI layer is off. */ off: 'signed_out' | 'consent' | 'unavailable' | null; signal: AbortSignal; on: (p: Progress) => void }
const failed = (): Reply => ({ text: t('זה לא נשמר. אפשר לנסות שוב.', 'That was not saved. Try again.') });
let clock = 0; const tick = () => (clock = Math.max(Date.now(), clock + 1));

async function say(conv: string, id: string, m: Partial<ChatMessage> & Pick<ChatMessage, 'role' | 'text'>) {
  const at = tick(); const c = await get('conversation', conv); await put('message', id, { conversationId: conv, at, raw: null, via: 'device', chips: [], ...m });
  if (c) await patch('conversation', conv, { updatedAt: at }); else await put('conversation', conv, { title: m.text.slice(0, 60), createdAt: at, updatedAt: at });
}
async function answer(conv: string, id: string, r: Reply) {
  await say(conv, id, { role: 'assistant', text: (r.details ? r.text + DETAILS + r.details : r.text).slice(0, 20_000), chips: (r.chips ?? []).slice(0, 30) });
  await setPending(conv, r.ask && r.ask.options.length + (r.ask.cmd ? 1 : 0) ? { ...r.ask, id } : null);
}
const notUnderstood = (off: Ai['off'], text: string): Reply => {
  // A question about research has somewhere to go also without AI.
  if (/מחקר|ראיות|\b(?:stud(?:y|ies)|research|evidence)\b/i.test(text)) { const q = researchQuery(text) ?? ''; return { text: t('אפשר לחפש את זה במאגר המחקרים, ואם אין שם, גם ב-PubMed.', 'You can look that up in the study library and, if it isn’t there, on PubMed.'), chips: [chip('go', `/science?q=${encodeURIComponent(q)}`, t('לחיפוש מחקרים', 'Search studies'))] }; }
  const h = help().text; if (off === 'consent') return { text: t('את זה המאמן במכשיר לא יודע לענות. אפשר להפעיל AI לשאלות פתוחות, או לכתוב אחרת.', 'The on-device coach can’t answer that. Turn on AI for open questions, or word it differently.'), details: h, chips: [chip('go', '/settings/ai', t('הגדרות AI', 'AI settings'))] };
  if (off === 'signed_out') return { text: t('את זה המאמן במכשיר לא יודע לענות. שאלות פתוחות דורשות חשבון והפעלת AI.', 'The on-device coach can’t answer that. Open questions need an account with AI turned on.'), details: h, chips: [chip('go', '/login', t('התחברות', 'Sign in'))] };
  return { text: t('לא הבנתי. אפשר לכתוב אחרת, למשל:', 'I didn’t get that. Try another wording, for example:') + h.slice(h.indexOf('\n')) };
};
const inFlight = new Set<string>();
/** `id` comes from the composer, so sending the same draft twice is one message, one answer and one write. */
export async function send(text: string, id: string, env: Env, ai: Ai, forceAi = false): Promise<void> {
  if (inFlight.has(id) || !text.trim()) return; inFlight.add(id);
  try {
    if (await get('message', `${id}-r`)) return; if (!(await get('message', id))) await say(env.conv, id, { role: 'user', text: text.trim().slice(0, 4000) });
    if (!forceAi) { const r = await device(text, id, env).catch(() => failed()); if (r) return await answer(env.conv, `${id}-r`, r); }
    if (ai.off) return await answer(env.conv, `${id}-r`, notUnderstood(ai.off, text)); if (!navigator.onLine) return await answer(env.conv, `${id}-r`, { text: t('אין חיבור, ואת זה המאמן במכשיר לא יודע לענות. רישום ושאלות על הנתונים שלך עובדים.', 'You’re offline and the on-device coach can’t answer that. Logging and questions about your data work.'), chips: [chip('ai', id, t('לנסות שוב', 'Try again'))] });
    await setPending(env.conv, null); await answerWithAi(id, env, ai.signal, ai.on); await patch('conversation', env.conv, { updatedAt: tick() });
  } finally { inFlight.delete(id); }
}
/** Runs the same question again. Whatever its tools already recorded keeps its ids, so nothing is written twice. */
export async function retry(id: string, env: Env, ai: Ai) { const m = await get('message', id); if (!m || inFlight.has(id)) return; await remove('message', `${id}-r`); await send(m.text, id, env, ai, true); }
/** A tap on an offered answer. The question can be answered once. */
export async function choose(pendingId: string, option: number, env: Env) {
  const saved = await getKv(pendingKey(env.conv)); const o = await claimPending(env.conv, pendingId, option); if (!o) return; const id = uid();
  await say(env.conv, id, { role: 'user', text: o.label }); const r = await exec(o.cmd, id, env).catch(() => null); await answer(env.conv, `${id}-r`, r ?? failed()); if (!r) await setKv(pendingKey(env.conv), saved);
}
/** A suggestion button with a ready command. */
export async function command(label: string, cmd: Cmd, id: string, env: Env) { if (inFlight.has(id)) return; inFlight.add(id); try { if (await get('message', id)) return; await say(env.conv, id, { role: 'user', text: label }); await answer(env.conv, `${id}-r`, await exec(cmd, id, env).catch(() => failed())); } finally { inFlight.delete(id); } }
