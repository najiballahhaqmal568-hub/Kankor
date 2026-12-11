import { validateVoiceNoteDraft, type VoiceNoteRecord, type VoiceNoteValidation } from '../logic/voiceNotes';
import { db } from './db';

export type { VoiceNoteRecord } from '../logic/voiceNotes';

export function getVoiceNote(questionId: string): Promise<VoiceNoteRecord | undefined> {
  return db.voiceNotes.get(questionId);
}

export async function getVoiceNotesMap(questionIds?: readonly string[]): Promise<Map<string, VoiceNoteRecord>> {
  const notes = questionIds === undefined ? await getAllVoiceNotes() :
    await db.voiceNotes.where(':id').anyOf([...new Set(questionIds)]).toArray();
  return new Map(notes.map((note) => [note.questionId, note]));
}

export function getAllVoiceNotes(): Promise<VoiceNoteRecord[]> {
  return db.voiceNotes.orderBy('updatedAt').reverse().toArray();
}

export async function getVoiceNotesStorageSummary() {
  let count = 0;
  let totalBytes = 0;
  await db.voiceNotes.each((note) => {
    count++;
    totalBytes += note.sizeBytes;
  });
  return { count, totalBytes };
}

export async function saveVoiceNote(record: VoiceNoteRecord): Promise<VoiceNoteValidation> {
  if (record.sizeBytes !== record.audioBlob.size || !record.questionId.trim()) throw new TypeError('Invalid voice note');
  return db.transaction('rw', db.voiceNotes, async () => {
    const previous = await getVoiceNote(record.questionId);
    const { count, totalBytes } = await getVoiceNotesStorageSummary();
    const result = validateVoiceNoteDraft({
      durationMs: record.durationMs, sizeBytes: record.audioBlob.size, existingCount: count, existingTotalBytes: totalBytes,
      replacingExistingBytes: previous?.sizeBytes,
    });
    if (result === 'ok') {
      const updatedAt = previous ? Math.max(record.updatedAt, previous.updatedAt + 1) : record.updatedAt;
      await db.voiceNotes.put({ ...record, updatedAt });
    }
    return result;
  });
}

export function deleteVoiceNote(questionId: string): Promise<void> {
  return db.voiceNotes.delete(questionId);
}

export function clearAllVoiceNotes(): Promise<void> {
  return db.voiceNotes.clear();
}
