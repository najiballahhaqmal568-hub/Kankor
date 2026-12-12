import { useI18n } from '../lib/i18n';
import MistakeCausePicker from '../components/MistakeCausePicker';
import MistakeDnaCard from '../components/MistakeDnaCard';
import StudyRoiCard from '../components/StudyRoiCard';
import TimeAutopsyCard from '../components/TimeAutopsyCard';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getExamQuestions } from '../db/questions';
import { isWrongAnswer } from '../db/mistakeAnswers';
import {
  overallMessage,
  perfBand,
  studyRecommendations,
  subjectTopicBreakdown,
  topicBreakdown,
  weakestTopics,
} from '../logic/analytics';
import { computeMistakeDna, computeTimeAutopsy } from '../logic/mistakeAnalytics';
import SubjectBadge from '../components/SubjectBadge';
import SubjectAccuracy, { SubjectAccuracySkeleton } from '../components/SubjectAccuracy';
import { SkeletonBar } from '../components/Skeleton';
import StatsStrip from '../components/StatsStrip';
import StudyPriorityMap from '../components/StudyPriorityMap';
import SpeedAccuracy from '../components/SpeedAccuracy';
import ResultShare from '../components/ResultShare';
import ProgressRing from '../components/ProgressRing';
import { ContextBackLink } from '../components/ContextNavigation';
import DetailPage from '../components/DetailPage';
import { challengeDateRange } from '../lib/weeklyChallenge';
import { analyzeExamPace } from '../lib/examTiming';
import { examConfidence } from '../lib/examConfidence';
import GradeLabel from '../components/GradeLabel';
import LiveQuestionBookmarkNote from '../components/QuestionBookmarkNote';
import { retryMissedIds } from '../lib/retryMissed';
import QuestionView from '../components/QuestionView';
import MathText from '../components/MathText';
import { useReviewQueueActions } from '../lib/useReviewQueueActions';
import { faDate, faDuration, faNum, faPercent } from '../lib/format';
import { matchesPlanDiagnostic, readPlanDraft } from '../lib/planDraft';

const BAND_COLOR: Record<string, string> = {
  good: 'var(--correct)',
  mid: 'var(--warning)',
  weak: 'var(--wrong)',
};

export default function Report() {
  const { lang, t } = useI18n();
  const { attemptId } = useParams();
  const { ids, pending, errors, addToReview } = useReviewQueueActions();
  const [showQuestions, setShowQuestions] = useState(false);
  const [expandedQuestion, setExpandedQuestion] = useState<string>();
  const [jump, setJump] = useState<{ position: number }>();
  const review = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!jump) return;
    const target = review.current?.querySelector<HTMLButtonElement>(`[data-review-position="${jump.position}"]`);
    target?.scrollIntoView?.({ block: 'start' });
    target?.focus({ preventScroll: true });
  }, [jump]);
  const report = useLiveQuery(async () => {
    if (!attemptId) return null;
    return db.transaction('r', db.attempts, db.answers, db.questions, async () => {
      const attempt = await db.attempts.get(attemptId);
      if (!attempt) return null;
      const answers = await db.answers.where('attemptId').equals(attemptId).toArray();
      const questions = await getExamQuestions(attempt.mode, attempt.questionIds);
      return { attempt, answers, questions };
    }).catch(() => 'error' as const);
  }, [attemptId]);
  const labels = [t('report.totalPercent'), t('report.correctAnswers'), t('report.elapsed')];

  if (report === undefined) return (
    <DetailPage pending header={<>
        <div className="detail-toolbar"><ContextBackLink compact to="/exam" label="app.exam" /></div>
        <h1 className="page-title report-heading">{t('report.title')}</h1>
    </>}>
      <StatsStrip labels={labels} firstValueRing />
      <p className="quiet-meta report-details" aria-hidden="true"><SkeletonBar width="85%" /><br />
        <SkeletonBar width="55%" /></p>
      <SkeletonBar className="skeleton-control report-retry" />
      <div className="inset-group group-content stack" aria-hidden="true"><SkeletonBar className="skeleton-control" /></div>
      <SubjectAccuracySkeleton />
    </DetailPage>
  );
  if (report === 'error') return <p className="card" role="alert">{t('report.loadError')}</p>;
  if (!report) {
    return (
      <div className="empty-state">
        <p>{t('report.notFound')}</p>
        <Link to="/exam" className="btn btn-primary">{t('common.newExam')}</Link>
      </div>
    );
  }

  const { attempt, answers, questions } = report;
  const questionsById = new Map(questions.map((question) => [question.id, question]));
  const getQuestion = (id: string) => questionsById.get(id);
  const diagnostic = attempt.mode === 'diagnostic';
  const pace = analyzeExamPace(attempt, answers);
  const ratio = attempt.total ? attempt.score / attempt.total : 0;
  const topics = topicBreakdown(answers, getQuestion);
  const bySubject = subjectTopicBreakdown(topics);
  const weakest = weakestTopics(topics);
  const study = studyRecommendations(answers, getQuestion);
  const answerMap = new Map(answers.map((a) => [a.questionId, a]));
  const missedIds = retryMissedIds(attempt, answers, new Set(questionsById.keys()));
  const confidence = examConfidence(attempt, answers);
  const autopsy = computeTimeAutopsy({
    durationSec: attempt.blueprint.durationSec,
    totalQuestions: attempt.total,
    answers: answers.map((answer) => ({
      questionId: answer.questionId,
      subject: answer.subject,
      topic: answer.topic ?? getQuestion(answer.questionId)?.topic,
      isCorrect: answer.correct,
      isAnswered: answer.selectedIndex != null,
      timeSpentMs: answer.timeSpentMs,
    })),
  });
  const dna = computeMistakeDna(answers.filter(isWrongAnswer), 'exam');
  const reviewPositions = new Map(attempt.questionIds.flatMap((id, i) => questionsById.has(id) ? [[id, i + 1] as const] : []));

  function reviewQuestion(position: number, id: string) {
    setShowQuestions(true);
    setExpandedQuestion(id);
    setJump({ position });
  }

  return (
    <DetailPage className="report-list" header={<>
        <div className="detail-toolbar">
          <ContextBackLink compact to="/exam" label="app.exam" />
          <ResultShare key={attempt.id} attempt={attempt} averageSec={pace?.averageSec} />
        </div>
        <h1 className="page-title report-heading">{t(attempt.mode === 'weekly' ? 'weekly.title' : diagnostic ? 'diagnostic.title'
          : attempt.mode === 'duel' ? 'duel.reportTitle' : attempt.mode === 'teacher' ? 'teacher.reportTitle' : 'report.title')}</h1>
    </>}>
      <StatsStrip labels={labels} firstValueRing values={[
        <ProgressRing ratio={ratio} />, `${faNum(attempt.score)} / ${faNum(attempt.total)}`, faDuration(attempt.durationSec, lang),
      ]} firstValueStyle={{ color: BAND_COLOR[perfBand(ratio)] }} />
      <div className="quiet-meta report-details num-tabular">
        {attempt.challengeId && <div>{challengeDateRange(attempt.challengeId, lang)}</div>}
        {attempt.blueprint.form && <div className="form-report-title form-title" dir="auto">{attempt.blueprint.form.title}</div>}
        {attempt.blueprint.teacherTitle && <div className="form-report-title form-title" dir="auto">{attempt.blueprint.teacherTitle}</div>}
        <div>{faDate(attempt.finishedAt, lang)} · {overallMessage(attempt, lang)}</div>
      </div>
      {(confidence.fiftyFifty.total > 0 || confidence.flagged.total > 0) && (
        <section className="inset-group group-content confidence-card" aria-label={t('report.confidenceTitle')}>
          <h2>{t('report.confidenceTitle')}</h2>
          <dl>
            {(['fiftyFifty', 'flagged'] as const).map((mark) => {
              const { correct, answered, total } = confidence[mark];
              return <div key={mark} className="confidence-result" data-confidence={mark}>
                <dt>{t(mark === 'fiftyFifty' ? 'study.fiftyFifty' : 'study.map.flagged')}</dt>
                <dd className="num-tabular">{t('report.confidenceResult', {
                  correct: faNum(correct), answered: faNum(answered), total: faNum(total),
                })}</dd>
              </div>;
            })}
          </dl>
        </section>
      )}
      {attempt.mode === 'custom' && matchesPlanDiagnostic(readPlanDraft(), attempt.id) && (
        <div className="inset-group group-content plan-diagnostic-banner">
          <Link className="btn btn-primary" to={`/plan/setup?diagnosticAttemptId=${encodeURIComponent(attempt.id)}`}>
            {t('report.diagnosticDone')}
          </Link>
        </div>
      )}

      {missedIds.length > 0 ? (
        <Link className="btn btn-primary report-retry num-tabular" to={`/bank?${new URLSearchParams({ retry: attempt.id })}`}>
          {t('report.retryMissed', { count: faNum(missedIds.length) })}
        </Link>
      ) : attempt.total > 0 && attempt.score === attempt.total ? (
        <p className="chip report-perfect">{t('report.perfect')}</p>
      ) : (
        <p className="small muted">{t('report.retryUnavailable')}</p>
      )}

      {attempt.mode === 'duel' && <Link className="btn report-duel" to={`/duel?${new URLSearchParams({ attempt: attempt.id })}`}>
        {t('duel.resultEntry')}
      </Link>}

      {diagnostic
        ? <StudyPriorityMap subjects={attempt.perSubject} answers={answers} />
        : <SubjectAccuracy rows={attempt.perSubject} showCount />}
      {pace && <SpeedAccuracy pace={pace} available={new Set(questionsById.keys())} onReview={reviewQuestion} />}
      {autopsy.hasTimingData && <TimeAutopsyCard autopsy={autopsy} questions={reviewPositions} onReview={reviewQuestion} />}
      <MistakeDnaCard key={`dna-${attempt.id}`} dna={dna} />
      <StudyRoiCard />

      {!diagnostic && weakest.length > 0 && (
        <section className="inset-group">
          <h2 className="inset-row group-heading">{t('report.weakestTopics')}</h2>
          <ul className="report-topics">
            {weakest.map(({ subject, topic, grade, ratio }) => (
              <li key={`${subject}::${topic}`} className="inset-row row spread">
                <span><SubjectBadge subject={subject} variant="inline" /> · {topic} <GradeLabel grade={grade} /></span>
                <bdi className="muted num-tabular">{faPercent(ratio)}</bdi>
              </li>
            ))}
          </ul>
        </section>
      )}

      {bySubject.length > 0 && (
        <section className="inset-group">
          <h2 className="inset-row group-heading">{t('report.topicBreakdown')}</h2>
          {bySubject.map(({ subject, topics }) => (
            <div key={subject} className="inset-row group-content stack">
              <strong><SubjectBadge subject={subject} variant="inline" /></strong>
              <ul className="report-topics">
                {topics.map(({ topic, grade, correct, total, ratio }) => (
                  <li key={topic} className="row spread">
                    <span>{topic} <GradeLabel grade={grade} /></span>
                    <bdi className="muted num-tabular">{faNum(correct)} / {faNum(total)} · {faPercent(ratio)}</bdi>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {study.length > 0 && (
        <section className="inset-group">
          <h2 className="inset-row group-heading">{t('report.studySuggestions')}</h2>
          {study.map(({ subject, items }) => (
            <div key={subject} className="inset-row group-content stack">
              <strong><SubjectBadge subject={subject} variant="inline" /></strong>
              <ul className="report-topics">
                {items.map(({ questionId, hint }) => (
                  <li key={questionId} className="muted"><MathText text={hint} /></li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {/* مرور سؤال‌به‌سؤال */}
      <section className="report-review quiet-list inset-group">
        <button type="button" className="quiet-link inset-row" aria-expanded={showQuestions} aria-controls="report-questions"
          onClick={() => setShowQuestions((current) => !current)}>
          {t(showQuestions ? 'report.closeQuestions' : 'report.reviewQuestions')}
          <span className="row-chevron" aria-hidden="true" />
        </button>
        <div id="report-questions" ref={review} hidden={!showQuestions}>
          {showQuestions && questions.length < attempt.questionIds.length && (
            <p className="muted" role="status">{t('report.missingPackQuestions')}</p>
          )}
          {showQuestions && attempt.questionIds.map((qid, i) => {
            const q = getQuestion(qid);
            if (!q) return null;
            const rec = answerMap.get(qid);
            const reviewError = errors.get(qid);
            const open = expandedQuestion === qid;
            return (
              <div key={qid} className="report-question-row">
                <button type="button" className="quiet-link inset-row" data-review-position={i + 1} aria-expanded={open}
                  onClick={() => setExpandedQuestion(open ? undefined : qid)}>
                  <span>
                    <span className="bank-stem"><MathText text={q.question} /></span>
                    <span className="quiet-meta num-tabular">
                      {faNum(i + 1)} · {rec?.selectedIndex == null ? t('study.map.unanswered')
                        : t(rec.correct ? 'report.correctAnswers' : 'report.incorrect')}
                    </span>
                  </span>
                  <span className="row-chevron" aria-hidden="true" />
                </button>
                {open && (
                  <div className="report-question-body">
                    <QuestionView
                      allowReporting
                      question={q}
                      index={i}
                      total={attempt.questionIds.length}
                      selected={rec?.selectedIndex ?? null}
                      revealed
                      inReviewQueue={ids.has(qid)}
                      addingToReview={pending.has(qid)}
                      onAddToReview={() => addToReview(q)}
                      mistakeFeedback={rec && isWrongAnswer(rec) && <MistakeCausePicker answer={rec} question={q} />}
                    />
                    <LiveQuestionBookmarkNote key={qid} questionId={qid} />
                    {reviewError && <p className="small muted" role="alert">{t(reviewError)}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <Link to="/family-report" className="inset-group quiet-link inset-row">
        {t('family.title')}<span className="row-chevron" aria-hidden="true" />
      </Link>
      <div className="row">
        <Link to="/exam" className="btn btn-primary">{t('common.newExam')}</Link>
        <Link to="/review" className="btn">{t('common.goToReview')}</Link>
      </div>
    </DetailPage>
  );
}
