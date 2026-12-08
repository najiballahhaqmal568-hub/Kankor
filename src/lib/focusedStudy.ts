import { createContext, useContext, useLayoutEffect } from 'react';

export const FocusedStudyContext = createContext<((active: boolean) => void) | null>(null);

export function useFocusedStudy(active: boolean) {
  const setFocused = useContext(FocusedStudyContext);
  useLayoutEffect(() => {
    if (!active || !setFocused) return;
    setFocused(true);
    return () => setFocused(false);
  }, [active, setFocused]);
}
