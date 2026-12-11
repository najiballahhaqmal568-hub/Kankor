import { ContextBackLink } from '../components/ContextNavigation';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import PracticeSession from '../components/PracticeSession';
import { ALL_CURRICULUM_NODES } from '../data/curriculum';
import type { Question } from '../data/schema';
import { loadStudyEvidence } from '../db/studyEvidence';
import { faDuration, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { computeMasteryMap } from '../logic/masteryMap';
import { computeSosSnapshot, SOS_QUESTION_LIMIT, type SosProof } from '../logic/sosCalm';

const BREATH_SECONDS = 30;
const IN_SECONDS = 4;
const HOLD_SECONDS = 4;
const OUT_SECONDS = 6;
const CYCLE_SECONDS = IN_SECONDS + HOLD_SECONDS + OUT_SECONDS;

function proofText(proof: SosProof, { t, lang }: ReturnType<typeof useI18n>) {
  switch (proof.kind) {
    case 'solved': return t('sos.proofSolved', { count: faNum(proof.count, lang) });
    case 'mastered': return t('sos.proofMastered', { count: faNum(proof.count, lang) });
    case 'days': return t('sos.proofDays', { count: faNum(proof.count, lang) });
    case 'improved': return t('sos.proofImproved', { first: faPercent(proof.first, lang), recent: faPercent(proof.recent, lang) });
  }
}

function Breathing({ onNext }: { onNext: () => void }) {
  const { t, lang } = useI18n();
  const [elapsed, setElapsed] = useState(0);
  const [startedAt, setStartedAt] = useState<number>();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (startedAt === undefined) return;
    const interval = window.setInterval(() => {
      const current = (performance.now() - startedAt) / 1000;
      setElapsed(Math.min(BREATH_SECONDS, current));
      if (current >= BREATH_SECONDS) {
        setDone(true);
        setStartedAt(undefined);
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [startedAt]);
  const position = elapsed % CYCLE_SECONDS;
  const phase = elapsed >= 2 * CYCLE_SECONDS ? 'sos.breathRest' :
    position < IN_SECONDS ? 'sos.breathIn' : position < IN_SECONDS + HOLD_SECONDS ? 'sos.breathHold' : 'sos.breathOut';

  function next() {
    setStartedAt(undefined);
    setDone(true);
    onNext();
  }

  return (
    <section className="inset-group group-content stack sos-breath" aria-labelledby="sos-breath-heading">
      <h2 id="sos-breath-heading" className="guide-step-heading">{t('guide.stepTitle', { step: faNum(1, lang), title: t('sos.breathTitle') })}</h2>
      {startedAt !== undefined ? <>
        <p role="status">{t(phase)}</p>
        <progress value={elapsed} max={BREATH_SECONDS} aria-label={t('sos.progress')}
          aria-valuetext={faDuration(elapsed, lang)} />
        <button type="button" className="btn" onClick={next}>{t('sos.breathStop')}</button>
      </> : done ? <p role="status">{t('sos.breathDone')}</p> : <>
        <p>{t('sos.breathIntro', { duration: faDuration(BREATH_SECONDS, lang) })}</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => setStartedAt(performance.now())}>{t('sos.breathStart')}</button>
          <button type="button" className="btn" onClick={next}>{t('sos.breathSkip')}</button>
        </div>
      </>}
    </section>
  );
}

export default function Sos() {
  const i18n = useI18n();
  const { t, lang } = i18n;
  const day = useLocalStudyDay();
  const proofsHeading = useRef<HTMLHeadingElement>(null);
  const [run, setRun] = useState<Question[]>();
  const [finished, setFinished] = useState(false);
  const snapshot = useLiveQuery(async () => {
    try {
      const evidence = await loadStudyEvidence();
      const masterySummary = computeMasteryMap({ ...evidence, nodes: ALL_CURRICULUM_NODES });
      return computeSosSnapshot({ ...evidence, masterySummary });
    } catch { return null; }
  }, [day]);

  if (run) return <PracticeSession questions={run} calm title={t('sos.practiceTitle')}
    onEnd={({ answers }) => { setFinished(answers.size > 0); setRun(undefined); }} />;

  return (
    <div className="reading-list stack sos-page">
      <ContextBackLink to="/" label="context.backHome" />
      <h1 className="page-title">{t('sos.title')}</h1>
      <p className="small muted guide-note">{t('sos.guide', { count: faNum(SOS_QUESTION_LIMIT, lang) })}</p>
      <Breathing onNext={() => proofsHeading.current?.focus()} />
      <section className="inset-group group-content stack" aria-labelledby="sos-proof-heading">
        <h2 id="sos-proof-heading" className="guide-step-heading" tabIndex={-1} ref={proofsHeading}>
          {t('guide.stepTitle', { step: faNum(2, lang), title: t('sos.proofTitle') })}
        </h2>
        {snapshot === undefined && <p role="status">{t('common.loading')}</p>}
        {snapshot === null && <p role="alert">{t('memory.loadError')}</p>}
        {snapshot && (snapshot.proofs.length
          ? <ul className="sos-proofs">{snapshot.proofs.map((proof) => <li key={proof.kind}>{proofText(proof, i18n)}</li>)}</ul>
          : <p>{snapshot.questions.length ? t('sos.fresh', { count: faNum(snapshot.questions.length, lang) }) : t('sos.noProof')}</p>)}
      </section>
      {snapshot && <section className="inset-group group-content stack" aria-labelledby="sos-practice-heading">
        <h2 id="sos-practice-heading" className="guide-step-heading">
          {t('guide.stepTitle', {
            step: faNum(3, lang),
            title: snapshot.questions.length ? t('sos.practiceStep', { count: faNum(snapshot.questions.length, lang) }) : t('sos.practiceTitle'),
          })}
        </h2>
        {finished && <p role="status">{t('sos.practiceDone')}</p>}
        {snapshot.questions.length ? <>
          <p>{t('sos.practiceIntro')}</p>
          <button type="button" className="btn btn-primary" onClick={() => {
            setFinished(false);
            setRun(snapshot.questions);
          }}>{t('sos.startPractice', { count: faNum(snapshot.questions.length, lang) })}</button>
        </> : <><p>{t('sos.emptyBank')}</p><Link className="btn" to="/bank">{t('common.practiceQuestions')}</Link></>}
      </section>}
    </div>
  );
}
