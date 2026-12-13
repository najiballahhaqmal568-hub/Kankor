import { Link } from 'react-router-dom';
import { useI18n, t as translate, type AppLang, type TranslationKey } from '../lib/i18n';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import DailyGoalChoices from '../components/DailyGoalChoices';
import {
  completeOnboarding, saveDailyTarget, saveHapticsEnabled, saveSoundEnabled, saveSwipeNavigation,
  useFontSize, useDailyTarget, useHapticsEnabled, useSoundEnabled, useSwipeNavigation,
} from '../lib/settings';
import { playMicroAudio } from '../lib/microAudio';
import InstallShare from '../components/InstallShare';
import MathText from '../components/MathText';
import SettingsDisclosure, { SettingsIcon } from '../components/SettingsDisclosure';
import ReadingSize, { readingSizeLabels } from '../components/ReadingSize';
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
  const fontSize = useFontSize();
  const theme = useTheme();

  const [feedback, setFeedback] = useState<{ group: 'backup' | 'reset'; ok: boolean; message: TranslationKey | BackupValidationError } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const backupInput = useRef<HTMLInputElement>(null);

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
    group: 'backup' | 'reset', action: () => Promise<void | false>, success: TranslationKey, failure: TranslationKey,
    authorize?: () => Promise<boolean>,
  ) => runExclusive(async () => {
    setFeedback(null);
    try {
      if (await action() === false) return;
      setFeedback({ group, ok: true, message: success });
    } catch (error) {
      setFeedback({ group, ok: false, message: error instanceof BackupValidationError ? error : failure });
    }
  }, authorize);

  const downloadBackup = () => runProgressAction('backup', async () => {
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
    void runProgressAction('backup', async () => {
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

  const clearProgress = () => runProgressAction('reset', async () => {
    await clearAllProgress();
    completeOnboarding();
    clearPlanDraft();
  }, 'settings.resetDone', 'settings.resetError', () => confirm({
    title: t('settings.resetTitle'), description: `${t('settings.resetConfirm')} ${t('voice.keepOnReset')}`,
    confirmLabel: t('settings.clearProgress'), variant: 'destructive',
  }));

  const notice = feedback && (
    <p className="settings-feedback" role={feedback.ok ? 'status' : 'alert'}>
      {feedback.message instanceof BackupValidationError ? feedback.message.localizedMessage(lang) : t(feedback.message)}
    </p>
  );

  return (
    <div className="reading-list settings-list stack">
      <h1 className="page-title">{t('common.settings')}</h1>
      <StudentProfiles busy={busy} runExclusive={runExclusive} />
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

      <h2 className="settings-heading">{t('settings.studyGroup')}</h2>
      <div className="inset-group settings-group">
        <SettingsDisclosure icon="reading" label={t('settings.appearance')}
          value={t(theme === 'blackout' ? 'settings.blackoutShort' : `settings.${theme}`) + ' · ' +
            t('settings.textSizeValue', { size: t(readingSizeLabels[fontSize]) })}>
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
        </SettingsDisclosure>
        <SettingsDisclosure icon="goal" anchor="daily-goal" label={t('dailyGoal.title')}
          value={t('dailyGoal.questionsPerDay', { count: faNum(target, lang) })}>
          <p className="small muted">{t('dailyGoal.settingsDescription')}</p>
          <DailyGoalChoices value={target} onChange={(choice) => {
            saveDailyTarget(choice);
            completeOnboarding();
          }} />
        </SettingsDisclosure>
        <SettingsDisclosure icon="sound" label={t('settings.interactions')} className="settings-controls">
          <InteractionSwitch label="settings.swipeNavigation" enabled={swipeEnabled} onChange={saveSwipeNavigation} />
          <InteractionSwitch label="settings.haptics" description="settings.hapticsDescription"
            enabled={hapticsEnabled} onChange={saveHapticsEnabled} />
          <InteractionSwitch label="settings.sound" description="settings.soundDescription"
            enabled={soundEnabled} onChange={(enabled) => {
              saveSoundEnabled(enabled);
              if (enabled) playMicroAudio('toggle');
            }} />
        </SettingsDisclosure>
      </div>

      <h2 className="settings-heading">{t('settings.storageGroup')}</h2>
      <div className="inset-group settings-group">
        <SettingsDisclosure icon="packs" anchor="packs" label={t('packs.title')}>
          <PackManager />
        </SettingsDisclosure>
        <SettingsDisclosure icon="backup" label={t('settings.backupRestore')}>
          <p className="small muted">{t('settings.backupContents')} {t('voice.localOnly')}</p>
          <div className="settings-button-grid">
            <button type="button" className="btn" onClick={downloadBackup} disabled={busy}>{t('settings.downloadBackup')}</button>
            <button type="button" className="btn" onClick={() => backupInput.current?.click()} disabled={busy}>
              {t('settings.restoreBackup')}
            </button>
          </div>
          <input ref={backupInput} type="file" accept=".json,application/json" onChange={restoreBackup} hidden />
          {feedback?.group === 'backup' && notice}
        </SettingsDisclosure>
      </div>

      <h2 className="settings-heading">{t('settings.progressGroup')}</h2>
      <div className="inset-group settings-group">
        <Link to="/stats" className="quiet-link">
          <SettingsIcon icon="stats" />{t('home.stats')}<span className="row-chevron" aria-hidden="true" />
        </Link>
        <Link to="/family-report" className="quiet-link">
          <SettingsIcon icon="family" />{t('family.title')}<span className="row-chevron" aria-hidden="true" />
        </Link>
        <Link to="/stars" className="quiet-link">
          <SettingsIcon icon="stars" />{t('stars.title')}<span className="row-chevron" aria-hidden="true" />
        </Link>
      </div>

      <h2 className="settings-heading">{t('settings.appGroup')}</h2>
      <div className="inset-group settings-group">
        <VoiceNotesSettings />
        <QuestionReportsSettings />
        <InstallShare />
      </div>
      <p className="small muted settings-version">
        {t('settings.description')} · {t('settings.bankVersion', { version: faNum(BANK_VERSION, lang) })}
      </p>
      <div className="inset-group settings-group settings-reset">
        <SettingsDisclosure icon="reset" label={t('settings.clearProgress')}>
          <p className="small muted">{t('settings.resetConfirm')} {t('voice.keepOnReset')}</p>
          <button type="button" className="btn btn-destructive" onClick={clearProgress} disabled={busy}>
            {t('settings.clearProgress')}
          </button>
          {feedback?.group === 'reset' && notice}
        </SettingsDisclosure>
      </div>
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
