import { useLayoutEffect, useRef, type RefObject } from 'react';

const INTERACTIVE = 'button, a[href], input, textarea, select, canvas, summary, label, video, audio, ' +
  '[contenteditable]:not([contenteditable="false"]), [role="button"], [role="slider"], [role="switch"]';

interface Drag {
  source: 'pointer' | 'touch';
  id: number;
  x: number;
  y: number;
  time: number;
  origin: Element;
  handle: boolean;
  anchored: boolean;
  height: number;
}

function atTop(origin: Element, sheet: HTMLDialogElement): boolean {
  for (let node: Element | null = origin; node; node = node.parentElement) {
    if (node.scrollTop > 0) return false;
    if (node === sheet) break;
  }
  return true;
}

export function useSheetDrag(ref: RefObject<HTMLDialogElement>, enabled: boolean, dismiss: () => void) {
  const latest = useRef(dismiss);
  latest.current = dismiss;

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || !enabled) return;
    const sheet = dialog;
    let drag: Drag | undefined;
    let pointerDraggedAt = -Infinity;

    function reset() {
      drag = undefined;
      delete sheet.dataset.sheetDragging;
      sheet.style.removeProperty('--sheet-drag-y');
      sheet.style.removeProperty('--sheet-backdrop-opacity');
    }

    function begin(source: Drag['source'], id: number, x: number, y: number, time: number, target: EventTarget | null) {
      if (drag || !(target instanceof Element) || target.closest('dialog') !== sheet || target.closest(INTERACTIVE)) return;
      const bounds = sheet.getBoundingClientRect();
      if (target === sheet && (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom)) return;
      const handle = !!target.closest('.modal-sheet-grabber, h2, [data-sheet-header]');
      if (!handle && !atTop(target, sheet)) return;
      drag = { source, id, x, y, time, origin: target, handle, anchored: false,
        height: bounds.height };
    }

    function move(x: number, y: number, event: Event) {
      if (!drag) return;
      const dx = x - drag.x;
      const dy = y - drag.y;
      if (!drag.anchored) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
        if (dy <= Math.abs(dx) * 1.4 || (!drag.handle && !atTop(drag.origin, sheet)) ||
            (drag.source === 'touch' && !event.cancelable)) { reset(); return; }
        drag.anchored = true;
        if (drag.source === 'pointer') sheet.setPointerCapture?.(drag.id);
      }
      if (event.cancelable) event.preventDefault();
      const offset = Math.max(0, dy);
      sheet.dataset.sheetDragging = 'true';
      sheet.style.setProperty('--sheet-drag-y', `${offset}px`);
      sheet.style.setProperty('--sheet-backdrop-opacity', String(Math.max(0.18, 1 - offset / Math.max(200, drag.height))));
    }

    function end(x: number, y: number, time: number) {
      const gesture = drag;
      if (!gesture) return;
      const dy = y - gesture.y;
      const fast = dy >= 32 && dy / Math.max(1, time - gesture.time) >= 0.65;
      if (gesture.anchored && gesture.source === 'pointer') pointerDraggedAt = time;
      if (gesture.anchored && dy > Math.abs(x - gesture.x) * 1.4 && (dy >= 88 || fast)) latest.current();
      reset();
    }

    function pointerDown(event: PointerEvent) {
      if (event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary) return;
      begin('pointer', event.pointerId, event.clientX, event.clientY, event.timeStamp, event.target);
    }
    function pointerMove(event: PointerEvent) {
      if (drag?.source === 'pointer' && drag.id === event.pointerId) move(event.clientX, event.clientY, event);
    }
    function pointerUp(event: PointerEvent) {
      if (drag?.source === 'pointer' && drag.id === event.pointerId) end(event.clientX, event.clientY, event.timeStamp);
    }
    function pointerCancel(event: PointerEvent) {
      if (drag?.source === 'pointer' && drag.id === event.pointerId) reset();
    }
    function touchStart(event: TouchEvent) {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      begin('touch', touch.identifier, touch.clientX, touch.clientY, event.timeStamp, event.target);
    }
    function touchMove(event: TouchEvent) {
      if (drag?.source !== 'touch') return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== drag.id) { reset(); return; }
      move(touch.clientX, touch.clientY, event);
    }
    function touchEnd(event: TouchEvent) {
      if (drag?.source !== 'touch') return;
      const touch = Array.from(event.changedTouches).find(({ identifier }) => identifier === drag?.id);
      if (touch) end(touch.clientX, touch.clientY, event.timeStamp);
      else reset();
    }
    function cancelPinch(event: TouchEvent) {
      if (drag?.source === 'touch' && event.touches.length > 1) reset();
    }
    function suppressDragClick(event: MouseEvent) {
      if (event.target === sheet && event.timeStamp - pointerDraggedAt < 250) {
        event.preventDefault();
        event.stopPropagation();
      }
    }

    sheet.addEventListener('pointerdown', pointerDown);
    sheet.addEventListener('pointermove', pointerMove);
    sheet.addEventListener('pointerup', pointerUp);
    sheet.addEventListener('pointercancel', pointerCancel);
    sheet.addEventListener('lostpointercapture', pointerCancel);
    sheet.addEventListener('touchstart', touchStart, { passive: true });
    sheet.addEventListener('touchmove', touchMove, { passive: false });
    sheet.addEventListener('touchend', touchEnd);
    sheet.addEventListener('touchcancel', reset);
    sheet.addEventListener('click', suppressDragClick, true);
    sheet.ownerDocument.addEventListener('touchstart', cancelPinch, { capture: true, passive: true });
    return () => {
      reset();
      sheet.removeEventListener('pointerdown', pointerDown);
      sheet.removeEventListener('pointermove', pointerMove);
      sheet.removeEventListener('pointerup', pointerUp);
      sheet.removeEventListener('pointercancel', pointerCancel);
      sheet.removeEventListener('lostpointercapture', pointerCancel);
      sheet.removeEventListener('touchstart', touchStart);
      sheet.removeEventListener('touchmove', touchMove);
      sheet.removeEventListener('touchend', touchEnd);
      sheet.removeEventListener('touchcancel', reset);
      sheet.removeEventListener('click', suppressDragClick, true);
      sheet.ownerDocument.removeEventListener('touchstart', cancelPinch, true);
    };
  }, [ref, enabled]);
}
