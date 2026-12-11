import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import DailyGoalRing from '../components/DailyGoalRing';
import GoalCard from '../components/GoalCard';
import OnboardingFlow from '../components/OnboardingFlow';
import SubjectBadge from '../components/SubjectBadge';
import StudyPriorityMap from '../components/StudyPriorityMap';
import Skeleton, { SkeletonBar } from '../components/Skeleton';
import StatsStrip from '../components/StatsStrip';
import WeeklyChallengeCard from '../components/WeeklyChallengeCard';
import { getCurriculumNode } from '../data/curriculum';
import type { Attempt } from '../data/schema';
import { db } from '../db/db';
import { getActiveExam, startDiagnosticExam } from '../db/examSession';
import { getActiveCommitment, getTasksForDate } from '../db/planner';
import { getDueCount } from '../db/reviewQueue';
import { readStudyActivity } from '../db/studyActivity';
import { localStudyDate, summarizeDailyGoal } from '../lib/dailyGoal';
import { MAX_CHOICES } from '../logic/choiceSimulator';
import { faNum, faPercent } from '../lib/format';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { localizePlanTaskTitle } from '../lib/planCopy';
import { readPlanDraft } from '../lib/planDraft';
import { completeOnboarding, isOnboardingComplete, useDailyTarget } from '../lib/settings';
import { selectTodayMission } from '../lib/todayMission';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import RecallShelf from './RecallShelf';

const shortcuts: readonly [path: string, label: TranslationKey, description: TranslationKey][] = [
  ['/bank', 'bank.title', 'home.shortcutBank'],
  ['/forms', 'forms.title', 'home.shortcutForms'],
  ['/exam', 'exam.title', 'home.shortcutExam'],
  ['/duel', 'duel.title', 'duel.shortcut'],
  ['/planner', 'plan.title', 'home.shortcutPlanner'],
  ['/stats', 'home.stats', 'home.shortcutStats'],
  ['/mastery-map', 'mastery.entry', 'mastery.shortcut'],
  ['/survival', 'survival.entry', 'survival.shortcut'],
  ['/calc-club', 'calc.entry', 'calc.entryDescription'],
  ['/family-report', 'family.title', 'family.shortcut'],
];

const DISMISS_DIAGNOSTIC_KEY = 'kankor-dismiss-quick-diagnostic';

async function readHome(today: string) {
  return db.transaction('r', [db.activeExam, db.attempts, db.answers, db.srsCards, db.questions, db.commitments, db.planTasks, db.meta, db.practiceRecalls], async () => {
    const active = await getActiveExam();
    const due = await getDueCount();
    const plan = await getActiveCommitment();
    const todayTask = plan && (await getTasksForDate(plan.id, today)).find(({ status }) => status === 'pending');
    const activity = await readStudyActivity();

    let completedExams = 0;
    let correct = 0;
    let studied = 0;
    let latestDiagnostic: Attempt | undefined;
    await db.attempts.each((attempt) => {
      completedExams++;
      if (attempt.mode === 'diagnostic' && (!latestDiagnostic || attempt.finishedAt > latestDiagnostic.finishedAt)) {
        latestDiagnostic = attempt;
      }
      let answered = 0;
      for (const subject of attempt.perSubject) {
        correct += subject.correct;
        answered += subject.correct + subject.wrong;
      }
      studied += answered;
      if (answered > 0) activity.push({ dateIso: localStudyDate(attempt.finishedAt), count: answered });
    });
    const readiness = latestDiagnostic && {
      subjects: latestDiagnostic.perSubject,
      answers: await db.answers.where('attemptId').equals(latestDiagnostic.id).toArray(),
    };

    const hasHistory = !!(active || completedExams || activity.length || plan || readPlanDraft() ||
      await db.srsCards.count() || await db.commitments.count() || await db.planTasks.count() || await db.practiceRecalls.count());
    return { active, due, plan, todayTask, activity, completedExams, readiness, hasHistory, studied, correct };
  });
}

export default function Home() {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const startingRef = useRef(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(false);
  const [welcomed, setWelcomed] = useState(isOnboardingComplete);
  const homeHeading = useRef<HTMLHeadingElement>(null);
  const focusHome = useRef(false);
  const target = useDailyTarget();
  const now = useLocalStudyDay();
  const today = localStudyDate(now);
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISS_DIAGNOSTIC_KEY) === '1'; }
    catch { return false; }
  });
  const context = useLiveQuery(() => readHome(today).catch(() => null), [today]);
  const goal = useMemo(() => summarizeDailyGoal(context?.activity ?? [], target, now), [context, target, now]);

  useEffect(() => {
    if (context?.hasHistory && !welcomed) {
      completeOnboarding();
      setWelcomed(true);
    }
    if (welcomed && focusHome.current) {
      homeHeading.current?.focus();
      focusHome.current = false;
    }
  }, [context?.hasHistory, welcomed]);

  function finishWelcome() {
    completeOnboarding();
    focusHome.current = true;
    setWelcomed(true);
  }

  async function beginDiagnostic() {
    if (startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    setError(false);
    try {
      await startDiagnosticExam(null);
      navigate('/exam/run');
    } catch {
      setError(true);
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }

  function dismissDiagnostic() {
    setDismissed(true);
    setError(false);
    try { localStorage.setItem(DISMISS_DIAGNOSTIC_KEY, '1'); }
    catch { /* The preference still applies for this visit. */ }
  }

  if (context && !context.hasHistory && !welcomed) {
    return <OnboardingFlow onComplete={finishWelcome} />;
  }

  const task = context?.todayTask;
  const mission = context && selectTodayMission({
    exam: context.active && {
      answered: context.active.questionIds.filter((id) => context.active?.answers[id] != null).length,
      total: context.active.questionIds.length,
    },
    dueCount: context.due,
    plannedTask: task && {
      id: task.id, title: (task.nodeId && getCurriculumNode(task.nodeId)?.title) || localizePlanTaskTitle(task.title, lang),
    },
    completedExams: context.completedExams,
    diagnosticDismissed: dismissed,
    goal,
  });
  const missionSubject = mission?.kind === 'planned-session' && task?.subject !== 'mixed' ? task?.subject
    : mission?.kind === 'resume-exam' && context?.active?.mode === 'subject'
      ? Object.keys(context.active.blueprint.counts)[0] : undefined;
  const params = mission?.params && Object.fromEntries(Object.entries(mission.params).map(([key, value]) =>
    [key, typeof value === 'number' ? faNum(value) : value],
  ));

  return (
    <div className="home-study stack">
      <section className="home-welcome">
        <h1 className="page-title" tabIndex={-1} ref={homeHeading}>{t('app.brand')}</h1>
        <p className="muted small">{t('mission.greeting')}</p>
        {context ? <DailyGoalRing progress={goal} /> : context === undefined && (
          <Skeleton className="daily-goal-summary">
            <span className="daily-goal-ring skeleton-ring" aria-hidden="true" />
            <span className="daily-goal-status" aria-hidden="true">
              <SkeletonBar width="7.5rem" shimmer /><SkeletonBar width="5rem" />
            </span>
          </Skeleton>
        )}
      </section>
      <section className="inset-group group-content stack home-mission" aria-labelledby="mission-heading" data-mission={mission?.kind}>
        <div className="row spread home-mission-heading">
          <h2 id="mission-heading">{t('mission.heading')}</h2>
          {missionSubject && <SubjectBadge subject={missionSubject} />}
          {mission?.kind === 'diagnostic' && <button type="button" className="btn home-mission-dismiss" onClick={dismissDiagnostic}>
            {t('diagnostic.dismiss')}
          </button>}
        </div>
        {mission ? (
          <>
            <p className="muted num-tabular home-mission-copy">{t(mission.subtitle, params)}</p>
            {'to' in mission.action ? (
              <Link className="btn btn-primary home-study-primary" to={mission.action.to}>{t(mission.title)}</Link>
            ) : (
              <button type="button" className="btn btn-primary home-study-primary" onClick={beginDiagnostic} disabled={starting}>
                {t(mission.title)}
              </button>
            )}
            {error && <p role="alert">{t('exam.startError')}</p>}
          </>
        ) : context === null
          ? <p className="muted" role="alert">{t('mission.loadError')}</p>
          : <Skeleton className="home-mission-placeholder stack">
            <div className="home-mission-copy" aria-hidden="true"><SkeletonBar width="88%" shimmer /><br />
              <SkeletonBar width="57%" /></div>
            <SkeletonBar className="skeleton-control home-study-primary" />
          </Skeleton>}
      </section>

      <Link className="btn home-calm-link" to="/sos">{t('sos.entry')}</Link>
      <RecallShelf />

      <section className="home-secondary stack" aria-labelledby="home-secondary-heading">
        <h2 id="home-secondary-heading">{t('mission.secondary')}</h2>
        {context ? <WeeklyChallengeCard active={context.active} /> : context === undefined && (
          <Skeleton className="inset-group group-content stack weekly-card">
            <h2 aria-hidden="true">{t('weekly.title')}</h2>
            <p className="small muted" aria-hidden="true"><SkeletonBar width="60%" /></p>
            <div className="row" aria-hidden="true"><SkeletonBar width="9rem" className="skeleton-control" /></div>
          </Skeleton>
        )}
        <nav className="quiet-list inset-group" aria-label={t('home.shortcuts')}>
          {shortcuts.map(([to, label, description]) => (
            <Link className="quiet-link inset-row" key={to} to={to}>
              <span><span>{t(label)}</span><span className="quiet-meta">{t(description)}</span></span>
              <span className="row-chevron" aria-hidden="true" />
            </Link>
          ))}
          {!context?.plan && <Link className="quiet-link inset-row" to="/plan/setup">
            {t('diagnostic.setGoal')}<span className="row-chevron" aria-hidden="true" />
          </Link>}
        </nav>
        {context?.readiness && <StudyPriorityMap {...context.readiness} compact />}
        {context?.plan ? <GoalCard compact programId={context.plan.targetProgramId} onChangeGoal={() => navigate('/plan/setup')} />
          : <Link className="quiet-link inset-row inset-group" to="/choices">
            {t('choices.entry', { count: faNum(MAX_CHOICES) })}<span className="row-chevron" aria-hidden="true" />
          </Link>}
        <StatsStrip labels={[t('home.dueToday'), t('home.studiedTotal'), t('home.accuracy')]}
          values={context === undefined ? undefined : [
            context ? faNum(context.due) : '—', context ? faNum(context.studied) : '—',
            context?.studied ? faPercent(context.correct / context.studied) : '—',
          ]} />
      </section>
    </div>
  );
}
