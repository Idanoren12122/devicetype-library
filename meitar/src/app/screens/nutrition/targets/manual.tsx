import { useState } from 'react';
import type { NutritionTarget, Profile } from '../../../../shared/model';
import { type Comparison, METHOD, checkManual } from '../../../../shared/engine/nutrition';
import { L } from '../../../../shared/engine/util';
import { t, tl } from '../../../lib/i18n';
import { Field, NumInput, Seg, Sheet, toast } from '../../../ui/kit';
import { activate } from './actions';
import { today } from './inputs';

/** Numbers someone typed. A self-set target is checked against safe limits; a professional's is only questioned. */
export function Manual({ p, c, active, barred, onClose }: { p: Profile; c: Comparison; active: NutritionTarget | null; barred: boolean; onClose: () => void }) {
  const old = active && active.mode !== 'auto' ? active : null; const [mode, setMode] = useState<'manual' | 'professional'>(barred ? 'professional' : old?.mode === 'professional' ? 'professional' : 'manual');
  const [m, setM] = useState<{ kcal: number | null; protein: number | null; carbs: number | null; fat: number | null }>({ kcal: old?.macros.kcal ?? null, protein: old?.macros.protein ?? null, carbs: old?.macros.carbs ?? null, fat: old?.macros.fat ?? null }); const [failed, setFailed] = useState(false);
  const full = m.kcal !== null && m.kcal > 0 && m.protein !== null && m.carbs !== null && m.fat !== null; const issues = full ? checkManual(m as NutritionTarget['macros'], mode, c) : []; const blocked = issues.some((i) => i.level === 'block');
  const rest = m.kcal !== null && m.protein !== null && m.fat !== null ? Math.round((m.kcal - m.protein * 4 - m.fat * 9) / 4) : null; const fit = rest !== null && rest >= 0 && rest !== m.carbs && (m.carbs === null || issues.some((i) => i.code === 'energy_mismatch'));
  const save = async () => {
    if (!full || blocked) return; const x = c.expenditure; const ratio = x ? m.kcal! / x.total : 1; const goal = !x ? null : ratio < 0.95 ? 'lose' as const : ratio > 1.05 ? 'gain' as const : 'maintain' as const;
    const target: NutritionTarget = { from: today(), mode, goal, range: null, reviewOn: null, method: `${METHOD}:${mode}`, inputs: {}, waterMl: active?.waterMl ?? (p.sex === 'female' ? 1600 : p.sex === 'male' ? 2000 : 1800), macros: { kcal: m.kcal!, protein: m.protein!, carbs: m.carbs!, fat: m.fat!, fiber: Math.round((m.kcal! / 1000) * 14) }, reason: mode === 'professional' ? L('יעד שנקבע עם איש מקצוע.', 'A target set with a professional.') : L('יעד שהוגדר ידנית.', 'A target set by hand.') };
    try { const undo = await activate(target, barred ? null : goal ?? (p.bodyGoal === 'track' ? 'maintain' : null)); toast(t('היעד נשמר', 'Target saved'), undo); onClose(); } catch { setFailed(true); }
  };
  const F = (k: keyof typeof m, label: string) => <Field label={label}><NumInput value={m[k]} max={k === 'kcal' ? 9999 : 1500} onChange={(v) => setM((o) => ({ ...o, [k]: v }))} /></Field>;
  return <Sheet open onClose={onClose} title={barred ? t('יעד מאיש מקצוע', 'Professional target') : t('יעד משלך', 'Your own target')}><form className="stack" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
    {!barred && <Seg label={t('מי קבע את היעד', 'Who set the target')} value={mode} onChange={setMode} options={[['manual', t('אני', 'Me')], ['professional', t('איש מקצוע', 'A professional')]]} />}
    <p className="sub">{mode === 'professional' ? t('היעד נשאר כמו שניתן. לא יוצעו לו שינויים אוטומטיים.', 'The target stays as given. No automatic changes will be suggested.') : t('לא יוצעו שינויים אוטומטיים ליעד ידני.', 'No automatic changes are suggested for a manual target.')}</p>
    <div className="tg-two">{F('kcal', t('קק״ל ליום', 'kcal a day'))}{F('protein', t('חלבון, גרם', 'Protein, g'))}{F('fat', t('שומן, גרם', 'Fat, g'))}{F('carbs', t('פחמימות, גרם', 'Carbs, g'))}</div>
    {fit && <button type="button" className="link" onClick={() => setM((o) => ({ ...o, carbs: rest }))}>{t(`השלמת פחמימות ל־${rest} גרם`, `Set carbs to ${rest} g`)}</button>}
    {issues.map((i) => <p key={i.code} role="status" className={`note${i.level === 'block' ? ' danger' : ''}`}>{tl(i.text)}</p>)}{failed && <p className="note danger" role="alert">{t('השמירה לא הצליחה. אפשר לנסות שוב.', 'Saving failed. Please try again.')}</p>}
    <button className="btn primary block" disabled={!full || blocked}>{t('שמירת היעד', 'Save target')}</button></form></Sheet>;
}
