// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import LiveAnnouncer, { useAnnouncement } from './LiveAnnouncer';

function StudyUpdate({ message, context }: { message?: string; context?: string }) {
  useAnnouncement(message, context);
  return null;
}

it('posts one atomic polite message and skips unchanged results when paging', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  async function render(message?: string, context?: string) {
    await act(async () => root.render(<LiveAnnouncer><StudyUpdate message={message} context={context} /></LiveAnnouncer>));
  }
  try {
    const message = '۱۲ سؤال یافت شد';
    await render(message, 'search A');
    const region = host.querySelector('[aria-live=polite]')!;
    expect(region.getAttribute('aria-atomic')).toBe('true');
    expect(region.textContent).toBe(message);
    const announced = region.firstElementChild;
    await render(undefined, 'search A');
    await render(message, 'search A');
    expect(region.firstElementChild).toBe(announced);
    await render(message, 'search B');
    expect(region.firstElementChild).not.toBe(announced);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
