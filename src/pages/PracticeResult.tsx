import { useEffect, useRef, useState } from 'react';
import GradeLabel from '../components/GradeLabel';
import MathText from '../components/MathText';
import MistakeCausePicker from '../components/MistakeCausePicker';
import QuestionView from '../components/QuestionView';
import type { Question } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import { studyMistakeAnswer } from '../db/mistakeAnswers';
import { faDate, faDuration, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { getPracticeRecallDelayHours, summarizePractice, type PracticeRun } from '../logic/practiceResult';

type Topic = ReturnType<typeof summarizePractice>['topics'][number];

export default function PracticeResult({ run, scope, returnHome, onRepeat, onFresh, onSchedule, onClose }: {
  run: PracticeRun;
  scope?: { subject: string; grade: string };
  returnHome: boolean;
  onRepeat: (questions: readonly Question[]) => void;
  onFresh: (question: Question, lesson: boolean) => Promise<boolean>;
  onSchedule: (topic: Topic) => Promise<number | undefined>;
  onClose: () => void;
}) {
  const { t, lang, subjectLabel } = useI18n();
  const [activeQuestion, setActiveQuestion] = useState<string>();
  const [fresh, setFresh] = useState<'loading' | 'empty' | 'error'>();
  const [recallStatus, setRecallStatus] = useState<'loading' | 'unavailable' | 'error' | number>();
  const heading = useRef<HTMLHeadingElement>(null);
  const { answered, correct, guessed, missed, unanswered, revisit, topics, strength, priority, extension, recallTopic, comparison } = summarizePractice(run);
  const ratio = correct / answered;
  const segments = [
    { key: 'practice.correct', value: correct, kind: 'correct' },
    { key: 'practice.wrong', value: missed.length, kind: 'wrong' },
    { key: 'practice.unanswered', value: unanswered.length, kind: 'unanswered' },
  ] as const;
  const action = missed.length ? 'retry' : unanswered.length ? 'resume' : revisit.length ? 'revisit' : 'fresh';

  useEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView?.({ block: 'start' });
  }, []);

  function topicLine(topic: Topic) {
    return <><MathText text={topic.title} /> {!scope && <GradeLabel grade={topic.grade} />}</>;
  }

  function topicScore(topic: Topic) {
    return t('practice.score', { correct: faNum(topic.correct), answered: faNum(topic.answered) });
  }

  async function startFresh() {
    if (!extension || fresh === 'loading') return;
    setFresh('loading');
    try {
      if (!await onFresh(extension.sample, extension.lesson)) setFresh('empty');
    } catch {
      setFresh('error');
    }
  }

  async function scheduleRecall() {
    if (!recallTopic || recallStatus === 'loading') return;
    setRecallStatus('loading');
    try {
      setRecallStatus(await onSchedule(recallTopic) ?? 'unavailable');
    } catch {
      setRecallStatus('error');
    }
  }

  const recap = [...missed, ...run.questions.filter((q) => run.answers.get(q.id) === getCorrectIndex(q))];
  return (
    <div className="reading-list stack practice-result">
      <header className="row spread bank-browse-header">
        <h1 className="page-title" ref={heading} tabIndex={-1}>{t(run.recall ? 'recall.result' : 'practice.result')}</h1>
        <button type="button" className="btn" disabled={fresh === 'loading' || recallStatus === 'loading'} onClick={onClose}>
          {t(returnHome ? 'recall.home' : 'practice.back')}
        </button>
      </header>

      <section className="practice-score inset-group stack" aria-label={t('practice.stats')}>
        {scope && <p className="practice-scope">{t('bank.gradeSubjectTitle', scope)}</p>}
        <div className="practice-score-head">
          <div className="practice-score-number">
            <strong>{faPercent(ratio, lang)}</strong>
            <span className="small muted">{t('practice.accuracy')}</span>
          </div>
          <div className="practice-score-copy">
            <strong>{t('practice.score', { correct: faNum(correct), answered: faNum(answered) })}</strong>
            <span className="small muted">{t(run.recall ? 'recall.duration' : 'practice.duration', { time: faDuration(run.durationSec, lang) })}</span>
          </div>
        </div>
        <div className="practice-distribution" aria-hidden="true">
          {segments.map(({ kind, value }) => value > 0 && <span key={kind} data-kind={kind} style={{ flexGrow: value }} />)}
        </div>
        <dl className="practice-counts">
          {segments.map(({ key, kind, value }) => (
            <div key={kind} data-kind={kind}><dt>{t(key)}</dt><dd>{faNum(value)}</dd></div>
          ))}
        </dl>
        {guessed > 0 && <p className="small muted">{t('practice.guessedCount', { count: faNum(guessed, lang) })}</p>}
        {comparison.total > 0 && (
          <div className="practice-comparison">
            <strong>{t('practice.comparison')}</strong>
            <p className="small">{t('practice.comparisonDetail', {
              total: faNum(comparison.total), before: faNum(comparison.before), after: faNum(comparison.after),
            })}</p>
          </div>
        )}
      </section>

      <section className="practice-next inset-group stack" aria-labelledby="practice-next-heading">
        <h2 id="practice-next-heading">{t('practice.next')}</h2>
        {action === 'retry' && priority && (
          <>
            <strong>{topicLine(priority)}</strong>
            <p>{t('practice.retryReason', { missed: faNum(priority.missed.length), answered: faNum(priority.answered) })}</p>
            <button type="button" className="btn btn-primary" onClick={() => onRepeat(missed)}>
              {t('practice.retry', { count: faNum(missed.length) })}
            </button>
          </>
        )}
        {action === 'revisit' && (
          <>
            <p>{t('practice.revisitReason')}</p>
            <button type="button" className="btn btn-primary" onClick={() => onRepeat(revisit)}>
              {t('practice.revisit', { count: faNum(revisit.length) })}
            </button>
          </>
        )}
        {action === 'fresh' && extension && (
          <>
            <strong>{topicLine(extension)}</strong>
            <p>{t('practice.freshReason')}</p>
            <button type="button" className="btn btn-primary" disabled={fresh === 'loading' || fresh === 'empty'} onClick={() => void startFresh()}>
              {t(fresh === 'loading' ? 'common.loading' : 'practice.fresh')}
            </button>
            {fresh === 'empty' && <p className="small" role="status">{t('practice.noFresh')}</p>}
            {fresh === 'error' && <p className="small" role="alert">{t('bank.loadError')}</p>}
          </>
        )}
        {unanswered.length > 0 && (
          <button type="button" className={action === 'resume' ? 'btn btn-primary' : 'btn'} onClick={() => onRepeat(unanswered)}>
            {t('practice.resume', { count: faNum(unanswered.length) })}
          </button>
        )}
      </section>

      {!run.recall && recallTopic && (
        <section className="practice-recall inset-group stack" aria-labelledby="practice-recall-heading">
          <h2 id="practice-recall-heading">{t('recall.title')}</h2>
          {typeof recallStatus === 'number' ? (
            <p role="status">{t('recall.scheduled', { date: faDate(recallStatus, { dateStyle: 'medium', timeStyle: 'short' }, lang) })}</p>
          ) : (
            <>
              <p>{t('recall.offer', { topic: recallTopic.title, hours: faNum(getPracticeRecallDelayHours(recallTopic.recallEvidence), lang) })}</p>
              <button type="button" className="btn" disabled={recallStatus === 'loading'} onClick={() => void scheduleRecall()}>
                {t(recallStatus === 'loading' ? 'common.loading' : 'recall.schedule')}
              </button>
              {recallStatus === 'unavailable' && <p className="small muted" role="status">{t('recall.tooFew')}</p>}
              {recallStatus === 'error' && <p className="small" role="alert">{t('recall.saveError')}</p>}
            </>
          )}
        </section>
      )}

      <section className="practice-insights" aria-label={t('practice.insights')}>
        <article className="inset-group" data-kind="correct">
          <h2>{t('practice.strength')}</h2>
          {strength ? <><strong>{topicLine(strength)}</strong><p>{topicScore(strength)}</p></> : <p>{t('practice.strengthPending')}</p>}
        </article>
        <article className="inset-group" data-kind="wrong">
          <h2>{t('practice.priority')}</h2>
          {priority ? <><strong>{topicLine(priority)}</strong><p>{topicScore(priority)}</p></> : <p>{t('practice.noMissed')}</p>}
        </article>
      </section>

      <details className="inset-group practice-detail">
        <summary>{t('practice.topics')}</summary>
        <ul className="practice-topic-list">
          {topics.map((topic) => (
            <li key={topic.id}>
              <span className="small muted">{subjectLabel(topic.sample.subject)}</span>
              <strong>{topicLine(topic)}</strong>
              <div className="row spread practice-topic-score">
                <span className="small muted">{topicScore(topic)}</span>
                <span>{faPercent(topic.correct / topic.answered, lang)}</span>
              </div>
              <div className="practice-topic-meter" aria-hidden="true"><span style={{ inlineSize: `${100 * topic.correct / topic.answered}%` }} /></div>
            </li>
          ))}
        </ul>
      </details>

      <details className="inset-group practice-detail">
        <summary>{t('practice.review')}</summary>
        <ul className="practice-answer-list">
          {recap.map((question) => {
            const open = activeQuestion === question.id;
            const selected = run.answers.get(question.id) ?? null;
            const isCorrect = selected === getCorrectIndex(question);
            return (
              <li key={question.id}>
                <button type="button" className="quiet-link inset-row practice-answer" aria-expanded={open}
                  onClick={() => setActiveQuestion(open ? undefined : question.id)}>
                  <span className="small" data-kind={isCorrect ? 'correct' : 'wrong'}>{t(isCorrect ? 'practice.correct' : 'practice.wrong')}</span>
                  <MathText text={question.question} />
                </button>
                {open && <div className="practice-review-question">
                  <QuestionView question={question} selected={selected} revealed
                    mistakeFeedback={selected !== null && !isCorrect &&
                      <MistakeCausePicker answer={studyMistakeAnswer(run.sessionId, question, selected, 'practice', run.guessed?.has(question.id))}
                        question={question} />} />
                </div>}
              </li>
            );
          })}
        </ul>
      </details>
    </div>
  );
}
