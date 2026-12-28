/**
 * `npm run build:private` makes a copy for one person to try, with no server and no address of its own: it lives in a
 * folder, keeps its route in memory and never calls an API. Everything it needs a server for says so.
 */
export const PRIVATE = import.meta.env.MODE === 'private';
export const asset = (path: string) => (PRIVATE ? `.${path}` : path);
/** Starts over from the first screen. */
export const restart = () => { if (PRIVATE) location.reload(); else location.assign('/'); };
interface Downloads { save: (f: { filename: string; data: Blob }) => Promise<unknown> }
type Host = { claude?: { use?: (name: 'downloads') => Promise<Downloads | null> } };
/** A page inside another app cannot start a download by itself; the host asks the person first. */
export async function hostSave(blob: Blob, name: string): Promise<boolean> {
  const d = await (window as Host).claude?.use?.('downloads'); if (!d) return false;
  await d.save({ filename: name, data: blob }); return true;
}
