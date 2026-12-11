import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import QuestionView from '../components/QuestionView';
import type { ConsensusRunReport, FactorySourceDefaults } from '../data/factorySchema';
import { faNum } from '../lib/format';
import FactoryQuarantine from './FactoryQuarantine';
import './devFactory.css';

interface BlindPrompt {
  itemCount: number;
  blindPromptText: string;
  parseWarnings: string[];
}

interface Publication {
  publishedCount: number;
  skippedDuplicates: number;
  totalPackCount: number;
  shardCount: number;
}

const formTextFields = [
  ['formId', 'شناسهٔ فورم'],
  ['formTitle', 'عنوان فورم'],
  ['examProvince', 'ولایت آزمون'],
  ['examRound', 'دور آزمون'],
] as const;

const reasonLabels: Readonly<Record<string, string>> = {
  blind_answer_disagreement: 'اختلاف بین چت اول و داور کور',
  form_key_conflict: 'تضاد کلید فورم با پاسخ مبتنی بر کتاب مکتب',
  invalid_form_key_index: 'اندیس کلید فورم معتبر نیست',
  invalid_textbook_grade: 'صنف کتاب درسی معتبر نیست',
  pass1_confidence_not_high: 'اعتماد پاس اول بالا نیست',
  pass2_confidence_not_high: 'اعتماد داور کور بالا نیست',
  pass1_textbook_evidence_missing: 'نقل‌قول یا صفحهٔ کتاب در پاس اول کافی نیست',
  pass2_textbook_evidence_missing: 'نقل‌قول یا صفحهٔ کتاب در پاس دوم کافی نیست',
  duplicate_pass2_id: 'شناسه در پاس دوم تکراری است',
  missing_pass2: 'پاسخ داور کور برای این سؤال موجود نیست',
  invalid_pass2_record: 'ساختار پاسخ داور کور معتبر نیست',
  pass2_flagged_ambiguity_or_flaw: 'داور کور ابهام یا عیب سؤال را گزارش کرد',
  double_blind_disabled: 'برای این بچ اجماع سه‌گانه لازم است',
  sanity_stem_short_or_placeholder: 'متن سؤال کوتاه یا دارای جای‌نگهدار است',
  sanity_unbalanced_stem_parentheses: 'قوس‌های متن سؤال متوازن نیستند',
  sanity_inline_answer_annotation: 'نشانهٔ کلید یا پاسخ در متن سؤال یا گزینه‌ها آمده است',
};

function reasonLabel(reason: string): string {
  const duplicate = /^sanity_duplicate_options_(\d+)_(\d+)$/.exec(reason);
  if (duplicate) return `متن گزینه‌های ${faNum(duplicate[1])} و ${faNum(duplicate[2])} تکراری یا بسیار مشابه است`;
  const option = /^sanity_option_(\d+)_(short_or_placeholder|unbalanced_parentheses|explanation)$/.exec(reason);
  if (option) {
    const issues = {
      short_or_placeholder: 'متن کوتاه یا دارای جای‌نگهدار است',
      unbalanced_parentheses: 'قوس‌های متن متوازن نیستند',
      explanation: 'توضیح پاسخ خالی یا ناسازگار است',
    } as const;
    return `گزینهٔ ${faNum(option[1])} — ${issues[option[2] as keyof typeof issues]}`;
  }
  return Object.prototype.hasOwnProperty.call(reasonLabels, reason) ? reasonLabels[reason] : reason;
}

async function factoryRequest<T>(
  operation: 'blind' | 'verify' | 'publish' | 'reports' | 'triage' | 'resolve' | 'publish-reviewed', body?: object,
): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}__factory/${operation}`, body ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  } : undefined);
  const result = await response.json().catch(() => undefined);
  if (!response.ok || !result) {
    throw new Error(result?.error ?? 'پاسخ سرور کارخانه خوانده نشد.');
  }
  return result;
}

function GeminiInput({ label, value, disabled, onChange, onError }: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onError: (message: string) => void;
}) {
  const id = useId();
  const fileVersion = useRef(0);

  useEffect(() => {
    if (disabled) fileVersion.current++;
  }, [disabled]);

  function readFile(file: File | undefined) {
    if (!file || disabled) return;
    if (file.size > 8 * 1024 * 1024) {
      onError('فایل ورودی بیش از حد بزرگ است.');
      return;
    }
    const version = ++fileVersion.current;
    void file.text().then((text) => {
      if (fileVersion.current === version) onChange(text);
    }).catch(() => {
      if (fileVersion.current === version) onError('خواندن فایل ممکن نشد.');
    });
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    readFile(event.currentTarget.files?.[0]);
    event.currentTarget.value = '';
  }

  function dropFile(event: DragEvent) {
    event.preventDefault();
    readFile(event.dataTransfer.files[0]);
  }

  return (
    <div className="stack factory-input" onDragOver={(event) => {
      if (event.dataTransfer.types.includes('Files')) event.preventDefault();
    }} onDrop={dropFile}>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} dir="ltr" spellCheck={false} rows={6} value={value}
        disabled={disabled} onChange={(event) => {
          fileVersion.current++;
          onChange(event.target.value);
        }} />
      <label className="factory-file small muted">
        فایل JSON یا متن را اینجا رها کنید یا از دستگاه برگزینید.
        <input type="file" accept=".json,.txt,.md,application/json,text/plain,text/markdown"
          disabled={disabled} onChange={chooseFile} />
      </label>
    </div>
  );
}

function Reasons({ reasons }: { reasons: readonly string[] }) {
  return <ul>{reasons.map((reason, index) => <li key={index}>{reasonLabel(reason)}</li>)}</ul>;
}

export default function DevFactory() {
  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [sourceDefaults, setSourceDefaults] = useState<FactorySourceDefaults>({});
  const [allowDoubleBlind, setAllowDoubleBlind] = useState(true);
  const [blind, setBlind] = useState<BlindPrompt>();
  const [report, setReport] = useState<ConsensusRunReport>();
  const [publication, setPublication] = useState<Publication>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);
  const prompt = useRef<HTMLTextAreaElement>(null);

  function resetResult() {
    setReport(undefined);
    setPublication(undefined);
    setError('');
    setMessage('');
  }

  function updateSourceDefaults(patch: FactorySourceDefaults) {
    setSourceDefaults((previous) => ({ ...previous, ...patch }));
    resetResult();
  }

  async function run(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    setError('');
    setMessage('');
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'انجام درخواست ممکن نشد.');
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  function createBlindPrompt() {
    resetResult();
    void run(async () => {
      setBlind(await factoryRequest<BlindPrompt>('blind', { pass1RawText: pass1 }));
    });
  }

  async function copyPrompt() {
    if (!blind) return;
    try {
      await navigator.clipboard.writeText(blind.blindPromptText);
      setMessage('پرامپت آزمون کور کپی شد.');
    } catch {
      prompt.current?.focus();
      prompt.current?.select();
      setMessage('متن آزمون کور انتخاب شد. آن را کپی کنید.');
    }
  }

  function verify() {
    setReport(undefined);
    setPublication(undefined);
    void run(async () => {
      const result = await factoryRequest<ConsensusRunReport>('verify', {
        pass1RawText: pass1, pass2RawText: pass2, sourceLabel: sourceLabel.trim(), allowDoubleBlind,
        ...sourceDefaults,
      });
      setReport(result);
      setMessage('داوری انجام شد و گزارش ذخیره شد.');
    });
  }

  function publish() {
    if (!report?.summary.autoVerified) return;
    void run(async () => {
      const result = await factoryRequest<Publication>('publish', { reportFile: `${report.batchId}.json` });
      setPublication(result);
      setMessage(`${faNum(result.publishedCount)} سؤال منتشر شد. ${faNum(result.skippedDuplicates)} تکراری کنار گذاشته شد.`);
    });
  }

  return (
    <div className="stack factory-console" dir="rtl" lang="fa-AF" aria-busy={pending}>
      <h1 className="page-title">کارخانه خودکار سؤالات</h1>
      <section className="card stack" aria-labelledby="factory-pass-one">
        <h2 id="factory-pass-one">مرحله ۱ — خروجی چت اول Gemini</h2>
        <label className="stack">
          عنوان منبع (اختیاری)
          <input value={sourceLabel} placeholder="رهنمون ۱۴۰۴ — تاریخ" disabled={pending}
            onChange={(event) => { setSourceLabel(event.target.value); resetResult(); }} />
        </label>
        <details className="factory-details">
          <summary>پیش‌فرض‌های منبع برای این بچ</summary>
          <div className="stack">
            <label className="stack">
              نوع منبع
              <select value={sourceDefaults.sourceType ?? ''} disabled={pending} onChange={(event) => {
                const value = event.currentTarget.value;
                updateSourceDefaults({ sourceType: value === 'bank' || value === 'kankor_form' ? value : undefined });
              }}>
                <option value="">از رکوردهای پاس اول</option>
                <option value="bank">بانک سؤالات</option>
                <option value="kankor_form">فورم اصلی کانکور</option>
              </select>
            </label>
            {formTextFields.map(([field, label]) => (
              <label className="stack" key={field}>
                {label}
                <input dir={field === 'formId' ? 'ltr' : undefined} disabled={pending}
                  value={sourceDefaults[field] ?? ''} onChange={(event) => {
                    const value = event.currentTarget.value;
                    updateSourceDefaults({ [field]: value.trim() ? value : undefined });
                  }} />
              </label>
            ))}
            <label className="stack">
              سال هجری خورشیدی آزمون
              <input type="number" min={1380} max={1450} dir="ltr" disabled={pending}
                value={sourceDefaults.examYear ?? ''} onChange={(event) => updateSourceDefaults({
                  examYear: event.currentTarget.value === '' ? undefined : event.currentTarget.valueAsNumber,
                })} />
            </label>
          </div>
        </details>
        <GeminiInput label="خروجی چت اول (پاس ۱)" value={pass1} disabled={pending}
          onChange={(value) => {
            setPass1(value);
            setPass2('');
            setBlind(undefined);
            resetResult();
          }} onError={setError} />
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={createBlindPrompt} disabled={pending || !pass1.trim()}>
            ساخت آزمون کور برای چت دوم
          </button>
        </div>
        {blind && (
          <div className="stack">
            <p role="status">{faNum(blind.itemCount)} سؤال برای آزمون کور شناسایی شد.</p>
            {blind.parseWarnings.length > 0 && <Reasons reasons={blind.parseWarnings} />}
            {blind.itemCount > 0 && (
              <>
                <p>این متن را در یک چت جدید Gemini همراه با همان کتاب PDF بفرستید.</p>
                <textarea ref={prompt} aria-label="پرامپت آزمون کور" readOnly rows={5} value={blind.blindPromptText} />
                <div className="row">
                  <button type="button" className="btn" onClick={copyPrompt}>کپی پرامپت آزمون کور</button>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {!!blind?.itemCount && (
        <section className="card stack" aria-labelledby="factory-pass-two">
          <h2 id="factory-pass-two">مرحله ۲ — خروجی چت دوم Gemini</h2>
          <GeminiInput label="خروجی داور کور (پاس ۲)" value={pass2} disabled={pending}
            onChange={(value) => { setPass2(value); resetResult(); }} onError={setError} />
          <label className="factory-check">
            <input type="checkbox" checked={allowDoubleBlind} disabled={pending} onChange={(event) => {
              setAllowDoubleBlind(event.target.checked);
              resetResult();
            }} />
            داوری کورِ دوگانه برای سؤال بدون کلید چاپی مجاز باشد
          </label>
          <p className="small muted">با برداشتن علامت، فقط اجماع سه‌گانه پذیرفته می‌شود.</p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={verify} disabled={pending || !pass2.trim()}>
              اجرای داوری خودکار و قرنطینه
            </button>
          </div>
        </section>
      )}

      {report && (
        <section className="card stack" aria-labelledby="factory-results">
          <h2 id="factory-results">مرحله ۳ — نتیجه و انتشار</h2>
          <div className="factory-summary">
            <div className="factory-accepted">
              <strong>✓ تأیید خودکار <span>{faNum(report.summary.autoVerified)}</span></strong>
              <p className="small">اجماع سه‌گانه {faNum(report.summary.tripleConsensus)} · داوری کور {faNum(report.summary.doubleBlind)}</p>
            </div>
            <div className="factory-quarantined">
              <strong>قرنطینه‌شده <span>{faNum(report.summary.quarantined)}</span></strong>
            </div>
            <div>
              <strong>ردشده در گیت‌های فنی <span>{faNum(report.summary.gateRejected)}</span></strong>
            </div>
          </div>
          {report.autoVerifiedItems.length > 0 && (
            <details className="factory-details">
              <summary>پیش‌نمایش سؤالات تأییدشده و شاهدهای کتاب</summary>
              <div className="stack">
                {report.autoVerifiedItems.map(({ audit, ...question }) => (
                  <article key={question.id} className="card stack">
                    <QuestionView question={question} selected={audit.pass1_index} revealed />
                    <div className="stack">
                      <blockquote>پاس اول، صفحهٔ {faNum(audit.pass1_page)} · {audit.pass1_quote}</blockquote>
                      <blockquote>داور کور، صفحهٔ {faNum(audit.pass2_page ?? '')} · {audit.pass2_quote}</blockquote>
                    </div>
                  </article>
                ))}
              </div>
            </details>
          )}
          {report.quarantinedItems.length > 0 && (
            <details className="factory-details" open>
              <summary>سؤالات قرنطینه‌شده و دلیل مسدود شدن</summary>
              <div className="stack">
                {report.quarantinedItems.map(({ id, question, audit }) => (
                  <article key={id} className="card">
                    <strong>{question || id}</strong> <bdi className="small muted">{id}</bdi>
                    <Reasons reasons={audit.quarantine_reasons} />
                  </article>
                ))}
              </div>
            </details>
          )}
          {report.gateRejected.length > 0 && (
            <details className="factory-details">
              <summary>دلیل رد فنی</summary>
              <div className="stack">
                {report.gateRejected.map(({ index, id, reasons }) => (
                  <article key={index} className="card">
                    <strong>ردیف {faNum(index + 1)}</strong> {id && <bdi className="small muted">{id}</bdi>}
                    <Reasons reasons={reasons} />
                  </article>
                ))}
              </div>
            </details>
          )}
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={publish}
              disabled={pending || !report.summary.autoVerified || !!publication}>
              انتشار فقط سؤالات تأیید خودکار در بسته‌های آفلاین
            </button>
          </div>
          {publication && (
            <div className="row">
              <span>{faNum(publication.totalPackCount)} سؤال در {faNum(publication.shardCount)} بخش بسته</span>
              <Link className="btn" to="/settings#packs">مشاهدهٔ بسته‌های آفلاین</Link>
            </div>
          )}
        </section>
      )}
      <FactoryQuarantine request={factoryRequest} Reasons={Reasons} latestReport={report?.batchId} />
      {pending && <p role="status">در حال پردازش…</p>}
      {message && <p className="card" role="status">{message}</p>}
      {error && <p className="card factory-quarantined" role="alert">{error}</p>}
    </div>
  );
}
