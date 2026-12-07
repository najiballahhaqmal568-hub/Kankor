import type { computePlanProgress } from '../logic/planner';
import { faNum } from '../lib/format';

type Progress = ReturnType<typeof computePlanProgress>;
const statusCopy: Record<Progress['status'], string> = {
  on_track: 'روی برنامه هستید',
  slightly_behind: 'کمی عقب افتاده‌اید — آرام و پیوسته ادامه دهید',
  needs_replan: 'چند روز فاصله افتاده — بهتر است برنامه را بدون فشار دوباره تنظیم کنیم',
};

export default function PlanStatus({ progress }: { progress: Progress }) {
  return (
    <div className="plan-status">
      <p className={`chip plan-status-badge ${progress.status}`}>{statusCopy[progress.status]}</p>
      {progress.inactiveDays >= 2 && (
        <p className="small muted">
          {faNum(progress.inactiveDays)} روز است که کاری ثبت نشده. اگر آماده‌ای، با یک کار کوتاه دوباره شروع کن.
        </p>
      )}
    </div>
  );
}
