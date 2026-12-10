// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { Capacitor } from '@capacitor/core';
import { afterEach, expect, it, vi } from 'vitest';
import { exportProgressBackup, importProgressBackup } from '../db/backup';
import { haptics } from './haptics';
import { getHapticsEnabled, getSoundEnabled, saveHapticsEnabled, saveSoundEnabled } from './settings';

const triggerHaptic = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('@capacitor/core', async (original) => {
  const core = await original<typeof import('@capacitor/core')>();
  return { ...core, registerPlugin: (name: string) => name === 'KankorNative' ? { triggerHaptic } : core.registerPlugin(name) };
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  triggerHaptic.mockClear();
});

it('routes semantic feedback through the registered Android plugin before the browser fallback', () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  vi.spyOn(Capacitor, 'isPluginAvailable').mockImplementation((name) => name === 'KankorNative');
  const vibrate = vi.fn();
  vi.stubGlobal('navigator', { vibrate });
  haptics('strike');
  haptics('celebrate');
  expect(triggerHaptic.mock.calls).toEqual([[{ kind: 'strike' }], [{ kind: 'celebrate' }]]);
  expect(vibrate).not.toHaveBeenCalled();
});

it('uses short browser pulses when the plugin is unavailable and suppresses both paths when disabled', () => {
  const vibrate = vi.fn();
  vi.stubGlobal('navigator', { vibrate });
  expect(getHapticsEnabled()).toBe(true);
  haptics('correct');
  haptics('wrong');
  expect(vibrate.mock.calls).toEqual([[[10, 24, 10]], [[14, 30, 18]]]);
  saveHapticsEnabled(false);
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  vi.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(true);
  haptics('tap');
  expect(triggerHaptic).not.toHaveBeenCalled();
  expect(vibrate).toHaveBeenCalledTimes(2);
});

it('restores explicit feedback choices and defaults an older v2 backup to haptics on and sound off', async () => {
  saveHapticsEnabled(false);
  saveSoundEnabled(true);
  const backup = await exportProgressBackup();
  expect(backup.schemaVersion).toBe(2);
  expect(backup.preferences).toMatchObject({ hapticsEnabled: false, soundEnabled: true });
  saveHapticsEnabled(true);
  saveSoundEnabled(false);
  await importProgressBackup(JSON.stringify(backup));
  expect([getHapticsEnabled(), getSoundEnabled()]).toEqual([false, true]);
  await importProgressBackup(JSON.stringify({ ...backup, preferences: { theme: 'sepia' } }));
  expect([getHapticsEnabled(), getSoundEnabled()]).toEqual([true, false]);
  expect(document.documentElement.dataset.theme).toBe('sepia');
  await expect(importProgressBackup(JSON.stringify({ ...backup, preferences: { soundEnabled: 'yes' } }))).rejects.toThrow();
  expect(getSoundEnabled()).toBe(false);
});
