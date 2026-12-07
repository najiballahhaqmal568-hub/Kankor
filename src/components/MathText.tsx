import { useMemo } from 'react';
import { segmentMathText } from '../logic/mathText';

export default function MathText({ text, className }: { text: string; className?: string }) {
  const segments = useMemo(() => segmentMathText(text), [text]);
  const content = segments.map((segment, index) => segment.isMath
    ? <bdi dir="ltr" className="math-inline" key={index}>{segment.text}</bdi>
    : segment.text,
  );
  return className ? <span className={className}>{content}</span> : <>{content}</>;
}
