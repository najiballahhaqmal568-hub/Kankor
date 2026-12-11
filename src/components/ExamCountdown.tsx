import { memo, useEffect, useId, useRef, useState } from 'react';
import { nextExamMilestone } from '../lib/examMilestones';
import { faDuration, faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { getExamTimerHidden, saveExamTimerHidden } from '../lib/settings';

const secondsLeft = (deadline: number) => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

export default memo(function ExamCountdown({ attemptId, deadline, durationSec, onExpire }: {
  attemptId: string;
  deadline: number;
  durationSec: number;
  onExpire: () => void;
}) {
  const { lang, t } = useI18n();
  const descriptionId = useId();
  const [remaining, setRemaining] = useState(() => secondsLeft(deadline));
  const [hidden, setHidden] = useState(getExamTimerHidden);
  const hiddenRef = useRef(hidden);
  const [reminder, setReminder] = useState<number>();
  const expiration = useRef(onExpire);
  useEffect(() => { expiration.current = onExpire; }, [onExpire]);

  useEffect(() => {
    let previous = secondsLeft(deadline) + 1;
    let dismiss: number | undefined;
    let expired = false;

    const tick = () => {
      if (expired) return;
      const seconds = secondsLeft(deadline);
      setRemaining(seconds);
      if (document.visibilityState !== 'hidden') {
        if (hiddenRef.current && seconds > 60) {
          const threshold = nextExamMilestone(attemptId, durationSec, previous, seconds);
          if (threshold !== undefined) {
            setReminder(threshold / 60);
            window.clearTimeout(dismiss);
            dismiss = window.setTimeout(() => setReminder(undefined), 5000);
          }
        }
        previous = seconds;
      }
      if (seconds === 0) {
        expired = true;
        window.clearInterval(id);
        expiration.current();
      }
    };
    const id = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    tick();
    return () => {
      window.clearInterval(id);
      window.clearTimeout(dismiss);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [attemptId, deadline, durationSec]);

  const urgent = remaining <= 60;
  const concealed = hidden && !urgent;
  const timer = faDuration(remaining, lang, 'clock');

  function toggle() {
    const next = !hiddenRef.current;
    hiddenRef.current = next;
    setHidden(next);
    saveExamTimerHidden(next);
    if (!next) setReminder(undefined);
  }

  return (
    <>
      <button type="button" className={`exam-timer${urgent ? ' warning' : ''}`}
        aria-label={t('runner.timerToggle')} aria-pressed={hidden} aria-describedby={descriptionId} onClick={toggle}>
        {concealed ? (
          <span id={descriptionId} className="exam-timer-hidden">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            {t('runner.timeHidden')}
          </span>
        ) : <bdi className="num-tabular" dir="ltr" id={descriptionId} aria-label={t('runner.timeRemaining', { time: timer })}>{timer}</bdi>}
      </button>
      <div className="exam-timer-reminder num-tabular" role="status">
        {concealed && reminder !== undefined ? t('runner.timeMilestone', { minutes: faNum(reminder) }) : ''}
      </div>
    </>
  );
});
