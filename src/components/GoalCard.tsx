import { CUTOFF_DISCLAIMER_DARI, CUTOFFS_1405, getCutoffProgram } from '../data/cutoffs';
import { getFieldWeightProfile } from '../data/fieldWeights';
import { faNum } from '../lib/format';

interface Props {
  programId: string;
  compact?: boolean;
  onChangeGoal?: () => void;
}

export default function GoalCard({ programId, compact = false, onChangeGoal }: Props) {
  const program = getCutoffProgram(programId);
  const title = program && getFieldWeightProfile(program.field).titleDari;

  return (
    <section className={`card goal-card${compact ? ' goal-card-compact' : ''}`} aria-label="هدف کانکور">
      <div className="row spread">
        <h2>{title || 'هدف کانکور'}</h2>
        {onChangeGoal && <button type="button" className="btn" onClick={onChangeGoal}>تغییر هدف یا برنامه</button>}
      </div>
      {program ? (
        <>
          <div className="goal-identity">
            <p className="muted small">{program.field}</p>
            <p>{program.program}</p>
          </div>
          <dl className="goal-metrics">
            <div className="goal-metric-primary">
              <dt>کمترین نمرهٔ قبولی عمومی {faNum(CUTOFFS_1405.year)}</dt>
              <dd>{faNum(program.cutoff)}</dd>
            </div>
            <div><dt>میانگین نمره</dt><dd>{faNum(program.avg)}</dd></div>
            <div><dt>بالاترین نمره</dt><dd>{faNum(program.top)}</dd></div>
            <div><dt>تعداد قبول‌شده</dt><dd>{faNum(program.count)}</dd></div>
          </dl>
        </>
      ) : <p className="muted">اطلاعات رشتهٔ انتخاب‌شده در جدول قبولی موجود نیست.</p>}
      <p className="goal-disclaimer small">{CUTOFF_DISCLAIMER_DARI}</p>
    </section>
  );
}
