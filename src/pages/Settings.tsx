import { Link, useLocation } from 'react-router-dom';
import { useI18n, t as translate, type AppLang, type TranslationKey } from '../lib/i18n';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import DailyGoalChoices from '../components/DailyGoalChoices';
import {
  completeOnboarding, saveDailyTarget, saveHapticsEnabled, saveSoundEnabled, saveSwipeNavigation,
  useDailyTarget, useHapticsEnabled, useSoundEnabled, useSwipeNavigation,
} from '../lib/settings';
import { playMicroAudio } from '../lib/microAudio';
import InstallShare from '../components/InstallShare';
import MathText from '../components/MathText';
import SettingsDisclosure from '../components/SettingsDisclosure';
import ReadingSize from '../components/ReadingSize';
import StudentProfiles from '../components/StudentProfiles';
import { applyReadingPreferences, useReadingPreferences } from '../lib/readingPreferences';
import { applyTheme, useTheme, type Theme } from '../lib/theme';
import { CURRENT_PROFILE_ID, findBackupOwner, getProfiles } from '../lib/studentProfiles';
import { BackupValidationError, clearAllProgress, exportProgressBackup, importProgressBackup } from '../db/backup';
import { clearPlanDraft } from '../lib/planDraft';
import { useConfirmSheet } from '../components/ConfirmSheet';
import PackManager from '../components/PackManager';
import QuestionReportsSettings from '../components/QuestionReportsSettings';
import VoiceNotesSettings from '../components/VoiceNotesSettings';
import { BANK_VERSION } from '../data/bank';
import { faNum } from '../lib/format';

const THEME_PREVIEWS = ['light', 'dark', 'sepia', 'blackout'] as const satisfies readonly Theme[];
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

  const runExclusive = async (action: () => Promise<void>, authorize?: () => Promise<boolean>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      if (authorize && !await authorize()) return;
      setBusy(true);
      await action();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const runProgressAction = (
    action: () => Promise<void | false>, success: TranslationKey, failure: TranslationKey,
    authorize?: () => Promise<boolean>,
  ) => runExclusive(async () => {
    setFeedback(null);
    try {
      if (await action() === false) return;
      setFeedback({ ok: true, message: success });
    } catch (error) {
      setFeedback({ ok: false, message: error instanceof BackupValidationError ? error : failure });
    }
  }, authorize);

  const downloadBackup = () => runProgressAction(async () => {
    const backup = await exportProgressBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = `kankor-backup-${new Date(backup.exportedAt).toISOString().slice(0, 10)}-${backup.ownerCode}.json`;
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
    if (!file) return;
    void runProgressAction(async () => {
      const result = await importProgressBackup(await file.text(), ownerCode => {
        const source = findBackupOwner(ownerCode);
        const destination = getProfiles().find(profile => profile.id === CURRENT_PROFILE_ID);
        return confirm({
          title: t('settings.restoreBackup'),
          description: <>
            {t('settings.backupSource')} <bdi>{source ? source.name || t('profiles.first') : t('settings.unknownOwner')}</bdi>
            {ownerCode && <> · <bdi dir="ltr">{ownerCode}</bdi></>}<br />
            {t('settings.backupDestination')} <bdi>{destination?.name || t('profiles.first')}</bdi><br />
            {source && source.id !== CURRENT_PROFILE_ID && <><strong>{t('settings.differentOwner')}</strong><br /></>}
            {t('settings.restoreConfirm')}
          </>,
          confirmLabel: t('settings.restoreBackup'), variant: 'destructive',
        });
      });
      if (result === false) return false;
      clearPlanDraft();
    }, 'settings.restoreDone', 'settings.restoreError');
  };

  const clearProgress = () => runProgressAction(async () => {
    await clearAllProgress();
    completeOnboarding();
    clearPlanDraft();
  }, 'settings.resetDone', 'settings.resetError', () => confirm({
    title: t('settings.resetTitle'), description: `${t('settings.resetConfirm')} ${t('voice.keepOnReset')}`,
    confirmLabel: t('settings.clearProgress'), variant: 'destructive',
  }));

  return (
    <div className="reading-list settings-list stack">
      <h1 className="page-title">{t('common.settings')}</h1>
      <section className="inset-group settings-section settings-language row spread" aria-labelledby="app-language">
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

      <StudentProfiles busy={busy} runExclusive={runExclusive} />

      <div className="inset-group settings-section">
        <h3>{t('settings.appearance')}</h3>
        <div className="settings-theme">
          <span id="settings-theme-label">{t('settings.theme')}</span>
          <div className="theme-options" role="group" aria-labelledby="settings-theme-label">
            {THEME_PREVIEWS.map((choice) => (
              <button type="button" className="theme-choice" key={choice} aria-pressed={theme === choice}
                aria-label={t(`settings.${choice}`)} onClick={() => applyTheme(choice)}>
                <span className="theme-miniature" data-theme-preview={choice} aria-hidden="true">
                  <i className="theme-miniature-header" /><i className="theme-miniature-paper" /><i className="theme-miniature-action" />
                </span>
                <span className="theme-choice-caption">
                  <strong>{t(choice === 'blackout' ? 'settings.blackoutShort' : `settings.${choice}`)}</strong>
                  {choice === 'blackout' && <small>{t('settings.batterySaver')}</small>}
                </span>
                <span className="theme-check" aria-hidden="true">
                  <svg viewBox="0 0 16 16" focusable="false"><path d="m4 8 2.5 2.5L12 5" /></svg>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row reading-spacing">
          <span>{t('settings.fontSize')}</span>
          <ReadingSize />
        </div>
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
        <div className="reading-specimen">
          <span className="quiet-meta">{t('settings.readingSpecimen')}</span>
          <p className="reading-specimen-text"><MathText text={t('settings.readingSample')} /></p>
        </div>
        <InteractionSwitch label="settings.highContrast" description="settings.highContrastDescription"
          enabled={reading.highContrast} onChange={(highContrast) => applyReadingPreferences({ ...reading, highContrast })} />
      </div>

      <section className="inset-group settings-section settings-controls stack" aria-labelledby="interaction-preferences">
        <h3 id="interaction-preferences">{t('settings.interactions')}</h3>
        <InteractionSwitch label="settings.swipeNavigation" enabled={swipeEnabled} onChange={saveSwipeNavigation} />
        <InteractionSwitch label="settings.haptics" description="settings.hapticsDescription"
          enabled={hapticsEnabled} onChange={saveHapticsEnabled} />
        <InteractionSwitch label="settings.sound" description="settings.soundDescription"
          enabled={soundEnabled} onChange={(enabled) => {
            saveSoundEnabled(enabled);
            if (enabled) playMicroAudio('toggle');
          }} />
        <div className="settings-daily-goal stack">
          <h3 id="daily-goal" ref={dailyGoalHeading} tabIndex={-1}>{t('dailyGoal.title')}</h3>
          <p className="small muted">{t('dailyGoal.settingsDescription')}</p>
          <DailyGoalChoices value={target} onChange={(choice) => {
            saveDailyTarget(choice);
            completeOnboarding();
          }} />
        </div>
      </section>

      <PackManager />

      <section className="inset-group settings-section settings-about stack" aria-labelledby="settings-about">
        <h3 id="settings-about">{t('settings.about')}</h3>
        <Link to="/family-report" className="quiet-link inset-row">
          {t('family.title')}<span className="row-chevron" aria-hidden="true" />
        </Link>
        <div className="settings-about-links">
          <Link to="/stats" className="quiet-link inset-row">
            {t('home.stats')}<span className="row-chevron" aria-hidden="true" />
          </Link>
          <Link to="/stars" className="quiet-link inset-row">
            {t('stars.title')}<span className="row-chevron" aria-hidden="true" />
          </Link>
        </div>
        <p className="small muted">
          {t('settings.description')} · {t('settings.bankVersion', { version: faNum(BANK_VERSION, lang) })}
        </p>
        <InstallShare />
      </section>

      <details className="inset-group settings-section settings-advanced">
        <summary>{t('settings.advanced')}<span className="row-chevron" aria-hidden="true" /></summary>
        <SettingsDisclosure label={t('settings.backupRestore')}>
          <p className="small muted">{t('settings.backupContents')} {t('voice.localOnly')}</p>
          <div className="settings-button-grid">
            <button type="button" className="btn" onClick={downloadBackup} disabled={busy}>{t('settings.downloadBackup')}</button>
            <button type="button" className="btn" onClick={() => backupInput.current?.click()} disabled={busy}>
              {t('settings.restoreBackup')}
            </button>
          </div>
          <input ref={backupInput} type="file" accept=".json,application/json" onChange={restoreBackup} hidden />
        </SettingsDisclosure>
        <VoiceNotesSettings />
        <QuestionReportsSettings />
        <SettingsDisclosure label={t('settings.clearProgress')}>
          <p className="small muted">{t('settings.localData')}</p>
          <button type="button" className="btn btn-destructive" onClick={clearProgress} disabled={busy}>
            {t('settings.clearProgress')}
          </button>
        </SettingsDisclosure>
        {feedback && (
          <p className="settings-feedback" role={feedback.ok ? 'status' : 'alert'}>
            {feedback.message instanceof BackupValidationError ? feedback.message.localizedMessage(lang) : t(feedback.message)}
          </p>
        )}
      </details>
    </div>
  );
}

function InteractionSwitch({ label, description, enabled, onChange }: {
  label: TranslationKey; description?: TranslationKey; enabled: boolean; onChange: (enabled: boolean) => void;
}) {
  const { t } = useI18n();
  const descriptionId = useId();
  return <button type="button" className="interaction-control" role="switch" aria-checked={enabled}
    aria-label={t(label)} aria-describedby={description ? descriptionId : undefined} onClick={() => onChange(!enabled)}>
    <span className="interaction-copy">
      <strong>{t(label)}</strong>
      {description && <small id={descriptionId} className="muted">{t(description)}</small>}
    </span>
    <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
  </button>;
}
