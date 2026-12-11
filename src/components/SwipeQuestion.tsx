import type { CSSProperties, ReactNode, RefObject } from 'react';
import { useRtlSwipe } from '../lib/useRtlSwipe';

export default function SwipeQuestion({ questionRef, direction, disabled, onNext, onPrevious, children }: {
  questionRef: RefObject<HTMLDivElement>;
  direction: 'next' | 'previous' | undefined;
  disabled: boolean;
  onNext?: () => void;
  onPrevious?: () => void;
  children: ReactNode;
}) {
  const swipe = useRtlSwipe({ disabled, onNext, onPrevious });
  return (
    <div className="swipe-viewport">
      <div className="swipe-stage" data-enabled={!disabled || undefined}
        data-swipe-phase={swipe.leaving ? 'leaving' : swipe.isDragging ? 'dragging' : undefined}
        data-swipe-commit={swipe.willCommit || undefined}
        style={{ '--swipe-x': `${swipe.dragOffsetX}px` } as CSSProperties} {...swipe.handlers}>
        <div ref={questionRef} className="study-question" data-turn={direction} tabIndex={-1}>{children}</div>
      </div>
    </div>
  );
}
