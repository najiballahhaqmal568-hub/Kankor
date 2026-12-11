import ContextNavigation, { ContextBackLink } from '../components/ContextNavigation';
import DetailPage from '../components/DetailPage';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router-dom';
import { CUTOFF_FIELDS, CUTOFFS_1405, getCutoffProgram, searchCutoffPrograms } from '../data/cutoffs';
import { editSavedChoices, getSavedChoices } from '../db/savedChoices';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import {
  analyzeChoicePortfolio, CUTOFF_MARGIN, evaluateHypotheticalScore, MAX_CHOICES,
  MAX_HYPOTHETICAL_SCORE, MIN_HYPOTHETICAL_SCORE, suggestedSafetyPrograms,
} from '../logic/choiceSimulator';

const SEARCH_PAGE_SIZE = 12;
const HISTORY_ID = 'choices-history-note';

export default function Choices() {
  const { t, lang, fieldLabel } = useI18n();
  const [params] = useSearchParams();
  const goalProgram = getCutoffProgram(params.get('program') ?? '');
  const saved = useLiveQuery(() => getSavedChoices().catch(() => null), []);
  const [field, setField] = useState('');
  const [query, setQuery] = useState('');
  const [searchLimit, setSearchLimit] = useState(SEARCH_PAGE_SIZE);
  const [score, setScore] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const programs = CUTOFFS_1405.programs;
  const year = faNum(CUTOFFS_1405.year, lang);
  const limit = faNum(MAX_CHOICES, lang);
  const selected = (saved ?? []).flatMap(({ programId }) => {
    const program = getCutoffProgram(programId);
    return program ? [program] : [];
  });
  const selectedIds = new Set(selected.map(({ id }) => id));
  const portfolio = analyzeChoicePortfolio(selected);
  const hasSpace = !!saved && selected.length < MAX_CHOICES;
  const canEdit = !!saved && !saving;
  const canAdd = hasSpace && !saving;
  const suggestions = hasSpace ? suggestedSafetyPrograms(programs, selected) : [];
  const matches = searchCutoffPrograms(query, field || undefined);
  const comparison = score === undefined ? undefined : evaluateHypotheticalScore(score, programs, selected);
  const sliderValue = score ?? MIN_HYPOTHETICAL_SCORE;

  async function edit(action: Parameters<typeof editSavedChoices>[0]) {
    setSaving(true);
    setSaveError(false);
    try { await editSavedChoices(action); }
    catch { setSaveError(true); }
    finally { setSaving(false); }
  }

  return (
    <DetailPage className="choice-simulator" header={<>
        <div className="row spread bank-browse-header">
          <h1 className="page-title">{t('choices.title', { count: limit, year })}</h1>
          <ContextBackLink compact to="/plan" label="context.backPlan" />
        </div>
        <ContextNavigation section="plan" current="/choices" />
    </>}>
      <p className="small muted guide-note">{t('choices.guide', { count: limit })}</p>
      <p className="goal-disclaimer choice-history small" id={HISTORY_ID}>{t('choices.historyNote', { year })}</p>

      <section className="inset-group group-content stack" aria-labelledby="choices-selected" aria-describedby={HISTORY_ID}>
        <h2 id="choices-selected" className="guide-step-heading">
          {t('guide.stepTitle', { step: faNum(1, lang), title: t('choices.savedTitle', { count: limit }) })}
        </h2>
        {saved === undefined && <p role="status">{t('common.loading')}</p>}
        {(saved === null || saveError) && <p role="alert">{t(saved === null ? 'choices.loadError' : 'choices.saveError')}</p>}
        {saved && <p className="small muted num-tabular" role="status">
          {t('choices.savedCount', { count: faNum(selected.length), total: faNum(MAX_CHOICES) })}
        </p>}
        {hasSpace && <button type="button" className="btn"
          onClick={() => document.getElementById('choice-catalog-query')?.focus()}>{t('choices.find')}</button>}
        {hasSpace && goalProgram && !selectedIds.has(goalProgram.id) && (
          <button type="button" className="btn" disabled={!canAdd}
            onClick={() => void edit({ type: 'add', programId: goalProgram.id })}>
            {t('choices.addProgram', { program: goalProgram.program })}
          </button>
        )}
        <ol className="choice-items">
          {selected.map((program, index) => {
            const rank = faNum(index + 1);
            return (
              <li key={program.id} className="choice-item stack">
                <div className="choice-item-heading">
                  <bdi className="chip num-tabular">{rank}</bdi>
                  <div><h3>{program.program}</h3><span className="small muted">{fieldLabel(program.field)}</span></div>
                </div>
                <dl className="goal-metrics num-tabular">
                  <div><dt>{t('goal.cutoff', { year })}</dt><dd>{faNum(program.cutoff)}</dd></div>
                  <div><dt>{t('goal.average')}</dt><dd>{faNum(program.avg)}</dd></div>
                  <div><dt>{t('goal.highest')}</dt><dd>{faNum(program.top)}</dd></div>
                  <div><dt>{t('goal.admitted')}</dt><dd>{faNum(program.count)}</dd></div>
                </dl>
                {portfolio.narrowSeatIds.includes(program.id) && <p className="small muted">{t('choices.lowAdmissions')}</p>}
                <div className="row choice-order">
                  <button type="button" className="btn small" disabled={!canEdit || index === 0}
                    aria-label={t('choices.moveUp', { rank })} onClick={() => void edit({ type: 'move', direction: -1, programId: program.id })}>↑</button>
                  <button type="button" className="btn small" disabled={!canEdit || index === selected.length - 1}
                    aria-label={t('choices.moveDown', { rank })} onClick={() => void edit({ type: 'move', direction: 1, programId: program.id })}>↓</button>
                  <button type="button" className="btn small" disabled={!canEdit} aria-label={t('choices.removeRank', { rank })}
                    onClick={() => void edit({ type: 'remove', programId: program.id })}>{t('choices.remove')}</button>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="inset-group group-content stack" aria-labelledby="choices-risk" aria-describedby={HISTORY_ID}>
        <h2 id="choices-risk" className="guide-step-heading">
          {t('guide.stepTitle', { step: faNum(2, lang), title: t('choices.riskTitle') })}
        </h2>
        <p className="choice-risk-badge" data-risk={portfolio.safetyLevel}>{t(`choices.risk.${portfolio.safetyLevel}`)}</p>
        <p className="small muted">{t(`choices.riskExplanation.${portfolio.safetyLevel}`)}</p>
        {portfolio.minCutoff !== undefined && portfolio.maxCutoff !== undefined && <p className="small num-tabular">
          {t('choices.spread', { low: faNum(portfolio.minCutoff), high: faNum(portfolio.maxCutoff),
            spread: faNum(portfolio.spread) })}
        </p>}
        {portfolio.orderWarnings.length > 0 && <ul className="choice-text-list small">
          {portfolio.orderWarnings.map(([earlier, later]) =>
            <li key={JSON.stringify([earlier, later])}>{t('choices.outOfOrder', { earlier: faNum(earlier + 1), later: faNum(later + 1) })}</li>)}
        </ul>}
        {suggestions.length > 0 && <>
          <h3>{t('choices.suggestions')}</h3>
          <ul className="choice-items">
            {suggestions.map((program) => <li className="choice-result" key={program.id}>
              <span>{program.program}<small className="quiet-meta num-tabular">{t('choices.cutoffShort', { year, score: faNum(program.cutoff) })}</small></span>
              <button type="button" className="btn small" disabled={!canAdd}
                aria-label={t('choices.addProgram', { program: program.program })}
                onClick={() => void edit({ type: 'add', programId: program.id })}>{t('choices.addSafer')}</button>
            </li>)}
          </ul>
        </>}
      </section>

      <section className="inset-group group-content stack" aria-labelledby="choices-what-if" aria-describedby={HISTORY_ID}>
        <h2 id="choices-what-if" className="guide-step-heading">
          {t('guide.stepTitle', { step: faNum(3, lang), title: t('choices.whatIfTitle') })}
        </h2>
        <p className="small muted">{t('choices.whatIfHint')}</p>
        <label className="choice-score-control">
          <span>{t('choices.score')} <bdi className="num-tabular">{faNum(sliderValue)}</bdi></span>
          <input type="range" min={MIN_HYPOTHETICAL_SCORE} max={MAX_HYPOTHETICAL_SCORE} value={sliderValue}
            aria-valuetext={faNum(sliderValue)} onChange={(event) => setScore(event.target.valueAsNumber)}
            onClick={(event) => setScore(event.currentTarget.valueAsNumber)} />
        </label>
        <p className="small muted num-tabular">{t('choices.margin', { margin: faNum(CUTOFF_MARGIN), count: faNum(programs.length) })}</p>
        {comparison && <>
          <dl className="goal-metrics choice-score-counts num-tabular">
            <div><dt>{t('choices.band.above_1405', { year })}</dt><dd>{faNum(comparison.aboveCutoffCount)}</dd></div>
            <div><dt>{t('choices.band.borderline', { year })}</dt><dd>{faNum(comparison.borderlineCount)}</dd></div>
            <div><dt>{t('choices.band.below_1405', { year })}</dt><dd>{faNum(comparison.belowCutoffCount)}</dd></div>
          </dl>
          <ol className="choice-items">
            {comparison.choices.map(({ programId, difference, status }, index) => (
              <li className="choice-result" key={programId}>
                <span>{selected[index].program}</span>
                <small className="muted num-tabular">
                  {t(`choices.band.${status}`, { year })} <bdi>{faNum(difference > 0 ? `+${difference}` : difference)}</bdi>
                </small>
              </li>
            ))}
          </ol>
        </>}
      </section>

      <section className="inset-group group-content stack" aria-labelledby="choices-find" aria-describedby={HISTORY_ID}>
        <h2 id="choices-find">{t('choices.find')}</h2>
        <div className="choice-filters">
          <label><span>{t('choices.search')}</span><input id="choice-catalog-query" type="search" value={query} onChange={(event) => {
            setQuery(event.target.value);
            setSearchLimit(SEARCH_PAGE_SIZE);
          }} /></label>
          <label><span>{t('choices.fieldFilter')}</span><select value={field} onChange={(event) => {
            setField(event.target.value);
            setSearchLimit(SEARCH_PAGE_SIZE);
          }}>
            <option value="">{t('common.all')}</option>
            {CUTOFF_FIELDS.map((name) => <option key={name} value={name}>{fieldLabel(name)}</option>)}
          </select></label>
        </div>
        <p className="small muted num-tabular" role="status">{t('choices.matches', { count: faNum(matches.length) })}</p>
        <ul className="choice-items">
          {matches.slice(0, searchLimit).map((program) => (
            <li className="choice-result" key={program.id}>
              <span>{program.program}<small className="quiet-meta num-tabular">{t('choices.cutoffShort', { year, score: faNum(program.cutoff) })}</small></span>
              <button type="button" className="btn small" disabled={!canAdd || selectedIds.has(program.id)}
                aria-label={t('choices.addProgram', { program: program.program })}
                onClick={() => void edit({ type: 'add', programId: program.id })}>
                {t(selectedIds.has(program.id) ? 'choices.added' : 'choices.add')}
              </button>
            </li>
          ))}
        </ul>
        {matches.length > searchLimit && <button type="button" className="btn" onClick={() =>
          setSearchLimit((limit) => limit + SEARCH_PAGE_SIZE)}>{t('choices.more')}</button>}
      </section>
    </DetailPage>
  );
}
