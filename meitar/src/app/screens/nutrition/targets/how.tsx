import type { Profile } from '../../../../shared/model';
import { type Comparison, METHOD, proteinPlan, referenceKg } from '../../../../shared/engine/nutrition';
import { ENERGY_REFS, FAO_REPORT, NUTRITION_SOURCES } from '../../../../shared/content/nutrition-sources';
import { fmtDate, num, t, tl, unitName, wNum } from '../../../lib/i18n';
import { GOAL } from '../../../lib/names';
import { useSources } from '../../../lib/science';
import { Num, Sheet } from '../../../ui/kit';
import { iso } from '../../../ui/bidi';
import { SourceList } from '../../Recommendations';
import { jobName, perText } from './inputs';

export function How({ open, onClose, c, p, hide }: { open: boolean; onClose: () => void; c: Comparison; p: Profile; hide: boolean }) {
  const known = useSources() ?? []; const x = c.expenditure; if (!open || !x || !c.weight) return null; const e = c.eligibility; const k = (share: number) => Math.round(x.resting * share);
  const sum: [string, string, number][] = [[t('מנוחה', 'At rest'), t('מה שהגוף צורך גם בלי תנועה', 'What the body uses without moving'), x.resting], [t('יום רגיל', 'Ordinary day'), jobName(p.activity), k(x.parts.base - 1)], [t('הליכה', 'Walking'), p.movement?.steps == null ? t('לא נמסר, הונח יום ממוצע', 'Not given, an average day is assumed') : t(`כ־${num(p.movement.steps)} צעדים, רק ההפרש ממה שכבר כלול ביום`, `About ${num(p.movement.steps)} steps, only the difference from what the day includes`), k(x.parts.steps)], [t('אימוני כוח', 'Strength training'), t('ממוצע ליום, נספר פעם אחת', 'Daily average, counted once'), k(x.parts.training)], [t('פעילות נוספת', 'Other activity'), t('ממוצע ליום', 'Daily average'), k(x.parts.other)], ...(Math.round(x.calibration) ? [[t('תיקון מהנתונים שלך', 'Correction from your data'), t('שינויים שאישרת', 'Changes you approved'), Math.round(x.calibration)] as [string, string, number]] : [])];
  const m = p.movement; const inputs: [string, string][] = [[t('גיל', 'Age'), `${e.age}`], [t('גובה', 'Height'), `${p.heightCm} ${t('ס״מ', 'cm')}`], [t('משקל', 'Weight'), `${wNum(c.weight.kg)} ${unitName()}, ${fmtDate(c.weight.date)}`], [t('מין', 'Sex'), p.sex === 'male' ? t('זכר', 'Male') : p.sex === 'female' ? t('נקבה', 'Female') : t('לא צוין', 'Not stated')], [t('אימונים', 'Workouts'), m?.trainingPerWeek === 0 ? t('אין', 'None') : `${perText(m?.trainingPerWeek ?? p.daysPerWeek)} × ${m?.trainingMinutes ?? p.sessionMinutes} ${t('דק׳', 'min')}`], [t('מטרות אימון', 'Training goals'), p.goals.map((g) => tl(GOAL[g])).join(', ') || '–']];
  const ref = referenceKg(c.weight.kg, p.heightCm!);
  const assume = [
    t('הנוסחה (Mifflin–St Jeor) מנבאת הוצאה במנוחה. אצל אדם יחיד סטייה של 10% היא רגילה, ולכן מוצג טווח.', 'The formula (Mifflin–St Jeor) predicts energy at rest. For one person a 10% miss is normal, so a range is shown.'),
    t('קלוריות משעון לא מתווספות, כי האימונים כבר נספרו.', 'Watch calories are not added, because workouts are already counted.'),
    ...(x.assumed.includes('training') ? [t('אימונים: לפי התוכנית שלך, כי לא נמסר מספר בפועל.', 'Workouts: taken from your plan, since no actual number was given.')] : []),
    ...(p.sex === 'unspecified' ? [t('בלי מין מצוין נלקח האמצע בין שתי הנוסחאות, והטווח רחב יותר.', 'With sex not stated, the midpoint of the two formulas is used and the range is wider.')] : []),
    ...(e.weightAgeDays! > 14 ? [t(`השקילה מלפני ${e.weightAgeDays} ימים, ולכן הטווח רחב יותר.`, `The weigh-in is ${e.weightAgeDays} days old, so the range is wider.`)] : []), ...(x.parts.capped ? [t('הפעילות שנמסרה חורגת ממה שאפשר להחזיק לאורך זמן, ולכן הוגבלה.', 'The activity given is beyond what can be sustained, so it was capped.')] : []),
    t('בחיטוב ההפחתה היא 10–20% לפי מבנה הגוף, ולא יותר מ־0.7% ממשקל הגוף בשבוע. היעד לא יורד מתחת להוצאה במנוחה.', 'For fat loss the cut is 10–20% depending on body size, and no more than 0.7% of body weight a week. The target never drops below resting energy.'),
    t('במסה התוספת היא 5–10%, קטנה יותר ככל שיש יותר ניסיון.', 'For muscle gain the surplus is 5–10%, smaller with more experience.'),
    t('קצב השינוי מתאים לשבועות הראשונים. אחר כך הוא מאט.', 'The pace fits the first weeks. It slows down later.'),
  ];
  const extra = NUTRITION_SOURCES.filter((s) => !known.some((o) => o.id === s.id)); const merged = NUTRITION_SOURCES.filter((s) => known.some((o) => o.id === s.id)).map((s) => s.id);
  return <Sheet open={open} onClose={onClose} title={t('איך חישבנו?', 'How did we calculate?')}>
    {!hide && <table className="tbl"><tbody>{sum.map(([n, s, v], i) => <tr key={n}><td>{n}<span className="cap" style={{ display: 'block' }}>{s}</span></td><td style={{ textAlign: 'end', whiteSpace: 'nowrap' }}><Num className="b">{i && v > 0 ? '+' : ''}{num(v)}</Num></td></tr>)}<tr><td className="b">{t('הוצאה יומית', 'Daily expenditure')}</td><td style={{ textAlign: 'end', whiteSpace: 'nowrap' }}><Num className="b acc">≈{num(Math.round(x.total / 10) * 10)}</Num> <span className="cap">{t('קק״ל', 'kcal')}</span></td></tr></tbody></table>}
    <div className="stack-s"><h3>{t('הנתונים', 'Your details')}</h3><table className="tbl"><tbody>{inputs.map(([n, v]) => <tr key={n}><td>{n}</td><td style={{ textAlign: 'end' }}><bdi>{iso(v)}</bdi></td></tr>)}</tbody></table></div>
    <div className="stack-s"><h3>{t('ההנחות', 'Assumptions')}</h3><ul className="sub stack-s">{assume.map((a) => <li key={a}>• {iso(a)}</li>)}</ul></div>
    {!hide && c.options.some((o) => o.available) && <div className="stack-s">
      <h3>{t('חלבון יומי', 'Daily protein')}</h3>
      <p className="sub">{t('טווח משוער לפי המטרות ואימוני הכוח שדווחו. היעד בפועל מתחשב גם בחלוקת האנרגיה.', 'Planning range based on goals and reported lifting. The actual target also accounts for available energy.')}</p>
      {c.options.some((o) => o.proteinInfo?.older) && <p className="sub">{t('מגיל 65 יש חשיבות לשימור שריר. הגיל לבדו אינו מעלה את יעד החלבון.', 'From age 65, preserving muscle matters. Age alone does not raise the protein target.')}</p>}
      {c.options.some((o) => o.available && o.proteinInfo?.mild) && <p className="sub">{t('בגירעון מתון נבחר יעד מתון יותר בתוך הטווח.', 'A smaller deficit uses a lower target within the range.')}</p>}
      {c.options.some((o) => o.proteinInfo?.adjusted) ? <p className="sub">{t('מסת הגוף הרזה במדידת DXA עדכנית גבוהה ממשקל הייחוס לפי BMI ולכן שימשה לחישוב החלבון.', 'Recent DXA lean mass exceeds the BMI reference and was used for protein.')}</p> : ref < c.weight.kg && <p className="sub">{t('משקל הייחוס הוגבל לפי BMI של 27.5. ההערכה עלולה להיות נמוכה אצל אנשים שריריים.', 'Reference weight capped at BMI 27.5. This may underestimate needs for muscular people.')}</p>}
      {c.options.filter((o) => o.available).map((o) => {
        const plan = proteinPlan({ ...p, bodyGoal: o.goal });
        const label = o.goal === 'lose' ? t('חיטוב', 'Loss') : o.goal === 'gain' ? t('מסה', 'Gain') : t('תחזוקה', 'Maintenance');
        return <p key={o.goal}>{label} · <Num>{o.proteinInfo?.low ?? Math.round(ref * plan.low)}–{o.proteinInfo?.high ?? Math.round(ref * plan.high)}</Num> {t('גרם, יעד', 'g, target')} <Num>{o.target.macros.protein}</Num></p>;
      })}
    </div>}
    <SourceList ids={[...ENERGY_REFS, ...merged]} />
    <div className="stack-s">{extra.map((s) => <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="note" style={{ color: 'inherit' }}><span className="b" dir="ltr" style={{ display: 'block', textAlign: 'start' }}>{s.authors.split(',')[0]} {s.year}, {s.journal}</span><span className="sub">{iso(tl(s.finding))}</span></a>)}
      <a href={FAO_REPORT.url} target="_blank" rel="noreferrer" className="note" style={{ color: 'inherit' }}><span className="b" dir="ltr" style={{ display: 'block', textAlign: 'start' }}>FAO/WHO/UNU 2001</span><span className="sub">{t('יום מחולק לפעילויות, ולכל אחת עלות אנרגיה ביחס למנוחה.', 'A day split into activities, each with an energy cost relative to rest.')}</span></a></div>
    <p className="cap">{t('גרסת השיטה', 'Method version')} <bdi dir="ltr">{METHOD}</bdi></p></Sheet>;
}
