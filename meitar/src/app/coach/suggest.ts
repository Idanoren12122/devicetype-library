import { toDate, weekStart } from '../../shared/engine/util';
import { getKv } from '../lib/db';
import { fmtDate, t, tl, w } from '../lib/i18n';
import { brief } from '../lib/training';
import type { Cmd } from './brain';
import { openDraft } from './food';
import { type Env, currentItem, exName, exposureText, live, planned } from './state';
import { localName } from '../../shared/engine/planner';

export interface Suggestion { label: string; cmd?: Cmd }
/** What is worth saying right now. The headline is a fact from the log, not a greeting. */
export async function suggest(env: Env): Promise<{ eyebrow: string; title: string; sub: string; items: Suggestion[] }> {
  const say = (label: string): Suggestion => ({ label }); const l = await live();
  if (l) {
    const i = currentItem(l); const e = i ? env.ex(i.exerciseId) : undefined;
    if (!i || !e) return l.session.items.length ? { eyebrow: t('האימון פתוח', 'Workout open'), title: t('הכול הושלם', 'All done'), sub: '', items: [say(t('סיימתי את האימון', 'Finish workout')), say(t('מה אכלתי היום?', 'What did I eat today?'))] } : { eyebrow: t('האימון פתוח', 'Workout open'), title: t('מה עושים ראשון?', 'What’s first?'), sub: t('למשל: ״לחיצת חזה 60 ל־8״', 'Try “bench press 60 for 8”'), items: [] };
    const b = await brief(l.session, i, e, env.profile, env.ex); const mine = l.sets.filter((s) => s.itemId === i.id && s.kind === 'work'); const n = l.done(i.id).length;
    return { eyebrow: `${tl(e.name)} · ${t(`סט ${Math.min(n + 1, i.sets)} מתוך ${i.sets}`, `set ${Math.min(n + 1, i.sets)} of ${i.sets}`)}`, title: b.advice.weight ? `${w(b.advice.weight)} × ${i.repMin}–${i.repMax}` : `${i.repMin}–${i.repMax} ${t('חזרות', 'reps')}`, sub: b.last ? t(`פעם קודמת, ${fmtDate(b.last.date)}: ${exposureText(b.lastRaw)}`, `Last time, ${fmtDate(b.last.date)}: ${exposureText(b.lastRaw)}`) : t('אין עדיין רישום קודם באותה מכונה', 'Nothing logged on this machine yet'),
      items: [...(mine.length ? [say(t('עוד סט', 'Another set')), say(t('בטל', 'Undo'))] : [say(t('סטי חימום', 'Warm-up sets'))]), say(t('כמה לנוח?', 'How long to rest?')), say(t('להחליף תרגיל', 'Swap exercise')), say(t('לדלג', 'Skip'))] };
  }
  const trains = env.prefs.modules.training !== false; const [p, draft, week] = await Promise.all([trains ? planned() : null, openDraft(), getKv<{ week: string; left: number }>('coach.week')]); const items: Suggestion[] = [];
  if (draft) items.push(say(t('אכלתי חצי', 'I ate half')));
  if (week && week.left > 0 && week.week === weekStart(toDate(Date.now()))) items.push({ label: t('להמשיך את השבוע הקצר', 'Continue the short week'), cmd: { do: 'week', slots: week.left } });
  if (!trains) return { eyebrow: '', title: t('מה אכלת היום?', 'What did you eat today?'), sub: t('למשל: ״150 גרם חזה עוף וכוס אורז״', 'Try “150 g chicken breast and a cup of rice”'), items: [...items, say(t('מה אכלתי היום?', 'What did I eat today?')), say(t('כמה לאכול במסה לעומת ניטרלי?', 'How much to eat for gaining vs maintaining?'))] };
  if (p) items.push(say(t('להתחיל אימון', 'Start workout')), say(t('יש לי רק יומיים השבוע', 'I only have two days this week')));
  items.push(say(t('כמה עשיתי בפעם שעברה?', 'What did I do last time?')), ...(env.prefs.modules.nutrition ? [say(t('כמה לאכול במסה לעומת ניטרלי?', 'How much to eat for gaining vs maintaining?'))] : []));
  return p ? { eyebrow: t('האימון הבא', 'Next workout'), title: localName(p.day.name, env.prefs.lang), sub: p.day.items.slice(0, 3).map((i) => exName(env.ex(i.exerciseId))).join(', '), items: items.slice(0, 4) } : { eyebrow: '', title: t('מה עשית היום?', 'What did you do today?'), sub: t('אפשר לרשום אימון גם בלי תוכנית', 'You can log without a program'), items: items.slice(0, 4) };
}
