/** Hybrid logical clock: `ms(13)-counter(4)-device(8)`, ordered by plain string comparison. */
export function nextHlc(last: string | null, device: string, now = Date.now()): string {
  const lastMs = last ? Number(last.slice(0, 13)) : 0;
  const lastC = last ? Number(last.slice(14, 18)) : 0;
  let ms = Math.max(now, lastMs);
  let c = ms === lastMs ? lastC + 1 : 0;
  if (c > 9999) { ms += 1; c = 0; }
  return `${String(ms).padStart(13, '0')}-${String(c).padStart(4, '0')}-${device}`;
}
export const newDeviceId = () => {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
};
