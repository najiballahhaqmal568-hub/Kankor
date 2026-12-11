// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../lib/i18n';
import Skeleton, { SkeletonBar } from './Skeleton';
import StatsStrip from './StatsStrip';
import SubjectBadge from './SubjectBadge';

async function inspect(ui: ReactNode, check: (view: HTMLElement) => void) {
  const view = document.createElement('div');
  const root = createRoot(view);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(async () => root.render(ui));
    check(view);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
}

afterEach(() => setLang('fa-AF'));

describe('editorial UI primitives', () => {
  it.each(['pill', 'inline', 'icon'] as const)('uses the localized subject label and a decorative SVG in the %s badge', async (variant) => {
    setLang('ps-AF');
    await inspect(<SubjectBadge subject="ریاضیات" variant={variant} />, (view) => {
      const badge = view.firstElementChild!;
      expect(badge.textContent).toBe('ریاضي');
      expect(badge.getAttribute('data-subject-visual')).toBe('math');
      expect(badge.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(badge.querySelector('.sr-only') !== null).toBe(variant === 'icon');
    });
  });

  it('exposes a localized busy status and keeps placeholders out of the accessibility tree', async () => {
    setLang('ps-AF');
    await inspect(<Skeleton><SkeletonBar shimmer /><StatsStrip labels={['مضمون']} /></Skeleton>, (view) => {
      const status = view.querySelector('[role="status"]');
      expect(status?.getAttribute('aria-busy')).toBe('true');
      expect(status?.querySelector('.sr-only')?.textContent).toBe(t('common.loading'));
      const bars = Array.from(status!.querySelectorAll('.skeleton-bar'));
      expect(bars).toHaveLength(2);
      expect(bars.every((bar) => bar.getAttribute('aria-hidden') === 'true')).toBe(true);
      expect(status?.querySelector('dl')?.getAttribute('aria-hidden')).toBe('true');
    });
  });
});
