import { useId, useState } from 'react';
import { useI18n } from '../lib/i18n';
import { copyShareText, shareTextOrCopy } from '../lib/shareHelper';

export default function SharedExamCode({ label, code, message = code, long = false }: {
  label: string; code: string; message?: string; long?: boolean;
}) {
  const { t } = useI18n();
  const fieldId = useId();
  const [notice, setNotice] = useState<'copied' | 'shared' | 'unavailable'>();

  async function copy() {
    setNotice(await copyShareText(message));
  }

  async function share() {
    const { status } = await shareTextOrCopy({ title: label, text: message });
    setNotice(status === 'cancelled' ? undefined : status);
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
    {notice && <p className="small muted" role="status">{t(notice === 'unavailable' ? 'duel.copyManually' : `share.${notice}`)}</p>}
    {notice === 'unavailable' && message !== code && <label className="stack shared-exam-field">
      <span>{t('duel.message')}</span>
      <textarea dir="rtl" readOnly value={message} rows={4} />
    </label>}
  </div>;
}
