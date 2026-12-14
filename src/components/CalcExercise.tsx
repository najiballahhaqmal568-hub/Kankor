import { useEffect, useRef } from 'react';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import type { CalcDrillQuestion } from '../logic/calcClubEngine';
import MathText from './MathText';

function Formula({ text }: { text: string }) {
  return <MathText text={`$${text}$`} />;
}

export default function CalcExercise({ question, selection, onAnswer, compact = false }: {
  question: CalcDrillQuestion;
  selection: number | undefined;
  onAnswer: (position: number) => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const feedbackHeading = useRef<HTMLHeadingElement>(null);
  const revealed = selection !== undefined;
  const selected = revealed ? question.options[selection] : undefined;
  const correct = question.options.find(option => option.correct);
  const otherTraps = question.options.filter((option) => !option.correct && option !== selected);
  const Prompt = compact ? 'h3' : 'h2';

  useEffect(() => {
    const heading = feedbackHeading.current;
    if (!revealed || !heading) return;
    const dock = heading.closest('.calc-session')?.querySelector('.study-dock');
    if (!dock) {
      heading.focus();
      return;
    }
    heading.focus({ preventScroll: true });
    const solution = heading.closest('.explanation-callout');
    if (!solution) return;
    const last = solution.parentElement?.querySelector('.is-wrong-selected') ?? solution;
    if (last.getBoundingClientRect().bottom > dock.getBoundingClientRect().top) {
      solution.scrollIntoView?.({ block: 'start' });
    }
  }, [revealed]);

  return <>
    <Prompt>{t(question.promptKey)}</Prompt>
    <p className="calc-expression"><Formula text={question.expression} /></p>
    <div className="options calc-options">
      {question.options.map((option, position) => (
        <button key={option.text} type="button" disabled={revealed}
          className={`option${revealed && option.correct ? ' option-correct' : selected === option ? ' option-wrong' : ''}`}
          onClick={() => onAnswer(position)} aria-pressed={selected === option}>
          <span className="option-label">{faNum(position + 1)}</span>
          <span className="option-text"><Formula text={option.text} /></span>
          <span className="option-mark" aria-label={revealed && option.correct ? t('report.correctAnswers') : undefined}>
            {revealed && (option.correct ? '✓' : selected === option ? '✕' : '')}
          </span>
        </button>
      ))}
    </div>
    {revealed && (
      <div className="explanations calc-feedback">
        <section className="explanation-callout">
          <div className="row spread">
            <h3 ref={feedbackHeading} tabIndex={-1}>{t('calc.shortcut')}</h3>
            {!compact && correct && <strong className="calc-value">
              <span className="sr-only">{t('report.correctAnswers')} </span><Formula text={correct.text} />
            </strong>}
          </div>
          <p><MathText text={t(question.shortcutKey, question.shortcutParams)} /></p>
          {question.shortcutExpression && <p><Formula text={question.shortcutExpression} /></p>}
        </section>
        {!!selected?.whyWrongKey && (
          <section className="explanation is-wrong-selected">
            <div className="row spread">
              <h3>{t('calc.trap')}</h3>
              {!compact && <strong className="calc-value"><Formula text={selected.text} /></strong>}
            </div>
            <p><MathText text={t(selected.whyWrongKey, selected.whyWrongParams)} /></p>
          </section>
        )}
        {!compact && <details>
          <summary>{t('calc.otherTraps')}</summary>
          <ul className="calc-traps">
            {otherTraps.map((option) => option.whyWrongKey && (
              <li key={option.text}>
                <strong><Formula text={option.text} /></strong>
                <p><MathText text={t(option.whyWrongKey, option.whyWrongParams)} /></p>
              </li>
            ))}
          </ul>
        </details>}
      </div>
    )}
  </>;
}
