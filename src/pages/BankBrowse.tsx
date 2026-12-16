import BankNavigation from '../components/BankNavigation';
import { ForwardBadge } from '../components/ChromeIcon';
import { normalizeSearchText } from '../lib/searchNormalize';
import { useEffect, useId, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { CURRICULUM_GRADES, getCurriculumByGrade } from '../data/curriculum';
import type { PackCatalog, QuestionPackMeta } from '../data/packSchema';
import type { GradeLevel, SubjectId } from '../data/schema';
import { fetchAndInstallPack, fetchPackManifest, getInstalledPacks, HAS_LOCAL_PACK_PAYLOADS } from '../db/packs';
import ModalSheet from '../components/ModalSheet';
import PackCoverage, { PackSize } from '../components/PackCoverage';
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

export function BankSubjects({ grade, resume, position }: {
  grade: GradeLevel;
  resume?: ReactNode;
  position: MutableRefObject<{ grade: GradeLevel; top: number } | undefined>;
}) {
  const { t, subjectLabel, lang } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const search = normalizeSearchText(query);
  const [retry, setRetry] = useState(0);
  const [catalog, setCatalog] = useState<PackCatalog | null>();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [preview, setPreview] = useState<{ subject: SubjectId; packs: QuestionPackMeta[]; trigger: HTMLButtonElement }>();
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const [installing, setInstalling] = useState<string>();
  const [failed, setFailed] = useState<string>();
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

  async function installPack(pack: QuestionPackMeta) {
    if (installLock.current || !canLoadPacks) return;
    installLock.current = true;
    setInstalling(pack.id);
    setFailed(undefined);
    try {
      await fetchAndInstallPack(pack, { source: catalog?.source });
    } catch {
      setFailed(pack.id);
    } finally {
      installLock.current = false;
      setInstalling(undefined);
    }
  }

  const [counts, installed] = database ?? [];
  const { state } = useLocation();
  const navigationType = useNavigationType();
  // Restore only once, after the subject tiles and any download buttons have their height.
  useLayoutEffect(() => {
    if (state?.fromMainTab && navigationType !== 'POP') {
      position.current = undefined;
      return;
    }
    const saved = position.current;
    if (!saved || saved.grade !== grade || database === undefined || (canLoadPacks && catalog === undefined)) return;
    position.current = undefined;
    window.scrollTo(0, saved.top);
  }, [grade, position, database, canLoadPacks, catalog, state, navigationType]);

  function rememberPosition() {
    position.current = { grade, top: window.scrollY };
  }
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
        heading={<div className="bank-library-heading">
          <h1 className="page-title">{t('bank.title')}</h1>
          <Link className="bank-saved-link" to="/bank?scope=saved" state={{ bankGrade: grade }} onClick={rememberPosition}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 4h12v16l-6-4-6 4z" />
            </svg>
            {t('bank.saved')}
          </Link>
        </div>}
        search={<form className="academic-search" role="search" onSubmit={event => {
          event.preventDefault();
          rememberPosition();
          navigate('/bank?view=all', { state: { bankSearch: query.trim(), bankGrade: grade } });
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
                    <Link to={gradeBankPath(grade, subject)} onClick={rememberPosition} className="bank-subject-link" data-art={getSubjectVisual(subject).key}>
                      <strong>{subjectLabel(subject)}</strong>
                      <span className="quiet-meta">{t('packs.count', { count: faNum(count) })}</span>
                      <ForwardBadge />
                    </Link>
                    {packs?.length && canLoadPacks ? (
                      <button type="button" className="btn small" aria-haspopup="dialog"
                        onClick={event => setPreview({
                          subject, trigger: event.currentTarget,
                          packs: [...packs].sort((a, b) => Number(!!b.gradeCounts?.[grade]) - Number(!!a.gradeCounts?.[grade])),
                        })}>
                        {t('bank.installSubjectPack', { subject: subjectLabel(subject) })}
                      </button>
                    ) : null}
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
          <Link to="/bank?view=all" state={{ bankGrade: grade }} onClick={rememberPosition}
            className="quiet-link inset-row bank-all-link">{t('bank.allQuestions')}<ForwardBadge /></Link>
        </div>
      </BankNavigation>
      {preview && (
        <ModalSheet className="bank-pack-sheet" role="dialog" titleId={titleId} initialFocus={closeButton}
          returnFocus={preview.trigger} onDismiss={() => setPreview(undefined)}>
          {close => <div className="stack bank-pack-content">
            <div className="row spread">
              <h2 id={titleId}>{t('bank.installSubjectPack', { subject: subjectLabel(preview.subject) })}</h2>
              <button type="button" className="btn small" ref={closeButton} onClick={() => close()}>{t('packs.close')}</button>
            </div>
            {preview.packs.every(pack => pack.gradeCounts?.[grade] === 0) &&
              <p className="pack-grade-notice">{t('packs.noGrade', { grade: faNum(grade, lang) })}</p>}
            {!canLoadPacks && <p role="status">{t('packs.offline')}</p>}
            {preview.packs.map(pack => {
              const title = lang === 'ps-AF' ? pack.titlePashto : pack.titleDari;
              const name = pack.shardIndex ? t('packs.part', { title, part: faNum(pack.shardIndex, lang) }) : title;
              const ready = (versions.get(pack.id) ?? 0) >= pack.version;
              const local = isNativePlatform() && catalog?.source === 'local' && HAS_LOCAL_PACK_PAYLOADS;
              const action = t(installing === pack.id ? 'packs.installing' : versions.has(pack.id) ? 'packs.update'
                : local ? 'packs.installLocal' : 'packs.download');
              return <article key={pack.id} className="bank-pack-option">
                <strong>{name}</strong>
                <div className="small muted">{t('packs.count', { count: faNum(pack.verifiedCount, lang) })} · <PackSize bytes={pack.sizeBytes} /></div>
                <PackCoverage pack={pack} selected={grade} />
                {ready ? <>
                  <p role="status">{t('packs.installDone')}</p>
                  {CURRICULUM_GRADES.filter(g => pack.gradeCounts?.[g]).map(g =>
                    <Link className="btn" key={g} to={gradeBankPath(g, preview.subject)} onClick={() => setPreview(undefined)}>
                      {t('packs.openGrade', { grade: faNum(g, lang) })}
                    </Link>)}
                </> : <button className="btn btn-primary" type="button" disabled={!canLoadPacks || !!installing}
                  aria-label={action + ' · ' + name}
                  onClick={() => void installPack(pack)}>
                  {action}
                </button>}
                {failed === pack.id && <p role="alert">{t('packs.installError')}</p>}
              </article>;
            })}
          </div>}
        </ModalSheet>
      )}
      <RecallShelf />
    </div>
  );
}
