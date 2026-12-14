import { ContextBackLink } from '../components/ContextNavigation';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalcArt, CalcIcon } from '../components/CalcArt';
import ProgressRing from '../components/ProgressRing';
import CalcExercise from '../components/CalcExercise';
import { StudyBar, StudyDock, useStudyStart } from '../components/StudyControls';
import { CALC_CATEGORIES, CALC_PACE_TARGET_SECONDS, CALC_ROUND_SIZE, type CalcCategory, type CalcClubRecord } from '../data/calcClub';
import { getCalcClubRecords, saveCalcClubRecord } from '../db/calcClubRecords';
import { faDuration, faNum } from '../lib/format';
import { useFocusedStudy } from '../lib/focusedStudy';
import { useI18n } from '../lib/i18n';
import { generateCalcDrill, type CalcDrillQuestion } from '../logic/calcClubEngine';
import { ScratchpadControl } from '../components/Scratchpad';
import type { ScratchPages } from '../logic/scratchpad';

function pauseClock(clock: { elapsedMs: number; startedAt?: number }) {
  if (clock.startedAt === undefined) return;
  clock.elapsedMs += performance.now() - clock.startedAt;
  clock.startedAt = undefined;
}

export default function CalcClub() {
  const { t, lang } = useI18n();
  const records = useLiveQuery(() => getCalcClubRecords().catch(() => null));
  const [questions, setQuestions] = useState<CalcDrillQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [selection, setSelection] = useState<number>();
  const [correct, setCorrect] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<CalcClubRecord>();
  const [saveState, setSaveState] = useState<'pending' | 'record' | 'done' | 'error'>();
  const answered = useRef(false);
  const advancing = useRef(false);
  const saving = useRef(false);
  const clock = useRef<{ elapsedMs: number; startedAt?: number }>({ elapsedMs: 0 });
  const [scratchPages] = useState<ScratchPages>(() => new Map());
  const menuHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const question = questions[index];
  const revealed = selection !== undefined;
  const running = !!question && !result;
  const timingQuestion = running && !revealed ? question.id : undefined;
  const study = useStudyStart(running ? question.id : undefined);
  useFocusedStudy(running);

  useEffect(() => {
    if (!timingQuestion) return;
    const active = clock.current;
    const refresh = () => setElapsed(active.elapsedMs + (active.startedAt === undefined ? 0 : performance.now() - active.startedAt));
    function syncVisibility() {
      if (document.hidden) pauseClock(active);
      else active.startedAt ??= performance.now();
      refresh();
    }
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    const interval = window.setInterval(refresh, 250);
    return () => {
      pauseClock(active);
      document.removeEventListener('visibilitychange', syncVisibility);
      window.clearInterval(interval);
    };
  }, [timingQuestion]);

  useEffect(() => {
    if (result) {
      resultHeading.current?.focus();
      resultHeading.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [result]);

  function begin(category: CalcCategory) {
    scratchPages.clear();
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    pauseClock(clock.current);
    clock.current = { elapsedMs: 0 };
    answered.current = false;
    advancing.current = false;
    setQuestions(generateCalcDrill(category, seed));
    setIndex(0);
    setSelection(undefined);
    setCorrect(0);
    setElapsed(0);
    setResult(undefined);
    setSaveState(undefined);
  }

  function answer(option: number) {
    if (!running || answered.current || !question.options[option]) return;
    answered.current = true;
    pauseClock(clock.current);
    setElapsed(clock.current.elapsedMs);
    setSelection(option);
    if (question.options[option].correct) setCorrect((value) => value + 1);
  }

  async function save(record: CalcClubRecord) {
    if (saving.current) return;
    saving.current = true;
    setSaveState('pending');
    try {
      setSaveState(await saveCalcClubRecord(record) ? 'record' : 'done');
    } catch {
      setSaveState('error');
    } finally {
      saving.current = false;
    }
  }

  function advance() {
    if (!running || !revealed || advancing.current) return;
    advancing.current = true;
    if (index + 1 === questions.length) {
      const completed = { category: question.category, correct, elapsedMs: Math.round(clock.current.elapsedMs) };
      scratchPages.clear();
      setResult(completed);
      void save(completed);
      return;
    }
    study.turn(1);
    answered.current = false;
    setSelection(undefined);
    setIndex((value) => value + 1);
  }

  useEffect(() => { advancing.current = false; }, [index]);

  function closeRound() {
    pauseClock(clock.current);
    scratchPages.clear();
    setQuestions([]);
    setIndex(0);
    setResult(undefined);
    setSelection(undefined);
    requestAnimationFrame(() => {
      menuHeading.current?.focus({ preventScroll: true });
      menuHeading.current?.closest('header')?.scrollIntoView({ block: 'start' });
    });
  }

  const time = (ms: number) => faDuration(ms / 1000, lang, 'clock');
  const summary = (record: CalcClubRecord) => t('calc.recordLine', {
    correct: faNum(record.correct), total: faNum(CALC_ROUND_SIZE), time: time(record.elapsedMs),
  });

  if (running) {
    return (
      <div className="study-session calc-session" ref={study.ref}>
        <StudyBar index={index} total={questions.length} completed={index + Number(revealed)}
          exit={<button type="button" className="btn small" onClick={closeRound}>{t('calc.end')}</button>}
          end={<div className="study-scratch-actions">
            <ScratchpadControl questionId={question.id} pages={scratchPages} compact />
            <span className="calc-clock small num-tabular" role="timer" aria-label={t('calc.time')}>
            <bdi>{time(elapsed)}</bdi>
          </span></div>} />
        <div className="study-reading stack">
          <div className="study-question question-view calc-question stack" key={question.id} ref={study.questionRef} tabIndex={-1}
            data-turn={study.direction}>
            <p className="calc-topic small"><CalcIcon category={question.category} />{t(`calc.category.${question.category}`)}</p>
            <CalcExercise question={question} selection={selection} onAnswer={answer} />
          </div>
        </div>
        <StudyDock>
          <button type="button" className="btn btn-primary" disabled={!revealed} onClick={advance}>
            {t(index + 1 === questions.length ? 'calc.finish' : 'calc.next')}
          </button>
        </StudyDock>
      </div>
    );
  }

  if (result) return (
    <div className="reading-list stack calc-club calc-finish">
      <header className="page-sheet stack">
        <div className="row spread">
          <h1 className="page-title" tabIndex={-1} ref={resultHeading}>{t('calc.result')}</h1>
          <ContextBackLink compact to="/bank" label="context.backBank" />
        </div>
        <h2><CalcIcon category={result.category} />{t(`calc.category.${result.category}`)}</h2>
      </header>
      <section className="inset-group group-content stack">
        <dl className="calc-results num-tabular">
          <div><dt>{t('calc.accuracy')}</dt><dd><ProgressRing ratio={result.correct / CALC_ROUND_SIZE} label={t('calc.accuracy')} /></dd></div>
          <div><dt>{t('calc.correctCount')}</dt><dd><bdi>{faNum(result.correct)} / {faNum(CALC_ROUND_SIZE)}</bdi></dd></div>
          <div><dt>{t('calc.time')}</dt><dd><bdi dir="ltr">{time(result.elapsedMs)}</bdi></dd></div>
        </dl>
        {saveState === 'pending' && <p className="muted" role="status">{t('common.loading')}</p>}
        {saveState === 'record' && <p className="calc-new-record" role="status">{t('calc.newRecord')}</p>}
        {saveState === 'error' && (
          <div className="row">
            <p role="alert">{t('calc.recordError')}</p>
            <button type="button" className="btn" onClick={() => void save(result)}>{t('common.retry')}</button>
          </div>
        )}
        <p className="quiet-meta">{t('calc.resultHelp')}</p>
      </section>
      <div className="stack calc-actions">
        <button type="button" className="btn btn-primary" disabled={saveState === 'pending'} onClick={() => begin(result.category)}>{t('calc.retry')}</button>
        <button type="button" className="btn" disabled={saveState === 'pending'} onClick={closeRound}>{t('calc.change')}</button>
      </div>
    </div>
  );

  return (
    <div className="reading-list stack calc-club">
      <header className="page-sheet calc-cover">
        <div className="row spread">
          <h1 className="page-title" ref={menuHeading} tabIndex={-1}>{t('calc.title')}</h1>
          <ContextBackLink compact to="/bank" label="context.backBank" />
        </div>
        <div className="calc-guide">
          <strong className="num-tabular">{t('calc.round', { count: faNum(CALC_ROUND_SIZE, lang) })}</strong>
          <span className="small num-tabular">{t('calc.paceGoal', { seconds: faNum(CALC_PACE_TARGET_SECONDS, lang) })}</span>
          <CalcArt />
        </div>
      </header>
      <section className="stack calc-menu" aria-labelledby="calc-category-heading">
        <h2 id="calc-category-heading">{t('calc.choose')}</h2>
        {records === null && <p className="muted" role="status">{t('calc.recordLoadError')}</p>}
        <ul className="calc-categories">
          {CALC_CATEGORIES.map((category) => {
            const record = records?.find((item) => item.category === category);
            return (
              <li key={category}>
                <button type="button" className="inset-group calc-category" data-category={category} onClick={() => begin(category)}>
                  <span className="calc-symbol"><CalcIcon category={category} /><span className="row-chevron" aria-hidden="true" /></span>
                  <strong>{t(`calc.category.${category}`)}</strong>
                  {record && <span className="quiet-meta num-tabular">
                    {t('calc.record')}<br />
                    <bdi dir="ltr" aria-hidden="true">{summary(record)}</bdi>
                    <span className="sr-only">{t('calc.correctCount')} {faNum(record.correct)} · {t('calc.time')} {time(record.elapsedMs)}</span>
                  </span>}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="quiet-meta">{t('calc.intro')}</p>
      </section>
    </div>
  );
}
