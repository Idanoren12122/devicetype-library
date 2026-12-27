import { Link, useNavigate } from 'react-router';
import { BookOpen, Plus } from 'lucide-react';
import { recipeItem } from '../../../shared/food/calc';
import { useAll } from '../../lib/app';
import { num, t } from '../../lib/i18n';
import { Forward, Page, Section } from '../../ui/kit';
import { saveRecipe } from './actions';
import { Main } from './parts';

export default function Recipes() {
  const list = useAll('recipe'); const nav = useNavigate(); const create = async () => nav(`/nutrition/recipes/${await saveRecipe({ name: t('מתכון חדש', 'New recipe'), kind: 'recipe', portions: 1, yieldG: null, items: [], instructions: '', favorite: false })}`);
  const group = (kind: 'meal' | 'recipe', title: string) => { const l = (list ?? []).filter((r) => r.kind === kind).sort((a, b) => a.name.localeCompare(b.name)); return l.length > 0 && <Section title={title}><div className="list">{l.map((r) => <Link key={r.id} to={`/nutrition/recipes/${r.id}`}><span className="grow"><span className="n-name trunc">{r.name}</span><span className="cap">{r.items.length === 1 ? t('מרכיב אחד', '1 ingredient') : t(`${r.items.length} מרכיבים`, `${r.items.length} ingredients`)}{r.kind === 'recipe' && r.portions !== 1 && ` · ${num(r.portions, 1)} ${t('מנות', 'servings')}`}</span></span>{r.items.length > 0 && <Main m={recipeItem(r, { portions: 1 }).macros} className="sub" />}<Forward /></Link>)}</div></Section>; };
  return <Page title={t('מתכונים וארוחות', 'Recipes and meals')} back="/nutrition" action={list?.length ? <button className="icon-btn tint" aria-label={t('מתכון חדש', 'New recipe')} onClick={() => void create()}><Plus size={22} /></button> : undefined}>
    {list?.length === 0 ? <div className="empty"><BookOpen size={34} className="acc" aria-hidden /><h2>{t('עוד אין מתכונים', 'No recipes yet')}</h2><p>{t('שוקלים מרכיבים פעם אחת, ואחר כך מתעדים לפי מנה או לפי משקל.', 'Weigh the ingredients once, then log by serving or by weight.')}</p><button className="btn primary" onClick={() => void create()}>{t('מתכון חדש', 'New recipe')}</button></div> : <>{group('meal', t('ארוחות קבועות', 'Regular meals'))}{group('recipe', t('מתכונים', 'Recipes'))}</>}
  </Page>;
}
