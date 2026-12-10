import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_CURRICULUM_NODES } from './curriculum';
import { getSubjectVisual } from './subjectVisuals';
import { CANONICAL_SUBJECT_IDS } from './subjects';

const css = readFileSync('src/styles/tokens.css', 'utf8');

function colorValue(theme: string, property: string): string {
  const section = css.split(`[data-theme='${theme}'] {`)[1].split('}')[0];
  return section.match(new RegExp(`--${property}: #([a-f0-9]{6});`))?.[1] ?? '';
}

function luminance(color: string) {
  const channels = color.match(/../g) ?? [];
  const weights = [0.2126, 0.7152, 0.0722];
  return channels.reduce((sum, hex, index) => {
    const channel = parseInt(hex, 16) / 255;
    return sum + weights[index] * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  }, 0);
}

describe('canonical subject visuals', () => {
  it('covers the curriculum with ten distinct geometry paths and token keys', () => {
    expect(new Set(CANONICAL_SUBJECT_IDS)).toEqual(new Set(ALL_CURRICULUM_NODES.map(({ subject }) => subject)));
    expect(CANONICAL_SUBJECT_IDS).toHaveLength(10);
    const visuals = CANONICAL_SUBJECT_IDS.map(getSubjectVisual);
    expect(new Set(visuals.map(({ key }) => key)).size).toBe(10);
    expect(new Set(visuals.map(({ path }) => path)).size).toBe(10);
    for (const { key, path } of visuals) {
      expect(key).toMatch(/^[a-z]+$/);
      expect(path).toMatch(/^M[\dMmLlHhVvCcSsQqTtAaZz., -]+$/);
    }
  });

  it.each(['light', 'dark', 'sepia'])('keeps badge and inline text at AA contrast in %s', (theme) => {
    for (const subject of CANONICAL_SUBJECT_IDS) {
      const { key } = getSubjectVisual(subject);
      const ink = colorValue(theme, `subj-${key}`);
      const tint = colorValue(theme, `subj-${key}-soft`);
      const paper = colorValue(theme, 'surface');
      for (const background of [tint, paper, colorValue(theme, 'surface-2')]) {
        expect(ink).toHaveLength(6);
        expect(background).toHaveLength(6);
        const [low, high] = [luminance(ink), luminance(background)].sort((a, b) => a - b);
        expect((high + 0.05) / (low + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('uses the same fallback for future and inherited property names', () => {
    expect(getSubjectVisual('ناشناخته')).toMatchObject({ key: 'default', path: expect.stringMatching(/^M/) });
    expect(getSubjectVisual('__proto__')).toBe(getSubjectVisual('ناشناخته'));
    expect(getSubjectVisual('constructor')).toBe(getSubjectVisual('ناشناخته'));
  });
});
