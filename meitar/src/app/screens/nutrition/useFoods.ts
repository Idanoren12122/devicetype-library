import { useEffect, useMemo, useState } from 'react';
import { useAll } from '../../lib/app';
import type { Indexed } from '../../../shared/food/match';
import { type FoodRef } from '../../../shared/food/calc';
import { foodTable, indexOwn, saveFood, type Table } from '../../lib/foods';

/** Own foods and the Israeli table, ready to search. `failed` only when the table could not be read and is not cached. */
export function useFoods() {
  const foods = useAll('food'); const [table, setTable] = useState<Table | null>(null); const [failed, setFailed] = useState(false); const [n, setN] = useState(0);
  useEffect(() => { let on = true; setFailed(false); foodTable().then((x) => { if (on) setTable(x); }, () => { if (on) setFailed(true); }); return () => { on = false; }; }, [n]);
  const own = useMemo(() => indexOwn(foods ?? []), [foods]); const index = useMemo<Indexed[]>(() => [...own, ...(table?.index ?? [])], [own, table]);
  return { foods: foods ?? [], own, table, index, failed, retry: () => setN((x) => x + 1) };
}
export type Foods = ReturnType<typeof useFoods>;
/** Online products are kept once used, so they can be found again without a connection. */
export const remember = async (f: FoodRef) => { if (f.source === 'off' || f.source === 'usda' || f.source === 'user') await saveFood(f, { usedAt: Date.now() }); };
