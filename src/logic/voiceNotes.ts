import { faNum } from '../lib/format';
import { t, type AppLang } from '../lib/i18n';

export const MAX_VOICE_NOTE_MS = 15_000;
export const MIN_VOICE_NOTE_MS = 500;
export const MAX_VOICE_NOTE_BYTES = 300 * 1024;
export const MAX_TOTAL_VOICE_NOTES = 150;
export const MAX_TOTAL_VOICE_BYTES = 20 * 1024 * 1024;

export interface VoiceNoteRecord {
  questionId: string;
  audioBlob: Blob;
  mimeType: string;
  durationMs: number;
  sizeBytes: number;
  updatedAt: number;
}

const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

export function pickSupportedAudioMimeType(isTypeSupported: (mime: string) => boolean): string {
  return MIME_TYPES.find((mime) => {
    try { return isTypeSupported(mime); }
    catch { return false; }
  }) ?? '';
}

export function validateVoiceNoteDraft({ durationMs, sizeBytes, existingCount, existingTotalBytes, replacingExistingBytes }: {
  durationMs: number;
  sizeBytes: number;
  existingCount: number;
  existingTotalBytes: number;
  /** Omit for a new question. A replacement has already been counted. */
  replacingExistingBytes?: number;
}) {
  if (!Number.isFinite(durationMs) || durationMs < MIN_VOICE_NOTE_MS || sizeBytes === 0) return 'too_short';
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0 || sizeBytes > MAX_VOICE_NOTE_BYTES ||
      durationMs > MAX_VOICE_NOTE_MS) return 'too_large';
  const nextCount = existingCount + Number(replacingExistingBytes === undefined);
  const nextBytes = existingTotalBytes - (replacingExistingBytes ?? 0) + sizeBytes;
  if (nextCount > MAX_TOTAL_VOICE_NOTES) return 'quota_count';
  if (nextBytes > MAX_TOTAL_VOICE_BYTES) return 'quota_bytes';
  return 'ok';
}

export type VoiceNoteValidation = ReturnType<typeof validateVoiceNoteDraft>;

export function buildVoicePlaylist<T>(stubbornQuestionIds: readonly string[], notes: ReadonlyMap<string, T>): T[] {
  return [...new Set(stubbornQuestionIds)].flatMap((id) => {
    const note = notes.get(id);
    return note === undefined ? [] : [note];
  });
}

export function formatBytesLabel(bytes: number, locale: AppLang): string {
  const mb = bytes >= 1024 * 1024;
  const amount = Math.max(0, bytes) / (mb ? 1024 * 1024 : 1024);
  const value = faNum((amount > 0 && amount < 0.1 ? '0.1' : amount.toFixed(1)).replace(/\.0$/, '').replace('.', '٫'), locale);
  return t(amount > 0 && amount < 0.1 ? 'voice.belowKb' : mb ? 'voice.mb' : 'voice.kb', { value }, locale);
}
