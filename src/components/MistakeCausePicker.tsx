import { useId, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { MISTAKE_TAGS, type AnswerRecord, type MistakeTag, type Question } from '../data/schema';
import { getMistakeAnswer, toggleAnswerMistakeTag } from '../db/mistakeAnswers';
import { haptics } from '../lib/haptics';
import { useI18n } from '../lib/i18n';
import MistakeRepairSheet, { getMistakeRepairAction, type MistakeRepairAction } from './MistakeRepairSheet';

export default function MistakeCausePicker({ answer, question }: { answer: AnswerRecord; question: Question }) {
  const { t } = useI18n();
  const heading = useId();
  const saving = useRef(false);
  const repairButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [openRepair, setOpenRepair] = useState<MistakeRepairAction>();
  const { attemptId, questionId } = answer;
  const saved = useLiveQuery(async () => {
    try {
      return (await getMistakeAnswer(attemptId, questionId)) ?? null;
    } catch { return 'error' as const; }
  }, [attemptId, questionId]);
  const selectedTag = saved === undefined || saved === 'error' ? answer.mistakeTag : saved?.mistakeTag;
  const repair = getMistakeRepairAction(selectedTag, question, answer.selectedIndex);

  async function toggle(tag: MistakeTag) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setSaveError(false);
    try {
      await toggleAnswerMistakeTag(answer, tag);
      haptics('tap');
    } catch { setSaveError(true); }
    finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="mistake-picker" role="group" aria-labelledby={heading} aria-describedby={`${heading}-guide`}>
      <p className="small muted" id={heading}>{t('dna.prompt')}</p>
      <p className="small muted guide-note" id={`${heading}-guide`}>{t('dna.guide')}</p>
      <div className="mistake-cause-options">
        {MISTAKE_TAGS.map((tag) => (
          <button key={tag} type="button" className="chip chip-btn"
            aria-pressed={selectedTag === tag}
            disabled={busy || saved === 'error'} onClick={() => void toggle(tag)}>
            {t(`mistake.cause.${tag}`)}
          </button>
        ))}
      </div>
      {repair && <button className="btn" type="button" ref={repairButton} aria-haspopup="dialog"
        disabled={busy || saved === 'error'} onClick={() => setOpenRepair(repair)}>{t(repair.label)}</button>}
      {(saveError || saved === 'error') && <p className="small" role="alert">{t('dna.saveError')}</p>}
      {openRepair && <MistakeRepairSheet action={openRepair} question={question}
        selectedIndex={answer.selectedIndex} returnFocus={repairButton.current} onDismiss={() => setOpenRepair(undefined)} />}
    </div>
  );
}
