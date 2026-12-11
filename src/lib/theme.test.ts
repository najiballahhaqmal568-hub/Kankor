// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { exportProgressBackup, importProgressBackup } from '../db/backup';
import { db } from '../db/db';
import { applyReadingPreferences, DEFAULT_READING, getReadingPreferences } from './readingPreferences';
import { applyTheme, getSavedTheme, getTheme } from './theme';

it('applies Sepia, persists its value, and updates the browser metadata', () => {
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  document.head.append(meta);
  try {
    applyTheme('sepia');
    expect(getTheme()).toBe('sepia');
    expect(document.documentElement.dataset.theme).toBe('sepia');
    expect(meta.content).toBe('#F4ECD8');
    delete document.documentElement.dataset.theme;
    applyTheme(getTheme());
    expect(document.documentElement.dataset.theme).toBe('sepia');
  } finally {
    localStorage.removeItem('kankor-theme');
    meta.remove();
  }
  expect(getSavedTheme()).toBeUndefined();
});

it('round-trips contrast and spacing through backup v2 and supplies defaults for older v2 files', async () => {
  const reading = { highContrast: true, lineSpacing: 'relaxed' } as const;
  const root = document.documentElement;
  try {
    applyTheme('sepia');
    applyReadingPreferences(reading);
    expect(JSON.parse(localStorage.getItem('kankor-reading')!)).toEqual(reading);
    expect(root.dataset).toMatchObject({ contrast: 'high', lineSpacing: 'relaxed' });
    const backup = await exportProgressBackup();
    expect(backup).toMatchObject({ schemaVersion: 3, preferences: { theme: 'sepia', ...reading } });

    applyReadingPreferences(DEFAULT_READING);
    await importProgressBackup(JSON.stringify(backup));
    expect(getReadingPreferences()).toEqual(reading);
    expect(root.dataset).toMatchObject({ theme: 'sepia', contrast: 'high', lineSpacing: 'relaxed' });

    await importProgressBackup(JSON.stringify({ ...backup, preferences: { theme: 'sepia' } }));
    expect(getReadingPreferences()).toEqual(DEFAULT_READING);
    expect(root.dataset.theme).toBe('sepia');
    expect(root.dataset.contrast).toBeUndefined();
    expect(root.dataset.lineSpacing).toBeUndefined();
  } finally {
    applyReadingPreferences(DEFAULT_READING);
    localStorage.removeItem('kankor-reading');
    localStorage.removeItem('kankor-theme');
    await db.delete();
  }
});

it('round-trips Blackout and keeps v1, v2 and v3 theme preferences readable', async () => {
  await db.open();
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  document.head.append(meta);
  try {
    applyTheme('blackout');
    expect(getSavedTheme()).toBe('blackout');
    expect(meta.content).toBe('#000000');
    const backup = await exportProgressBackup();
    expect(backup).toMatchObject({ schemaVersion: 3, preferences: { theme: 'blackout' } });
    applyTheme('light');
    await importProgressBackup(JSON.stringify(backup));
    expect(document.documentElement.dataset.theme).toBe('blackout');
    const { practiceRecalls: _recalls, commitments, planTasks, ...data } = backup.data;
    await importProgressBackup(JSON.stringify({ ...backup, schemaVersion: 2, data: { ...data, commitments, planTasks },
      preferences: { theme: 'sepia' } }));
    expect(getTheme()).toBe('sepia');
    const { preferences: _preferences, ...envelope } = backup;
    await importProgressBackup(JSON.stringify({ ...envelope, schemaVersion: 1, data }));
    expect(getTheme()).toBe('sepia');
    await importProgressBackup(JSON.stringify({ ...backup, preferences: { theme: 'dark' } }));
    expect(getTheme()).toBe('dark');
    await expect(importProgressBackup(JSON.stringify({ ...backup, preferences: { theme: 'unknown' } }))).rejects.toThrow();
    expect(getTheme()).toBe('dark');
  } finally {
    localStorage.removeItem('kankor-theme');
    meta.remove();
    await db.delete();
  }
});

it.each(['sepia', 'blackout'])('keeps %s text and essential control edges at WCAG AA contrast', (theme) => {
  const css = readFileSync('src/styles/tokens.css', 'utf8');
  const block = css.match(new RegExp(`:root\\[data-theme='${theme}'\\]\\s*\\{([^}]+)\\}`))?.[1];
  expect(block).toBeDefined();
  const defaults = css.match(/:root\[data-theme='dark'\]\s*\{([^}]+)\}/)?.[1] ?? '';
  const colors = new Map(Array.from((defaults + block).matchAll(/(--[\w-]+):\s*#([0-9a-f]{6});/gi), ([, key, value]) => [key, value]));
  function luminance(token: string) {
    const hex = colors.get(`--${token}`);
    if (!hex) throw new Error(`Missing color ${token}`);
    const channels = hex.match(/../g)!.map((pair) => Number.parseInt(pair, 16) / 255)
      .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }
  function contrast(first: string, second: string) {
    const a = luminance(first);
    const b = luminance(second);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  for (const paper of ['bg', 'surface', 'surface-2']) {
    for (const ink of ['text', 'text-2', 'text-3', 'accent-ink']) {
      expect(contrast(ink, paper), `${ink} on ${paper}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast('border-strong', paper)).toBeGreaterThanOrEqual(3);
  }
  for (const [ink, paper] of [
    ['on-accent', 'accent'], ['on-accent', 'accent-hover'], ['on-accent', 'accent-pressed'],
    ['selected-ink', 'selected-bg'], ['correct', 'correct-bg'], ['wrong', 'wrong-bg'], ['warning', 'warning-bg'],
  ]) {
    expect(contrast(ink, paper), `${ink} on ${paper}`).toBeGreaterThanOrEqual(4.5);
  }
});
