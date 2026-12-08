import { useConfirmSheet } from '../components/ConfirmSheet';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  buildFullExamBlueprintFromCounts, FULL_EXAM_MAX_QUESTIONS, getQuestionCountsBySubject,
} from '../db/questionQueries';
import type { ExamBlueprint, ExamMode, SubjectId } from '../data/schema';
import { getActiveExam, startExam } from '../db/examSession';
import { faDuration, faNum } from '../lib/format';

function sumCounts(counts: Partial<Record<SubjectId, number>>): number {
  let total = 0;
  for (const n of Object.values(counts)) total += n ?? 0;
  return total;
}

export default function ExamSetup() {
  const { lang, t, subjectLabel } = useI18n();
  const navigate = useNavigate();
  const confirm = useConfirmSheet();
  const [mode, setMode] = useState<Exclude<ExamMode, 'form'>>('full');
  const [subject, setSubject] = useState<SubjectId>('');
  const [custom, setCustom] = useState<Partial<Record<SubjectId, number>>>({});
  const [hasActive, setHasActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<TranslationKey>();
  const startingRef = useRef(false);

  useEffect(() => {
    getActiveExam().then((a) => setHasActive(!!a)).catch(() => setError('exam.checkIncompleteError'));
  }, []);

  const counts = useLiveQuery(() => getQuestionCountsBySubject().catch(() => null), []);
  const subjects = Object.keys(counts ?? {}).filter((id) => counts![id] > 0);
  const selectedSubject = subjects.includes(subject) ? subject : subjects[0] ?? '';
  const full = useMemo(() => buildFullExamBlueprintFromCounts(counts ?? {}), [counts]);
  const fullTotal = sumCounts(full.counts);

  const blueprint: ExamBlueprint = useMemo(() => {
    if (mode === 'full') return full;
    if (mode === 'subject') {
      const count = Math.min(10, counts?.[selectedSubject] ?? 0);
      const durationSec = Math.max(60, Math.round(count * full.durationSec / (fullTotal || 1)));
      return { mode, counts: { [selectedSubject]: count }, durationSec };
    }
    let remaining = FULL_EXAM_MAX_QUESTIONS;
    const selected = Object.fromEntries(Object.entries(custom).map(([id, wanted]) => {
      const count = Math.min(wanted ?? 0, counts?.[id] ?? 0, remaining);
      remaining -= count;
      return [id, count];
    }));
    return { mode, counts: selected, durationSec: (FULL_EXAM_MAX_QUESTIONS - remaining) * 60 };
  }, [mode, custom, counts, selectedSubject, full, fullTotal]);

  const totalQuestions = sumCounts(blueprint.counts);

  const begin = async () => {
    if (startingRef.current || totalQuestions === 0) return;
    startingRef.current = true;
    setError(undefined);
    try {
      const current = await getActiveExam();
      if (current && !await confirm({
        title: t('exam.replaceTitle'), description: t('exam.replaceIncomplete'),
        confirmLabel: t('common.startExam'), variant: 'destructive',
      })) return;
      setStarting(true);
      await startExam(blueprint, current?.attemptId ?? null);
      navigate('/exam/run');
    } catch {
      setError('exam.startError');
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  return (
    <div className="reading-list stack">
      <h1 className="page-title">{t('exam.title')}</h1>
      <div className="inset-group">
        <Link className="quiet-link inset-row" to="/forms">
          {t('forms.title')}<span className="row-chevron" aria-hidden="true" />
        </Link>
      </div>

      {error && <p className="card" role="alert">{t(error)}</p>}
      {counts === undefined && <p role="status">{t('common.loading')}</p>}
      {counts === null && <p className="card" role="alert">{t('bank.loadError')}</p>}

      {hasActive && (
        <div className="inset-group group-content">
          <p>{t('exam.incompleteNotice')}</p>
          <div className="row">
            <button className="btn btn-primary" onClick={() => navigate('/exam/run')}>
              {t('exam.resume')}
            </button>
          </div>
        </div>
      )}

      <div className="inset-group exam-modes">
        <button
          className="quiet-link inset-row exam-mode"
          aria-pressed={mode === 'full'}
          onClick={() => setMode('full')}
        >
          <strong>{t('exam.full')}</strong>
          <p className="small muted">
            {t('exam.fullDetails', { count: faNum(fullTotal), duration: faDuration(full.durationSec, lang) })}
          </p>
        </button>
        <button
          className="quiet-link inset-row exam-mode"
          aria-pressed={mode === 'subject'}
          onClick={() => setMode('subject')}
        >
          <strong>{t('exam.subject')}</strong>
          <p className="small muted">{t('exam.subjectDescription')}</p>
        </button>
        <button
          className="quiet-link inset-row exam-mode"
          aria-pressed={mode === 'custom'}
          onClick={() => setMode('custom')}
        >
          <strong>{t('exam.custom')}</strong>
          <p className="small muted">{t('exam.customDescription')}</p>
        </button>
      </div>

      {mode === 'subject' && (
        <div className="inset-group group-content">
          <p className="small muted">{t('exam.chooseSubject')}</p>
          <div className="filter-group">
            {subjects.map((id) => (
              <button
                key={id}
                className={`chip chip-btn ${selectedSubject === id ? 'active' : ''}`}
                aria-pressed={selectedSubject === id}
                onClick={() => setSubject(id)}
              >
                {subjectLabel(id)} ({faNum(counts?.[id] ?? 0)})
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === 'custom' && (
        <div className="inset-group group-content">
          <p className="small muted">{t('exam.chooseCounts')}</p>
          {subjects.map((id) => {
            const current = blueprint.counts[id] ?? 0;
            const available = counts?.[id] ?? 0;
            const max = Math.min(available, FULL_EXAM_MAX_QUESTIONS - totalQuestions + current);
            return (
              <div key={id} className="row spread inset-row exam-count-row">
                <span>
                  {subjectLabel(id)}{' '}
                  <span className="muted small">{t('exam.maxCount', { count: faNum(max) })}</span>
                </span>
                <input
                  type="number"
                  aria-label={subjectLabel(id)}
                  min={0}
                  step="1"
                  max={max}
                  value={current}
                  style={{ inlineSize: '5rem' }}
                  onChange={(event) => {
                    const value = Math.max(0, Math.min(max, Math.floor(Number(event.target.value) || 0)));
                    setCustom({ ...blueprint.counts, [id]: value });
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      <div className="inset-group group-content row spread">
        <div>
          <div className="small muted">{t('common.questionCount')}</div>
          <strong>{faNum(totalQuestions)}</strong>
        </div>
        <div>
          <div className="small muted">{t('exam.time')}</div>
          <strong>{faDuration(blueprint.durationSec, lang)}</strong>
        </div>
        <button className="btn btn-primary btn-lg" onClick={begin} disabled={starting || totalQuestions === 0}>
          {t('common.startExam')}
        </button>
      </div>
    </div>
  );
}
