import { useId, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import type { AnswerRecord, SubjectResult } from '../data/schema';
import { getActiveCommitment } from '../db/planner';
import { studyPriorities } from '../lib/diagnostic';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';

import SubjectBadge from './SubjectBadge';

export default function StudyPriorityMap({ subjects, answers, compact = false }: {
  subjects: readonly SubjectResult[];
  answers: readonly AnswerRecord[];
  compact?: boolean;
}) {
  const { t, subjectLabel } = useI18n();
  const id = useId();
  const { groups, subjects: results, priorities } = useMemo(() => studyPriorities(subjects, answers), [subjects, answers]);
  const needsGoal = useLiveQuery(() => getActiveCommitment().then((goal) => !goal).catch(() => undefined), []);
  const weakest = priorities[0];
  const practice = weakest && new URLSearchParams({ practice: '1', subject: weakest.subject,
    ...(weakest.topic ? { topic: weakest.topic } : {}) });

  return (
    <section className="inset-group group-content stack readiness-map" aria-labelledby={id}>
      <h2 id={id}>{t('diagnostic.map')}</h2>
      <p className="small muted">{t('diagnostic.disclaimer')}</p>
      <div className="readiness-breakdown">
        <dl aria-label={t('diagnostic.groups')}>
          {groups.map(({ group, correct, total, ratio }) => (
            <div className="row spread" key={group}>
              <dt>{t(`diagnostic.group.${group}`)}</dt>
              <dd><bdi className="num-tabular">{faNum(correct)} / {faNum(total)} · {faPercent(ratio)}</bdi></dd>
            </div>
          ))}
        </dl>
        <dl aria-label={t('diagnostic.subjects')}>
          {results.map(({ subject, correct, total, ratio }) => (
            <div className="row spread" key={subject}>
              <dt><SubjectBadge subject={subject} variant="inline" /></dt>
              <dd><bdi className="num-tabular">{faNum(correct)} / {faNum(total)} · {faPercent(ratio)}</bdi></dd>
            </div>
          ))}
        </dl>
      </div>
      {weakest ? (
        <div>
          <h3>{t('diagnostic.priorities')}</h3>
          <ol className="readiness-priorities">
            {priorities.map(({ subject, topic, ratio }) => (
              <li key={subject}><SubjectBadge subject={subject} variant="inline" />{topic && <> · {topic}</>} <bdi className="num-tabular">{faPercent(ratio)}</bdi></li>
            ))}
          </ol>
        </div>
      ) : <p className="small muted">{t('diagnostic.allCorrect')}</p>}
      <div className="row">
        {weakest && <Link className={compact ? 'btn' : 'btn btn-primary'} to={`/bank?${practice}`}>
          {t('diagnostic.practice', { subject: subjectLabel(weakest.subject) })}
        </Link>}
        {needsGoal && !compact && <Link className="btn" to="/plan/setup">{t('diagnostic.setGoal')}</Link>}
      </div>
    </section>
  );
}
