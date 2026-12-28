import { openAccount } from './db';
import { PRIVATE } from './host';

export class ApiError extends Error { constructor(readonly status: number, readonly code: string, message: string, readonly retryAfter: number | null = null) { super(message); } }
export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal; raw?: boolean; account?: string | null } = {}): Promise<T> {
  // The server refuses when the browser's session belongs to someone other than the person whose data is open here.
  let res: Response; const who = init.account === undefined ? openAccount() : init.account;
  if (PRIVATE) throw new ApiError(0, 'offline', 'No server in this copy.');
  try {
    res = await fetch(`/api${path}`, { method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), credentials: 'same-origin', signal: init.signal ?? AbortSignal.timeout(30000),
      headers: { 'X-Meitar': '1', ...(who ? { 'X-Meitar-Account': who } : {}), ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  } catch (e) { throw new ApiError(0, 'offline', String(e)); }
  if (!res.ok) { let code = `http_${res.status}`, msg = res.statusText; try { const j = await res.json(); code = j.error?.code ?? code; msg = j.error?.message ?? msg; } catch { /* non-JSON error page */ } throw new ApiError(res.status, code, msg, Number(res.headers.get('Retry-After')) || null); }
  if (init.raw) return res as unknown as T;
  return (res.status === 204 ? undefined : await res.json()) as T;
}
const enc = new TextEncoder();
/** The password never leaves the device; only this stretched key does. */
export async function deriveKey(secret: string, username: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt: enc.encode(`meitar|${username.trim().toLowerCase()}`) }, k, 256);
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
}
/** 100+ bits, no ambiguous characters. */
export function newRecoveryCode() { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; const out: string[] = []; while (out.length < 24) { const [x] = crypto.getRandomValues(new Uint8Array(1)); if (x! < 248) out.push(a[x! % 31]!); } return out.join('').match(/.{4}/g)!.join('-'); }
export const cleanRecovery = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
