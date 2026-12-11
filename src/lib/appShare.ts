import { isNativePlatform } from '../platform/native';

export const PUBLIC_DOWNLOAD_URL = 'https://najiballahhaqmal568-hub.github.io/Kankor/download.html';

export function downloadPageUrl(): string {
  if (typeof document === 'undefined' || isNativePlatform()) return PUBLIC_DOWNLOAD_URL;
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  return base.protocol === 'https:' && !/^(?:localhost|127\.|\[::1\])/.test(base.hostname)
    ? new URL('download.html', base).href : PUBLIC_DOWNLOAD_URL;
}

export { downloadFile, tryShare } from './shareHelper';
