import { isNativePlatform } from '../platform/native';

export const PUBLIC_DOWNLOAD_URL = 'https://najiballahhaqmal568-hub.github.io/Kankor/download.html';

export function downloadPageUrl(): string {
  if (typeof document === 'undefined' || isNativePlatform()) return PUBLIC_DOWNLOAD_URL;
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  return base.protocol === 'https:' && !/^(?:localhost|127\.|\[::1\])/.test(base.hostname)
    ? new URL('download.html', base).href : PUBLIC_DOWNLOAD_URL;
}

export async function tryShare(data: ShareData): Promise<'shared' | 'cancelled' | 'unavailable'> {
  if (!navigator.share) return 'unavailable';
  try {
    if (data.files?.length && !navigator.canShare?.({ files: data.files })) return 'unavailable';
    await navigator.share(data);
    return 'shared';
  } catch (error) {
    return error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'unavailable';
  }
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
