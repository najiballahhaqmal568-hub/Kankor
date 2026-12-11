import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { ConfusionCard, FormulaRecallCard } from '../components/LessonCards';
import { ContextBackLink } from '../components/ContextNavigation';
import DetailPage from '../components/DetailPage';
import MathText from '../components/MathText';
import SubjectBadge from '../components/SubjectBadge';
import { briefText, getLessonBrief, lessonTitle } from '../data/lessonBriefs';
import { getLessonStars } from '../db/lessonStars';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';

export default function LessonBrief() {
  const { nodeId } = useParams();
  const { hash } = useLocation();
  const { lang, t } = useI18n();
  const lesson = getLessonBrief(nodeId);
  const stars = useLiveQuery(() => getLessonStars().catch(() => null), []);

  useEffect(() => {
    if (!lesson || !lesson.formulas.some(({ id }) => hash === `#formula-${id}`)) return;
    document.getElementById(hash.slice(1))?.focus();
  }, [hash, lesson]);

  if (!lesson) return <Navigate to="/cheat-sheets" replace />;
  const { node, formulas, confusions } = lesson;
  const starred = new Set(stars?.filter((star) => star.nodeId === node.id).map(({ formulaId }) => formulaId));

  return <DetailPage className="lesson-page" header={<>
    <ContextBackLink compact to="/cheat-sheets" label="lesson.backToSheets" />
    <h1 className="page-title"><MathText text={faNum(lessonTitle(lesson, lang))} /></h1>
    </>}>
    <div className="row">
      <SubjectBadge subject={node.subject} />
      <span className="small muted num-tabular">{t('common.gradeNumber', { grade: faNum(node.grade) })}</span>
    </div>
    <p className="inset-group group-content lesson-summary">
      <MathText text={faNum(briefText(lesson.summary, lang))} />
    </p>
    {stars === null && <p role="alert" className="small">{t('lesson.starsLoadError')}</p>}
    {formulas.length > 0 && <section className="stack" aria-labelledby="lesson-formulas-heading">
      <h2 id="lesson-formulas-heading">{t('lesson.sheets')}</h2>
      {formulas.map((card) => <FormulaRecallCard key={card.id} card={card} nodeId={node.id}
        saved={stars ? starred.has(card.id) : undefined} />)}
    </section>}
    {confusions.length > 0 && <section className="stack" aria-labelledby="lesson-pairs-heading">
      <h2 id="lesson-pairs-heading">{t('lesson.confusions')}</h2>
      {confusions.map((card) => <ConfusionCard key={card.id} card={card} />)}
    </section>}
    <Link className="btn" to={`/bank?${new URLSearchParams({ subject: node.subject, topic: node.title, grade: String(node.grade) })}`}>
      {t('lesson.relatedQuestions')}
    </Link>
  </DetailPage>;
}
