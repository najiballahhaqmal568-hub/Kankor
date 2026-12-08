import { createContext, useCallback, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import ModalSheet from './ModalSheet';

interface ConfirmOptions {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  variant?: 'default' | 'destructive';
}

export default function ConfirmSheet({
  title, description, confirmLabel, variant = 'default', returnFocus, onResult,
}: ConfirmOptions & { returnFocus: HTMLElement | null; onResult: (confirmed: boolean) => void }) {
  const { t } = useI18n();
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <ModalSheet className="confirm-sheet" role="alertdialog" titleId={id} descriptionId={`${id}-description`}
      initialFocus={cancel} returnFocus={returnFocus} onDismiss={() => onResult(false)}>
      {(close) => (
        <div className="confirm-sheet-content stack">
          <div className="sheet-handle" aria-hidden="true" />
          <h2 id={id}>{title}</h2>
          <p id={`${id}-description`}>{description}</p>
          <div className="confirm-sheet-actions">
            <button type="button" className="btn" ref={cancel} onClick={() => close()}>
              {t('common.cancel')}
            </button>
            <button type="button" className={`btn ${variant === 'destructive' ? 'btn-destructive' : 'btn-primary'}`}
              onClick={() => close(() => onResult(true))}>
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </ModalSheet>
  );
}

interface PendingConfirmation {
  options: ConfirmOptions;
  returnFocus: HTMLElement | null;
  resolve: (confirmed: boolean) => void;
}

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

export function useConfirmSheet() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('ConfirmSheetProvider is required.');
  return confirm;
}

export function ConfirmSheetProvider({ children }: { children: ReactNode }) {
  const { key } = useLocation();
  const activeRoute = useRef<string>();
  const pending = useRef<PendingConfirmation>();
  const [request, setRequest] = useState<PendingConfirmation>();

  useLayoutEffect(() => {
    activeRoute.current = key;
    return () => {
      activeRoute.current = undefined;
      pending.current?.resolve(false);
      pending.current = undefined;
      setRequest(undefined);
    };
  }, [key]);

  const ask = useCallback((options: ConfirmOptions): Promise<boolean> => {
    if (activeRoute.current !== key || pending.current) return Promise.resolve(false);
    return new Promise((resolve) => {
      const active = document.activeElement;
      const next = { options, returnFocus: active instanceof HTMLElement ? active : null, resolve };
      pending.current = next;
      setRequest(next);
    });
  }, [key]);

  function finish(confirmed: boolean) {
    const current = pending.current;
    pending.current = undefined;
    setRequest(undefined);
    current?.resolve(confirmed);
  }

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {request && <ConfirmSheet {...request.options} returnFocus={request.returnFocus} onResult={finish} />}
    </ConfirmContext.Provider>
  );
}
