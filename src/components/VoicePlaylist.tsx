import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Question } from '../data/schema';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { isSameVoiceNote, pauseVoicePlayback, playVoiceNote, stopVoicePlayback, type VoicePlaybackState } from '../lib/voicePlayback';
import type { VoiceNoteRecord } from '../logic/voiceNotes';
import MathText from './MathText';

export interface VoicePlaylistItem {
  note: VoiceNoteRecord;
  question: Question;
}

export default function VoicePlaylist({ items }: { items: readonly VoicePlaylistItem[] }) {
  const { t, lang, subjectLabel } = useI18n();
  const owner = useRef(Symbol('voice-playlist')).current;
  const latest = useRef(items);
  const [track, setTrack] = useState<VoiceNoteRecord>();
  const [playback, setPlayback] = useState<VoicePlaybackState>('idle');
  const [finished, setFinished] = useState(false);
  const index = track ? items.findIndex(({ note }) => isSameVoiceNote(track, note)) : -1;
  const current = items[index];

  useLayoutEffect(() => { latest.current = items; }, [items]);
  useEffect(() => () => stopVoicePlayback(owner, true), [owner]);
  useEffect(() => {
    if (track && !current) {
      stopVoicePlayback(owner);
      setTrack(undefined);
    }
  }, [track, current, owner]);

  function play(item: VoicePlaylistItem) {
    setTrack(item.note);
    setFinished(false);
    playVoiceNote(owner, item.note, (state) => {
      setPlayback(state);
      if (state === 'idle') setTrack(undefined);
    }, () => {
      const currentIndex = latest.current.findIndex(({ note }) => isSameVoiceNote(item.note, note));
      const next = currentIndex < 0 ? undefined : latest.current[currentIndex + 1];
      if (next) play(next);
      else setFinished(true);
    });
  }

  // Starting another note drops the previous track before registering the new one.
  function switchTo(item: VoicePlaylistItem) {
    stopVoicePlayback(owner);
    play(item);
  }

  if (!items.length) return null;
  return (
    <section className="voice-playlist inset-group group-content stack" aria-label={t('voice.playlist')}>
      <strong>{t('voice.playlist')}</strong>
      {!current ? <button type="button" className="btn" onClick={() => switchTo(items[0])}>
        {t('voice.playAll', { count: faNum(items.length, lang) })}
      </button> : <>
        <p role="status"><MathText text={`${subjectLabel(current.question.subject)} · ${current.question.topic}`} /></p>
        <div className="row">
          <button type="button" className="btn small" disabled={index === 0} onClick={() => switchTo(items[index - 1])}>{t('voice.previous')}</button>
          <button type="button" className="btn small" onClick={() => {
            if (playback === 'playing') pauseVoicePlayback(owner);
            else play(current);
          }}>{t(playback === 'playing' ? 'voice.pause' : 'voice.play')}</button>
          <button type="button" className="btn small" disabled={index + 1 === items.length} onClick={() => switchTo(items[index + 1])}>{t('voice.next')}</button>
        </div>
      </>}
      {finished && <p role="status">{t('voice.playlistDone')}</p>}
      {playback === 'error' && <p role="alert">{t('voice.playError')}</p>}
    </section>
  );
}
