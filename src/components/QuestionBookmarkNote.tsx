import { useId, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { MAX_QUESTION_NOTE, saveQuestionNote, toggleBookmark, type QuestionBookmark } from '../db/bookmarks';
import { db } from '../db/db';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import ModalSheet from './ModalSheet';

export default function LiveQuestionBookmarkNote({ questionId }: { questionId: string }) {
  const entry = useLiveQuery(async () => ({
    questionId, record: await db.questionBookmarks.get(questionId).then((value) => value ?? null).catch(() => undefined),
  }), [questionId]);
  return <QuestionBookmarkNote key={questionId} questionId={questionId}
    record={entry?.questionId === questionId ? entry.record : undefined} />;
}

export function QuestionBookmarkNote({ questionId, record }: {
  questionId: string;
  /** undefined is loading, null is a known empty record. */
  record: QuestionBookmark | null | undefined;
}) {
  const { t } = useI18n();
  const id = useId();
  const noteTrigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState<string>();
  const note = record?.note ?? '';

  async function save(action: () => Promise<void>, complete?: () => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(false);
    try {
      await action();
      complete?.();
    } catch {
      setError(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="question-bookmark-note">
      <div className="row bookmark-actions">
        <button type="button" className="btn bookmark-toggle" aria-pressed={record?.bookmarked === 1}
          aria-label={t('bookmarks.toggle')} title={t('bookmarks.toggle')} disabled={busy || record === undefined}
          onClick={() => { void save(() => toggleBookmark(questionId)); }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill={record?.bookmarked === 1 ? 'currentColor' : 'none'}
            stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
            <path d="M6 4h12v16l-6-4-6 4z" strokeLinejoin="round" />
          </svg>
        </button>
        <button type="button" className="btn" ref={noteTrigger} aria-haspopup="dialog"
          disabled={busy || record === undefined} onClick={() => { setError(false); setDraft(note); }}>
          {t('bookmarks.note')}{note && <span className="bookmark-note-dot" aria-hidden="true" />}
        </button>
      </div>
      {note && <p className="bookmark-note-summary small muted" dir="auto">{note}</p>}
      {draft === undefined && error && <p className="small" role="alert">{t('bookmarks.saveError')}</p>}
      {draft !== undefined && (
        <ModalSheet className="question-note-sheet" role="dialog" titleId={id}
          initialFocus={cancel} returnFocus={noteTrigger.current} onDismiss={() => setDraft(undefined)}>
          {(close) => (
            <form className="report-sheet-content stack" onSubmit={(event) => {
              event.preventDefault();
              void save(() => saveQuestionNote(questionId, draft), () => close());
            }}>
              <h2 id={id}>{t('bookmarks.note')}</h2>
              <label className="report-field" htmlFor={`${id}-note`}>
                {t('bookmarks.noteLimit', { count: faNum(MAX_QUESTION_NOTE) })}
                <textarea id={`${id}-note`} rows={3} dir="auto" maxLength={MAX_QUESTION_NOTE} value={draft}
                  onChange={(event) => setDraft(event.currentTarget.value)} />
              </label>
              {error && <p className="small" role="alert">{t('bookmarks.saveError')}</p>}
              <div className="confirm-sheet-actions">
                <button type="button" className="btn" ref={cancel} onClick={() => close()}>{t('common.cancel')}</button>
                <button type="submit" className="btn btn-primary" disabled={busy}>{t('bookmarks.save')}</button>
              </div>
            </form>
          )}
        </ModalSheet>
      )}
    </div>
  );
}
