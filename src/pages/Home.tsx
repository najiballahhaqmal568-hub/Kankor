import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import DailyGoalRing from '../components/DailyGoalRing';
import ChromeIcon, { ForwardBadge } from '../components/ChromeIcon';
import OnboardingFlow from '../components/OnboardingFlow';
import Skeleton, { SkeletonBar } from '../components/Skeleton';
import { CUTOFFS_1405, getCutoffProgram } from '../data/cutoffs';
import { ALL_CURRICULUM_NODES, getCurriculumNode } from '../data/curriculum';
import { db } from '../db/db';
import { getActiveExam } from '../db/examSession';
import { getActiveCommitment, getTasksForDate } from '../db/planner';
import { readPracticeDraftStatus } from '../db/practiceDraft';
import { getDueCount } from '../db/reviewQueue';
import { readStudyActivity } from '../db/studyActivity';
import { loadStudyEvidence } from '../db/studyEvidence';
import { loadStudyRoi } from '../db/studyRoi';
import { localStudyDate, summarizeDailyGoal } from '../lib/dailyGoal';
import { faDate, faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { localizePlanTaskTitle } from '../lib/planCopy';
import { readPlanDraft } from '../lib/planDraft';
import { completeOnboarding, isOnboardingComplete, useDailyTarget } from '../lib/settings';
import { CURRENT_PROFILE_ID, getProfiles } from '../lib/studentProfiles';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { pickNextBestAction, SHORT_REVIEW_LIMIT } from '../logic/dailyCoach';
import { getFinalMonthProgress } from '../logic/finalMonth';
import { computeHomeSurfaceState } from '../logic/homeSurface';
import { computeMasteryMap } from '../logic/masteryMap';
import { getTimeBand, shiftDate } from '../logic/planner';
import { computeSurvivalBooklet } from '../logic/survivalBooklet';

async function readHome(today: string) {
  const now = Date.now();
  return db.transaction('r', [db.activeExam, db.attempts, db.answers, db.srsCards, db.questions, db.commitments, db.planTasks, db.meta, db.practiceRecalls], async () => {
    const [active, due, plan, activity, evidence, practice] = await Promise.all([
      getActiveExam(), getDueCount(now), getActiveCommitment(), readStudyActivity(), loadStudyEvidence(now), readPracticeDraftStatus(),
    ]);
    const activePractice = practice.status === 'ready'
      ? { answered: practice.draft.answers.length, total: practice.draft.questionIds.length } : undefined;
    const todayTask = plan && (await getTasksForDate(plan.id, today)).find(({ status }) => status === 'pending');
    const mastery = computeMasteryMap({ ...evidence, nodes: ALL_CURRICULUM_NODES });
    const installedTopics = new Set(evidence.questions.map(({ subject, topic }) => JSON.stringify([subject, topic])));
    const roi = !active && !activePractice && !due && !mastery.rustingCount && evidence.attempts.length
      ? await loadStudyRoi(now, installedTopics) : undefined;

    for (const attempt of evidence.attempts) {
      const answered = attempt.perSubject.reduce((count, subject) => count + subject.correct + subject.wrong, 0);
      if (answered > 0) activity.push({ dateIso: localStudyDate(attempt.finishedAt), count: answered });
    }
    const saturday = shiftDate(today, -((new Date(now).getDay() + 1) % 7));
    const weekAnswers = evidence.answers.filter(({ answeredAt }) => {
      if (answeredAt == null) return false;
      const date = localStudyDate(answeredAt);
      return date >= saturday && date <= today;
    });
    const accuracy = weekAnswers.length ? weekAnswers.filter(({ correct }) => correct).length / weekAnswers.length : undefined;
    const countsByDay = new Map<string, number>();
    let totalAnswers = 0;
    for (const { dateIso, count } of activity) {
      totalAnswers += count;
      if (dateIso >= saturday && dateIso <= today) {
        countsByDay.set(dateIso, (countsByDay.get(dateIso) ?? 0) + count);
      }
    }
    const week = Array.from({ length: 7 }, (_, index) => {
      const dateIso = shiftDate(saturday, index);
      return { dateIso, count: countsByDay.get(dateIso) ?? 0 };
    });
    const weeklySolvedCount = week.reduce((total, { count }) => total + count, 0);
    const upcoming = plan && plan.examDateIso >= today ? getTimeBand(today, plan.examDateIso) : undefined;
    const finalDayTasks = plan && upcoming?.band === 'final_month'
      ? await getTasksForDate(plan.id, shiftDate(plan.examDateIso, -1)) : undefined;
    const finalMonthActive = !!(plan && finalDayTasks && getFinalMonthProgress(finalDayTasks, plan.examDateIso).active);
    const stubbornCount = upcoming?.band === 'final_month' && evidence.answers.length
      ? computeSurvivalBooklet(evidence).stubbornItems.length : 0;
    const surface = computeHomeSurfaceState({
      totalAnswers: Math.max(totalAnswers, evidence.answers.length), hasActiveExam: !!active,
      weeklySolvedCount, stubbornCount, daysUntilExam: upcoming?.daysRemaining, finalMonthActive,
    });
    const hasHistory = !!(active || activePractice || evidence.attempts.length || totalAnswers || evidence.answers.length || plan ||
      readPlanDraft() || evidence.srsCards.length || await db.commitments.count() || await db.planTasks.count() ||
      await db.practiceRecalls.count());
    return {
      active, activePractice, due, plan, todayTask, hasHistory, rustingNodesCount: mastery.rustingCount, quickWin: roi?.bestQuickWin,
      activity, week, weeklySolvedCount, accuracy, surface, hasPracticeQuestions: evidence.questions.length > 0,
    };
  });
}

export default function Home() {
  const { lang, t, fieldLabel } = useI18n();
  const [welcomed, setWelcomed] = useState(isOnboardingComplete);
  const [profiles] = useState(getProfiles);
  const learner = profiles.length > 1 ? profiles.find(({ id }) => id === CURRENT_PROFILE_ID) : undefined;
  const homeHeading = useRef<HTMLHeadingElement>(null);
  const focusHome = useRef(false);
  const target = useDailyTarget();
  const now = useLocalStudyDay();
  const today = localStudyDate(now);
  const context = useLiveQuery(() => readHome(today).catch(() => null), [today]);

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

  if (context && !context.hasHistory && !welcomed) {
    return <OnboardingFlow onComplete={() => {
      completeOnboarding();
      focusHome.current = true;
      setWelcomed(true);
    }} />;
  }

  const active = context?.active;
  const task = context?.todayTask;
  const firstDay = context?.surface.isFirstDay;
  const mission = context && pickNextBestAction({
    activePractice: context.activePractice,
    activeExam: active && {
      answered: active.questionIds.filter((id) => active.answers[id] != null).length,
      total: active.questionIds.length,
    },
    dueReviewCount: firstDay ? 0 : context.due,
    rustingNodesCount: context.rustingNodesCount,
    quickWin: context.quickWin && { subject: context.quickWin.subject, topic: context.quickWin.topic },
    todayTask: !firstDay && task ? {
      id: task.id, title: (task.nodeId && getCurriculumNode(task.nodeId)?.title) || localizePlanTaskTitle(task.title, lang),
    } : undefined,
    hasPracticeQuestions: context.hasPracticeQuestions,
  });
  const params = mission?.params && Object.fromEntries(Object.entries(mission.params).map(([key, value]) =>
    [key, typeof value === 'number' ? faNum(value, lang) : value],
  ));
  const plan = context?.plan;
  const program = plan && getCutoffProgram(plan.targetProgramId);
  const year = faNum(CUTOFFS_1405.year, lang);
  const progress = context && summarizeDailyGoal(context.activity, target, now);
  const shortReview = mission?.kind === 'due_review' && context && context.due > SHORT_REVIEW_LIMIT;
  // Approximate half a minute per question for short study batches.
  const estimatedMinutes = context && mission?.kind === 'due_review'
    ? Math.ceil(Math.min(context.due, SHORT_REVIEW_LIMIT) / 2)
    : mission?.kind === 'starter_practice' && typeof mission.params?.count === 'number'
      ? Math.ceil(mission.params.count / 2)
      : mission?.kind === 'repair_rust' ? mission.params?.minutes : undefined;
  const peak = Math.max(1, ...(context?.week.map(({ count }) => count) ?? []));

  return (
    <div className="home-study home-surface stack">
      <div className="academic-greeting">
        <span className="small muted">{t('surface.welcome')} {learner && <span className="home-learner"><span className="sr-only">{t('profiles.current')} </span><bdi>{learner.name || t('profiles.first')}</bdi></span>}</span>
        <p>{t('surface.studyToday')}</p>
      </div>
      <section className="inset-group group-content stack home-mission" aria-labelledby="mission-heading" data-mission={mission?.kind}>
        <div className="home-mission-title">
          <h1 id="mission-heading" tabIndex={-1} ref={homeHeading}>{t('surface.today')}</h1>
          <Link to="/settings#daily-goal" className="home-mission-header">
            <span className="home-daily-label num-tabular">
              {progress?.goalMet ? t('dailyGoal.met') : t('home.targetQuestions', { count: faNum(target, lang) })}
            </span>
            <span className="sr-only">{t('dailyGoal.change')}</span>
            {progress ? <DailyGoalRing compact progress={progress} />
              : <span className="skeleton-ring home-dial-placeholder" aria-hidden="true" />}
          </Link>
        </div>
        {mission ? (
          <>
            <p className="muted num-tabular home-mission-copy">
              {mission.kind === 'starter_practice' && context.hasPracticeQuestions && typeof estimatedMinutes === 'number'
                ? t('surface.missionTime', { minutes: faNum(estimatedMinutes, lang) })
                : t(shortReview ? 'surface.reviewQueue' : mission.subtitle, params)}
              {mission.kind !== 'starter_practice' && typeof estimatedMinutes === 'number' &&
                <> · {t('surface.missionTime', { minutes: faNum(estimatedMinutes, lang) })}</>}
            </p>
            <Link className="btn btn-primary home-study-primary" to={shortReview ? '/review?batch=short' : mission.to}>
              <span>{shortReview ? t('surface.shortReview', { count: faNum(SHORT_REVIEW_LIMIT, lang) }) : t(mission.title, params)}</span>
              <span className="mission-arrow" aria-hidden="true">
                <ChromeIcon name="forward" />
              </span>
            </Link>
          </>
        ) : context === null
          ? <p className="muted" role="alert">{t('mission.loadError')}</p>
          : <Skeleton className="home-mission-placeholder stack">
            <div className="home-mission-copy home-mission-copy-placeholder" aria-hidden="true">
              <SkeletonBar width="88%" shimmer />
              <SkeletonBar width="57%" />
            </div>
            <SkeletonBar className="skeleton-control home-study-primary" />
          </Skeleton>}
      </section>

      <section className="home-quiet-actions stack" aria-label={t('surface.actions')}>
        <div className="inset-group home-action-row">
          <h2 className="sr-only">{t('surface.actions')}</h2>
          <Link className="home-action" to="/exam">
            <span className="desk-icon" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false">
              <circle cx="16" cy="18" r="10" /><path d="M13 3h6m-3 0v5m8 2 2-2M16 12v6l4-3" />
              <path className="desk-illustration-fill" d="M16 18v-9a9 9 0 0 1 7 3z" />
            </svg></span>
            <strong>{t('surface.quickExam')}</strong>
            <span className="sr-only">{t('surface.examActionHint')}</span>
          </Link>
          <Link className="home-action" to="/plan">
            <span className="desk-icon" aria-hidden="true"><ChromeIcon name="calendar" /></span>
            <strong>{t('plan.title')}</strong>
          </Link>
          <Link className="home-action" to="/sos">
            <span className="desk-icon" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false">
              <circle className="calm-action-ring" cx="16" cy="16" r="12" />
              <circle cx="16" cy="16" r="8" /><circle className="desk-illustration-fill" cx="16" cy="16" r="3" />
            </svg></span>
            <strong>{t('surface.calm')}</strong>
            <span className="sr-only">{t('surface.calmActionHint')}</span>
          </Link>
        </div>
      </section>

      <section className="home-goal stack" aria-labelledby="home-goal-heading">
        <Link to="/plan" className="inset-group quiet-link inset-row home-target">
          <div className="home-goal-copy stack">
            <h2 id="home-goal-heading">{t('surface.goal')}</h2>
            <span>{program?.program ?? (plan ? fieldLabel(plan.targetField) : t('surface.setGoal'))}</span>
            {program && <span className="quiet-meta num-tabular home-cutoff">
              {t('surface.cutoff', { year, score: faNum(program.cutoff, lang) })}
            </span>}
          </div>
          <span className="row-chevron" aria-hidden="true" />
        </Link>
        <Link to="/stats" className="inset-group quiet-link home-weekly" data-has-activity={context?.surface.showWeeklyMomentum || undefined}>
          {context?.surface.showWeeklyMomentum && progress && <>
            <div className="home-week-caption">
              <strong>{t('surface.weekSummary')}</strong>
              <span className="quiet-meta">{t('surface.weekWindow')}</span>
            </div>
            <span className="sr-only home-weekly-momentum">
              {t('surface.weekly', { count: faNum(context.weeklySolvedCount, lang) })}
            </span>
            <dl className="home-weekly-metrics num-tabular">
              <div><dt>{t('surface.weekAnswers')}<ChromeIcon name="answers" /></dt><dd>{faNum(context.weeklySolvedCount, lang)}</dd></div>
              {context.accuracy !== undefined && <div><dt>{t('surface.accuracy')}<ChromeIcon name="target" /></dt>
                <dd>{faPercent(context.accuracy, lang)}</dd></div>}
              <div><dt>{t('family.activeDays')}<ChromeIcon name="calendar" /></dt><dd>{faNum(context.week.filter(({ count }) => count > 0).length, lang)}</dd></div>
              {context.accuracy === undefined && <div><dt>{t('surface.todayGoal')}<ChromeIcon name="target" /></dt><dd><bdi>{faNum(progress.todayAnsweredCount, lang)}/{faNum(progress.dailyTarget, lang)}</bdi></dd></div>}
            </dl>
          </>}
          <div className="home-weekly-header">
            <div className="home-goal-copy stack">
              <strong>{t('home.stats')}</strong>
            </div>
            {context?.surface.showWeeklyMomentum && <svg className="home-week-bars" width="73" height="28"
              viewBox="0 0 73 28" role="img" aria-label={t('surface.weeklyStrip')} aria-describedby="home-week-bars-details">
              <desc id="home-week-bars-details">{context.week.map(({ dateIso, count }) => t('surface.weekDay', {
                day: faDate(new Date(dateIso + 'T12:00:00').getTime(), { weekday: 'long' }, lang),
                count: faNum(count, lang),
              })).join(' · ')}</desc>
              {context.week.map(({ dateIso, count }, index) => {
                const height = count === 0 ? 3 : 7 + Math.round(19 * count / peak);
                return <rect key={dateIso} x={(6 - index) * 11} y={28 - height} width="7" height={height}
                  rx="2" data-active={count > 0} data-today={dateIso === today} />;
              })}
            </svg>}
            <ForwardBadge />
          </div>
        </Link>
      </section>

      {context?.surface.showSurvivalShortcutOnHome && (
        <section className="home-quiet-actions stack">
          <Link className="quiet-link inset-row inset-group home-survival" to="/survival">
            {t('survival.entry')}<span className="row-chevron" aria-hidden="true" />
          </Link>
        </section>
      )}
    </div>
  );
}
