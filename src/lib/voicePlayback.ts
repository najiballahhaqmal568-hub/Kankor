import type { VoiceNoteRecord } from '../logic/voiceNotes';
import { cancelActiveAudioCapture } from './audioRecorder';

export type VoicePlaybackState = 'idle' | 'playing' | 'paused' | 'error';
type Notify = (state: VoicePlaybackState) => void;

interface Playback {
  owner: symbol;
  note: VoiceNoteRecord;
  audio: HTMLAudioElement;
  url: string;
  notify: Notify;
  request: number;
}

let current: Playback | undefined;
let player: HTMLAudioElement | undefined;

export function stopVoicePlayback(owner?: symbol, silent = false) {
  if (!current || (owner !== undefined && current.owner !== owner)) return;
  const previous = current;
  current = undefined;
  previous.audio.onended = null;
  previous.audio.onerror = null;
  previous.audio.pause();
  previous.audio.removeAttribute('src');
  previous.audio.load();
  URL.revokeObjectURL(previous.url);
  if (!silent) previous.notify('idle');
}

export function isSameVoiceNote(a: VoiceNoteRecord, b?: VoiceNoteRecord) {
  return a.questionId === b?.questionId && a.updatedAt === b.updatedAt;
}

export function playVoiceNote(owner: symbol, note: VoiceNoteRecord, notify: Notify, onEnded?: () => void) {
  cancelActiveAudioCapture();

  function fail(entry: Playback) {
    if (current !== entry) return;
    stopVoicePlayback(owner, true);
    notify('error');
  }

  if (current?.owner !== owner || !isSameVoiceNote(note, current.note)) {
    stopVoicePlayback();
    let url: string | undefined;
    try {
      // Reuse the element across tracks because mobile autoplay grants can be per-element.
      const audio = player ??= new Audio();
      url = URL.createObjectURL(note.audioBlob);
      const entry = { owner, note, audio, url, notify, request: 0 };
      current = entry;
      audio.preload = 'none';
      audio.onended = () => {
        if (current !== entry) return;
        stopVoicePlayback(owner);
        onEnded?.();
      };
      audio.onerror = () => fail(entry);
      audio.src = url;
    } catch {
      if (current?.owner === owner) stopVoicePlayback(owner, true);
      else if (url) URL.revokeObjectURL(url);
      notify('error');
      return;
    }
  }

  const entry = current;
  const request = ++entry.request;
  notify('playing');
  try {
    void entry.audio.play().catch(() => {
      if (request === entry.request) fail(entry);
    });
  } catch { fail(entry); }
}

export function pauseVoicePlayback(owner: symbol) {
  if (current?.owner !== owner) return;
  current.request++;
  current.audio.pause();
  current.notify('paused');
}
