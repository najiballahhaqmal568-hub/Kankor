import { useI18n } from '../lib/i18n';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getQuestions } from '../db/questions';
import {
  overallMessage,
  perfBand,
  studyRecommendations,
  subjectTopicBreakdown,
  topicBreakdown,
  weakestTopics,
} from '../logic/analytics';
import GradeLabel from '../components/GradeLabel';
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
  const { lang, t, subjectLabel } = useI18n();
  const { attemptId } = useParams();
  const { ids, pending, errors, addToReview } = useReviewQueueActions();
  const [showQuestions, setShowQuestions] = useState(false);
  const [expandedQuestion, setExpandedQuestion] = useState<string>();
  const report = useLiveQuery(async () => {
    if (!attemptId) return null;
    return db.transaction('r', db.attempts, db.answers, db.questions, async () => {
      const attempt = await db.attempts.get(attemptId);
      if (!attempt) return null;
      const answers = await db.answers.where('attemptId').equals(attemptId).toArray();
      const questions = await getQuestions(attempt.questionIds);
      return { attempt, answers, questions };
    }).catch(() => 'error' as const);
  }, [attemptId]);

  if (report === undefined) return <p className="muted">{t('common.loading')}</p>;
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
  const ratio = attempt.total ? attempt.score / attempt.total : 0;
  const topics = topicBreakdown(answers, getQuestion);
  const bySubject = subjectTopicBreakdown(topics);
  const weakest = weakestTopics(topics);
  const study = studyRecommendations(answers, getQuestion);
  const answerMap = new Map(answers.map((a) => [a.questionId, a]));

  return (
    <div className="reading-list report-list stack">
      <h1 className="page-title">{t('report.title')}</h1>
      {attempt.blueprint.form && <p className="muted form-report-title form-title" dir="auto">{attempt.blueprint.form.title}</p>}
      {attempt.mode === 'custom' && matchesPlanDiagnostic(readPlanDraft(), attempt.id) && (
        <div className="card plan-diagnostic-banner">
          <Link className="btn btn-primary" to={`/plan/setup?diagnosticAttemptId=${encodeURIComponent(attempt.id)}`}>
            {t('report.diagnosticDone')}
          </Link>
        </div>
      )}

      <dl className="plain-stats inset-group">
        <div><dt>{t('report.totalPercent')}</dt><dd style={{ color: BAND_COLOR[perfBand(ratio)] }}>{faPercent(ratio)}</dd></div>
        <div><dt>{t('report.correctAnswers')}</dt><dd>{faNum(attempt.score)} / {faNum(attempt.total)}</dd></div>
        <div><dt>{t('report.elapsed')}</dt><dd>{faDuration(attempt.durationSec, lang)}</dd></div>
      </dl>
      <p className="quiet-meta">{faDate(attempt.finishedAt, lang)} · {overallMessage(attempt, lang)}</p>

      {/* نمودار مضمون‌به‌مضمون */}
      <div className="settings-section inset-group">
        <h3>{t('report.subjectBreakdown')}</h3>
        {attempt.perSubject.map((s) => {
          const r = s.total ? s.correct / s.total : 0;
          return (
            <div key={s.subject} className="bar-row">
              <span className="small">
                {subjectLabel(s.subject)}
              </span>
              <div
                className="bar-track"
                role="img"
                  aria-label={t('report.subjectPercent', { subject: subjectLabel(s.subject), percent: faPercent(r) })}
              >
                <div
                  className="bar-fill"
                  style={{ inlineSize: `${r * 100}%`, background: BAND_COLOR[perfBand(r)] }}
                />
              </div>
              <span className="small" style={{ textAlign: 'start' }}>
                {faNum(s.correct)}/{faNum(s.total)}
              </span>
            </div>
          );
        })}
      </div>

      {/* ضعیف‌ترین مباحث */}
      {weakest.length > 0 && (
        <div className="settings-section inset-group">
          <h3>{t('report.weakestTopics')}</h3>
          <div className="filter-group">
            {weakest.map((t) => {
              return (
                <span
                  key={`${t.subject}::${t.topic}`}
                  className="chip"
                >
                  {subjectLabel(t.subject)} · {t.topic} <GradeLabel grade={t.grade} /> · {faPercent(t.ratio)}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* تفکیک بر اساس مضمون و مبحث */}
      {bySubject.length > 0 && (
        <div className="card stack">
          <h3>{t('report.topicBreakdown')}</h3>
          {bySubject.map((g) => {
            return (
              <div key={g.subject}>
                <strong className="small">
                  {subjectLabel(g.subject)}
                </strong>
                <div className="filter-group" style={{ marginBlockStart: 'var(--space-1)' }}>
                  {g.topics.map((t) => (
                    <span
                      key={t.topic}
                      className="chip"
                    >
                      {t.topic} <GradeLabel grade={t.grade} /> · {faNum(t.correct)}/{faNum(t.total)} · {faPercent(t.ratio)}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* پیشنهاد مطالعه */}
      {study.length > 0 && (
        <div className="settings-section inset-group">
          <h3>{t('report.studySuggestions')}</h3>
          {study.map((g) => {
            return (
              <div key={g.subject} style={{ marginBlockEnd: 'var(--space-3)' }}>
                <strong className="small">
                  {subjectLabel(g.subject)}
                </strong>
                <ul style={{ margin: 'var(--space-1) 0', paddingInlineStart: '1.2rem' }}>
                  {g.items.map((it) => (
                    <li key={it.questionId} className="small muted">
                      <MathText text={it.hint} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {/* مرور سؤال‌به‌سؤال */}
      <section className="report-review quiet-list inset-group">
        <button type="button" className="quiet-link inset-row" aria-expanded={showQuestions} aria-controls="report-questions"
          onClick={() => setShowQuestions((current) => !current)}>
          {t(showQuestions ? 'report.closeQuestions' : 'report.reviewQuestions')}
          <span className="row-chevron" aria-hidden="true" />
        </button>
        <div id="report-questions" hidden={!showQuestions}>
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
                <button type="button" className="quiet-link inset-row" aria-expanded={open}
                  onClick={() => setExpandedQuestion(open ? undefined : qid)}>
                  <span>
                    <span className="bank-stem"><MathText text={q.question} /></span>
                    <span className="quiet-meta">
                      {faNum(i + 1)} · {rec?.selectedIndex == null ? t('study.map.unanswered')
                        : t(rec.correct ? 'report.correctAnswers' : 'report.incorrect')}
                    </span>
                  </span>
                  <span className="row-chevron" aria-hidden="true" />
                </button>
                {open && (
                  <div className="report-question-body">
                    <QuestionView
                      question={q}
                      index={i}
                      total={attempt.questionIds.length}
                      selected={rec?.selectedIndex ?? null}
                      revealed
                      inReviewQueue={ids.has(qid)}
                      addingToReview={pending.has(qid)}
                      onAddToReview={() => addToReview(q)}
                    />
                    {reviewError && <p className="small muted" role="alert">{t(reviewError)}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="row">
        <Link to="/exam" className="btn btn-primary">{t('common.newExam')}</Link>
        <Link to="/review" className="btn">{t('common.goToReview')}</Link>
      </div>
    </div>
  );
}
