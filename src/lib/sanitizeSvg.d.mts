export interface SafeSvgElement {
  tag: string;
  attrs: Record<string, string>;
  children: (SafeSvgElement | string)[];
}

export const MAX_SVG_BYTES: number;
export function sanitizeSvg(input: unknown, idPrefix?: string): {
  element: SafeSvgElement | null;
  issues: string[];
};
export function validateQuestionDiagram(diagram: unknown): string[];
