import { memo, useId, useRef, useState, type RefObject } from 'react';
import type { ActiveExam } from '../data/schema';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import ModalSheet from './ModalSheet';

const filters = ['all', 'unanswered', 'flagged'] as const;
type Filter = typeof filters[number];

export default memo(function QuestionMap({ exam, index, busy, onClose, onSelect, trigger }: {
  exam: ActiveExam;
  index: number;
  busy: boolean;
  onClose: () => void;
  onSelect: (index: number) => void;
  trigger: RefObject<HTMLButtonElement>;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const firstFilter = useRef<HTMLButtonElement>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const flagged = new Set(exam.flagged);
  const cells = exam.questionIds.map((id, position) => ({
    id, position, answered: exam.answers[id] != null, flagged: flagged.has(id),
  }));
  const counts = {
    all: cells.length,
    unanswered: cells.filter((cell) => !cell.answered).length,
    flagged: cells.filter((cell) => cell.flagged).length,
  };
  const visible = cells.filter((cell) => filter === 'all' || (filter === 'unanswered' ? !cell.answered : cell.flagged));

  return (
    <ModalSheet className="question-map" role="dialog" titleId={titleId} initialFocus={firstFilter}
      returnFocus={trigger.current} onDismiss={onClose} shortcut="m">
      {(close) => (
        <div className="question-map-sheet">
          <div className="sheet-handle" aria-hidden="true" />
          <div className="row spread">
            <h2 id={titleId}>{t('study.map')}</h2>
            <button type="button" className="btn small" onClick={() => close()}>{t('study.closeMap')}</button>
          </div>
          <div className="segmented-control study-segments map-filters" role="group" aria-label={t('study.mapFilters')}>
            {filters.map((value) => (
              <button type="button" key={value} ref={value === 'all' ? firstFilter : undefined}
                aria-pressed={filter === value} onClick={() => setFilter(value)}>
                <span>{t(`study.map.${value}`)}</span> <bdi>{faNum(counts[value])}</bdi>
              </button>
            ))}
          </div>
          <div className="question-map-scroll">
            {visible.length === 0 && <p className="muted" role="status">{t('study.mapEmpty')}</p>}
            <div className="q-grid study-map-grid">
              {visible.map((cell) => {
                const number = faNum(cell.position + 1);
                return (
                  <button
                    type="button"
                    key={cell.id}
                    className={`q-grid-cell${cell.answered ? ' answered' : ''}${cell.flagged ? ' flagged' : ''}${cell.position === index ? ' current' : ''}`}
                    aria-current={cell.position === index ? 'step' : undefined}
                    aria-label={t('study.mapCell', {
                      number, answer: t(cell.answered ? 'study.answered' : 'study.map.unanswered'),
                      flag: t(cell.flagged ? 'study.map.flagged' : 'study.unflagged'),
                    })}
                    disabled={busy}
                    onClick={() => close(() => onSelect(cell.position))}
                  >
                    {number}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </ModalSheet>
  );
});
