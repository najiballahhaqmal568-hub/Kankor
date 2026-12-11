import { describe, expect, it } from 'vitest';
import {
  buildVoicePlaylist, formatBytesLabel, MAX_TOTAL_VOICE_BYTES, MAX_TOTAL_VOICE_NOTES, MAX_VOICE_NOTE_BYTES,
  MAX_VOICE_NOTE_MS, MIN_VOICE_NOTE_MS, pickSupportedAudioMimeType, validateVoiceNoteDraft,
} from './voiceNotes';

const draft = { durationMs: MIN_VOICE_NOTE_MS, sizeBytes: 1200, existingCount: 0, existingTotalBytes: 0 };

describe('voice note policy', () => {
  it('prefers Opus WebM, then WebM, MP4, Ogg, and the platform default', () => {
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', ''];
    for (const [index, mime] of types.entries()) {
      expect(pickSupportedAudioMimeType((type) => types.slice(index).includes(type))).toBe(mime);
    }
    expect(pickSupportedAudioMimeType(() => { throw new Error('Unsupported'); })).toBe('');
  });

  it('rejects empty or short drafts and enforces the size and time limits', () => {
    expect(validateVoiceNoteDraft({ ...draft, durationMs: MIN_VOICE_NOTE_MS - 1 })).toBe('too_short');
    expect(validateVoiceNoteDraft({ ...draft, sizeBytes: 0 })).toBe('too_short');
    expect(validateVoiceNoteDraft({ ...draft, durationMs: MAX_VOICE_NOTE_MS, sizeBytes: MAX_VOICE_NOTE_BYTES })).toBe('ok');
    expect(validateVoiceNoteDraft({ ...draft, sizeBytes: MAX_VOICE_NOTE_BYTES + 1 })).toBe('too_large');
    expect(validateVoiceNoteDraft({ ...draft, durationMs: MAX_VOICE_NOTE_MS + 1 })).toBe('too_large');
  });

  it('checks both quotas after deducting a replacement', () => {
    const full = { ...draft, existingCount: MAX_TOTAL_VOICE_NOTES, existingTotalBytes: MAX_TOTAL_VOICE_BYTES };
    expect(validateVoiceNoteDraft(full)).toBe('quota_count');
    expect(validateVoiceNoteDraft({ ...full, existingCount: 25 })).toBe('quota_bytes');
    expect(validateVoiceNoteDraft({ ...full, replacingExistingBytes: draft.sizeBytes })).toBe('ok');
    expect(validateVoiceNoteDraft({ ...full, replacingExistingBytes: draft.sizeBytes - 1 })).toBe('quota_bytes');
  });

  it('orders only the matching notes and does not repeat a question', () => {
    const notes = new Map([['a', 'first'], ['b', 'second'], ['x', 'elsewhere']]);
    expect(buildVoicePlaylist(['b', 'missing', 'a', 'b'], notes)).toEqual(['second', 'first']);
  });

  it.each([
    ['fa-AF', '۱٫۵ کیلوبایت', '۲ مگابایت', 'کمتر از ۰٫۱ کیلوبایت'],
    ['ps-AF', '۱٫۵ کیلوبایټه', '۲ مېګابایټه', 'له ۰٫۱ کیلوبایټه کم'],
  ] as const)('formats bytes in %s', (locale, kb, mb, tiny) => {
    expect(formatBytesLabel(1536, locale)).toBe(kb);
    expect(formatBytesLabel(2 * 1024 * 1024, locale)).toBe(mb);
    expect(formatBytesLabel(2, locale)).toBe(tiny);
  });
});
