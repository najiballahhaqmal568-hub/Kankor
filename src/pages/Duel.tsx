import { MatchArt } from '../components/ExamDeskArt';
import ContextNavigation from '../components/ContextNavigation';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useConfirmSheet } from '../components/ConfirmSheet';
import StepGuide from '../components/StepGuide';
import SharedExamCode from '../components/SharedExamCode';
import { db } from '../db/db';
import { getActiveExam, SharedExamUnavailableError, startDuelExam, startTeacherExam } from '../db/examSession';
import { getVerifiedSharedExamPool } from '../db/questions';
import type { ActiveExam, Attempt, Question } from '../data/schema';
import { faDuration, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import {
  compareDuelResults, createDuelCode, decodeDuelCode, decodeDuelResultCode, DUEL_ALL, DUEL_COUNTS, DUEL_DURATIONS,
  DUEL_MAX_ELAPSED_SEC, encodeDuelCode, encodeDuelResultCode, formatDuelShareMessage, resolveDuelPool, type DuelResult,
} from '../logic/duelEngine';
import TeacherPackPanel from './TeacherPackPanel';

type Launch = (start: (expected: string | null) => Promise<ActiveExam>) => Promise<void>;

function DuelChallenge({ questions, launch, busy }: { questions: readonly Question[]; launch: Launch; busy: boolean }) {
  const { t, lang, subjectLabel } = useI18n();
  const [scope, setScope] = useState(DUEL_ALL);
  const [countIndex, setCountIndex] = useState(1);
  const [durationIndex, setDurationIndex] = useState(0);
  const [incoming, setIncoming] = useState('');
  const [code, setCode] = useState('');
  const preview = useRef<HTMLHeadingElement>(null);
  useEffect(() => { preview.current?.focus(); }, [code]);
  const activeScope = scope === DUEL_ALL || questions.some((question) => question.subject === scope) ? scope : DUEL_ALL;
  const scopes = [...new Set(questions.map((question) => question.subject))]
    .sort((a, b) => subjectLabel(a).localeCompare(subjectLabel(b), lang));
  const parsed = code ? decodeDuelCode(code) : undefined;
  const pool = parsed?.ok ? resolveDuelPool(parsed.payload, questions) : undefined;
  const issue = pool && (!pool.scopeFound ? 'scopeUnavailable' : !pool.exactPoolMatch ? 'poolMismatch'
    : pool.insufficientCount ? 'insufficient' : undefined);
  const ready = parsed?.ok && pool && !issue && pool.scope;
  const scopeLabel = (id: string) => id === DUEL_ALL ? t('duel.allSubjects') : subjectLabel(id);
  const durationLabel = (minutes: number) => minutes ? faDuration(minutes * 60, lang) : t('duel.untimed');

  return <>
    <section className="inset-group group-content stack match-entry" aria-labelledby="duel-join">
      <h2 id="duel-join">{t('duel.join')}</h2>
      <form onSubmit={(event) => { event.preventDefault(); setCode(incoming); }}>
        <input dir="ltr" className="shared-exam-code" aria-label={t('duel.challengeInput')} placeholder="K5-XXXXX-XXXXX"
          value={incoming} onChange={(event) => { setIncoming(event.target.value); setCode(''); }}
          maxLength={96} autoCapitalize="characters" spellCheck={false} required />
        <button type="submit" className="btn" aria-label={t('duel.checkCode')} disabled={busy}>{t('duel.checkShort')}</button>
      </form>
    </section>
    {parsed && !parsed.ok && <p className="card" role="alert">{t(`duel.error.${parsed.error}`)}</p>}
    {issue && pool && <div className="card stack" role="alert">
      <p>{t(`duel.${issue}`, { count: faNum(pool.requestedCount), available: faNum(pool.poolSize) })}</p>
      <Link to="/settings#packs" className="btn">{t('packs.title')}</Link>
    </div>}
    {ready && parsed.ok && pool && <section className="inset-group group-content stack" aria-labelledby="duel-ready">
      <h2 id="duel-ready" ref={preview} tabIndex={-1}>{t('duel.ready')}</h2>
      <p>{t('duel.shareChallenge', { scope: scopeLabel(ready), count: faNum(pool.requestedCount), time: durationLabel(pool.durationMin) })}</p>
      <SharedExamCode key={code} label={t('duel.challengeCode')} code={encodeDuelCode(parsed.payload)}
        message={formatDuelShareMessage({ code: encodeDuelCode(parsed.payload), scopeLabel: scopeLabel(ready),
          count: pool.requestedCount, durationMin: pool.durationMin, locale: lang })} />
      <button type="button" className="btn btn-primary" disabled={busy}
        onClick={() => void launch((expected) => startDuelExam(code, expected))}>{t('common.startExam')}</button>
    </section>}
    <section className="inset-group group-content stack match-create" aria-labelledby="duel-create">
      <h2 id="duel-create">{t('duel.create')}</h2>
      <div className="choice-filters">
        <label><span>{t('common.subject')}</span><select value={activeScope} onChange={(event) => { setScope(event.target.value); setCode(''); }}>
          <option value={DUEL_ALL}>{t('duel.allSubjects')}</option>
          {scopes.map((id) => <option value={id} key={id}>{subjectLabel(id)}</option>)}
        </select></label>
        <label><span>{t('common.questionCount')}</span><select value={countIndex} onChange={(event) => { setCountIndex(Number(event.target.value)); setCode(''); }}>
          {DUEL_COUNTS.map((count, index) => <option value={index} key={count}>{faNum(count, lang)}</option>)}
        </select></label>
        <label><span>{t('duel.duration')}</span><select value={durationIndex} onChange={(event) => { setDurationIndex(Number(event.target.value)); setCode(''); }}>
          {DUEL_DURATIONS.map((minutes, index) => <option value={index} key={minutes}>{durationLabel(minutes)}</option>)}
        </select></label>
      </div>
      <button type="button" className="btn btn-primary" disabled={busy || !questions.length} onClick={() => {
        setIncoming('');
        setCode(createDuelCode({ scope: activeScope, countIndex, durationIndex,
          seed: crypto.getRandomValues(new Uint16Array(1))[0], questions }));
      }}>{t('duel.makeCode')}</button>
    </section>
  </>;
}

function DuelScore({ name, result }: { name: string; result: DuelResult }) {
  const { lang, t } = useI18n();
  return <p className="small num-tabular"><strong>{name}</strong> · {t('duel.shareResult', {
    correct: faNum(result.correct), total: faNum(result.total), accuracy: faPercent(result.correct / result.total, lang),
    time: faDuration(result.elapsedSec, lang),
  })}</p>;
}

function DuelResults({ attempt, questions }: { attempt: Attempt; questions: readonly Question[] }) {
  const { lang, t, subjectLabel } = useI18n();
  const [input, setInput] = useState('');
  const [peerCode, setPeerCode] = useState('');
  const challenge = decodeDuelCode(attempt.blueprint.duelCode ?? '');
  if (!challenge.ok) return <p role="alert">{t('duel.resultUnavailable')}</p>;
  const { seed } = challenge.payload;
  const myResult = { seed, correct: attempt.score, total: attempt.total, elapsedSec: attempt.durationSec };
  const { durationMin, scope } = resolveDuelPool(challenge.payload, questions);
  const resultCode = myResult.elapsedSec <= DUEL_MAX_ELAPSED_SEC ? encodeDuelResultCode(myResult) : undefined;
  const peer = peerCode ? decodeDuelResultCode(peerCode) : undefined;
  const comparison = peer?.ok ? compareDuelResults(myResult, peer.result) : undefined;
  const signedCount = (value: number) => faNum(value > 0 ? `+${value}` : value);
  const signedTime = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '') + faDuration(Math.abs(value), lang);

  return <section className="inset-group group-content stack" aria-labelledby="duel-result-heading">
    <h2 id="duel-result-heading">{t('duel.resultEntry')}</h2>
    <DuelScore name={t('duel.mine')} result={myResult} />
    {resultCode ? <SharedExamCode label={t('duel.resultCode')} code={resultCode} message={formatDuelShareMessage({
      code: encodeDuelCode(challenge.payload), scopeLabel: !scope ? t('duel.scopeFromCode')
        : scope === DUEL_ALL ? t('duel.allSubjects') : subjectLabel(scope),
      count: attempt.total, durationMin, resultCode, correct: myResult.correct, total: myResult.total,
      elapsedSec: myResult.elapsedSec, locale: lang,
    })} /> : <p className="small muted">{t('duel.tooLong', { time: faDuration(DUEL_MAX_ELAPSED_SEC, lang) })}</p>}
    <form className="stack" onSubmit={(event) => { event.preventDefault(); setPeerCode(input); }}>
      <label className="stack shared-exam-field"><span>{t('duel.peerInput')}</span>
        <input dir="ltr" className="shared-exam-code" value={input} onChange={(event) => { setInput(event.target.value); setPeerCode(''); }}
          maxLength={96} autoCapitalize="characters" spellCheck={false} required />
      </label>
      <button type="submit" className="btn">{t('duel.compare')}</button>
    </form>
    {peer && !peer.ok && <p role="alert">{t(`duel.error.${peer.error}`)}</p>}
    {comparison && !comparison.ok && <p role="alert">{t('duel.differentDuel')}</p>}
    {comparison?.ok && peer?.ok && <div className="stack" role="status">
      <DuelScore name={t('duel.peer')} result={peer.result} />
      <p>{t(`duel.outcome.${comparison.outcome}`)}</p>
      <p className="small muted"><bdi>{t('duel.difference', { count: signedCount(comparison.correctDiff), time: signedTime(comparison.elapsedSecDiff) })}</bdi></p>
    </div>}
    <p className="small muted">{t('duel.comparisonNote')}</p>
    <Link className="btn" to={`/report/${attempt.id}`}>{t('report.title')}</Link>
  </section>;
}

export default function Duel() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const attemptId = params.get('attempt');
  const [tab, setTab] = useState<'duel' | 'teacher'>('duel');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'unavailable' | 'startError'>();
  const locked = useRef(false);
  const navigate = useNavigate();
  const confirm = useConfirmSheet();
  const questions = useLiveQuery(() => getVerifiedSharedExamPool().catch(() => null), []);
  const attempt = useLiveQuery(async () => attemptId
    ? (await db.attempts.get(attemptId).catch(() => undefined)) ?? null : null, [attemptId]);

  const launch: Launch = async (start) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const current = await getActiveExam();
      if (current && !await confirm({ title: t('exam.replaceTitle'), description: t('exam.replaceIncomplete'),
        confirmLabel: t('common.startExam'), variant: 'destructive' })) return;
      await start(current?.attemptId ?? null);
      navigate('/exam/run');
    } catch (reason) {
      setError(reason instanceof SharedExamUnavailableError ? 'unavailable' : 'startError');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  return <div className="reading-list stack shared-exam-page exam-desk">
      <header className="page-sheet stack">
        <div className="match-cover">
          <h1 className="page-title">{t(tab === 'duel' ? 'duel.title' : 'teacher.title')}</h1>
          <MatchArt classroom={tab === 'teacher'} />
        </div>
        <ContextNavigation section="forms" current="/duel" />
      </header>
    {attemptId ? (attempt?.mode === 'duel' ? <DuelResults key={attempt.id} attempt={attempt} questions={questions ?? []} />
      : <p role={attempt === undefined ? 'status' : 'alert'}>{t(attempt === undefined ? 'common.loading' : 'duel.resultUnavailable')}</p>) : null}
    {error && <div className="card stack" role="alert">
      <p>{t(error === 'unavailable' ? 'duel.unavailable' : 'exam.startError')}</p>
      {error === 'unavailable' && <Link className="btn" to="/settings#packs">{t('packs.title')}</Link>}
    </div>}
    <div className="match-guide">
      <div className="segmented-control match-mode" role="group" aria-label={t('context.classExams')}>
        <button type="button" aria-label={t('duel.tab')} aria-pressed={tab === 'duel'}
          onClick={() => { setTab('duel'); setError(undefined); }}>{t('duel.friendMode')}</button>
        <button type="button" aria-label={t('teacher.title')} aria-pressed={tab === 'teacher'}
          onClick={() => { setTab('teacher'); setError(undefined); }}>{t('teacher.classMode')}</button>
      </div>
      {tab === 'duel'
        ? <StepGuide reason="duel.guide" steps={['duel.guide.code', 'duel.guide.send', 'duel.guide.compare']} />
        : <StepGuide reason="teacher.guide" steps={['teacher.guide.select', 'teacher.guide.send', 'teacher.guide.solve']} />}
    </div>
    {questions === undefined ? <p role="status">{t('common.loading')}</p> : questions === null ? <p role="alert">{t('bank.loadError')}</p>
      : tab === 'duel' ? <DuelChallenge questions={questions} launch={launch} busy={busy} />
        : <TeacherPackPanel questions={questions} busy={busy} onStart={(pack) => launch((expected) => startTeacherExam(pack, expected))} />}
  </div>;
}
