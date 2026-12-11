// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginAudioCapture, cancelActiveAudioCapture } from './audioRecorder';
import { MAX_VOICE_NOTE_MS } from '../logic/voiceNotes';

const optionsSeen: MediaRecorderOptions[] = [];
class FakeRecorder {
  static isTypeSupported = (mime: string) => mime === 'audio/webm;codecs=opus';
  state: RecordingState = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  ondataavailable?: (event: { data: Blob }) => void;
  onstop?: () => void;
  onerror?: () => void;

  constructor(_stream: MediaStream, options: MediaRecorderOptions = {}) {
    optionsSeen.push(options);
    if (options.audioBitsPerSecond) throw new Error('Bitrate option not supported');
  }

  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    void Promise.resolve().then(() => {
      this.ondataavailable?.({ data: new Blob(['voice']) });
      this.onstop?.();
    });
  }
}

const handlers = () => ({ onProgress: vi.fn(), onFinishing: vi.fn(), onDraft: vi.fn(), onError: vi.fn() });
function microphone() {
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] };
  return { stream, stop };
}

beforeEach(() => {
  optionsSeen.length = 0;
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
});

afterEach(() => {
  cancelActiveAudioCapture();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('audio capture lifecycle', () => {
  it('falls back without bitrate and releases tracks synchronously before writing the 15-second draft', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    const { stream, stop } = microphone();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    const events = handlers();
    beginAudioCapture(events);
    await vi.advanceTimersByTimeAsync(0);
    expect(optionsSeen).toEqual([{ mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 24_000 }, { mimeType: 'audio/webm;codecs=opus' }]);
    expect(events.onProgress).toHaveBeenCalledWith(0);
    await vi.advanceTimersByTimeAsync(MAX_VOICE_NOTE_MS - 1);
    expect(stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(stop).toHaveBeenCalledOnce();
    expect(events.onFinishing).toHaveBeenCalledOnce();
    expect(events.onDraft).toHaveBeenCalledWith(expect.objectContaining({ type: 'audio/webm;codecs=opus', size: 5 }), MAX_VOICE_NOTE_MS);
    expect(events.onError).not.toHaveBeenCalled();
  });

  it('discards active recording on backgrounding and stops the microphone immediately', async () => {
    const { stream, stop } = microphone();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    const events = handlers();
    beginAudioCapture(events);
    await Promise.resolve();
    await Promise.resolve();
    expect(events.onProgress).toHaveBeenCalledWith(0);
    vi.mocked(Object.getOwnPropertyDescriptor(document, 'hidden')!.get!).mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(stop).toHaveBeenCalledOnce();
    expect(events.onError).toHaveBeenCalledWith('interrupted');
    await Promise.resolve();
    expect(events.onDraft).not.toHaveBeenCalled();
  });

  it('releases a stream granted after cancellation without opening a recorder', async () => {
    const { stream, stop } = microphone();
    let grant: (stream: unknown) => void = () => undefined;
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise((resolve) => { grant = resolve; }) } });
    const events = handlers();
    const capture = beginAudioCapture(events);
    await Promise.resolve();
    capture.cancel();
    grant(stream);
    await Promise.resolve();
    expect(stop).toHaveBeenCalledOnce();
    expect(optionsSeen).toEqual([]);
    expect(events.onDraft).not.toHaveBeenCalled();
  });

  it('reports an unsupported browser and a denied microphone without throwing', async () => {
    vi.stubGlobal('navigator', {});
    const unsupported = handlers();
    beginAudioCapture(unsupported);
    await Promise.resolve();
    expect(unsupported.onError).toHaveBeenCalledWith('unsupported');
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new Error('denied')) } });
    const denied = handlers();
    beginAudioCapture(denied);
    await Promise.resolve();
    await Promise.resolve();
    expect(denied.onError).toHaveBeenCalledWith('microphone');
  });
});
