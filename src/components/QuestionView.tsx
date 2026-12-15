import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../lib/i18n';
import { getCurriculumNode } from '../data/curriculum';
import type { Question } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import { faNum } from '../lib/format';
import GradeLabel from './GradeLabel';
import MathText from './MathText';
import QuestionDiagram from './QuestionDiagram';
import QuestionReportAction from './QuestionReportAction';
import { haptics } from '../lib/haptics';
import { useAnnouncer } from './LiveAnnouncer';
import { selectEliminatedOptionIndices } from '../logic/hintLadder';
import HintLadder, { type HintControls } from './HintLadder';
import WorkedSolutionView, { ReadAloud, VerbalStepsView } from './WorkedSolutionView';
import VoiceNoteControl from './VoiceNoteControl';

interface Props {
  question: Question;
  index?: number;
  total?: number;
  /** گزینه انتخاب‌شده کاربر (null = هنوز جواب نداده) */
  selected: number | null;
  /** آیا نتیجه/توضیح‌ها نمایش داده شود (حالت تمرین یا مرور کارنامه) */
  revealed: boolean;
  onSelect?: (index: number) => void;
  eliminated?: readonly number[];
  onToggleEliminated?: (index: number) => void;
  inReviewQueue?: boolean;
  onAddToReview?: () => void | Promise<void>;
  addingToReview?: boolean;
  allowReporting?: boolean;
  gradedOnSelect?: boolean;
  foldPracticeTools?: boolean;
  mistakeFeedback?: ReactNode;
  hints?: HintControls;
  guess?: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean };
  solutionOnly?: boolean;
}

function PracticeTool({ label, kind, children }: {
  label: string; kind: 'steps' | 'reflection'; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div className="practice-tool" data-tool={kind}>
    <button type="button" className="disclosure-button" aria-expanded={open}
      aria-controls={id} onClick={() => setOpen(!open)}>
      {label}<span className="disclosure-chevron" aria-hidden="true" />
    </button>
    <div id={id} hidden={!open}>{open && children}</div>
  </div>;
}

export default function QuestionView({
  question,
  index,
  total,
  selected,
  revealed,
  onSelect,
  eliminated,
  onToggleEliminated,
  inReviewQueue,
  onAddToReview,
  addingToReview,
  allowReporting,
  gradedOnSelect,
  foldPracticeTools = false,
  mistakeFeedback,
  hints,
  guess,
  solutionOnly = false,
}: Props) {
  const { lang, t, subjectLabel, difficultyLabel } = useI18n();
  const announce = useAnnouncer();
  const node = getCurriculumNode(question.curriculum_node_id);
  const contentLang = question.language === 'dari' ? 'fa-AF' : question.language === 'pashto' ? 'ps-AF' : undefined;
  const detailsId = useId();
  const optionsId = useId();
  const [allOptions, setAllOptions] = useState(false);
  const compactAnswer = revealed && gradedOnSelect && selected != null;
  const feedbackRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = feedbackRef.current;
    if (!first || !compactAnswer) return;
    const last = first.nextElementSibling?.matches('.is-wrong-selected') ? first.nextElementSibling : first;
    const dock = first.closest('.study-session')?.querySelector('.study-dock');
    if (last.getBoundingClientRect().bottom > (dock?.getBoundingClientRect().top ?? window.innerHeight)) {
      first.scrollIntoView?.({ block: 'start' });
    }
  }, [compactAnswer]);
  const solutionNotice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (solutionOnly) solutionNotice.current?.focus();
  }, [solutionOnly]);
  const diagram = question.diagram && <QuestionDiagram key={`diagram-${question.id}`} diagram={question.diagram} lang={contentLang} />;
  const [expandedFor, setExpandedFor] = useState<string>();
  const expanded = solutionOnly || expandedFor === question.id;
  const canEliminate = !revealed && !!onSelect && !!onToggleEliminated;
  const canUseHints = !revealed && !!onSelect && !!hints && question.source_type !== 'kankor_form';
  const hintRemoved = canUseHints && hints.level === 2 ? selectEliminatedOptionIndices(question) : [];
  const optionLabel = (i: number) => faNum(i + 1);
  const correctIndex = getCorrectIndex(question);
  const wasWrong = revealed && selected != null && selected !== correctIndex;
  const chosenReason = wasWrong && selected != null ? question.options[selected]?.why_wrong : undefined;
  const correctReason = question.options[correctIndex]?.why_correct;
  const otherReasons = question.options.flatMap((option, i) =>
    i !== correctIndex && i !== selected && option.why_wrong?.trim() ? [{ i, text: option.why_wrong }] : [],
  );
  const textbook = [
    node && t('common.gradeNumber', { grade: faNum(node.grade) }),
    node?.textbookRef?.pages && t('question.textbookPage', { page: faNum(node.textbookRef.pages) }),
  ].filter(Boolean).join(' · ');
  const steps = revealed && (question.worked_solution
    ? <WorkedSolutionView key={question.id} solution={question.worked_solution} language={question.language} />
    : question.verbal_steps && <VerbalStepsView key={question.id} steps={question.verbal_steps} language={question.language} />);
  const reflection = wasWrong && <>{mistakeFeedback}<VoiceNoteControl key={question.id} questionId={question.id} /></>;
  const fold = foldPracticeTools && compactAnswer;

  return (
    <div className="question-view">
      <div className="question-metadata small muted num-tabular">
        <span>
          {subjectLabel(question.subject)}{revealed && <> · {question.chapter_ref || question.topic}</>}{' '}
          <GradeLabel grade={node?.grade} />
        </span>
        <span>
          {index != null && total != null && <>{t('question.position', { current: faNum(index + 1), total: faNum(total) })} · </>}
          {t('question.difficulty', { difficulty: difficultyLabel(question.difficulty) })}
        </span>
      </div>

      {lang === 'ps-AF' && question.language === 'dari' && (
        <p className="small muted question-language-note">{t('question.dariContent')}</p>
      )}
      {question.diagram?.placement === 'above-stem' && diagram}
      <h3 className="question-stem" lang={contentLang}><MathText text={question.question} /></h3>
      {question.diagram?.placement !== 'above-stem' && diagram}

      <div className="options" id={optionsId} data-summary={compactAnswer && !allOptions || undefined}>
        {question.options.map((opt, i) => {
          const isCorrect = i === correctIndex;
          const isSelected = i === selected;
          const removedByHint = hintRemoved.includes(i);
          const isEliminated = canEliminate && eliminated?.includes(i) === true;
          let cls = 'option';
          if (revealed) {
            if (isCorrect) cls += ' option-correct';
            else if (isSelected) cls += ' option-wrong';
          } else if (isSelected) {
            cls += ' option-selected';
          }
          if (isEliminated || removedByHint) cls += ' option-eliminated';
          return (
            <div key={i} hidden={!!compactAnswer && !allOptions && !isSelected && !isCorrect} className={canEliminate ? 'option-choice has-elimination' : 'option-choice'}>
              <button
                type="button"
                className={cls}
                onClick={() => {
                  if (!gradedOnSelect) haptics('tap');
                  onSelect?.(i);
                  if (isEliminated) announce(t('study.announceRestored', { option: optionLabel(i) }));
                }}
                disabled={revealed || !onSelect || removedByHint}
                aria-pressed={isSelected}
                aria-label={isEliminated || removedByHint ? t('question.eliminatedOption', { option: optionLabel(i), text: opt.text }) : undefined}
              >
                <span className="option-label num-tabular">{optionLabel(i)}</span>
                <span className="option-text" lang={contentLang}><MathText text={opt.text} /></span>
                <span className="option-mark">{revealed && (isCorrect ? '✓' : isSelected ? '✕' : '')}</span>
              </button>
              {canEliminate && !removedByHint && (
                <button type="button" className="btn option-strike" aria-pressed={isEliminated}
                  aria-label={t('question.eliminateOption', { option: optionLabel(i) })}
                  onClick={() => {
                    haptics('strike');
                    onToggleEliminated?.(i);
                    announce(t(isEliminated ? 'study.announceRestored' : 'study.announceEliminated', { option: optionLabel(i) }));
                  }}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                    <path d="M5 8h14M5 16h14M4 20 20 4" />
                  </svg>
                </button>
              )}
            </div>
          );
        })}
      </div>

      {canUseHints && <HintLadder question={question} removed={hintRemoved} contentLang={contentLang} {...hints} />}
      {guess && !revealed && question.source_type !== 'kankor_form' && (
        <label className="question-guess small">
          <input type="checkbox" checked={guess.checked} disabled={guess.disabled || !onSelect}
            onChange={(event) => guess.onChange(event.currentTarget.checked)} />
          {t('question.guessed')}
        </label>
      )}
      {compactAnswer && (
        <button type="button" className="btn small option-disclosure" aria-expanded={allOptions}
          aria-controls={optionsId} onClick={() => setAllOptions(!allOptions)}>
          {t('question.allOptions')}<span className="disclosure-chevron" aria-hidden="true" />
        </button>
      )}
      {revealed && (
        <div className="explanations" data-practice={fold || undefined}>
          {solutionOnly && <p className="small muted" role="status" tabIndex={-1} ref={solutionNotice}>{t('guide.stepTitle', { step: faNum(3, lang), title: t('hint.solutionOnly') })}</p>}
          <div className="row spread explanation-heading">
            <h4>{t('question.textbookExplanation')}</h4>
            {textbook && <span className="textbook-tag small num-tabular">{textbook}</span>}
          </div>
          <div className="explanation-callout" ref={feedbackRef}>
            <strong>{t('question.correctExplanation')}</strong>
            <p lang={contentLang}><MathText text={question.explanation || correctReason || ''} /></p>
            {question.explanation && correctReason && correctReason !== question.explanation && (
              <p lang={contentLang}><MathText text={correctReason} /></p>
            )}
            {question.subject === 'تاریخ' && question.verified && !question.worked_solution && !question.verbal_steps && (
              <ReadAloud key={question.id} text={question.explanation} language={question.language} explanation />
            )}
          </div>
          {wasWrong && (
            <div className="explanation is-wrong-selected">
              <strong>{t('question.wrongExplanation')}</strong>
              <p lang={chosenReason ? contentLang : undefined}>
                <MathText text={chosenReason?.trim() ? chosenReason : t('question.noWrongReason')} />
              </p>
            </div>
          )}
          {fold && steps
            ? <PracticeTool key={`steps-${question.id}`} kind="steps" label={t('worked.title')}>{steps}</PracticeTool>
            : steps}
          {!fold && reflection}
          {otherReasons.length > 0 && (
            <div className="other-explanations">
              {!solutionOnly && <button type="button" className="disclosure-button"
                aria-expanded={expanded} aria-controls={detailsId}
                onClick={() => setExpandedFor(expanded ? undefined : question.id)}>
                {t(expanded ? 'question.hideOtherReasons' : 'question.showOtherReasons')}
                <span className="disclosure-chevron" aria-hidden="true" />
              </button>}
              <div id={detailsId} className="disclosure-panel" aria-hidden={!expanded}>
                <ul>
                  {otherReasons.map(({ i, text }) => (
                    <li className="explanation" key={i}>
                      <strong>{optionLabel(i)})</strong> <span lang={contentLang}><MathText text={text} /></span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {fold && reflection && <PracticeTool key={`reflection-${question.id}`} kind="reflection"
            label={t('practice.reflection')}>{reflection}</PracticeTool>}
          <p className="study-hint"><MathText text={t('question.studyHint', { chapter: question.chapter_ref })} /></p>
          {onAddToReview && (
            <div className="row question-review-action">
              {inReviewQueue ? (
                <span className="chip" role="status">{t('question.inReviewQueue')}</span>
              ) : (
                <button type="button" className="btn small" disabled={addingToReview} onClick={onAddToReview}>
                  {t('question.addToReview')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {allowReporting && <QuestionReportAction key={`report-${question.id}`} question={question} />}
    </div>
  );
}
