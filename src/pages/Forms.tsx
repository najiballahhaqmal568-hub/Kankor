import ContextNavigation, { ContextBackLink } from '../components/ContextNavigation';
import { ForwardBadge } from '../components/ChromeIcon';
import { FormSheetArt } from '../components/ExamDeskArt';
import EmptyState from '../components/EmptyState';
import { useConfirmSheet } from '../components/ConfirmSheet';
import { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { formExamDuration, getActiveExam, startFormExam } from '../db/examSession';
import { listInstalledKankorForms, normalizeSearchText, type InstalledKankorForm } from '../db/questionQueries';
import { faDuration, faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';

export default function Forms() {
  const { lang, t } = useI18n();
  const navigate = useNavigate();
  const confirm = useConfirmSheet();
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
    (!province || form.examProvince === province) && [form.formTitle, form.examProvince ?? '', form.examRound ?? '']
      .some((value) => normalizeSearchText(value).includes(term)));

  async function begin(form: InstalledKankorForm) {
    if (startLock.current) return;
    startLock.current = true;
    setStartError(false);
    try {
      const current = await getActiveExam();
      if (current && !await confirm({
        title: t('exam.replaceTitle'), description: t('exam.replaceIncomplete'),
        confirmLabel: t('forms.startTimed'), variant: 'destructive',
      })) return;
      setStarting(true);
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
    <div className="reading-list stack exam-desk forms-page">
      <header className="page-sheet stack">
        <div className="row spread bank-browse-header">
          <h1 className="page-title">{t('forms.title')}</h1>
          <ContextBackLink compact to="/" label="context.backHome" />
        </div>
        <ContextNavigation section="forms" current="/forms" />
      </header>
      {forms === undefined ? <p className="muted" role="status">{t('common.loading')}</p> : forms === null ? (
        <div className="card stack">
          <p role="alert">{t('forms.loadError')}</p>
          <button type="button" className="btn" onClick={() => setRetry((value) => value + 1)}>{t('common.retry')}</button>
        </div>
      ) : forms.length === 0 ? (
        <>
          <EmptyState illustration={<FormSheetArt />} perforated className="forms-empty" title={t('forms.emptyTitle')} guidance={t('forms.emptyDescription')}
            primary={{ to: '/exam', label: t('exam.title') }}
            secondary={{ to: '/bank', label: t('bank.title') }} />
          <Link className="quiet-link inset-row forms-packs" to="/settings#packs">
            {t('packs.title')}<span className="row-chevron" aria-hidden="true" />
          </Link>
        </>
      ) : (
        <>
          <div className="form-filters inset-group group-content">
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
          <div className="form-count row spread">
            <p role="status" className="small num-tabular">{matches.length
              ? t('forms.matchCount', { count: faNum(matches.length, lang) }) : t('forms.noMatches')}</p>
            {(year || province || search) && <button type="button" className="btn small" onClick={() => {
              setYear(''); setProvince(''); setSearch('');
            }}>{t('empty.bankClear')}</button>}
          </div>
          {matches.length > 0 && (
            <ul className="form-list">
              {matches.map((form) => (
                <li className="form-card inset-group group-content" key={form.formId}>
                  <div className="form-copy">
                    <p className="form-edition num-tabular">{[faNum(form.examYear, lang), form.examProvince, form.examRound].filter(Boolean).join(' · ')}</p>
                    <h2 className="form-title" dir="auto">{form.formTitle}</h2>
                    <p className="quiet-meta">
                      {[
                        t('forms.verifiedCount', { count: faNum(form.questionCount, lang) }),
                        faDuration(formExamDuration(form.questionCount), lang),
                      ].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="form-actions">
                    <button type="button" className="btn btn-primary" disabled={starting} onClick={() => void begin(form)}>
                      {t('forms.startTimed')}
                    </button>
                    <Link className="btn" to={`/bank?${new URLSearchParams({ formId: form.formId, practice: '1' })}`}>
                      <span>{t('forms.practice')}</span><ForwardBadge />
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
