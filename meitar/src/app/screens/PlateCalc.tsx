import { useState } from 'react';
import { getUnits, fromUnit, stepOf, t, toUnit, unitName, wNum } from '../lib/i18n';
import { Num, Seg, Sheet, WeightStepper } from '../ui/kit';
const PL = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
export function platesFor(side: number, sizes: number[]) { const out: number[] = []; let r = side; for (const p of sizes) while (r >= p - 1e-6) { out.push(p); r -= p; } return { plates: out, left: Math.round(r * 100) / 100 }; }
export function PlateCalc({ open, onClose, kg, perSide, onPick }: { open: boolean; onClose: () => void; kg: number | null; perSide: boolean; onPick: (kg: number) => void }) {
  const lb = getUnits() === 'lb'; const BARS = lb ? [45, 35, 25].map(fromUnit) : [20, 15, 10]; const [bar, setBar] = useState(BARS[0]!); const [v, setV] = useState<number | null>(null); const val = v ?? kg ?? 0; const base = perSide ? 0 : bar; const side = perSide ? toUnit(val) : Math.max(0, (toUnit(val) - toUnit(base)) / 2); const r = platesFor(side, PL[getUnits()]); const done = () => { setV(null); onClose(); };
  return <Sheet open={open} onClose={done} title={t('פלטות לכל צד', 'Plates per side')}><WeightStepper label={t('משקל', 'Weight')} kg={val} step={stepOf(perSide ? 2.5 : 5)} onChange={(x) => setV(x ?? 0)} />
    {!perSide && <Seg label={t('משקל המוט', 'Bar weight')} value={bar} onChange={setBar} options={[...BARS.map((x, i): [number, string] => [x, i ? wNum(x) : `${wNum(x)} ${unitName()}`]), [0, t('בלי מוט', 'No bar')]]} />}
    <div className="row wrap" style={{ minHeight: 84, justifyContent: 'center' }} dir="ltr" aria-live="polite">{r.plates.length ? r.plates.map((p, i) => <span key={i} className="num b" style={{ display: 'grid', placeItems: 'center', width: 40, height: 44 + (p / PL[getUnits()][0]!) * 40, borderRadius: 9, background: 'var(--ink)', color: 'var(--bg)', fontSize: '.86rem' }}>{p}</span>) : <span className="sub">{t('בלי פלטות', 'No plates')}</span>}</div>
    {r.left > 0 && <p className="sub center">{t('חסרים', 'Short by')} <Num>{r.left} {unitName()}</Num> {t('לכל צד', 'per side')}</p>}
    <div className="stack-s"><h3>{t('או להרכיב מפלטות', 'Or build it from plates')}</h3><div className="chips">{PL[getUnits()].map((p) => <button key={p} className="chip num" onClick={() => setV(fromUnit(toUnit(val) + p * (perSide ? 1 : 2)))}>+{p}</button>)}<button className="chip" onClick={() => setV(base)}>{t('איפוס', 'Reset')}</button></div></div>
    <button className="btn primary block" onClick={() => { onPick(val); setV(null); }}>{t('להשתמש במשקל', 'Use this weight')}</button></Sheet>;
}
