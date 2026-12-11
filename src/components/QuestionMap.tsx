import { memo, useId, useMemo, useRef, useState, type RefObject } from 'react';
import type { Question } from '../data/schema';
import { BOOKLET_SECTIONS, bookletSectionFor } from '../data/subjects';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import ModalSheet from './ModalSheet';
import ScaleProgress from './ScaleProgress';

const filters = ['all', 'unanswered', 'flagged', 'fiftyFifty'] as const;
const layouts = ['unified', 'booklet'] as const;
type Filter = typeof filters[number];

interface Cell {
  id: string;
  position: number;
  section: ReturnType<typeof bookletSectionFor>;
  answered: boolean;
  flagged: boolean;
  fiftyFifty: boolean;
}

type Close = (afterClose?: () => void) => void;

const MapTile = memo(function MapTile({ position, answered, flagged, fiftyFifty, current, busy, onSelect, close }: {
  position: number;
  answered: boolean;
  flagged: boolean;
  fiftyFifty: boolean;
  current: boolean;
  busy: boolean;
  onSelect: (position: number) => void;
  close: Close;
}) {
  const { t } = useI18n();
  const number = faNum(position + 1);
  const label = t('study.mapCell', {
    number, answer: t(answered ? 'study.answered' : 'study.map.unanswered'),
    flag: t(flagged ? 'study.map.flagged' : 'study.unflagged'),
  });
  return (
    <button type="button"
      className={`q-grid-cell num-tabular${answered ? ' answered' : ''}${flagged ? ' flagged' : ''}${fiftyFifty ? ' fifty-fifty' : ''}${current ? ' current' : ''}`}
      aria-current={current ? 'step' : undefined}
      aria-label={fiftyFifty ? `${label}، ${t('study.fiftyFifty')}` : label}
      disabled={busy}
      onClick={() => close(() => onSelect(position))}>
      {number}
      {fiftyFifty && <i className="map-fifty-mark" aria-hidden="true" />}
    </button>
  );
});

export default memo(function QuestionMap({ questions, answers, flaggedIds, fiftyFiftyIds, index, busy, onClose, onSelect, trigger }: {
  questions: readonly Pick<Question, 'id' | 'subject'>[];
  answers: Readonly<Record<string, number | null>>;
  flaggedIds: readonly string[];
  fiftyFiftyIds?: readonly string[];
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
  const [layout, setLayout] = useState<typeof layouts[number]>('unified');
  const groups = useMemo(() => {
    const flagged = new Set(flaggedIds);
    const fiftyFifty = new Set(fiftyFiftyIds);
    const all: Cell[] = questions.map(({ id, subject }, position) => ({
      id, position, section: bookletSectionFor(subject), answered: answers[id] != null,
      flagged: flagged.has(id), fiftyFifty: fiftyFifty.has(id),
    }));
    return { all, unanswered: all.filter((cell) => !cell.answered), flagged: all.filter((cell) => cell.flagged),
      fiftyFifty: all.filter((cell) => cell.fiftyFifty) };
  }, [answers, flaggedIds, fiftyFiftyIds, questions]);
  const hasFiftyFifty = groups.fiftyFifty.length > 0;
  const activeFilter = filter === 'fiftyFifty' && !hasFiftyFifty ? 'all' : filter;
  const visible = groups[activeFilter];
  const sections = groups.all.some((cell) => cell.section === 'other') ? [...BOOKLET_SECTIONS, 'other' as const] : BOOKLET_SECTIONS;

  function tiles(cells: readonly Cell[], close: Close) {
    return <div className="q-grid study-map-grid">
      {cells.map(({ id, position, answered, flagged, fiftyFifty }) => (
        <MapTile key={id} position={position} answered={answered} flagged={flagged} fiftyFifty={fiftyFifty}
          current={position === index} busy={busy} onSelect={onSelect} close={close} />
      ))}
    </div>;
  }

  return (
    <ModalSheet className="question-map" role="dialog" titleId={titleId} initialFocus={firstFilter}
      returnFocus={trigger.current} onDismiss={onClose} shortcut="m">
      {(close) => (
        <div className="question-map-sheet">
          <div className="row spread">
            <h2 id={titleId}>{t('study.map')}</h2>
            <button type="button" className="btn small" onClick={() => close()}>{t('study.closeMap')}</button>
          </div>
          <div className="segmented-control study-segments map-layout" role="group" aria-label={t('study.mapLayout')}>
            {layouts.map((value) => <button key={value} type="button" aria-pressed={layout === value}
              onClick={() => setLayout(value)}>{t(`study.mapLayout.${value}`)}</button>)}
          </div>
          <p className="small muted guide-note">{t('study.bookletReason')}</p>
          <div className="segmented-control study-segments map-filters" role="group" aria-label={t('study.mapFilters')}>
            {filters.filter((value) => value !== 'fiftyFifty' || hasFiftyFifty).map((value) => (
              <button type="button" key={value} ref={value === 'all' ? firstFilter : undefined}
                aria-pressed={activeFilter === value} onClick={() => setFilter(value)}>
                <span>{t(`study.map.${value}`)}</span> <bdi className="num-tabular">{faNum(groups[value].length)}</bdi>
              </button>
            ))}
          </div>
          {(groups.flagged.length > 0 || hasFiftyFifty) && <div className="row small muted map-legend">
            {groups.flagged.length > 0 && <span><i className="map-flag-mark" aria-hidden="true" />{t('study.map.flagged')}</span>}
            {hasFiftyFifty && <span><i className="map-fifty-mark" aria-hidden="true" />{t('study.fiftyFifty')}</span>}
          </div>}
          <div className="question-map-scroll">
            {visible.length === 0 && <p className="muted" role="status">{t('study.mapEmpty')}</p>}
            {layout === 'unified' ? tiles(visible, close) : sections.map((section) => {
              const all = groups.all.filter((cell) => cell.section === section);
              const firstUnanswered = all.find((cell) => !cell.answered);
              const answered = all.filter((cell) => cell.answered).length;
              const matching = visible.filter((cell) => cell.section === section);
              const name = t(`study.booklet.${section}`);
              const heading = `${titleId}-${section}`;
              return <section className="booklet-section" key={section} aria-labelledby={heading} data-booklet-section={section}>
                <div className="row spread">
                  <h3 id={heading}>{name}</h3>
                  <bdi className="num-tabular booklet-count">{faNum(answered)} / {faNum(all.length)}</bdi>
                </div>
                {all.length > 0 && <ScaleProgress className="booklet-progress" value={answered} max={all.length} label={name} />}
                <button type="button" className="btn small booklet-jump" disabled={busy || !firstUnanswered}
                  onClick={() => { if (firstUnanswered) close(() => onSelect(firstUnanswered.position)); }}>
                  {t('study.firstUnanswered')}
                </button>
                {matching.length > 0 && tiles(matching, close)}
              </section>;
            })}
          </div>
        </div>
      )}
    </ModalSheet>
  );
});
