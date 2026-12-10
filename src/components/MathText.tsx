import { Fragment, useMemo, type ReactElement } from 'react';
import { segmentMathText } from '../logic/mathText';
import { searchHighlightRanges, type SearchRange } from '../lib/searchNormalize';

function highlight(segment: string, offset: number, ranges: readonly SearchRange[]) {
  let cursor = 0;
  const fragments: (string | ReactElement)[] = [];
  for (const { start, end } of ranges) {
    if (end <= offset || start >= offset + segment.length) continue;
    const from = Math.max(0, start - offset);
    const to = Math.min(segment.length, end - offset);
    if (from > cursor) fragments.push(segment.slice(cursor, from));
    fragments.push(<mark className="search-highlight" key={from}>{segment.slice(from, to)}</mark>);
    cursor = to;
  }
  if (cursor === 0) return segment;
  if (cursor < segment.length) fragments.push(segment.slice(cursor));
  return fragments;
}

export default function MathText({ text, className, search }: { text: string; className?: string; search?: string }) {
  const segments = useMemo(() => segmentMathText(text), [text]);
  const ranges = useMemo(() => search ? searchHighlightRanges(segments.map((segment) => segment.text).join(''), search) : [], [segments, search]);
  let offset = 0;
  const content = segments.map((segment, index) => {
    const visible = ranges.length ? highlight(segment.text, offset, ranges) : segment.text;
    offset += segment.text.length;
    return segment.isMath ? <bdi dir="ltr" className="math-inline" key={index}>{visible}</bdi>
      : typeof visible === 'string' ? visible : <Fragment key={index}>{visible}</Fragment>;
  });
  return className ? <span className={className}>{content}</span> : <>{content}</>;
}
