import { getCurriculumNode } from '../data/curriculum';
import type { Question } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import { getSubject } from '../data/subjects';
import { faNum } from '../lib/format';
import GradeLabel from './GradeLabel';
import MathText from './MathText';

const OPTION_LABELS = ['الف', 'ب', 'ج', 'د', 'ه', 'و'];

interface Props {
  question: Question;
  index?: number;
  total?: number;
  /** گزینه انتخاب‌شده کاربر (null = هنوز جواب نداده) */
  selected: number | null;
  /** آیا نتیجه/توضیح‌ها نمایش داده شود (حالت تمرین یا مرور کارنامه) */
  revealed: boolean;
  onSelect?: (index: number) => void;
}

export default function QuestionView({
  question,
  index,
  total,
  selected,
  revealed,
  onSelect,
}: Props) {
  const subject = getSubject(question.subject);
  const node = getCurriculumNode(question.curriculum_node_id);
  const correctIndex = getCorrectIndex(question);
  const wasWrong = revealed && selected != null && selected !== correctIndex;

  return (
    <div className="question-view">
      <div className="row spread small muted">
        <span>
          {subject.icon} {subject.name} · {question.topic}{' '}
          <GradeLabel grade={node?.grade} />
        </span>
        <span>
          {index != null && total != null && `سؤال ${faNum(index + 1)} از ${faNum(total)} · `}
          سختی: {question.difficulty}
        </span>
      </div>

      <h3 className="question-stem"><MathText text={question.question} /></h3>

      <div className="options">
        {question.options.map((opt, i) => {
          const isCorrect = i === correctIndex;
          const isSelected = i === selected;
          let cls = 'option';
          if (revealed) {
            if (isCorrect) cls += ' option-correct';
            else if (isSelected) cls += ' option-wrong';
          } else if (isSelected) {
            cls += ' option-selected';
          }
          return (
            <button
              key={i}
              className={cls}
              onClick={() => onSelect?.(i)}
              disabled={revealed || !onSelect}
              aria-pressed={isSelected}
            >
              <span className="option-label">{OPTION_LABELS[i] ?? faNum(i + 1)}</span>
              <MathText text={opt.text} className="option-text" />
              {revealed && isCorrect && <span className="option-mark">✓</span>}
              {revealed && isSelected && !isCorrect && <span className="option-mark">✕</span>}
            </button>
          );
        })}
      </div>

      {revealed && (
        <div className="explanations">
          {/* چرا پاسخ درست، درست است — همیشه نمایش داده می‌شود */}
          <p className="explanation-callout">💡 <MathText text={question.explanation} /></p>

          {wasWrong && (
            <p className="explanation is-wrong-selected">
              <strong>چرا گزینه انتخابی شما غلط بود:</strong>{' '}
              <MathText text={question.options[selected!].why_wrong ?? ''} />
            </p>
          )}

          {question.options.map((opt, i) => {
            const why = i === correctIndex ? opt.why_correct : opt.why_wrong;
            // بچ‌های شکل flat فقط یک متن `why` دارند، پس why_correct عیناً همان
            // explanation بالاست — دوباره چاپش نکن.
            if (!why || why === question.explanation) return null;
            return (
              <p key={i} className={`explanation ${i === correctIndex ? 'is-correct' : ''}`}>
                <strong>{(OPTION_LABELS[i] ?? faNum(i + 1))})</strong> <MathText text={why} />
              </p>
            );
          })}

          <p className="study-hint">📚 پیشنهاد مطالعه: <MathText text={question.chapter_ref} /></p>
        </div>
      )}
    </div>
  );
}
