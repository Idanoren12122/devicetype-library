import { api } from './api';
/** Error reports carry the shape of a failure, never content: quoted text, numbers and non-Latin words are removed. */
export const scrub = (s: string) => s.replace(/(["'`“”]).*?\1/g, '…').replace(/[\u0590-\u05ff]+/g, '…').replace(/\d+/g, '#').slice(0, 160);
let sent = 0;
export function report(e: unknown, where: string) { if (sent++ > 5 || !navigator.onLine) return; const x = e instanceof Error ? e : new Error(String(e)); void api('/errors', { body: { name: x.name.slice(0, 60), message: x.name === 'ZodError' ? 'invalid data' : scrub(x.message), version: __APP_VERSION__, where: where.replace(/[0-9a-f-]{16,}/g, ':id').slice(0, 80) } }).catch(() => {}); }
export function watchErrors() { addEventListener('error', (e) => report(e.error ?? e.message, location.pathname)); addEventListener('unhandledrejection', (e) => report(e.reason, location.pathname)); }
