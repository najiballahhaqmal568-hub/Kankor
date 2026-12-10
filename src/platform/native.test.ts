// @vitest-environment jsdom
import { App as CapacitorApp, type BackButtonListener } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme } from '../lib/theme';
import { HARDWARE_BACK_EVENT, isNativePlatform, listenForAndroidBack, registerWebServiceWorker, resolvePackUrl, syncStatusBar } from './native';

vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(), exitApp: vi.fn() } }));
vi.mock('@capacitor/status-bar', async (original) => ({
  ...await original<typeof import('@capacitor/status-bar')>(),
  StatusBar: { setStyle: vi.fn(), setBackgroundColor: vi.fn() },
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
  it('handles the browser-safe event without registering a native listener, and cleans up on unmount', () => {
    const handle = vi.fn(() => 'allowExit' as const);
    const dispose = listenForAndroidBack(handle);
    window.dispatchEvent(new Event(HARDWARE_BACK_EVENT));
    expect(handle).toHaveBeenCalledOnce();
    expect(CapacitorApp.addListener).not.toHaveBeenCalled();
    expect(CapacitorApp.exitApp).not.toHaveBeenCalled();
    dispose();
    window.dispatchEvent(new Event(HARDWARE_BACK_EVENT));
    expect(handle).toHaveBeenCalledOnce();
  });

  it('uses the browser-safe event on native iOS without registering Android Back', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
    const handle = vi.fn(() => 'allowExit' as const);
    const dispose = listenForAndroidBack(handle);
    window.dispatchEvent(new Event(HARDWARE_BACK_EVENT));
    expect(handle).toHaveBeenCalledOnce();
    expect(CapacitorApp.addListener).not.toHaveBeenCalled();
    expect(CapacitorApp.exitApp).not.toHaveBeenCalled();
    dispose();
  });

  it('forwards native Android Back through the same event path and exits only when confirmed', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    const remove = vi.fn().mockResolvedValue(undefined);
    const add = vi.mocked(CapacitorApp.addListener).mockResolvedValue({ remove });
    const exit = vi.mocked(CapacitorApp.exitApp).mockResolvedValue(undefined);
    const handle = vi.fn<() => 'handled' | 'allowExit'>()
      .mockReturnValueOnce('handled').mockReturnValue('allowExit');
    const dispose = listenForAndroidBack(handle);
    const press = add.mock.calls[0][1] as BackButtonListener;
    press({ canGoBack: false });
    expect(handle).toHaveBeenCalledOnce();
    expect(exit).not.toHaveBeenCalled();
    press({ canGoBack: true });
    expect(exit).toHaveBeenCalledOnce();
    expect(handle).toHaveBeenCalledTimes(2);
    dispose();
    press({ canGoBack: false });
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
    expect(handle).toHaveBeenCalledTimes(2);
  });

  it('removes a handle that resolves after the component unmounts', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    let complete!: (handle: PluginListenerHandle) => void;
    vi.mocked(CapacitorApp.addListener).mockReturnValue(new Promise((resolve) => { complete = resolve; }));
    const remove = vi.fn().mockResolvedValue(undefined);
    const dispose = listenForAndroidBack(() => 'handled');
    dispose();
    complete({ remove });
    await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce());
  });
});

describe('native theme', () => {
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
      expect(StatusBar.setStyle).not.toHaveBeenCalled();
      expect(StatusBar.setBackgroundColor).not.toHaveBeenCalled();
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
  });
});
