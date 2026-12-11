import { useId, useRef, useState } from 'react';
import type { Question } from '../data/schema';
import { MAX_REPORT_NOTE, REPORT_REASONS, saveQuestionReport, type ReportReason } from '../db/questionReports';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import ModalSheet from './ModalSheet';

export default function QuestionReportAction({ question }: { question: Question }) {
  const { t } = useI18n();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>();
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState<'saved' | 'duplicate'>();
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);

  function show() {
    setReason(undefined);
    setNote('');
    setFeedback(undefined);
    setError(false);
    setOpen(true);
  }

  async function save(close: () => void) {
    if (!reason || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError(false);
    try {
      setFeedback(await saveQuestionReport(question, reason, note));
      close();
    } catch {
      setError(true);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="question-report">
      <button className="question-report-trigger small" type="button" ref={trigger}
        aria-haspopup="dialog" aria-disabled={saving || undefined} onClick={() => { if (!saving) show(); }}>{t('reports.action')}</button>
      {feedback && <span className="small muted" role="status">{t(`reports.${feedback}`)}</span>}
      {open && (
        <ModalSheet className="question-report-sheet" role="dialog" titleId={id} descriptionId={`${id}-description`}
          initialFocus={cancel} returnFocus={trigger.current} onDismiss={() => setOpen(false)}>
          {(close) => (
            <form className="report-sheet-content stack" onSubmit={(event) => {
              event.preventDefault();
              void save(() => close());
            }}>
              <h2 id={id}>{t('reports.action')}</h2>
              <p className="small muted" id={`${id}-description`}>{t('reports.offlineInfo')}</p>
              <label className="report-field" htmlFor={`${id}-reason`}>
                {t('reports.reason')}
                <select id={`${id}-reason`} value={reason ?? ''} required disabled={saving} onChange={(event) => {
                  setReason(REPORT_REASONS.find((value) => value === event.currentTarget.value));
                }}>
                  <option value="" disabled>{t('reports.chooseReason')}</option>
                  {REPORT_REASONS.map((value) => <option key={value} value={value}>{t(`reports.reason.${value}`)}</option>)}
                </select>
              </label>
              <label className="report-field" htmlFor={`${id}-note`}>
                {t('reports.note', { count: faNum(MAX_REPORT_NOTE) })}
                <textarea id={`${id}-note`} rows={3} value={note} maxLength={MAX_REPORT_NOTE} disabled={saving}
                  onChange={(event) => setNote(event.currentTarget.value)} />
              </label>
              {error && <p className="small" role="alert">{t('reports.saveError')}</p>}
              <div className="confirm-sheet-actions">
                <button ref={cancel} className="btn" type="button" onClick={() => close()}>{t('common.cancel')}</button>
                <button className="btn btn-primary" type="submit" disabled={!reason || saving}>{t('reports.save')}</button>
              </div>
            </form>
          )}
        </ModalSheet>
      )}
    </div>
  );
}
