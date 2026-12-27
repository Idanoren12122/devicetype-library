export interface Quiet { on: boolean; from: string; to: string }
const minutes = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };
/** Local wall-clock time; the range may cross midnight. The end itself is no longer quiet. */
export function inQuiet(at: number, q: Quiet | undefined): boolean {
  if (!q?.on) return false; const d = new Date(at); const n = d.getHours() * 60 + d.getMinutes(); const a = minutes(q.from), b = minutes(q.to);
  return a === b ? false : a < b ? n >= a && n < b : n >= a || n < b;
}
