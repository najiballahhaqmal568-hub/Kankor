import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { applyFontSize, getFontSize, type FontSize } from '../lib/settings';
import { applyTheme, getTheme, subscribeTheme, type Theme } from '../lib/theme';
import { BackupValidationError, exportProgressBackup, importProgressBackup } from '../db/backup';
import { db } from '../db/db';
import { clearPlannerData } from '../db/planner';
import { clearPlanDraft } from '../lib/planDraft';
import { BANK_VERSION } from '../data/bank';
import { faNum } from '../lib/format';

const FONT_OPTIONS: { value: FontSize; label: string }[] = [
  { value: 'small', label: 'کوچک' },
  { value: 'normal', label: 'عادی' },
  { value: 'large', label: 'بزرگ' },
];

export default function Settings() {
  const [theme, setTheme] = useState<Theme>(getTheme);
  const [font, setFont] = useState<FontSize>(getFontSize);

  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => subscribeTheme(setTheme), []);

  const changeFont = (size: FontSize) => {
    applyFontSize(size);
    setFont(size);
  };

  const runProgressAction = async (
    action: () => Promise<void>,
    success: string,
    failure: string,
  ) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      await action();
      setFeedback({ ok: true, message: success });
    } catch (error) {
      setFeedback({ ok: false, message: error instanceof BackupValidationError ? error.message : failure });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const downloadBackup = () => runProgressAction(async () => {
    const backup = await exportProgressBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = `kankor-backup-${new Date(backup.exportedAt).toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }, 'نسخهٔ پشتیبان آمادهٔ دانلود شد.', 'ساخت یا دانلود نسخهٔ پشتیبان ممکن نشد.');

  const restoreBackup = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || busyRef.current) return;
    if (!confirm('با بازیابی این فایل، تمام سابقهٔ آزمون‌ها، کارت‌های مرور و برنامهٔ مطالعهٔ فعلی شما جایگزین می‌شود. آیا مطمئن هستید؟')) return;
    void runProgressAction(async () => {
      await importProgressBackup(await file.text());
      clearPlanDraft();
    }, 'پیشرفت شما از نسخهٔ پشتیبان بازیابی شد.', 'خواندن یا بازیابی فایل پشتیبان ممکن نشد.');
  };

  const clearProgress = () => {
    if (busyRef.current || !confirm('تمام پیشرفت شما (کارنامه‌ها، صف مرور و برنامهٔ مطالعه) پاک شود؟ این کار برگشت‌ناپذیر است.')) return;
    void runProgressAction(async () => {
      await db.transaction('rw', [db.attempts, db.answers, db.srsCards, db.activeExam, db.commitments, db.planTasks], async () => {
        await db.attempts.clear();
        await db.answers.clear();
        await db.srsCards.clear();
        await db.activeExam.clear();
        await clearPlannerData();
      });
      clearPlanDraft();
    }, 'پیشرفت پاک شد.', 'پاک‌کردن پیشرفت ممکن نشد.');
  };

  return (
    <div className="stack">
      <h1 className="page-title">تنظیمات</h1>

      <div className="card">
        <h3>ظاهر</h3>
        <div className="row spread">
          <span>تم</span>
          <div className="filter-group">
            <button
              className={`chip chip-btn ${theme === 'dark' ? 'active' : ''}`}
              onClick={() => applyTheme('dark')}
            >
              🌙 تاریک
            </button>
            <button
              className={`chip chip-btn ${theme === 'light' ? 'active' : ''}`}
              onClick={() => applyTheme('light')}
            >
              ☀️ روشن
            </button>
          </div>
        </div>
        <div className="row spread" style={{ marginTop: 'var(--space-3)' }}>
          <span>اندازه فونت</span>
          <div className="filter-group">
            {FONT_OPTIONS.map((f) => (
              <button
                key={f.value}
                className={`chip chip-btn ${font === f.value ? 'active' : ''}`}
                onClick={() => changeFont(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card stack">
        <h3>پشتیبان‌گیری و بازیابی</h3>
        <button className="btn" onClick={downloadBackup} disabled={busy}>
          دانلود نسخه پشتیبان (JSON)
        </button>
        <label className="stack">
          بازیابی از فایل پشتیبان
          <input type="file" accept=".json,application/json" onChange={restoreBackup} disabled={busy} />
        </label>
      </div>

      <div className="card">
        <h3>داده‌ها</h3>
        <p className="small muted">
          همه داده‌ها روی همین دستگاه و به‌صورت آفلاین ذخیره می‌شوند. بانک سؤالات همراه اپ است و
          نیازی به اینترنت ندارد.
        </p>
        <button className="btn" onClick={clearProgress} disabled={busy} style={{ borderColor: 'var(--wrong)' }}>
          🗑 پاک‌کردن پیشرفت من
        </button>
      </div>

      {feedback && <p className="card" role={feedback.ok ? 'status' : 'alert'}>{feedback.message}</p>}

      <div className="card">
        <h3>درباره</h3>
        <p className="small muted">
          اپ آمادگی کانکور افغانستان — فاز ۱ (MVP آفلاین).
          <br />
          نسخه بانک سؤالات: {faNum(BANK_VERSION)}
        </p>
      </div>
    </div>
  );
}
