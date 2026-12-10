import { describe, expect, it } from 'vitest';
import { MAX_SVG_BYTES, sanitizeSvg, validateQuestionDiagram } from './sanitizeSvg.mjs';

const svg = (content: string) => `<svg viewBox="0 0 200 100">${content}</svg>`;

describe('restricted diagram SVG', () => {
  it('preserves geometry, currentColor, local markers and text labels', () => {
    const { element, issues } = sanitizeSvg(svg(
      '<defs><marker id="arrow"><path d="M0 0 L8 4 L0 8 Z"/></marker>' +
      '<linearGradient id="glass"><stop offset="50%" stop-color="#569"/></linearGradient></defs>' +
      '<line x2="95" y2="10" stroke="currentColor" marker-end="url(#arrow)"/>' +
      '<circle cx="90" cy="50" r="13" fill="url(#glass)"/>' +
      '<text font-size="12" text-anchor="middle">H₂ + O₂ → H₂O <tspan>&lt; &#x3c0;</tspan></text>',
    ), 'physics');
    expect(issues).toEqual([]);
    expect(element?.attrs.viewBox).toBe('0 0 200 100');
    expect(element?.children).toMatchObject([
      { tag: 'defs', children: [{ attrs: { id: 'kankor-physics-arrow' } }, { attrs: { id: 'kankor-physics-glass' } }] },
      { tag: 'line', attrs: { stroke: 'currentColor', 'marker-end': 'url(#kankor-physics-arrow)' } },
      { tag: 'circle', attrs: { fill: 'url(#kankor-physics-glass)' } },
      { tag: 'text', children: ['H₂ + O₂ → H₂O ', { tag: 'tspan', children: ['< π'] }] },
    ]);
  });

  it('strips disallowed subtrees and attributes while retaining safe neighbors', () => {
    const { element, issues } = sanitizeSvg(svg(
      '<g onload="unsafe()"><script>unsafe()</script><foreignObject><rect/></foreignObject>' +
      '<style>rect{fill:red}</style><iframe src="https://invalid.example"/>' +
      '<image href="data:image/svg+xml,..."/><use href="https://invalid.example"/>' +
      '<path d="M0 0L2 2" stroke="javascript&#58;noop" fill="url(data:image/svg+xml,abc)"/>' +
      '<rect width="8" height="4" style="fill:red" opacity="1"/></g>',
    ));
    const [group] = element?.children ?? [];
    expect(group).toEqual({
      tag: 'g', attrs: {}, children: [
        { tag: 'path', attrs: { d: 'M0 0L2 2' }, children: [] },
        { tag: 'rect', attrs: { width: '8', height: '4', opacity: '1' }, children: [] },
      ],
    });
    for (const token of ['onload', 'script', 'foreignObject', 'style', 'iframe', 'image', 'use', 'stroke', 'fill']) {
      expect(issues.some((issue) => issue.includes(token)), token).toBe(true);
    }
  });

  it('requires local references and namespaces ids and classes away from the app', () => {
    const { element, issues } = sanitizeSvg(svg(
      '<circle id="shape" class="modal-sheet" r="5" fill="url(#app-id)" marker-start="url(#shape)"/>',
    ));
    expect(issues).toHaveLength(1);
    expect(element?.children).toEqual([
      { tag: 'circle', attrs: { id: 'kankor-diagram-shape', class: 'kankor-diagram-modal-sheet', r: '5' }, children: [] },
    ]);
  });

  it('derives a responsive viewBox from explicit dimensions', () => {
    const { element, issues } = sanitizeSvg('<svg width="200px" height="100"><rect width="100%" height="100%"/></svg>');
    expect(issues).toEqual([]);
    expect(element?.attrs).toEqual({ viewBox: '0 0 200 100', xmlns: 'http://www.w3.org/2000/svg' });
  });

  it.each([
    '<svg viewBox="0 0 -12 32"/>',
    '<svg width="100%" height="50"/>',
    '<svg viewBox="0 0 10 10"><path></svg>',
    '<svg viewBox="0 0 10 10"/><svg viewBox="0 0 10 10"/>',
    '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg width="20" height="20">&x;</svg>',
    svg('<text>&unknown;</text>'),
  ])('does not render a malformed or unbounded SVG (%s)', (input) => {
    const result = sanitizeSvg(input);
    expect(result.element).toBeNull();
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it('enforces a UTF-8 byte limit inclusive of the markup', () => {
    const scaffold = svg('<text></text>');
    const exact = svg(`<text>${'a'.repeat(MAX_SVG_BYTES - scaffold.length)}</text>`);
    expect(sanitizeSvg(exact).issues).toEqual([]);
    const oversized = svg(`<text>${'ف'.repeat(MAX_SVG_BYTES / 2)}</text>`);
    expect(oversized.length).toBeLessThan(MAX_SVG_BYTES);
    expect(sanitizeSvg(oversized)).toMatchObject({ element: null, issues: [expect.stringContaining('۳۲')] });
    expect(validateQuestionDiagram({ kind: 'svg', alt: '', svg: oversized })).toHaveLength(2);
  });
});
