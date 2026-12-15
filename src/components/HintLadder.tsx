import { useEffect, useId, useRef } from 'react';
import type { Question } from '../data/schema';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { buildHintStepOne, topicBeforeAnswer, type HintLevel } from '../logic/hintLadder';
import MathText from './MathText';

export interface HintControls {
  level: HintLevel;
  onAdvance: (level: HintLevel) => void;
  onSolve: () => void;
}

export default function HintLadder({ question, level, onAdvance, onSolve, removed, contentLang }: HintControls & {
  question: Question; removed: readonly number[]; contentLang?: string;
}) {
  const { t, lang, subjectLabel } = useI18n();
  const heading = useId();
  const ladder = useRef<HTMLElement>(null);
  const previous = useRef(level);
  useEffect(() => {
    if (level > previous.current) ladder.current?.scrollIntoView?.({ block: 'nearest' });
    previous.current = level;
  }, [level]);
  const conceptCue = level > 0 ? buildHintStepOne(question).conceptCue : null;
  const topic = level > 0 ? topicBeforeAnswer(question) : null;
  const step = (number: number, title: string) => t('guide.stepTitle', { step: faNum(number, lang), title });
  return <section ref={ladder} data-level={level} className="hint-ladder stack" aria-labelledby={heading}>
    <h4 id={heading}>{t('hint.title')}</h4>
    <p className="small muted guide-note">{t('hint.guide')}</p>
    {level > 0 && <div className="stack hint-evidence" role="status">
      <p className="small muted">{step(1, t('hint.concept'))}</p>
      {topic && <p><MathText text={topic} /></p>}
      {!topic && !conceptCue && <p>{subjectLabel(question.subject)}</p>}
      {conceptCue && <p lang={contentLang}><MathText text={conceptCue} /></p>}
    </div>}
    {level === 2 && <div className="stack hint-evidence" role="status">
      <p className="small muted">{step(2, t('hint.narrow', { count: faNum(removed.length, lang) }))}</p>
      <ul className="stack hint-reasons">
        {removed.map((index) => <li key={index}>
          <strong>{t('hint.option', { option: faNum(index + 1) })} <MathText text={question.options[index].text} /></strong>
          <p lang={contentLang}><MathText text={question.options[index].why_wrong?.trim() || t('question.noWrongReason')} /></p>
        </li>)}
      </ul>
    </div>}
    <button type="button" className="btn small" onClick={level === 2 ? onSolve : () => onAdvance(level === 0 ? 1 : 2)}>
      {level === 0 ? step(1, t('hint.first')) : level === 1 ? step(2, t('hint.second', { count: faNum(2, lang) })) : step(3, t('hint.solve'))}
    </button>
  </section>;
}
