import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

export function isNativePlatform(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform();
}

export function resolvePackUrl(path: string, baseUrl = import.meta.env.BASE_URL): string {
  return `${baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`}${path.replace(/^\/+/, '')}`;
}

export function registerWebServiceWorker(baseUrl: string): void {
  if (typeof window === 'undefined' || isNativePlatform()) return;
  const serviceWorker = window.navigator.serviceWorker;
  if (!serviceWorker) return;

  const register = () => {
    void serviceWorker.register(`${baseUrl}sw.js`, { scope: baseUrl }).catch((error: unknown) => {
      console.warn('Kankor service worker registration failed.', error);
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

export function listenForAndroidBack(getPathname: () => string, goBack: () => void): () => void {
  if (!isNativePlatform() || Capacitor.getPlatform() !== 'android') return () => {};

  let listening = true;
  const registration = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    if (!listening) return;
    const dialog = globalThis.document?.querySelector('dialog[open][data-android-back-dialog]');
    if (dialog && !dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) return;
    if (getPathname() === '/' || !canGoBack) {
      void CapacitorApp.exitApp().catch((error: unknown) => {
        console.warn('Kankor could not exit Android.', error);
      });
    } else {
      goBack();
    }
  }).catch((error: unknown) => {
    console.warn('Kankor Android back listener registration failed.', error);
  });
  return () => {
    listening = false;
    void registration.then((listener) => listener?.remove()).catch((error: unknown) => {
      console.warn('Kankor Android back listener cleanup failed.', error);
    });
  };
}
