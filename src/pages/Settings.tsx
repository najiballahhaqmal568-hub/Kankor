import { Link } from 'react-router-dom';
import { useI18n, t as translate, type AppLang, type TranslationKey } from '../lib/i18n';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { applyFontSize, getFontSize, type FontSize } from '../lib/settings';
import { applyTheme, getTheme, subscribeTheme, type Theme } from '../lib/theme';
import { BackupValidationError, clearAllProgress, exportProgressBackup, importProgressBackup } from '../db/backup';
import { clearPlanDraft } from '../lib/planDraft';
import PackManager from '../components/PackManager';
import { BANK_VERSION } from '../data/bank';
import { faNum } from '../lib/format';

const LANGUAGES = ['fa-AF', 'ps-AF'] as const satisfies readonly AppLang[];

const FONT_OPTIONS: { value: FontSize; label: TranslationKey }[] = [
  { value: 'small', label: 'settings.small' },
  { value: 'normal', label: 'settings.normal' },
  { value: 'large', label: 'settings.large' },
];

export default function Settings() {
  const { lang, setLang, t } = useI18n();
  const [theme, setTheme] = useState<Theme>(getTheme);
  const [font, setFont] = useState<FontSize>(getFontSize);

  const [feedback, setFeedback] = useState<{ ok: boolean; message: TranslationKey | BackupValidationError } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const backupInput = useRef<HTMLInputElement>(null);

  useEffect(() => subscribeTheme(setTheme), []);

  const changeFont = (size: FontSize) => {
    applyFontSize(size);
    setFont(size);
  };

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

  const restoreBackup = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || busyRef.current) return;
    if (!confirm(t('settings.restoreConfirm'))) return;
    void runProgressAction(async () => {
      await importProgressBackup(await file.text());
      clearPlanDraft();
    }, 'settings.restoreDone', 'settings.restoreError');
  };

  const clearProgress = () => {
    if (busyRef.current || !confirm(t('settings.resetConfirm'))) return;
    void runProgressAction(async () => {
      await clearAllProgress();
      clearPlanDraft();
    }, 'settings.resetDone', 'settings.resetError');
  };

  return (
    <div className="reading-list settings-list stack">
      <h1 className="page-title">{t('common.settings')}</h1>

      <section className="settings-section row spread" aria-labelledby="app-language">
        <h3 id="app-language">{t('settings.appLanguage')}</h3>
        <div className="filter-group language-options" role="group" aria-labelledby="app-language">
          {LANGUAGES.map((option) => (
            <button
              key={option}
              type="button"
              lang={option}
              className={`chip chip-btn${option === lang ? ' active' : ''}`}
              aria-pressed={option === lang}
              onClick={() => setLang(option)}
            >
              {translate(option === 'fa-AF' ? 'app.dari' : 'app.pashto', undefined, option)}
            </button>
          ))}
        </div>
      </section>

      <div className="settings-section">
        <h3>{t('settings.appearance')}</h3>
        <div className="row spread">
          <span>{t('settings.theme')}</span>
          <div className="filter-group">
            <button
              className={`chip chip-btn ${theme === 'dark' ? 'active' : ''}`}
              aria-pressed={theme === 'dark'}
              onClick={() => applyTheme('dark')}
            >
              {t('settings.dark')}
            </button>
            <button
              className={`chip chip-btn ${theme === 'light' ? 'active' : ''}`}
              aria-pressed={theme === 'light'}
              onClick={() => applyTheme('light')}
            >
              {t('settings.light')}
            </button>
          </div>
        </div>
        <div className="row spread settings-row">
          <span>{t('settings.fontSize')}</span>
          <div className="filter-group">
            {FONT_OPTIONS.map((f) => (
              <button
                key={f.value}
                className={`chip chip-btn ${font === f.value ? 'active' : ''}`}
                aria-pressed={font === f.value}
                onClick={() => changeFont(f.value)}
              >
                {t(f.label)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <PackManager />

      <div className="settings-section stack">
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

      <div className="settings-section">
        <h3>{t('settings.data')}</h3>
        <p className="small muted">
          {t('settings.localData')}
        </p>
        <button className="btn" onClick={clearProgress} disabled={busy} style={{ borderColor: 'var(--wrong)' }}>
          {t('settings.clearProgress')}
        </button>
      </div>

      {feedback && (
        <p className="settings-section" role={feedback.ok ? 'status' : 'alert'}>
          {feedback.message instanceof BackupValidationError ? feedback.message.localizedMessage(lang) : t(feedback.message)}
        </p>
      )}

      <div className="settings-section">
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
