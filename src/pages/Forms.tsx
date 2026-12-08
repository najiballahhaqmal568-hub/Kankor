import { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { getActiveExam, startFormExam } from '../db/examSession';
import { listInstalledKankorForms, normalizeSearchText, type InstalledKankorForm } from '../db/questionQueries';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';

export default function Forms() {
  const { lang, t, subjectLabel } = useI18n();
  const navigate = useNavigate();
  const filterId = useId();
  const [year, setYear] = useState('');
  const [province, setProvince] = useState('');
  const [search, setSearch] = useState('');
  const [retry, setRetry] = useState(0);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(false);
  const startLock = useRef(false);
  const forms = useLiveQuery(() => listInstalledKankorForms().catch(() => null), [retry]);

  const installed = forms ?? [];
  const years = [...new Set(installed.map(({ examYear }) => examYear))].sort((a, b) => b - a);
  const provinces = [...new Set(installed.flatMap(({ examProvince }) => examProvince ? [examProvince] : []))]
    .sort((a, b) => a.localeCompare(b, lang));
  const term = normalizeSearchText(search);
  const matches = installed.filter((form) => (!year || String(form.examYear) === year) &&
    (!province || form.examProvince === province) && [form.formTitle, form.examRound ?? '']
      .some((value) => normalizeSearchText(value).includes(term)));

  async function begin(form: InstalledKankorForm) {
    if (startLock.current) return;
    startLock.current = true;
    setStarting(true);
    setStartError(false);
    try {
      const current = await getActiveExam();
      if (current && !window.confirm(t('exam.replaceIncomplete'))) return;
      await startFormExam({ id: form.formId, title: form.formTitle }, current?.attemptId ?? null);
      navigate('/exam/run');
    } catch {
      setStartError(true);
    } finally {
      startLock.current = false;
      setStarting(false);
    }
  }

  return (
    <div className="stack">
      <h1 className="page-title">{t('forms.title')}</h1>
      {forms === undefined ? <p className="muted" role="status">{t('common.loading')}</p> : forms === null ? (
        <div className="card stack">
          <p role="alert">{t('forms.loadError')}</p>
          <button type="button" className="btn" onClick={() => setRetry((value) => value + 1)}>{t('common.retry')}</button>
        </div>
      ) : forms.length === 0 ? (
        <section className="card stack forms-empty" aria-labelledby="forms-empty-title">
          <h2 id="forms-empty-title">{t('forms.emptyTitle')}</h2>
          <p className="muted">{t('forms.emptyDescription')}</p>
          <div className="row">
            <Link to="/settings#packs" className="btn btn-primary">{t('packs.title')}</Link>
            <Link to="/bank" className="btn">{t('bank.title')}</Link>
          </div>
        </section>
      ) : (
        <>
          <div className="card form-filters">
            <div>
              <label htmlFor={`${filterId}-year`}>{t('forms.year')}</label>
              <select id={`${filterId}-year`} value={year} onChange={(event) => setYear(event.target.value)}>
                <option value="">{t('forms.allYears')}</option>
                {year && !years.includes(Number(year)) && <option value={year}>{faNum(year)}</option>}
                {years.map((value) => <option key={value} value={value}>{faNum(value)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`${filterId}-province`}>{t('forms.province')}</label>
              <select id={`${filterId}-province`} value={province} onChange={(event) => setProvince(event.target.value)}>
                <option value="">{t('forms.allProvinces')}</option>
                {province && !provinces.includes(province) && <option value={province}>{province}</option>}
                {provinces.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
            <div className="form-search">
              <label htmlFor={`${filterId}-search`}>{t('forms.search')}</label>
              <input id={`${filterId}-search`} type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
          </div>
          {startError && <p className="card" role="alert">{t('exam.startError')}</p>}
          {matches.length === 0 ? <p className="card muted" role="status">{t('forms.noMatches')}</p> : (
            <ul className="form-list">
              {matches.map((form) => (
                <li className="card stack form-card" key={form.formId}>
                  <div className="row spread">
                    <h2 className="form-title" dir="auto">{form.formTitle}</h2>
                    <span className="chip active">{faNum(form.examYear)}</span>
                  </div>
                  <div className="row">
                    {form.examProvince && <bdi className="chip">{form.examProvince}</bdi>}
                    {form.examRound && <bdi className="chip">{form.examRound}</bdi>}
                    <span className="small muted">{t('forms.verifiedCount', { count: faNum(form.questionCount) })}</span>
                  </div>
                  <div className="row" role="group" aria-label={t('forms.subjectBreakdown')}>
                    {form.subjects.map((subject) => (
                      <span className="chip" key={subject}>
                        {subjectLabel(subject)} · {faNum(form.subjectCounts[subject])}
                      </span>
                    ))}
                  </div>
                  <div className="form-actions">
                    <button type="button" className="btn btn-primary" disabled={starting} onClick={() => void begin(form)}>
                      {t('forms.startTimed')}
                    </button>
                    <Link className="btn" to={`/bank?${new URLSearchParams({ formId: form.formId })}`}>
                      {t('forms.practice')}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
