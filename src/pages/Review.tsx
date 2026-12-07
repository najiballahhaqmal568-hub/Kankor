import { useI18n } from '../lib/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Question, SrsCard } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import { getQuestion } from '../db/questions';
import { getDueCards, gradeCard } from '../db/reviewQueue';
import QuestionView from '../components/QuestionView';
import { faNum } from '../lib/format';

interface DueItem {
  card: SrsCard;
  question: Question;
}

export default function Review() {
  const { t } = useI18n();
  const [queue, setQueue] = useState<DueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pos, setPos] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [reviewedCount, setReviewedCount] = useState(0);

  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const gradingRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    setSaveError(false);
    try {
      const cards = await getDueCards();
      const items: DueItem[] = [];
      for (const card of cards) {
        const q = getQuestion(card.questionId);
        if (q) items.push({ card, question: q });
      }
      setQueue(items);
      setPos(0);
      setSelected(null);
      setReviewedCount(0);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const current = queue[pos];

  const grade = async (quality: number) => {
    if (!current || gradingRef.current) return;
    gradingRef.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      await gradeCard(current.question.id, quality);
      setReviewedCount((count) => count + 1);
      setPos(pos + 1);
      setSelected(null);
    } catch {
      setSaveError(true);
    } finally {
      gradingRef.current = false;
      setSaving(false);
    }
  };

  if (loading) return <p className="muted">{t('common.loading')}</p>;

  if (loadError) return (
    <div className="card stack">
      <p role="alert">{t('review.loadError')}</p>
      <button className="btn" onClick={load}>{t('common.retry')}</button>
    </div>
  );

  // حالت خالی
  if (queue.length === 0) {
    return (
      <div className="stack">
        <h1 className="page-title">{t('review.title')}</h1>
        <div className="empty-state card">
          <span className="emoji">🎉</span>
          <p>{t('review.empty')}</p>
          <p className="small muted">
            {t('review.queueDescription')}
          </p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link to="/bank" className="btn btn-primary">{t('common.practiceQuestions')}</Link>
            <Link to="/exam" className="btn">{t('common.startExam')}</Link>
          </div>
        </div>
      </div>
    );
  }

  // پایان جلسه
  if (pos >= queue.length) {
    return (
      <div className="stack">
        <h1 className="page-title">{t('review.title')}</h1>
        <div className="empty-state card">
          <span className="emoji">✅</span>
          <p>{t('review.done', { count: faNum(reviewedCount) })}</p>
          <button className="btn btn-primary" onClick={load}>
            {t('review.refresh')}
          </button>
        </div>
      </div>
    );
  }

  const q = current.question;
  const correct = selected != null && selected === getCorrectIndex(q);

  return (
    <div className="stack">
      <div className="row spread">
        <h1 className="page-title" style={{ margin: 0 }}>{t('review.title')}</h1>
        <span className="chip">
          {t('common.position', { current: faNum(pos + 1), total: faNum(queue.length) })}
        </span>
      </div>

      <div className="card">
        <QuestionView
          question={q}
          selected={selected}
          revealed={selected != null}
          onSelect={(i) => setSelected(i)}
        />
      </div>

      {saveError && <p className="card" role="alert">{t('review.saveError')}</p>}

      {selected == null ? (
        <p className="small muted">{t('review.chooseAnswer')}</p>
      ) : correct ? (
        <div className="stack">
          <p className="small" style={{ color: 'var(--correct)', margin: 0 }}>
            {t('review.rate')}
          </p>
          <div className="row">
            <button className="btn grow" disabled={saving} onClick={() => grade(3)}>{t('review.hard')}</button>
            <button className="btn grow" disabled={saving} onClick={() => grade(4)}>{t('review.good')}</button>
            <button className="btn btn-primary grow" disabled={saving} onClick={() => grade(5)}>{t('review.easy')}</button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <p className="small" style={{ color: 'var(--wrong)', margin: 0 }}>
            {t('review.tryAgainLater')}
          </p>
          <button className="btn btn-primary" disabled={saving} onClick={() => grade(2)}>
            {t('review.nextCard')}
          </button>
        </div>
      )}
    </div>
  );
}
