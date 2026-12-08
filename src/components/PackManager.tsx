import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { QuestionPackMeta } from '../data/packSchema';
import { fetchAndInstallPack, fetchPackManifest, getInstalledPacks, removeQuestionPack } from '../db/packs';
import { faNum, faPercent } from '../lib/format';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { isNativePlatform } from '../platform/native';
import ScaleProgress from './ScaleProgress';
import { useConfirmSheet } from './ConfirmSheet';

interface PackAction {
  id: string;
  kind: 'install' | 'remove';
  written: number;
  total: number;
}

export default function PackManager() {
  const { lang, subjectLabel, t } = useI18n();
  const confirm = useConfirmSheet();
  const { hash } = useLocation();
  const section = useRef<HTMLElement>(null);
  const locked = useRef(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const nativePacks = isNativePlatform();
  const canLoadPacks = nativePacks || online;
  const [catalog, setCatalog] = useState<QuestionPackMeta[]>();
  const [catalogError, setCatalogError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [action, setAction] = useState<PackAction>();
  const [feedback, setFeedback] = useState<{ message: TranslationKey; error: boolean }>();
  const installed = useLiveQuery(() => getInstalledPacks().catch(() => null), [refresh]);

  useEffect(() => {
    if (hash === '#packs') section.current?.scrollIntoView({ block: 'start' });
  }, [hash]);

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
    let current = true;
    setCatalogError(false);
    void fetchPackManifest().then(({ packs }) => {
      if (current) setCatalog(packs.filter(({ id }) => id !== 'core'));
    }).catch(() => {
      if (current) setCatalogError(true);
    });
    return () => { current = false; };
  }, [canLoadPacks, refresh]);

  async function run(id: string, kind: PackAction['kind'], work: () => Promise<unknown>, total = 0) {
    if (locked.current) return;
    locked.current = true;
    setAction({ id, kind, written: 0, total });
    setFeedback(undefined);
    try {
      await work();
      setFeedback({ message: kind === 'install' ? 'packs.installDone' : 'packs.removeDone', error: false });
    } catch {
      setFeedback({ message: kind === 'install' ? 'packs.installError' : 'packs.removeError', error: true });
    } finally {
      locked.current = false;
      setAction(undefined);
    }
  }

  function install(meta: QuestionPackMeta) {
    if (!canLoadPacks) return;
    void run(meta.id, 'install', () => fetchAndInstallPack(meta, {
      onProgress: (written, total) => setAction({ id: meta.id, kind: 'install', written, total }),
    }), meta.questionCount);
  }

  async function remove(id: string, name: string) {
    if (locked.current || !await confirm({
      title: t('packs.removeTitle', { name }), description: t('packs.removeConfirm'),
      confirmLabel: t('packs.remove'), variant: 'destructive',
    })) return;
    void run(id, 'remove', () => removeQuestionPack(id));
  }

  const byId = new Map(installed?.map((record) => [record.packId, record]));
  const core = byId.get('core');
  const externalIds = new Set([
    ...(catalog?.map(({ id }) => id) ?? []),
    ...(installed?.filter(({ packId }) => packId !== 'core').map(({ packId }) => packId) ?? []),
  ]);
  const catalogById = new Map(catalog?.map((meta) => [meta.id, meta]));
  const size = (bytes: number) => {
    if (bytes < 1024 * 1024) return t('packs.kilobytes', { size: faNum(Math.ceil(bytes / 1024)) });
    return t('packs.megabytes', { size: faNum((bytes / (1024 * 1024)).toFixed(1).replace('.', '٫')) });
  };

  return (
    <section ref={section} id="packs" className="inset-group settings-section stack" aria-labelledby="packs-title">
      <h2 id="packs-title">{t('packs.title')}</h2>
      {installed === undefined && <p role="status">{t('common.loading')}</p>}
      {installed === null && (
        <div className="stack">
          <p role="alert">{t('packs.storageError')}</p>
          <button type="button" className="btn" onClick={() => setRefresh((value) => value + 1)}>{t('common.retry')}</button>
        </div>
      )}
      {core && (
        <div className="pack-row row spread">
          <div>
            <strong>{t('packs.core')}</strong>
            <div className="small muted">{t('packs.count', { count: faNum(core.questionCount) })}</div>
          </div>
          <span className="chip">{t('packs.installed')}</span>
        </div>
      )}
      {!canLoadPacks ? <p className="small muted" role="status">{t('packs.offline')}</p> : catalogError ? (
        <div className="row spread">
          <p className="small muted" role="status">{t('packs.catalogError')}</p>
          <button type="button" className="btn" onClick={() => setRefresh((value) => value + 1)}>{t('common.retry')}</button>
        </div>
      ) : !catalog && <p className="small muted" role="status">{t('packs.checking')}</p>}
      {catalog?.length === 0 && core && <p className="muted">{t('packs.empty')}</p>}

      {Array.from(externalIds, (id) => {
        const meta = catalogById.get(id);
        const record = byId.get(id);
        const subject = meta?.subject ?? record?.subject;
        const needsUpdate = !!(record && meta && meta.version > record.version);
        const active = action?.id === id ? action : undefined;
        const title = meta ? (lang === 'ps-AF' ? meta.titlePashto : meta.titleDari) : subjectLabel(subject ?? '');
        const name = meta?.shardIndex ? t('packs.part', { title, part: faNum(meta.shardIndex) }) : title;
        const available = nativePacks ? 'packs.localAvailable' : 'packs.available';
        const installLabel = nativePacks ? 'packs.installLocal' : 'packs.download';
        const installing = nativePacks ? 'packs.installing' : 'packs.downloading';

        return (
          <article key={id} className="pack-row">
            <div className="row spread">
              <div>
                <strong>{name}</strong>
                {subject && title !== subjectLabel(subject) && <div className="small muted">{subjectLabel(subject)}</div>}
                <div className="small muted">
                  {t('packs.count', { count: faNum(record?.questionCount ?? meta?.verifiedCount ?? 0) })}
                  {meta && <> · {size(meta.sizeBytes)}</>}
                </div>
              </div>
              <span className="chip">{t(needsUpdate ? 'packs.updateAvailable' : record ? 'packs.installed' : available)}</span>
            </div>
            <div className="row">
              {meta && (!record || needsUpdate) && (
                <button type="button" className="btn btn-primary" disabled={!canLoadPacks || !installed || !!action}
                  onClick={() => install(meta)}>{t(record ? 'packs.update' : installLabel)}</button>
              )}
              {record && (
                <button type="button" className="btn" disabled={!!action} onClick={() => void remove(id, name)}>{t('packs.remove')}</button>
              )}
            </div>
            {active && (
              <div className="row" role="status">
                {active.kind === 'install' && active.total > 0 ? (
                  <>
                    <ScaleProgress className="pack-progress" value={active.written} max={active.total}
                      label={t('packs.progress')} />
                    <span>{active.written > 0 ? faPercent(active.written / active.total) : t(installing)}</span>
                  </>
                ) : t(active.kind === 'install' ? installing : 'packs.removing')}
              </div>
            )}
          </article>
        );
      })}
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{t(feedback.message)}</p>}
    </section>
  );
}
