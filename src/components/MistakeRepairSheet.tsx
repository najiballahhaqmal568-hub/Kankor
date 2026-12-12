import { useId, useRef, useState } from 'react';
import { CALC_PACE_TARGET_SECONDS, calcCategoryForNode } from '../data/calcClub';
import type { FormulaBlankCard } from '../data/lessonBriefs';
import { getQuestionFormulaRecall } from '../data/questionFormulaRecall';
import { getCorrectIndex, type MistakeTag, type Question } from '../data/schema';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { generateCalcDrill } from '../logic/calcClubEngine';
import CalcExercise from './CalcExercise';
import { FormulaRecallCard } from './LessonCards';
import MathText from './MathText';
import ModalSheet from './ModalSheet';

export type MistakeRepairAction =
  | { label: 'dna.recallFormula'; card: FormulaBlankCard }
  | { label: 'dna.reviewExplanation' | 'dna.practiceCalculation' | 'dna.compareOptions' };

export function getMistakeRepairAction(tag: MistakeTag | undefined, question: Question, selectedIndex: number | null): MistakeRepairAction | undefined {
  const correctIndex = getCorrectIndex(question);
  if (correctIndex < 0 || selectedIndex === null || !question.options[selectedIndex] || selectedIndex === correctIndex) return;
  switch (tag) {
    case 'forgot': {
      const card = getQuestionFormulaRecall(question);
      return card ? { label: 'dna.recallFormula', card } : { label: 'dna.reviewExplanation' };
    }
    case 'calculation': return { label: 'dna.practiceCalculation' };
    case 'between_two': return { label: 'dna.compareOptions' };
  }
}

function QuickCalculation({ nodeId }: { nodeId: string }) {
  const { t } = useI18n();
  const category = calcCategoryForNode(nodeId);
  const [exercise] = useState(() => {
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    return generateCalcDrill(category, seed)[0];
  });
  const [selection, setSelection] = useState<number>();
  return <>
    <p className="quiet-meta">{t('context.calculation', { seconds: faNum(CALC_PACE_TARGET_SECONDS) })}</p>
    <p className="small muted">{t(`calc.category.${category}`)}</p>
    <CalcExercise question={exercise} selection={selection} compact
      onAnswer={(position) => setSelection((selected) => selected ?? position)} />
  </>;
}

function Explanation({ question, selectedIndex }: { question: Question; selectedIndex?: number }) {
  const { t } = useI18n();
  const correctIndex = getCorrectIndex(question);
  const correct = question.options[correctIndex];
  const selected = selectedIndex !== undefined ? question.options[selectedIndex] : undefined;
  const correctReason = correct.why_correct;
  const contentLang = question.language === 'dari' ? 'fa-AF' : undefined;

  return <>
    <p lang={contentLang}><MathText text={question.question} /></p>
    {selected && selectedIndex !== undefined && (
      <section className="explanation is-wrong-selected stack">
        <h3>{t('lesson.yourChoice')}</h3>
        <p lang={contentLang}><bdi>{faNum(selectedIndex + 1)}.</bdi> <MathText text={selected.text} /></p>
        <p lang={selected.why_wrong?.trim() ? contentLang : undefined}>
          <MathText text={selected.why_wrong?.trim() ? selected.why_wrong : t('question.noWrongReason')} />
        </p>
      </section>
    )}
    <section className="explanation is-correct stack">
      <h3>{t(selected ? 'lesson.rightAnswer' : 'question.correctExplanation')}</h3>
      {selected && <p lang={contentLang}><bdi>{faNum(correctIndex + 1)}.</bdi> <MathText text={correct.text} /></p>}
      <p lang={contentLang}><MathText text={question.explanation || correctReason || ''} /></p>
      {question.explanation && correctReason && correctReason !== question.explanation && (
        <p lang={contentLang}><MathText text={correctReason} /></p>
      )}
    </section>
  </>;
}

export default function MistakeRepairSheet({ action, question, selectedIndex, returnFocus, onDismiss }: {
  action: MistakeRepairAction;
  question: Question;
  selectedIndex: number | null;
  returnFocus: HTMLButtonElement | null;
  onDismiss: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);

  return <ModalSheet className="mistake-repair-sheet" role="dialog" titleId={titleId}
    initialFocus={closeButton} returnFocus={returnFocus} onDismiss={onDismiss}>
    {(close) => <div className="report-sheet-content stack mistake-repair-content">
      <div className="row spread">
        <h2 id={titleId}>{t(action.label)}</h2>
        <button className="btn small" ref={closeButton} type="button" onClick={() => close()}>{t('study.closeMap')}</button>
      </div>
      {action.label === 'dna.recallFormula' && (
        <FormulaRecallCard card={action.card} nodeId={question.curriculum_node_id} startInRecall />
      )}
      {action.label === 'dna.practiceCalculation' && <QuickCalculation nodeId={question.curriculum_node_id} />}
      {action.label === 'dna.reviewExplanation' && <Explanation question={question} />}
      {action.label === 'dna.compareOptions' && <Explanation question={question} selectedIndex={selectedIndex ?? undefined} />}
    </div>}
  </ModalSheet>;
}
