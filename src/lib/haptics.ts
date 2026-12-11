import { triggerAndroidHaptic } from '../platform/native';
import { getHapticsEnabled } from './settings';

const pulses = {
  tap: [8],
  strike: [10],
  swipeTick: [8],
  correct: [10, 24, 10],
  wrong: [14, 30, 18],
  celebrate: [10, 24, 12, 26, 16],
};

export type HapticCue = keyof typeof pulses;

export function haptics(cue: HapticCue): void {
  if (!getHapticsEnabled()) return;
  try {
    if (triggerAndroidHaptic(cue)) return;
    const browser = globalThis.navigator;
    if (browser?.userActivation?.hasBeenActive !== false) browser?.vibrate?.(pulses[cue]);
  } catch { /* Feedback is optional on devices without a working actuator. */ }
}
