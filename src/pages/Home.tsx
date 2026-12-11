import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import DailyGoalRing from '../components/DailyGoalRing';
import GoalCard from '../components/GoalCard';
import OnboardingFlow from '../components/OnboardingFlow';
import StudyPriorityMap from '../components/StudyPriorityMap';
import Skeleton, { SkeletonBar } from '../components/Skeleton';
import StatsStrip from '../components/StatsStrip';
import WeeklyChallengeCard from '../components/WeeklyChallengeCard';
import { CUTOFFS_1405 } from '../data/cutoffs';
import { ALL_CURRICULUM_NODES, getCurriculumNode } from '../data/curriculum';
import type { Attempt } from '../data/schema';
import { db } from '../db/db';
import { getActiveExam } from '../db/examSession';
import { getActiveCommitment, getTasksForDate } from '../db/planner';
import { getDueCount } from '../db/reviewQueue';
import { readStudyActivity } from '../db/studyActivity';
import { loadStudyEvidence } from '../db/studyEvidence';
import { loadStudyRoi } from '../db/studyRoi';
import { localStudyDate, summarizeDailyGoal, type StudyDay } from '../lib/dailyGoal';
import { faNum } from '../lib/format';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { localizePlanTaskTitle } from '../lib/planCopy';
import { readPlanDraft } from '../lib/planDraft';
import { completeOnboarding, isOnboardingComplete, useDailyTarget } from '../lib/settings';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { MAX_CHOICES } from '../logic/choiceSimulator';
import { pickNextBestAction } from '../logic/dailyCoach';
import { computeMasteryMap } from '../logic/masteryMap';
import RecallShelf from './RecallShelf';

const groups = [
  { title: 'coach.learning', links: [['/mastery-map', 'mastery.entry'], ['/survival', 'survival.entry'], ['/calc-club', 'calc.entry']] },
  { title: 'coach.planning', links: [['/planner', 'plan.title'], ['/choices', 'coach.choices'], ['/family-report', 'family.title']] },
  { title: 'coach.challenges', links: [['/duel', 'duel.title'], ['/sos', 'sos.entry']] },
] as const satisfies readonly { title: TranslationKey; links: readonly (readonly [string, TranslationKey])[] }[];

function countThisWeek(activity: readonly StudyDay[], now: number) {
  const beginning = new Date(now);
  beginning.setDate(beginning.getDate() - ((beginning.getDay() + 1) % 7));
  const saturday = localStudyDate(beginning.getTime());
  const today = localStudyDate(now);
  return activity.reduce((count, day) => day.dateIso >= saturday && day.dateIso <= today ? count + day.count : count, 0);
}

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

    let latestDiagnostic: Attempt | undefined;
    for (const attempt of evidence.attempts) {
      if (attempt.mode === 'diagnostic' && (!latestDiagnostic || attempt.finishedAt > latestDiagnostic.finishedAt)) {
        latestDiagnostic = attempt;
      }
      const answered = attempt.perSubject.reduce((count, subject) => count + subject.correct + subject.wrong, 0);
      if (answered > 0) activity.push({ dateIso: localStudyDate(attempt.finishedAt), count: answered });
    }
    const readiness = latestDiagnostic && {
      subjects: latestDiagnostic.perSubject,
      answers: evidence.records.filter(({ attemptId }) => attemptId === latestDiagnostic.id),
    };
    const hasHistory = !!(active || evidence.attempts.length || activity.length || plan || readPlanDraft() ||
      evidence.srsCards.length || await db.commitments.count() || await db.planTasks.count() || await db.practiceRecalls.count());
    return {
      active, due, plan, todayTask, activity, readiness, hasHistory, mastery, quickWin: roi?.bestQuickWin,
      weekAnswers: countThisWeek(activity, now), hasPracticeQuestions: evidence.questions.length > 0,
    };
  });
}

export default function Home() {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const [welcomed, setWelcomed] = useState(isOnboardingComplete);
  const homeHeading = useRef<HTMLHeadingElement>(null);
  const focusHome = useRef(false);
  const target = useDailyTarget();
  const now = useLocalStudyDay();
  const today = localStudyDate(now);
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

  if (context && !context.hasHistory && !welcomed) {
    return <OnboardingFlow onComplete={() => {
      completeOnboarding();
      focusHome.current = true;
      setWelcomed(true);
    }} />;
  }

  const active = context?.active;
  const task = context?.todayTask;
  const mission = context && pickNextBestAction({
    activeExam: active && {
      answered: active.questionIds.filter((id) => active.answers[id] != null).length,
      total: active.questionIds.length,
    },
    dueReviewCount: context.due,
    rustingNodesCount: context.mastery.rustingCount,
    quickWin: context.quickWin && { subject: context.quickWin.subject, topic: context.quickWin.topic },
    todayTask: task && {
      id: task.id, title: (task.nodeId && getCurriculumNode(task.nodeId)?.title) || localizePlanTaskTitle(task.title, lang),
    },
    hasPracticeQuestions: context.hasPracticeQuestions,
  });
  const params = mission?.params && Object.fromEntries(Object.entries(mission.params).map(([key, value]) =>
    [key, typeof value === 'number' ? faNum(value, lang) : value],
  ));

  const toolLabels = { year: faNum(CUTOFFS_1405.year, lang), count: faNum(MAX_CHOICES, lang) };

  return (
    <div className="home-study stack">
      <section className="home-welcome">
        <h1 className="page-title" tabIndex={-1} ref={homeHeading}>{t('app.brand')}</h1>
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
        <h2 id="mission-heading">{t('coach.heading')}</h2>
        {mission ? (
          <>
            <p className="muted num-tabular home-mission-copy">{t(mission.subtitle, params)}</p>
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

      <StatsStrip labels={[t('coach.weekAnswers'), t('coach.masteredNodes'), t('coach.dueReviews')]}
        values={context === undefined ? undefined : context
          ? [context.weekAnswers, context.mastery.masteredCount, context.due].map((count) => faNum(count, lang))
          : ['—', '—', '—']} />

      <div className="home-tool-groups stack">
        {groups.map(({ title, links }) => (
          <section className="home-tools stack" key={title} aria-label={t(title, toolLabels)}>
            <h2>{t(title, toolLabels)}</h2>
            <nav className="quiet-list inset-group" aria-label={t(title, toolLabels)}>
              {links.map(([to, label]) => (
                <Link className="quiet-link inset-row" key={to} to={to}>
                  <span>{t(label, toolLabels)}</span><span className="row-chevron" aria-hidden="true" />
                </Link>
              ))}
            </nav>
          </section>
        ))}
      </div>

      <details className="home-more inset-group">
        <summary className="inset-row">{t('coach.more')}</summary>
        <div className="group-content stack">
          <nav className="quiet-list" aria-label={t('home.shortcuts')}>
            <Link className="quiet-link inset-row" to="/exam">{t('exam.title')}<span className="row-chevron" aria-hidden="true" /></Link>
            <Link className="quiet-link inset-row" to="/stats">{t('home.stats')}<span className="row-chevron" aria-hidden="true" /></Link>
            {!context?.plan && <Link className="quiet-link inset-row" to="/plan/setup">
              {t('diagnostic.setGoal')}<span className="row-chevron" aria-hidden="true" />
            </Link>}
          </nav>
          <RecallShelf />
          {context && <WeeklyChallengeCard active={active} />}
          {context?.readiness && <StudyPriorityMap {...context.readiness} compact />}
          {context?.plan && <GoalCard compact programId={context.plan.targetProgramId} onChangeGoal={() => navigate('/plan/setup')} />}
        </div>
      </details>
    </div>
  );
}
