import { useConfirmSheet } from '../components/ConfirmSheet';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  buildDiagnosticBlueprintFromCounts, buildFullExamBlueprintFromCounts, FULL_EXAM_MAX_QUESTIONS, facetSubjectCounts, getQuestionFacets, getQuickDiagnosticBlueprint,
} from '../db/questionQueries';
import type { ExamBlueprint, ExamMode, SubjectId } from '../data/schema';
import { getActiveExam, startExam } from '../db/examSession';
import { buildWeeklyChallenge, currentChallengeId } from '../lib/weeklyChallenge';
import { faDuration, faNum } from '../lib/format';

import ChromeIcon from '../components/ChromeIcon';
import SubjectBadge from '../components/SubjectBadge';
import WeeklyChallengeCard from '../components/WeeklyChallengeCard';

function sumCounts(counts: Partial<Record<SubjectId, number>>): number {
  let total = 0;
  for (const n of Object.values(counts)) total += n ?? 0;
  return total;
}

export default function ExamSetup() {
  const { lang, t, subjectLabel } = useI18n();
  const navigate = useNavigate();
  const confirm = useConfirmSheet();
  const [params] = useSearchParams();
  const preset = params.get('mode');
  const [selectedMode, setMode] = useState<Exclude<ExamMode, 'form' | 'duel' | 'teacher'> | 'mixed'>(
    preset === 'weekly' || preset === 'diagnostic' || preset === 'full' ? preset : 'mixed',
  );
  const [size, setSize] = useState(20);
  const [minutes, setMinutes] = useState(25);
  const [subject, setSubject] = useState<SubjectId>('');
  const [custom, setCustom] = useState<Partial<Record<SubjectId, number>>>({});
  const [hasActive, setHasActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<TranslationKey>();
  const startingRef = useRef(false);

  useEffect(() => {
    getActiveExam().then((a) => setHasActive(!!a)).catch(() => setError('exam.checkIncompleteError'));
  }, []);

  const quick = useLiveQuery(() => selectedMode === 'diagnostic'
    ? getQuickDiagnosticBlueprint().catch(() => null) : Promise.resolve(undefined), [selectedMode]);
  const facets = useLiveQuery(() => getQuestionFacets().catch(() => null), []);
  const counts = useMemo(() => facets ? facetSubjectCounts(facets) : facets, [facets]);
  const subjects = Object.keys(counts ?? {}).filter((id) => counts![id] > 0);
  const selectedSubject = subjects.includes(subject) ? subject : subjects[0] ?? '';
  const full = useMemo(() => buildFullExamBlueprintFromCounts(counts ?? {}), [counts]);
  const fullTotal = sumCounts(full.counts);

  const mode = selectedMode === 'mixed' && size > fullTotal ? 'full' : selectedMode;
  const modeLabel = {
    mixed: 'exam.preset', full: 'exam.full', subject: 'exam.subject', custom: 'exam.custom',
    weekly: 'weekly.title', diagnostic: 'diagnostic.title',
  } as const;

  const challengeId = currentChallengeId();
  const blueprint: ExamBlueprint = useMemo(() => {
    if (mode === 'mixed') {
      return { ...buildDiagnosticBlueprintFromCounts(counts ?? {}, size), durationSec: minutes * 60 };
    }
    if (mode === 'weekly') return buildWeeklyChallenge(challengeId).blueprint;
    if (mode === 'full') return full;
    if (mode === 'diagnostic') return quick ?? { mode, counts: {}, durationSec: 0 };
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
  }, [mode, size, minutes, challengeId, quick, custom, counts, selectedSubject, full, fullTotal]);

  const totalQuestions = sumCounts(blueprint.counts);

  const begin = async () => {
    if (startingRef.current || totalQuestions === 0) return;
    startingRef.current = true;
    setError(undefined);
    try {
      const current = await getActiveExam();
      const next = blueprint.mode === 'weekly' ? { ...blueprint, challengeId: currentChallengeId() } : blueprint;
      if (next.challengeId && current?.challengeId === next.challengeId) {
        navigate('/exam/run');
        return;
      }
      if (current && !await confirm({
        title: t('exam.replaceTitle'), description: t('exam.replaceIncomplete'),
        confirmLabel: t('common.startExam'), variant: 'destructive',
      })) return;
      setStarting(true);
      await startExam(next, current?.attemptId ?? null);
      navigate('/exam/run');
    } catch {
      setError('exam.startError');
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  return (
    <div className="reading-list stack exam-setup">
      <header className="exam-heading">
        <div>
          <h1 id="exam-heading" className="page-title">{t('exam.title')}</h1>
          <span className="small muted">{t('exam.offline')}</span>
        </div>
        <div className="exam-photo" aria-hidden="true" />
      </header>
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
      <section className="exam-panel stack" aria-labelledby="exam-modes-title">
        <h2 id="exam-modes-title">{t('exam.modes')}</h2>
        <div className="exam-modes" role="group" aria-labelledby="exam-modes-title">
          {(['mixed', 'full', 'subject', 'custom', 'diagnostic', 'weekly'] as const).map(choice => (
            <button type="button" key={choice} className="btn exam-mode" aria-pressed={mode === choice}
              disabled={choice === 'mixed' && fullTotal < 20}
              onClick={() => {
                if (choice === 'mixed' && size > fullTotal) setSize(20);
                setMode(choice);
              }}>{t(modeLabel[choice])}</button>
          ))}
        </div>
        {mode === 'mixed' && <>
          <fieldset className="exam-presets">
            <legend>{t('common.questionCount')}</legend>
            {[20, 40, 80].map(n => (
              <button type="button" className="btn" key={n} disabled={n > fullTotal}
                aria-pressed={mode === 'mixed' && size === n}
                onClick={() => { setSize(n); setMode('mixed'); }}>
                {t('packs.count', { count: faNum(n, lang) })}
              </button>
            ))}
          </fieldset>
          <fieldset className="exam-presets">
            <legend>{t('exam.time')}</legend>
            {[25, 50, 90].map(n => (
              <button type="button" className="btn" key={n} disabled={fullTotal < 20}
                aria-pressed={mode === 'mixed' && minutes === n}
                onClick={() => { setMinutes(n); if (size > fullTotal) setSize(20); setMode('mixed'); }}>
                {faNum(n, lang)} {t('common.minute')}
              </button>
            ))}
          </fieldset>
        </>}
        {mode !== 'mixed' && <p className="small muted exam-mode-help">
          {mode === 'full' ? t('study.bookletReason')
            : mode === 'weekly' ? t('weekly.description')
              : mode === 'diagnostic' ? t('diagnostic.description', { count: faNum(totalQuestions, lang) })
                : t(mode === 'subject' ? 'exam.subjectDescription' : 'exam.customDescription')}
        </p>}
      </section>
      {mode === 'weekly' && <WeeklyChallengeCard />}
      {mode === 'diagnostic' && quick === undefined && <p role="status">{t('common.loading')}</p>}
      {mode === 'diagnostic' && quick === null && <p role="alert">{t('bank.loadError')}</p>}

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
                <SubjectBadge subject={id} variant="pill" />
                <bdi className="num-tabular">{faNum(counts?.[id] ?? 0)}</bdi>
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
                  <SubjectBadge subject={id} variant="inline" />{' '}
                  <span className="muted small num-tabular">{t('exam.maxCount', { count: faNum(max) })}</span>
                </span>
                <input
                  type="number"
                  aria-label={subjectLabel(id)}
                  className="num-tabular"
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

      <div className="exam-launch">
        <button className="btn btn-primary" onClick={begin} disabled={starting || totalQuestions === 0}
          aria-describedby="exam-summary">
          {t('common.startExam')}<ChromeIcon name="forward" />
        </button>
        <span id="exam-summary" className="small num-tabular" aria-live="polite">{t('exam.fullDetails', {
          count: faNum(totalQuestions, lang), duration: faDuration(blueprint.durationSec, lang),
        })}</span>
      </div>

      <div className="inset-group exam-links">
        <Link className="quiet-link inset-row" to="/forms">
          {t('forms.title')}<span className="row-chevron" aria-hidden="true" />
        </Link>
        <Link className="quiet-link inset-row" to="/duel">
          {t('duel.title')}<span className="row-chevron" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
