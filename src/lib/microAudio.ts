import { getSoundEnabled } from './settings';

type Tone = readonly [frequency: number, at: number, length: number, gain: number];

const cues = {
  correct: [[523.25, 0, 0.075, 0.034], [659.25, 0.065, 0.075, 0.036]],
  wrong: [[196, 0, 0.055, 0.034], [164.81, 0.062, 0.058, 0.026]],
  celebrate: [[523.25, 0, 0.085, 0.036], [659.25, 0.09, 0.085, 0.036], [783.99, 0.18, 0.12, 0.035]],
  toggle: [[440, 0, 0.03, 0.032]],
} as const satisfies Record<string, readonly Tone[]>;

type Cue = keyof typeof cues;
let context: AudioContext | undefined;
let nextStart = 0;

/** Prepare only in a user action. The returned player may play after a save succeeds. */
export function prepareMicroAudio(): ((cue: Cue) => void) | undefined {
  if (!getSoundEnabled() || typeof window === 'undefined' || globalThis.navigator?.userActivation?.isActive === false) return;
  try {
    const Audio = globalThis.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Audio) return;
    if (!context || context.state === 'closed') {
      context = new Audio();
      nextStart = 0;
    }
    const audio = context;
    const ready = (audio.state === 'running' ? Promise.resolve() : audio.resume()).then(() => true, () => false);
    return (cue) => {
      void ready.then((resumed) => {
        if (!resumed || !getSoundEnabled() || audio.state !== 'running') return;
        const start = Math.max(audio.currentTime, nextStart) + 0.005;
        for (const [frequency, at, length, volume] of cues[cue]) {
          const oscillator = audio.createOscillator();
          const gain = audio.createGain();
          const begin = start + at;
          const end = begin + length;
          oscillator.type = cue === 'toggle' || cue === 'wrong' ? 'triangle' : 'sine';
          oscillator.frequency.setValueAtTime(frequency, begin);
          gain.gain.setValueAtTime(0.0001, begin);
          gain.gain.linearRampToValueAtTime(volume, begin + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0001, end);
          oscillator.connect(gain);
          gain.connect(audio.destination);
          oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
          oscillator.start(begin);
          oscillator.stop(end);
          nextStart = end;
        }
      }).catch(() => { /* An audio device may become unavailable while playing. */ });
    };
  } catch { /* Audio is optional on older WebViews and headless browsers. */ }
}

export function playMicroAudio(cue: Cue): void {
  prepareMicroAudio()?.(cue);
}
