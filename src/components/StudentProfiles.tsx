import { useEffect, useRef, useState, type FormEvent } from 'react';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import {
  CURRENT_PROFILE_ID, MAX_PROFILE_NAME, ProfileError, createProfile, getProfiles, renameProfile, switchProfile,
} from '../lib/studentProfiles';

type Editor = { mode: 'create' | 'rename'; draft: string };
type Feedback = 'duplicate' | 'invalid' | 'storage' | 'switchError' | 'renamed';

export default function StudentProfiles({ busy, runExclusive }: {
  busy: boolean;
  runExclusive: (action: () => Promise<void>) => Promise<void>;
}) {
  const { lang, t } = useI18n();
  const [profiles, setProfiles] = useState(getProfiles);
  const [editor, setEditor] = useState<Editor>();
  const [feedback, setFeedback] = useState<Feedback>();
  const summary = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const current = profiles.find(({ id }) => id === CURRENT_PROFILE_ID);
  const others = profiles.filter(({ id }) => id !== CURRENT_PROFILE_ID);
  const mode = editor?.mode;
  const nameError = feedback === 'duplicate' || feedback === 'invalid';

  useEffect(() => {
    if (!mode) return;
    field.current?.focus();
    if (mode === 'rename') field.current?.select();
  }, [mode]);

  function closeEditor() {
    setEditor(undefined);
    setFeedback(undefined);
  }

  function openEditor(nextMode: Editor['mode']) {
    setFeedback(undefined);
    setEditor({ mode: nextMode, draft: nextMode === 'rename' ? current?.name ?? '' : '' });
  }

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    void runExclusive(async () => {
      setFeedback(undefined);
      try {
        if (editor.mode === 'create') {
          const created = await createProfile(editor.draft);
          setProfiles(getProfiles());
          closeEditor();
          summary.current?.focus();
          activateProfile(created.id);
        } else {
          await renameProfile(CURRENT_PROFILE_ID, editor.draft);
          setProfiles(getProfiles());
          setEditor(undefined);
          setFeedback('renamed');
          summary.current?.focus();
        }
      } catch (error) {
        setFeedback(error instanceof ProfileError ? error.code : 'storage');
        field.current?.focus();
      }
    });
  }

  function activateProfile(id: string) {
    try {
      switchProfile(id);
    } catch {
      setFeedback('switchError');
    }
  }

  return (
    <details id="student-profiles" className="inset-group settings-section student-profiles"
      onToggle={(event) => { if (!event.currentTarget.open) closeEditor(); }}>
      <summary ref={summary}>
        <span className="student-profile-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <circle cx="12" cy="8" r="3" />
            <path d="M5.5 19v-1a4 4 0 0 1 4-4h5a4 4 0 0 1 4 4v1" />
          </svg>
        </span>
        <span className="student-profile-title">
          <strong>{t('profiles.manage')}</strong>
          <span className="student-profile-current">
            {t('profiles.current')} · <bdi>{current?.name || t('profiles.first')}</bdi>
          </span>
        </span>
        <span className="row-chevron" aria-hidden="true" />
      </summary>
      <div className="student-profile-body">
        <p className="small muted">{t('profiles.notice')}</p>
        {others.length > 0 && (
          <ul className="student-profile-list">
            {others.map(({ id, name }) => (
              <li key={id}>
                <button type="button" className="quiet-link" data-profile-action="switch" data-profile-id={id}
                  disabled={busy} onClick={() => void runExclusive(async () => activateProfile(id))}>
                  <span>{t('profiles.switchTo', { name: `\u2068${name || t('profiles.first')}\u2069` })}</span>
                  <span className="row-chevron" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {editor ? (
          <form className="student-profile-form" onSubmit={saveName}>
            <label htmlFor="student-profile-name">{t('profiles.name')}</label>
            <input id="student-profile-name" ref={field} value={editor.draft} dir="auto" autoComplete="off"
              readOnly={busy} aria-invalid={nameError || undefined}
              aria-describedby={nameError ? 'student-profile-feedback' : undefined}
              onChange={(event) => {
                setEditor({ ...editor, draft: event.target.value });
                setFeedback(undefined);
              }} />
            <div className="settings-button-grid">
              <button type="submit" className="btn btn-primary" data-profile-action="submit" disabled={busy}>
                {t(editor.mode === 'create' ? 'profiles.createAndSwitch' : 'profiles.save')}
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => {
                closeEditor();
                summary.current?.focus();
              }}>{t('common.cancel')}</button>
            </div>
          </form>
        ) : (
          <div className="settings-button-grid">
            <button type="button" className="btn" data-profile-action="create" disabled={busy} onClick={() => openEditor('create')}>
              {t('profiles.create')}
            </button>
            <button type="button" className="btn" data-profile-action="rename" disabled={busy} onClick={() => openEditor('rename')}>
              {t('profiles.rename')}
            </button>
          </div>
        )}
        {feedback && (
          <p id="student-profile-feedback" className="small student-profile-feedback" role={feedback === 'renamed' ? 'status' : 'alert'}>
            {t(`profiles.${feedback}`, { max: faNum(MAX_PROFILE_NAME, lang) })}
          </p>
        )}
      </div>
    </details>
  );
}
