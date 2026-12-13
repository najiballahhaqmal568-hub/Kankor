import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { clearAllVoiceNotes, getVoiceNotesStorageSummary } from '../db/voiceNotes';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { formatBytesLabel } from '../logic/voiceNotes';
import { useConfirmSheet } from './ConfirmSheet';

import SettingsDisclosure from './SettingsDisclosure';

export default function VoiceNotesSettings() {
  const { t, lang } = useI18n();
  const confirm = useConfirmSheet();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'success' | 'error'>();
  const lock = useRef(false);
  const summary = useLiveQuery(async () => {
    try { return await getVoiceNotesStorageSummary(); }
    catch { return null; }
  });

  async function clear() {
    if (lock.current || !summary?.count) return;
    lock.current = true;
    try {
      if (!await confirm({ title: t('voice.clearAll'), description: t('voice.clearConfirm'),
        confirmLabel: t('voice.clearAll'), variant: 'destructive' })) return;
      setBusy(true);
      await clearAllVoiceNotes();
      setArmed(false);
      setResult('success');
    } catch { setResult('error'); }
    finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <SettingsDisclosure icon="voice" label={t('voice.storage')} className="voice-storage">
      <p className="small muted">{t('voice.localOnly')}</p>
      {summary === undefined && <p role="status">{t('common.loading')}</p>}
      {summary === null && <p role="alert">{t('voice.loadError')}</p>}
      {summary && <p className="voice-storage-summary">
        {t('voice.summary', { count: faNum(summary.count, lang), size: formatBytesLabel(summary.totalBytes, lang) })}
      </p>}
      {!!summary?.count && (armed ? <div className="stack">
        <p>{t('voice.clearConfirm')}</p>
        <div className="settings-button-grid">
          <button type="button" className="btn" disabled={busy} onClick={() => setArmed(false)}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-destructive" disabled={busy} onClick={() => void clear()}>
            {t('voice.clearContinue')}
          </button>
        </div>
      </div> : <button type="button" className="btn" onClick={() => {
        setArmed(true);
        setResult(undefined);
      }}>{t('voice.clearAll')}</button>)}
      {result && <p role={result === 'success' ? 'status' : 'alert'}>{t(result === 'success' ? 'voice.clearDone' : 'voice.clearError')}</p>}
    </SettingsDisclosure>
  );
}
