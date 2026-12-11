import { shareOnAndroid } from '../platform/native';

type TextPayload = { title?: string; text: string };
export type ShareStatus = 'shared' | 'cancelled' | 'copied' | 'downloaded' | 'unavailable';

function webShareSupports(data: ShareData, requireCanShare = false): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  try {
    return typeof navigator.canShare === 'function' ? navigator.canShare(data) : !requireCanShare;
  } catch {
    return false;
  }
}

export function canNativeShareText(): boolean {
  return webShareSupports({ text: 'Kankor' });
}

export function canNativeShareFile(file: File): boolean {
  return webShareSupports({ files: [file] }, true);
}

function wasCancelled(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}

export async function tryShare(data: ShareData): Promise<'shared' | 'cancelled' | 'unavailable'> {
  if (data.files?.length ? !webShareSupports({ files: data.files }, true) : !webShareSupports(data)) return 'unavailable';
  try {
    await navigator.share(data);
    return 'shared';
  } catch (error) {
    return wasCancelled(error) ? 'cancelled' : 'unavailable';
  }
}

export async function copyShareText(text: string): Promise<'copied' | 'unavailable'> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return 'copied';
    }
  } catch { /* Older WebViews can still copy using a selected text field. */ }

  if (typeof document === 'undefined' || !document.body || typeof document.execCommand !== 'function') return 'unavailable';
  const focused = document.activeElement;
  const selection = document.getSelection();
  const ranges = selection ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index)) : [];
  const input = document.createElement('textarea');
  input.value = text;
  input.readOnly = true;
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  Object.assign(input.style, { position: 'fixed', insetBlockStart: '0', insetInlineStart: '0', opacity: '0' });
  document.body.append(input);
  try {
    input.select();
    return document.execCommand('copy') ? 'copied' : 'unavailable';
  } catch {
    return 'unavailable';
  } finally {
    input.remove();
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    if (ranges.length && selection) {
      selection.removeAllRanges();
      for (const range of ranges) selection.addRange(range);
    }
  }
}

export async function shareTextOrCopy(payload: TextPayload): Promise<{ status: 'shared' | 'cancelled' | 'copied' | 'unavailable' }> {
  if (await shareOnAndroid(payload)) return { status: 'shared' };
  const shared = await tryShare(payload);
  return { status: shared === 'unavailable' ? await copyShareText(payload.text) : shared };
}

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function shareFileOrDownload({ title, text, fileName, content, mimeType }: {
  title?: string; text?: string; fileName: string; content: string; mimeType: string;
}): Promise<{ status: 'shared' | 'cancelled' | 'downloaded' | 'unavailable' }> {
  if (await shareOnAndroid({ title, text, fileName, content, mimeType })) return { status: 'shared' };
  if (typeof File === 'function') {
    const file = new File([content], fileName, { type: mimeType });
    const status = await tryShare({ title, text, files: [file] });
    if (status !== 'unavailable') return { status };
  }
  try {
    downloadFile(new Blob([content], { type: mimeType }), fileName);
    return { status: 'downloaded' };
  } catch {
    return { status: 'unavailable' };
  }
}
