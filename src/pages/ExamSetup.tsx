import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FULL_EXAM_DURATION_SEC,
  FULL_EXAM_TOTAL,
  SUBJECTS,
  countQuestionsBySubject,
  fullExamBlueprint,
  subjectBlueprint,
} from '../data/subjects';
import { ALL_QUESTIONS } from '../data/bank';
import type { ExamBlueprint, ExamMode, SubjectId } from '../data/schema';
import { getActiveExam, startExam } from '../db/examSession';
import { faDuration, faNum } from '../lib/format';

const AVAILABLE = countQuestionsBySubject(ALL_QUESTIONS);

function sumCounts(counts: Partial<Record<SubjectId, number>>): number {
  let total = 0;
  for (const n of Object.values(counts)) total += n ?? 0;
  return total;
}

export default function ExamSetup() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<ExamMode>('full');
  const [subject, setSubject] = useState<SubjectId>(SUBJECTS[0]?.id ?? '');
  const [custom, setCustom] = useState<Partial<Record<SubjectId, number>>>({});
  const [hasActive, setHasActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const startingRef = useRef(false);

  useEffect(() => {
    getActiveExam().then((a) => setHasActive(!!a)).catch(() => setError('بررسی آزمون نیمه‌کاره ممکن نشد.'));
  }, []);

  const blueprint: ExamBlueprint = useMemo(() => {
    if (mode === 'full') return fullExamBlueprint();
    if (mode === 'subject') {
      const count = Math.min(10, AVAILABLE.get(subject) ?? 0);
      return subjectBlueprint(subject, count);
    }
    const counts = Object.fromEntries(
      Object.entries(custom).filter(([, n]) => n && n > 0),
    ) as Partial<Record<SubjectId, number>>;
    const total = sumCounts(counts);
    return { mode: 'custom', counts, durationSec: total * 60 };
  }, [mode, subject, custom]);

  const totalQuestions = sumCounts(blueprint.counts);

  const begin = async () => {
    if (startingRef.current || totalQuestions === 0) return;
    startingRef.current = true;
    setStarting(true);
    setError('');
    try {
      const current = await getActiveExam();
      if (current && !confirm('یک آزمون نیمه‌کاره دارید. با شروع آزمون جدید، پاسخ‌های قبلی پاک می‌شود. ادامه می‌دهید؟')) return;
      await startExam(blueprint, current?.attemptId ?? null);
      navigate('/exam/run');
    } catch {
      setError('شروع آزمون ممکن نشد. دوباره تلاش کنید.');
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  return (
    <div className="stack">
      <h1 className="page-title">شبیه‌ساز آزمون</h1>

      {error && <p className="card" role="alert">{error}</p>}

      {hasActive && (
        <div className="card" style={{ borderColor: 'var(--saffron)' }}>
          <p>یک آزمون نیمه‌کاره دارید.</p>
          <div className="row">
            <button className="btn btn-primary" onClick={() => navigate('/exam/run')}>
              ادامه آزمون
            </button>
          </div>
        </div>
      )}

      <div className="row" style={{ gap: 'var(--space-3)' }}>
        <button
          className={`card select-card grow ${mode === 'full' ? 'selected' : ''}`}
          onClick={() => setMode('full')}
        >
          <strong>آزمون کامل</strong>
          <p className="small muted">
            {faNum(FULL_EXAM_TOTAL)} سؤال · {faDuration(FULL_EXAM_DURATION_SEC)}
          </p>
        </button>
        <button
          className={`card select-card grow ${mode === 'subject' ? 'selected' : ''}`}
          onClick={() => setMode('subject')}
        >
          <strong>آزمون مضمونی</strong>
          <p className="small muted">تمرکز روی یک مضمون</p>
        </button>
        <button
          className={`card select-card grow ${mode === 'custom' ? 'selected' : ''}`}
          onClick={() => setMode('custom')}
        >
          <strong>آزمون سفارشی</strong>
          <p className="small muted">انتخاب مضامین و تعداد</p>
        </button>
      </div>

      {mode === 'subject' && (
        <div className="card">
          <p className="small muted">مضمون را انتخاب کنید</p>
          <div className="filter-group">
            {SUBJECTS.map((s) => (
              <button
                key={s.id}
                className={`chip chip-btn ${subject === s.id ? 'active' : ''}`}
                onClick={() => setSubject(s.id)}
              >
                {s.icon} {s.name} ({faNum(AVAILABLE.get(s.id) ?? 0)})
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === 'custom' && (
        <div className="card stack">
          <p className="small muted">تعداد سؤال هر مضمون را تعیین کنید</p>
          {SUBJECTS.map((s) => (
            <div key={s.id} className="row spread">
              <span>
                {s.icon} {s.name} <span className="muted small">(حداکثر {faNum(AVAILABLE.get(s.id) ?? 0)})</span>
              </span>
              <input
                type="number"
                min={0}
                step="1"
                max={AVAILABLE.get(s.id) ?? 0}
                value={custom[s.id] ?? 0}
                style={{ inlineSize: '5rem' }}
                onChange={(e) => {
                  const v = Math.max(0, Math.min(AVAILABLE.get(s.id) ?? 0, Math.floor(Number(e.target.value) || 0)));
                  setCustom((c) => ({ ...c, [s.id]: v }));
                }}
              />
            </div>
          ))}
        </div>
      )}

      <div className="card row spread">
        <div>
          <div className="small muted">تعداد سؤال</div>
          <strong>{faNum(totalQuestions)}</strong>
        </div>
        <div>
          <div className="small muted">زمان</div>
          <strong>{faDuration(blueprint.durationSec)}</strong>
        </div>
        <button className="btn btn-primary btn-lg" onClick={begin} disabled={starting || totalQuestions === 0}>
          شروع آزمون
        </button>
      </div>
    </div>
  );
}
