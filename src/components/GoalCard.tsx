import { Link } from 'react-router-dom';
import { CUTOFFS_1405, getCutoffProgram } from '../data/cutoffs';
import { titleDari } from '../data/locales/fa-AF';
import { titlePashto } from '../data/locales/ps-AF';
import { faNum } from '../lib/format';
import { useI18n, type AppLang } from '../lib/i18n';
import { MAX_CHOICES } from '../logic/choiceSimulator';
import Campus from './Campus';

const fieldTitles: Record<AppLang, Readonly<Record<string, string>>> = { 'fa-AF': titleDari, 'ps-AF': titlePashto };

export default function GoalCard({ programId }: { programId: string }) {
  const { lang, t, fieldLabel } = useI18n();
  const program = getCutoffProgram(programId);
  const titles = fieldTitles[lang];
  const year = faNum(CUTOFFS_1405.year);
  const choices = <Link to={program ? `/choices?${new URLSearchParams({ program: program.id })}` : '/choices'}
    className="btn small">{t('choices.entry', { count: faNum(MAX_CHOICES) })}</Link>;
  if (!program) return <section className="inset-group group-content goal-card">
    <h2>{t('goal.title')}</h2><p>{t('goal.missingProgram')}</p>{choices}
  </section>;

  return <details className="inset-group goal-card goal-profile num-tabular">
    <summary>
      <span className="goal-cover">
        <Campus />
        <span className="goal-subject">{fieldLabel(program.field)}</span>
        <strong>{faNum(program.program)}</strong>
        <span className="goal-score">{t('goal.shortCutoff', { year })} <bdi>{faNum(program.cutoff)}</bdi></span>
      </span>
      <span className="goal-note small">{t('goal.reference', { year })}<span className="row-chevron" aria-hidden="true" /></span>
    </summary>
    <div className="goal-facts stack">
      <h2>{titles[program.field] ?? titles.default}</h2>
      <dl className="goal-metrics">
        <div className="goal-metric-primary"><dt>{t('goal.cutoff', { year })}</dt><dd>{faNum(program.cutoff)}</dd></div>
        <div><dt>{t('goal.average')}</dt><dd>{faNum(program.avg)}</dd></div>
        <div><dt>{t('goal.highest')}</dt><dd>{faNum(program.top)}</dd></div>
        <div><dt>{t('goal.admitted')}</dt><dd>{faNum(program.count)}</dd></div>
      </dl>
      <p className="goal-disclaimer small">{t('goal.cutoffDisclaimer')}</p>
      {choices}
    </div>
  </details>;
}
