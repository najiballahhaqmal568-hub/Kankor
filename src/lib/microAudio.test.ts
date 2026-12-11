// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saveSoundEnabled } from './settings';

function fakeAudio() {
  const frequency = { setValueAtTime: vi.fn() };
  const envelope = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
  const oscillator = { connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), frequency };
  const gain = { connect: vi.fn(), disconnect: vi.fn(), gain: envelope };
  const context = {
    currentTime: 1, state: 'suspended', destination: {}, createOscillator: vi.fn(() => oscillator), createGain: vi.fn(() => gain),
    resume: vi.fn(async () => { context.state = 'running'; }),
  };
  const AudioContext = vi.fn(function Audio() { return context; });
  vi.stubGlobal('AudioContext', AudioContext);
  return { AudioContext, context, oscillator, envelope };
}

beforeEach(() => { vi.resetModules(); localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

it('starts muted and initializes and resumes the audio context only on an enabled action', async () => {
  const { AudioContext, context } = fakeAudio();
  const { playMicroAudio } = await import('./microAudio');
  expect(AudioContext).not.toHaveBeenCalled();
  playMicroAudio('correct');
  expect(AudioContext).not.toHaveBeenCalled();
  saveSoundEnabled(true);
  vi.stubGlobal('navigator', { userActivation: { isActive: false } });
  playMicroAudio('correct');
  expect(AudioContext).not.toHaveBeenCalled();
  vi.stubGlobal('navigator', { userActivation: { isActive: true } });
  playMicroAudio('toggle');
  expect(AudioContext).toHaveBeenCalledOnce();
  expect(context.resume).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(context.createOscillator).toHaveBeenCalledOnce());
});

it('schedules the soft four cue envelopes without overlapping separate actions', async () => {
  const { context, oscillator, envelope } = fakeAudio();
  const { prepareMicroAudio } = await import('./microAudio');
  saveSoundEnabled(true);
  const play = prepareMicroAudio()!;
  play('correct'); play('wrong'); play('celebrate'); play('toggle');
  await vi.waitFor(() => expect(context.createOscillator).toHaveBeenCalledTimes(8));
  const starts = oscillator.start.mock.calls.map(([time]) => time);
  const ends = oscillator.stop.mock.calls.map(([time]) => time);
  expect(starts[2]).toBeGreaterThan(ends[1]);
  expect(starts[4]).toBeGreaterThan(ends[3]);
  expect(starts[7]).toBeGreaterThan(ends[6]);
  expect(ends[7] - starts[7]).toBeCloseTo(0.03);
  expect(envelope.linearRampToValueAtTime.mock.calls.every(([gain]) => gain <= 0.08)).toBe(true);
  expect(envelope.exponentialRampToValueAtTime).toHaveBeenCalledTimes(8);
});

it('works without Web Audio and silently handles resume rejection and a preference disabled while waiting', async () => {
  vi.stubGlobal('AudioContext', undefined);
  const { playMicroAudio, prepareMicroAudio } = await import('./microAudio');
  saveSoundEnabled(true);
  expect(() => playMicroAudio('wrong')).not.toThrow();
  expect(prepareMicroAudio()).toBeUndefined();
  const { context } = fakeAudio();
  context.resume.mockRejectedValueOnce(new Error('Audio unavailable'));
  playMicroAudio('celebrate');
  await Promise.resolve();
  await Promise.resolve();
  expect(context.createOscillator).not.toHaveBeenCalled();
  const play = prepareMicroAudio()!;
  saveSoundEnabled(false);
  play('celebrate');
  await Promise.resolve();
  await Promise.resolve();
  expect(context.createOscillator).not.toHaveBeenCalled();
});
