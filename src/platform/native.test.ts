// @vitest-environment jsdom
import { App as CapacitorApp, type BackButtonListener } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme } from '../lib/theme';
import { EXAM_BACK_EVENT, isNativePlatform, listenForAndroidBack, registerWebServiceWorker, resolvePackUrl, syncStatusBar, triggerHaptic } from './native';

vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(), exitApp: vi.fn() } }));
vi.mock('@capacitor/status-bar', async (original) => ({
  ...await original<typeof import('@capacitor/status-bar')>(),
  StatusBar: { setStyle: vi.fn(), setBackgroundColor: vi.fn() },
}));
vi.mock('@capacitor/haptics', async (original) => ({
  ...await original<typeof import('@capacitor/haptics')>(),
  Haptics: { impact: vi.fn(), notification: vi.fn() },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('pack URLs', () => {
  it.each(['/', '/Kankor/', './'])('resolves the manifest and shards under %s', (base) => {
    expect(resolvePackUrl('packs/manifest.json', base)).toBe(`${base}packs/manifest.json`);
    expect(resolvePackUrl('/packs/history-001.json', base)).toBe(`${base}packs/history-001.json`);
  });
});

describe('platform detection and Service Worker registration', () => {
  it('detects an ordinary jsdom environment as web', () => {
    expect(isNativePlatform()).toBe(false);
  });

  it('safely returns false and does not register when there is no window', () => {
    vi.stubGlobal('window', undefined);
    const native = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    expect(isNativePlatform()).toBe(false);
    expect(() => registerWebServiceWorker('./')).not.toThrow();
    expect(native).not.toHaveBeenCalled();
  });

  it('skips registration in a native WebView even when Service Workers are available', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const register = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    expect(isNativePlatform()).toBe(true);
    registerWebServiceWorker('./');
    window.dispatchEvent(new Event('load'));
    expect(register).not.toHaveBeenCalled();
  });

  it('registers once on web load with the existing base and scope', () => {
    const register = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    registerWebServiceWorker('/Kankor/');
    expect(register).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('load'));
    window.dispatchEvent(new Event('load'));
    expect(register.mock.calls).toEqual([['/Kankor/sw.js', { scope: '/Kankor/' }]]);
  });
});

describe('Android hardware Back', () => {
  it('leaves web and native iOS navigation to their respective platforms', () => {
    listenForAndroidBack(() => '/', vi.fn())();
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    listenForAndroidBack(() => '/', vi.fn())();
    expect(CapacitorApp.addListener).not.toHaveBeenCalled();
  });

  it('goes back on a nested route and exits on Home or when there is no back stack', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    const remove = vi.fn().mockResolvedValue(undefined);
    const goBack = vi.fn();
    const exit = vi.mocked(CapacitorApp.exitApp).mockResolvedValue(undefined);
    const add = vi.mocked(CapacitorApp.addListener).mockResolvedValue({ remove });
    let pathname = '/forms';
    const dispose = listenForAndroidBack(() => pathname, goBack);
    expect(add.mock.calls).toEqual([['backButton', expect.any(Function)]]);
    const press = add.mock.calls[0][1] as BackButtonListener;

    press({ canGoBack: true });
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(exit).not.toHaveBeenCalled();
    press({ canGoBack: false });
    expect(exit).toHaveBeenCalledTimes(1);
    pathname = '/';
    press({ canGoBack: true });
    expect(exit).toHaveBeenCalledTimes(2);
    expect(goBack).toHaveBeenCalledTimes(1);

    dispose();
    press({ canGoBack: false });
    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    expect(exit).toHaveBeenCalledTimes(2);
  });

  it('closes the active study map before going back', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    const goBack = vi.fn();
    const add = vi.mocked(CapacitorApp.addListener).mockResolvedValue({ remove: vi.fn().mockResolvedValue(undefined) });
    const dispose = listenForAndroidBack(() => '/exam/run', goBack);
    const press = add.mock.calls[0][1] as BackButtonListener;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    dialog.setAttribute('data-android-back-dialog', '');
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      dialog.remove();
    });
    document.body.append(dialog);

    try {
      press({ canGoBack: true });
      expect(dialog.isConnected).toBe(false);
      expect(goBack).not.toHaveBeenCalled();
      press({ canGoBack: true });
      expect(goBack).toHaveBeenCalledOnce();
    } finally {
      dialog.remove();
      dispose();
    }
  });

  it('removes a handle that resolves after the component unmounts', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    let complete!: (handle: PluginListenerHandle) => void;
    vi.mocked(CapacitorApp.addListener).mockReturnValue(new Promise((resolve) => { complete = resolve; }));
    const remove = vi.fn().mockResolvedValue(undefined);
    const dispose = listenForAndroidBack(() => '/exam/run', vi.fn());
    dispose();
    complete({ remove });
    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
  });

  it('lets the active exam confirm before Android navigates back', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    const goBack = vi.fn();
    const pause = vi.fn((event: Event) => event.preventDefault());
    const add = vi.mocked(CapacitorApp.addListener).mockResolvedValue({ remove: vi.fn().mockResolvedValue(undefined) });
    const dispose = listenForAndroidBack(() => '/exam/run', goBack);
    window.addEventListener(EXAM_BACK_EVENT, pause);
    try {
      (add.mock.calls[0][1] as BackButtonListener)({ canGoBack: true });
      expect(pause).toHaveBeenCalledOnce();
      expect(goBack).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(EXAM_BACK_EVENT, pause);
      dispose();
    }
  });
});

describe('theme and touch feedback', () => {
  it('updates browser theme metadata while native calls are skipped', async () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
    try {
      applyTheme('light');
      expect(meta.content).toBe('#F5F5F2');
      expect(document.documentElement.dataset.theme).toBe('light');
      applyTheme('dark');
      expect(meta.content).toBe('#111214');
      expect(document.documentElement.dataset.theme).toBe('dark');
      await syncStatusBar('dark', '#111214');
      await triggerHaptic('selection');
      await triggerHaptic('success');
      await triggerHaptic('warning');
      expect(StatusBar.setStyle).not.toHaveBeenCalled();
      expect(StatusBar.setBackgroundColor).not.toHaveBeenCalled();
      expect(Haptics.impact).not.toHaveBeenCalled();
      expect(Haptics.notification).not.toHaveBeenCalled();
    } finally {
      meta.remove();
    }
  });

  it('sets contrasting native style and canvas in order, even after a bridge rejection', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    vi.mocked(StatusBar.setStyle).mockRejectedValueOnce(new Error('Unavailable'));
    await Promise.all([syncStatusBar('light', '#F5F5F2'), syncStatusBar('dark', '#111214')]);
    expect(vi.mocked(StatusBar.setStyle).mock.calls).toEqual([[{ style: Style.Light }], [{ style: Style.Dark }]]);
    expect(vi.mocked(StatusBar.setBackgroundColor).mock.calls).toEqual([[{ color: '#F5F5F2' }], [{ color: '#111214' }]]);
    vi.mocked(Haptics.impact).mockRejectedValueOnce(new Error('No actuator'));
    await triggerHaptic('selection');
    await triggerHaptic('success');
    await triggerHaptic('warning');
    expect(vi.mocked(Haptics.impact).mock.calls).toEqual([[{ style: ImpactStyle.Light }], [{ style: ImpactStyle.Light }]]);
    expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Warning });
  });
});
