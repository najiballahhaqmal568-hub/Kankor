import { useI18n } from '../lib/i18n';
import { getCurriculumNode } from '../data/curriculum';
import type { Question } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import { getSubject } from '../data/subjects';
import { faNum } from '../lib/format';
import GradeLabel from './GradeLabel';
import MathText from './MathText';

const OPTION_LABELS = ['question.optionA', 'question.optionB', 'question.optionC',
  'question.optionD', 'question.optionE', 'question.optionF'] as const;

interface Props {
  question: Question;
  index?: number;
  total?: number;
  /** گزینه انتخاب‌شده کاربر (null = هنوز جواب نداده) */
  selected: number | null;
  /** آیا نتیجه/توضیح‌ها نمایش داده شود (حالت تمرین یا مرور کارنامه) */
  revealed: boolean;
  onSelect?: (index: number) => void;
  inReviewQueue?: boolean;
  onAddToReview?: () => void | Promise<void>;
  addingToReview?: boolean;
}

export default function QuestionView({
  question,
  index,
  total,
  selected,
  revealed,
  onSelect,
  inReviewQueue,
  onAddToReview,
  addingToReview,
}: Props) {
  const { lang, t, subjectLabel, difficultyLabel } = useI18n();
  const subject = getSubject(question.subject);
  const node = getCurriculumNode(question.curriculum_node_id);
  const contentLang = question.language === 'dari' ? 'fa-AF' : undefined;
  const optionLabel = (i: number) => i < OPTION_LABELS.length ? t(OPTION_LABELS[i]) : faNum(i + 1);
  const correctIndex = getCorrectIndex(question);
  const wasWrong = revealed && selected != null && selected !== correctIndex;

  return (
    <div className="question-view">
      <div className="row spread small muted">
        <span>
          {subject.icon} {subjectLabel(subject.id)} · {question.topic}{' '}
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
      <h3 className="question-stem" lang={contentLang}><MathText text={question.question} /></h3>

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
              <span className="option-label">{optionLabel(i)}</span>
              <span className="option-text" lang={contentLang}><MathText text={opt.text} /></span>
              {revealed && isCorrect && <span className="option-mark">✓</span>}
              {revealed && isSelected && !isCorrect && <span className="option-mark">✕</span>}
            </button>
          );
        })}
      </div>

      {revealed && (
        <div className="explanations">
          {/* چرا پاسخ درست، درست است — همیشه نمایش داده می‌شود */}
          <p className="explanation-callout">
            <strong>💡 {t('question.correctExplanation')}</strong>{' '}
            <span lang={contentLang}><MathText text={question.explanation} /></span>
          </p>

          {wasWrong && (
            <p className="explanation is-wrong-selected">
              <strong>{t('question.wrongExplanation')}</strong>{' '}
              <span lang={contentLang}><MathText text={question.options[selected!].why_wrong ?? ''} /></span>
            </p>
          )}

          {question.options.map((opt, i) => {
            const why = i === correctIndex ? opt.why_correct : opt.why_wrong;
            // بچ‌های شکل flat فقط یک متن `why` دارند، پس why_correct عیناً همان
            // explanation بالاست — دوباره چاپش نکن.
            if (!why || why === question.explanation) return null;
            return (
              <p key={i} className={`explanation ${i === correctIndex ? 'is-correct' : ''}`}>
                <strong>{optionLabel(i)})</strong> <span lang={contentLang}><MathText text={why} /></span>
              </p>
            );
          })}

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
    </div>
  );
}
