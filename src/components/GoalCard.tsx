import { useI18n, type AppLang } from '../lib/i18n';
import { Link } from 'react-router-dom';
import { CUTOFFS_1405, getCutoffProgram } from '../data/cutoffs';
import { titleDari } from '../data/locales/fa-AF';
import { titlePashto } from '../data/locales/ps-AF';

import { faNum } from '../lib/format';
import { MAX_CHOICES } from '../logic/choiceSimulator';

const fieldTitles: Record<AppLang, Readonly<Record<string, string>>> = { 'fa-AF': titleDari, 'ps-AF': titlePashto };

interface Props {
  programId: string;
  compact?: boolean;
  onChangeGoal?: () => void;
}

export default function GoalCard({ programId, compact = false, onChangeGoal }: Props) {
  const { lang, t, fieldLabel } = useI18n();
  const program = getCutoffProgram(programId);
  const titles = fieldTitles[lang];
  const title = program ? titles[program.field] ?? titles.default : t('goal.title');

  return (
    <section className={`inset-group group-content goal-card${compact ? ' goal-card-compact' : ''}`} aria-label={t('goal.title')}>
      <div className="row spread">
        <h2>{title}</h2>
        {onChangeGoal && <button type="button" className="btn" onClick={onChangeGoal}>{t('goal.change')}</button>}
      </div>
      {program ? (
        <>
          <div className="goal-identity">
            <p className="muted small">{fieldLabel(program.field)}</p>
            <p>{program.program}</p>
          </div>
          <dl className="goal-metrics num-tabular">
            <div className="goal-metric-primary">
              <dt>{t('goal.cutoff', { year: faNum(CUTOFFS_1405.year) })}</dt>
              <dd>{faNum(program.cutoff)}</dd>
            </div>
            <div><dt>{t('goal.average')}</dt><dd>{faNum(program.avg)}</dd></div>
            <div><dt>{t('goal.highest')}</dt><dd>{faNum(program.top)}</dd></div>
            <div><dt>{t('goal.admitted')}</dt><dd>{faNum(program.count)}</dd></div>
          </dl>
        </>
      ) : <p className="muted">{t('goal.missingProgram')}</p>}
      <p className="goal-disclaimer small">{t('goal.cutoffDisclaimer')}</p>
      <Link to={program ? `/choices?${new URLSearchParams({ program: program.id })}` : '/choices'}
        className="btn small">{t('choices.entry', { count: faNum(MAX_CHOICES) })}</Link>
    </section>
  );
}
