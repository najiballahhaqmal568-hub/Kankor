import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { CALC_PACE_TARGET_SECONDS } from '../data/calcClub';
import { db } from '../db/db';
import { loadStudyEvidence } from '../db/studyEvidence';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { computeSurvivalBooklet } from '../logic/survivalBooklet';
import ContextNavigation from './ContextNavigation';

export default function BankNavigation({ current, showCalculation = false }: {
  current: '/bank' | '/mastery-map';
  showCalculation?: boolean;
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
      <ContextNavigation section="bank" current={current} stubbornCount={count} />
      {showCalculation && (
        <Link to="/calc-club" className="context-calc inset-group quiet-link inset-row">
          <span className="context-calc-label">{t('context.calculation', { seconds: faNum(CALC_PACE_TARGET_SECONDS, lang) })}</span>
          <span className="row-chevron" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
