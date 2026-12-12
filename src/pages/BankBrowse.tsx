import BankNavigation from '../components/BankNavigation';
import { ForwardBadge } from '../components/ChromeIcon';
import { ContextBackLink } from '../components/ContextNavigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { CURRICULUM_GRADES } from '../data/curriculum';
import type { PackCatalog, QuestionPackMeta } from '../data/packSchema';
import type { GradeLevel, SubjectId } from '../data/schema';
import { fetchAndInstallPack, fetchPackManifest, getInstalledPacks } from '../db/packs';
import { getQuestionCountsBySubject } from '../db/questionQueries';
import { gradeBankPath } from '../lib/bankFilters';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { isNativePlatform } from '../platform/native';

import RecallShelf from './RecallShelf';

export function BankGrades({ resume }: { resume?: ReactNode }) {
  const { t, lang } = useI18n();
  const gradeCounts = useLiveQuery(() => Promise.all(CURRICULUM_GRADES.map(async (grade) => {
    const counts = await getQuestionCountsBySubject(undefined, 'bank', undefined, grade);
    return Object.values(counts).reduce((total, count) => total + count, 0);
  })).catch(() => undefined), []);
  return (
    <div className="reading-list stack">
      <BankNavigation current="/bank" showCalculation heading={<h1 className="page-title">{t('bank.title')}</h1>} />
      {resume}
      <h2 className="bank-choice-heading">{t('bank.chooseGrade')}</h2>
      <ul className="bank-tile-grid bank-grade-grid">
        {CURRICULUM_GRADES.map((grade, index) => (
          <li key={grade}>
            <Link to={gradeBankPath(grade)} className="bank-tile bank-grade-tile">
              <bdi className="bank-grade-numeral num-tabular" aria-hidden="true">{faNum(grade, lang)}</bdi>
              <strong>{t('common.gradeNumber', { grade: faNum(grade, lang) })}</strong>
              <span className="bank-grade-count quiet-meta">
                {gradeCounts && t('packs.count', { count: faNum(gradeCounts[index], lang) })}
              </span>
            </Link>
          </li>
        ))}
        <li className="bank-all-tile">
          <Link to="/bank?view=all" className="bank-tile quiet-link inset-row">
            <span className="desk-icon" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false">
              <circle cx="13.5" cy="13.5" r="6.5" /><path d="m18.5 18.5 6 6M10 13.5h7" />
            </svg></span>
            <strong>{t('bank.allQuestions')}</strong>
            <span className="subject-dot-strip" aria-hidden="true"><i /><i /><i /><i /></span>
            <ForwardBadge />
          </Link>
        </li>
      </ul>
      <RecallShelf />
    </div>
  );
}

export function BankSubjects({ grade, resume }: { grade: GradeLevel; resume?: ReactNode }) {
  const { t, lang, subjectLabel } = useI18n();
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

  const subjects = Object.entries(counts ?? {}).sort(([a, aCount], [b, bCount]) =>
    Number(bCount > 0) - Number(aCount > 0) ||
    Number(pending.has(b)) - Number(pending.has(a)) ||
    subjectLabel(a).localeCompare(subjectLabel(b), lang),
  );

  return (
    <div className="reading-list stack">
      <BankNavigation current="/bank" showCalculation heading={
        <div className="row spread bank-browse-header">
          <h1 className="page-title">{t('common.gradeNumber', { grade: faNum(grade) })}</h1>
          <ContextBackLink compact to="/bank" label="bank.changeGrade" />
        </div>
      } />
      {resume}
      <h2 className="bank-choice-heading">{t('bank.chooseSubject')}</h2>
      {database === undefined && <p className="muted" role="status">{t('common.loading')}</p>}
      {database === null && <p role="alert">{t('bank.loadError')}</p>}
      {counts && (
        <ul className="bank-tile-grid">
          {subjects.map(([subject, count]) => {
            const packs = pending.get(subject);
            return (
              <li key={subject} className="bank-tile bank-subject-tile">
                <Link to={gradeBankPath(grade, subject)} className="bank-subject-link">
                  <strong>{subjectLabel(subject)}</strong>
                  <span className="quiet-meta">{t('packs.count', { count: faNum(count) })}</span>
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
    </div>
  );
}
