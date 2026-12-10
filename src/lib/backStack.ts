import { createContext, useContext, useLayoutEffect, useRef } from 'react';

const EXIT_WINDOW_MS = 2000;

export type BackResult = 'handled' | 'allowExit';
type Handler = () => void;
type Layer = 'overlay' | 'exam';

interface BackRoute {
  pathname: string;
  back?: Handler;
  home: Handler;
}

export function createBackStack(showExitHint: (visible: boolean) => void, now = Date.now) {
  const handlers: Record<Layer, Map<symbol, Handler>> = { overlay: new Map(), exam: new Map() };
  let exitUntil: number | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;

  function resetExit() {
    if (exitUntil === undefined) return;
    clearTimeout(timeout);
    exitUntil = undefined;
    showExitHint(false);
  }

  return {
    register(layer: Layer, handler: Handler) {
      const key = Symbol(layer);
      handlers[layer].set(key, handler);
      return () => { handlers[layer].delete(key); };
    },
    resetExit,
    handle(route: BackRoute): BackResult {
      let top: Handler | undefined;
      for (const handler of handlers.overlay.values()) top = handler;
      if (!top) for (const handler of handlers.exam.values()) top = handler;
      if (top) {
        resetExit();
        top();
      } else if (route.pathname !== '/') {
        resetExit();
        (route.back ?? route.home)();
      } else {
        const time = now();
        if (exitUntil !== undefined && time < exitUntil) {
          resetExit();
          return 'allowExit';
        }
        resetExit();
        exitUntil = time + EXIT_WINDOW_MS;
        showExitHint(true);
        timeout = setTimeout(resetExit, EXIT_WINDOW_MS);
      }
      return 'handled';
    },
  };
}

export const BackStackContext = createContext<ReturnType<typeof createBackStack> | null>(null);

export function useBackHandler(layer: Layer, handler: Handler, enabled = true) {
  const stack = useContext(BackStackContext);
  const latest = useRef(handler);
  useLayoutEffect(() => { latest.current = handler; }, [handler]);
  // Updating a callback must never reorder overlays already on screen.
  useLayoutEffect(() => {
    if (enabled) return stack?.register(layer, () => latest.current());
  }, [enabled, layer, stack]);
}
