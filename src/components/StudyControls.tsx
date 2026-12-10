import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import ScaleProgress from './ScaleProgress';
import ReadingSize from './ReadingSize';

export function useStudyStart(questionId: string | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  const hasOpenedQuestion = useRef(false);
  const returnToReadingStart = useRef(false);
  const focusedControl = useRef<HTMLElement | null>(null);
  const [direction, setDirection] = useState<'next' | 'previous'>();

  const turn = useCallback((delta: number) => {
    const bar = ref.current?.querySelector('.study-bar');
    const question = questionRef.current;
    returnToReadingStart.current = !!bar && !!question
      && question.getBoundingClientRect().top < bar.getBoundingClientRect().bottom;
    const active = document.activeElement;
    focusedControl.current = active instanceof HTMLElement && !!ref.current?.contains(active)
      && !active.closest('dialog') ? active : null;
    setDirection(delta > 0 ? 'next' : 'previous');
  }, []);

  useLayoutEffect(() => {
    if (!questionId) {
      setDirection(undefined);
      hasOpenedQuestion.current = false;
      return;
    }
    if (!hasOpenedQuestion.current || returnToReadingStart.current) {
      ref.current?.scrollIntoView?.({ block: 'start' });
    }
    hasOpenedQuestion.current = true;
    returnToReadingStart.current = false;
    const previousFocus = focusedControl.current;
    const active = document.activeElement;
    if (previousFocus && (active === document.body || (active === previousFocus && previousFocus.matches(':disabled')))) {
      questionRef.current?.focus({ preventScroll: true });
    }
    focusedControl.current = null;
  }, [questionId]);
  return { ref, questionRef, direction, turn };
}

export function StudyBar({ index, total, completed, exit, end, exam = false }: {
  index: number;
  total: number;
  completed: number;
  exit: ReactNode;
  end: ReactNode;
  exam?: boolean;
}) {
  const { t } = useI18n();
  const current = faNum(index + 1);
  const count = faNum(total);
  return (
    <div className="study-bar" data-exam={exam || undefined}>
      <ScaleProgress className="study-progress" value={completed} max={total} label={t('study.progress')} />
      <div className="study-bar-inner">
        <div>{exit}</div>
        <div className="study-position">
          <span className="study-counter num-tabular" aria-label={t('common.position', { current, total: count })}>
            <bdi>{current} / {count}</bdi>
          </span>
          <ReadingSize compact />
        </div>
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
      if (target?.closest('dialog[open], input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;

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
