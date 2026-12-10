import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

const AnnounceContext = createContext<(text: string) => void>(() => undefined);

export default function LiveAnnouncer({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState({ text: '', id: 0 });
  const announce = useCallback((text: string) => setMessage((previous) => ({ text, id: previous.id + 1 })), []);
  return <AnnounceContext.Provider value={announce}>
    {children}
    <div className="sr-only" aria-live="polite" aria-atomic="true" data-study-announcer>
      <span key={message.id}>{message.text}</span>
    </div>
  </AnnounceContext.Provider>;
}

export function useAnnouncer() {
  return useContext(AnnounceContext);
}

export function useAnnouncement(message: string | undefined, context?: string) {
  const announce = useAnnouncer();
  const last = useRef<{ message: string; context?: string }>();
  useEffect(() => {
    if (!message || (last.current?.message === message && last.current.context === context)) return;
    last.current = { message, context };
    announce(message);
  }, [announce, message, context]);
}
