import { useI18n } from '../lib/i18n';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { AnswerRecord, Attempt } from '../data/schema';
import { db } from '../db/db';
import { getQuestion } from '../db/questions';
import { getSubject } from '../data/subjects';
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
  mid: 'var(--saffron)',
  weak: 'var(--wrong)',
};

export default function Report() {
  const { lang, t, subjectLabel } = useI18n();
  const { attemptId } = useParams();
  const { ids, pending, errors, addToReview } = useReviewQueueActions();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showQuestions, setShowQuestions] = useState(false);

  useEffect(() => {
    if (!attemptId) return;
    (async () => {
      const a = await db.attempts.get(attemptId);
      const ans = await db.answers.where('attemptId').equals(attemptId).toArray();
      setAttempt(a ?? null);
      setAnswers(ans);
      setLoading(false);
    })();
  }, [attemptId]);

  if (loading) return <p className="muted">{t('common.loading')}</p>;
  if (!attempt) {
    return (
      <div className="empty-state">
        <span className="emoji">🔍</span>
        <p>{t('report.notFound')}</p>
        <Link to="/exam" className="btn btn-primary">{t('common.newExam')}</Link>
      </div>
    );
  }

  const ratio = attempt.total ? attempt.score / attempt.total : 0;
  const topics = topicBreakdown(answers, getQuestion);
  const bySubject = subjectTopicBreakdown(topics);
  const weakest = weakestTopics(topics);
  const study = studyRecommendations(answers, getQuestion);
  const answerMap = new Map(answers.map((a) => [a.questionId, a]));

  return (
    <div className="stack">
      <h1 className="page-title">{t('report.title')}</h1>
      {attempt.mode === 'custom' && matchesPlanDiagnostic(readPlanDraft(), attempt.id) && (
        <div className="card plan-diagnostic-banner">
          <Link className="btn btn-primary" to={`/plan/setup?diagnosticAttemptId=${encodeURIComponent(attempt.id)}`}>
            {t('report.diagnosticDone')}
          </Link>
        </div>
      )}

      {/* خلاصه */}
      <div className="card stack">
        <div className="stat-tiles">
          <div className="stat-tile">
            <div className="stat-value" style={{ color: BAND_COLOR[perfBand(ratio)] }}>
              {faPercent(ratio)}
            </div>
            <div className="stat-label">{t('report.totalPercent')}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-value">
              {faNum(attempt.score)}/{faNum(attempt.total)}
            </div>
            <div className="stat-label">{t('report.correctAnswers')}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-value">{faDuration(attempt.durationSec, lang)}</div>
            <div className="stat-label">{t('report.elapsed')}</div>
          </div>
        </div>
        <p style={{ margin: 0, textAlign: 'center' }}>{overallMessage(attempt, lang)}</p>
        <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>
          {faDate(attempt.finishedAt, lang)}
        </p>
      </div>

      {/* نمودار مضمون‌به‌مضمون */}
      <div className="card">
        <h3>{t('report.subjectBreakdown')}</h3>
        {attempt.perSubject.map((s) => {
          const r = s.total ? s.correct / s.total : 0;
          const subj = getSubject(s.subject);
          return (
            <div key={s.subject} className="bar-row">
              <span className="small">
                {subj.icon} {subjectLabel(subj.id)}
              </span>
              <div
                className="bar-track"
                role="img"
                aria-label={t('report.subjectPercent', { subject: subjectLabel(subj.id), percent: faPercent(r) })}
              >
                <div
                  className="bar-fill"
                  style={{ width: `${r * 100}%`, background: BAND_COLOR[perfBand(r)] }}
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
        <div className="card">
          <h3>{t('report.weakestTopics')}</h3>
          <div className="filter-group">
            {weakest.map((t) => {
              const subj = getSubject(t.subject);
              return (
                <span
                  key={`${t.subject}::${t.topic}`}
                  className="chip"
                  style={{ borderColor: BAND_COLOR[perfBand(t.ratio)] }}
                >
                  {subj.icon} {t.topic} <GradeLabel grade={t.grade} /> · {faPercent(t.ratio)}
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
            const subj = getSubject(g.subject);
            return (
              <div key={g.subject}>
                <strong className="small">
                  {subj.icon} {subjectLabel(subj.id)}
                </strong>
                <div className="filter-group" style={{ marginTop: 'var(--space-1)' }}>
                  {g.topics.map((t) => (
                    <span
                      key={t.topic}
                      className="chip"
                      style={{ borderColor: BAND_COLOR[perfBand(t.ratio)] }}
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
        <div className="card">
          <h3>{t('report.studySuggestions')}</h3>
          {study.map((g) => {
            const subj = getSubject(g.subject);
            return (
              <div key={g.subject} style={{ marginBottom: 'var(--space-3)' }}>
                <strong className="small">
                  {subj.icon} {subjectLabel(subj.id)}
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
      <button className="btn btn-lg" onClick={() => setShowQuestions((s) => !s)}>
        {t(showQuestions ? 'report.closeQuestions' : 'report.reviewQuestions')}
      </button>
      {showQuestions && (
        <div className="stack">
          {attempt.questionIds.map((qid, i) => {
            const q = getQuestion(qid);
            if (!q) return null;
            const rec = answerMap.get(qid);
            const reviewError = errors.get(qid);
            return (
              <div key={qid} className="card">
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
                {rec?.selectedIndex == null && (
                  <p className="small" style={{ color: 'var(--unanswered)', margin: 0 }}>
                    {t('report.unanswered')}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="row">
        <Link to="/exam" className="btn btn-primary">{t('common.newExam')}</Link>
        <Link to="/review" className="btn">{t('common.goToReview')}</Link>
      </div>
    </div>
  );
}
