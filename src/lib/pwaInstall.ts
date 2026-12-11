import { useSyncExternalStore } from 'react';
import { isNativePlatform } from '../platform/native';

export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type InstallState = 'hidden' | 'prompt' | 'ios-hint';
type InstallNavigator = Pick<Navigator, 'userAgent' | 'maxTouchPoints'> & { standalone?: boolean };

export function isIosSafari(nav: InstallNavigator): boolean {
  const agent = nav.userAgent;
  const ios = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && nav.maxTouchPoints > 1);
  return ios && /Version\//.test(agent) && /Safari\//.test(agent) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\//.test(agent);
}

interface InstallEnvironment {
  events: EventTarget;
  nav: InstallNavigator;
  native: boolean;
  standalone?: MediaQueryList;
}

export function createPwaInstall({ events, nav, native, standalone }: InstallEnvironment) {
  let deferred: InstallPromptEvent | undefined;
  let installed = false;
  const listeners = new Set<() => void>();
  const suppressed = () => native || installed || !!standalone?.matches || !!nav.standalone;
  const notify = () => { for (const listener of listeners) listener(); };

  if (!native) {
    events.addEventListener('beforeinstallprompt', (event) => {
      if (suppressed()) return;
      const prompt = event as InstallPromptEvent;
      if (typeof prompt.prompt !== 'function') return;
      event.preventDefault();
      deferred = prompt;
      notify();
    });
    events.addEventListener('appinstalled', () => {
      installed = true;
      deferred = undefined;
      notify();
    });
    if (standalone?.addEventListener) standalone.addEventListener('change', notify);
    else standalone?.addListener?.(notify);
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    snapshot(): InstallState {
      if (suppressed()) return 'hidden';
      if (deferred) return 'prompt';
      return isIosSafari(nav) ? 'ios-hint' : 'hidden';
    },
    async promptInstall() {
      if (suppressed() || !deferred) return;
      const prompt = deferred;
      deferred = undefined;
      notify();
      await prompt.prompt();
      return (await prompt.userChoice).outcome;
    },
  };
}

let browserInstall: ReturnType<typeof createPwaInstall> | undefined;

export function startPwaInstallCapture() {
  if (!browserInstall && typeof window !== 'undefined') {
    browserInstall = createPwaInstall({
      events: window, nav: navigator, native: isNativePlatform(),
      standalone: window.matchMedia?.('(display-mode: standalone)'),
    });
  }
}

const hidden = (): InstallState => 'hidden';
const subscribe = (listener: () => void) => browserInstall?.subscribe(listener) ?? (() => {});
const snapshot = () => browserInstall?.snapshot() ?? hidden();

export function usePwaInstall() {
  const state = useSyncExternalStore(subscribe, snapshot, hidden);
  return { state, promptInstall: browserInstall?.promptInstall };
}
