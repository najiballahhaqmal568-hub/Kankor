import { useEffect, useRef, useState, type ComponentType } from 'react';
import MathText from '../components/MathText';
import QuestionDiagram from '../components/QuestionDiagram';
import type { ConsensusRunReport, QuarantineAction, QuarantineDecisionInput, QuarantineTriage } from '../data/factorySchema';
import { faDate, faNum } from '../lib/format';

type TriageItem = QuarantineTriage['items'][number];
type Request = <T>(operation: 'reports' | 'triage' | 'resolve' | 'publish-reviewed', body?: object) => Promise<T>;

interface SavedReport {
  reportFile: string;
  summary: ConsensusRunReport['summary'];
}

const actionLabels: Record<QuarantineAction, string> = {
  'approve-pass1': 'تأیید پاسخ پاس اول',
  'approve-pass2': 'تأیید پاسخ پاس دوم',
  reject: 'رد سؤال',
};

function PassEvidence({ title, choice, reasoning, quote, page, problem }: {
  title: string; choice?: string; reasoning?: string; quote?: string; page?: string; problem?: string;
}) {
  return (
    <div className="card stack">
      <h3>{title}</h3>
      <p>{choice ?? 'پاسخ در دسترس نیست.'}</p>
      {reasoning && <p><MathText text={reasoning} /></p>}
      {quote && <blockquote>{page && <>صفحهٔ {faNum(page)} · </>}{quote}</blockquote>}
      {problem && <p className="small">{problem}</p>}
    </div>
  );
}

function ReviewItem({ item, busy, onSave, Reasons }: {
  item: TriageItem;
  busy: boolean;
  onSave: (decision: QuarantineDecisionInput) => void;
  Reasons: ComponentType<{ reasons: readonly string[] }>;
}) {
  const { candidate, audit, resolution } = item;
  const [action, setAction] = useState<QuarantineAction | ''>('');
  const [note, setNote] = useState('');
  const [edit, setEdit] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [explanation, setExplanation] = useState('');
  const [options, setOptions] = useState<NonNullable<QuarantineDecisionInput['options']>>([]);
  const changedAnswer = action === 'approve-pass2' && audit.pass2_index !== audit.pass1_index;
  const choice = (index: number | null) => index == null || !candidate?.options[index]
    ? undefined : `گزینهٔ ${faNum(index + 1)} · ${candidate.options[index].text}`;

  function choose(next: QuarantineAction | '') {
    setAction(next);
    setConfirmed(false);
    if (!candidate || next === 'reject' || !next) return;
    const correct = next === 'approve-pass2' ? audit.pass2_index : audit.pass1_index;
    const changed = correct !== audit.pass1_index;
    setEdit(changed);
    setExplanation(changed ? '' : candidate.explanation);
    setOptions(candidate.options.map(({ text, correct: wasCorrect, why_correct, why_wrong }, i) => ({
      text, explanation: wasCorrect === (i === correct) ? (wasCorrect ? why_correct : why_wrong) ?? '' : '',
    })));
  }

  return (
    <article className="card stack factory-review-item">
      <bdi className="small muted">{item.id}</bdi>
      {candidate?.diagram?.placement === 'above-stem' && <QuestionDiagram diagram={candidate.diagram} />}
      <h3><MathText text={candidate?.question ?? item.question ?? item.id} /></h3>
      {candidate?.diagram && candidate.diagram.placement !== 'above-stem' && <QuestionDiagram diagram={candidate.diagram} />}
      {candidate ? (
        <ol className="factory-review-options">
          {candidate.options.map(({ text }, i) => <li key={i}><MathText text={text} /></li>)}
        </ol>
      ) : <p>نسخهٔ اصلی سؤال در دسترس نیست. اینجا فقط می‌توانید آن را رد کنید.</p>}
      <div className="factory-review-evidence">
        <PassEvidence title="پاس اول" choice={choice(audit.pass1_index)} reasoning={candidate?.explanation}
          quote={audit.pass1_quote} page={audit.pass1_page} />
        <PassEvidence title="پاس دوم مستقل" choice={choice(audit.pass2_index)} reasoning={item.pass2Reasoning}
          quote={audit.pass2_quote} page={audit.pass2_page} problem={item.pass2Flaw} />
      </div>
      {audit.form_key_index !== null && <p>کلید چاپی · {choice(audit.form_key_index) ?? faNum(audit.form_key_index + 1)}</p>}
      <Reasons reasons={audit.quarantine_reasons} />
      {resolution && (
        <p className="small" role="status">
          {actionLabels[resolution.action]} · {faDate(Date.parse(resolution.resolvedAt))}
          {resolution.note && <> · {resolution.note}</>}
        </p>
      )}
      <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        if (!action || busy) return;
        onSave({
          id: item.id, action, note,
          ...(action !== 'reject' && edit ? { explanation, options } : {}),
          ...(action === 'approve-pass2' ? { confirmExplanation: confirmed } : {}),
        });
      }}>
        <label className="stack">
          تصمیم بازبین
          <select value={action} disabled={busy} onChange={(event) => {
            const value = event.currentTarget.value;
            if (value === 'approve-pass1' || value === 'approve-pass2' || value === 'reject' || value === '') choose(value);
          }}>
            <option value="">انتخاب تصمیم</option>
            <option value="approve-pass1" disabled={!candidate}>{actionLabels['approve-pass1']}</option>
            <option value="approve-pass2" disabled={!candidate || audit.pass2_index === null}>{actionLabels['approve-pass2']}</option>
            <option value="reject">{actionLabels.reject}</option>
          </select>
        </label>
        {action && action !== 'reject' && (
          <>
            {!changedAnswer && <label className="factory-check">
              <input type="checkbox" checked={edit} disabled={busy} onChange={(event) => {
                setEdit(event.currentTarget.checked);
                setConfirmed(false);
              }} />
              ویرایش گزینه‌ها و توضیح‌ها
            </label>}
            {edit && <>
              {changedAnswer && <p>با تغییر پاسخ درست، توضیح جمع‌بندی و دلیل هر گزینه را بازبینی کنید.</p>}
              <label className="stack">
                توضیح پاسخ درست
                <textarea required value={explanation} disabled={busy} rows={2}
                  onChange={(event) => { setExplanation(event.target.value); setConfirmed(false); }} />
              </label>
              {options.map((option, index) => (
                <fieldset className="factory-review-edit stack" key={index}>
                  <legend>گزینهٔ {faNum(index + 1)}</legend>
                  <label className="stack">متن گزینه
                    <input required value={option.text} disabled={busy} onChange={(event) => {
                      const text = event.target.value;
                      setOptions((previous) => previous.map((entry, i) => i === index ? { ...entry, text } : entry));
                      setConfirmed(false);
                    }} />
                  </label>
                  <label className="stack">دلیل
                    <textarea required value={option.explanation} disabled={busy} rows={2} onChange={(event) => {
                      const updated = event.target.value;
                      setOptions((previous) => previous.map((entry, i) => i === index ? { ...entry, explanation: updated } : entry));
                      setConfirmed(false);
                    }} />
                  </label>
                </fieldset>
              ))}
            </>}
            {action === 'approve-pass2' && (
              <label className="factory-check">
                <input type="checkbox" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)} />
                هم‌خوانی توضیح جمع‌بندی و دلیل گزینه‌ها را با پاسخ پاس دوم بررسی کردم.
              </label>
            )}
          </>
        )}
        <label className="stack">یادداشت بازبین (اختیاری)
          <textarea value={note} disabled={busy} rows={2} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="row">
          <button type="submit" className="btn btn-primary" disabled={busy || !action || (action === 'approve-pass2' && !confirmed)}>
            ثبت تصمیم
          </button>
        </div>
      </form>
    </article>
  );
}

export default function FactoryQuarantine({ request, Reasons, latestReport }: {
  request: Request;
  Reasons: ComponentType<{ reasons: readonly string[] }>;
  latestReport?: string;
}) {
  const [reports, setReports] = useState<SavedReport[]>();
  const [reportFile, setReportFile] = useState('');
  const [triage, setTriage] = useState<QuarantineTriage>();
  const [shard, setShard] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const locked = useRef(false);

  useEffect(() => {
    let current = true;
    void request<SavedReport[]>('reports').then((rows) => {
      if (current) setReports(rows.filter(({ summary }) => summary.quarantined > 0));
    }).catch((failure: Error) => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [request, latestReport]);

  async function run(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    setMessage('');
    setError('');
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'انجام بازبینی ممکن نشد.');
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  async function load(file: string) {
    setTriage(await request<QuarantineTriage>('triage', { reportFile: file }));
  }

  return (
    <section className="card stack" aria-labelledby="factory-triage" aria-busy={pending}>
      <h2 id="factory-triage">بازبینی انسانی سؤال‌های قرنطین</h2>
      <label className="stack">گزارش ذخیره‌شده
        <select value={reportFile} disabled={pending} onChange={(event) => {
          setReportFile(event.target.value);
          setTriage(undefined);
          setError('');
          setMessage('');
        }}>
          <option value="">{reports?.length === 0 ? 'گزارش دارای سؤال قرنطین موجود نیست' : 'انتخاب گزارش'}</option>
          {reports?.map((row) => <option key={row.reportFile} value={row.reportFile}>
            {row.reportFile} · {faNum(row.summary.quarantined)} سؤال
          </option>)}
        </select>
      </label>
      <div className="row">
        <button type="button" className="btn" disabled={pending || !reportFile}
          onClick={() => void run(() => load(reportFile))}>بازکردن قرنطین</button>
      </div>
      {triage?.items.map((item) => (
        <ReviewItem key={`${item.id}:${item.resolution?.resolvedAt ?? ''}`} item={item} busy={pending} Reasons={Reasons}
          onSave={(decision) => void run(async () => {
            await request('resolve', { reportFile: triage.reportFile, decisions: [decision] });
            await load(triage.reportFile);
            setMessage('تصمیم بازبین ذخیره شد.');
          })} />
      ))}
      {triage && (
        <div className="stack">
          <label className="factory-check">
            <input type="checkbox" checked={shard} disabled={pending} onChange={(event) => setShard(event.target.checked)} />
            بسته‌های قابل دانلود را هم بازسازی کن
          </label>
          <div className="row">
            <button type="button" className="btn" disabled={pending || !triage.items.some(({ resolution }) => !!resolution?.approvedQuestion)}
              onClick={() => void run(async () => {
                const result = await request<{ publishedCount: number; skippedDuplicates: number }>('publish-reviewed',
                  { reportFile: triage.reportFile, shard });
                setMessage(`${faNum(result.publishedCount)} سؤال بازبینی‌شده منتشر شد. ${faNum(result.skippedDuplicates)} تکراری کنار گذاشته شد.`);
              })}>نشر سؤال‌های تأییدشدهٔ بازبین</button>
          </div>
        </div>
      )}
      {pending && <p role="status">در حال پردازش…</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
