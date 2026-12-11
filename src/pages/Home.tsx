import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import OnboardingFlow from '../components/OnboardingFlow';
import Skeleton, { SkeletonBar } from '../components/Skeleton';
import { CUTOFFS_1405, getCutoffProgram } from '../data/cutoffs';
import { ALL_CURRICULUM_NODES, getCurriculumNode } from '../data/curriculum';
import { db } from '../db/db';
import { getActiveExam } from '../db/examSession';
import { getActiveCommitment, getTasksForDate } from '../db/planner';
import { getDueCount } from '../db/reviewQueue';
import { readStudyActivity } from '../db/studyActivity';
import { loadStudyEvidence } from '../db/studyEvidence';
import { loadStudyRoi } from '../db/studyRoi';
import { localStudyDate } from '../lib/dailyGoal';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { localizePlanTaskTitle } from '../lib/planCopy';
import { readPlanDraft } from '../lib/planDraft';
import { completeOnboarding, isOnboardingComplete } from '../lib/settings';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { pickNextBestAction } from '../logic/dailyCoach';
import { getFinalMonthProgress } from '../logic/finalMonth';
import { computeHomeSurfaceState } from '../logic/homeSurface';
import { computeMasteryMap } from '../logic/masteryMap';
import { getTimeBand, shiftDate } from '../logic/planner';
import { computeSurvivalBooklet } from '../logic/survivalBooklet';

async function readHome(today: string) {
  const now = Date.now();
  return db.transaction('r', [db.activeExam, db.attempts, db.answers, db.srsCards, db.questions, db.commitments, db.planTasks, db.meta, db.practiceRecalls], async () => {
    const [active, due, plan, activity, evidence] = await Promise.all([
      getActiveExam(), getDueCount(now), getActiveCommitment(), readStudyActivity(), loadStudyEvidence(now),
    ]);
    const todayTask = plan && (await getTasksForDate(plan.id, today)).find(({ status }) => status === 'pending');
    const mastery = computeMasteryMap({ ...evidence, nodes: ALL_CURRICULUM_NODES });
    const installedTopics = new Set(evidence.questions.map(({ subject, topic }) => JSON.stringify([subject, topic])));
    const roi = !active && !due && !mastery.rustingCount && evidence.attempts.length
      ? await loadStudyRoi(now, installedTopics) : undefined;

    for (const attempt of evidence.attempts) {
      const answered = attempt.perSubject.reduce((count, subject) => count + subject.correct + subject.wrong, 0);
      if (answered > 0) activity.push({ dateIso: localStudyDate(attempt.finishedAt), count: answered });
    }
    const saturday = shiftDate(today, -((new Date(now).getDay() + 1) % 7));
    const totalAnswers = activity.reduce((count, { count: solved }) => count + solved, 0);
    const weeklySolvedCount = activity.reduce((count, day) =>
      day.dateIso >= saturday && day.dateIso <= today ? count + day.count : count, 0);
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
    const hasHistory = !!(active || evidence.attempts.length || totalAnswers || evidence.answers.length || plan ||
      readPlanDraft() || evidence.srsCards.length || await db.commitments.count() || await db.planTasks.count() ||
      await db.practiceRecalls.count());
    return {
      active, due, plan, todayTask, hasHistory, rustingNodesCount: mastery.rustingCount, quickWin: roi?.bestQuickWin,
      weeklySolvedCount, surface, hasPracticeQuestions: evidence.questions.length > 0,
    };
  });
}

export default function Home() {
  const { lang, t, fieldLabel } = useI18n();
  const [welcomed, setWelcomed] = useState(isOnboardingComplete);
  const homeHeading = useRef<HTMLHeadingElement>(null);
  const focusHome = useRef(false);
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

  return (
    <div className="home-study home-surface stack">
      <section className="inset-group group-content stack home-mission" aria-labelledby="mission-heading" data-mission={mission?.kind}>
        <h1 id="mission-heading" tabIndex={-1} ref={homeHeading}>{t('surface.today')}</h1>
        {mission ? (
          <>
            <p className="muted num-tabular home-mission-copy">{t(
              firstDay && context.hasPracticeQuestions ? 'surface.firstPractice' : mission.subtitle, params,
            )}</p>
            <Link className="btn btn-primary home-study-primary" to={mission.to}>{t(mission.title, params)}</Link>
          </>
        ) : context === null
          ? <p className="muted" role="alert">{t('mission.loadError')}</p>
          : <Skeleton className="home-mission-placeholder stack">
            <div className="home-mission-copy" aria-hidden="true"><SkeletonBar width="88%" shimmer /><br />
              <SkeletonBar width="57%" /></div>
            <SkeletonBar className="skeleton-control home-study-primary" />
          </Skeleton>}
      </section>

      <section className="inset-group home-goal" aria-labelledby="home-goal-heading">
        <Link to="/plan" className="quiet-link inset-row">
          <div className="home-goal-copy stack">
            <h2 id="home-goal-heading">{t('surface.goal')}</h2>
            <span>{program?.program ?? (plan ? fieldLabel(plan.targetField) : t('surface.setGoal'))}</span>
            {program && <span className="quiet-meta num-tabular">
              {t('surface.cutoff', { year, score: faNum(program.cutoff, lang) })}
            </span>}
            {context?.surface.showWeeklyMomentum && (
              <span className="quiet-meta num-tabular home-weekly-momentum">
                {t('surface.weekly', { count: faNum(context.weeklySolvedCount, lang) })}
              </span>
            )}
          </div>
          <span className="row-chevron" aria-hidden="true" />
        </Link>
      </section>

      <section className="home-quiet-actions stack" aria-label={t('surface.actions')}>
        <div className="home-action-row">
          <Link className="btn" to="/exam">{t('surface.quickExam')}</Link>
          <Link className="btn" to="/sos">{t('surface.calm')}</Link>
        </div>
        {context?.surface.showSurvivalShortcutOnHome && (
          <Link className="quiet-link inset-row inset-group home-survival" to="/survival">
            {t('survival.entry')}<span className="row-chevron" aria-hidden="true" />
          </Link>
        )}
      </section>
    </div>
  );
}
