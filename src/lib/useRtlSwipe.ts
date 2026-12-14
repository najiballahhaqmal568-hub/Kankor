import { useCallback, useEffect, useRef, useState, type TouchEventHandler, type TransitionEventHandler } from 'react';
import { haptics } from './haptics';

const INTERACTIVE = 'button, a[href], input, textarea, select, canvas, summary, label, video, audio, ' +
  '[contenteditable]:not([contenteditable="false"]), [role="button"], [role="slider"], [role="switch"]';
const THRESHOLD = 56;
const INTENT = 10;

type Direction = 'next' | 'previous';

interface SwipeActions {
  disabled?: boolean;
  onNext?: () => void;
  onPrevious?: () => void;
}

interface SwipeStart {
  stage: HTMLElement;
  id: number;
  x: number;
  y: number;
  rtl: boolean;
  locked: boolean;
  above: boolean;
}

interface SwipeState {
  dragOffsetX: number;
  isDragging: boolean;
  willCommit: boolean;
  commitDirection: Direction | null;
  leaving: boolean;
}

const REST: SwipeState = { dragOffsetX: 0, isDragging: false, willCommit: false, commitDirection: null, leaving: false };
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const horizontal = (dx: number, dy: number) => Math.abs(dx) > Math.abs(dy) * 1.5;

function blocked(stage: HTMLElement): boolean {
  const doc = stage.ownerDocument;
  const selection = doc.getSelection();
  return !!doc.querySelector('dialog[open], [aria-modal="true"]') || !!(selection && !selection.isCollapsed);
}

function hasHorizontalOverflow(origin: Element): boolean {
  for (let element: Element | null = origin; element; element = element.parentElement) {
    // Inline formulas can overhang the line by a pixel without a scrollable area.
    if (!element.clientWidth || element.scrollWidth <= element.clientWidth) continue;
    const { overflowX } = getComputedStyle(element);
    if (overflowX !== 'visible' && overflowX !== 'clip' && overflowX !== 'hidden') return true;
  }
  return false;
}

function directionFor(dx: number, rtl: boolean): Direction {
  return (rtl ? dx > 0 : dx < 0) ? 'next' : 'previous';
}

export function useRtlSwipe({ disabled, onNext, onPrevious }: SwipeActions) {
  const [state, setState] = useState(REST);
  const candidate = useRef<SwipeStart>();
  const latest = useRef({ disabled, onNext, onPrevious });
  latest.current = { disabled, onNext, onPrevious };
  const frame = useRef<number>();
  const exit = useRef<{ stage: HTMLElement; direction: Direction; timer: number }>();

  const stop = useCallback(() => {
    candidate.current = undefined;
    if (frame.current !== undefined) window.cancelAnimationFrame(frame.current);
    if (exit.current) window.clearTimeout(exit.current.timer);
    frame.current = undefined;
    exit.current = undefined;
  }, []);

  const cancel = useCallback(() => {
    stop();
    setState(REST);
  }, [stop]);

  useEffect(() => {
    if (disabled) { cancel(); return; }
    // A second finger can land outside the question stage.
    function cancelPinch(event: TouchEvent) {
      if (event.touches.length !== 1) cancel();
    }
    document.addEventListener('touchstart', cancelPinch, { capture: true, passive: true });
    return () => { document.removeEventListener('touchstart', cancelPinch, true); stop(); };
  }, [disabled, cancel, stop]);

  function actionFor(direction: Direction) {
    return direction === 'next' ? latest.current.onNext : latest.current.onPrevious;
  }

  function finishExit() {
    const leaving = exit.current;
    cancel();
    if (leaving && leaving.stage.isConnected && !latest.current.disabled && !blocked(leaving.stage)) {
      actionFor(leaving.direction)?.();
    }
  }

  const onTouchStart: TouchEventHandler<HTMLElement> = ({ currentTarget, target, touches }) => {
    if (exit.current) return;
    cancel();
    if (disabled || touches.length !== 1 || !(target instanceof Element) ||
        target.closest(INTERACTIVE) || hasHorizontalOverflow(target) || blocked(currentTarget)) return;
    const touch = touches[0];
    const dir = getComputedStyle(currentTarget).direction || currentTarget.closest('[dir]')?.getAttribute('dir');
    candidate.current = { stage: currentTarget, id: touch.identifier, x: touch.clientX, y: touch.clientY,
      rtl: dir === 'rtl', locked: false, above: false };
  };

  const onTouchMove: TouchEventHandler<HTMLElement> = ({ touches, currentTarget }) => {
    const start = candidate.current;
    if (!start) return;
    if (disabled || touches.length !== 1 || touches[0].identifier !== start.id || blocked(currentTarget)) {
      cancel();
      return;
    }
    const dx = touches[0].clientX - start.x;
    const dy = touches[0].clientY - start.y;
    if (!start.locked) {
      if (Math.abs(dy) >= INTENT && Math.abs(dy) >= Math.abs(dx)) { cancel(); return; }
      if (Math.abs(dx) < INTENT || !horizontal(dx, dy)) return;
      start.locked = true;
    }
    const commitDirection = directionFor(dx, start.rtl);
    const hasNeighbor = !!actionFor(commitDirection);
    const willCommit = hasNeighbor && Math.abs(dx) >= THRESHOLD;
    if (willCommit !== start.above) haptics('swipeTick');
    start.above = willCommit;
    if (frame.current !== undefined) window.cancelAnimationFrame(frame.current);
    frame.current = window.requestAnimationFrame(() => {
      frame.current = undefined;
      setState({ dragOffsetX: reduceMotion() ? 0 : dx * (hasNeighbor ? 1 : 0.35),
        isDragging: true, willCommit, commitDirection, leaving: false });
    });
  };

  const onTouchEnd: TouchEventHandler<HTMLElement> = ({ currentTarget, changedTouches, touches }) => {
    const start = candidate.current;
    if (!start) return;
    cancel();
    if (disabled || start.stage !== currentTarget || touches.length !== 0 || blocked(currentTarget)) return;
    const touch = Array.from(changedTouches).find(({ identifier }) => identifier === start.id);
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const direction = directionFor(dx, start.rtl);
    const action = actionFor(direction);
    if (Math.abs(dx) < THRESHOLD || !horizontal(dx, dy) || !action) return;
    if (!start.above) haptics('swipeTick');
    const width = currentTarget.getBoundingClientRect().width;
    if (!start.locked || reduceMotion() || !width) { action(); return; }
    const duration = getComputedStyle(currentTarget).getPropertyValue('--dur-normal').trim();
    const milliseconds = (parseFloat(duration) || 0) * (duration.endsWith('ms') ? 1 : 1000);
    exit.current = { stage: currentTarget, direction, timer: window.setTimeout(finishExit, milliseconds + 50) };
    setState({ dragOffsetX: Math.sign(dx) * width, isDragging: false, willCommit: true, commitDirection: direction, leaving: true });
  };

  const onTransitionEnd: TransitionEventHandler<HTMLElement> = (event) => {
    if (exit.current && event.target === event.currentTarget && event.propertyName === 'transform') finishExit();
  };

  return { ...state, handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: cancel, onTransitionEnd } };
}
