import { Link } from 'react-router-dom';
import { useI18n, t as translate, type AppLang, type TranslationKey } from '../lib/i18n';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import ReadingSize from '../components/ReadingSize';
import { applyTheme, getTheme, subscribeTheme, type Theme } from '../lib/theme';
import { BackupValidationError, clearAllProgress, exportProgressBackup, importProgressBackup } from '../db/backup';
import { clearPlanDraft } from '../lib/planDraft';
import { useConfirmSheet } from '../components/ConfirmSheet';
import PackManager from '../components/PackManager';
import { BANK_VERSION } from '../data/bank';
import { faNum } from '../lib/format';

const LANGUAGES = ['fa-AF', 'ps-AF'] as const satisfies readonly AppLang[];

export default function Settings() {
  const { lang, setLang, t } = useI18n();
  const confirm = useConfirmSheet();
  const [theme, setTheme] = useState<Theme>(getTheme);

  const [feedback, setFeedback] = useState<{ ok: boolean; message: TranslationKey | BackupValidationError } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const backupInput = useRef<HTMLInputElement>(null);

  useEffect(() => subscribeTheme(setTheme), []);

  const runProgressAction = async (
    action: () => Promise<void>,
    success: TranslationKey,
    failure: TranslationKey,
  ) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      setFeedback({ ok: true, message: success });
    } catch (error) {
      setFeedback({ ok: false, message: error instanceof BackupValidationError ? error : failure });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const downloadBackup = () => runProgressAction(async () => {
    const backup = await exportProgressBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = `kankor-backup-${new Date(backup.exportedAt).toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }, 'settings.backupReady', 'settings.backupError');

  const restoreBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || busyRef.current) return;
    if (!await confirm({
      title: t('settings.restoreBackup'), description: t('settings.restoreConfirm'),
      confirmLabel: t('settings.restoreBackup'), variant: 'destructive',
    })) return;
    void runProgressAction(async () => {
      await importProgressBackup(await file.text());
      clearPlanDraft();
    }, 'settings.restoreDone', 'settings.restoreError');
  };

  const clearProgress = async () => {
    if (busyRef.current || !await confirm({
      title: t('settings.resetTitle'), description: t('settings.resetConfirm'),
      confirmLabel: t('settings.clearProgress'), variant: 'destructive',
    })) return;
    void runProgressAction(async () => {
      await clearAllProgress();
      clearPlanDraft();
    }, 'settings.resetDone', 'settings.resetError');
  };

  return (
    <div className="reading-list settings-list stack">
      <h1 className="page-title">{t('common.settings')}</h1>

      <section className="inset-group settings-section row spread" aria-labelledby="app-language">
        <h3 id="app-language">{t('settings.appLanguage')}</h3>
        <div className="segmented-control language-options" role="group" aria-labelledby="app-language">
          {LANGUAGES.map((option) => (
            <button
              key={option}
              type="button"
              lang={option}
              aria-pressed={option === lang}
              onClick={() => setLang(option)}
            >
              {translate(option === 'fa-AF' ? 'app.dari' : 'app.pashto', undefined, option)}
            </button>
          ))}
        </div>
      </section>

      <div className="inset-group settings-section">
        <h3>{t('settings.appearance')}</h3>
        <div className="row spread">
          <span>{t('settings.theme')}</span>
          <div className="segmented-control">
            <button
              aria-pressed={theme === 'dark'}
              onClick={() => applyTheme('dark')}
            >
              {t('settings.dark')}
            </button>
            <button
              aria-pressed={theme === 'light'}
              onClick={() => applyTheme('light')}
            >
              {t('settings.light')}
            </button>
          </div>
        </div>
        <div className="row spread settings-row">
          <span>{t('settings.fontSize')}</span>
          <ReadingSize />
        </div>
      </div>

      <PackManager />

      <div className="inset-group settings-section stack">
        <h3>{t('settings.backupRestore')}</h3>
        <p className="small muted">{t('settings.backupContents')}</p>
        <button className="btn" onClick={downloadBackup} disabled={busy}>
          {t('settings.downloadBackup')}
        </button>
        <button className="btn" onClick={() => backupInput.current?.click()} disabled={busy}>
          {t('settings.restoreBackup')}
        </button>
        <input ref={backupInput} type="file" accept=".json,application/json" onChange={restoreBackup} hidden />
      </div>

      <div className="inset-group settings-section">
        <h3>{t('settings.data')}</h3>
        <p className="small muted">
          {t('settings.localData')}
        </p>
        <button className="btn btn-destructive" onClick={clearProgress} disabled={busy}>
          {t('settings.clearProgress')}
        </button>
      </div>

      {feedback && (
        <p className="inset-group settings-section" role={feedback.ok ? 'status' : 'alert'}>
          {feedback.message instanceof BackupValidationError ? feedback.message.localizedMessage(lang) : t(feedback.message)}
        </p>
      )}

      <div className="inset-group settings-section">
        <h3>{t('settings.about')}</h3>
        <p className="small muted">
          {t('settings.description')}
          <br />
          {t('settings.bankVersion', { version: faNum(BANK_VERSION) })}
        </p>
        <Link to="/stars" className="quiet-link">{t('stars.title')}<span className="row-chevron" aria-hidden="true" /></Link>
      </div>
    </div>
  );
}
