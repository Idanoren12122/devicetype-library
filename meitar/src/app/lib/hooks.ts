import { useEffect, useState, useSyncExternalStore } from 'react';
import { addDays, fromDate, toDate } from '../../shared/engine/util';
import { syncStore } from './sync';
export const useSync = () => useSyncExternalStore(syncStore.subscribe, syncStore.get);
/** The local date. Moves on by itself at midnight and when the app comes back to the front. */
export function useToday() {
  const [day, setDay] = useState(() => toDate(Date.now()));
  useEffect(() => {
    const check = () => setDay(toDate(Date.now())); const wait = setTimeout(check, Math.max(1000, fromDate(addDays(day, 1)) - Date.now() + 500));
    document.addEventListener('visibilitychange', check); return () => { clearTimeout(wait); document.removeEventListener('visibilitychange', check); };
  }, [day]);
  return day;
}
