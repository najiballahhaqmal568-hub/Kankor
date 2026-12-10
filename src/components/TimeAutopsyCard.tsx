import { useId } from 'react';
import { faDuration, faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { computeTimeAutopsy, RUSHED_ANSWER_SEC } from '../logic/mistakeAnalytics';
import MathText from './MathText';
import SubjectBadge from './SubjectBadge';

export default function TimeAutopsyCard({ autopsy, questions, onReview }: {
  autopsy: Extract<ReturnType<typeof computeTimeAutopsy>, { hasTimingData: true }>;
  questions: ReadonlyMap<string, number>;
  onReview: (position: number, id: string) => void;
}) {
  const { t, lang } = useI18n();
  const heading = useId();
  const stats = [
    { label: t('autopsy.median'), value: faDuration(autopsy.medianSec, lang) },
    { label: t('autopsy.bleed'), value: t('autopsy.bleedValue', {
      count: faNum(autopsy.bleedQuestions.length), duration: faDuration(autopsy.totalBleedSec, lang),
    }) },
    { label: t('autopsy.rushed', { duration: faDuration(RUSHED_ANSWER_SEC, lang) }), value: faNum(autopsy.rushedWrongQuestions.length) },
    { label: t('autopsy.unanswered'), value: faNum(autopsy.unansweredCount) },
  ];
  return (
    <section className="inset-group group-content stack autopsy-card" aria-labelledby={heading}>
      <h2 id={heading}>{t('autopsy.title')}</h2>
      <dl className="autopsy-stats">
        {stats.map(({ label, value }) => <div key={label}>
          <dt className="small muted">{label}</dt>
          <dd className="num-tabular">{value}</dd>
        </div>)}
      </dl>
      <p className="small muted num-tabular">{autopsy.bleedQuestions.length > 0
        ? t('autopsy.summary', {
          count: faNum(autopsy.bleedQuestions.length),
          duration: faDuration(autopsy.totalBleedSec, lang),
          unanswered: faNum(autopsy.unansweredCount),
        }) : t('autopsy.summaryEmpty')}</p>
      {autopsy.bleedQuestions.length > 0 && <ol className="quiet-list autopsy-list">
        {autopsy.bleedQuestions.slice(0, 5).map(({ questionId, subject, topic, seconds }) => {
          const position = questions.get(questionId);
          const detail = <>
            <span className="autopsy-question-info">
              <SubjectBadge subject={subject} variant="inline" />
              {topic && <span className="small muted"><MathText text={topic} /></span>}
            </span>
            <bdi className="num-tabular">{faDuration(seconds, lang)}</bdi>
          </>;
          return <li key={questionId}>{position === undefined ? <div className="autopsy-question">{detail}</div>
            : <button type="button" className="quiet-link autopsy-question"
              onClick={() => onReview(position, questionId)}>
              {detail}
              <span className="row-chevron" aria-hidden="true" />
            </button>}</li>;
        })}
      </ol>}
    </section>
  );
}
