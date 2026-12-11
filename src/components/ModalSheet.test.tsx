// @vitest-environment jsdom
import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ModalSheet from './ModalSheet';

let host: HTMLDivElement;
let root: Root;

function TestSheet() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={trigger} id="trigger" onClick={() => setOpen(true)}>Open</button>
    {open && <ModalSheet className="test-sheet" role="dialog" titleId="title" initialFocus={closeButton}
      returnFocus={trigger.current} onDismiss={() => setOpen(false)}>
      {(close) => <>
        <h2 id="title">Sheet</h2>
        <div id="scroll"><span id="body">Long list</span></div>
        <button ref={closeButton} onClick={() => close()}>Close</button>
      </>}
    </ModalSheet>}
  </>;
}

function pointer(target: Element, type: string, y: number, x = 20) {
  target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }), {
    pointerId: 1, pointerType: 'mouse', isPrimary: true,
  }));
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<TestSheet />));
  await act(async () => host.querySelector<HTMLButtonElement>('#trigger')!.click());
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('tracks a downward grabber drag, fades the backdrop, dismisses at 88px, and restores focus', async () => {
  const sheet = host.querySelector('dialog')!;
  const grabber = sheet.querySelector('.modal-sheet-grabber')!;
  pointer(grabber, 'pointerdown', 20);
  pointer(grabber, 'pointermove', 108);
  expect(sheet.style.getPropertyValue('--sheet-drag-y')).toBe('88px');
  expect(Number(sheet.style.getPropertyValue('--sheet-backdrop-opacity'))).toBeLessThan(1);
  await act(async () => pointer(sheet, 'pointerup', 108));
  expect(host.querySelector('dialog')).toBeNull();
  expect(document.activeElement).toBe(host.querySelector('#trigger'));
});

it('springs back after a short drag without dismissing or moving focus', async () => {
  const sheet = host.querySelector('dialog')!;
  const body = sheet.querySelector('#body')!;
  pointer(body, 'pointerdown', 20);
  pointer(body, 'pointermove', 45);
  expect(sheet.dataset.sheetDragging).toBe('true');
  await act(async () => pointer(sheet, 'pointerup', 45));
  expect(sheet.open).toBe(true);
  expect(sheet.style.getPropertyValue('--sheet-drag-y')).toBe('');
  expect(sheet.dataset.sheetDragging).toBeUndefined();
  expect(document.activeElement).toBe(sheet.querySelector('button'));
});

it('leaves nested scrolled content and upward gestures alone', async () => {
  const sheet = host.querySelector('dialog')!;
  const scroll = sheet.querySelector('#scroll')!;
  const body = sheet.querySelector('#body')!;
  scroll.scrollTop = 42;
  pointer(body, 'pointerdown', 20);
  pointer(body, 'pointermove', 140);
  await act(async () => pointer(body, 'pointerup', 140));
  expect(sheet.dataset.sheetDragging).toBeUndefined();
  expect(scroll.scrollTop).toBe(42);
  scroll.scrollTop = 0;
  pointer(body, 'pointerdown', 140);
  pointer(body, 'pointermove', 20);
  pointer(body, 'pointermove', 260);
  await act(async () => pointer(body, 'pointerup', 260));
  expect(sheet.open).toBe(true);
});
