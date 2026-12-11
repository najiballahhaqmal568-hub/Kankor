import { describe, expect, it, vi } from 'vitest';
import { createPwaInstall, isIosSafari } from './pwaInstall';

const safari = { userAgent: 'Mozilla/5.0 (iPhone) Version/18.0 Mobile/15E148 Safari/604.1', maxTouchPoints: 5 };

function beforeInstall() {
  const prompt = vi.fn(async () => {});
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt, userChoice: Promise.resolve({ outcome: 'accepted' }),
  });
  return { event, prompt };
}

describe('PWA install affordance', () => {
  it.each([
    { native: true, nav: safari },
    { native: false, nav: { ...safari, standalone: true } },
  ])('suppresses install in Capacitor and standalone mode (%j)', async (env) => {
    const events = new EventTarget();
    const store = createPwaInstall({ ...env, events });
    const { event, prompt } = beforeInstall();
    expect(events.dispatchEvent(event)).toBe(true);
    expect(store.snapshot()).toBe('hidden');
    await store.promptInstall();
    expect(prompt).not.toHaveBeenCalled();
  });

  it('captures and consumes one browser install prompt', async () => {
    const events = new EventTarget();
    const store = createPwaInstall({ events, native: false, nav: { userAgent: 'Chrome', maxTouchPoints: 0 } });
    const notify = vi.fn();
    const unsubscribe = store.subscribe(notify);
    const { event, prompt } = beforeInstall();
    expect(store.snapshot()).toBe('hidden');
    expect(events.dispatchEvent(event)).toBe(false);
    expect(store.snapshot()).toBe('prompt');
    await expect(store.promptInstall()).resolves.toBe('accepted');
    await store.promptInstall();
    expect(store.snapshot()).toBe('hidden');
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('shows the hint in iOS Safari and hides it after appinstalled', () => {
    expect(isIosSafari({ ...safari, userAgent: safari.userAgent + ' CriOS/100' })).toBe(false);
    expect(isIosSafari({ ...safari, userAgent: safari.userAgent.replace('iPhone', 'Macintosh') })).toBe(true);
    const events = new EventTarget();
    const store = createPwaInstall({ nav: safari, events, native: false });
    expect(store.snapshot()).toBe('ios-hint');
    events.dispatchEvent(new Event('appinstalled'));
    expect(store.snapshot()).toBe('hidden');
  });
});
