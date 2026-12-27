import { type ReactNode, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import type { L10n } from '../../shared/model';
import type { ScienceSource, SourceKind, Topic } from '../../shared/science';
import { fmtDate, t, tl } from '../lib/i18n';
import { CERT } from '../lib/names';
import { useSources } from '../lib/science';
import { Chip, Num, Page } from '../ui/kit';
import '../coach/coach.css';

const n = (he: string, en: string): L10n => ({ he, en });
const KIND: Record<SourceKind, L10n> = { meta_analysis: n('מטא־אנליזה', 'Meta-analysis'), systematic_review: n('סקירה שיטתית', 'Systematic review'), rct: n('ניסוי מבוקר', 'Controlled trial'), position_stand: n('נייר עמדה', 'Position stand'), observational: n('מחקר תצפיתי', 'Observational study'), narrative_review: n('סקירה', 'Narrative review'), validation: n('מחקר תיקוף', 'Validation study'), guideline: n('הנחיות', 'Guideline') };
const TOPIC: Record<Topic, L10n> = {
  volume: n('נפח', 'Volume'), rep_range: n('טווח חזרות', 'Rep range'), failure: n('קרבה לכשל', 'Failure'), rest: n('מנוחה', 'Rest'), progression: n('התקדמות', 'Progression'), frequency: n('תדירות', 'Frequency'), protein: n('חלבון', 'Protein'), energy: n('קלוריות', 'Energy'), sleep: n('שינה', 'Sleep'), strength: n('כוח', 'Strength'), rom: n('טווח תנועה', 'Range of motion'), exercise_selection: n('בחירת תרגילים', 'Exercise choice'), exercise_order: n('סדר תרגילים', 'Exercise order'), warmup: n('חימום', 'Warm-up'), deload: n('דילואד', 'Deload'), recovery: n('התאוששות', 'Recovery'), recomposition: n('הרכב גוף', 'Recomposition'), body_composition: n('מדידת גוף', 'Body measurement'), energy_expenditure: n('הוצאה קלורית', 'Energy expenditure'), supplements: n('תוספים', 'Supplements'), hydration: n('נוזלים', 'Hydration'), fiber: n('סיבים', 'Fibre'), endurance: n('סיבולת', 'Endurance'), mobility: n('ניידות', 'Mobility'), health: n('בריאות', 'Health'), youth: n('בני נוער', 'Youth') };
const STATUS: Record<ScienceSource['trainingStatus'], L10n | null> = { trained: n('מנוסים', 'Trained'), untrained: n('לא מנוסים', 'Untrained'), mixed: n('מנוסים ולא מנוסים', 'Trained and untrained'), not_applicable: null };
const first = (s: ScienceSource) => s.authors.split(',')[0]!;
const who = (s: ScienceSource) => <><bdi dir="ltr">{first(s)} {s.year}</bdi> · {tl(KIND[s.kind])}</>;

export default function Science() { const { id } = useParams(); const all = useSources(); if (!all) return <main className="page" aria-busy="true" />; const s = id ? all.find((x) => x.id === id) : undefined; return id ? <Detail key={id} s={s} all={all} /> : <List all={all} />; }

function List({ all }: { all: ScienceSource[] }) {
  // The filter lives in the address, so going back from a study returns to the same list.
  const [p, set] = useSearchParams(); const [q, setQ] = useState(p.get('q') ?? ''); const topic = p.get('t') as Topic | null; const put = (k: string, v: string) => { const x = new URLSearchParams(p); if (v) x.set(k, v); else x.delete(k); set(x, { replace: true }); };
  const topics = useMemo(() => (Object.keys(TOPIC) as Topic[]).filter((x) => all.some((s) => s.topics.includes(x))), [all]);
  const list = useMemo(() => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); return all.filter((s) => (!topic || s.topics.includes(topic)) && (!w.length || w.every((x) => `${s.title} ${s.authors} ${s.year} ${s.journal} ${s.finding.he} ${s.finding.en} ${s.topics.map((y) => `${TOPIC[y].he} ${TOPIC[y].en}`).join(' ')}`.toLowerCase().includes(x)))).sort((a, b) => b.year - a.year); }, [all, q, topic]);
  return <Page title={t('מחקרים', 'Studies')} back><p className="sub">{t('כל המחקרים שההמלצות נשענות עליהם, עם המגבלות שלהם.', 'Every study behind the suggestions, with its limits.')}</p>
    <input className="input" type="search" value={q} aria-label={t('חיפוש מחקר', 'Search studies')} placeholder={t('נושא, חוקר או שנה', 'Topic, author or year')} onChange={(e) => { setQ(e.target.value); put('q', e.target.value); }} />
    <div className="topics scroll" role="group" aria-label={t('נושא', 'Topic')}><Chip on={!topic} onClick={() => put('t', '')}>{t('הכול', 'All')}</Chip>{topics.map((x) => <Chip key={x} on={topic === x} onClick={() => put('t', topic === x ? '' : x)}>{tl(TOPIC[x])}</Chip>)}</div>
    <p className="cap" role="status">{list.length === 1 ? t('מחקר אחד', '1 study') : t(`${list.length} מחקרים`, `${list.length} studies`)}</p>
    {list.length ? <ul className="sci-list">{list.map((s) => <li key={s.id}><Link to={`/science/${s.id}`}><span className="who">{who(s)}</span><span className="what">{tl(s.finding)}</span></Link></li>)}</ul> : <div className="stack-s"><p>{t('לא נמצא מחקר מתאים במאגר.', 'No matching study in the library.')}</p><button className="link" onClick={() => { setQ(''); set({}, { replace: true }); }}>{t('לנקות את החיפוש', 'Clear search')}</button></div>}</Page>;
}

function Detail({ s, all }: { s: ScienceSource | undefined; all: ScienceSource[] }) {
  if (!s) return <Page title={t('המחקר לא נמצא', 'Study not found')} back="/science"><Link className="btn" to="/science">{t('לכל המחקרים', 'All studies')}</Link></Page>;
  const other = all.filter((x) => x.id !== s.id && (s.disagreesWith.includes(x.id) || x.disagreesWith.includes(s.id))); const st = STATUS[s.trainingStatus]; const Row = ({ k, children }: { k: string; children: ReactNode }) => <div><dt>{k}</dt><dd>{children}</dd></div>;
  return <Page title={t('מחקר', 'Study')} back="/science"><article className="sci stack"><p className="sub">{who(s)} · {tl(CERT[s.certainty])}</p><h2 className="lead">{tl(s.finding)}</h2><p className="cap">{t('הסיכום נכתב לפי התקציר, לא לפי המאמר המלא.', 'Summarised from the abstract, not the full paper.')}</p>
    <dl><Row k={t('מגבלות', 'Limits')}>{tl(s.limitations)}</Row><Row k={t('מי נבדק', 'Who was studied')}>{tl(s.population)}{st && <span className="cap" style={{ display: 'block' }}>{tl(st)}</span>}{s.n && <span className="cap" style={{ display: 'block' }}><bdi dir="ltr">{s.n}</bdi></span>}</Row>
      <Row k={t('ניגודי עניינים', 'Conflicts of interest')}>{s.conflicts ? tl(s.conflicts) : t('לא צוין ברשומה שנבדקה.', 'Not stated in the record that was checked.')}</Row>
      {other.length > 0 && <Row k={t('מחקרים שמצביעים אחרת', 'Studies that point the other way')}>{other.map((x) => <Link key={x.id} className="link" style={{ display: 'flex', alignItems: 'center', minHeight: 44 }} to={`/science/${x.id}`}><bdi dir="ltr">{first(x)} {x.year}</bdi></Link>)}</Row>}
      <Row k={t('המאמר', 'Paper')}><span className="paper" dir="ltr" style={{ display: 'block', textAlign: 'start' }}>{s.title}</span><span className="cap" dir="ltr" style={{ display: 'block', textAlign: 'start' }}>{s.authors} · {s.journal} · {s.year}</span></Row>
      <Row k={t('נבדק מול המקור', 'Checked against the source')}><Num>{fmtDate(s.checkedAt, { day: 'numeric', month: 'long', year: 'numeric' })}</Num></Row></dl>
    <div className="row wrap">{s.doi && <a className="btn primary" href={`https://doi.org/${s.doi}`} target="_blank" rel="noreferrer noopener">{t('למאמר', 'Open paper')}</a>}{s.pmid && <a className="btn" href={`https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/`} target="_blank" rel="noreferrer noopener">PubMed</a>}{!s.doi && !s.pmid && <a className="btn primary" href={s.url} target="_blank" rel="noreferrer noopener">{t('למקור', 'Open source')}</a>}</div></article></Page>;
}
