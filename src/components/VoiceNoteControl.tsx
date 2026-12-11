import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { deleteVoiceNote, getVoiceNote, saveVoiceNote } from '../db/voiceNotes';
import { beginAudioCapture } from '../lib/audioRecorder';
import { faDuration, faNum } from '../lib/format';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { isSameVoiceNote, pauseVoicePlayback, playVoiceNote, stopVoicePlayback, type VoicePlaybackState } from '../lib/voicePlayback';
import { MAX_VOICE_NOTE_MS, type VoiceNoteRecord } from '../logic/voiceNotes';

export default function VoiceNoteControl({ questionId }: { questionId: string }) {
  const { t, lang } = useI18n();
  const result = useLiveQuery(async () => {
    try { return { note: await getVoiceNote(questionId) }; }
    catch { return null; }
  }, [questionId]);
  const note = result?.note;
  const owner = useRef(Symbol('voice-note')).current;
  const played = useRef<VoiceNoteRecord>();
  const capture = useRef<ReturnType<typeof beginAudioCapture>>();
  const mounted = useRef(false);
  const deleting = useRef(false);
  const [phase, setPhase] = useState<'idle' | 'requesting' | 'recording' | 'saving' | 'deleting'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [playback, setPlayback] = useState<VoicePlaybackState>('idle');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [message, setMessage] = useState<{ key: TranslationKey; error: boolean }>();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      capture.current?.cancel();
      capture.current = undefined;
      stopVoicePlayback(owner, true);
    };
  }, [owner]);

  useEffect(() => {
    if (played.current && !isSameVoiceNote(played.current, note)) {
      stopVoicePlayback(owner);
      played.current = undefined;
    }
  }, [note, owner]);

  function record() {
    if (capture.current || phase !== 'idle' || deleting.current) return;
    stopVoicePlayback();
    setPlayback('idle');
    setConfirmDelete(false);
    setMessage(undefined);
    setElapsed(0);
    setPhase('requesting');
    capture.current = beginAudioCapture({
      onProgress(ms) { setElapsed(ms); setPhase('recording'); },
      onFinishing() { setPhase('saving'); },
      onDraft(audioBlob, durationMs) { void persist(audioBlob, durationMs); },
      onError(error) {
        capture.current = undefined;
        setMessage({ key: `voice.${error}`, error: true });
        setPhase('idle');
      },
    });
  }

  async function persist(audioBlob: Blob, durationMs: number) {
    try {
      const result = await saveVoiceNote({ questionId, audioBlob, durationMs, mimeType: audioBlob.type,
        sizeBytes: audioBlob.size, updatedAt: Date.now() });
      if (mounted.current) setMessage(result === 'ok'
        ? { key: 'voice.saved', error: false } : { key: `voice.${result}`, error: true });
    } catch {
      if (mounted.current) setMessage({ key: 'voice.saveError', error: true });
    } finally {
      capture.current = undefined;
      if (mounted.current) setPhase('idle');
    }
  }

  function cancel() {
    capture.current?.cancel();
    capture.current = undefined;
    setPhase('idle');
  }

  async function remove() {
    if (deleting.current || phase !== 'idle') return;
    deleting.current = true;
    stopVoicePlayback(owner);
    setPlayback('idle');
    setMessage(undefined);
    setPhase('deleting');
    try {
      await deleteVoiceNote(questionId);
      if (mounted.current) setMessage({ key: 'voice.deleted', error: false });
    } catch {
      if (mounted.current) setMessage({ key: 'voice.deleteError', error: true });
    } finally {
      deleting.current = false;
      if (mounted.current) {
        setConfirmDelete(false);
        setPhase('idle');
      }
    }
  }

  if (result === null) return <p className="voice-controls small muted" role="alert">{t('voice.loadError')}</p>;
  if (result === undefined) return null;
  const recording = phase === 'recording';
  const starting = phase === 'requesting';

  return (
    <div className="voice-controls stack">
      {starting || recording ? <>
        <p role="status">{t(recording ? 'voice.recording' : 'voice.requesting')}</p>
        <div className="row">
          {recording && <>
            <bdi className="voice-elapsed">{faDuration(elapsed / 1000, lang, 'clock')}</bdi>
            <button type="button" className="btn small" onClick={() => capture.current?.save()}>{t('voice.save')}</button>
          </>}
          <button type="button" className="btn small" onClick={cancel}>{t('common.cancel')}</button>
        </div>
      </> : phase === 'saving' || phase === 'deleting' ? <p role="status">{t('common.loading')}</p> : confirmDelete ? <>
        <p>{t('voice.deleteConfirm')}</p>
        <div className="row">
          <button type="button" className="btn small" onClick={() => setConfirmDelete(false)}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-destructive small" onClick={() => void remove()}>{t('voice.delete')}</button>
        </div>
      </> : note ? <>
        <div className="row">
          <button type="button" className="btn small" onClick={() => {
            if (playback === 'playing') pauseVoicePlayback(owner);
            else {
              played.current = note;
              playVoiceNote(owner, note, setPlayback);
            }
          }}>{t(playback === 'playing' ? 'voice.pause' : 'voice.play')}</button>
          <bdi className="voice-elapsed">{faDuration(Math.max(1, Math.round(note.durationMs / 1000)), lang, 'words')}</bdi>
          <button type="button" className="btn small" onClick={record}>{t('voice.rerecord')}</button>
          <button type="button" className="btn small" onClick={() => {
            setMessage(undefined);
            setConfirmDelete(true);
          }}>{t('voice.delete')}</button>
        </div>
      </> : (
        <button type="button" className="btn small voice-start" onClick={record}>
          {t('voice.start', { seconds: faNum(MAX_VOICE_NOTE_MS / 1000, lang) })}
        </button>
      )}
      {playback === 'error' && <p role="alert">{t('voice.playError')}</p>}
      {message && <p role={message.error ? 'alert' : 'status'}>{t(message.key)}</p>}
    </div>
  );
}
