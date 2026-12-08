import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import ScaleProgress from './ScaleProgress';

export function useStudyStart(questionId: string | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  const hadStudyFocus = useRef(false);
  const [direction, setDirection] = useState<'next' | 'previous'>();

  function turn(delta: number) {
    hadStudyFocus.current = !!ref.current?.contains(document.activeElement)
      && !document.activeElement?.closest('dialog');
    setDirection(delta > 0 ? 'next' : 'previous');
  }

  useLayoutEffect(() => {
    if (!questionId) {
      setDirection(undefined);
      hadStudyFocus.current = false;
      return;
    }
    ref.current?.scrollIntoView?.({ block: 'start' });
    if (hadStudyFocus.current && (document.activeElement === document.body || document.activeElement?.matches(':disabled'))) {
      questionRef.current?.focus({ preventScroll: true });
    }
    hadStudyFocus.current = false;
  }, [questionId]);
  return { ref, questionRef, direction, turn };
}

export function StudyBar({ index, total, completed, exit, end }: {
  index: number;
  total: number;
  completed: number;
  exit: ReactNode;
  end: ReactNode;
}) {
  const { t } = useI18n();
  const current = faNum(index + 1);
  const count = faNum(total);
  return (
    <div className="study-bar">
      <ScaleProgress className="study-progress" value={completed} max={total} label={t('study.progress')} />
      <div className="study-bar-inner">
        <div>{exit}</div>
        <span className="study-counter" aria-label={t('common.position', { current, total: count })}>
          <bdi>{current} / {count}</bdi>
        </span>
        <div>{end}</div>
      </div>
    </div>
  );
}

export function StudyDock({ children }: { children: ReactNode }) {
  return <div className="study-dock"><div className="study-dock-inner">{children}</div></div>;
}

export function useStudyShortcuts(active: boolean, actions: {
  answer: (index: number) => void;
  next: () => void;
  previous: () => void;
  flag: () => void;
  map?: () => void;
}) {
  useEffect(() => {
    if (!active) return;
    function handle(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      const target = event.target instanceof Element ? event.target : document.activeElement;
      if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;

      switch (event.key.toLowerCase()) {
        case '1': case '2': case '3': case '4':
          actions.answer(Number(event.key) - 1);
          break;
        case 'enter':
          if (target?.closest('button, a, summary')) return;
          actions.next();
          break;
        case 'arrowleft': actions.next(); break;
        case 'arrowright': actions.previous(); break;
        case 'f': actions.flag(); break;
        case 'm':
          if (!actions.map) return;
          actions.map();
          break;
        default: return;
      }
      event.preventDefault();
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [active, actions]);
}
