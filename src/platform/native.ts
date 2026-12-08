import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';

export function isNativePlatform(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform();
}

// Keep rapid theme switches ordered even if the native bridge replies late.
let statusBarUpdate = Promise.resolve();

export function syncStatusBar(theme: 'dark' | 'light', color: string): Promise<void> {
  if (!isNativePlatform() || Capacitor.getPlatform() !== 'android') return Promise.resolve();
  statusBarUpdate = statusBarUpdate.then(async () => {
    await Promise.allSettled([
      StatusBar.setStyle({ style: theme === 'light' ? Style.Light : Style.Dark }),
      StatusBar.setBackgroundColor({ color }),
    ]);
  }).catch(() => undefined);
  return statusBarUpdate;
}

export async function triggerHaptic(kind: 'selection' | 'success' | 'warning'): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    if (kind === 'warning') await Haptics.notification({ type: NotificationType.Warning });
    else await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // Haptics are optional on devices without vibration support.
  }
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

export const EXAM_BACK_EVENT = 'kankor:exam-back';

export function listenForAndroidBack(getPathname: () => string, goBack: () => void): () => void {
  if (!isNativePlatform() || Capacitor.getPlatform() !== 'android') return () => {};

  let listening = true;
  const registration = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    if (!listening) return;
    const dialogs = globalThis.document?.querySelectorAll('dialog[open][data-android-back-dialog]');
    const dialog = dialogs?.[dialogs.length - 1];
    if (dialog && !dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) return;
    if (getPathname() === '/exam/run' && !window.dispatchEvent(new Event(EXAM_BACK_EVENT, { cancelable: true }))) return;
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
