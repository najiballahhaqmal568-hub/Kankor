import { useId, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { clearSentReports, exportPendingReports, getQuestionReportCounts, syncPendingReports } from '../db/questionReports';
import { faNum } from '../lib/format';
import { type TranslationKey, useI18n } from '../lib/i18n';
import { useConfirmSheet } from './ConfirmSheet';

const endpoint = import.meta.env.VITE_REPORT_ENDPOINT?.trim();

export default function QuestionReportsSettings() {
  const { t } = useI18n();
  const confirm = useConfirmSheet();
  const titleId = useId();
  const counts = useLiveQuery(() => getQuestionReportCounts().catch(() => null), []);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ key: TranslationKey; error?: boolean }>();
  const [manualCopy, setManualCopy] = useState('');

  async function run(action: () => Promise<TranslationKey>, failure: TranslationKey) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(undefined);
    setManualCopy('');
    try {
      setMessage({ key: await action() });
    } catch {
      setMessage({ key: failure, error: true });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function download() {
    void run(async () => {
      const batch = await exportPendingReports();
      if (!batch.reports.length) return 'reports.nonePending';
      const url = URL.createObjectURL(new Blob([JSON.stringify(batch, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      try {
        link.href = url;
        link.download = `kankor-reports-${batch.exportedAt.slice(0, 10)}.json`;
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      return 'reports.downloaded';
    }, 'reports.exportError');
  }

  function copy() {
    void run(async () => {
      const batch = await exportPendingReports();
      if (!batch.reports.length) return 'reports.nonePending';
      const text = JSON.stringify(batch, null, 2);
      try {
        await navigator.clipboard.writeText(text);
        return 'reports.copied';
      } catch {
        // Older WebViews can still select and copy the exported text offline.
        setManualCopy(text);
        return 'reports.manualCopy';
      }
    }, 'reports.exportError');
  }

  async function clear() {
    if (!await confirm({
      title: t('reports.clearSent'),
      description: t('reports.clearConfirm'),
      confirmLabel: t('reports.clearSent'),
      variant: 'destructive',
    })) return;
    void run(async () => {
      await clearSentReports();
      return 'reports.cleared';
    }, 'reports.clearError');
  }

  return (
    <section className="inset-group settings-section stack" aria-labelledby={titleId}>
      <h3 id={titleId}>{t('reports.title')}</h3>
      <p className="small muted">
        {counts ? t('reports.counts', { pending: faNum(counts.pending), sent: faNum(counts.sent) })
          : t(counts === null ? 'reports.readError' : 'common.loading')}
      </p>
      <div className="row report-settings-actions">
        <button className="btn small" type="button" disabled={busy || !counts?.pending} onClick={download}>{t('reports.download')}</button>
        <button className="btn small" type="button" disabled={busy || !counts?.pending} onClick={copy}>{t('reports.copy')}</button>
        {endpoint && (
          <button className="btn small" type="button" disabled={busy || !counts?.pending}
            onClick={() => void run(async () =>
              await syncPendingReports(endpoint) ? 'reports.synced' : 'reports.nonePending',
            'reports.syncError')}>
            {t('reports.sync')}
          </button>
        )}
        <button className="btn small" type="button" disabled={busy || !counts?.sent} onClick={() => void clear()}>
          {t('reports.clearSent')}
        </button>
      </div>
      {message && <p className="small muted" role={message.error ? 'alert' : 'status'}>{t(message.key)}</p>}
      {manualCopy && (
        <textarea readOnly dir="ltr" rows={5} value={manualCopy} aria-label={t('reports.copy')}
          onFocus={(event) => event.currentTarget.select()} />
      )}
    </section>
  );
}
