import type { BackResult } from '../lib/backStack';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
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
      ...(Capacitor.isPluginAvailable('KankorNative')
        ? [KankorNative.setNavigationBarAppearance({ color, darkIcons: theme === 'light' })]
        : []),
    ]);
  }).catch(() => undefined);
  return statusBarUpdate;
}

interface AndroidShareOptions {
  title?: string;
  text?: string;
  fileName?: string;
  content?: string;
  mimeType?: string;
}

const KankorNative = registerPlugin<{
  setNavigationBarAppearance(options: { color: string; darkIcons: boolean }): Promise<void>;
  triggerHaptic(options: { kind: string }): Promise<void>;
  share(options: AndroidShareOptions): Promise<void>;
}>('KankorNative');

export async function shareOnAndroid(options: AndroidShareOptions): Promise<boolean> {
  if (!isNativePlatform() || Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('KankorNative')) return false;
  try {
    await KankorNative.share(options);
    return true;
  } catch {
    return false;
  }
}

export function triggerAndroidHaptic(kind: string): boolean {
  if (!isNativePlatform() || Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('KankorNative')) return false;
  void KankorNative.triggerHaptic({ kind }).catch(() => undefined);
  return true;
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

export const HARDWARE_BACK_EVENT = 'kankor:hardware-back';

export function listenForAndroidBack(handleBack: () => BackResult): () => void {
  if (typeof window === 'undefined') return () => {};
  const android = isNativePlatform() && Capacitor.getPlatform() === 'android';
  function onBack() {
    if (handleBack() === 'allowExit' && android) {
      void CapacitorApp.exitApp().catch((error: unknown) => {
        console.warn('Kankor could not exit Android.', error);
      });
    }
  }

  window.addEventListener(HARDWARE_BACK_EVENT, onBack);
  let listening = true;
  const registration = android ? CapacitorApp.addListener('backButton', () => {
    if (listening) window.dispatchEvent(new Event(HARDWARE_BACK_EVENT));
  }).catch((error: unknown) => {
    console.warn('Kankor Android back listener registration failed.', error);
  }) : undefined;

  return () => {
    listening = false;
    window.removeEventListener(HARDWARE_BACK_EVENT, onBack);
    void registration?.then((listener) => listener?.remove()).catch((error: unknown) => {
      console.warn('Kankor Android back listener cleanup failed.', error);
    });
  };
}
