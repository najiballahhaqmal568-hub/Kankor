import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

type CloseSheet = (afterClose?: () => void) => void;

export default function ModalSheet({
  className, role, titleId, descriptionId, initialFocus, returnFocus, onDismiss, shortcut, children,
}: {
  className: string;
  role: 'dialog' | 'alertdialog';
  titleId: string;
  descriptionId?: string;
  initialFocus: RefObject<HTMLButtonElement>;
  returnFocus: HTMLElement | null;
  onDismiss: () => void;
  shortcut?: string;
  children: (close: CloseSheet) => ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pendingClose = useRef<() => void>();
  const [closing, setClosing] = useState(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    initialFocus.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      returnFocus?.focus({ preventScroll: true });
    };
  }, [initialFocus, returnFocus]);

  function close(afterClose = onDismiss) {
    if (pendingClose.current) return;
    pendingClose.current = afterClose;
    setClosing(true);
  }

  useLayoutEffect(() => {
    if (!closing) return;
    let mounted = true;
    const finish = () => {
      if (mounted) pendingClose.current?.();
    };
    // Keep the modal and its focus trap active through the slide out.
    const slide = dialogRef.current?.getAnimations?.().find((animation) =>
      'transitionProperty' in animation && animation.transitionProperty === 'transform');
    if (slide) void slide.finished.then(finish, finish);
    else finish();
    return () => { mounted = false; };
  }, [closing]);

  return (
    <dialog
      ref={dialogRef}
      className={`modal-sheet ${className}`}
      role={role}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-modal="true"
      data-android-back-dialog
      data-closing={closing || undefined}
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' || event.key.toLowerCase() === shortcut) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      {children(close)}
    </dialog>
  );
}
