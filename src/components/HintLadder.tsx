import { useId } from 'react';
import type { Question } from '../data/schema';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { buildHintStepOne, type HintLevel } from '../logic/hintLadder';
import MathText from './MathText';

export interface HintControls {
  level: HintLevel;
  onAdvance: (level: HintLevel) => void;
  onSolve: () => void;
}

export default function HintLadder({ question, level, onAdvance, onSolve, removed, contentLang }: HintControls & {
  question: Question; removed: readonly number[]; contentLang?: string;
}) {
  const { t, lang } = useI18n();
  const heading = useId();
  const { topic, chapterRef, conceptCue } = level > 0 ? buildHintStepOne(question)
    : { topic: '', chapterRef: '', conceptCue: null };
  return <section className="hint-ladder stack" aria-labelledby={heading}>
    <h4 id={heading}>{t('hint.title')}</h4>
    {level > 0 && <div className="stack hint-evidence" role="status">
      <p className="small muted">{t('hint.step', { step: faNum(1) })} · {t('hint.concept')}</p>
      <p><MathText text={topic} />{chapterRef && chapterRef !== topic && <> · <MathText text={chapterRef} /></>}</p>
      {conceptCue && <p lang={contentLang}><MathText text={conceptCue} /></p>}
    </div>}
    {level === 2 && <div className="stack hint-evidence" role="status">
      <p className="small muted">{t('hint.step', { step: faNum(2) })} · {t('hint.narrow', { ratio: faPercent(0.5, lang) })}</p>
      <ul className="stack hint-reasons">
        {removed.map((index) => <li key={index}>
          <strong>{t('hint.option', { option: faNum(index + 1) })} <MathText text={question.options[index].text} /></strong>
          <p lang={contentLang}><MathText text={question.options[index].why_wrong?.trim() || t('question.noWrongReason')} /></p>
        </li>)}
      </ul>
    </div>}
    <button type="button" className="btn small" onClick={level === 2 ? onSolve : () => onAdvance(level === 0 ? 1 : 2)}>
      {level === 0 ? t('hint.first') : level === 1 ? t('hint.second', { count: faNum(2) }) : t('hint.solve')}
    </button>
  </section>;
}
