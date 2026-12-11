import { Link, useLocation } from 'react-router-dom';
import { useI18n, t as translate, type AppLang, type TranslationKey } from '../lib/i18n';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import DailyGoalChoices from '../components/DailyGoalChoices';
import {
  completeOnboarding, saveDailyTarget, saveHapticsEnabled, saveSoundEnabled, saveSwipeNavigation,
  useDailyTarget, useHapticsEnabled, useSoundEnabled, useSwipeNavigation,
} from '../lib/settings';
import { playMicroAudio } from '../lib/microAudio';
import InstallShare from '../components/InstallShare';
import ReadingSize from '../components/ReadingSize';
import { applyReadingPreferences, useReadingPreferences } from '../lib/readingPreferences';
import { applyTheme, THEMES, useTheme } from '../lib/theme';
import { BackupValidationError, clearAllProgress, exportProgressBackup, importProgressBackup } from '../db/backup';
import { clearPlanDraft } from '../lib/planDraft';
import { useConfirmSheet } from '../components/ConfirmSheet';
import PackManager from '../components/PackManager';
import QuestionReportsSettings from '../components/QuestionReportsSettings';
import VoiceNotesSettings from '../components/VoiceNotesSettings';
import { BANK_VERSION } from '../data/bank';
import { faNum } from '../lib/format';

const LANGUAGES = ['fa-AF', 'ps-AF'] as const satisfies readonly AppLang[];

export default function Settings() {
  const { lang, setLang, t } = useI18n();
  const confirm = useConfirmSheet();
  const target = useDailyTarget();
  const swipeEnabled = useSwipeNavigation();
  const hapticsEnabled = useHapticsEnabled();
  const soundEnabled = useSoundEnabled();
  const reading = useReadingPreferences();
  const { hash } = useLocation();
  const dailyGoalHeading = useRef<HTMLHeadingElement>(null);
  const theme = useTheme();

  const [feedback, setFeedback] = useState<{ ok: boolean; message: TranslationKey | BackupValidationError } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const backupInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (hash === '#daily-goal') dailyGoalHeading.current?.focus();
  }, [hash]);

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
      title: t('settings.resetTitle'), description: `${t('settings.resetConfirm')} ${t('voice.keepOnReset')}`,
      confirmLabel: t('settings.clearProgress'), variant: 'destructive',
    })) return;
    void runProgressAction(async () => {
      await clearAllProgress();
      completeOnboarding();
      clearPlanDraft();
    }, 'settings.resetDone', 'settings.resetError');
  };

  return (
    <div className="reading-list settings-list stack">
      <h1 className="page-title">{t('common.settings')}</h1>
      <Link to="/family-report" className="inset-group quiet-link inset-row">
        {t('family.title')}<span className="row-chevron" aria-hidden="true" />
      </Link>

      <Link to="/stats" className="inset-group quiet-link inset-row">
        {t('home.stats')}<span className="row-chevron" aria-hidden="true" />
      </Link>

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
        <div className="settings-theme">
          <span id="settings-theme-label">{t('settings.theme')}</span>
          <div className="segmented-control theme-options" role="group" aria-labelledby="settings-theme-label">
            {THEMES.map((choice) => (
              <button type="button" key={choice} aria-pressed={theme === choice} onClick={() => applyTheme(choice)}>
                {t(`settings.${choice}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="row spread settings-row">
          <span>{t('settings.fontSize')}</span>
          <ReadingSize />
        </div>
        <InteractionSwitch label="settings.highContrast" description="settings.highContrastDescription"
          enabled={reading.highContrast} onChange={(highContrast) => applyReadingPreferences({ ...reading, highContrast })} />
        <div className="settings-row reading-spacing">
          <span id="reading-spacing-label">{t('settings.lineSpacing')}</span>
          <div className="segmented-control" role="group" aria-labelledby="reading-spacing-label">
            {(['normal', 'relaxed'] as const).map((lineSpacing) => (
              <button type="button" key={lineSpacing} aria-pressed={reading.lineSpacing === lineSpacing}
                onClick={() => applyReadingPreferences({ ...reading, lineSpacing })}>
                {t(`settings.spacing.${lineSpacing}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="inset-group settings-section stack" aria-labelledby="interaction-preferences">
        <h3 id="interaction-preferences">{t('settings.interactions')}</h3>
        <InteractionSwitch label="settings.swipeNavigation" enabled={swipeEnabled} onChange={saveSwipeNavigation} />
        <InteractionSwitch label="settings.haptics" description="settings.hapticsDescription"
          enabled={hapticsEnabled} onChange={saveHapticsEnabled} />
        <InteractionSwitch label="settings.sound" description="settings.soundDescription"
          enabled={soundEnabled} onChange={(enabled) => {
            saveSoundEnabled(enabled);
            if (enabled) playMicroAudio('toggle');
          }} />
      </section>

      <section className="inset-group settings-section stack" aria-labelledby="daily-goal">
        <h3 id="daily-goal" ref={dailyGoalHeading} tabIndex={-1}>{t('dailyGoal.title')}</h3>
        <p className="small muted">{t('dailyGoal.settingsDescription')}</p>
        <DailyGoalChoices value={target} onChange={(choice) => {
          saveDailyTarget(choice);
          completeOnboarding();
        }} />
      </section>

      <InstallShare />
      <PackManager />
      <QuestionReportsSettings />
      <VoiceNotesSettings />

      <div className="inset-group settings-section stack">
        <h3>{t('settings.backupRestore')}</h3>
        <p className="small muted">{t('settings.backupContents')}</p>
        <p className="small muted">{t('voice.localOnly')}</p>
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

function InteractionSwitch({ label, description, enabled, onChange }: {
  label: TranslationKey; description?: TranslationKey; enabled: boolean; onChange: (enabled: boolean) => void;
}) {
  const { t } = useI18n();
  return <div className="interaction-control">
    <button type="button" className="btn swipe-preference" role="switch" aria-checked={enabled}
      aria-label={t(label)} aria-describedby={description} onClick={() => onChange(!enabled)}>
      <span>{t(label)}</span>
      <strong aria-hidden="true">{t(enabled ? 'settings.swipeOn' : 'settings.swipeOff')}</strong>
    </button>
    {description && <p className="small muted" id={description}>{t(description)}</p>}
  </div>;
}
