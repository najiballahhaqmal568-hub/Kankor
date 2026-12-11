import { MAX_VOICE_NOTE_MS, pickSupportedAudioMimeType } from '../logic/voiceNotes';

type CaptureError = 'unsupported' | 'microphone' | 'recordError' | 'interrupted';
interface CaptureCallbacks {
  onProgress(elapsedMs: number): void;
  onFinishing(): void;
  onDraft(blob: Blob, durationMs: number): void;
  onError(error: CaptureError): void;
}

let cancelActive: (() => void) | undefined;

export function cancelActiveAudioCapture() {
  cancelActive?.();
}

function createRecorder(stream: MediaStream) {
  const mimeType = pickSupportedAudioMimeType((type) => MediaRecorder.isTypeSupported(type));
  const options = mimeType ? { mimeType } : {};
  try { return new MediaRecorder(stream, { ...options, audioBitsPerSecond: 24_000 }); }
  catch {
    try { return new MediaRecorder(stream, options); }
    catch { return new MediaRecorder(stream); }
  }
}

export function beginAudioCapture(callbacks: CaptureCallbacks) {
  cancelActiveAudioCapture();
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let startMs = 0;
  let durationMs: number | undefined;
  let interval: number | undefined;
  let timer: number | undefined;
  let finished = false;
  const chunks: Blob[] = [];

  function releaseTracks() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
  }

  function cancel(error?: CaptureError) {
    if (finished) return;
    finished = true;
    if (cancelActive === interrupt) cancelActive = undefined;
    window.clearInterval(interval);
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
    }
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); }
    catch { /* Tracks are released even if the recorder has already stopped. */ }
    finally { releaseTracks(); }
    if (error) callbacks.onError(error);
  }

  function interrupt() { cancel('interrupted'); }
  function onVisibilityChange() { if (document.hidden) interrupt(); }

  function save() {
    if (finished || durationMs !== undefined || !recorder || recorder.state !== 'recording') return;
    durationMs = Math.min(MAX_VOICE_NOTE_MS, Math.round(performance.now() - startMs));
    callbacks.onFinishing();
    window.clearInterval(interval);
    window.clearTimeout(timer);
    try {
      recorder.stop();
      timer = window.setTimeout(() => cancel('recordError'), 3000);
    } catch { cancel('recordError'); }
    finally { releaseTracks(); }
  }

  async function request() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      cancel('unsupported');
      return;
    }
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
      if (finished) {
        acquired.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = acquired;
    } catch { cancel('microphone'); return; }
    if (document.hidden) { interrupt(); return; }

    try {
      recorder = createRecorder(stream);
      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data); };
      recorder.onerror = () => cancel('recordError');
      recorder.onstop = () => {
        if (durationMs === undefined) { interrupt(); return; }
        const blob = new Blob(chunks, { type: recorder?.mimeType || chunks[0]?.type });
        cancel();
        callbacks.onDraft(blob, durationMs);
      };
      startMs = performance.now();
      recorder.start();
      callbacks.onProgress(0);
      interval = window.setInterval(() => callbacks.onProgress(Math.min(MAX_VOICE_NOTE_MS, performance.now() - startMs)), 200);
      timer = window.setTimeout(save, MAX_VOICE_NOTE_MS);
    } catch { cancel('recordError'); }
  }

  cancelActive = interrupt;
  document.addEventListener('visibilitychange', onVisibilityChange);
  // A deferred request also gives the caller its cancellation handle before an unsupported error.
  void Promise.resolve().then(() => { if (!finished) return request(); });
  return { save, cancel: () => cancel() };
}
