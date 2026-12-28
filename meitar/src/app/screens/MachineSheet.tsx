import { useState } from 'react';
import { Check } from 'lucide-react';
import type { Machine } from '../../shared/model';
import { useAll, useApp, useByA } from '../lib/app';
import { put } from '../lib/db';
import { stepOf, t, tl, wNum } from '../lib/i18n';
import { uid } from '../lib/training';
import { Field, Seg, Sheet, WeightStepper } from '../ui/kit';
/** Same exercise, different machine → separate history. */
export function MachineSheet({ open, onClose, exerciseId, value, onPick }: { open: boolean; onClose: () => void; exerciseId: string; value: string | null; onPick: (id: string | null) => void }) {
  const { ex, profile } = useApp(); const list = useByA('machine', exerciseId) ?? []; const gyms = useAll('gym') ?? []; const e = ex(exerciseId); const [add, setAdd] = useState(false); const [name, setName] = useState(''); const [gym, setGym] = useState(''); const [inc, setInc] = useState<number | null>(null); const [load, setLoad] = useState<Machine['load']>(null);
  if (!e) return null; const L = { total: t('משקל כולל', 'Total'), perSide: t('לכל צד', 'Per side'), bodyweight: t('משקל גוף', 'Bodyweight') };
  const save = async () => { let gymId = gyms.find((g) => g.name === gym.trim())?.id ?? null; if (gym.trim() && !gymId) { gymId = uid(); await put('gym', gymId, { name: gym.trim(), equipment: profile?.equipment ?? [] }); } const id = uid(); await put('machine', id, { exerciseId, gymId, name: name.trim(), increment: inc, load, note: '' }); setAdd(false); setName(''); onPick(id); };
  return <Sheet open={open} onClose={() => { setAdd(false); onClose(); }} title={add ? t('מכונה חדשה', 'New machine') : t('על איזו מכונה?', 'Which machine?')}>
    {add ? <><Field label={t('שם', 'Name')}><input value={name} maxLength={80} placeholder={t('למשל Hammer Strength, ליד החלון', 'e.g. Hammer Strength, by the window')} onChange={(x) => setName(x.target.value)} /></Field><Field label={t('חדר כושר', 'Gym')}><input list="gyms" value={gym} maxLength={80} onChange={(x) => setGym(x.target.value)} /></Field><datalist id="gyms">{gyms.map((g) => <option key={g.id} value={g.name} />)}</datalist>
      <div className="stack-s"><span className="b">{t('הקפיצה הקטנה ביותר', 'Smallest weight step')}</span><WeightStepper small label={t('קפיצה', 'Step')} kg={inc ?? stepOf(e.increment)} step={0.5} onChange={setInc} /></div><div className="stack-s"><span className="b">{t('איך רושמים את המשקל', 'How the load is recorded')}</span><Seg label={t('רישום משקל', 'Load recording')} value={load ?? e.load} onChange={setLoad} options={[['total', L.total], ['perSide', L.perSide]]} /></div>
      <button className="btn primary block" disabled={!name.trim()} onClick={() => void save()}>{t('שמירה ובחירה', 'Save and select')}</button></>
      : <><p className="sub">{t('כל מכונה מקבלת היסטוריה נפרדת, כי 60 ק״ג במכונה אחת אינם 60 ק״ג באחרת.', 'Each machine keeps its own history, because 60 kg on one isn’t 60 kg on another.')}</p><div className="list"><button onClick={() => onPick(null)}><span className="grow">{t('כללי', 'General')} · {tl(e.name)}</span>{value === null && <Check size={18} className="acc" />}</button>{list.map((m) => <button key={m.id} onClick={() => onPick(m.id)}><span className="grow">{m.name}<span className="cap" style={{ display: 'block' }}>{[gyms.find((g) => g.id === m.gymId)?.name, `${t('קפיצות', 'steps')} ${wNum(m.increment ?? e.increment)}`].filter(Boolean).join(' · ')}</span></span>{value === m.id && <Check size={18} className="acc" />}</button>)}</div><button className="btn block" onClick={() => setAdd(true)}>{t('מכונה חדשה', 'New machine')}</button></>}
  </Sheet>;
}
