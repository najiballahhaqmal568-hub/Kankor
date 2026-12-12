import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { briefText, type ConfusionPairCard, type FormulaBlankCard } from '../data/lessonBriefs';
import { setLessonStar } from '../db/lessonStars';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import MathText from './MathText';

export function LessonFormula({ text }: { text: string }) {
  return <MathText text={`$${faNum(text)}$`} />;
}

function StarButton({ card, nodeId, saved }: { card: FormulaBlankCard; nodeId: string; saved: boolean | undefined }) {
  const { t, lang } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function change() {
    setError(false);
    setBusy(true);
    try {
      await setLessonStar({ nodeId, formulaId: card.id }, !saved);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <div className="lesson-star-control">
    <button className="btn lesson-star" type="button" aria-pressed={saved ?? false} disabled={busy || saved === undefined}
      aria-label={t('lesson.starLabel', { formula: faNum(briefText(card.title, lang)) })} onClick={() => void change()}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" />
      </svg>
      {t(saved ? 'lesson.starred' : 'lesson.star')}
    </button>
    {saved && <Link className="lesson-booklet-link" to="/survival#lesson-stars">{t('lesson.openBooklet')}</Link>}
    {error && <span role="alert" className="small">{t('lesson.saveError')}</span>}
  </div>;
}

export function FormulaRecallCard({ card, nodeId, saved, startInRecall = false }: {
  card: FormulaBlankCard;
  nodeId: string;
  saved?: boolean;
  startInRecall?: boolean;
}) {
  const { t, lang } = useI18n();
  const heading = useId();
  const [testing, setTesting] = useState(startInRecall);
  const [picked, setPicked] = useState<string>();
  const selectedWrong = card.distractors.find(({ text }) => text === picked);
  const options = card.distractors.map(({ text }) => text);
  const answerPosition = Array.from(card.id).reduce((sum, char) => sum + char.charCodeAt(0), 0) % (options.length + 1);
  options.splice(answerPosition, 0, card.answer);

  function switchMode() {
    setPicked(undefined);
    setTesting(!testing);
  }

  return <article id={startInRecall ? undefined : `formula-${card.id}`} tabIndex={-1} aria-labelledby={heading}
    className="inset-group group-content stack lesson-card">
    <h3 id={heading}><MathText text={faNum(briefText(card.title, lang))} /></h3>
    {!startInRecall && <StarButton card={card} nodeId={nodeId} saved={saved} />}
    <p className="lesson-equation"><LessonFormula text={testing && picked === undefined ? card.clozeExpression : card.expression} /></p>
    {!testing && <p className="small muted"><MathText text={faNum(briefText(card.note, lang))} /></p>}
    {testing && <>
      <div className="lesson-options" role="group" aria-label={t('lesson.fillBlank')}>
        {options.map((option) => <button key={option} type="button" className="btn"
          aria-pressed={picked === option} aria-disabled={picked !== undefined}
          data-answer={picked === undefined ? undefined : option === card.answer ? 'correct' : option === picked ? 'wrong' : undefined}
          onClick={() => { if (picked === undefined) setPicked(option); }}><LessonFormula text={option} /></button>)}
      </div>
      {picked !== undefined && <>
        <p className="explanation-callout" role="status">
          <strong>{t(selectedWrong ? 'lesson.rightAnswer' : 'lesson.correct')}</strong>{' '}
          <LessonFormula text={card.answer} /><br />
          <MathText text={faNum(briefText(card.note, lang))} />
        </p>
        <dl className="lesson-wrong-options">
          {card.distractors.map(({ text, whyWrong }) => <div key={text} className={text === picked ? 'explanation is-wrong-selected' : undefined}>
            <dt><LessonFormula text={text} /> {text === picked && <span className="small">{t('lesson.yourChoice')}</span>}</dt>
            <dd><MathText text={faNum(briefText(whyWrong, lang))} /></dd>
          </div>)}
        </dl>
      </>}
    </>}
    <div className="lesson-actions">
      <button className={testing ? 'btn' : 'btn btn-primary'} type="button" onClick={switchMode}>
        {t(testing ? 'lesson.readAgain' : 'lesson.testMe')}
      </button>
      {picked !== undefined && <button className="btn" type="button" onClick={() => setPicked(undefined)}>
        {t('lesson.tryAgain')}
      </button>}
    </div>
  </article>;
}

export function ConfusionCard({ card }: { card: ConfusionPairCard }) {
  const { t, lang } = useI18n();
  const heading = useId();
  const [index, setIndex] = useState<number>();
  const [picked, setPicked] = useState<'left' | 'right'>();
  const sides = [
    { side: 'left', title: card.leftTitle, points: card.leftPoints, order: 'lesson.first' },
    { side: 'right', title: card.rightTitle, points: card.rightPoints, order: 'lesson.second' },
  ] as const;
  const item = index === undefined ? undefined : card.quizItems[index];
  const answer = item && sides.find(({ side }) => side === item.side);
  const label = (value: typeof sides[number]) =>
    t('lesson.sideLabel', { side: t(value.order), title: faNum(briefText(value.title, lang)) });

  function advance() {
    setPicked(undefined);
    setIndex((previous) => previous !== undefined && previous + 1 < card.quizItems.length ? previous + 1 : undefined);
  }

  return <article className="inset-group group-content stack lesson-card lesson-pair" aria-labelledby={heading}>
    <h3 id={heading}>
      <MathText text={t('lesson.pairTitle', { first: faNum(briefText(card.leftTitle, lang)), second: faNum(briefText(card.rightTitle, lang)) })} />
    </h3>
    {item && index !== undefined ? <>
      <div className="row spread small muted">
        <strong>{t('lesson.whichOne')}</strong>
        <span className="num-tabular">{t('common.position', { current: faNum(index + 1), total: faNum(card.quizItems.length) })}</span>
      </div>
      <p className="lesson-quiz-statement"><MathText text={faNum(briefText(item.statement, lang))} /></p>
      <div className="lesson-options" role="group" aria-label={t('lesson.whichOne')}>
        {sides.map((side) => <button className="btn" key={side.side} type="button"
          aria-pressed={picked === side.side} aria-disabled={picked !== undefined}
          data-answer={picked === undefined ? undefined : side.side === item.side ? 'correct' : side.side === picked ? 'wrong' : undefined}
          onClick={() => { if (!picked) setPicked(side.side); }}><MathText text={label(side)} /></button>)}
      </div>
      {picked && answer && <div className={picked === item.side ? 'explanation-callout' : 'explanation is-wrong-selected'} role="status">
        <strong>{t(picked === item.side ? 'lesson.correct' : 'lesson.rightAnswer')} <MathText text={label(answer)} /></strong>
        <p><MathText text={faNum(briefText(item.reason, lang))} /></p>
      </div>}
      <div className="lesson-actions">
        <button className="btn" type="button" onClick={() => { setPicked(undefined); setIndex(undefined); }}>
          {t('lesson.readAgain')}
        </button>
        {picked && index + 1 < card.quizItems.length && <button className="btn btn-primary" type="button" onClick={advance}>{t('lesson.next')}</button>}
      </div>
    </> : <>
      <div className="lesson-pair-columns">
        {sides.map((side) => <section key={side.side}>
          <h4><MathText text={label(side)} /></h4>
          <ul>{side.points.map((point) => <li key={point.fa}>
            <MathText text={faNum(briefText(point, lang))} />
          </li>)}</ul>
        </section>)}
      </div>
      <button className="btn btn-primary" type="button" onClick={() => setIndex(0)}>{t('lesson.whichOne')}</button>
    </>}
  </article>;
}
