import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { LESSON_BRIEFS } from '../data/lessonBriefs';
import { CALC_PACE_TARGET_SECONDS } from '../data/calcClub';
import { db } from '../db/db';
import { loadStudyEvidence } from '../db/studyEvidence';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { computeSurvivalBooklet } from '../logic/survivalBooklet';
import ContextNavigation from './ContextNavigation';
import { ForwardBadge } from './ChromeIcon';

export default function BankNavigation({ current, heading, search, children, showCalculation = false, results = false }: {
  current: '/bank' | '/mastery-map';
  heading: ReactNode;
  children?: ReactNode;
  search?: ReactNode;
  showCalculation?: boolean;
  results?: boolean;
}) {
  const { t, lang } = useI18n();
  const day = useLocalStudyDay();
  const count = useLiveQuery(async () => {
    try {
      if (!await db.answers.count()) return undefined;
      return computeSurvivalBooklet(await loadStudyEvidence()).stubbornItems.length;
    } catch { return undefined; }
  }, [day]);
  return (
    <div className="context-bank-tools stack">
      <header className="page-sheet stack">
        {heading}
        <ContextNavigation section="bank" current={current} stubbornCount={count} />
        {search}
      </header>
      {children}
      {current === '/bank' && !results && LESSON_BRIEFS.length > 0 && (
        <Link to="/cheat-sheets" className="lesson-shelf-link inset-group quiet-link inset-row">
          <span>{t('lesson.sheets')}</span><ForwardBadge />
        </Link>
      )}
      {showCalculation && (
        <Link to="/calc-club" className="context-calc inset-group quiet-link inset-row">
          <span className="desk-icon" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false">
            <rect x="7" y="6" width="18" height="20" rx="3" /><path d="M11 11h10M11 17h4m-2-2v4m5 3h3m-3-4h3" />
          </svg></span>
          <strong className="context-calc-label">{t('context.calculationTitle')}</strong>
          <bdi className="context-calc-time num-tabular" title={t('context.calculation', { seconds: faNum(CALC_PACE_TARGET_SECONDS, lang) })}>
            {faNum(CALC_PACE_TARGET_SECONDS, lang)} {t('common.second')}
          </bdi>
          <ForwardBadge />
        </Link>
      )}
    </div>
  );
}
