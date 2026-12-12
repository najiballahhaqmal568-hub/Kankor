import { profileStorageKey } from './studentProfiles';
const THRESHOLDS = [300, 600, 1800] as const;
type Milestone = (typeof THRESHOLDS)[number];

const STORAGE_KEY = profileStorageKey('kankor-exam-milestones');
let history: { attemptId: string; delivered: number[] } | undefined;

export function nextExamMilestone(attemptId: string, durationSec: number, previous: number, remaining: number): Milestone | undefined {
  const crossed = THRESHOLDS.filter((seconds) => durationSec > seconds && previous > seconds && remaining <= seconds);
  if (!crossed.length) return undefined;
  if (history?.attemptId !== attemptId) {
    history = { attemptId, delivered: [] };
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null');
      if (saved?.attemptId === attemptId && Array.isArray(saved.delivered)) {
        history.delivered = THRESHOLDS.filter((seconds) => saved.delivered.includes(seconds));
      }
    } catch { /* The in-memory history still covers this attempt. */ }
  }
  const unseen = crossed.filter((seconds) => !history?.delivered.includes(seconds));
  if (!unseen.length) return undefined;
  history.delivered.push(...unseen);
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(history)); }
  catch { /* The in-memory history still covers this attempt. */ }
  return unseen[0];
}
