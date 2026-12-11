import { useId, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { tryShare } from '../lib/appShare';

export default function SharedExamCode({ label, code, message = code, long = false }: {
  label: string; code: string; message?: string; long?: boolean;
}) {
  const { t } = useI18n();
  const fieldId = useId();
  const [notice, setNotice] = useState<'copied' | 'copyManually'>();
  const [manualText, setManualText] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setNotice('copied');
      setManualText(false);
    } catch {
      setNotice('copyManually');
      setManualText(true);
    }
  }

  async function share() {
    if (await tryShare({ text: message }) === 'unavailable') await copy();
  }

  return <div className="stack">
    <div className="stack shared-exam-field">
      <label htmlFor={fieldId}>{label}</label>
      {long ? <textarea id={fieldId} dir="ltr" className="shared-exam-code" value={code} readOnly rows={3} />
        : <input id={fieldId} dir="ltr" className="shared-exam-code" type="text" value={code} readOnly />}
    </div>
    <div className="row shared-exam-actions">
      <button type="button" className="btn" onClick={() => void copy()}>{t('duel.copy')}</button>
      <button type="button" className="btn" onClick={() => void share()}>{t('duel.share')}</button>
    </div>
    {notice && <p className="small muted" role="status">{t(`duel.${notice}`)}</p>}
    {manualText && message !== code && <label className="stack shared-exam-field">
      <span>{t('duel.message')}</span>
      <textarea dir="rtl" readOnly value={message} rows={4} />
    </label>}
  </div>;
}
