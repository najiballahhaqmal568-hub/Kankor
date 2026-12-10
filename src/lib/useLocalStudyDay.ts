import { useEffect, useState } from 'react';
import { localStudyDate } from './dailyGoal';

export function useLocalStudyDay(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const current = new Date();
      setNow((prior) => localStudyDate(prior) === localStudyDate(current.getTime()) ? prior : current.getTime());
      const midnight = new Date(current);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(refresh, midnight.getTime() - current.getTime());
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return now;
}
