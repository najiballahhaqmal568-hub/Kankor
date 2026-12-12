import BankNavigation from '../components/BankNavigation';
import { ForwardBadge } from '../components/ChromeIcon';
import { normalizeSearchText } from '../lib/searchNormalize';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { CURRICULUM_GRADES, getCurriculumByGrade } from '../data/curriculum';
import type { PackCatalog, QuestionPackMeta } from '../data/packSchema';
import type { GradeLevel, SubjectId } from '../data/schema';
import { fetchAndInstallPack, fetchPackManifest, getInstalledPacks } from '../db/packs';
import { getQuestionCountsBySubject } from '../db/questionQueries';
import { gradeBankPath } from '../lib/bankFilters';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { isNativePlatform } from '../platform/native';

import { getSubjectVisual } from '../data/subjectVisuals';
import RecallShelf from './RecallShelf';

const ordering = ['math', 'physics', 'chemistry', 'biology', 'history', 'geography', 'dari', 'pashto', 'english', 'religious'];

function GradeTabs({ selected }: { selected: GradeLevel }) {
  const { t, lang } = useI18n();
  const totals = useLiveQuery(() => Promise.all(CURRICULUM_GRADES.map(async grade => {
    const counts = await getQuestionCountsBySubject(undefined, 'bank', undefined, grade);
    return Object.values(counts).reduce((total, count) => total + count, 0);
  })).catch(() => undefined), []);
  return <ul className="bank-tile-grid bank-grade-grid" aria-label={t('bank.chooseGrade')}>
    {CURRICULUM_GRADES.map((grade, index) => (
      <li key={grade}>
        <Link to={gradeBankPath(grade)} className="bank-tile bank-grade-tile" aria-current={grade === selected ? 'page' : undefined}>
          <strong>{t('common.gradeNumber', { grade: faNum(grade, lang) })}</strong>
          <span className="bank-grade-count quiet-meta">{totals && t('packs.count', { count: faNum(totals[index], lang) })}</span>
        </Link>
      </li>
    ))}
  </ul>;
}

export function BankSubjects({ grade, resume }: { grade: GradeLevel; resume?: ReactNode }) {
  const { t, subjectLabel } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const search = normalizeSearchText(query);
  const [retry, setRetry] = useState(0);
  const [catalog, setCatalog] = useState<PackCatalog | null>();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [installing, setInstalling] = useState<SubjectId>();
  const [feedback, setFeedback] = useState<{ subject: SubjectId; failed: boolean }>();
  const installLock = useRef(false);
  const canLoadPacks = isNativePlatform() || online;
  const database = useLiveQuery(() => Promise.all([
    getQuestionCountsBySubject(undefined, 'bank', undefined, grade),
    getInstalledPacks(),
  ]).catch(() => null), [grade, retry]);

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  useEffect(() => {
    if (!canLoadPacks) return;
    let active = true;
    void fetchPackManifest().then((manifest) => {
      if (active) setCatalog(manifest);
    }).catch(() => {
      if (active) setCatalog(null);
    });
    return () => { active = false; };
  }, [canLoadPacks, retry]);

  async function installSubject(subject: SubjectId, packs: readonly QuestionPackMeta[]) {
    if (installLock.current || !canLoadPacks) return;
    installLock.current = true;
    setInstalling(subject);
    setFeedback(undefined);
    try {
      for (const pack of packs) await fetchAndInstallPack(pack, { source: catalog?.source });
      setFeedback({ subject, failed: false });
    } catch {
      setFeedback({ subject, failed: true });
    } finally {
      installLock.current = false;
      setInstalling(undefined);
    }
  }

  const [counts, installed] = database ?? [];
  const versions = new Map(installed?.map(({ packId, version }) => [packId, version]));
  const pending = new Map<SubjectId, QuestionPackMeta[]>();
  for (const pack of catalog?.packs ?? []) {
    if (pack.id === 'core' || (versions.get(pack.id) ?? 0) >= pack.version) continue;
    const entries = pending.get(pack.subject) ?? [];
    entries.push(pack);
    pending.set(pack.subject, entries);
  }

  const subjects = Object.entries(counts ?? {}).filter(([id]) => !search ||
    normalizeSearchText(subjectLabel(id)).includes(search) ||
    getCurriculumByGrade(id, grade).some(node => normalizeSearchText(node.title).includes(search)),
  ).sort(([a, aCount], [b, bCount]) =>
    Number(bCount > 0) - Number(aCount > 0) ||
    ordering.indexOf(getSubjectVisual(a).key) - ordering.indexOf(getSubjectVisual(b).key),
  );

  return (
    <div className="reading-list stack academic-library">
      <BankNavigation current="/bank" showCalculation
        heading={<h1 className="page-title">{t('bank.title')}</h1>}
        search={<form className="academic-search" role="search" onSubmit={event => {
          event.preventDefault();
          navigate('/bank?view=all', { state: { bankSearch: query.trim() } });
        }}>
          <input type="search" value={query} aria-label={t('bank.subjectSearch')} placeholder={t('bank.subjectSearch')}
            onChange={event => setQuery(event.target.value)} />
          <button type="submit" className="btn" aria-label={t('bank.search')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="10" cy="10" r="6.5" /><path d="m15 15 6 6" />
            </svg>
          </button>
        </form>}>
        <div className="academic-shelf stack">
          <GradeTabs selected={grade} />
          {resume}
          <h2 className="bank-choice-heading">{t('bank.chooseSubject')}</h2>
          {counts && !subjects.length && <p role="status">{t('bank.noSubjectMatch')}</p>}
          {database === undefined && <p className="muted" role="status">{t('common.loading')}</p>}
          {database === null && <p role="alert">{t('bank.loadError')}</p>}
          {counts && (
            <ul className="bank-tile-grid">
              {subjects.map(([subject, count]) => {
                const packs = pending.get(subject);
                return (
                  <li key={subject} className="bank-tile bank-subject-tile">
                    <Link to={gradeBankPath(grade, subject)} className="bank-subject-link" data-art={getSubjectVisual(subject).key}>
                      <strong>{subjectLabel(subject)}</strong>
                      <span className="quiet-meta">{t('packs.count', { count: faNum(count) })}</span>
                      <ForwardBadge />
                    </Link>
                    {packs?.length && canLoadPacks ? (
                      <button type="button" className="btn small" disabled={installing !== undefined}
                        onClick={() => void installSubject(subject, packs)}>
                        {t(installing === subject ? 'packs.installing' : 'bank.installSubjectPack', { subject: subjectLabel(subject) })}
                      </button>
                    ) : null}
                    {feedback?.subject === subject && (
                      <p className="quiet-meta" role={feedback.failed ? 'alert' : 'status'}>
                        {t(feedback.failed ? 'packs.installError' : 'packs.installDone')}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!canLoadPacks && <p className="quiet-meta" role="status">{t('packs.offline')}</p>}
          {(database === null || (canLoadPacks && catalog === null)) && (
            <div className="row">
              {database !== null && <p className="quiet-meta" role="status">{t('packs.catalogError')}</p>}
              <button type="button" className="btn" onClick={() => setRetry((value) => value + 1)}>{t('common.retry')}</button>
            </div>
          )}
          <Link to="/bank?view=all" className="quiet-link inset-row bank-all-link">{t('bank.allQuestions')}<ForwardBadge /></Link>
        </div>
      </BankNavigation>
      <RecallShelf />
    </div>
  );
}
